"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import { isBankWebhookConfigured } from "@/lib/payments/bank-webhook";
import { submitCardToChargingWsV2 } from "@/lib/payments/card-gateway";
import { handleCheckoutIntentSideEffects } from "@/lib/payments/checkout-intent-side-effects";
import { resolveEffectiveBankAccount } from "@/lib/payments/vietqr";
import { getLiveSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import {
  calculateScratchCardCreditVnd,
  resolveScratchCardRatePercent,
} from "@/lib/constants/payment";
import type {
  Database,
  Deposit,
  DepositStatus,
  Json,
  WithdrawalRequest,
  WithdrawalStatus,
} from "@/lib/supabase/types";
import { runAfterResponse } from "@/lib/utils/after-response";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import type { withdrawalRequestSchema } from "@/lib/validation/order";
import {
  createDepositAmountSchema,
  scratchCardDepositSchema,
  type ScratchCardDepositInput,
} from "@/lib/validation/payment";
import { validateCheckoutIntentServiceInputs } from "@/lib/validation/checkout-intent-server";

export interface CancelDepositActionResult {
  ok: boolean;
  message: string;
  deposit?: {
    id: string;
    app_trans_id: string;
    status: "cancelled";
  };
}

export interface CreateManualDepositInput {
  amount: number;
  userNote?: string;
  checkoutIntent?: Json | null;
  suppressInitialAlert?: boolean;
  replacePendingDepositId?: string | null;
}

export interface CreateManualDepositActionResult {
  ok: boolean;
  message: string;
  deposit?: Deposit;
}

export interface ConfirmManualDepositActionResult {
  ok: boolean;
  message: string;
  alreadyPaid?: boolean;
  userConfirmedAt?: string | null;
}

const VALID_DEPOSIT_STATUSES: readonly DepositStatus[] = [
  "pending",
  "paid",
  "expired",
  "failed",
  "cancelled",
];

function parseDepositFromRpc(raw: unknown): Deposit | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.user_id !== "string") {
    return null;
  }

  const rawStatus = typeof r.status === "string" ? r.status : "pending";
  const status: DepositStatus = (
    VALID_DEPOSIT_STATUSES as readonly string[]
  ).includes(rawStatus)
    ? (rawStatus as DepositStatus)
    : "pending";

  const strOrNull = (val: unknown): string | null =>
    typeof val === "string" ? val : null;

  return {
    id: r.id,
    user_id: r.user_id,
    provider: typeof r.provider === "string" ? r.provider : "manual_bank",
    amount: typeof r.amount === "number" ? r.amount : Number(r.amount ?? 0),
    requested_amount:
      typeof r.requested_amount === "number"
        ? r.requested_amount
        : r.requested_amount !== null && r.requested_amount !== undefined
          ? Number(r.requested_amount)
          : null,
    status,
    app_trans_id: typeof r.app_trans_id === "string" ? r.app_trans_id : "",
    zp_trans_id: strOrNull(r.zp_trans_id),
    order_url: strOrNull(r.order_url),
    qr_code: strOrNull(r.qr_code),
    raw_callback: null,
    error_note: strOrNull(r.error_note),
    transfer_note: strOrNull(r.transfer_note),
    user_note: strOrNull(r.user_note),
    checkout_intent: null,
    fulfilled_order_id: strOrNull(r.fulfilled_order_id),
    fulfilled_batch_code: strOrNull(r.fulfilled_batch_code),
    user_confirmed_at: strOrNull(r.user_confirmed_at),
    reviewed_by: strOrNull(r.reviewed_by),
    reviewed_at: strOrNull(r.reviewed_at),
    expires_at:
      typeof r.expires_at === "string"
        ? r.expires_at
        : new Date().toISOString(),
    paid_at: strOrNull(r.paid_at),
    last_queried_at: strOrNull(r.last_queried_at),
    created_at:
      typeof r.created_at === "string"
        ? r.created_at
        : new Date().toISOString(),
    updated_at:
      typeof r.updated_at === "string"
        ? r.updated_at
        : new Date().toISOString(),
  };
}

