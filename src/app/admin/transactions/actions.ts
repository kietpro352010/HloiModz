"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAdminAuditLog } from "@/lib/admin/audit";
import { createStaffChangeRequest } from "@/lib/admin/staff-approvals";
import {
  AuthorizationError,
  requireOwnerAdmin,
  requireStaff,
} from "@/lib/auth/guards";
import { isOwnerAdmin } from "@/lib/auth/roles";
import { formatAccountHandle } from "@/lib/auth/username";
import { handleCheckoutIntentSideEffects } from "@/lib/payments/checkout-intent-side-effects";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type {
  DepositStatus,
  OrderStatus,
  WalletTransactionType,
} from "@/lib/supabase/types";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import { checkRateLimit, getClientIp } from "@/lib/utils/rate-limit";
import {
  escapeIlikePattern,
  escapePostgrestQuotedIlikePattern,
} from "@/lib/utils/store-search";
import {
  adminWithdrawalReviewSchema,
  approveManualDepositSchema,
  rejectManualDepositSchema,
  resolveUnmatchedTransferSchema,
  type AdminWithdrawalReviewInput,
  type ApproveManualDepositInput,
  type RejectManualDepositInput,
  type ResolveUnmatchedTransferInput,
} from "@/lib/validation/admin";
import {
  DEPOSIT_STATUS_LABELS,
  WALLET_TRANSACTION_TYPE_LABELS,
} from "@/lib/validation/payment";

