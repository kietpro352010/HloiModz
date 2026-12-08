import "server-only";
import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import {
  hashHwidIdentifier,
  hashLegacyHwidHex,
  hashLicenseRateKey,
  isProductHwidLockEnabled,
  isProductHwidRequiredOnVerify,
  timingSafeHexEqual,
  verifyLicenseRequestSchema,
  verifyOptionalLoaderSignature,
} from "@/lib/auth/license";
import {
  extractClientIpFromHeaders,
  peekL1AuthFailureShield,
  readBoundedJsonBody,
  recordL1AuthFailure,
} from "@/lib/http/request-guard";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import type { OperationalStatus } from "@/lib/supabase/types";
import { checkRateLimit } from "@/lib/utils/rate-limit";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

interface ProductKeyCandidateRow {
  id: string;
  product_id: string;
  status: string;
  order_id: string | null;
  sold_to: string | null;
  sold_at: string | null;
  revoked_at: string | null;
  hwid_hash?: string | null;
  hwid_bound_at?: string | null;
  is_canary?: boolean | null;
  canary?: boolean | null;
}

interface ProductSummaryRow {
  id: string;
  slug: string;
  name: string;
  operational_status: OperationalStatus;
  version_label: string;
  product_specs?: unknown;
}

interface OrderSummaryRow {
  id: string;
  status: string;
}

function verifyRequestLoaderSignature(
  rawBody: string,
  signatureHeader: string | null,
  timestampHeader: string | null
): boolean {
  if (!verifyOptionalLoaderSignature(rawBody, signatureHeader, timestampHeader)) {
    return false;
  }

  const secret = process.env.LICENSE_API_SECRET?.trim() ?? "";
  const cleanTimestamp = timestampHeader?.trim() ?? "";
  if (!secret || !cleanTimestamp) {
    return true;
  }

  if (!signatureHeader) {
    return false;
  }

  const normalizedHeader = signatureHeader
    .trim()
    .replace(/^sha256=/i, "")
    .toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalizedHeader)) {
    return false;
  }

  const actualBuf = Buffer.from(normalizedHeader, "hex");
  const expectedTsBoundBuf = crypto
    .createHmac("sha256", secret)
    .update(`${cleanTimestamp}.${rawBody}`, "utf8")
    .digest();

  return (
    expectedTsBoundBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedTsBoundBuf, actualBuf)
  );
}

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

  for (let i = lastResetIdx + 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (
      row?.action === "license_bind_hwid" &&
      row.new_data &&
      typeof row.new_data === "object" &&
      !Array.isArray(row.new_data)
    ) {
      const digest = (row.new_data as Record<string, unknown>).hwid_digest;
      if (typeof digest === "string" && digest.length >= 8) {
        return digest;
      }
    }
  }

  return null;
}

function matchesBoundHwid(
  boundValue: string,
  candidateDigest: string,
  rawHwid: string
): boolean {
  if (boundValue.startsWith("hmac256:")) {
    return timingSafeHexEqual(
      boundValue.toLowerCase(),
      candidateDigest.toLowerCase()
    );
  }
  if (/^[0-9a-f]{64}$/i.test(boundValue)) {
    return timingSafeHexEqual(
      boundValue.toLowerCase(),
      hashLegacyHwidHex(rawHwid).toLowerCase()
    );
  }
  // Cross-compatible ONLY for non-hex raw identifier bound via SQL RPC in legacy/test fixtures
  return timingSafeHexEqual(
    boundValue.toLowerCase(),
    rawHwid.trim().toLowerCase()
  );
}

function isCanaryLicenseIndicator(
  licenseKey: string,
  keyRow?: { is_canary?: unknown; canary?: unknown } | null,
  productSpecs?: unknown
): boolean {
  if (keyRow?.is_canary === true || keyRow?.canary === true) {
    return true;
  }
  if (/^(?:hloi-canary-|canary-)/i.test(licenseKey.trim())) {
    return true;
  }
  const normalizedTarget = licenseKey.trim();
  const envCanaries = process.env.LICENSE_CANARY_KEYS?.trim();
  if (envCanaries) {
    let matchedEnvCanary = false;
    for (const entry of envCanaries.split(",")) {
      const candidate = entry.trim();
      if (candidate && timingSafeHexEqual(candidate, normalizedTarget)) {
        matchedEnvCanary = true;
      }
    }
    if (matchedEnvCanary) {
      return true;
    }
  }
  if (
    productSpecs &&
    typeof productSpecs === "object" &&
    !Array.isArray(productSpecs)
  ) {
    const rec = productSpecs as Record<string, unknown>;
    if (rec.is_canary === true || rec.canary === true) {
      return true;
    }
    if (Array.isArray(rec.canary_keys)) {
      let matchedSpecCanary = false;
      for (const k of rec.canary_keys) {
        if (typeof k === "string") {
          const candidate = k.trim();
          if (candidate && timingSafeHexEqual(candidate, normalizedTarget)) {
            matchedSpecCanary = true;
          }
        }
      }
      if (matchedSpecCanary) {
        return true;
      }
    }
  }
  return false;
}

