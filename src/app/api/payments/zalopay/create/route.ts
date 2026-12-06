import { NextResponse, type NextRequest } from "next/server";
import { AuthorizationError, requireUser } from "@/lib/auth/guards";
import { formatAccountHandle } from "@/lib/auth/username";
import { readBoundedJsonBody } from "@/lib/http/request-guard";
import {
  ZALOPAY_DEPOSIT_TTL_MS,
  ZALOPAY_EXPIRE_GRACE_MS,
  ZaloPayProvider,
  generateAppTransId,
  getZaloPayCallbackUrl,
} from "@/lib/payments/zalopay";
import {
  buildAbsoluteUrlForBase,
  resolveRequestBaseUrl,
} from "@/lib/seo/site-url";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import type { Deposit, Json } from "@/lib/supabase/types";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import {
  MAX_PENDING_DEPOSITS_PER_USER,
  createDepositRequestSchema,
} from "@/lib/validation/payment";

function getSiteOrigin(request: NextRequest): string {
  return resolveRequestBaseUrl(request);
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireUser();

    const rl = await checkRateLimit("deposit", ctx.userId);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Bạn thao tác quá nhanh. Vui lòng thử lại sau 1 phút." },
        { status: 429 }
      );
    }

    if (!ZaloPayProvider.isConfigured()) {
      return NextResponse.json(
        {
          error: "Chưa cấu hình khóa ZaloPay API",
          configured: false,
        },
        { status: 503 }
      );
    }

    const admin = tryCreateAdminClient();
    if (!admin) {
      return NextResponse.json(
        { error: "Chưa cấu hình kết nối máy chủ cơ sở dữ liệu." },
        { status: 503 }
      );
    }

    const parsedBody = await readBoundedJsonBody(request, 16_384);
    if (!parsedBody.ok) {
      return NextResponse.json(
        {
          error:
            parsedBody.reason === "payload_too_large"
              ? "Dữ liệu yêu cầu vượt quá kích thước cho phép."
              : "Dữ liệu yêu cầu không hợp lệ.",
        },
        { status: parsedBody.status }
      );
    }
    const rawBody = parsedBody.data;

    const settings = await getSiteSettings();
    const schema = createDepositRequestSchema(
      settings.deposit_min_vnd,
      settings.deposit_max_vnd
    );
    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message ?? "Số tiền nạp không hợp lệ.";
      return NextResponse.json({ error: firstIssue }, { status: 400 });
    }

    const amount = parsed.data.amount;
    const appTransId = generateAppTransId();
    const expiresAt = new Date(Date.now() + ZALOPAY_DEPOSIT_TTL_MS).toISOString();
    const rawRecord =
      rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)
        ? (rawBody as Record<string, unknown>)
        : null;
    const rawCheckoutIntent =
      rawRecord?.checkoutIntent ?? rawRecord?.checkout_intent ?? null;
    const checkoutIntent: Json | null =
      rawCheckoutIntent &&
      typeof rawCheckoutIntent === "object" &&
      !Array.isArray(rawCheckoutIntent)
        ? (rawCheckoutIntent as Json)
        : null;

    let insertedDeposit: Deposit | null = null;

    if (typeof (admin as { rpc?: unknown }).rpc === "function") {
      const rpcRes = await admin.rpc("create_zalopay_deposit_request", {
        p_user_id: ctx.userId,
        p_amount: amount,
        p_app_trans_id: appTransId,
        p_ttl_seconds: Math.round(ZALOPAY_DEPOSIT_TTL_MS / 1000),
        p_grace_seconds: Math.round(ZALOPAY_EXPIRE_GRACE_MS / 1000),
        p_checkout_intent: checkoutIntent,
      });

      if (!rpcRes.error && rpcRes.data) {
        insertedDeposit = rpcRes.data as unknown as Deposit;
      } else if (rpcRes.error) {
        const errCode = String((rpcRes.error as { code?: unknown }).code ?? "");
        const errMsg = `${rpcRes.error.message ?? ""} ${rpcRes.error.details ?? ""}`;
        const isMissingRpc =
          errCode === "PGRST202" ||
          errCode === "42883" ||
          errMsg.includes("create_zalopay_deposit_request");

        if (!isMissingRpc) {
          const isBusinessLimit =
            errMsg.includes("TOO_MANY_PENDING_DEPOSITS") ||
            errMsg.includes("INVALID_AMOUNT") ||
            errMsg.includes("ACCOUNT_BANNED");
          return NextResponse.json(
            { error: mapRpcErrorToVietnamese(rpcRes.error) },
            { status: isBusinessLimit ? 400 : 500 }
          );
        }
      }
    }

    if (!insertedDeposit) {
      const staleCutoffIso = new Date(
        Date.now() - ZALOPAY_EXPIRE_GRACE_MS
      ).toISOString();

      await admin
        .from("deposits")
        .update({ status: "expired" })
        .eq("user_id", ctx.userId)
        .eq("status", "pending")
        .lt("expires_at", staleCutoffIso);

      const { count: pendingCount, error: countError } = await admin
        .from("deposits")
        .select("id", { count: "exact", head: true })
        .eq("user_id", ctx.userId)
        .eq("status", "pending")
        .gte("expires_at", staleCutoffIso);

      if (countError) {
        return NextResponse.json(
          { error: "Không thể kiểm tra giao dịch nạp tiền hiện có." },
          { status: 500 }
        );
      }

      if ((pendingCount ?? 0) >= MAX_PENDING_DEPOSITS_PER_USER) {
        return NextResponse.json(
          {
            error: `Bạn chỉ được giữ tối đa ${MAX_PENDING_DEPOSITS_PER_USER} giao dịch nạp tiền đang chờ thanh toán.`,
          },
          { status: 400 }
        );
      }

      const { data: legacyInserted, error: insertError } = await admin
        .from("deposits")
        .insert({
          user_id: ctx.userId,
          provider: ZaloPayProvider.providerId,
          amount,
          status: "pending",
          app_trans_id: appTransId,
          expires_at: expiresAt,
          ...(checkoutIntent ? { checkout_intent: checkoutIntent } : {}),
        })
        .select("*")
        .single();

      if (insertError || !legacyInserted) {
        return NextResponse.json(
          { error: "Không thể tạo bản ghi giao dịch nạp tiền." },
          { status: 500 }
        );
      }
      insertedDeposit = legacyInserted;
    }

    const siteOrigin = getSiteOrigin(request);
    const providerResult = await ZaloPayProvider.createDeposit({
      depositId: insertedDeposit.id,
      userId: ctx.userId,
      userEmail:
        formatAccountHandle({ username: ctx.username, email: ctx.email }) ||
        ctx.userId,
      appTransId,
      amount,
      description: `HLoi Mods - Nap vi ${amount.toLocaleString("vi-VN")} VND`,
      callbackUrl: getZaloPayCallbackUrl(request),
      redirectUrl: buildAbsoluteUrlForBase(siteOrigin, "/deposit"),
    });

    if (!providerResult.ok) {
      await admin
        .from("deposits")
        .update({
          status: "failed",
          error_note: providerResult.returnMessage.slice(0, 500),
        })
        .eq("id", insertedDeposit.id);

      return NextResponse.json(
        {
          error:
            providerResult.returnMessage ||
            "Không thể khởi tạo giao dịch thanh toán ZaloPay.",
        },
        { status: 502 }
      );
    }

    const { data: updatedDeposit, error: updateError } = await admin
      .from("deposits")
      .update({
        order_url: providerResult.orderUrl,
        qr_code: providerResult.qrCode,
      })
      .eq("id", insertedDeposit.id)
      .select("*")
      .single();

    if (updateError || !updatedDeposit) {
      return NextResponse.json(
        {
          deposit: {
            ...insertedDeposit,
            order_url: providerResult.orderUrl,
            qr_code: providerResult.qrCode,
          },
        },
        { status: 201 }
      );
    }

    return NextResponse.json({ deposit: updatedDeposit }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: "Đã xảy ra lỗi hệ thống khi tạo giao dịch nạp tiền." },
      { status: 500 }
    );
  }
}