export async function adminApproveManualDepositAction(
  input: ApproveManualDepositInput
): Promise<{ ok: boolean; message: string; queuedForApproval?: boolean }> {
  try {
    const ctx = await requireStaff();
    const rl = await checkRateLimit("purchase", `admin-tx:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message:
          "Thao tác duyệt nạp tiền quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      };
    }
    const parsed = approveManualDepositSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ??
          "Dữ liệu duyệt nạp tiền không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    // Money lock: Quản trị viên (staff) cannot approve deposits directly — always submits proposal to Owner Admin
    if (!isOwnerAdmin(ctx.profile)) {
      const { data: depMeta } = await supabase
        .from("deposits")
        .select("id, app_trans_id, provider, amount, requested_amount, status")
        .eq("id", parsed.data.depositId)
        .maybeSingle();

      if (!depMeta || depMeta.status !== "pending") {
        return {
          ok: false,
          message: "Phiếu nạp này không còn ở trạng thái chờ duyệt.",
        };
      }

      const queued = await createStaffChangeRequest({
        supabase,
        requesterId: ctx.userId,
        requesterUsername: ctx.username,
        category: "money_request",
        actionType: "deposit_approve",
        targetType: "deposit",
        targetId: parsed.data.depositId,
        title: `Đề xuất duyệt phiếu nạp ${depMeta.app_trans_id} (${depMeta.amount.toLocaleString("vi-VN")} ₫)`,
        payload: {
          depositId: parsed.data.depositId,
          appTransId: depMeta.app_trans_id,
          amount: depMeta.amount,
          actualCardValue: parsed.data.actualCardValue ?? null,
          note: parsed.data.note,
        },
        requesterNote: parsed.data.note,
      });

      return {
        ok: queued.ok,
        message: queued.ok
          ? `Đã gửi đề xuất duyệt phiếu nạp ${depMeta.app_trans_id} lên Admin (mọi thao tác tiền phải qua Admin duyệt).`
          : queued.message,
        queuedForApproval: queued.ok,
      };
    }

    const rpcArgs: {
      p_deposit_id: string;
      p_note: string;
      p_actual_card_value?: number;
    } = {
      p_deposit_id: parsed.data.depositId,
      p_note: parsed.data.note,
    };
    if (
      typeof parsed.data.actualCardValue === "number" &&
      parsed.data.actualCardValue > 0
    ) {
      rpcArgs.p_actual_card_value = parsed.data.actualCardValue;
    }

    const { data, error } = await supabase.rpc(
      "admin_approve_manual_deposit",
      rpcArgs
    );

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    const payload = (data ?? {}) as {
      already_paid?: boolean;
      amount?: number;
      bonus_credited?: number;
      bonus_amount?: number;
      wrong_denomination?: boolean;
      checkout_intent_outcome?: unknown;
    };
    const alreadyPaid = Boolean(payload.already_paid);
    const amount = Number(payload.amount ?? 0);
    const rawBonus = payload.bonus_credited ?? payload.bonus_amount;
    const bonusAmount = Number(rawBonus ?? 0);

    if (!alreadyPaid) {
      await handleCheckoutIntentSideEffects(payload.checkout_intent_outcome, {
        source: "Admin duyệt nạp thủ công",
        depositId: parsed.data.depositId,
        amount,
      });

      const adminClient = tryCreateAdminClient();
      if (adminClient) {
        const ip = await getClientIp();
        await writeAdminAuditLog(adminClient, {
          actorId: ctx.userId,
          action: "admin_approve_manual_deposit_meta",
          targetType: "deposit",
          targetId: parsed.data.depositId,
          newData: {
            amount,
            bonus_amount: bonusAmount,
            actual_card_value: parsed.data.actualCardValue ?? null,
            wrong_denomination: Boolean(payload.wrong_denomination),
            ip_address: ip,
            reviewed_at: new Date().toISOString(),
          },
          reason: parsed.data.note || "Admin duyệt nạp tiền thủ công",
          ipAddress: ip === "unknown" ? null : ip,
        });
      }
    }

    revalidatePath("/admin/transactions");
    revalidatePath("/admin/approvals");
    revalidatePath("/admin");
    revalidatePath("/admin/users");
    revalidatePath("/deposit");
    revalidatePath("/orders");
    revalidatePath("/account");

    const bonusSuffix =
      bonusAmount > 0
        ? ` (kèm +${bonusAmount.toLocaleString("vi-VN")} ₫ thưởng nạp)`
        : "";
    const wrongDenomSuffix = payload.wrong_denomination
      ? " [đã áp dụng phạt sai mệnh giá]"
      : "";

    return {
      ok: true,
      message: alreadyPaid
        ? "Giao dịch nạp tiền này đã được xác nhận trước đó."
        : `Đã duyệt nạp tiền và cộng ${amount.toLocaleString("vi-VN")} ₫ vào ví thành viên${bonusSuffix}${wrongDenomSuffix}.`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi duyệt yêu cầu nạp tiền.",
    };
  }
}

export async function adminRejectManualDepositAction(
  input: RejectManualDepositInput
): Promise<{ ok: boolean; message: string; queuedForApproval?: boolean }> {
  try {
    const ctx = await requireStaff();
    const rl = await checkRateLimit("purchase", `admin-tx:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message:
          "Thao tác từ chối nạp tiền quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      };
    }
    const parsed = rejectManualDepositSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ??
          "Dữ liệu từ chối nạp tiền không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    if (!isOwnerAdmin(ctx.profile)) {
      const { data: depMeta } = await supabase
        .from("deposits")
        .select("id, app_trans_id, amount, status")
        .eq("id", parsed.data.depositId)
        .maybeSingle();

      if (!depMeta || depMeta.status !== "pending") {
        return {
          ok: false,
          message: "Phiếu nạp này không còn ở trạng thái chờ duyệt.",
        };
      }

      const queued = await createStaffChangeRequest({
        supabase,
        requesterId: ctx.userId,
        requesterUsername: ctx.username,
        category: "money_request",
        actionType: "deposit_reject",
        targetType: "deposit",
        targetId: parsed.data.depositId,
        title: `Đề xuất từ chối phiếu nạp ${depMeta.app_trans_id}`,
        payload: {
          depositId: parsed.data.depositId,
          appTransId: depMeta.app_trans_id,
          reason: parsed.data.reason,
        },
        requesterNote: parsed.data.reason,
      });

      return {
        ok: queued.ok,
        message: queued.ok
          ? `Đã gửi đề xuất từ chối phiếu nạp ${depMeta.app_trans_id} lên Admin duyệt.`
          : queued.message,
        queuedForApproval: queued.ok,
      };
    }

    const { error } = await supabase.rpc("admin_reject_manual_deposit", {
      p_deposit_id: parsed.data.depositId,
      p_reason: parsed.data.reason,
    });

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    revalidatePath("/admin/transactions");
    revalidatePath("/admin/approvals");
    revalidatePath("/admin");
    revalidatePath("/admin/users");
    revalidatePath("/deposit");
    revalidatePath("/orders");
    revalidatePath("/account");

    return {
      ok: true,
      message: "Đã từ chối yêu cầu nạp tiền.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi từ chối yêu cầu nạp tiền.",
    };
  }
}