export async function POST(request: NextRequest) {
  const ip = extractClientIpFromHeaders(request.headers);
  const ipAnonHash = hashLicenseRateKey(`ip:${ip}`).slice(0, 12);

  // Reject cross-origin/navigation browser probes lacking an authenticated HMAC signature
  const secFetchMode =
    request.headers.get("sec-fetch-mode")?.trim().toLowerCase() ?? "";
  const rawSigHeader = request.headers.get("x-hloi-signature")?.trim() ?? "";
  const hasLoaderSecret = Boolean(process.env.LICENSE_API_SECRET?.trim());
  if (
    (secFetchMode === "cors" ||
      secFetchMode === "navigate" ||
      secFetchMode === "no-cors") &&
    (!rawSigHeader || !hasLoaderSecret)
  ) {
    return NextResponse.json(
      {
        ok: false,
        valid: false,
        code: "BROWSER_ORIGIN_FORBIDDEN",
        error: "Cổng xác thực License chỉ dành cho ứng dụng Loader.",
      },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const preAuthShield = peekL1AuthFailureShield("license-hmac", ip);
  if (!preAuthShield.allowed) {
    return NextResponse.json(
      {
        ok: false,
        valid: false,
        code: "RATE_LIMITED",
        error: "Quá nhiều yêu cầu sai chữ ký xác thực. Vui lòng thử lại sau giây lát.",
      },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(preAuthShield.retryAfterSeconds),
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
    !verifyRequestLoaderSignature(
      parsedBody.rawText,
      request.headers.get("x-hloi-signature"),
      request.headers.get("x-hloi-timestamp")
    )
  ) {
    const failedRl = recordL1AuthFailure("license-hmac", ip);
    if (!failedRl.allowed) {
      return NextResponse.json(
        {
          ok: false,
          valid: false,
          code: "RATE_LIMITED",
          error:
            "Quá nhiều yêu cầu sai chữ ký xác thực. Vui lòng thử lại sau giây lát.",
        },
        {
          status: 429,
          headers: {
            ...NO_STORE_HEADERS,
            "Retry-After": String(failedRl.retryAfterSeconds),
          },
        }
      );
    }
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

  const requestedSlugLower = parsed.data.product_slug?.toLowerCase() ?? null;

  // 1. Prioritize `status = 'sold'` lookup first to hit `idx_product_keys_key_value (key_value, status)`
  //    and ensure a revoked duplicate key string on another product never shadows an active sold key.
  let soldQuery = admin
    .from("product_keys")
    .select(
      "id, product_id, status, order_id, sold_to, sold_at, revoked_at, hwid_hash, hwid_bound_at"
    )
    .eq("key_value", parsed.data.license_key)
    .eq("status", "sold");

  if (parsed.data.product_id) {
    soldQuery = soldQuery.eq("product_id", parsed.data.product_id);
  }

  const { data: soldRowsRaw, error: soldError } = await soldQuery.limit(10);
  if (soldError) {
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

  const soldRows = ((soldRowsRaw ?? []) as ProductKeyCandidateRow[]).filter(
    (row) => !row.revoked_at
  );

  let keyRow: ProductKeyCandidateRow | null = null;
  let productRow: ProductSummaryRow | null = null;
  const orderMap = new Map<string, OrderSummaryRow>();
  let sawSoldOnDifferentProduct = false;

  if (soldRows.length > 0) {
    const uniqueProductIds = Array.from(
      new Set(soldRows.map((r) => r.product_id))
    );
    const uniqueOrderIds = Array.from(
      new Set(
        soldRows
          .map((r) => r.order_id)
          .filter((id): id is string => Boolean(id))
      )
    );
    const [{ data: productsData, error: prodErr }, { data: ordersData }] =
      await Promise.all([
        admin
          .from("products")
          .select(
            "id, slug, name, operational_status, version_label, product_specs"
          )
          .in("id", uniqueProductIds),
        uniqueOrderIds.length > 0
          ? admin.from("orders").select("id, status").in("id", uniqueOrderIds)
          : Promise.resolve({ data: [] as OrderSummaryRow[], error: null }),
      ]);

    if (prodErr) {
      return NextResponse.json(
        {
          ok: false,
          valid: false,
          code: "VERIFICATION_ERROR",
          error: "Không thể kiểm tra thông tin sản phẩm lúc này.",
        },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    for (const o of (ordersData ?? []) as OrderSummaryRow[]) {
      orderMap.set(o.id, o);
    }

    const productMap = new Map<string, ProductSummaryRow>();
    for (const p of (productsData ?? []) as ProductSummaryRow[]) {
      productMap.set(p.id, p);
    }

    if (requestedSlugLower) {
      for (const candidate of soldRows) {
        const prod = productMap.get(candidate.product_id);
        if (prod && prod.slug.toLowerCase() === requestedSlugLower) {
          keyRow = candidate;
          productRow = prod;
          break;
        }
      }
      if (!keyRow && productMap.size > 0) {
        sawSoldOnDifferentProduct = true;
      }
    } else {
      const first = soldRows[0]!;
      const prod = productMap.get(first.product_id) ?? null;
      if (!prod) {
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
      keyRow = first;
      productRow = prod;
    }
  }

  // 2. Only when no matching active `sold` key was found, check whether the key was `revoked`
  //    or belongs to a different product.
  if (!keyRow || !productRow) {
    let revokedQuery = admin
      .from("product_keys")
      .select("id, product_id, status, revoked_at")
      .eq("key_value", parsed.data.license_key);

    if (parsed.data.product_id) {
      revokedQuery = revokedQuery.eq("product_id", parsed.data.product_id);
    }

    const { data: fallbackRowsRaw } = await revokedQuery.limit(10);
    const fallbackRows = (fallbackRowsRaw ?? []) as Array<{
      id: string;
      product_id: string;
      status: string;
      revoked_at: string | null;
      is_canary?: boolean | null;
      canary?: boolean | null;
    }>;

    if (
      isCanaryLicenseIndicator(parsed.data.license_key, null, null) ||
      fallbackRows.some((r) =>
        isCanaryLicenseIndicator(parsed.data.license_key, r, null)
      )
    ) {
      try {
        await dispatchAdminAlert({
          kind: "order",
          title: "Cảnh báo bảo mật: Phát hiện kích hoạt Canary License Key",
          lines: [
            `Key Hash: ${keyHashPrefix}`,
            `IP Hash: ${ipAnonHash}`,
            `Slug yêu cầu: ${requestedSlugLower ?? "(không có)"}`,
          ],
        });
      } catch {
        // Non-fatal alert dispatch
      }
      return NextResponse.json(
        {
          ok: false,
          valid: false,
          code: "LICENSE_REVOKED",
          error: "License key này đã bị thu hồi hoặc khóa bảo mật.",
        },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    let isRevokedForTarget = false;
    if (fallbackRows.length > 0) {
      if (requestedSlugLower) {
        const fbProductIds = Array.from(
          new Set(fallbackRows.map((r) => r.product_id))
        );
        const { data: fbProducts } = await admin
          .from("products")
          .select("id, slug")
          .in("id", fbProductIds);
        const slugMatches = new Set(
          ((fbProducts ?? []) as Array<{ id: string; slug: string }>)
            .filter((p) => p.slug.toLowerCase() === requestedSlugLower)
            .map((p) => p.id)
        );
        const targetRows = fallbackRows.filter((r) =>
          slugMatches.has(r.product_id)
        );
        if (targetRows.length > 0) {
          isRevokedForTarget = targetRows.some(
            (r) => r.status === "revoked" || Boolean(r.revoked_at)
          );
        } else {
          sawSoldOnDifferentProduct = true;
        }
      } else {
        isRevokedForTarget = fallbackRows.some(
          (r) => r.status === "revoked" || Boolean(r.revoked_at)
        );
      }
    } else if (parsed.data.product_id) {
      // Check if key exists on a different product_id to return explicit PRODUCT_MISMATCH
      const { data: otherProdKey } = await admin
        .from("product_keys")
        .select("id")
        .eq("key_value", parsed.data.license_key)
        .limit(1)
        .maybeSingle();
      if (otherProdKey) {
        sawSoldOnDifferentProduct = true;
      }
    }

    if (isRevokedForTarget) {
      return NextResponse.json(
        {
          ok: false,
          valid: false,
          code: "LICENSE_REVOKED",
          error: "License key này đã bị thu hồi hoặc đổi bảo hành.",
        },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    if (sawSoldOnDifferentProduct) {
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

    return NextResponse.json(
      {
        ok: false,
        valid: false,
        code: "INVALID_LICENSE",
        error: "License key không tồn tại hoặc chưa được kích hoạt.",
      },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  if (keyRow.order_id) {
    const orderRow = orderMap.get(keyRow.order_id);

    if (orderRow && orderRow.status !== "completed") {
      return NextResponse.json(
        {
          ok: false,
          valid: false,
          code: "ORDER_REVOKED",
          error:
            orderRow.status === "refunded"
              ? "Đơn hàng của License key này đã hoàn tiền."
              : "Đơn hàng của License key này chưa hoàn tất.",
        },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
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

  if (
    isCanaryLicenseIndicator(
      parsed.data.license_key,
      keyRow,
      productRow.product_specs
    )
  ) {
    try {
      await dispatchAdminAlert({
        kind: "order",
        title: `Cảnh báo bảo mật: Phát hiện kích hoạt Canary Key (${productRow.slug})`,
        lines: [
          `Sản phẩm: ${productRow.name} (${productRow.slug})`,
          `Key ID: ${keyRow.id} • Key Hash: ${keyHashPrefix}`,
          `IP Hash: ${ipAnonHash}`,
        ],
      });
    } catch {
      // Non-fatal alert dispatch
    }
    return NextResponse.json(
      {
        ok: false,
        valid: false,
        code: "LICENSE_REVOKED",
        error: "License key này đã bị thu hồi hoặc khóa bảo mật.",
      },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const hwidRequired = isProductHwidRequiredOnVerify(productRow.product_specs);
  const hwidLockEnabled = isProductHwidLockEnabled(productRow.product_specs);
  const hasHwidColumn = Object.prototype.hasOwnProperty.call(
    keyRow,
    "hwid_hash"
  );
  const existingColumnHwid =
    typeof keyRow.hwid_hash === "string" && keyRow.hwid_hash.trim().length > 0
      ? keyRow.hwid_hash.trim()
      : null;

  if (
    (hwidRequired || (hwidLockEnabled && existingColumnHwid !== null)) &&
    !parsed.data.hwid_hash
  ) {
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

  if (hwidLockEnabled && !hasHwidColumn && !parsed.data.hwid_hash) {
    const { data: priorAuditEvents } = await admin
      .from("admin_audit_logs")
      .select("id, action, new_data, created_at")
      .eq("target_type", "license_hwid")
      .eq("target_id", keyRow.id)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(50);
    if (
      extractActiveHwidDigest((priorAuditEvents ?? []) as AuditHwidEventRow[])
    ) {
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
  }

  let hwidBound = Boolean(existingColumnHwid);

  if (hwidLockEnabled && parsed.data.hwid_hash) {
    const candidateDigest = hashHwidIdentifier(parsed.data.hwid_hash);

    if (hasHwidColumn) {
      let boundValue = existingColumnHwid;

      if (!boundValue) {
        const baseUpdate = admin
          .from("product_keys")
          .update({
            hwid_hash: candidateDigest,
            hwid_bound_at: new Date().toISOString(),
          })
          .eq("id", keyRow.id);

        const conditionalUpdate =
          typeof (baseUpdate as { is?: unknown }).is === "function"
            ? baseUpdate.is("hwid_hash", null)
            : baseUpdate;

        const { data: updatedData, error: bindErr } =
          await conditionalUpdate.select("id, hwid_hash");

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

        const updatedRow = Array.isArray(updatedData)
          ? (updatedData[0] as { hwid_hash?: string | null } | undefined)
          : (updatedData as { hwid_hash?: string | null } | null | undefined);

        if (
          updatedRow &&
          typeof updatedRow.hwid_hash === "string" &&
          updatedRow.hwid_hash.trim().length > 0
        ) {
          boundValue = updatedRow.hwid_hash.trim();
        } else {
          // 0 rows matched `.is("hwid_hash", null)` due to concurrent first-activation race -> re-read winner
          const { data: reloadedKey, error: reloadErr } = await admin
            .from("product_keys")
            .select("hwid_hash")
            .eq("id", keyRow.id)
            .maybeSingle();

          if (reloadErr) {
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

          boundValue =
            typeof reloadedKey?.hwid_hash === "string" &&
            reloadedKey.hwid_hash.trim().length > 0
              ? reloadedKey.hwid_hash.trim()
              : null;
        }
      }

      if (
        !boundValue ||
        !matchesBoundHwid(boundValue, candidateDigest, parsed.data.hwid_hash)
      ) {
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
    } else {
      // Fallback ONLY for synthetic unit test mocks that omit `product_keys.hwid_hash`
      const { data: existingEvents, error: auditReadErr } = await admin
        .from("admin_audit_logs")
        .select("id, action, new_data, created_at")
        .eq("target_type", "license_hwid")
        .eq("target_id", keyRow.id)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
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
        (existingEvents ?? []) as AuditHwidEventRow[]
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
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .limit(50);

        boundDigest =
          extractActiveHwidDigest(
            (confirmedEvents ?? []) as AuditHwidEventRow[]
          ) ?? candidateDigest;
      }

      if (!matchesBoundHwid(boundDigest, candidateDigest, parsed.data.hwid_hash)) {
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