const depositIdSchema = z
  .string()
  .trim()
  .uuid("Mã giao dịch nạp tiền không hợp lệ.");

export async function createManualDepositAction(
  input: CreateManualDepositInput
): Promise<CreateManualDepositActionResult> {
  try {
    const ctx = await requireUser();

    const rl = await checkRateLimit("deposit", ctx.userId);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Bạn thao tác nạp tiền quá nhanh. Vui lòng thử lại sau 1 phút.",
      };
    }

    const settings = await getLiveSiteSettings();
    const bankReady =
      settings.bank_info.enabled &&
      (resolveEffectiveBankAccount(settings.bank_info) !== "" ||
        (settings.bank_info.qr_image_url ?? "").trim() !== "");
    if (!bankReady) {
      return {
        ok: false,
        message:
          "Kênh chuyển khoản ngân hàng đang tạm đóng hoặc chưa cấu hình số tài khoản.",
      };
    }

    const requestSchema = z.object({
      amount: createDepositAmountSchema(
        settings.deposit_min_vnd,
        settings.deposit_max_vnd
      ),
      userNote: z
        .string()
        .trim()
        .max(300, "Ghi chú người chuyển tối đa 300 ký tự.")
        .optional()
        .default(""),
    });

    const parsed = requestSchema.safeParse({
      amount: input.amount,
      userNote: input.userNote,
    });
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ??
          "Thông tin yêu cầu nạp tiền không hợp lệ.",
      };
    }

    let validReplaceDepositId: string | undefined;
    if (
      typeof input.replacePendingDepositId === "string" &&
      input.replacePendingDepositId.trim().length > 0
    ) {
      const parsedReplace = depositIdSchema.safeParse(
        input.replacePendingDepositId
      );
      if (!parsedReplace.success) {
        return {
          ok: false,
          message:
            parsedReplace.error.issues[0]?.message ??
            "Mã đơn nạp cũ cần thay thế không hợp lệ.",
        };
      }
      validReplaceDepositId = parsedReplace.data;
    }

    if (input.checkoutIntent !== undefined && input.checkoutIntent !== null) {
      if (
        typeof input.checkoutIntent !== "object" ||
        Array.isArray(input.checkoutIntent)
      ) {
        return {
          ok: false,
          message: "Dữ liệu đơn hàng đính kèm không hợp lệ.",
        };
      }
      if (JSON.stringify(input.checkoutIntent).length > 8192) {
        return {
          ok: false,
          message: "Dữ liệu đơn hàng đính kèm vượt quá giới hạn cho phép.",
        };
      }
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return {
        ok: false,
        message: "Chưa cấu hình kết nối Supabase.",
      };
    }

    if (input.checkoutIntent !== undefined && input.checkoutIntent !== null) {
      const intentValidation = await validateCheckoutIntentServiceInputs(
        supabase,
        input.checkoutIntent
      );
      if (!intentValidation.ok) {
        return {
          ok: false,
          message: intentValidation.error,
        };
      }
    }

    const rpcArgs: {
      p_amount: number;
      p_user_note: string;
      p_checkout_intent?: Json | null;
      p_replace_deposit_id?: string | null;
    } = {
      p_amount: parsed.data.amount,
      p_user_note: parsed.data.userNote,
    };
    if (input.checkoutIntent !== undefined && input.checkoutIntent !== null) {
      rpcArgs.p_checkout_intent = input.checkoutIntent;
    }
    if (validReplaceDepositId) {
      rpcArgs.p_replace_deposit_id = validReplaceDepositId;
    }

    const { data, error } = await supabase.rpc(
      "create_manual_deposit_request",
      rpcArgs as unknown as Database["public"]["Functions"]["create_manual_deposit_request"]["Args"]
    );

    if (error) {
      return {
        ok: false,
        message: mapRpcErrorToVietnamese(error),
      };
    }

    const deposit = parseDepositFromRpc(data);
    if (!deposit) {
      return {
        ok: false,
        message: "Không nhận được dữ liệu giao dịch hợp lệ từ máy chủ.",
      };
    }

    try {
      revalidatePath("/deposit");
      revalidatePath("/orders");
      revalidatePath("/admin");
      revalidatePath("/admin/transactions");
    } catch {
      // Ignore outside Next.js request context
    }

    if (!input.suppressInitialAlert) {
      runAfterResponse(() =>
        dispatchAdminAlert({
          kind: "deposit",
          title: `Yêu cầu nạp ví mới +${deposit.amount.toLocaleString("vi-VN")} ₫`,
          lines: [
            `Thành viên: @${ctx.username || "member"}`,
            `Mã chuyển khoản (HLM + 9 số): ${deposit.transfer_note ?? deposit.app_trans_id}`,
          ],
        })
      );
    }

    const bankWebhookOn = isBankWebhookConfigured();
    return {
      ok: true,
      message: bankWebhookOn
        ? `Đã tạo mã VietQR ${deposit.transfer_note ?? deposit.app_trans_id}! Hệ thống tự động đối soát sao kê và cộng ví trong ít giây ngay khi nhận chuyển khoản.`
        : `Đã khóa mã chuyển khoản ${deposit.transfer_note ?? deposit.app_trans_id}! Hãy quét mã VietQR rồi bấm "Tôi đã chuyển khoản — Gửi Admin duyệt".`,
      deposit,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return {
        ok: false,
        message: err.message,
      };
    }
    return {
      ok: false,
      message: "Đã xảy ra lỗi hệ thống khi tạo yêu cầu nạp tiền.",
    };
  }
}

