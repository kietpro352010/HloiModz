import { NextResponse, type NextRequest } from "next/server";
import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import {
  ZALOPAY_QUERY_THROTTLE_MS,
  reconcileDepositRecord,
} from "@/lib/payments/zalopay";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import { depositStatusQuerySchema } from "@/lib/validation/payment";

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
        { error: parsed.error.issues[0]?.message ?? "Mã giao dịch không hợp lệ." },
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
      .select("*")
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

    const outcome = await reconcileDepositRecord(deposit, {
      admin,
      throttleMs: ZALOPAY_QUERY_THROTTLE_MS,
    });

    const { data: latestProfile } = await admin
      .from("profiles")
      .select("balance, bonus_balance")
      .eq("id", ctx.userId)
      .maybeSingle();

    return jsonNoStore({
      deposit: {
        ...outcome.deposit,
        raw_callback: null,
        checkout_intent: null,
      },
      balance: latestProfile?.balance ?? ctx.profile.balance,
      bonusBalance:
        latestProfile?.bonus_balance ?? ctx.profile.bonus_balance ?? 0,
      queried: outcome.queried,
      credited: outcome.credited,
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
