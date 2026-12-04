import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import {
  hashHwidIdentifier,
  hashLicenseRateKey,
  isProductHwidLockEnabled,
  timingSafeHexEqual,
  verifyLicenseRequestSchema,
  verifyOptionalLoaderSignature,
} from "@/lib/auth/license";
import {
  extractClientIpFromHeaders,
  readBoundedJsonBody,
} from "@/lib/http/request-guard";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/utils/rate-limit";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

interface AuditHwidEventRow {
  id: string;
  action: string;
  new_data: unknown;
  created_at: string;
}

function extractActiveHwidDigest(rows: AuditHwidEventRow[]): string | null {
  let lastResetIdx = -1;
  for (let i = 0; i < rows.length; i += 1) {
    if (rows[i]?.action === "license_reset_hwid") {
      lastResetIdx = i;
    }
  }

  // Deterministic first-writer-wins after the most recent reset defeats concurrent TOCTOU races
  for (let i = lastResetIdx + 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (
      row?.action === "license_bind_hwid" &&
      row.new_data &&
      typeof row.new_data === "object" &&
      !Array.isArray(row.new_data)
    ) {
      const digest = (row.new_data as Record<string, unknown>).hwid_digest;
      if (typeof digest === "string" && digest.length >= 32) {
        return digest;
      }
    }
  }

  return null;
}