export async function createScratchCardDepositAction(
  input: ScratchCardDepositInput
): Promise<CreateManualDepositActionResult> {
  try {
    const ctx = await requireUser();

    const rl = await checkRateLimit("deposit", `card:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Bạn gửi thẻ cào quá nhanh. Vui lòng thử lại sau 1 phút.",
      };
    }

    const parsed = scratchCardDepositSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ??
          "Thông tin thẻ cào không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return {
        ok: false,
        message: "Chưa cấu hình kết nối Supabase.",
      };
    }

    const { data, error } = await supabase.rpc(
      "create_scratch_card_deposit_request",
      {
        p_telco: parsed.data.telco,
        p_card_value: parsed.data.cardValue,
        p_serial_number: parsed.data.serialNumber,
        p_card_pin: parsed.data.cardPin,
        p_user_note: parsed.data.userNote,
      }
    );

    if (error) {
      return {
        ok: false,
        message: mapRpcErrorToVietnamese(error),
      };
    }

    const deposit = parseDepositFromRpc(data);
    if (!deposit) {
      return {
        ok: false,
        message: "Không nhận được dữ liệu thẻ cào hợp lệ từ máy chủ.",
      };
    }

    const settings = await getLiveSiteSettings();
    const activeRate = resolveScratchCardRatePercent(
      parsed.data.telco,
      settings.scratch_card_rates
    );
    const expectedCredit = calculateScratchCardCreditVnd(
      parsed.data.cardValue,
      activeRate
    );

    let finalDeposit = deposit;
    let gatewayHandledMessage: string | null = null;

    // Optional automated 24/7 ChargingWS v2 card gateway submission (graceful fallback to manual review)
    const admin = tryCreateAdminClient();
    if (admin) {
      try {
        const { data: gwCfg } = await admin
          .from("admin_private_settings")
          .select(
            "card_gateway_enabled, card_gateway_url, card_gateway_partner_id, card_gateway_partner_key"
          )
          .eq("id", 1)
          .maybeSingle();

        if (
          gwCfg?.card_gateway_enabled &&
          gwCfg.card_gateway_url?.trim() &&
          gwCfg.card_gateway_partner_id?.trim() &&
          gwCfg.card_gateway_partner_key?.trim()
        ) {
          const requestId = deposit.app_trans_id;
          const gwRes = await submitCardToChargingWsV2({
            apiUrl: gwCfg.card_gateway_url,
            partnerId: gwCfg.card_gateway_partner_id,
            partnerKey: gwCfg.card_gateway_partner_key,
            telco: parsed.data.telco,
            code: parsed.data.cardPin,
            serial: parsed.data.serialNumber,
            amount: parsed.data.cardValue,
            requestId,
          });

          if (gwRes.ok) {
            const { data: settled } = await admin.rpc(
              "settle_scratch_card_from_gateway",
              {
                p_app_trans_id: requestId,
                p_gateway_status: gwRes.statusCode,
                p_actual_card_value: gwRes.actualValue ?? parsed.data.cardValue,
                p_partner_trans_id: gwRes.gatewayTransId ?? null,
                p_message: gwRes.message || "",
                p_raw_callback: {
                  source: "immediate_submit",
                  status: gwRes.statusCode,
                  trans_id: gwRes.gatewayTransId,
                  message: gwRes.message,
                } as Json,
              }
            );

            const settledRec =
              settled && typeof settled === "object" && !Array.isArray(settled)
                ? (settled as Record<string, unknown>)
                : {};
            const creditedVnd =
              typeof settledRec.amount === "number" ? settledRec.amount : 0;

            if (
              gwRes.outcome === "approved" ||
              gwRes.outcome === "wrong_denomination"
            ) {
              await handleCheckoutIntentSideEffects(
                settledRec.checkout_intent_outcome,
                {
                  source: "Cổng gạch thẻ tự động 24/7",
                  depositId: deposit.id,
                  amount: creditedVnd || deposit.amount,
                }
              ).catch(() => null);
              finalDeposit = {
                ...deposit,
                status: "paid",
                amount: creditedVnd || deposit.amount,
              };
              gatewayHandledMessage =
                gwRes.outcome === "approved"
                  ? `Gạch thẻ tự động thành công! Đã cộng +${(creditedVnd || deposit.amount).toLocaleString("vi-VN")} ₫ vào Ví của bạn.`
                  : `Thẻ đúng nhưng sai mệnh giá (thực tế: ${(gwRes.actualValue ?? parsed.data.cardValue).toLocaleString("vi-VN")} ₫) — đã áp dụng mức phạt sai mệnh giá và cộng +${creditedVnd.toLocaleString("vi-VN")} ₫ vào Ví.`;
            } else if (gwRes.outcome === "rejected") {
              finalDeposit = {
                ...deposit,
                status: "failed",
                error_note:
                  gwRes.message || "Thẻ không hợp lệ hoặc đã sử dụng.",
              };
              gatewayHandledMessage = `Thẻ cào bị từ chối: ${gwRes.message || "Mã thẻ/Seri không hợp lệ hoặc đã sử dụng."}`;
            } else {
              gatewayHandledMessage = `Đã gửi thẻ ${parsed.data.telco} ${parsed.data.cardValue.toLocaleString("vi-VN")} ₫ tới cổng gạch thẻ tự động 24/7 — hệ thống sẽ tự cộng +${deposit.amount.toLocaleString("vi-VN")} ₫ (${activeRate}%) trong 15–60 giây.`;
            }
          }
        }
      } catch {
        // Graceful fallback: keep pending for manual Owner Admin review
      }
    }

    try {
      revalidatePath("/deposit");
      revalidatePath("/orders");
      revalidatePath("/admin");
      revalidatePath("/admin/transactions");
    } catch {
      // Ignore outside Next.js request context
    }

    runAfterResponse(() =>
      dispatchAdminAlert({
        kind: "deposit",
        title: `Yêu cầu nạp thẻ cào mới (${parsed.data.telco} ${parsed.data.cardValue.toLocaleString("vi-VN")} ₫ → +${expectedCredit.toLocaleString("vi-VN")} ₫)`,
        lines: [
          `Thành viên: @${ctx.username || "member"}`,
          `Thẻ: ${deposit.transfer_note ?? deposit.app_trans_id}`,
          `Trạng thái: ${finalDeposit.status === "paid" ? "Đã gạch thẻ tự động" : finalDeposit.status === "failed" ? "Từ chối tự động" : "Chờ duyệt"}`,
          `Quản lý tại: /admin/transactions?tab=deposits&approveDeposit=${deposit.id}`,
        ],
      })
    );

    return {
      ok: true,
      message:
        gatewayHandledMessage ??
        `Đã gửi thẻ ${parsed.data.telco} ${parsed.data.cardValue.toLocaleString("vi-VN")} ₫! Admin sẽ kiểm tra duyệt tay và cộng +${deposit.amount.toLocaleString("vi-VN")} ₫ (${activeRate}%) vào Ví của bạn.`,
      deposit: finalDeposit,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return {
        ok: false,
        message: err.message,
      };
    }
    return {
      ok: false,
      message: "Đã xảy ra lỗi hệ thống khi gửi thẻ cào.",
    };
  }
}

export async function confirmManualDepositTransferredAction(
  depositId: string
): Promise<ConfirmManualDepositActionResult> {
  try {
    const ctx = await requireUser();

    const rl = await checkRateLimit("deposit", `confirm-dep:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message:
          "Bạn đã gửi xác nhận gần đây. Vui lòng đợi ít giây để Admin kiểm tra.",
      };
    }

    const parsedId = depositIdSchema.safeParse(depositId);
    if (!parsedId.success) {
      return {
        ok: false,
        message:
          parsedId.error.issues[0]?.message ?? "Mã giao dịch không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return {
        ok: false,
        message: "Chưa cấu hình kết nối Supabase.",
      };
    }

    const { data, error } = await supabase.rpc(
      "confirm_manual_deposit_transferred",
      {
        p_deposit_id: parsedId.data,
      }
    );

    if (error) {
      return {
        ok: false,
        message: mapRpcErrorToVietnamese(error),
      };
    }

    const rec =
      data && typeof data === "object" && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : {};
    const alreadyPaid = rec.already_paid === true;
    const transferNote =
      typeof rec.transfer_note === "string" ? rec.transfer_note : "";
    const amount = typeof rec.amount === "number" ? rec.amount : 0;
    const userConfirmedAt =
      typeof rec.user_confirmed_at === "string"
        ? rec.user_confirmed_at
        : new Date().toISOString();

    if (!alreadyPaid) {
      runAfterResponse(() =>
        dispatchAdminAlert({
          kind: "deposit",
          title: `Khách báo đã chuyển khoản +${amount.toLocaleString("vi-VN")} ₫`,
          lines: [
            `Thành viên: @${ctx.username || "member"}`,
            `Mã đối soát: ${transferNote || parsedId.data}`,
            `Duyệt nhanh: /admin?approveDeposit=${parsedId.data}`,
          ],
        })
      );
    }

    try {
      revalidatePath("/deposit");
      revalidatePath("/orders");
      revalidatePath("/admin");
      revalidatePath("/admin/transactions");
    } catch {
      // Ignore outside Next.js request context
    }

    if (alreadyPaid) {
      return {
        ok: true,
        alreadyPaid: true,
        userConfirmedAt,
        message: "Đơn nạp này đã được xác nhận và cộng tiền vào ví thành công!",
      };
    }

    const bankWebhookOn = isBankWebhookConfigured();
    return {
      ok: true,
      alreadyPaid: false,
      userConfirmedAt,
      message: bankWebhookOn
        ? "Đã ghi nhận xác nhận chuyển khoản! Hệ thống đang đối soát tự động sao kê ngân hàng."
        : "Đã gửi thông báo khẩn tới Admin! Số dư sẽ được cộng ngay khi Admin đối soát sao kê và bạn sẽ nhận thông báo tại chuông.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Đã xảy ra lỗi khi xác nhận chuyển khoản.",
    };
  }
}

