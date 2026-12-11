import {
  AlertTriangle,
  Clock,
  Eye,
  LifeBuoy,
  PackageCheck,
  QrCode,
  Search,
  ShoppingBag,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, Suspense } from "react";
import {
  BulkOrderKeysDownloadButton,
  OrderInlineDeliveryPanel,
  type OrderDeliveryVaultEntry,
} from "@/components/member/OrderInlineDeliveryPanel";
import { SlaCountdownBadge } from "@/components/member/SlaCountdownBadge";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { requireUserOrRedirect } from "@/lib/auth/guards";
import { isProductHwidLockEnabled } from "@/lib/auth/license";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Json, OrderKeyRow, OrderStatus } from "@/lib/supabase/types";
import { normalizeSupabaseUrl } from "@/lib/supabase/url";
import {
  classifySingleDeliveredItem,
  encodeStructuredDeliveryPayload,
  formatFileLineToken,
  parseStructuredDeliveryPayload,
} from "@/lib/utils/delivery-payload";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import {
  DEFAULT_SIGNED_URL_TTL_SECONDS,
  PRIVATE_VAULT_BUCKET,
  PUBLIC_MEDIA_BUCKET,
  extractPrivateVaultObjectPath,
  signPrivateVaultAssetUrl,
} from "@/lib/utils/private-vault";
import {
  ORDER_STATUS_LABELS,
  ORDER_STATUS_VALUES,
  parseProductSnapshot,
} from "@/lib/validation/order";

export const metadata: Metadata = {
  title: "Đơn hàng & Sản phẩm đã mua",
  description:
    "Theo dõi đơn hàng, xem và tải lại toàn bộ sản phẩm / tài khoản đã mua, đặt lại thiết bị, tải hóa đơn và mở Chat hỗ trợ.",
};

interface OrdersPageProps {
  searchParams: Promise<{
    q?: string;
    status?: string;
    page?: string;
  }>;
}

type OrderFilterValue =
  | "all"
  | "awaiting_payment"
  | "processing"
  | OrderStatus;

const VN_SHORT_DTF = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

function parseOrderStatusFilter(raw: string | undefined): OrderFilterValue {
  if (!raw) return "all";
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed === "all") return "all";
  if (trimmed === "awaiting_payment" || trimmed === "processing") {
    return trimmed;
  }
  return (ORDER_STATUS_VALUES as readonly string[]).includes(trimmed)
    ? (trimmed as OrderStatus)
    : "all";
}