export async function reviewWithdrawalRequestAction(
  input: AdminWithdrawalReviewInput
): Promise<{ ok: boolean; message: string }> {
  try {
    const ctx = await requireOwnerAdmin();
    const rl = await checkRateLimit("purchase", `admin-tx:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message:
          "Thao tác xử lý rút tiền quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      };
    }
    const parsed = adminWithdrawalReviewSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Dữ liệu xử lý rút tiền không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { error } = await supabase.rpc("admin_review_withdrawal_request", {
      p_request_id: parsed.data.requestId,
      p_action: parsed.data.action,
      p_admin_note: parsed.data.adminNote,
    });

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    revalidatePath("/admin/transactions");
    revalidatePath("/admin");
    revalidatePath("/admin/users");
    revalidatePath("/deposit");
    revalidatePath("/orders");
    revalidatePath("/account");

    return {
      ok: true,
      message:
        parsed.data.action === "approve"
          ? "Đã xác nhận giải ngân yêu cầu rút tiền."
          : "Đã từ chối yêu cầu và hoàn trả số dư về ví thành viên.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi xử lý yêu cầu rút tiền.",
    };
  }
}

export async function resolveUnmatchedBankTransferAction(
  input: ResolveUnmatchedTransferInput & {
    targetIdentifier?: string;
    ignoreMatchedDeposit?: boolean;
  }
): Promise<{ ok: boolean; message: string; queuedForApproval?: boolean }> {
  try {
    const ctx = await requireStaff();
    const rl = await checkRateLimit("purchase", `admin-tx:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message:
          "Thao tác đối soát giao dịch treo quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      };
    }
    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    let resolvedTargetUserId = input.targetUserId ?? null;
    const rawIdentifier = (input.targetIdentifier ?? "").trim();

    if (input.action === "credit" && rawIdentifier) {
      const uuidCheck = z.string().uuid().safeParse(rawIdentifier);
      if (uuidCheck.success) {
        resolvedTargetUserId = uuidCheck.data;
      } else {
        const cleanHandle = rawIdentifier.replace(/^@+/, "").trim().toLowerCase();
        if (!cleanHandle) {
          return {
            ok: false,
            message: `Không tìm thấy tài khoản thành viên khớp với "${rawIdentifier}".`,
          };
        }

        const lookupClient = tryCreateAdminClient() ?? supabase;
        const escapedHandle = escapeIlikePattern(cleanHandle);
        let matchedProfile: { id: string } | null = null;

        const safeExactLookup = (col: "username" | "email", val: string) =>
          lookupClient
            .from("profiles")
            .select("id")
            .eq(col, val)
            .limit(1)
            .maybeSingle();

        const safeIlikeLookup = (col: "username" | "email", val: string) => {
          const sel = lookupClient.from("profiles").select("id") as unknown as {
            ilike?: (
              column: string,
              pattern: string
            ) => {
              limit: (n: number) => {
                maybeSingle: () => Promise<{ data: { id: string } | null }>;
              };
            };
            eq: (
              column: string,
              value: string
            ) => {
              limit: (n: number) => {
                maybeSingle: () => Promise<{ data: { id: string } | null }>;
              };
            };
          };
          if (typeof sel.ilike === "function") {
            return sel.ilike(col, val).limit(1).maybeSingle();
          }
          return sel
            .eq(col, val.replace(/\\([%_\\])/g, "$1"))
            .limit(1)
            .maybeSingle();
        };

        if (rawIdentifier.startsWith("@")) {
          const [exactRes, ilikeRes] = await Promise.all([
            safeExactLookup("username", cleanHandle),
            safeIlikeLookup("username", escapedHandle),
          ]);
          matchedProfile = exactRes.data ?? ilikeRes.data ?? null;
        } else if (!cleanHandle.includes("@")) {
          const [exactRes, ilikeRes, emailRes] = await Promise.all([
            safeExactLookup("username", cleanHandle),
            safeIlikeLookup("username", escapedHandle),
            safeIlikeLookup("email", escapedHandle),
          ]);
          matchedProfile =
            exactRes.data ?? ilikeRes.data ?? emailRes.data ?? null;
        } else {
          const [emailRes, usernameRes] = await Promise.all([
            safeIlikeLookup("email", escapedHandle),
            safeExactLookup("username", cleanHandle),
          ]);
          matchedProfile = emailRes.data ?? usernameRes.data ?? null;
        }

        if (!matchedProfile) {
          return {
            ok: false,
            message: `Không tìm thấy tài khoản thành viên khớp với "${rawIdentifier}".`,
          };
        }
        resolvedTargetUserId = matchedProfile.id;
      }
    }

    const parsed = resolveUnmatchedTransferSchema.safeParse({
      transferId: input.transferId,
      action: input.action,
      targetUserId: resolvedTargetUserId,
      depositId: input.depositId ?? null,
      note: input.note ?? "",
    });

    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ??
          "Dữ liệu đối soát giao dịch treo không hợp lệ.",
      };
    }

    if (!isOwnerAdmin(ctx.profile)) {
      if (parsed.data.action !== "credit" || !parsed.data.targetUserId) {
        return {
          ok: false,
          message:
            "Chỉ Chủ cửa hàng (Admin) mới được bỏ qua giao dịch treo. Quản trị viên chỉ có thể gửi đề xuất khớp tiền lên Admin duyệt.",
        };
      }
      const queued = await createStaffChangeRequest({
        supabase,
        requesterId: ctx.userId,
        requesterUsername: ctx.username,
        category: "money_request",
        actionType: "unmatched_reconcile",
        targetType: "deposit",
        targetId: parsed.data.transferId,
        title: `Đề xuất đối soát chuyển khoản lệch (${rawIdentifier || parsed.data.targetUserId.slice(0, 8)})`,
        payload: {
          transferId: parsed.data.transferId,
          action: parsed.data.action,
          targetUserId: parsed.data.targetUserId,
          depositId: parsed.data.depositId ?? null,
          reason: parsed.data.note || "Đối soát chuyển khoản lệch theo yêu cầu khách",
        },
        requesterNote: parsed.data.note,
      });

      return {
        ok: queued.ok,
        message: queued.ok
          ? "Đã gửi đề xuất đối soát giao dịch lệch lên hàng đợi chờ Admin duyệt."
          : queued.message,
        queuedForApproval: queued.ok,
      };
    }

    const { data, error } = await supabase.rpc(
      "admin_resolve_unmatched_transfer",
      {
        p_transfer_id: parsed.data.transferId,
        p_action: parsed.data.action,
        p_target_user_id: parsed.data.targetUserId,
        p_deposit_id: parsed.data.depositId,
        p_note: parsed.data.note,
        p_ignore_matched_deposit: Boolean(input.ignoreMatchedDeposit),
      }
    );

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    const rec =
      data && typeof data === "object" && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : {};
    const creditedAmount = Number(rec.amount ?? 0);
    const bonusCredited = Number(rec.bonus_credited ?? 0);

    if (parsed.data.action === "credit") {
      await handleCheckoutIntentSideEffects(rec.checkout_intent_outcome, {
        source: "Đối soát giao dịch treo",
        depositId:
          typeof rec.deposit_id === "string"
            ? rec.deposit_id
            : (parsed.data.depositId ?? undefined),
        amount: creditedAmount,
      });
    }

    revalidatePath("/admin/transactions");
    revalidatePath("/admin/approvals");
    revalidatePath("/admin");
    revalidatePath("/admin/users");
    revalidatePath("/deposit");
    revalidatePath("/orders");
    revalidatePath("/account");

    const bonusSuffix =
      bonusCredited > 0
        ? ` (kèm +${bonusCredited.toLocaleString("vi-VN")} ₫ thưởng nạp)`
        : "";

    return {
      ok: true,
      message:
        parsed.data.action === "credit"
          ? `Đã đối soát thành công và cộng +${creditedAmount.toLocaleString("vi-VN")} ₫ vào ví thành viên${bonusSuffix}.`
          : "Đã đánh dấu bỏ qua giao dịch ngân hàng treo.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi đối soát giao dịch ngân hàng treo.",
    };
  }
}

