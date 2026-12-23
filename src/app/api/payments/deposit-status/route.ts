import { NextResponse, type NextRequest } from "next/server";
import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import { depositStatusQuerySchema } from "@/lib/validation/payment";

const DEPOSIT_STATUS_SELECT_COLUMNS =
  "id, user_id, amount, requested_amount, provider, app_trans_id, zp_trans_id, status, transfer_note, user_note, error_note, paid_at, expires_at, user_confirmed_at, fulfilled_order_id, fulfilled_batch_code, created_at, updated_at";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
} as const;

function jsonNoStore(body: unknown, init?: ResponseInit): NextResponse {
  return NextResponse.json(body, {
    ...init,
    headers: {
      ...NO_STORE_HEADERS,
      ...(init?.headers ?? {}),
    },
  });
}

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireUser();

    const rl = await checkRateLimit("status", ctx.userId);
    if (!rl.allowed) {
      const retryAfter = Math.max(
        1,
        Math.ceil((rl.resetAt.getTime() - Date.now()) / 1000)
      );
      return jsonNoStore(
        { error: "Bạn kiểm tra trạng thái quá nhanh. Vui lòng chờ giây lát." },
        { status: 429, headers: { "Retry-After": String(retryAfter) } }
      );
    }

    const parsed = depositStatusQuerySchema.safeParse({
      depositId: request.nextUrl.searchParams.get("depositId") ?? "",
    });
    if (!parsed.success) {
      return jsonNoStore(
        {
          error: parsed.error.issues[0]?.message ?? "Mã giao dịch không hợp lệ.",
        },
        { status: 400 }
      );
    }

    const admin = tryCreateAdminClient();
    if (!admin) {
      return jsonNoStore(
        { error: "Chưa cấu hình kết nối máy chủ cơ sở dữ liệu." },
        { status: 503 }
      );
    }

    const { data: deposit, error: fetchError } = await admin
      .from("deposits")
      .select(DEPOSIT_STATUS_SELECT_COLUMNS)
      .eq("id", parsed.data.depositId)
      .eq("user_id", ctx.userId)
      .maybeSingle();

    if (fetchError) {
      return jsonNoStore(
        { error: "Không thể truy vấn giao dịch nạp tiền." },
        { status: 500 }
      );
    }

    if (!deposit) {
      return jsonNoStore(
        { error: "Không tìm thấy giao dịch nạp tiền." },
        { status: 404 }
      );
    }

    let currentDeposit = deposit;
    if (
      currentDeposit.status === "pending" &&
      currentDeposit.expires_at &&
      Number.isFinite(Date.parse(currentDeposit.expires_at)) &&
      Date.parse(currentDeposit.expires_at) <= Date.now()
    ) {
      const { data: expiredRow } = await admin
        .from("deposits")
        .update({ status: "expired", checkout_intent: null })
        .eq("id", currentDeposit.id)
        .eq("status", "pending")
        .select(DEPOSIT_STATUS_SELECT_COLUMNS)
        .maybeSingle();
      if (expiredRow) {
        currentDeposit = expiredRow;
        if (expiredRow.provider === "scratch_card") {
          try {
            await admin
              .from("scratch_card_secrets")
              .delete()
              .eq("deposit_id", expiredRow.id);
          } catch {
            // Best-effort cleanup; next submission also purges expired secrets atomically
          }
        }
      } else {
        // Conditional UPDATE matched 0 rows (e.g. SePay webhook concurrently transitioned deposit to 'paid'):
        // re-SELECT so caller sees the fresh terminal status instead of stale 'pending'.
        const { data: freshDeposit } = await admin
          .from("deposits")
          .select(DEPOSIT_STATUS_SELECT_COLUMNS)
          .eq("id", currentDeposit.id)
          .eq("user_id", ctx.userId)
          .maybeSingle();
        if (freshDeposit) {
          currentDeposit = freshDeposit;
        }
      }
    }

    let latestBalance = ctx.profile.balance;
    let latestBonusBalance = ctx.profile.bonus_balance ?? 0;
    if (currentDeposit.status === "paid") {
      const { data: latestProfile } = await admin
        .from("profiles")
        .select("balance, bonus_balance")
        .eq("id", ctx.userId)
        .maybeSingle();
      if (latestProfile) {
        latestBalance = latestProfile.balance;
        latestBonusBalance = latestProfile.bonus_balance ?? 0;
      }
    }

    return jsonNoStore({
      deposit: {
        ...currentDeposit,
        raw_callback: null,
        checkout_intent: null,
      },
      balance: latestBalance,
      bonusBalance: latestBonusBalance,
    });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return jsonNoStore(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return jsonNoStore(
      { error: "Không thể kiểm tra trạng thái giao dịch." },
      { status: 500 }
    );
  }
}