export async function POST(request: NextRequest) {
  const ip = extractClientIpFromHeaders(request.headers);

  const ipRl = await checkRateLimit("purchase", `license:ip:${ip}`);
  if (!ipRl.allowed) {
    const retryAfter = Math.max(
      1,
      Math.ceil((ipRl.resetAt.getTime() - Date.now()) / 1000)
    );
    return NextResponse.json(
      {
        ok: false,
        valid: false,
        code: "RATE_LIMITED",
        error: "Quá nhiều yêu cầu xác thực key. Vui lòng thử lại sau giây lát.",
      },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(retryAfter),
        },
      }
    );
  }

  const parsedBody = await readBoundedJsonBody(request, 8_192);
  if (!parsedBody.ok) {
    return NextResponse.json(
      {
        ok: false,
        valid: false,
        code:
          parsedBody.reason === "payload_too_large"
            ? "PAYLOAD_TOO_LARGE"
            : "INVALID_JSON",
        error:
          parsedBody.reason === "payload_too_large"
            ? "Dữ liệu yêu cầu vượt quá giới hạn."
            : "Dữ liệu JSON không hợp lệ.",
      },
      { status: parsedBody.status, headers: NO_STORE_HEADERS }
    );
  }

  if (
    !verifyOptionalLoaderSignature(
      parsedBody.rawText,
      request.headers.get("x-hloi-signature")
    )
  ) {
    return NextResponse.json(
      {
        ok: false,
        valid: false,
        code: "INVALID_SIGNATURE",
        error: "Chữ ký xác thực Loader không hợp lệ.",
      },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = verifyLicenseRequestSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        valid: false,
        code: "INVALID_REQUEST",
        error:
          parsed.error.issues[0]?.message ?? "Tham số xác thực không hợp lệ.",
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const keyHashPrefix = hashLicenseRateKey(parsed.data.license_key);
  const keyRl = await checkRateLimit("auth", `license:key:${keyHashPrefix}`);
  if (!keyRl.allowed) {
    const retryAfter = Math.max(
      1,
      Math.ceil((keyRl.resetAt.getTime() - Date.now()) / 1000)
    );
    return NextResponse.json(
      {
        ok: false,
        valid: false,
        code: "RATE_LIMITED",
        error: "Key này đang được kiểm tra quá nhanh. Vui lòng thử lại sau 1 phút.",
      },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(retryAfter),
        },
      }
    );
  }

  const admin = tryCreateAdminClient();
  if (!admin) {
    return NextResponse.json(
      {
        ok: false,
        valid: false,
        code: "SERVICE_UNAVAILABLE",
        error: "Máy chủ xác thực bản quyền tạm thời gián đoạn.",
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const { data: keyRow, error: keyError } = await admin
    .from("product_keys")
    .select("id, product_id, status, order_id, sold_to, sold_at, revoked_at")
    .eq("key_value", parsed.data.license_key)
    .limit(1)
    .maybeSingle();

  if (keyError) {
    return NextResponse.json(
      {
        ok: false,
        valid: false,
        code: "VERIFICATION_ERROR",
        error: "Không thể kiểm tra trạng thái bản quyền lúc này.",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  if (!keyRow || keyRow.status !== "sold" || keyRow.revoked_at) {
    const isRevoked = keyRow?.status === "revoked" || Boolean(keyRow?.revoked_at);
    return NextResponse.json(
      {
        ok: false,
        valid: false,
        code: isRevoked ? "LICENSE_REVOKED" : "INVALID_LICENSE",
        error: isRevoked
          ? "License key này đã bị thu hồi hoặc đổi bảo hành."
          : "License key không tồn tại hoặc chưa được kích hoạt.",
      },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  if (parsed.data.product_id && keyRow.product_id !== parsed.data.product_id) {
    return NextResponse.json(
      {
        ok: false,
        valid: false,
        code: "PRODUCT_MISMATCH",
        error: "License key không thuộc sản phẩm này.",
      },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const [{ data: productRow, error: productErr }, orderRes] = await Promise.all([
    admin
      .from("products")
      .select("id, slug, name, operational_status, version_label, product_specs")
      .eq("id", keyRow.product_id)
      .maybeSingle(),
    keyRow.order_id
      ? admin
          .from("orders")
          .select("id, status")
          .eq("id", keyRow.order_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (productErr || !productRow) {
    return NextResponse.json(
      {
        ok: false,
        valid: false,
        code: "PRODUCT_NOT_FOUND",
        error: "Không tìm thấy thông tin sản phẩm của License key.",
      },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  if (
    parsed.data.product_slug &&
    productRow.slug.toLowerCase() !== parsed.data.product_slug.toLowerCase()
  ) {
    return NextResponse.json(
      {
        ok: false,
        valid: false,
        code: "PRODUCT_MISMATCH",
        error: "License key không thuộc sản phẩm này.",
      },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  if (orderRes.data && orderRes.data.status !== "completed") {
    return NextResponse.json(
      {
        ok: false,
        valid: false,
        code: "ORDER_REVOKED",
        error:
          orderRes.data.status === "refunded"
            ? "Đơn hàng của License key này đã hoàn tiền."
            : "Đơn hàng của License key này chưa hoàn tất.",
      },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  if (productRow.operational_status === "maintenance") {
    return NextResponse.json(
      {
        ok: false,
        valid: false,
        code: "PRODUCT_MAINTENANCE",
        error: "Sản phẩm hiện đang tạm bảo trì cập nhật.",
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const hwidLockEnabled = isProductHwidLockEnabled(productRow.product_specs);
  let hwidBound = false;

  if (hwidLockEnabled) {
    if (!parsed.data.hwid_hash) {
      return NextResponse.json(
        {
          ok: false,
          valid: false,
          code: "HWID_REQUIRED",
          error: "Sản phẩm yêu cầu định danh thiết bị (hwid_hash) để kích hoạt.",
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const candidateDigest = hashHwidIdentifier(parsed.data.hwid_hash);

    const { data: existingEvents, error: auditReadErr } = await admin
      .from("admin_audit_logs")
      .select("id, action, new_data, created_at")
      .eq("target_type", "license_hwid")
      .eq("target_id", keyRow.id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(50);

    if (auditReadErr) {
      return NextResponse.json(
        {
          ok: false,
          valid: false,
          code: "VERIFICATION_ERROR",
          error: "Không thể xác minh khóa thiết bị lúc này.",
        },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    let boundDigest = extractActiveHwidDigest(
      ([...(existingEvents ?? [])].reverse()) as AuditHwidEventRow[]
    );

    if (!boundDigest) {
      const { error: bindErr } = await admin.from("admin_audit_logs").insert({
        actor_id: keyRow.sold_to,
        action: "license_bind_hwid",
        target_type: "license_hwid",
        target_id: keyRow.id,
        old_data: null,
        new_data: {
          hwid_digest: candidateDigest,
          product_id: productRow.id,
        },
        reason: "Gắn khóa thiết bị HWID lần đầu qua /api/v1/license/verify",
        ip_address: ip === "unknown" ? null : ip,
      });

      if (bindErr) {
        return NextResponse.json(
          {
            ok: false,
            valid: false,
            code: "VERIFICATION_ERROR",
            error: "Không thể lưu khóa thiết bị lúc này.",
          },
          { status: 500, headers: NO_STORE_HEADERS }
        );
      }

      const { data: confirmedEvents } = await admin
        .from("admin_audit_logs")
        .select("id, action, new_data, created_at")
        .eq("target_type", "license_hwid")
        .eq("target_id", keyRow.id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(50);

      boundDigest =
        extractActiveHwidDigest(
          ([...(confirmedEvents ?? [])].reverse()) as AuditHwidEventRow[]
        ) ?? candidateDigest;
    }

    if (!timingSafeHexEqual(boundDigest, candidateDigest)) {
      return NextResponse.json(
        {
          ok: false,
          valid: false,
          code: "HWID_MISMATCH",
          error:
            "License key này đã được gắn với thiết bị khác. Vui lòng Reset HWID hoặc liên hệ hỗ trợ.",
        },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    hwidBound = true;
  }

  return NextResponse.json(
    {
      ok: true,
      valid: true,
      code: "LICENSE_VALID",
      product: {
        id: productRow.id,
        slug: productRow.slug,
        name: productRow.name,
        version: productRow.version_label,
      },
      hwid_locked: hwidLockEnabled,
      hwid_bound: hwidBound,
      activated_at: keyRow.sold_at,
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}
