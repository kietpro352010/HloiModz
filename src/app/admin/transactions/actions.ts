"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAdminAuditLog } from "@/lib/admin/audit";
import {
  AuthorizationError,
  evaluateStaffAccess,
  requirePermission,
  requireStaff,
} from "@/lib/auth/guards";
import { isProductOwnedBySeller, isSellerProfile } from "@/lib/auth/roles";
import { formatAccountHandle } from "@/lib/auth/username";
import { handleCheckoutIntentSideEffects } from "@/lib/payments/checkout-intent-side-effects";
import { reconcileDepositRecord } from "@/lib/payments/zalopay";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type {
  DepositStatus,
  OrderStatus,
  WalletTransactionType,
} from "@/lib/supabase/types";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import { checkRateLimit, getClientIp } from "@/lib/utils/rate-limit";
import { escapeIlikePattern } from "@/lib/utils/store-search";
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

export interface ReconcileDepositAdminResult {
  ok: boolean;
  message: string;
  outcomeAction?: string;
}

export async function reconcileSingleDepositAdminAction(
  depositId: string
): Promise<ReconcileDepositAdminResult> {
  try {
    const ctx = await requirePermission("manage_deposits");
    const rl = await checkRateLimit("purchase", `admin-reconcile:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message:
          "Thao tác đối soát ZaloPay quá nhanh. Vui lòng đợi ít giây rồi thử lại.",
      };
    }
    const validId = z.string().uuid("Mã giao dịch nạp tiền không hợp lệ.").safeParse(depositId);
    if (!validId.success) {
      return { ok: false, message: "Mã giao dịch nạp tiền không hợp lệ." };
    }

    const admin = tryCreateAdminClient();
    if (!admin) {
      return {
        ok: false,
        message: "Chưa cấu hình quyền dịch vụ máy chủ để thực hiện đối soát ZaloPay.",
      };
    }

    const { data: deposit, error: fetchError } = await admin
      .from("deposits")
      .select("*")
      .eq("id", validId.data)
      .maybeSingle();

    if (fetchError || !deposit) {
      return { ok: false, message: "Không tìm thấy giao dịch nạp tiền." };
    }

    if (deposit.provider !== "zalopay") {
      return {
        ok: false,
        message:
          "Giao dịch chuyển khoản duyệt tay không sử dụng đối soát ZaloPay tự động.",
      };
    }

    const outcome = await reconcileDepositRecord(deposit, {
      admin,
      throttleMs: 0,
      allowExpiredRecovery: true,
    });

    const supabase = await tryCreateClient();
    if (supabase) {
      await writeAdminAuditLog(supabase, {
        actorId: ctx.userId,
        action: "admin_reconcile_deposit",
        targetType: "deposit",
        targetId: deposit.id,
        oldData: {
          status: deposit.status,
          app_trans_id: deposit.app_trans_id,
        },
        newData: {
          status: outcome.deposit.status,
          outcome_action: outcome.action,
          queried: outcome.queried,
          credited: outcome.credited,
        },
        reason: "Đối soát thủ công từ trang quản trị",
      });
    }

    revalidatePath("/admin/transactions");
    revalidatePath("/admin");
    revalidatePath("/admin/users");
    revalidatePath("/deposit");
    revalidatePath("/transactions");
    revalidatePath("/account");

    const messageByAction: Record<typeof outcome.action, string> = {
      credited: `Đối soát thành công: đã cộng ${deposit.amount.toLocaleString("vi-VN")} ₫ vào ví.`,
      expired: "Giao dịch đã quá hạn và được chuyển sang trạng thái hết hạn (expired).",
      failed: "ZaloPay báo giao dịch thất bại (failed).",
      pending: outcome.queried
        ? "Đã truy vấn ZaloPay: giao dịch vẫn đang chờ thanh toán."
        : "ZaloPay chưa cấu hình khóa API; giao dịch giữ trạng thái chờ.",
      unchanged: "Giao dịch đã được xử lý trước đó.",
    };

    return {
      ok: true,
      outcomeAction: outcome.action,
      message: messageByAction[outcome.action],
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi đối soát giao dịch nạp tiền.",
    };
  }
}

export async function adminApproveManualDepositAction(
  input: ApproveManualDepositInput
): Promise<{ ok: boolean; message: string }> {
  try {
    const ctx = await requirePermission("manage_deposits");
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

    const { data, error } = await supabase.rpc(
      "admin_approve_manual_deposit",
      {
        p_deposit_id: parsed.data.depositId,
        p_note: parsed.data.note,
      }
    );

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    const payload = (data ?? {}) as {
      already_paid?: boolean;
      amount?: number;
      bonus_credited?: number;
      bonus_amount?: number;
      checkout_intent_outcome?: unknown;
    };
    const alreadyPaid = Boolean(payload.already_paid);
    const amount = Number(payload.amount ?? 0);
    const rawBonus = payload.bonus_credited ?? payload.bonus_amount;
    const bonusAmount = Number(rawBonus ?? 0);

    if (!alreadyPaid) {
      await handleCheckoutIntentSideEffects(payload.checkout_intent_outcome, {
        source: "Admin duyệt nạp VietQR",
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
            ip_address: ip,
            reviewed_at: new Date().toISOString(),
          },
          reason: parsed.data.note || "Admin duyệt nạp tiền thủ công",
          ipAddress: ip === "unknown" ? null : ip,
        });
      }
    }

    revalidatePath("/admin/transactions");
    revalidatePath("/admin");
    revalidatePath("/admin/users");
    revalidatePath("/deposit");
    revalidatePath("/transactions");
    revalidatePath("/account");

    const bonusSuffix =
      bonusAmount > 0
        ? ` (kèm +${bonusAmount.toLocaleString("vi-VN")} ₫ thưởng nạp)`
        : "";

    return {
      ok: true,
      message: alreadyPaid
        ? "Giao dịch nạp tiền này đã được xác nhận trước đó."
        : `Đã duyệt nạp tiền và cộng ${amount.toLocaleString("vi-VN")} ₫ vào ví thành viên${bonusSuffix}.`,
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
): Promise<{ ok: boolean; message: string }> {
  try {
    const ctx = await requirePermission("manage_deposits");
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

    const { error } = await supabase.rpc("admin_reject_manual_deposit", {
      p_deposit_id: parsed.data.depositId,
      p_reason: parsed.data.reason,
    });

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    revalidatePath("/admin/transactions");
    revalidatePath("/admin");
    revalidatePath("/admin/users");
    revalidatePath("/deposit");
    revalidatePath("/transactions");
    revalidatePath("/account");

    return {
      ok: true,
      message: "Đã từ chối yêu cầu nạp tiền chuyển khoản.",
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
    const ctx = await requirePermission("manage_deposits");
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
    revalidatePath("/transactions");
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
): Promise<{ ok: boolean; message: string }> {
  try {
    const ctx = await requirePermission("manage_deposits");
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

        // Use service-role lookup client so Scoped Staff with `manage_deposits`
        // are not blocked by `profiles_select_self_or_admin` RLS when resolving `@username` / `email`.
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
    revalidatePath("/admin");
    revalidatePath("/admin/users");
    revalidatePath("/deposit");
    revalidatePath("/transactions");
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
    const isSeller = isSellerProfile(ctx.profile);
    const canOrders = evaluateStaffAccess(ctx.profile, "manage_orders").ok;
    const canDeposits =
      !isSeller && evaluateStaffAccess(ctx.profile, "manage_deposits").ok;
    const canUsers =
      !isSeller && evaluateStaffAccess(ctx.profile, "manage_users").ok;

    if (input.tab === "orders" && !canOrders) {
      return { ok: false, message: "Bạn không có quyền xuất dữ liệu đơn hàng." };
    }
    if (
      (input.tab === "deposits" ||
        input.tab === "withdrawals" ||
        input.tab === "unmatched") &&
      !canDeposits
    ) {
      return {
        ok: false,
        message: "Bạn không có quyền xuất dữ liệu nạp / rút ví.",
      };
    }
    if (input.tab === "ledger" && !canDeposits && !canUsers) {
      return {
        ok: false,
        message: "Bạn không có quyền xuất dữ liệu sổ cái ví.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const db = isSeller ? (tryCreateAdminClient() ?? supabase) : supabase;

    const q = (input.q ?? "").trim().slice(0, 100);
    const status = (input.status ?? "").trim();
    const txType = (input.type ?? "").trim();

    let matchedUserIds: string[] = [];
    if (q && !isSeller) {
      const needle = q.startsWith("@") ? q.slice(1).trim() : q;
      if (needle) {
        const esc = `"%${escapeIlikePattern(needle)}%"`;
        const { data: uRows } = await db
          .from("profiles")
          .select("id")
          .or(`username.ilike.${esc},email.ilike.${esc},full_name.ilike.${esc}`)
          .limit(50);
        matchedUserIds = (uRows ?? []).map((u) => u.id);
      }
    }

    const dateTag = new Date().toISOString().slice(0, 10);

    if (input.tab === "orders") {
      let sellerProductIds: string[] | null = null;
      if (isSeller) {
        const { data: sellerProductsRaw } = await db
          .from("products")
          .select("id, product_specs")
          .contains("product_specs", { seller_id: ctx.userId });
        sellerProductIds = (sellerProductsRaw ?? [])
          .filter((p) => isProductOwnedBySeller(p, ctx.userId))
          .map((p) => p.id);
        if (sellerProductIds.length === 0) {
          return {
            ok: true,
            filename: `hloi-orders-${dateTag}.csv`,
            headers: [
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
            ],
            rows: [],
          };
        }
      }

      let query = db
        .from("orders")
        .select(
          "id, order_code, batch_code, user_id, product_id, fulfillment_mode, quantity, total_amount, cash_paid, bonus_paid, status, created_at"
        )
        .order("created_at", { ascending: false })
        .limit(2000);

      if (sellerProductIds) {
        query = query.in("product_id", sellerProductIds);
      }

      if (q) {
        const esc = `"%${escapeIlikePattern(q)}%"`;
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
      const [uRes, pRes] = await Promise.all([
        uIds.length > 0
          ? db.from("profiles").select("id, username, email").in("id", uIds)
          : Promise.resolve({ data: [] }),
        pIds.length > 0
          ? db.from("products").select("id, name").in("id", pIds)
          : Promise.resolve({ data: [] }),
      ]);
      const uMap = new Map(
        (uRes.data ?? []).map((u) => [u.id, `@${formatAccountHandle(u)}`])
      );
      const pMap = new Map((pRes.data ?? []).map((p) => [p.id, p.name]));

      return {
        ok: true,
        filename: `hloi-orders-${dateTag}.csv`,
        headers: [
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
        ],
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
          "id, app_trans_id, zp_trans_id, provider, transfer_note, user_id, amount, status, error_note, user_note, created_at"
        )
        .order("created_at", { ascending: false })
        .limit(2000);

      if (q) {
        const esc = `"%${escapeIlikePattern(q)}%"`;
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

      const { data: rows, error } = await query;
      if (error) return { ok: false, message: "Không thể truy vấn lịch sử nạp ví." };
      const list = rows ?? [];
      const uIds = Array.from(new Set(list.map((r) => r.user_id)));
      const { data: uRows } =
        uIds.length > 0
          ? await supabase.from("profiles").select("id, username, email").in("id", uIds)
          : { data: [] };
      const uMap = new Map(
        (uRows ?? []).map((u) => [u.id, `@${formatAccountHandle(u)}`])
      );

      return {
        ok: true,
        filename: `hloi-deposits-${dateTag}.csv`,
        headers: [
          "Mã GD",
          "Kênh nạp",
          "Mã CK",
          "Mã tham chiếu NH",
          "Người dùng",
          "Số tiền (VND)",
          "Trạng thái",
          "Ghi chú",
          "Thời gian tạo",
        ],
        rows: list.map((d) => [
          d.app_trans_id,
          d.provider,
          d.transfer_note ?? "",
          d.zp_trans_id ?? "",
          uMap.get(d.user_id) ?? d.user_id,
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
        const esc = `"%${escapeIlikePattern(q)}%"`;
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
      const { data: uRows } =
        uIds.length > 0
          ? await supabase.from("profiles").select("id, username, email").in("id", uIds)
          : { data: [] };
      const uMap = new Map(
        (uRows ?? []).map((u) => [u.id, `@${formatAccountHandle(u)}`])
      );

      return {
        ok: true,
        filename: `hloi-withdrawals-${dateTag}.csv`,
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
        const esc = `"%${escapeIlikePattern(q)}%"`;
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
      const { data: uRows } =
        uIds.length > 0
          ? await supabase
              .from("profiles")
              .select("id, username, email")
              .in("id", uIds)
          : { data: [] };
      const uMap = new Map(
        (uRows ?? []).map((u) => [u.id, `@${formatAccountHandle(u)}`])
      );

      return {
        ok: true,
        filename: `hloi-unmatched-${dateTag}.csv`,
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
      const esc = `"%${escapeIlikePattern(q)}%"`;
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
    const { data: uRows } =
      uIds.length > 0
        ? await supabase.from("profiles").select("id, username, email").in("id", uIds)
        : { data: [] };
    const uMap = new Map(
      (uRows ?? []).map((u) => [u.id, `@${formatAccountHandle(u)}`])
    );

    return {
      ok: true,
      filename: `hloi-ledger-${dateTag}.csv`,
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