export interface ExportAdminCsvResult {
  ok: boolean;
  message?: string;
  filename?: string;
  headers?: string[];
  rows?: Array<Array<string | number | null | undefined>>;
}

export async function exportAdminRecordsCsvAction(input: {
  tab: "orders" | "deposits" | "withdrawals" | "unmatched" | "ledger";
  q?: string;
  status?: string;
  provider?: string;
  type?: string;
}): Promise<ExportAdminCsvResult> {
  try {
    const ctx = await requireStaff();
    const rl = await checkRateLimit(
      "purchase",
      `admin-csv-export:${ctx.userId}`
    );
    if (!rl.allowed) {
      return {
        ok: false,
        message:
          "Thao tác xuất báo cáo CSV quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const UUID_IN_CHUNK_SIZE = 100;

    async function fetchProfileHandlesByIds(
      client: NonNullable<typeof supabase>,
      ids: string[]
    ): Promise<Map<string, string>> {
      const map = new Map<string, string>();
      if (ids.length === 0) return map;
      for (let i = 0; i < ids.length; i += UUID_IN_CHUNK_SIZE) {
        const chunk = ids.slice(i, i + UUID_IN_CHUNK_SIZE);
        const { data: uRows } = await client
          .from("profiles")
          .select("id, username, email")
          .in("id", chunk);
        for (const u of uRows ?? []) {
          map.set(u.id, `@${formatAccountHandle(u)}`);
        }
      }
      return map;
    }

    async function fetchProductNamesByIds(
      client: NonNullable<typeof supabase>,
      ids: string[]
    ): Promise<Map<string, string>> {
      const map = new Map<string, string>();
      if (ids.length === 0) return map;
      for (let i = 0; i < ids.length; i += UUID_IN_CHUNK_SIZE) {
        const chunk = ids.slice(i, i + UUID_IN_CHUNK_SIZE);
        const { data: pRows } = await client
          .from("products")
          .select("id, name")
          .in("id", chunk);
        for (const p of pRows ?? []) {
          map.set(p.id, p.name);
        }
      }
      return map;
    }

    const q = (input.q ?? "").trim().slice(0, 100);
    const status = (input.status ?? "").trim();
    const provider = (input.provider ?? "").trim();
    const txType = (input.type ?? "").trim();

    let matchedUserIds: string[] = [];
    const looksLikeSystemCode = /^(HLOI-|CART-|HLM|FT|SEPAY-|CARD-)/i.test(q);
    if (q && !looksLikeSystemCode) {
      const needle = q.startsWith("@") ? q.slice(1).trim() : q;
      if (needle) {
        const esc = `"%${escapePostgrestQuotedIlikePattern(needle)}%"`;
        const { data: uRows } = await supabase
          .from("profiles")
          .select("id")
          .or(`username.ilike.${esc},email.ilike.${esc},full_name.ilike.${esc}`)
          .limit(50);
        matchedUserIds = (uRows ?? []).map((u) => u.id);
      }
    }

    const dateTag = new Date().toISOString().slice(0, 10);

    if (input.tab === "orders") {
      const orderCsvHeaders = [
        "Mã đơn",
        "Mã lô giỏ hàng",
        "Khách hàng",
        "Sản phẩm",
        "Chế độ",
        "SL",
        "Tổng tiền (VND)",
        "Tiền mặt (VND)",
        "Tiền thưởng (VND)",
        "Trạng thái",
        "Thời gian tạo",
      ];

      let query = supabase
        .from("orders")
        .select(
          "id, order_code, batch_code, user_id, product_id, fulfillment_mode, quantity, total_amount, cash_paid, bonus_paid, status, created_at"
        )
        .order("created_at", { ascending: false })
        .limit(2000);

      if (q) {
        const esc = `"%${escapePostgrestQuotedIlikePattern(q)}%"`;
        const orParts = [
          `order_code.ilike.${esc}`,
          `batch_code.ilike.${esc}`,
          `customer_note.ilike.${esc}`,
        ];
        if (matchedUserIds.length > 0) {
          orParts.push(`user_id.in.(${matchedUserIds.join(",")})`);
        }
        query = query.or(orParts.join(","));
      }
      if (status === "actionable") {
        query = query
          .eq("fulfillment_mode", "manual")
          .in("status", ["pending_approval", "in_progress"]);
      } else if (status) {
        query = query.eq("status", status as OrderStatus);
      }

      const { data: rows, error } = await query;
      if (error) return { ok: false, message: "Không thể truy vấn danh sách đơn hàng." };
      const list = rows ?? [];
      const uIds = Array.from(new Set(list.map((r) => r.user_id)));
      const pIds = Array.from(new Set(list.map((r) => r.product_id)));
      const [uMap, pMap] = await Promise.all([
        fetchProfileHandlesByIds(supabase, uIds),
        fetchProductNamesByIds(supabase, pIds),
      ]);

      return {
        ok: true,
        filename: `ketstore-orders-${dateTag}.csv`,
        headers: orderCsvHeaders,
        rows: list.map((o) => [
          o.order_code,
          o.batch_code ?? "",
          uMap.get(o.user_id) ?? o.user_id,
          pMap.get(o.product_id) ?? o.product_id,
          o.fulfillment_mode === "auto" ? "Tự động" : "Thủ công",
          o.quantity,
          o.total_amount,
          o.cash_paid ?? o.total_amount,
          o.bonus_paid ?? 0,
          o.status,
          o.created_at,
        ]),
      };
    }

    if (input.tab === "deposits") {
      let query = supabase
        .from("deposits")
        .select(
          "id, app_trans_id, zp_trans_id, provider, transfer_note, user_id, amount, requested_amount, status, error_note, user_note, created_at"
        )
        .order("created_at", { ascending: false })
        .limit(2000);

      if (q) {
        const esc = `"%${escapePostgrestQuotedIlikePattern(q)}%"`;
        const orParts = [
          `app_trans_id.ilike.${esc}`,
          `zp_trans_id.ilike.${esc}`,
          `transfer_note.ilike.${esc}`,
        ];
        if (matchedUserIds.length > 0) {
          orParts.push(`user_id.in.(${matchedUserIds.join(",")})`);
        }
        query = query.or(orParts.join(","));
      }
      if (status) {
        query = query.eq("status", status as DepositStatus);
      }
      if (provider === "manual_bank" || provider === "scratch_card") {
        query = query.eq("provider", provider);
      }

      const { data: rows, error } = await query;
      if (error) return { ok: false, message: "Không thể truy vấn lịch sử nạp ví." };
      const list = rows ?? [];
      const uIds = Array.from(new Set(list.map((r) => r.user_id)));
      const uMap = await fetchProfileHandlesByIds(supabase, uIds);

      return {
        ok: true,
        filename: `ketstore-deposits-${dateTag}.csv`,
        headers: [
          "Mã GD",
          "Kênh nạp",
          "Mã CK / Thẻ",
          "Mã tham chiếu NH",
          "Người dùng",
          "Mệnh giá gốc (VND)",
          "Thực nhận vào ví (VND)",
          "Trạng thái",
          "Ghi chú",
          "Thời gian tạo",
        ],
        rows: list.map((d) => [
          d.app_trans_id,
          d.provider === "scratch_card"
            ? "Thẻ cào"
            : d.provider === "manual_bank"
              ? "VietQR Ngân hàng"
              : d.provider,
          d.transfer_note ?? "",
          d.zp_trans_id ?? "",
          uMap.get(d.user_id) ?? d.user_id,
          d.requested_amount ?? d.amount,
          d.amount,
          DEPOSIT_STATUS_LABELS[d.status],
          d.error_note ?? d.user_note ?? "",
          d.created_at,
        ]),
      };
    }

    if (input.tab === "withdrawals") {
      let query = supabase
        .from("withdrawal_requests")
        .select(
          "id, user_id, amount, bank_name, account_number, account_holder, status, user_note, admin_note, created_at"
        )
        .order("created_at", { ascending: false })
        .limit(2000);

      if (q) {
        const esc = `"%${escapePostgrestQuotedIlikePattern(q)}%"`;
        const orParts = [
          `bank_name.ilike.${esc}`,
          `account_number.ilike.${esc}`,
          `account_holder.ilike.${esc}`,
          `user_note.ilike.${esc}`,
        ];
        if (matchedUserIds.length > 0) {
          orParts.push(`user_id.in.(${matchedUserIds.join(",")})`);
        }
        query = query.or(orParts.join(","));
      }
      if (status) {
        query = query.eq(
          "status",
          status as "pending" | "completed" | "rejected" | "cancelled"
        );
      }

      const { data: rows, error } = await query;
      if (error) return { ok: false, message: "Không thể truy vấn yêu cầu rút tiền." };
      const list = rows ?? [];
      const uIds = Array.from(new Set(list.map((r) => r.user_id)));
      const uMap = await fetchProfileHandlesByIds(supabase, uIds);

      return {
        ok: true,
        filename: `ketstore-withdrawals-${dateTag}.csv`,
        headers: [
          "Người dùng",
          "Số tiền rút (VND)",
          "Ngân hàng",
          "Số tài khoản",
          "Chủ tài khoản",
          "Trạng thái",
          "Ghi chú xử lý",
          "Thời gian tạo",
        ],
        rows: list.map((w) => [
          uMap.get(w.user_id) ?? w.user_id,
          w.amount,
          w.bank_name,
          w.account_number,
          w.account_holder,
          w.status,
          w.admin_note || w.user_note || "",
          w.created_at,
        ]),
      };
    }

    if (input.tab === "unmatched") {
      let query = supabase
        .from("unmatched_bank_transfers")
        .select(
          "id, provider, bank_ref, amount, transfer_content, matched_user_id, matched_deposit_id, status, reason, admin_note, created_at"
        )
        .order("created_at", { ascending: false })
        .limit(2000);

      if (q) {
        const esc = `"%${escapePostgrestQuotedIlikePattern(q)}%"`;
        const orParts = [
          `bank_ref.ilike.${esc}`,
          `transfer_content.ilike.${esc}`,
          `reason.ilike.${esc}`,
        ];
        if (matchedUserIds.length > 0) {
          orParts.push(`matched_user_id.in.(${matchedUserIds.join(",")})`);
        }
        query = query.or(orParts.join(","));
      }
      if (
        status === "unmatched" ||
        status === "resolved" ||
        status === "ignored"
      ) {
        query = query.eq("status", status);
      }

      const { data: rows, error } = await query;
      if (error) {
        return {
          ok: false,
          message: "Không thể truy vấn danh sách giao dịch ngân hàng treo.",
        };
      }
      const list = rows ?? [];
      const uIds = Array.from(
        new Set(
          list
            .map((r) => r.matched_user_id)
            .filter((id): id is string => Boolean(id))
        )
      );
      const uMap = await fetchProfileHandlesByIds(supabase, uIds);

      return {
        ok: true,
        filename: `ketstore-unmatched-${dateTag}.csv`,
        headers: [
          "Mã tham chiếu NH",
          "Kênh",
          "Số tiền (VND)",
          "Nội dung CK",
          "Lý do treo",
          "Tài khoản khớp",
          "Mã đơn nạp khớp",
          "Trạng thái",
          "Ghi chú xử lý",
          "Thời gian tạo",
        ],
        rows: list.map((u) => [
          u.bank_ref,
          u.provider,
          u.amount,
          u.transfer_content ?? "",
          u.reason ?? "",
          u.matched_user_id ? (uMap.get(u.matched_user_id) ?? u.matched_user_id) : "",
          u.matched_deposit_id ?? "",
          u.status,
          u.admin_note ?? "",
          u.created_at,
        ]),
      };
    }

    let ledgerQuery = supabase
      .from("wallet_transactions")
      .select(
        "seq, user_id, actor_id, type, amount, balance_before, balance_after, note, created_at"
      )
      .order("seq", { ascending: false })
      .limit(2000);

    if (q) {
      const esc = `"%${escapePostgrestQuotedIlikePattern(q)}%"`;
      const orParts = [`note.ilike.${esc}`];
      if (matchedUserIds.length > 0) {
        orParts.push(
          `user_id.in.(${matchedUserIds.join(",")})`,
          `actor_id.in.(${matchedUserIds.join(",")})`
        );
      }
      ledgerQuery = ledgerQuery.or(orParts.join(","));
    }
    if (txType) {
      ledgerQuery = ledgerQuery.eq("type", txType as WalletTransactionType);
    }

    const { data: lRows, error: lErr } = await ledgerQuery;
    if (lErr) return { ok: false, message: "Không thể truy vấn sổ cái ví." };
    const lList = lRows ?? [];
    const uIds = Array.from(new Set(lList.map((r) => r.user_id)));
    const uMap = await fetchProfileHandlesByIds(supabase, uIds);

    return {
      ok: true,
      filename: `ketstore-ledger-${dateTag}.csv`,
      headers: [
        "Seq",
        "Người dùng",
        "Loại GD",
        "Biến động (VND)",
        "Trước (VND)",
        "Sau (VND)",
        "Ghi chú",
        "Thời gian",
      ],
      rows: lList.map((tx) => [
        tx.seq,
        uMap.get(tx.user_id) ?? tx.user_id,
        WALLET_TRANSACTION_TYPE_LABELS[tx.type],
        tx.amount,
        tx.balance_before,
        tx.balance_after,
        tx.note ?? "",
        tx.created_at,
      ]),
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi xuất tệp CSV." };
  }
}