function sanitizePostgrestOrSearchLiteral(input: string): string {
  return input
    .replace(/^#+/, "")
    .replace(/[(),\\"%_]/g, (ch) =>
      ch === "%" || ch === "_" || ch === "\\" ? `\\${ch}` : " "
    )
    .trim();
}

function buildOrdersHref(
  status: OrderFilterValue,
  q: string,
  page: number
): string {
  const params = new URLSearchParams();
  if (status !== "all") params.set("status", status);
  if (q.trim().length > 0) params.set("q", q.trim());
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/orders?${query}` : "/orders";
}

function getOrderStatusBadgeClass(status: OrderStatus): string {
  switch (status) {
    case "pending_approval":
      return "border-amber-200 bg-amber-500/15 text-amber-800";
    case "in_progress":
      return "border-sky-200 bg-cyan-500/15 text-sky-700";
    case "completed":
      return "border-emerald-200 bg-emerald-500/15 text-emerald-700";
    case "refunded":
      return "border-blue-200 bg-blue-50 text-[#1447E6]";
  }
}

function extractServiceInputPairs(
  rawOrderInputs: Json | null | undefined,
  snapshotInputs: Record<string, string>
): Array<[string, string]> {
  const merged: Record<string, string> = { ...snapshotInputs };
  if (
    rawOrderInputs &&
    typeof rawOrderInputs === "object" &&
    !Array.isArray(rawOrderInputs)
  ) {
    for (const [k, v] of Object.entries(rawOrderInputs)) {
      if (typeof v === "string" && v.trim().length > 0 && !merged[k]) {
        merged[k] = v.trim();
      }
    }
  }
  return Object.entries(merged);
}

const ORDER_LIST_SELECT_COLUMNS =
  "id, order_code, user_id, product_id, quantity, unit_price, subtotal_amount, discount_amount, coupon_id, coupon_code, total_amount, status, fulfillment_mode, customer_note, admin_delivery_note, approved_at, batch_code, service_inputs, sla_deadline_at, is_preorder, product_snapshot, refund_reason, refunded_at, created_at";

function resolveOrderHwidLockEnabled(
  rawSnapshot: Json | null | undefined,
  liveSpecs?: Json | null | undefined
): boolean {
  if (liveSpecs !== undefined && liveSpecs !== null) {
    return isProductHwidLockEnabled(liveSpecs);
  }
  if (
    !rawSnapshot ||
    typeof rawSnapshot !== "object" ||
    Array.isArray(rawSnapshot)
  ) {
    return false;
  }
  const snapRec = rawSnapshot as Record<string, Json | undefined>;
  if (typeof snapRec.hwid_lock === "boolean") {
    if (snapRec.hwid_lock) return true;
    if (snapRec.product_specs !== undefined) {
      return isProductHwidLockEnabled(snapRec.product_specs);
    }
    return false;
  }
  if (snapRec.hwid_lock_enabled === true) {
    return true;
  }
  if (isProductHwidLockEnabled(snapRec.product_specs)) {
    return true;
  }
  return isProductHwidLockEnabled(snapRec);
}

function appendDownloadQueryParam(
  rawUrl: string,
  downloadFileName?: string
): string {
  if (!downloadFileName) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    const ownOrigin = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
    const isOwnOrigin =
      Boolean(ownOrigin) &&
      parsed.origin.toLowerCase() === ownOrigin!.toLowerCase();
    const isLocalDev =
      process.env.NODE_ENV !== "production" &&
      (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") &&
      parsed.port === "54321";

    if (
      (isOwnOrigin || isLocalDev) &&
      (parsed.pathname.includes(`/${PRIVATE_VAULT_BUCKET}/`) ||
        parsed.pathname.startsWith(
          `/storage/v1/object/public/${PUBLIC_MEDIA_BUCKET}/`
        )) &&
      !parsed.searchParams.has("download")
    ) {
      parsed.searchParams.set("download", downloadFileName);
      return parsed.toString();
    }
  } catch {
    // Keep original URL if parse fails
  }
  return rawUrl;
}

async function buildOrdersSignedVaultMap(
  rawUrls: string[]
): Promise<Map<string, string>> {
  const pathByRawUrl = new Map<string, string>();
  const uniquePaths = new Set<string>();

  for (const url of rawUrls) {
    const trimmed = url.trim();
    if (!trimmed || pathByRawUrl.has(trimmed)) continue;
    const objPath = extractPrivateVaultObjectPath(trimmed);
    if (objPath) {
      pathByRawUrl.set(trimmed, objPath);
      uniquePaths.add(objPath);
    }
  }

  const signedByRawUrl = new Map<string, string>();
  if (uniquePaths.size === 0) {
    return signedByRawUrl;
  }

  const admin = tryCreateAdminClient();
  if (!admin) {
    return signedByRawUrl;
  }

  const pathsArray = Array.from(uniquePaths);
  const bucketApi = admin.storage.from(PRIVATE_VAULT_BUCKET) as {
    createSignedUrls?: (
      paths: string[],
      expiresIn: number
    ) => Promise<{
      data: Array<{ path?: string | null; signedUrl?: string | null }> | null;
      error: unknown;
    }>;
  };

  if (typeof bucketApi.createSignedUrls === "function") {
    try {
      const { data, error } = await bucketApi.createSignedUrls(
        pathsArray,
        DEFAULT_SIGNED_URL_TTL_SECONDS
      );
      if (!error && Array.isArray(data)) {
        const signedByPath = new Map<string, string>();
        data.forEach((entry, idx) => {
          const p = entry.path ?? pathsArray[idx];
          if (p && entry.signedUrl) {
            signedByPath.set(p, entry.signedUrl);
          }
        });
        for (const [rawUrl, objPath] of pathByRawUrl.entries()) {
          const signed = signedByPath.get(objPath);
          if (signed) {
            signedByRawUrl.set(rawUrl, signed);
          }
        }
        return signedByRawUrl;
      }
    } catch {
      // Fall back to individual signing if batch signing fails in mock environments
    }
  }

  await Promise.all(
    Array.from(pathByRawUrl.keys()).map(async (rawUrl) => {
      const signed = await signPrivateVaultAssetUrl(rawUrl);
      if (signed !== rawUrl) {
        signedByRawUrl.set(rawUrl, signed);
      }
    })
  );
  return signedByRawUrl;
}

async function fetchServerSnapshotNowMs(): Promise<number> {
  return Date.now();
}

async function OrdersContent({ searchParams }: OrdersPageProps) {
  const [ctx, resolvedParams, supabase] = await Promise.all([
    requireUserOrRedirect("/orders"),
    searchParams,
    tryCreateClient(),
  ]);
  const serverNowMs = await fetchServerSnapshotNowMs();
  const activeFilter = parseOrderStatusFilter(resolvedParams.status);
  const searchQuery = (resolvedParams.q ?? "").trim().slice(0, 64);
  const safeOrPattern = sanitizePostgrestOrSearchLiteral(searchQuery);

  if (!supabase) {
    return (
      <div className="space-y-6">
        <ErrorState
          title="Hệ thống tạm thời gián đoạn"
          message="Không thể tải danh sách đơn hàng lúc này. Vui lòng thử lại sau."
        />
      </div>
    );
  }

  const initialPagination = getPaginationRange(
    resolvedParams.page,
    DEFAULT_PAGE_SIZE
  );

  const buildListQuery = (includeCount: boolean) => {
    let query = supabase
      .from("orders")
      .select(
        ORDER_LIST_SELECT_COLUMNS,
        includeCount ? { count: "exact" } : undefined
      )
      .eq("user_id", ctx.userId)
      .order("created_at", { ascending: false });

    if (activeFilter === "processing") {
      query = query.in("status", ["pending_approval", "in_progress"]);
    } else if (
      activeFilter !== "all" &&
      activeFilter !== "awaiting_payment"
    ) {
      query = query.eq("status", activeFilter);
    }
    if (safeOrPattern) {
      query = query.or(
        `order_code.ilike.%${safeOrPattern}%,batch_code.ilike.%${safeOrPattern}%,product_snapshot->>name.ilike.%${safeOrPattern}%`
      );
    }
    return query;
  };

  const [ordersRes, pendingDepositsRes] = await Promise.all([
    activeFilter === "awaiting_payment"
      ? Promise.resolve({ data: [], count: 0, error: null })
      : buildListQuery(true).range(initialPagination.from, initialPagination.to),
    supabase
      .from("deposits")
      .select(
        "id, app_trans_id, amount, transfer_note, created_at, expires_at, status"
      )
      .eq("user_id", ctx.userId)
      .eq("status", "pending")
      .or(`expires_at.is.null,expires_at.gt.${new Date(serverNowMs).toISOString()}`)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  if (ordersRes.error) {
    return (
      <div className="space-y-6">
        <ErrorState
          title="Không thể tải danh sách đơn hàng"
          message="Đã xảy ra lỗi khi đọc dữ liệu đơn hàng của bạn. Vui lòng thử lại sau."
        />
      </div>
    );
  }

  const pendingDeposits = (pendingDepositsRes.data ?? []).filter((dep) => {
    if (!dep.expires_at) return true;
    const expMs = Date.parse(dep.expires_at);
    return !Number.isFinite(expMs) || expMs > serverNowMs;
  });
  const totalCount = ordersRes.count ?? 0;
  const pagination = getPaginationRange(
    resolvedParams.page,
    DEFAULT_PAGE_SIZE,
    totalCount
  );

  let orders = ordersRes.data ?? [];
  if (
    activeFilter !== "awaiting_payment" &&
    totalCount > 0 &&
    orders.length === 0 &&
    pagination.page !== initialPagination.page
  ) {
    const { data: clampedRows } = await buildListQuery(false).range(
      pagination.from,
      pagination.to
    );
    orders = clampedRows ?? [];
  }

  const completedOrders = orders
    .filter((order) => order.status === "completed")
    .slice(0, 50);
  const completedOrderIds = completedOrders.map((order) => order.id);
  const completedProductIds = Array.from(
    new Set(completedOrders.map((order) => order.product_id))
  );

  const keysByOrderId = new Map<string, OrderKeyRow[]>();
  const liveSpecsByProductId = new Map<string, Json | null>();
  if (completedOrderIds.length > 0) {
    const [batchKeysRes, liveSpecsRes] = await Promise.all([
      supabase.rpc("get_my_orders_keys_batch", {
        p_order_ids: completedOrderIds,
      }),
      completedProductIds.length > 0
        ? Promise.resolve(
            supabase
              .from("products_public")
              .select("id, product_specs")
              .in("id", completedProductIds)
          ).catch(() => ({ data: null, error: null }))
        : Promise.resolve({ data: null, error: null }),
    ]);

    if (Array.isArray(liveSpecsRes?.data)) {
      for (const prod of liveSpecsRes.data) {
        if (prod && typeof prod.id === "string") {
          liveSpecsByProductId.set(prod.id, prod.product_specs ?? null);
        }
      }
    }

    const hiddenProductIds = completedProductIds.filter(
      (pid) => !liveSpecsByProductId.has(pid)
    );
    if (hiddenProductIds.length > 0) {
      const admin = tryCreateAdminClient();
      if (admin) {
        try {
          const { data: hiddenRows } = await admin
            .from("products")
            .select("id, product_specs")
            .in("id", hiddenProductIds);
          for (const row of hiddenRows ?? []) {
            if (row && typeof row.id === "string") {
              liveSpecsByProductId.set(row.id, row.product_specs ?? null);
            }
          }
        } catch {
          // Ignore fallback errors in isolated test mocks
        }
      }
    }

    const { data: batchRows, error: batchError } = batchKeysRes;
    if (!batchError && Array.isArray(batchRows)) {
      for (const row of batchRows) {
        if (row.status !== "sold") continue;
        const list = keysByOrderId.get(row.order_id) ?? [];
        list.push({
          key_id: row.key_id,
          key_value: row.key_value,
          status: row.status,
          sold_at: row.sold_at,
          revoked_at: row.revoked_at,
          hwid_bound: row.hwid_bound,
          hwid_reset_count: row.hwid_reset_count,
          hwid_last_reset_at: row.hwid_last_reset_at,
          hwid_next_reset_at: row.hwid_next_reset_at,
        });
        keysByOrderId.set(row.order_id, list);
      }
    } else {
      const fallbackEntries = await Promise.all(
        completedOrderIds.map(async (orderId) => {
          const { data } = await supabase.rpc("get_my_order_keys", {
            p_order_id: orderId,
          });
          const soldOnly = ((data ?? []) as OrderKeyRow[]).filter(
            (r) => r.status === "sold"
          );
          return [orderId, soldOnly] as const;
        })
      );
      for (const [oid, kRows] of fallbackEntries) {
        keysByOrderId.set(oid, kRows);
      }
    }
  }

  // Collect all private-vault asset URLs across completed orders and sign in 1 single batch RTT
  const allCandidateAssetUrls: string[] = [];
  for (const order of orders) {
    if (order.status !== "completed") continue;
    const snap = parseProductSnapshot(order.product_snapshot);
    if (snap.download_url) {
      allCandidateAssetUrls.push(snap.download_url);
    }
    if (order.admin_delivery_note) {
      const parsedNote = parseStructuredDeliveryPayload(
        order.admin_delivery_note
      );
      allCandidateAssetUrls.push(...parsedNote.images);
      for (const f of parsedNote.files) {
        allCandidateAssetUrls.push(f.url);
      }
    }
    for (const k of keysByOrderId.get(order.id) ?? []) {
      const single = classifySingleDeliveredItem(k.key_value);
      if (single.kind === "image" || single.kind === "file") {
        allCandidateAssetUrls.push(single.value);
      }
    }
  }

  const batchSignedUrlMap = await buildOrdersSignedVaultMap(
    allCandidateAssetUrls
  );
  const resolveSignedAssetUrl = (
    rawUrl: string,
    downloadFileName?: string
  ): string => {
    const trimmed = rawUrl.trim();
    const baseSigned = batchSignedUrlMap.get(trimmed) ?? trimmed;
    return appendDownloadQueryParam(baseSigned, downloadFileName);
  };

  const vaultPairs = orders.map((order) => {
    const snapshot = parseProductSnapshot(order.product_snapshot);
    const isCompleted = order.status === "completed";
    const rawKeys = isCompleted ? (keysByOrderId.get(order.id) ?? []) : [];
    const rawNote = isCompleted ? (order.admin_delivery_note ?? null) : null;
    const liveSpecs = isCompleted
      ? liveSpecsByProductId.get(order.product_id)
      : undefined;
    const hwidLockEnabled = isCompleted
      ? resolveOrderHwidLockEnabled(order.product_snapshot, liveSpecs)
      : false;

    const signedKeys: OrderKeyRow[] = isCompleted
      ? rawKeys.map((k) => {
          const single = classifySingleDeliveredItem(k.key_value);
          if (single.kind === "image") {
            const signed = resolveSignedAssetUrl(single.value);
            return signed === single.value ? k : { ...k, key_value: signed };
          }
          if (single.kind === "file") {
            const signed = resolveSignedAssetUrl(
              single.value,
              single.fileName
            );
            return signed === single.value
              ? k
              : {
                  ...k,
                  key_value: formatFileLineToken(signed, single.fileName),
                };
          }
          return k;
        })
      : rawKeys;

    let signedNote: string | null = null;
    if (isCompleted && rawNote && rawNote.trim()) {
      const parsedNote = parseStructuredDeliveryPayload(rawNote);
      if (parsedNote.images.length === 0 && parsedNote.files.length === 0) {
        signedNote = rawNote;
      } else {
        try {
          signedNote = encodeStructuredDeliveryPayload({
            text: parsedNote.text,
            images: parsedNote.images.map((u) => resolveSignedAssetUrl(u)),
            files: parsedNote.files.map((f) => ({
              name: f.name,
              url: resolveSignedAssetUrl(f.url, f.name),
            })),
            allowSignedUrlOverflow: true,
          });
        } catch {
          signedNote = rawNote;
        }
      }
    }

    const signedDownloadUrl =
      isCompleted && snapshot.download_url
        ? resolveSignedAssetUrl(snapshot.download_url)
        : null;

    const entry: OrderDeliveryVaultEntry = {
      orderId: order.id,
      orderCode: order.order_code,
      productName: snapshot.name,
      variantLabel: snapshot.variant_label,
      quantity: order.quantity,
      downloadUrl: signedDownloadUrl,
      adminDeliveryNote: signedNote,
      serviceInputs: extractServiceInputPairs(
        order.service_inputs,
        snapshot.service_inputs
      ),
      keys: signedKeys,
      customerNote: order.customer_note ?? null,
      couponCode: order.coupon_code ?? snapshot.coupon_code ?? null,
      discountAmount: order.discount_amount ?? snapshot.discount_amount ?? 0,
      batchCode: order.batch_code ?? snapshot.batch_code ?? null,
      refundReason: order.refund_reason ?? null,
      status: order.status,
      hwidLockEnabled,
      serverNowMs,
    };

    return [order.id, entry] as const;
  });

  const vaultByOrderId = new Map<string, OrderDeliveryVaultEntry>(vaultPairs);
  const allVaultEntries = Array.from(vaultByOrderId.values());

  const totalPages = pagination.totalPages ?? 1;
  const hasActiveFilters = Boolean(activeFilter !== "all" || searchQuery);
  const showPendingDepositsBlock =
    activeFilter === "awaiting_payment" ||
    (activeFilter === "all" && !searchQuery && pendingDeposits.length > 0);

  const filterChips: Array<{
    key: OrderFilterValue;
    label: string;
    badgeCount?: number;
  }> = [
    { key: "all", label: "Tất cả" },
    {
      key: "awaiting_payment",
      label: "Đang chờ thanh toán",
      badgeCount: pendingDeposits.length,
    },
    { key: "processing", label: "Đang xử lý" },
    { key: "completed", label: "Đã giao key" },
    { key: "refunded", label: "Đã hoàn tiền" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">
            Đơn hàng &amp; Key đã mua
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Theo dõi trạng thái, sao chép Key / mã 2FA 6 số trực tiếp, tải tài nguyên, đặt lại HWID hoặc mở Bảo hành 1-chạm.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <BulkOrderKeysDownloadButton entries={allVaultEntries} />
          <div className="hidden rounded-xl border border-slate-200 bg-[var(--bg-secondary)] px-4 py-2.5 text-right sm:block">
            <p className="text-[11px] uppercase tracking-wider text-slate-500">
              Số dư hiện tại
            </p>
            <p className="font-mono text-base font-bold text-[var(--accent-text,var(--accent-primary))] tabular-nums">
              {ctx.profile.balance.toLocaleString("vi-VN")} ₫
            </p>
          </div>
        </div>
      </div>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-4 sm:p-5">
        <form
          method="GET"
          action="/orders"
          className="flex flex-col gap-3 sm:flex-row sm:items-center"
        >
          {activeFilter !== "all" && (
            <input type="hidden" name="status" value={activeFilter} />
          )}
          <div className="relative flex-1">
            <label htmlFor="orders-search-input" className="sr-only">
              Tìm kiếm theo tên sản phẩm, mã đơn hàng hoặc mã lô
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              id="orders-search-input"
              type="search"
              name="q"
              defaultValue={searchQuery}
              maxLength={64}
              placeholder="Tìm tên sản phẩm, mã đơn (HLOI-...) hoặc mã lô giỏ hàng..."
              className="min-h-10 w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] pr-3 pl-9 text-xs text-[var(--text-primary)] placeholder:text-slate-500"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="inline-flex min-h-10 items-center justify-center rounded-xl bg-[var(--accent-solid,var(--accent-primary))] px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110"
            >
              Tìm kiếm
            </button>
            {hasActiveFilters && (
              <Link
                href="/orders"
                className="inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3.5 py-2 text-xs font-medium text-slate-600 transition hover:border-slate-200 hover:text-slate-900"
              >
                Đặt lại
              </Link>
            )}
          </div>
        </form>

        <div
          aria-label="Lọc theo trạng thái đơn hàng"
          className="flex flex-wrap items-center gap-2"
        >
          {filterChips.map((chip) => {
            const isActive =
              activeFilter === chip.key ||
              (chip.key === "processing" &&
                (activeFilter === "pending_approval" ||
                  activeFilter === "in_progress"));
            return (
              <Link
                key={chip.key}
                href={buildOrdersHref(chip.key, searchQuery, 1)}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                  isActive
                    ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-[var(--accent-primary)] font-semibold"
                    : "border-slate-200 bg-[var(--bg-primary)] text-slate-600 hover:border-slate-200"
                }`}
              >
                <span>{chip.label}</span>
                {typeof chip.badgeCount === "number" && chip.badgeCount > 0 && (
                  <span className="rounded-full bg-amber-500/25 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-800 tabular-nums">
                    {chip.badgeCount}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </section>

      {showPendingDepositsBlock && (
        <section
          aria-labelledby="awaiting-payment-heading"
          className="space-y-3 rounded-2xl border border-amber-200 bg-amber-500/[0.06] p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-800" aria-hidden="true" />
              <h2
                id="awaiting-payment-heading"
                className="text-sm font-bold text-amber-800"
              >
                Đang chờ thanh toán VietQR ({pendingDeposits.length})
              </h2>
            </div>
            <Link
              href="/deposit"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-amber-500/20 px-3.5 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-500/30"
            >
              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Mở trang Ví &amp; Quét QR</span>
            </Link>
          </div>

          {pendingDeposits.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-4 text-xs text-slate-600">
              Hiện không có giao dịch nạp ví nào đang chờ chuyển khoản. Vào mục{" "}
              <Link
                href="/deposit"
                className="font-semibold text-[var(--accent-text,var(--accent-primary))] hover:underline"
              >
                Nạp tiền VietQR
              </Link>{" "}
              để tạo mã thanh toán mới.
            </div>
          ) : (
            <ul className="grid gap-2.5 sm:grid-cols-2">
              {pendingDeposits.map((dep) => (
                <li
                  key={dep.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3.5 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full border border-amber-200 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                        Đang chờ thanh toán
                      </span>
                      {dep.transfer_note && (
                        <span className="font-mono font-semibold text-amber-800">
                          {dep.transfer_note}
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-[11px] text-slate-500">
                      Mã yêu cầu: {dep.app_trans_id}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono text-sm font-bold text-amber-800 tabular-nums">
                      +{dep.amount.toLocaleString("vi-VN")} ₫
                    </p>
                    <Link
                      href="/deposit"
                      className="mt-1 inline-block text-[11px] font-semibold text-[var(--accent-text,var(--accent-primary))] hover:underline"
                    >
                      Thanh toán ngay →
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {activeFilter !== "awaiting_payment" &&
        (orders.length === 0 ? (
          <EmptyState
            icon={PackageCheck}
            title={
              hasActiveFilters
                ? "Không tìm thấy đơn hàng phù hợp"
                : "Bạn chưa có đơn hàng nào"
            }
            description={
              hasActiveFilters
                ? "Thử xóa bộ lọc hoặc nhập tên sản phẩm / mã đơn hàng để tra cứu."
                : "Khi bạn mua sản phẩm tại cửa hàng, đơn hàng và nội dung bàn giao sẽ hiển thị tập trung ngay tại đây."
            }
            actionLabel={
              hasActiveFilters ? "Xem tất cả đơn hàng" : "Khám phá cửa hàng"
            }
            actionHref={hasActiveFilters ? "/orders" : "/store"}
          />
        ) : (
          <section className="rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-4 sm:p-6">
            {/* Mobile cards */}
            <div className="space-y-3 md:hidden">
              {orders.map((order) => {
                const snapshot = parseProductSnapshot(order.product_snapshot);
                const detailHref = `/orders/${encodeURIComponent(order.order_code)}`;
                const reportHref = `/tickets?orderId=${encodeURIComponent(order.id)}&orderCode=${encodeURIComponent(order.order_code)}&intent=report_issue`;
                const supportHref = `/tickets?orderId=${encodeURIComponent(order.id)}&orderCode=${encodeURIComponent(order.order_code)}&intent=support`;
                const vaultEntry = vaultByOrderId.get(order.id);
                return (
                  <article
                    key={order.id}
                    className="space-y-2.5 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link
                        href={detailHref}
                        className="font-mono font-semibold text-[var(--accent-text,var(--accent-primary))] hover:underline"
                      >
                        {order.order_code}
                      </Link>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${getOrderStatusBadgeClass(order.status)}`}
                      >
                        {ORDER_STATUS_LABELS[order.status]}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        {snapshot.name}
                      </p>
                      {order.batch_code && (
                        <p className="font-mono text-[11px] text-slate-500">
                          Lô giỏ hàng: {order.batch_code}
                        </p>
                      )}
                      {order.sla_deadline_at &&
                        (order.status === "pending_approval" ||
                          order.status === "in_progress") && (
                          <SlaCountdownBadge
                            slaDeadlineAt={order.sla_deadline_at}
                            status={order.status}
                            overdueHref={detailHref}
                            serverNowMs={serverNowMs}
                          />
                        )}
                    </div>

                    <div className="flex items-center justify-between text-slate-500">
                      <span className="tabular-nums">
                        SL: {order.quantity} ×{" "}
                        {order.unit_price.toLocaleString("vi-VN")} ₫
                      </span>
                      <span className="font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
                        {order.total_amount.toLocaleString("vi-VN")} ₫
                      </span>
                    </div>

                    {vaultEntry && <OrderInlineDeliveryPanel entry={vaultEntry} />}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-[11px] text-slate-500">
                      <time dateTime={order.created_at}>
                        {VN_SHORT_DTF.format(new Date(order.created_at))}
                      </time>
                      <div className="flex flex-wrap items-center gap-2">
                        {snapshot.slug && (
                          <Link
                            href={`/store/${encodeURIComponent(snapshot.slug)}`}
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-800 hover:border-slate-200 hover:text-slate-900"
                          >
                            <ShoppingBag className="h-3 w-3" aria-hidden="true" />
                            <span>Mua lại</span>
                          </Link>
                        )}
                        <Link
                          href={reportHref}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-amber-800 hover:border-amber-200"
                        >
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          <span>Báo lỗi</span>
                        </Link>
                        <Link
                          href={supportHref}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sky-700 hover:border-sky-200"
                        >
                          <LifeBuoy className="h-3 w-3" aria-hidden="true" />
                          <span>Chat hỗ trợ</span>
                        </Link>
                        <Link
                          href={detailHref}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-3 py-1.5 font-semibold text-slate-900"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {order.status === "completed"
                              ? "Xem key"
                              : "Hóa đơn"}
                          </span>
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th scope="col" className="py-2.5 pr-4 font-medium">
                      Mã đơn
                    </th>
                    <th scope="col" className="py-2.5 pr-4 font-medium">
                      Sản phẩm
                    </th>
                    <th scope="col" className="py-2.5 pr-4 font-medium">
                      Số lượng
                    </th>
                    <th scope="col" className="py-2.5 pr-4 font-medium">
                      Tổng tiền
                    </th>
                    <th scope="col" className="py-2.5 pr-4 font-medium">
                      Trạng thái
                    </th>
                    <th scope="col" className="py-2.5 pr-4 font-medium">
                      Thời gian
                    </th>
                    <th scope="col" className="py-2.5 text-right font-medium">
                      Thao tác
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {orders.map((order) => {
                    const snapshot = parseProductSnapshot(order.product_snapshot);
                    const detailHref = `/orders/${encodeURIComponent(order.order_code)}`;
                    const reportHref = `/tickets?orderId=${encodeURIComponent(order.id)}&orderCode=${encodeURIComponent(order.order_code)}&intent=report_issue`;
                    const supportHref = `/tickets?orderId=${encodeURIComponent(order.id)}&orderCode=${encodeURIComponent(order.order_code)}&intent=support`;
                    const vaultEntry = vaultByOrderId.get(order.id);
                    const hasInlineDelivery = Boolean(
                      vaultEntry &&
                        ((order.status === "completed" &&
                          (vaultEntry.keys.length > 0 ||
                            vaultEntry.downloadUrl ||
                            vaultEntry.adminDeliveryNote)) ||
                          vaultEntry.serviceInputs.length > 0)
                    );
                    return (
                      <Fragment key={order.id}>
                        <tr className="text-slate-800">
                          <td className="py-3 pr-4 font-mono text-xs font-semibold">
                            <Link
                              href={detailHref}
                              className="text-[var(--accent-text,var(--accent-primary))] hover:underline"
                            >
                              {order.order_code}
                            </Link>
                            {order.batch_code && (
                              <span className="block text-[10px] font-normal text-slate-500">
                                Lô: {order.batch_code}
                              </span>
                            )}
                          </td>
                          <td className="max-w-xs py-3 pr-4">
                            <div className="flex items-center gap-2">
                              <ShoppingBag
                                className="h-3.5 w-3.5 shrink-0 text-slate-500"
                                aria-hidden="true"
                              />
                              <span className="truncate font-medium text-[var(--text-primary)]">
                                {snapshot.name}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 pr-4 font-mono text-xs tabular-nums">
                            {order.quantity}
                          </td>
                          <td className="py-3 pr-4 font-mono text-xs font-bold text-[var(--text-primary)] tabular-nums">
                            {order.total_amount.toLocaleString("vi-VN")} ₫
                          </td>
                          <td className="py-3 pr-4">
                            <div className="flex flex-col items-start gap-1">
                              <span
                                className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${getOrderStatusBadgeClass(order.status)}`}
                              >
                                {ORDER_STATUS_LABELS[order.status]}
                              </span>
                              {order.sla_deadline_at &&
                                (order.status === "pending_approval" ||
                                  order.status === "in_progress") && (
                                  <SlaCountdownBadge
                                    slaDeadlineAt={order.sla_deadline_at}
                                    status={order.status}
                                    overdueHref={detailHref}
                                    serverNowMs={serverNowMs}
                                  />
                                )}
                            </div>
                          </td>
                          <td className="py-3 pr-4 text-xs text-slate-500">
                            <time dateTime={order.created_at}>
                              {VN_SHORT_DTF.format(new Date(order.created_at))}
                            </time>
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {snapshot.slug && (
                                <Link
                                  href={`/store/${encodeURIComponent(snapshot.slug)}`}
                                  className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs font-medium text-slate-800 transition hover:border-slate-200 hover:text-slate-900"
                                >
                                  <ShoppingBag className="h-3 w-3" aria-hidden="true" />
                                  <span>Mua lại</span>
                                </Link>
                              )}
                              <Link
                                href={reportHref}
                                className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs font-medium text-amber-800 transition hover:border-amber-400/45"
                              >
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                <span>Báo lỗi</span>
                              </Link>
                              <Link
                                href={supportHref}
                                className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs font-medium text-sky-700 transition hover:border-cyan-400/45"
                              >
                                <LifeBuoy className="h-3 w-3" aria-hidden="true" />
                                <span>Chat hỗ trợ</span>
                              </Link>
                              <Link
                                href={detailHref}
                                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-3 py-1.5 text-xs font-semibold text-slate-900 transition hover:bg-[var(--accent-primary)]/25"
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>
                                  {order.status === "completed"
                                    ? "Xem key & Hóa đơn"
                                    : "Xem hóa đơn"}
                                </span>
                              </Link>
                            </div>
                          </td>
                        </tr>
                        {hasInlineDelivery && vaultEntry && (
                          <tr className="border-t-0">
                            <td colSpan={7} className="pb-4 pt-1">
                              <OrderInlineDeliveryPanel entry={vaultEntry} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-4">
              <PaginationBar
                currentPage={pagination.page}
                totalPages={totalPages}
                totalItems={totalCount}
                pageSize={DEFAULT_PAGE_SIZE}
                basePath="/orders"
                queryParams={{
                  q: searchQuery || undefined,
                  status: activeFilter !== "all" ? activeFilter : undefined,
                }}
              />
            </div>
          </section>
        ))}
    </div>
  );
}

export default function OrdersPage(props: OrdersPageProps) {
  return (
    <Suspense
      fallback={
        <PageSectionSkeleton className="mx-auto max-w-5xl px-4 py-8 sm:py-12" />
      }
    >
      <OrdersContent searchParams={props.searchParams} />
    </Suspense>
  );
}