export async function cancelPendingDepositAction(
  depositId: string
): Promise<CancelDepositActionResult> {
  try {
    const ctx = await requireUser();

    const rl = await checkRateLimit("purchase", `cancel-deposit:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít giây.",
      };
    }

    const parsedId = depositIdSchema.safeParse(depositId);
    if (!parsedId.success) {
      return {
        ok: false,
        message:
          parsedId.error.issues[0]?.message ?? "Mã giao dịch không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return {
        ok: false,
        message: "Chưa cấu hình kết nối Supabase.",
      };
    }

    const { data, error } = await supabase.rpc("cancel_my_pending_deposit", {
      p_deposit_id: parsedId.data,
    });

    if (error) {
      return {
        ok: false,
        message: mapRpcErrorToVietnamese(error),
      };
    }

    try {
      revalidatePath("/deposit");
      revalidatePath("/orders");
      revalidatePath("/admin");
      revalidatePath("/admin/transactions");
    } catch {
      // Ignore outside Next.js request context
    }

    const record =
      data && typeof data === "object" && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : {};

    return {
      ok: true,
      message: "Đã hủy giao dịch nạp tiền đang chờ thanh toán.",
      deposit: {
        id: typeof record.id === "string" ? record.id : parsedId.data,
        app_trans_id:
          typeof record.app_trans_id === "string" ? record.app_trans_id : "",
        status: "cancelled",
      },
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return {
        ok: false,
        message: err.message,
      };
    }
    return {
      ok: false,
      message: "Đã xảy ra lỗi hệ thống khi hủy giao dịch chờ.",
    };
  }
}

export interface WithdrawalActionResult {
  ok: boolean;
  message: string;
  balanceAfter?: number;
  withdrawal?: WithdrawalRequest;
}

export async function createWithdrawalRequestAction(
  _input: z.input<typeof withdrawalRequestSchema>
): Promise<WithdrawalActionResult> {
  try {
    await requireUser();
    void _input;
    return {
      ok: false,
      message: "Tính năng rút tiền hiện đã ngừng hỗ trợ trên hệ thống.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Tính năng rút tiền hiện đã ngừng hỗ trợ trên hệ thống.",
    };
  }
}

export async function cancelMyWithdrawalAction(
  requestId: string
): Promise<WithdrawalActionResult> {
  try {
    const ctx = await requireUser();

    const rl = await checkRateLimit(
      "purchase",
      `cancel-withdraw:${ctx.userId}`
    );
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít giây.",
      };
    }

    const parsedId = depositIdSchema.safeParse(requestId);
    if (!parsedId.success) {
      return {
        ok: false,
        message: "Mã yêu cầu rút tiền không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return {
        ok: false,
        message: "Chưa cấu hình kết nối Supabase.",
      };
    }

    const { data, error } = await supabase.rpc(
      "cancel_my_withdrawal_request",
      { p_request_id: parsedId.data }
    );

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    const rec =
      data && typeof data === "object" && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : {};
    const balanceAfter =
      typeof rec.balance_after === "number" ? rec.balance_after : undefined;

    let fetchedRow: WithdrawalRequest | undefined;
    const { data: row } = await supabase
      .from("withdrawal_requests")
      .select("*")
      .eq("id", parsedId.data)
      .maybeSingle();
    if (row) fetchedRow = row;

    try {
      revalidatePath("/deposit");
      revalidatePath("/transactions");
      revalidatePath("/account");
      revalidatePath("/admin");
      revalidatePath("/admin/transactions");
    } catch {
      // Ignore outside request context
    }

    return {
      ok: true,
      message: "Đã hủy yêu cầu rút tiền và hoàn 100% số tiền về Ví.",
      balanceAfter,
      withdrawal:
        fetchedRow ??
        ({
          id: parsedId.data,
          status: "cancelled" as WithdrawalStatus,
        } as WithdrawalRequest),
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Đã xảy ra lỗi hệ thống khi hủy yêu cầu rút tiền.",
    };
  }
}
