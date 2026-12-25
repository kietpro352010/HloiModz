"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { computeAuditJsonDiff, writeAdminAuditLog } from "@/lib/admin/audit";
import {
  buildSignedPreviewMapForDeliveryNote,
  removeReplacedPublicMediaUrls,
  validateKeyLinesVaultOwnership,
  validatePrivateVaultUrlsForActor,
} from "@/lib/admin/private-vault";
import {
  AuthorizationError,
  requirePermission,
  type AuthContext,
} from "@/lib/auth/guards";
import {
  getProductSellerApproval,
  getProductSellerInfo,
  isProductOwnedBySeller,
  isSellerProfile,
} from "@/lib/auth/roles";
import { invalidateCatalogCache } from "@/lib/catalog/store-catalog";
import {
  BLOX_FRUITS_ALL_PACKAGES,
  BLOX_FRUITS_CATALOG_VERSION,
  BLOX_FRUITS_CATEGORY_SLUG,
  BLOX_FRUITS_TEMPLATE_GROUPS,
  RETIRED_BLOX_FRUITS_TEMPLATE_SLUGS,
} from "@/lib/game/blox-fruits-catalog";
import { DEFAULT_GAME_CATEGORIES } from "@/lib/game/presets";
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Database, Json } from "@/lib/supabase/types";
import { analyzeRawKeyBatch } from "@/lib/utils/admin-tools";
import { runAfterResponse } from "@/lib/utils/after-response";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import {
  categoryUpsertSchema,
  importKeysSchema,
  importPoolKeysSchema,
  keyPoolUpsertSchema,
  linkProductKeyPoolSchema,
  productUpsertSchema,
  type CategoryUpsertInput,
  type ImportKeysInput,
  type ImportPoolKeysInput,
  type KeyPoolUpsertInput,
  type LinkProductKeyPoolInput,
  type ProductUpsertInput,
} from "@/lib/validation/admin";

export interface AdminProductActionResult {
  ok: boolean;
  message: string;
  productId?: string;
  poolId?: string;
  summary?: {
    submitted: number;
    inserted: number;
    skipped: number;
  };
}

const PRODUCT_ADMIN_SELECT =
  "id, category_id, name, slug, short_description, description, price, original_price, thumbnail_url, gallery_urls, badge_text, is_featured, is_visible, is_on_sale, is_demo, sort_order, sold_count, created_at, updated_at, product_mode, bypass_url, free_instruction, operational_status, version_label, download_visibility, warranty_label, pre_purchase_note, variant_group, variant_label, variant_sort_order, hide_from_store_grid, service_fields, sla_hours, sla_label, volume_tiers, allow_preorder, flash_sale_price, flash_sale_ends_at, low_stock_threshold, stock_limit, key_pool_id, product_specs" as const;

const PRODUCT_ADMIN_SELECT_NO_KEY_POOL =
  "id, category_id, name, slug, short_description, description, price, original_price, thumbnail_url, gallery_urls, badge_text, is_featured, is_visible, is_on_sale, is_demo, sort_order, sold_count, created_at, updated_at, product_mode, bypass_url, free_instruction, operational_status, version_label, download_visibility, warranty_label, pre_purchase_note, variant_group, variant_label, variant_sort_order, hide_from_store_grid, service_fields, sla_hours, sla_label, volume_tiers, allow_preorder, flash_sale_price, flash_sale_ends_at, low_stock_threshold, stock_limit, product_specs" as const;

export interface AdminProductPrivateFieldsResult {
  ok: boolean;
  message?: string;
  download_url: string;
  free_public_code: string;
  cost_price: number;
  previewUrls: Record<string, string>;
}

export async function getAdminProductPrivateFieldsAction(
  productId: string
): Promise<AdminProductPrivateFieldsResult> {
  try {
    const ctx = await requirePermission("manage_products");
    const validId = z.string().uuid("Mã sản phẩm không hợp lệ.").safeParse(productId);
    if (!validId.success) {
      return {
        ok: false,
        message: "Mã sản phẩm không hợp lệ.",
        download_url: "",
        free_public_code: "",
        cost_price: 0,
        previewUrls: {},
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return {
        ok: false,
        message: "Chưa cấu hình kết nối Supabase.",
        download_url: "",
        free_public_code: "",
        cost_price: 0,
        previewUrls: {},
      };
    }

    if (isSellerProfile(ctx.profile)) {
      const adminClient = tryCreateAdminClient();
      if (!adminClient) {
        return {
          ok: false,
          message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ.",
          download_url: "",
          free_public_code: "",
          cost_price: 0,
          previewUrls: {},
        };
      }

      const { data: prodRow } = await adminClient
        .from("products")
        .select("id, product_specs, download_url, free_public_code")
        .eq("id", validId.data)
        .maybeSingle();

      if (!prodRow || !isProductOwnedBySeller(prodRow, ctx.userId)) {
        return {
          ok: false,
          message: "Bạn chỉ có quyền xem dữ liệu sản phẩm do chính bạn đăng bán.",
          download_url: "",
          free_public_code: "",
          cost_price: 0,
          previewUrls: {},
        };
      }

      const freePublicCode =
        typeof prodRow.free_public_code === "string"
          ? prodRow.free_public_code
          : "";
      const previewUrls = await buildSignedPreviewMapForDeliveryNote(freePublicCode);
      return {
        ok: true,
        download_url:
          typeof prodRow.download_url === "string" ? prodRow.download_url : "",
        free_public_code: freePublicCode,
        cost_price: 0,
        previewUrls,
      };
    }

    const { data, error } = await supabase.rpc("admin_get_product_private_fields", {
      p_product_id: validId.data,
    });

    if (error || !data || typeof data !== "object" || Array.isArray(data)) {
      return {
        ok: false,
        message: error
          ? mapRpcErrorToVietnamese(error)
          : "Không thể tải dữ liệu bảo mật của sản phẩm.",
        download_url: "",
        free_public_code: "",
        cost_price: 0,
        previewUrls: {},
      };
    }

    const rec = data as {
      download_url?: unknown;
      cost_price?: unknown;
      free_public_code?: unknown;
    };
    const freePublicCode =
      typeof rec.free_public_code === "string" ? rec.free_public_code : "";
    const previewUrls = await buildSignedPreviewMapForDeliveryNote(freePublicCode);

    return {
      ok: true,
      download_url: typeof rec.download_url === "string" ? rec.download_url : "",
      free_public_code: freePublicCode,
      cost_price:
        ctx.profile.role === "admin" &&
        typeof rec.cost_price === "number" &&
        Number.isFinite(rec.cost_price)
          ? rec.cost_price
          : 0,
      previewUrls,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return {
        ok: false,
        message: err.message,
        download_url: "",
        free_public_code: "",
        cost_price: 0,
        previewUrls: {},
      };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi tải dữ liệu bảo mật của sản phẩm.",
      download_url: "",
      free_public_code: "",
      cost_price: 0,
      previewUrls: {},
    };
  }
}

const LEGACY_PRODUCT_ADMIN_SELECT =
  "id, category_id, name, slug, short_description, description, price, original_price, thumbnail_url, gallery_urls, badge_text, is_featured, is_visible, is_on_sale, is_demo, sort_order, sold_count, created_at, updated_at, product_mode, bypass_url, free_instruction, operational_status, version_label, download_visibility, warranty_label, pre_purchase_note, variant_group, variant_label, variant_sort_order, hide_from_store_grid, service_fields, sla_hours, sla_label, volume_tiers, allow_preorder, flash_sale_price, flash_sale_ends_at, low_stock_threshold" as const;

function isMissingProductColumnError(
  err: { code?: unknown; message?: unknown } | null | undefined,
  columnName?: string
): boolean {
  if (!err) return false;
  if (err.code === "42703" || err.code === "PGRST204") {
    if (!columnName) return true;
    return typeof err.message === "string"
      ? err.message.includes(columnName)
      : true;
  }
  return (
    typeof err.message === "string" &&
    (columnName ? err.message.includes(columnName) : err.message.includes("does not exist"))
  );
}

function maskKeyForAudit(keyValue: string): string {
  const trimmed = keyValue.trim();
  if (trimmed.length <= 4) return "****";
  return `****-${trimmed.slice(-4)}`;
}

async function revalidateProductSlugById(
  supabase: NonNullable<Awaited<ReturnType<typeof tryCreateClient>>>,
  productId: string | null | undefined
): Promise<void> {
  if (!productId) return;
  try {
    const query = supabase.from("products") as unknown as {
      select?: (cols: string) => {
        eq: (col: string, val: string) => {
          maybeSingle: () => Promise<{ data: { slug?: string | null } | null }>;
        };
      };
    };
    if (typeof query?.select !== "function") {
      revalidatePath("/store/[slug]", "page");
      return;
    }
    const { data } = await query
      .select("slug")
      .eq("id", productId)
      .maybeSingle();
    if (data?.slug) {
      revalidatePath(`/store/${data.slug}`);
    }
  } catch {
    // Best-effort PDP revalidation in partial test mocks
  }
}

export async function upsertProductAction(
  input: ProductUpsertInput
): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_products");
    const parsed = productUpsertSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Thông tin sản phẩm không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const isOwnerAdmin = ctx.profile.role === "admin";
    const isSeller = isSellerProfile(ctx.profile);
    const db = isSeller ? tryCreateAdminClient() : supabase;
    if (!db) {
      return {
        ok: false,
        message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ.",
      };
    }

    const { id, ...rawFields } = parsed.data;
    const hasCustomInputs =
      Array.isArray(rawFields.service_fields) && rawFields.service_fields.length > 0;
    const effectiveMode =
      rawFields.product_mode === "paid_manual" && hasCustomInputs
        ? "service"
        : rawFields.product_mode;
    const isFreeMode =
      effectiveMode === "free_link" || effectiveMode === "free_direct";

    if (isSeller && isFreeMode) {
      return {
        ok: false,
        message:
          "Đối tác (Seller) chỉ được đăng bán sản phẩm thương mại (Hàng tự động hoặc Hàng thủ công).",
      };
    }

    const productVaultCheck = validatePrivateVaultUrlsForActor(
      [rawFields.download_url, rawFields.free_public_code],
      { isSeller, userId: ctx.userId }
    );
    if (!productVaultCheck.ok) {
      return { ok: false, message: productVaultCheck.error };
    }

    const isFixedAuto =
      effectiveMode === "paid_auto" &&
      rawFields.product_specs?.auto_delivery_kind === "fixed";
    const supportsKeyPool = effectiveMode === "paid_auto" && !isFixedAuto;
    const resolvedKeyPoolId = supportsKeyPool ? (rawFields.key_pool_id ?? null) : null;
    const supportsSla =
      effectiveMode === "service" || effectiveMode === "paid_manual";
    const resolvedStockLimit =
      isFixedAuto || effectiveMode === "paid_manual" || effectiveMode === "service"
        ? (rawFields.stock_limit ?? rawFields.product_specs?.stock_limit ?? null)
        : null;
    const rawSpecs = rawFields.product_specs ?? {};
    const effectiveGameServiceType = rawSpecs.game_service_type ?? null;
    const syncedSpecs: Record<string, unknown> = {
      ...rawSpecs,
      auto_delivery_kind: isFixedAuto ? ("fixed" as const) : ("key_pool" as const),
      stock_limit: null,
    };

    // Keep JSONB lean and prevent cross-type stale metadata
    if (
      effectiveGameServiceType === "item" ||
      effectiveGameServiceType === "boosting" ||
      !syncedSpecs.account_code
    ) {
      delete syncedSpecs.account_code;
    }
    if (
      effectiveGameServiceType === "account" ||
      effectiveGameServiceType === "account_random" ||
      !syncedSpecs.service_prerequisite
    ) {
      delete syncedSpecs.service_prerequisite;
    }
    if (!syncedSpecs.game_service_type) {
      delete syncedSpecs.game_service_type;
    }
    if (!syncedSpecs.preview_video_url) {
      delete syncedSpecs.preview_video_url;
    }
    if (!syncedSpecs.group_title) {
      delete syncedSpecs.group_title;
    }
    if (typeof syncedSpecs.group_min_price !== "number") {
      delete syncedSpecs.group_min_price;
    }
    if (typeof syncedSpecs.group_package_count !== "number") {
      delete syncedSpecs.group_package_count;
    }

    const nowIso = new Date().toISOString();

    if (isSeller) {
      syncedSpecs.seller_id = ctx.userId;
      syncedSpecs.seller_handle = ctx.username;
      if (!id) {
        syncedSpecs.seller_approval_status = "pending";
        syncedSpecs.seller_submitted_at = nowIso;
        syncedSpecs.seller_reviewed_at = null;
        syncedSpecs.seller_reviewed_by = null;
        syncedSpecs.seller_rejection_reason = null;
      }
    } else {
      delete syncedSpecs.seller_id;
      delete syncedSpecs.seller_handle;
      delete syncedSpecs.seller_approval_status;
      delete syncedSpecs.seller_submitted_at;
      delete syncedSpecs.seller_reviewed_at;
      delete syncedSpecs.seller_reviewed_by;
      delete syncedSpecs.seller_rejection_reason;
    }

    const buildSpecsPayload = (
      base: Record<string, unknown>,
      stockLimitVal: number | null
    ): Record<string, unknown> =>
      stockLimitVal !== null
        ? { ...base, stock_limit: stockLimitVal }
        : { ...base, stock_limit: null };

    const fields = {
      ...rawFields,
      product_mode: effectiveMode,
      price: isFreeMode ? 0 : rawFields.price,
      original_price: isFreeMode ? null : rawFields.original_price,
      cost_price: isFreeMode ? 0 : isOwnerAdmin ? rawFields.cost_price : 0,
      is_featured: isSeller ? false : rawFields.is_featured,
      is_visible: isSeller && !id ? false : rawFields.is_visible,
      is_on_sale: isSeller && !id ? false : rawFields.is_on_sale,
      bypass_url:
        effectiveMode === "free_link" ? rawFields.bypass_url : null,
      free_instruction: isFreeMode ? rawFields.free_instruction : "",
      free_public_code:
        isFreeMode || isFixedAuto ? rawFields.free_public_code : null,
      download_visibility: isFixedAuto
        ? "buyers_only"
        : rawFields.download_visibility,
      service_fields:
        (effectiveMode === "service"
          ? rawFields.service_fields
          : []) as unknown as Json,
      sla_hours: supportsSla ? rawFields.sla_hours : null,
      sla_label: supportsSla ? rawFields.sla_label : "",
      volume_tiers: (isFreeMode ? [] : rawFields.volume_tiers) as unknown as Json,
      allow_preorder:
        effectiveMode === "paid_auto" && !isFixedAuto
          ? Boolean(rawFields.allow_preorder)
          : false,
      flash_sale_price: isFreeMode ? null : rawFields.flash_sale_price,
      flash_sale_ends_at: isFreeMode ? null : rawFields.flash_sale_ends_at,
      low_stock_threshold: rawFields.low_stock_threshold,
      stock_limit: resolvedStockLimit,
      key_pool_id: resolvedKeyPoolId,
      product_specs: syncedSpecs as unknown as Json,
      gallery_urls: rawFields.gallery_urls as unknown as Json,
    };

    const SELECT_WITHOUT_KEY_POOL = PRODUCT_ADMIN_SELECT.replace(", key_pool_id", "");
    const SELECT_WITHOUT_STOCK_LIMIT = SELECT_WITHOUT_KEY_POOL.replace(", stock_limit", "");

    const verifyKeyPoolOwnership = async (
      poolIdToCheck: string | null,
      expectedOwnerId: string | null
    ): Promise<string | null> => {
      if (!poolIdToCheck) return null;
      // Use service client when available so Staff (manage_products) editing a Seller product
      // linked to a Seller-owned key pool is not blocked by key_pools RLS visibility.
      const poolDb = tryCreateAdminClient() ?? db;
      const { data: poolRow, error: poolErr } = await poolDb
        .from("key_pools")
        .select("id, owner_id")
        .eq("id", poolIdToCheck)
        .maybeSingle();
      if (poolErr) {
        if (isMissingProductColumnError(poolErr, "key_pools")) {
          return null;
        }
        return mapRpcErrorToVietnamese(poolErr);
      }
      if (!poolRow) {
        return mapRpcErrorToVietnamese("INVALID_KEY_POOL");
      }
      if ((poolRow.owner_id ?? null) !== (expectedOwnerId ?? null)) {
        return mapRpcErrorToVietnamese("KEY_POOL_OWNER_MISMATCH");
      }
      return null;
    };

    if (id) {
      let oldRes = await db
        .from("products")
        .select(PRODUCT_ADMIN_SELECT)
        .eq("id", id)
        .maybeSingle();

      if (oldRes.error && isMissingProductColumnError(oldRes.error, "key_pool_id")) {
        oldRes = await db
          .from("products")
          .select(SELECT_WITHOUT_KEY_POOL as unknown as typeof PRODUCT_ADMIN_SELECT)
          .eq("id", id)
          .maybeSingle();
      }

      if (oldRes.error && isMissingProductColumnError(oldRes.error, "stock_limit")) {
        oldRes = await db
          .from("products")
          .select(SELECT_WITHOUT_STOCK_LIMIT as unknown as typeof PRODUCT_ADMIN_SELECT)
          .eq("id", id)
          .maybeSingle();
      }

      if (oldRes.error && isMissingProductColumnError(oldRes.error, "product_specs")) {
        oldRes = await db
          .from("products")
          .select(LEGACY_PRODUCT_ADMIN_SELECT as unknown as typeof PRODUCT_ADMIN_SELECT)
          .eq("id", id)
          .maybeSingle();
      }

      if (oldRes.error || !oldRes.data) {
        return { ok: false, message: "Không tìm thấy sản phẩm cần cập nhật." };
      }
      const oldRow = oldRes.data;

      if (isSeller && !isProductOwnedBySeller(oldRow, ctx.userId)) {
        return {
          ok: false,
          message: "Bạn chỉ có quyền chỉnh sửa sản phẩm do chính bạn đăng bán.",
        };
      }

      const oldApproval = getProductSellerApproval(oldRow);
      const oldSeller = getProductSellerInfo(oldRow);
      const poolOwnerError = await verifyKeyPoolOwnership(
        resolvedKeyPoolId,
        isSeller ? ctx.userId : (oldSeller.sellerId ?? null)
      );
      if (poolOwnerError) {
        return { ok: false, message: poolOwnerError };
      }
      const oldSpecs =
        oldRow.product_specs &&
        typeof oldRow.product_specs === "object" &&
        !Array.isArray(oldRow.product_specs)
          ? (oldRow.product_specs as Record<string, unknown>)
          : {};
      if (
        typeof oldSpecs.template_version === "string" &&
        !syncedSpecs.template_version
      ) {
        syncedSpecs.template_version = oldSpecs.template_version;
      }
      if (
        typeof oldSpecs.group_title === "string" &&
        !syncedSpecs.group_title
      ) {
        syncedSpecs.group_title = oldSpecs.group_title;
      }
      if (
        typeof oldSpecs.group_min_price === "number" &&
        typeof syncedSpecs.group_min_price !== "number"
      ) {
        syncedSpecs.group_min_price = oldSpecs.group_min_price;
      }
      if (
        typeof oldSpecs.group_package_count === "number" &&
        typeof syncedSpecs.group_package_count !== "number"
      ) {
        syncedSpecs.group_package_count = oldSpecs.group_package_count;
      }
      let requiresReapprovalFromApproved = false;

      if (isSeller) {
        fields.is_featured = oldRow.is_featured;
        if (oldApproval.status === "pending" || oldApproval.status === "rejected") {
          fields.is_visible = false;
          fields.is_on_sale = false;
          syncedSpecs.seller_approval_status = "pending";
          syncedSpecs.seller_submitted_at = nowIso;
          syncedSpecs.seller_reviewed_at = null;
          syncedSpecs.seller_reviewed_by = null;
          syncedSpecs.seller_rejection_reason = null;
        } else {
          const privRes = await db
            .from("products")
            .select("download_url, free_public_code")
            .eq("id", id)
            .maybeSingle();
          const oldPriv = privRes.data as
            | { download_url?: string | null; free_public_code?: string | null }
            | null
            | undefined;

          const materialChanged =
            oldRow.name !== fields.name ||
            oldRow.slug !== fields.slug ||
            (oldRow.category_id ?? null) !== (fields.category_id ?? null) ||
            oldRow.short_description !== fields.short_description ||
            oldRow.description !== fields.description ||
            oldRow.price !== fields.price ||
            (oldRow.original_price ?? null) !== (fields.original_price ?? null) ||
            (oldRow.flash_sale_price ?? null) !== (fields.flash_sale_price ?? null) ||
            (oldRow.flash_sale_ends_at ?? null) !== (fields.flash_sale_ends_at ?? null) ||
            oldRow.product_mode !== fields.product_mode ||
            (oldRow.badge_text ?? null) !== (fields.badge_text ?? null) ||
            (oldRow.pre_purchase_note ?? null) !== (fields.pre_purchase_note ?? null) ||
            (oldRow.warranty_label ?? null) !== (fields.warranty_label ?? null) ||
            (oldRow.sla_label ?? null) !== (fields.sla_label ?? null) ||
            (oldRow.sla_hours ?? null) !== (fields.sla_hours ?? null) ||
            (oldRow.version_label ?? null) !== (fields.version_label ?? null) ||
            (oldRow.variant_label ?? null) !== (fields.variant_label ?? null) ||
            (oldRow.variant_group ?? null) !== (fields.variant_group ?? null) ||
            (oldRow.bypass_url ?? null) !== (fields.bypass_url ?? null) ||
            (oldRow.free_instruction ?? "") !== (fields.free_instruction ?? "") ||
            (oldRow.thumbnail_url ?? null) !== (fields.thumbnail_url ?? null) ||
            oldRow.download_visibility !== fields.download_visibility ||
            JSON.stringify(oldRow.gallery_urls ?? []) !==
              JSON.stringify(fields.gallery_urls ?? []) ||
            JSON.stringify(oldRow.service_fields ?? []) !==
              JSON.stringify(fields.service_fields ?? []) ||
            JSON.stringify(oldRow.volume_tiers ?? []) !==
              JSON.stringify(fields.volume_tiers ?? []) ||
            (oldSpecs.auto_delivery_kind ?? "key_pool") !==
              (syncedSpecs.auto_delivery_kind ?? "key_pool") ||
            (oldSpecs.preview_video_url ?? null) !==
              (syncedSpecs.preview_video_url ?? null) ||
            (oldSpecs.game_service_type ?? null) !==
              (syncedSpecs.game_service_type ?? null) ||
            (oldSpecs.account_code ?? null) !==
              (syncedSpecs.account_code ?? null) ||
            (oldSpecs.service_prerequisite ?? null) !==
              (syncedSpecs.service_prerequisite ?? null) ||
            (oldSpecs.key_type ?? "") !== (syncedSpecs.key_type ?? "") ||
            (oldSpecs.duration_label ?? "") !==
              (syncedSpecs.duration_label ?? "") ||
            (oldSpecs.device_limit ?? "") !==
              (syncedSpecs.device_limit ?? "") ||
            (oldSpecs.compatibility ?? "") !==
              (syncedSpecs.compatibility ?? "") ||
            (oldSpecs.activation_method ?? "") !==
              (syncedSpecs.activation_method ?? "") ||
            (oldSpecs.delivery_time ?? "") !==
              (syncedSpecs.delivery_time ?? "") ||
            (oldSpecs.warranty_terms ?? "") !==
              (syncedSpecs.warranty_terms ?? "") ||
            Boolean(oldSpecs.hwid_lock) !== Boolean(syncedSpecs.hwid_lock) ||
            Boolean(oldSpecs.require_hwid) !==
              Boolean(syncedSpecs.require_hwid) ||
            JSON.stringify(oldSpecs.custom_specs ?? []) !==
              JSON.stringify(syncedSpecs.custom_specs ?? []) ||
            (oldPriv?.download_url ?? null) !== (fields.download_url ?? null) ||
            (oldPriv?.free_public_code ?? null) !== (fields.free_public_code ?? null);

          if (materialChanged) {
            requiresReapprovalFromApproved = true;
            fields.is_visible = false;
            fields.is_on_sale = false;
            syncedSpecs.seller_approval_status = "pending";
            syncedSpecs.seller_submitted_at = nowIso;
            syncedSpecs.seller_reviewed_at = null;
            syncedSpecs.seller_reviewed_by = null;
            syncedSpecs.seller_rejection_reason = null;
          } else {
            syncedSpecs.seller_approval_status = "approved";
            syncedSpecs.seller_submitted_at = oldApproval.submittedAt;
            syncedSpecs.seller_reviewed_at = oldApproval.reviewedAt;
            syncedSpecs.seller_reviewed_by = oldApproval.reviewedBy;
            syncedSpecs.seller_rejection_reason = null;
            if (oldSpecs.admin_hidden === true) {
              fields.is_visible = false;
              syncedSpecs.admin_hidden = true;
            }
          }
        }
      } else if (oldSeller.sellerId) {
        syncedSpecs.seller_id = oldSeller.sellerId;
        syncedSpecs.seller_handle = oldSeller.sellerHandle;
        if (fields.is_visible && oldApproval.status !== "approved") {
          syncedSpecs.seller_approval_status = "approved";
          syncedSpecs.seller_submitted_at = oldApproval.submittedAt ?? nowIso;
          syncedSpecs.seller_reviewed_at = nowIso;
          syncedSpecs.seller_reviewed_by = ctx.username || ctx.userId;
          syncedSpecs.seller_rejection_reason = null;
          syncedSpecs.admin_hidden = false;
        } else {
          syncedSpecs.seller_approval_status = oldApproval.status;
          syncedSpecs.seller_submitted_at = oldApproval.submittedAt;
          syncedSpecs.seller_reviewed_at = oldApproval.reviewedAt;
          syncedSpecs.seller_reviewed_by = oldApproval.reviewedBy;
          syncedSpecs.seller_rejection_reason = oldApproval.rejectionReason;
          syncedSpecs.admin_hidden = fields.is_visible
            ? false
            : oldApproval.status === "approved" || oldSpecs.admin_hidden === true;
        }
      }
      if (fields.variant_group && !fields.hide_from_store_grid) {
        if (!syncedSpecs.group_title && typeof oldSpecs.group_title === "string" && oldSpecs.group_title.trim()) {
          syncedSpecs.group_title = oldSpecs.group_title.trim();
        }
        if (
          typeof syncedSpecs.group_min_price !== "number" &&
          typeof oldSpecs.group_min_price === "number"
        ) {
          syncedSpecs.group_min_price = oldSpecs.group_min_price;
        }
        if (
          typeof syncedSpecs.group_package_count !== "number" &&
          typeof oldSpecs.group_package_count === "number"
        ) {
          syncedSpecs.group_package_count = oldSpecs.group_package_count;
        }
      }
      fields.product_specs = syncedSpecs as unknown as Json;

      if (!isOwnerAdmin) {
        delete (fields as { cost_price?: number }).cost_price;
      }

      let updateRes = await db
        .from("products")
        .update(fields)
        .eq("id", id)
        .select(PRODUCT_ADMIN_SELECT)
        .single();

      if (updateRes.error && isMissingProductColumnError(updateRes.error, "key_pool_id")) {
        const noPoolFields = { ...fields };
        delete (noPoolFields as { key_pool_id?: unknown }).key_pool_id;
        updateRes = await db
          .from("products")
          .update(noPoolFields)
          .eq("id", id)
          .select(SELECT_WITHOUT_KEY_POOL as unknown as typeof PRODUCT_ADMIN_SELECT)
          .single();
      }

      if (updateRes.error && isMissingProductColumnError(updateRes.error, "stock_limit")) {
        const noStockFields = {
          ...fields,
          product_specs: buildSpecsPayload(syncedSpecs, resolvedStockLimit) as unknown as Json,
        };
        delete (noStockFields as { stock_limit?: unknown }).stock_limit;
        delete (noStockFields as { key_pool_id?: unknown }).key_pool_id;
        updateRes = await db
          .from("products")
          .update(noStockFields)
          .eq("id", id)
          .select(SELECT_WITHOUT_STOCK_LIMIT as unknown as typeof PRODUCT_ADMIN_SELECT)
          .single();
      }

      if (updateRes.error && isMissingProductColumnError(updateRes.error, "product_specs")) {
        const legacyFields = { ...fields };
        delete (legacyFields as { stock_limit?: unknown }).stock_limit;
        delete (legacyFields as { key_pool_id?: unknown }).key_pool_id;
        delete (legacyFields as { product_specs?: unknown }).product_specs;
        updateRes = await db
          .from("products")
          .update(legacyFields)
          .eq("id", id)
          .select(LEGACY_PRODUCT_ADMIN_SELECT as unknown as typeof PRODUCT_ADMIN_SELECT)
          .single();
      }

      if (updateRes.error || !updateRes.data) {
        if (updateRes.error?.code === "23505") {
          const errBlob = `${updateRes.error.message ?? ""} ${updateRes.error.details ?? ""}`.toLowerCase();
          if (errBlob.includes("account_code")) {
            return {
              ok: false,
              message:
                "Mã số tài khoản (#MS) này đã được dùng cho sản phẩm khác. Vui lòng chọn mã khác.",
            };
          }
          return {
            ok: false,
            message: "Slug sản phẩm đã tồn tại. Vui lòng chọn slug khác.",
          };
        }
        return {
          ok: false,
          message: updateRes.error
            ? mapRpcErrorToVietnamese(updateRes.error)
            : "Không thể cập nhật sản phẩm. Vui lòng thử lại.",
        };
      }
      const updated = updateRes.data;
      const { oldDiff, newDiff } = computeAuditJsonDiff(
        oldRow as unknown as Record<string, unknown>,
        updated as unknown as Record<string, unknown>
      );

      await writeAdminAuditLog(db, {
        actorId: ctx.userId,
        action: "admin_update_product",
        targetType: "product",
        targetId: updated.id,
        oldData: oldDiff,
        newData: newDiff,
      });

      const oldGallery = Array.isArray(oldRow.gallery_urls)
        ? oldRow.gallery_urls.filter((u): u is string => typeof u === "string")
        : [];
      const newGallery = Array.isArray(updated.gallery_urls)
        ? updated.gallery_urls.filter((u): u is string => typeof u === "string")
        : [];
      await removeReplacedPublicMediaUrls(
        [oldRow.thumbnail_url, ...oldGallery],
        [updated.thumbnail_url, ...newGallery],
        isSeller ? [`products/seller-${ctx.userId}`] : ["products"]
      );

      if (isSeller && (oldApproval.status === "rejected" || requiresReapprovalFromApproved)) {
        runAfterResponse(() =>
          dispatchAdminAlert({
            kind: "order",
            title: requiresReapprovalFromApproved
              ? `Seller @${ctx.username || "seller"} chỉnh sửa SP đã duyệt — cần duyệt lại`
              : `Seller @${ctx.username || "seller"} gửi duyệt lại sản phẩm`,
            lines: [
              `Sản phẩm: ${updated.name}`,
              `Giá bán: ${updated.price.toLocaleString("vi-VN")} ₫`,
              "Mở Admin → Sản phẩm để xem trước & duyệt lên shop.",
            ],
          })
        );
      }

      invalidateCatalogCache();
      revalidatePath("/admin/products");
      revalidatePath("/admin/sellers");
      revalidatePath("/seller");
      revalidatePath("/seller/products");
      revalidatePath("/admin");
      revalidatePath("/store");
      revalidatePath("/");
      revalidatePath(`/store/${oldRow.slug}`);
      revalidatePath(`/store/${updated.slug}`);

      return {
        ok: true,
        message: isSeller
          ? requiresReapprovalFromApproved
            ? "Đã lưu thay đổi nội dung/giá và chuyển sản phẩm về hàng đợi Admin duyệt lại trước khi hiển thị."
            : oldApproval.status === "rejected"
              ? "Đã cập nhật và gửi lại sản phẩm cho Admin duyệt."
              : oldApproval.status === "pending"
                ? "Đã lưu thay đổi. Sản phẩm vẫn đang chờ Admin phê duyệt."
                : "Đã cập nhật sản phẩm thành công."
          : "Đã cập nhật sản phẩm thành công.",
        productId: updated.id,
      };
    }

    const createPoolError = await verifyKeyPoolOwnership(
      resolvedKeyPoolId,
      isSeller ? ctx.userId : null
    );
    if (createPoolError) {
      return { ok: false, message: createPoolError };
    }

    let insertRes = await db
      .from("products")
      .insert(fields)
      .select(PRODUCT_ADMIN_SELECT)
      .single();

    if (insertRes.error && isMissingProductColumnError(insertRes.error, "key_pool_id")) {
      const noPoolFields = { ...fields };
      delete (noPoolFields as { key_pool_id?: unknown }).key_pool_id;
      insertRes = await db
        .from("products")
        .insert(noPoolFields)
        .select(SELECT_WITHOUT_KEY_POOL as unknown as typeof PRODUCT_ADMIN_SELECT)
        .single();
    }

    if (insertRes.error && isMissingProductColumnError(insertRes.error, "stock_limit")) {
      const noStockFields = {
        ...fields,
        product_specs: buildSpecsPayload(syncedSpecs, resolvedStockLimit) as unknown as Json,
      };
      delete (noStockFields as { stock_limit?: unknown }).stock_limit;
      delete (noStockFields as { key_pool_id?: unknown }).key_pool_id;
      insertRes = await db
        .from("products")
        .insert(noStockFields)
        .select(SELECT_WITHOUT_STOCK_LIMIT as unknown as typeof PRODUCT_ADMIN_SELECT)
        .single();
    }

    if (insertRes.error && isMissingProductColumnError(insertRes.error, "product_specs")) {
      const legacyFields = { ...fields };
      delete (legacyFields as { stock_limit?: unknown }).stock_limit;
      delete (legacyFields as { key_pool_id?: unknown }).key_pool_id;
      delete (legacyFields as { product_specs?: unknown }).product_specs;
      insertRes = await db
        .from("products")
        .insert(legacyFields)
        .select(LEGACY_PRODUCT_ADMIN_SELECT as unknown as typeof PRODUCT_ADMIN_SELECT)
        .single();
    }

    if (insertRes.error || !insertRes.data) {
      if (insertRes.error?.code === "23505") {
        const errBlob = `${insertRes.error.message ?? ""} ${insertRes.error.details ?? ""}`.toLowerCase();
        if (errBlob.includes("account_code")) {
          return {
            ok: false,
            message:
              "Mã số tài khoản (#MS) này đã được dùng cho sản phẩm khác. Vui lòng chọn mã khác.",
          };
        }
        return {
          ok: false,
          message: "Slug sản phẩm đã tồn tại. Vui lòng chọn slug khác.",
        };
      }
      return {
        ok: false,
        message: insertRes.error
          ? mapRpcErrorToVietnamese(insertRes.error)
          : "Không thể tạo sản phẩm mới. Vui lòng thử lại.",
      };
    }
    const inserted = insertRes.data;

    await writeAdminAuditLog(db, {
      actorId: ctx.userId,
      action: isSeller ? "seller_submit_product" : "admin_create_product",
      targetType: "product",
      targetId: inserted.id,
      oldData: null,
      newData: isSeller
        ? ({
            name: inserted.name,
            slug: inserted.slug,
            product_mode: inserted.product_mode,
            price: inserted.price,
            seller_handle: ctx.username,
            seller_approval_status: "pending",
            is_visible: inserted.is_visible,
            is_on_sale: inserted.is_on_sale,
          } as unknown as Json)
        : (inserted as unknown as Json),
    });

    if (isSeller) {
      runAfterResponse(() =>
        dispatchAdminAlert({
          kind: "order",
          title: `Sản phẩm Seller mới chờ duyệt: ${inserted.name}`,
          lines: [
            `Đối tác: @${ctx.username || "seller"}`,
            `Giá bán: ${inserted.price.toLocaleString("vi-VN")} ₫`,
            "Mở Admin → Tổng quan / Sản phẩm để xem trước và phê duyệt lên shop.",
          ],
        })
      );
    }

    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/admin/sellers");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/");
    revalidatePath(`/store/${inserted.slug}`);

    return {
      ok: true,
      message: isSeller
        ? "Đã gửi sản phẩm cho Admin duyệt. Sản phẩm sẽ lên cửa hàng ngay sau khi Admin phê duyệt."
        : "Đã tạo sản phẩm mới thành công.",
      productId: inserted.id,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Đã xảy ra lỗi hệ thống khi lưu sản phẩm.",
    };
  }
}

export async function deleteProductAction(
  productId: string
): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_products");
    const validId = z.string().uuid("Mã sản phẩm không hợp lệ.").safeParse(productId);
    if (!validId.success) {
      return { ok: false, message: validId.error.issues[0]?.message ?? "Mã sản phẩm không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const isSeller = isSellerProfile(ctx.profile);
    const db = isSeller ? tryCreateAdminClient() : supabase;
    if (!db) {
      return { ok: false, message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ." };
    }

    let oldRes = await db
      .from("products")
      .select(PRODUCT_ADMIN_SELECT)
      .eq("id", validId.data)
      .maybeSingle();

    if (oldRes.error && isMissingProductColumnError(oldRes.error, "key_pool_id")) {
      oldRes = await db
        .from("products")
        .select(PRODUCT_ADMIN_SELECT_NO_KEY_POOL as unknown as typeof PRODUCT_ADMIN_SELECT)
        .eq("id", validId.data)
        .maybeSingle();
    }
    if (oldRes.error) {
      oldRes = await db
        .from("products")
        .select(LEGACY_PRODUCT_ADMIN_SELECT as unknown as typeof PRODUCT_ADMIN_SELECT)
        .eq("id", validId.data)
        .maybeSingle();
    }
    const oldRow = oldRes.data;

    if (!oldRow) {
      return { ok: false, message: "Không tìm thấy sản phẩm." };
    }

    if (isSeller && !isProductOwnedBySeller(oldRow, ctx.userId)) {
      return {
        ok: false,
        message: "Bạn chỉ có quyền xóa sản phẩm do chính bạn đăng bán.",
      };
    }

    const { error } = await db
      .from("products")
      .delete()
      .eq("id", validId.data);

    if (error) {
      if (error.code === "23503") {
        return {
          ok: false,
          message:
            "Không thể xóa sản phẩm đã có đơn hàng. Hãy tắt hiển thị hoặc ngừng bán.",
        };
      }
      return { ok: false, message: "Không thể xóa sản phẩm." };
    }

    await writeAdminAuditLog(db, {
      actorId: ctx.userId,
      action: "admin_delete_product",
      targetType: "product",
      targetId: validId.data,
      oldData: oldRow as unknown as Json,
      newData: null,
    });

    // Best-effort cleanup of owned public-media/products/* assets to preserve Supabase Free 1GB storage
    const oldGallery = Array.isArray(oldRow.gallery_urls)
      ? oldRow.gallery_urls.filter((u): u is string => typeof u === "string")
      : [];
    await removeReplacedPublicMediaUrls(
      [oldRow.thumbnail_url, ...oldGallery],
      [],
      isSeller ? [`products/seller-${ctx.userId}`] : ["products"]
    );

    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/admin/sellers");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/");
    revalidatePath(`/store/${oldRow.slug}`);

    return { ok: true, message: "Đã xóa sản phẩm." };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi xóa sản phẩm." };
  }
}

export async function seedDefaultGameCategoriesAction(): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_products");
    if (isSellerProfile(ctx.profile)) {
      return {
        ok: false,
        message: "Chỉ Quản trị viên mới có quyền tạo danh mục cửa hàng.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { data: insertedRows, error: insertErr } = await supabase
      .from("categories")
      .upsert(
        DEFAULT_GAME_CATEGORIES.map((cat) => ({
          name: cat.name,
          slug: cat.slug,
          description: cat.description,
          sort_order: cat.sort_order,
          is_visible: true,
        })),
        { onConflict: "slug", ignoreDuplicates: true }
      )
      .select("id, name, slug");

    if (insertErr) {
      return {
        ok: false,
        message: mapRpcErrorToVietnamese(insertErr),
      };
    }

    const insertedList = Array.isArray(insertedRows) ? insertedRows : [];
    const insertedCount = insertedList.length;

    if (insertedCount === 0) {
      return {
        ok: true,
        message:
          "Cả 4 danh mục Game chuẩn (Roblox / Blox Fruits, Free Fire, Liên Quân Mobile, Game khác) đều đã sẵn sàng.",
      };
    }

    await writeAdminAuditLog(supabase, {
      actorId: ctx.userId,
      action: "admin_seed_game_categories",
      targetType: "category",
      targetId: null,
      oldData: null,
      newData: {
        inserted_slugs: insertedList.map((c) => c.slug),
        inserted_count: insertedCount,
      } as unknown as Json,
    });

    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/store");
    revalidatePath("/");

    return {
      ok: true,
      message: `Đã tạo nhanh ${insertedCount} danh mục Game chuẩn mới (${insertedList.map((c) => c.name).join(", ")}).`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi tạo nhanh danh mục Game.",
    };
  }
}

const syncBloxFruitsTemplateSchema = z.object({
  groupIds: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  resetExisting: z.boolean().optional().default(false),
  activateImmediately: z.boolean().optional().default(true),
});

export async function syncBloxFruitsTemplatePackAction(input?: {
  groupIds?: string[];
  resetExisting?: boolean;
  activateImmediately?: boolean;
}): Promise<
  AdminProductActionResult & {
    stats?: { inserted: number; updated: number; skipped: number };
  }
> {
  try {
    const ctx = await requirePermission("manage_products");
    if (isSellerProfile(ctx.profile)) {
      return {
        ok: false,
        message: "Chỉ Quản trị viên mới có quyền cài đặt bộ mẫu cửa hàng.",
      };
    }

    const parsed = syncBloxFruitsTemplateSchema.safeParse(input ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        message: "Tham số cài đặt mẫu Blox Fruits không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }
    const db = tryCreateAdminClient() ?? supabase;

    const requestedGroupSet =
      parsed.data.groupIds && parsed.data.groupIds.length > 0
        ? new Set(parsed.data.groupIds)
        : null;
    const targetPackages = BLOX_FRUITS_ALL_PACKAGES.filter(
      (pkg) => !requestedGroupSet || requestedGroupSet.has(pkg.groupId)
    );
    if (targetPackages.length === 0) {
      return {
        ok: false,
        message: "Không tìm thấy nhóm mẫu Blox Fruits tương ứng.",
      };
    }

    const bfCatSeed =
      DEFAULT_GAME_CATEGORIES.find(
        (c) => c.slug === BLOX_FRUITS_CATEGORY_SLUG
      ) ?? DEFAULT_GAME_CATEGORIES[0]!;

    await db.from("categories").upsert(
      [
        {
          name: bfCatSeed.name,
          slug: bfCatSeed.slug,
          description: bfCatSeed.description,
          sort_order: bfCatSeed.sort_order,
          is_visible: true,
        },
      ],
      { onConflict: "slug", ignoreDuplicates: true }
    );

    const { data: catRow, error: catErr } = await db
      .from("categories")
      .select("id")
      .eq("slug", bfCatSeed.slug)
      .maybeSingle();

    if (catErr || !catRow?.id) {
      return {
        ok: false,
        message: "Không thể khởi tạo danh mục Roblox / Blox Fruits.",
      };
    }

    const targetSlugs = targetPackages.map((p) => p.slug);
    const { data: existingRows, error: fetchErr } = await db
      .from("products")
      .select("id, slug, thumbnail_url")
      .in("slug", targetSlugs);

    if (fetchErr) {
      return {
        ok: false,
        message: "Không thể kiểm tra danh sách gói mẫu hiện có.",
      };
    }

    const existingRowBySlug = new Map<
      string,
      { id: string; thumbnail_url: string | null }
    >();
    for (const row of existingRows ?? []) {
      existingRowBySlug.set(String(row.slug).toLowerCase(), {
        id: row.id,
        thumbnail_url:
          typeof row.thumbnail_url === "string" ? row.thumbnail_url : null,
      });
    }

    const activate = parsed.data.activateImmediately;
    const toPayload = (
      pkg: (typeof targetPackages)[number]
    ): Database["public"]["Tables"]["products"]["Insert"] => {
      const effectiveMode = pkg.productMode ?? "service";
      const isPaidAuto = effectiveMode === "paid_auto";
      return {
        category_id: catRow.id,
        name: pkg.name,
        slug: pkg.slug,
        short_description: pkg.shortDescription,
        description: pkg.description,
        price: pkg.price,
        original_price: pkg.originalPrice ?? null,
        cost_price: 0,
        thumbnail_url: pkg.thumbnailUrl,
        product_mode: effectiveMode,
        operational_status: "working",
        badge_text: pkg.badgeText ?? null,
        is_featured: Boolean(pkg.isFeatured),
        is_visible: activate,
        is_on_sale: activate,
        is_demo: false,
        sort_order: pkg.sortOrder,
        variant_group: pkg.variantGroup,
        variant_label: pkg.variantLabel,
        variant_sort_order: pkg.variantSortOrder,
        hide_from_store_grid: !pkg.isPrimaryCard,
        service_fields: (isPaidAuto
          ? []
          : pkg.serviceFields.map((f) => ({
              id: f.id,
              label: f.label,
              placeholder: f.placeholder ?? "",
              required: f.required !== false,
            }))) as unknown as Json,
        sla_hours: isPaidAuto ? null : pkg.slaHours,
        sla_label: isPaidAuto ? "" : pkg.slaLabel,
        pre_purchase_note: pkg.prePurchaseNote,
        warranty_label: "",
        version_label: "",
        download_visibility: "buyers_only",
        allow_preorder: false,
        low_stock_threshold: isPaidAuto ? 5 : 0,
        volume_tiers: (pkg.volumeTiers ?? []).map((t) => ({
          min_qty: t.min_qty,
          unit_price: t.unit_price,
        })) as unknown as Json,
        gallery_urls: [] as unknown as Json,
        product_specs: {
          auto_delivery_kind: "key_pool",
          game_service_type: pkg.gameServiceType ?? "boosting",
          ...(pkg.servicePrerequisite
            ? { service_prerequisite: pkg.servicePrerequisite }
            : {}),
          template_version: BLOX_FRUITS_CATALOG_VERSION,
          ...(pkg.isPrimaryCard && pkg.variantGroup && pkg.groupPackageCount > 1
            ? {
                group_title: pkg.groupTitle,
                group_min_price: pkg.groupMinPrice,
                group_package_count: pkg.groupPackageCount,
              }
            : {}),
          custom_specs: pkg.customSpecs.map((s) => ({
            label: s.label,
            value: s.value,
          })),
        } as unknown as Json,
      };
    };

    const missingPayloads = targetPackages
      .filter((pkg) => !existingRowBySlug.has(pkg.slug.toLowerCase()))
      .map(toPayload);

    let inserted = 0;
    let updated = 0;
    let skipped = 0;
    let cleaned = 0;

    if (missingPayloads.length > 0) {
      const { data: insRows, error: insErr } = await db
        .from("products")
        .insert(missingPayloads)
        .select("id");
      if (insErr) {
        return {
          ok: false,
          message: mapRpcErrorToVietnamese(insErr),
        };
      }
      inserted = Array.isArray(insRows) ? insRows.length : missingPayloads.length;
    }

    const existingTargets = targetPackages.filter((pkg) =>
      existingRowBySlug.has(pkg.slug.toLowerCase())
    );
    if (parsed.data.resetExisting && existingTargets.length > 0) {
      const BATCH_SIZE = 10;
      for (let i = 0; i < existingTargets.length; i += BATCH_SIZE) {
        const batch = existingTargets.slice(i, i + BATCH_SIZE);
        const results = await Promise.all(
          batch.map((pkg) => {
            const existing = existingRowBySlug.get(pkg.slug.toLowerCase())!;
            const {
              gallery_urls: _preserveGallery,
              thumbnail_url: templateThumb,
              ...resetPayload
            } = toPayload(pkg);
            void _preserveGallery;
            const hasCustomAdminThumb =
              Boolean(existing.thumbnail_url?.trim()) &&
              !existing.thumbnail_url!.trim().startsWith("/images/catalog/");
            return db
              .from("products")
              .update(
                hasCustomAdminThumb
                  ? resetPayload
                  : { ...resetPayload, thumbnail_url: templateThumb }
              )
              .eq("id", existing.id);
          })
        );
        const firstErr = results.find((r) => r.error)?.error;
        if (firstErr) {
          return {
            ok: false,
            message: mapRpcErrorToVietnamese(firstErr),
          };
        }
        updated += batch.length;
      }
    } else {
      skipped = existingTargets.length;
    }

    // Safely retire deprecated/merged slugs (e.g. removed Combo & duplicate V2/V3 micro-rows)
    if (
      !requestedGroupSet &&
      parsed.data.resetExisting &&
      RETIRED_BLOX_FRUITS_TEMPLATE_SLUGS.length > 0
    ) {
      const { data: retiredRows } = await db
        .from("products")
        .select("id, slug")
        .in("slug", [...RETIRED_BLOX_FRUITS_TEMPLATE_SLUGS]);
      const retiredIds = (retiredRows ?? []).map((r) => r.id);
      if (retiredIds.length > 0) {
        const [{ data: orderedRefs }, { data: keyRefs }] = await Promise.all([
          db.from("orders").select("product_id").in("product_id", retiredIds),
          db
            .from("product_keys")
            .select("product_id")
            .in("product_id", retiredIds),
        ]);
        const protectedIds = new Set<string>([
          ...(orderedRefs ?? [])
            .map((r) => r.product_id)
            .filter((v): v is string => typeof v === "string"),
          ...(keyRefs ?? [])
            .map((r) => r.product_id)
            .filter((v): v is string => typeof v === "string"),
        ]);
        const deletableIds = retiredIds.filter((id) => !protectedIds.has(id));
        const hideOnlyIds = retiredIds.filter((id) => protectedIds.has(id));

        if (deletableIds.length > 0) {
          const { error: delErr } = await db
            .from("products")
            .delete()
            .in("id", deletableIds);
          if (!delErr) cleaned += deletableIds.length;
        }
        if (hideOnlyIds.length > 0) {
          const { error: hideErr } = await db
            .from("products")
            .update({
              is_visible: false,
              is_on_sale: false,
              hide_from_store_grid: true,
              variant_group: null,
            })
            .in("id", hideOnlyIds);
          if (!hideErr) cleaned += hideOnlyIds.length;
        }
      }
    }

    await writeAdminAuditLog(db, {
      actorId: ctx.userId,
      action: "admin_sync_blox_fruits_templates",
      targetType: "product",
      targetId: null,
      oldData: null,
      newData: {
        group_ids: parsed.data.groupIds ?? ["all"],
        inserted,
        updated,
        skipped,
        cleaned,
        reset_existing: parsed.data.resetExisting,
        activate_immediately: activate,
      } as unknown as Json,
    });

    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/");

    const parts: string[] = [];
    if (inserted > 0) parts.push(`tạo mới ${inserted} gói`);
    if (updated > 0) parts.push(`cập nhật ${updated} gói`);
    if (cleaned > 0) parts.push(`dọn gọn ${cleaned} gói cũ`);
    if (skipped > 0) parts.push(`giữ nguyên ${skipped} gói đã có`);

    return {
      ok: true,
      message:
        parts.length > 0
          ? `Đã đồng bộ bộ mẫu Cày Thuê Blox Fruits: ${parts.join(", ")}.`
          : "Toàn bộ gói mẫu Blox Fruits đã được cài đặt sẵn.",
      stats: { inserted, updated, skipped },
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi cài đặt bộ mẫu Cày Thuê Blox Fruits.",
    };
  }
}

const toggleBloxFruitsGroupSchema = z.object({
  groupIds: z.array(z.string().trim().min(1).max(60)).min(1).max(20),
  enabled: z.boolean(),
});

export async function toggleBloxFruitsTemplateGroupAction(input: {
  groupIds: string[];
  enabled: boolean;
}): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_products");
    if (isSellerProfile(ctx.profile)) {
      return {
        ok: false,
        message: "Chỉ Quản trị viên mới có quyền bật/tắt nhóm dịch vụ mẫu.",
      };
    }

    const parsed = toggleBloxFruitsGroupSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message: "Thông tin bật/tắt nhóm dịch vụ không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }
    const db = tryCreateAdminClient() ?? supabase;

    const groupSet = new Set(parsed.data.groupIds);
    const matchedGroups = BLOX_FRUITS_TEMPLATE_GROUPS.filter((g) =>
      groupSet.has(g.id)
    );
    const targetSlugs = matchedGroups.flatMap((g) =>
      g.packages.map((p) => p.slug)
    );

    if (targetSlugs.length === 0) {
      return { ok: false, message: "Không tìm thấy nhóm mẫu hợp lệ." };
    }

    const { data: updatedRows, error: updErr } = await db
      .from("products")
      .update({
        is_visible: parsed.data.enabled,
        is_on_sale: parsed.data.enabled,
      })
      .in("slug", targetSlugs)
      .select("id");

    if (updErr) {
      return { ok: false, message: mapRpcErrorToVietnamese(updErr) };
    }

    const affected = Array.isArray(updatedRows) ? updatedRows.length : 0;
    if (affected === 0) {
      return {
        ok: false,
        message: "Chưa có gói nào của nhóm này trong cửa hàng — hãy bấm Cài mẫu trước.",
      };
    }

    await writeAdminAuditLog(db, {
      actorId: ctx.userId,
      action: parsed.data.enabled
        ? "admin_enable_blox_fruits_group"
        : "admin_disable_blox_fruits_group",
      targetType: "product",
      targetId: null,
      oldData: null,
      newData: {
        group_ids: parsed.data.groupIds,
        enabled: parsed.data.enabled,
        affected_count: affected,
      } as unknown as Json,
    });

    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/");

    return {
      ok: true,
      message: parsed.data.enabled
        ? `Đã bật hiển thị & mở bán ${affected} gói cày thuê Blox Fruits.`
        : `Đã tạm ẩn & ngừng bán ${affected} gói cày thuê Blox Fruits.`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi thay đổi trạng thái nhóm dịch vụ.",
    };
  }
}

export async function upsertCategoryAction(
  input: CategoryUpsertInput
): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_products");
    if (isSellerProfile(ctx.profile)) {
      return {
        ok: false,
        message: "Chỉ Quản trị viên mới có quyền quản lý danh mục cửa hàng.",
      };
    }
    const parsed = categoryUpsertSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Thông tin danh mục không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { id, ...fields } = parsed.data;

    if (id) {
      const { data: oldRow } = await supabase
        .from("categories")
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (!oldRow) {
        return { ok: false, message: "Không tìm thấy danh mục cần cập nhật." };
      }

      const { data: updated, error } = await supabase
        .from("categories")
        .update(fields)
        .eq("id", id)
        .select("*")
        .single();

      if (error || !updated) {
        if (error?.code === "23505") {
          return {
            ok: false,
            message: "Slug danh mục đã tồn tại. Vui lòng chọn slug khác.",
          };
        }
        return { ok: false, message: "Không thể cập nhật danh mục." };
      }

      await writeAdminAuditLog(supabase, {
        actorId: ctx.userId,
        action: "admin_update_category",
        targetType: "category",
        targetId: updated.id,
        oldData: oldRow as unknown as Json,
        newData: updated as unknown as Json,
      });

      invalidateCatalogCache();
      revalidatePath("/admin/products");
      revalidatePath("/seller");
      revalidatePath("/seller/products");
      revalidatePath("/store");
      revalidatePath("/");

      return { ok: true, message: "Đã cập nhật danh mục thành công." };
    }

    let nextSortOrder = fields.sort_order;
    if (nextSortOrder === 0) {
      const { data: maxCategory } = await supabase
        .from("categories")
        .select("sort_order")
        .order("sort_order", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (maxCategory && typeof maxCategory.sort_order === "number") {
        nextSortOrder = maxCategory.sort_order + 1;
      }
    }

    const { data: inserted, error } = await supabase
      .from("categories")
      .insert({ ...fields, sort_order: nextSortOrder })
      .select("*")
      .single();

    if (error || !inserted) {
      if (error?.code === "23505") {
        return {
          ok: false,
          message: "Slug danh mục đã tồn tại. Vui lòng chọn slug khác.",
        };
      }
      return { ok: false, message: "Không thể tạo danh mục mới." };
    }

    await writeAdminAuditLog(supabase, {
      actorId: ctx.userId,
      action: "admin_create_category",
      targetType: "category",
      targetId: inserted.id,
      oldData: null,
      newData: inserted as unknown as Json,
    });

    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/store");
    revalidatePath("/");

    return { ok: true, message: "Đã tạo danh mục mới thành công." };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi lưu danh mục." };
  }
}

export async function reorderCategoryAction(
  categoryId: string,
  direction: "up" | "down"
): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_products");
    if (isSellerProfile(ctx.profile)) {
      return {
        ok: false,
        message: "Chỉ Quản trị viên mới có quyền sắp xếp danh mục cửa hàng.",
      };
    }
    const validId = z.string().uuid("Mã danh mục không hợp lệ.").safeParse(categoryId);
    if (!validId.success) {
      return { ok: false, message: "Mã danh mục không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { data: rows, error: listErr } = await supabase
      .from("categories")
      .select("id, sort_order")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (listErr || !rows || rows.length < 2) {
      return { ok: false, message: "Không thể sắp xếp danh mục lúc này." };
    }

    const idx = rows.findIndex((r) => r.id === validId.data);
    if (idx < 0) {
      return { ok: false, message: "Không tìm thấy danh mục." };
    }

    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= rows.length) {
      return { ok: true, message: "Danh mục đang ở vị trí biên." };
    }

    const currentCat = rows[idx]!;
    const neighborCat = rows[targetIdx]!;
    const hasDuplicateSortOrders =
      new Set(rows.map((r) => r.sort_order)).size !== rows.length ||
      currentCat.sort_order === neighborCat.sort_order;

    if (hasDuplicateSortOrders) {
      const reordered = [...rows];
      const [moved] = reordered.splice(idx, 1);
      reordered.splice(targetIdx, 0, moved!);
      await Promise.all(
        reordered.map((cat, position) =>
          supabase
            .from("categories")
            .update({ sort_order: position + 1 })
            .eq("id", cat.id)
        )
      );
    } else {
      await Promise.all([
        supabase
          .from("categories")
          .update({ sort_order: neighborCat.sort_order })
          .eq("id", currentCat.id),
        supabase
          .from("categories")
          .update({ sort_order: currentCat.sort_order })
          .eq("id", neighborCat.id),
      ]);
    }

    await writeAdminAuditLog(supabase, {
      actorId: ctx.userId,
      action: "admin_reorder_category",
      targetType: "category",
      targetId: currentCat.id,
      oldData: { sort_order: currentCat.sort_order } as Json,
      newData: { direction, swapped_with: neighborCat.id } as Json,
    });

    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/store");
    revalidatePath("/");

    return { ok: true, message: "Đã cập nhật thứ tự danh mục." };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi sắp xếp danh mục." };
  }
}

export async function deleteCategoryAction(
  categoryId: string
): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_products");
    if (isSellerProfile(ctx.profile)) {
      return {
        ok: false,
        message: "Chỉ Quản trị viên mới có quyền xóa danh mục cửa hàng.",
      };
    }
    const validId = z.string().uuid("Mã danh mục không hợp lệ.").safeParse(categoryId);
    if (!validId.success) {
      return { ok: false, message: "Mã danh mục không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { data: oldRow } = await supabase
      .from("categories")
      .select("*")
      .eq("id", validId.data)
      .maybeSingle();

    if (!oldRow) {
      return { ok: false, message: "Không tìm thấy danh mục." };
    }

    const { error } = await supabase
      .from("categories")
      .delete()
      .eq("id", validId.data);

    if (error) {
      return { ok: false, message: "Không thể xóa danh mục." };
    }

    await writeAdminAuditLog(supabase, {
      actorId: ctx.userId,
      action: "admin_delete_category",
      targetType: "category",
      targetId: validId.data,
      oldData: oldRow as unknown as Json,
      newData: null,
    });

    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/store");
    revalidatePath("/");

    return { ok: true, message: "Đã xóa danh mục." };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi xóa danh mục." };
  }
}

async function revalidateProductsLinkedToPool(
  db: NonNullable<Awaited<ReturnType<typeof tryCreateClient>>>,
  poolId: string
): Promise<void> {
  try {
    const { data } = await db
      .from("products")
      .select("slug")
      .eq("key_pool_id", poolId)
      .limit(50);
    for (const row of data ?? []) {
      if (row.slug) {
        revalidatePath(`/store/${row.slug}`);
      }
    }
  } catch {
    // Best-effort revalidation for linked product pages
  }
}

export async function upsertKeyPoolAction(
  input: KeyPoolUpsertInput
): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_keys");
    const parsed = keyPoolUpsertSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Thông tin kho key không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const isOwnerAdmin = ctx.profile.role === "admin";
    const isSeller = isSellerProfile(ctx.profile);
    const db = isSeller ? tryCreateAdminClient() : supabase;
    if (!db) {
      return {
        ok: false,
        message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ.",
      };
    }

    const { id, name, description, is_active } = parsed.data;

    if (id) {
      const { data: oldRow } = await db
        .from("key_pools")
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (!oldRow) {
        return { ok: false, message: mapRpcErrorToVietnamese("INVALID_KEY_POOL") };
      }

      if (isSeller && oldRow.owner_id !== ctx.userId) {
        return {
          ok: false,
          message: "Bạn chỉ có quyền chỉnh sửa kho key do chính bạn tạo.",
        };
      }
      if (!isOwnerAdmin && !isSeller && oldRow.owner_id !== null) {
        return {
          ok: false,
          message: "Bạn chỉ có quyền quản lý kho key của cửa hàng chính.",
        };
      }

      const { data: updated, error } = await db
        .from("key_pools")
        .update({ name, description, is_active })
        .eq("id", id)
        .select("*")
        .single();

      if (error || !updated) {
        return {
          ok: false,
          message: error
            ? mapRpcErrorToVietnamese(error)
            : "Không thể cập nhật kho key.",
        };
      }

      await writeAdminAuditLog(db, {
        actorId: ctx.userId,
        action: "admin_update_key_pool",
        targetType: "key_pool",
        targetId: updated.id,
        oldData: {
          name: oldRow.name,
          description: oldRow.description,
          is_active: oldRow.is_active,
        } as Json,
        newData: {
          name: updated.name,
          description: updated.description,
          is_active: updated.is_active,
        } as Json,
      });

      invalidateCatalogCache();
      revalidatePath("/admin/products");
      revalidatePath("/seller/products");
      revalidatePath("/admin");
      revalidatePath("/seller");
      revalidatePath("/store");
      revalidatePath("/");
      await revalidateProductsLinkedToPool(db, updated.id);

      return {
        ok: true,
        poolId: updated.id,
        message: "Đã cập nhật kho key tạo sẵn.",
      };
    }

    const { data: inserted, error } = await db
      .from("key_pools")
      .insert({
        name,
        description,
        is_active,
        owner_id: isSeller ? ctx.userId : null,
        created_by: ctx.userId,
      })
      .select("*")
      .single();

    if (error || !inserted) {
      if (
        error?.code === "42P01" ||
        error?.code === "PGRST205" ||
        error?.message?.includes("key_pools")
      ) {
        return {
          ok: false,
          message:
            "Vui lòng chạy SQL Migration 0035 trên Supabase trước khi tạo kho key tạo sẵn.",
        };
      }
      return {
        ok: false,
        message: error
          ? mapRpcErrorToVietnamese(error)
          : "Không thể tạo kho key mới.",
      };
    }

    await writeAdminAuditLog(db, {
      actorId: ctx.userId,
      action: "admin_create_key_pool",
      targetType: "key_pool",
      targetId: inserted.id,
      oldData: null,
      newData: {
        name: inserted.name,
        description: inserted.description,
        is_active: inserted.is_active,
        owner_id: inserted.owner_id,
      } as Json,
    });

    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/seller/products");

    return {
      ok: true,
      poolId: inserted.id,
      message: `Đã tạo kho key "${inserted.name}". Bạn có thể nạp key ngay và gắn sản phẩm sau.`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi lưu kho key." };
  }
}

export async function deleteKeyPoolAction(
  poolId: string
): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_keys");
    const validId = z.string().uuid("Mã kho key không hợp lệ.").safeParse(poolId);
    if (!validId.success) {
      return { ok: false, message: "Mã kho key không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const isOwnerAdmin = ctx.profile.role === "admin";
    const isSeller = isSellerProfile(ctx.profile);
    const db = isSeller ? tryCreateAdminClient() : supabase;
    if (!db) {
      return {
        ok: false,
        message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ.",
      };
    }

    const { data: oldRow } = await db
      .from("key_pools")
      .select("*")
      .eq("id", validId.data)
      .maybeSingle();

    if (!oldRow) {
      return { ok: false, message: mapRpcErrorToVietnamese("INVALID_KEY_POOL") };
    }

    if (isSeller && oldRow.owner_id !== ctx.userId) {
      return {
        ok: false,
        message: "Bạn chỉ có quyền xóa kho key do chính bạn tạo.",
      };
    }
    if (!isOwnerAdmin && !isSeller && oldRow.owner_id !== null) {
      return {
        ok: false,
        message: "Bạn chỉ có quyền quản lý kho key của cửa hàng chính.",
      };
    }

    const [{ count: linkedProductsCount }, { count: nonAvailableKeysCount }] =
      await Promise.all([
        db
          .from("products")
          .select("id", { count: "exact", head: true })
          .eq("key_pool_id", validId.data),
        db
          .from("product_keys")
          .select("id", { count: "exact", head: true })
          .eq("pool_id", validId.data)
          .neq("status", "available"),
      ]);

    if ((linkedProductsCount ?? 0) > 0) {
      return {
        ok: false,
        message: mapRpcErrorToVietnamese("POOL_LINKED_TO_PRODUCTS"),
      };
    }
    if ((nonAvailableKeysCount ?? 0) > 0) {
      return {
        ok: false,
        message: mapRpcErrorToVietnamese("POOL_HAS_SOLD_KEYS"),
      };
    }

    await db
      .from("product_keys")
      .delete()
      .eq("pool_id", validId.data)
      .eq("status", "available");

    const { error } = await db.from("key_pools").delete().eq("id", validId.data);
    if (error) {
      if (error.code === "23503") {
        return {
          ok: false,
          message: mapRpcErrorToVietnamese("POOL_HAS_SOLD_KEYS"),
        };
      }
      return { ok: false, message: "Không thể xóa kho key." };
    }

    await writeAdminAuditLog(db, {
      actorId: ctx.userId,
      action: "admin_delete_key_pool",
      targetType: "key_pool",
      targetId: validId.data,
      oldData: {
        name: oldRow.name,
        owner_id: oldRow.owner_id,
      } as Json,
      newData: null,
    });

    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/seller/products");

    return { ok: true, message: `Đã xóa kho key "${oldRow.name}".` };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi xóa kho key." };
  }
}

export async function importPoolKeysAction(
  input: ImportPoolKeysInput
): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_keys");
    const parsed = importPoolKeysSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Dữ liệu nạp kho key không hợp lệ.",
      };
    }

    const batch = analyzeRawKeyBatch(parsed.data.rawKeys);
    const submitted = batch.totalNonEmptyLines;
    if (submitted === 0 || batch.validUniqueKeys.length === 0) {
      return {
        ok: false,
        message: "Danh sách mã / tài khoản không được để trống.",
      };
    }
    if (submitted > 5000) {
      return {
        ok: false,
        message: "Mỗi lần nhập tối đa 5.000 mục.",
      };
    }

    const poolKeyVaultCheck = validateKeyLinesVaultOwnership(
      batch.validUniqueKeys,
      { isSeller: isSellerProfile(ctx.profile), userId: ctx.userId }
    );
    if (!poolKeyVaultCheck.ok) {
      return { ok: false, message: poolKeyVaultCheck.error };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { data, error } = await supabase.rpc("admin_import_pool_keys", {
      p_pool_id: parsed.data.poolId,
      p_keys: batch.validUniqueKeys,
    });

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    const payload = (data ?? {}) as {
      submitted?: number;
      inserted?: number;
      skipped?: number;
    };
    const inserted = Number(payload.inserted ?? 0);
    const skipped = Math.max(0, submitted - inserted);

    const db = isSellerProfile(ctx.profile)
      ? (tryCreateAdminClient() ?? supabase)
      : supabase;
    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/");
    await revalidateProductsLinkedToPool(db, parsed.data.poolId);

    return {
      ok: true,
      poolId: parsed.data.poolId,
      message: `Đã nạp ${inserted}/${submitted} mục vào kho tạo sẵn theo đúng thứ tự FIFO (bỏ qua ${skipped} mục trùng).`,
      summary: { submitted, inserted, skipped },
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi nạp kho key tạo sẵn." };
  }
}

export async function clearAvailablePoolKeysAction(
  poolId: string
): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_keys");
    const validId = z.string().uuid("Mã kho key không hợp lệ.").safeParse(poolId);
    if (!validId.success) {
      return { ok: false, message: "Mã kho key không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const isOwnerAdmin = ctx.profile.role === "admin";
    const isSeller = isSellerProfile(ctx.profile);
    const db = isSeller ? tryCreateAdminClient() : supabase;
    if (!db) {
      return {
        ok: false,
        message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ.",
      };
    }

    const { data: poolRow } = await db
      .from("key_pools")
      .select("id, name, owner_id")
      .eq("id", validId.data)
      .maybeSingle();

    if (!poolRow) {
      return { ok: false, message: mapRpcErrorToVietnamese("INVALID_KEY_POOL") };
    }

    if (isSeller && poolRow.owner_id !== ctx.userId) {
      return {
        ok: false,
        message: "Bạn chỉ có quyền dọn kho key do chính bạn tạo.",
      };
    }
    if (!isOwnerAdmin && !isSeller && poolRow.owner_id !== null) {
      return {
        ok: false,
        message: "Bạn chỉ có quyền quản lý kho key của cửa hàng chính.",
      };
    }

    const {
      data: deletedRows,
      count,
      error,
    } = await db
      .from("product_keys")
      .delete({ count: "exact" })
      .eq("pool_id", validId.data)
      .eq("status", "available")
      .select("id");

    if (error) {
      return { ok: false, message: "Không thể xóa danh sách key chưa bán trong kho." };
    }

    const deletedCount =
      typeof count === "number" ? count : (deletedRows?.length ?? 0);

    await writeAdminAuditLog(db, {
      actorId: ctx.userId,
      action: "admin_clear_pool_keys",
      targetType: "key_pool",
      targetId: validId.data,
      oldData: {
        pool_name: poolRow.name,
        deleted_available_count: deletedCount,
      } as Json,
      newData: null,
    });

    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/store");
    revalidatePath("/");
    await revalidateProductsLinkedToPool(db, validId.data);

    return {
      ok: true,
      message:
        deletedCount > 0
          ? `Đã xóa ${deletedCount} key chưa bán trong kho "${poolRow.name}".`
          : "Kho này không còn key chưa bán nào để xóa.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi dọn kho key tạo sẵn." };
  }
}

export async function linkProductKeyPoolAction(
  input: LinkProductKeyPoolInput
): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_products");
    const parsed = linkProductKeyPoolSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Thông tin liên kết kho key không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const isSeller = isSellerProfile(ctx.profile);
    const db = isSeller ? tryCreateAdminClient() : supabase;
    if (!db) {
      return {
        ok: false,
        message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ.",
      };
    }

    const { data: prodRow } = await db
      .from("products")
      .select("id, name, slug, product_mode, product_specs, key_pool_id")
      .eq("id", parsed.data.productId)
      .maybeSingle();

    if (!prodRow) {
      return { ok: false, message: "Không tìm thấy sản phẩm." };
    }

    if (isSeller && !isProductOwnedBySeller(prodRow, ctx.userId)) {
      return {
        ok: false,
        message: "Bạn chỉ có quyền gắn kho key cho sản phẩm do chính bạn đăng bán.",
      };
    }

    const specs =
      prodRow.product_specs &&
      typeof prodRow.product_specs === "object" &&
      !Array.isArray(prodRow.product_specs)
        ? (prodRow.product_specs as Record<string, unknown>)
        : {};
    if (prodRow.product_mode !== "paid_auto" || specs.auto_delivery_kind === "fixed") {
      return {
        ok: false,
        message: "Chỉ sản phẩm Hàng tự động (giao từ kho key) mới có thể gắn kho key tạo sẵn.",
      };
    }

    let poolName: string | null = null;
    if (parsed.data.keyPoolId) {
      const { data: poolRow } = await db
        .from("key_pools")
        .select("id, name, owner_id")
        .eq("id", parsed.data.keyPoolId)
        .maybeSingle();

      if (!poolRow) {
        return { ok: false, message: mapRpcErrorToVietnamese("INVALID_KEY_POOL") };
      }

      const expectedOwnerId = getProductSellerInfo(prodRow).sellerId ?? null;
      if ((poolRow.owner_id ?? null) !== expectedOwnerId) {
        return {
          ok: false,
          message: mapRpcErrorToVietnamese("KEY_POOL_OWNER_MISMATCH"),
        };
      }
      poolName = poolRow.name;
    }

    const { error: updErr } = await db
      .from("products")
      .update({ key_pool_id: parsed.data.keyPoolId })
      .eq("id", prodRow.id);

    if (updErr) {
      return { ok: false, message: mapRpcErrorToVietnamese(updErr) };
    }

    await writeAdminAuditLog(db, {
      actorId: ctx.userId,
      action: "admin_link_product_key_pool",
      targetType: "product",
      targetId: prodRow.id,
      oldData: {
        name: prodRow.name,
        key_pool_id: prodRow.key_pool_id ?? null,
      } as Json,
      newData: {
        name: prodRow.name,
        key_pool_id: parsed.data.keyPoolId,
        pool_name: poolName,
      } as Json,
    });

    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/");
    revalidatePath(`/store/${prodRow.slug}`);

    return {
      ok: true,
      productId: prodRow.id,
      poolId: parsed.data.keyPoolId ?? undefined,
      message: poolName
        ? `Đã gắn sản phẩm "${prodRow.name}" vào kho "${poolName}".`
        : `Đã gỡ liên kết kho tạo sẵn của sản phẩm "${prodRow.name}" (dùng kho riêng).`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi liên kết kho key." };
  }
}

export async function importProductKeysAction(
  input: ImportKeysInput
): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_keys");
    const parsed = importKeysSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Dữ liệu import key không hợp lệ.",
      };
    }

    const batch = analyzeRawKeyBatch(parsed.data.rawKeys);
    const submitted = batch.totalNonEmptyLines;
    if (submitted === 0 || batch.validUniqueKeys.length === 0) {
      return {
        ok: false,
        message: "Danh sách mã / tài khoản không được để trống.",
      };
    }
    if (submitted > 5000) {
      return {
        ok: false,
        message: "Mỗi lần nhập tối đa 5.000 mục.",
      };
    }

    const prodKeyVaultCheck = validateKeyLinesVaultOwnership(
      batch.validUniqueKeys,
      { isSeller: isSellerProfile(ctx.profile), userId: ctx.userId }
    );
    if (!prodKeyVaultCheck.ok) {
      return { ok: false, message: prodKeyVaultCheck.error };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { data, error } = await supabase.rpc("admin_import_keys", {
      p_product_id: parsed.data.productId,
      p_keys: batch.validUniqueKeys,
    });

    if (error) {
      return { ok: false, message: mapRpcErrorToVietnamese(error) };
    }

    const payload = (data ?? {}) as {
      submitted?: number;
      inserted?: number;
      skipped?: number;
      pool_id?: string | null;
    };
    const inserted = Number(payload.inserted ?? 0);
    const skipped = Math.max(0, submitted - inserted);

    const db = isSellerProfile(ctx.profile)
      ? (tryCreateAdminClient() ?? supabase)
      : supabase;

    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/");
    await revalidateProductSlugById(db, parsed.data.productId);
    if (typeof payload.pool_id === "string" && payload.pool_id) {
      await revalidateProductsLinkedToPool(db, payload.pool_id);
    }

    return {
      ok: true,
      message: `Đã nạp ${inserted}/${submitted} mục theo đúng thứ tự (bỏ qua ${skipped} mục trùng).`,
      summary: { submitted, inserted, skipped },
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi nhập kho hàng tự động." };
  }
}

export async function deleteAvailableKeyAction(
  keyId: string
): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_keys");
    const validId = z.string().uuid("Mã key không hợp lệ.").safeParse(keyId);
    if (!validId.success) {
      return { ok: false, message: "Mã key không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const isOwnerAdmin = ctx.profile.role === "admin";
    const isSeller = isSellerProfile(ctx.profile);
    const db = isSeller ? tryCreateAdminClient() : supabase;
    if (!db) {
      return { ok: false, message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ." };
    }

    let existingRes = await db
      .from("product_keys")
      .select("id, product_id, pool_id, key_value, status")
      .eq("id", validId.data)
      .maybeSingle();

    if (existingRes.error && isMissingProductColumnError(existingRes.error, "pool_id")) {
      const legacyKeyRes = await db
        .from("product_keys")
        .select("id, product_id, key_value, status")
        .eq("id", validId.data)
        .maybeSingle();
      existingRes = {
        ...legacyKeyRes,
        data: legacyKeyRes.data ? { ...legacyKeyRes.data, pool_id: null } : null,
      } as typeof existingRes;
    }
    const existing = existingRes.data;

    if (!existing) {
      return { ok: false, message: "Không tìm thấy license key." };
    }

    if (isSeller) {
      if (existing.pool_id) {
        const { data: poolRow } = await db
          .from("key_pools")
          .select("id, owner_id")
          .eq("id", existing.pool_id)
          .maybeSingle();
        if (!poolRow || poolRow.owner_id !== ctx.userId) {
          return {
            ok: false,
            message: "Bạn chỉ có quyền xóa key trong kho do chính bạn tạo.",
          };
        }
      } else if (existing.product_id) {
        const { data: prodRow } = await db
          .from("products")
          .select("id, product_specs")
          .eq("id", existing.product_id)
          .maybeSingle();
        if (!prodRow || !isProductOwnedBySeller(prodRow, ctx.userId)) {
          return {
            ok: false,
            message: "Bạn chỉ có quyền xóa key thuộc sản phẩm của chính bạn.",
          };
        }
      } else {
        return { ok: false, message: "Bạn không có quyền xóa key này." };
      }
    } else if (!isOwnerAdmin && existing.pool_id) {
      const { data: poolRow } = await db
        .from("key_pools")
        .select("id, owner_id")
        .eq("id", existing.pool_id)
        .maybeSingle();
      if (!poolRow || poolRow.owner_id !== null) {
        return {
          ok: false,
          message: "Bạn chỉ có quyền quản lý kho key của cửa hàng chính.",
        };
      }
    }

    if (existing.status !== "available") {
      return {
        ok: false,
        message: "Chỉ có thể xóa license key đang ở trạng thái khả dụng (available).",
      };
    }

    const { data: deletedRows, error } = await db
      .from("product_keys")
      .delete()
      .eq("id", validId.data)
      .eq("status", "available")
      .select("id");

    if (error) {
      return { ok: false, message: "Không thể xóa mục kho này." };
    }
    if (!deletedRows || deletedRows.length !== 1) {
      return {
        ok: false,
        message: "Mục kho vừa được bán hoặc xóa trước đó.",
      };
    }

    await writeAdminAuditLog(db, {
      actorId: ctx.userId,
      action: "admin_delete_available_key",
      targetType: "product_key",
      targetId: validId.data,
      oldData: {
        product_id: existing.product_id,
        pool_id: existing.pool_id ?? null,
        status: existing.status,
        masked_key: maskKeyForAudit(existing.key_value),
      },
      newData: null,
    });

    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/store");
    revalidatePath("/");
    await revalidateProductSlugById(db, existing.product_id);
    if (existing.pool_id) {
      await revalidateProductsLinkedToPool(db, existing.pool_id);
    }

    return { ok: true, message: "Đã xóa license key khỏi kho." };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi xóa key." };
  }
}

export async function clearAvailableProductKeysAction(
  productId: string
): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_keys");
    const validId = z.string().uuid("Mã sản phẩm không hợp lệ.").safeParse(productId);
    if (!validId.success) {
      return { ok: false, message: "Mã sản phẩm không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const isSeller = isSellerProfile(ctx.profile);
    const db = isSeller ? tryCreateAdminClient() : supabase;
    if (!db) {
      return { ok: false, message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ." };
    }

    let prodRes = await db
      .from("products")
      .select("id, product_specs, key_pool_id")
      .eq("id", validId.data)
      .maybeSingle();

    let hasKeyPoolSchema = true;
    if (prodRes.error && isMissingProductColumnError(prodRes.error, "key_pool_id")) {
      hasKeyPoolSchema = false;
      const legacyProdRes = await db
        .from("products")
        .select("id, product_specs")
        .eq("id", validId.data)
        .maybeSingle();
      prodRes = {
        ...legacyProdRes,
        data: legacyProdRes.data ? { ...legacyProdRes.data, key_pool_id: null } : null,
      } as typeof prodRes;
    }
    const prodRow = prodRes.data;

    if (isSeller && (!prodRow || !isProductOwnedBySeller(prodRow, ctx.userId))) {
      return {
        ok: false,
        message: "Bạn chỉ có quyền dọn kho key cho sản phẩm của chính bạn.",
      };
    }

    if (prodRow?.key_pool_id) {
      return {
        ok: false,
        message:
          "Sản phẩm đang dùng kho key tạo sẵn dùng chung. Hãy chọn đúng kho key đó để dọn key chưa bán.",
      };
    }

    let deleteQuery = db
      .from("product_keys")
      .delete({ count: "exact" })
      .eq("product_id", validId.data)
      .eq("status", "available");
    if (hasKeyPoolSchema) {
      deleteQuery = deleteQuery.is("pool_id", null);
    }
    const {
      data: deletedRows,
      count,
      error,
    } = await deleteQuery.select("id");

    if (error) {
      return { ok: false, message: "Không thể xóa danh sách key khả dụng." };
    }

    const deletedCount =
      typeof count === "number" ? count : (deletedRows?.length ?? 0);

    await writeAdminAuditLog(db, {
      actorId: ctx.userId,
      action: "admin_clear_available_keys",
      targetType: "product",
      targetId: validId.data,
      oldData: { deleted_available_count: deletedCount },
      newData: null,
    });

    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/store");
    revalidatePath("/");
    await revalidateProductSlugById(db, validId.data);

    return {
      ok: true,
      message:
        deletedCount > 0
          ? `Đã xóa ${deletedCount} key chưa bán khỏi kho.`
          : "Không còn key chưa bán nào để xóa.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi dọn kho key." };
  }
}

export async function toggleReviewVisibilityAction(input: {
  reviewId: string;
  isVisible: boolean;
}): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_reviews");
    if (isSellerProfile(ctx.profile)) {
      return {
        ok: false,
        message: "Chỉ Quản trị viên mới có quyền kiểm duyệt đánh giá.",
      };
    }
    const parsed = z
      .object({
        reviewId: z.string().uuid("Mã đánh giá không hợp lệ."),
        isVisible: z.boolean(),
      })
      .safeParse(input);

    if (!parsed.success) {
      return { ok: false, message: "Dữ liệu đánh giá không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { data: oldRow } = await supabase
      .from("reviews")
      .select("*")
      .eq("id", parsed.data.reviewId)
      .maybeSingle();

    if (!oldRow) {
      return { ok: false, message: "Không tìm thấy đánh giá." };
    }

    const { data: updated, error } = await supabase
      .from("reviews")
      .update({ is_visible: parsed.data.isVisible })
      .eq("id", parsed.data.reviewId)
      .select("*")
      .single();

    if (error || !updated) {
      return { ok: false, message: "Không thể cập nhật trạng thái đánh giá." };
    }

    await writeAdminAuditLog(supabase, {
      actorId: ctx.userId,
      action: "admin_toggle_review_visibility",
      targetType: "review",
      targetId: updated.id,
      oldData: { is_visible: oldRow.is_visible, product_id: oldRow.product_id },
      newData: { is_visible: updated.is_visible, product_id: updated.product_id },
    });

    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/store");
    revalidatePath("/");
    await revalidateProductSlugById(supabase, updated.product_id);

    return {
      ok: true,
      message: updated.is_visible
        ? "Đã duyệt hiển thị đánh giá."
        : "Đã ẩn đánh giá khỏi cửa hàng.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi kiểm duyệt đánh giá." };
  }
}

export async function deleteReviewAction(
  reviewId: string
): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_reviews");
    if (isSellerProfile(ctx.profile)) {
      return {
        ok: false,
        message: "Chỉ Quản trị viên mới có quyền xóa đánh giá.",
      };
    }
    const validId = z.string().uuid("Mã đánh giá không hợp lệ.").safeParse(reviewId);
    if (!validId.success) {
      return { ok: false, message: "Mã đánh giá không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { data: oldRow } = await supabase
      .from("reviews")
      .select("*")
      .eq("id", validId.data)
      .maybeSingle();

    if (!oldRow) {
      return { ok: false, message: "Không tìm thấy đánh giá." };
    }

    const { error } = await supabase
      .from("reviews")
      .delete()
      .eq("id", validId.data);

    if (error) {
      return { ok: false, message: "Không thể xóa đánh giá." };
    }

    await writeAdminAuditLog(supabase, {
      actorId: ctx.userId,
      action: "admin_delete_review",
      targetType: "review",
      targetId: validId.data,
      oldData: oldRow as unknown as Json,
      newData: null,
    });

    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/store");
    revalidatePath("/");
    await revalidateProductSlugById(supabase, oldRow.product_id);

    return { ok: true, message: "Đã xóa đánh giá." };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi xóa đánh giá." };
  }
}

const quickFlagSchema = z.object({
  id: z.string().uuid("Mã sản phẩm không hợp lệ."),
  field: z.enum(["is_visible", "is_on_sale", "is_featured"]),
  value: z.boolean(),
});

export async function toggleProductQuickFlagAction(input: {
  id: string;
  field: "is_visible" | "is_on_sale" | "is_featured";
  value: boolean;
}): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_products");
    const parsed = quickFlagSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Tham số không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const isSeller = isSellerProfile(ctx.profile);
    if (isSeller && parsed.data.field === "is_featured") {
      return {
        ok: false,
        message: "Chỉ Quản trị viên mới có quyền ghim sản phẩm nổi bật.",
      };
    }

    const db = isSeller ? tryCreateAdminClient() : supabase;
    if (!db) {
      return { ok: false, message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ." };
    }

    let findRes = await db
      .from("products")
      .select(PRODUCT_ADMIN_SELECT)
      .eq("id", parsed.data.id)
      .maybeSingle();

    if (findRes.error && isMissingProductColumnError(findRes.error)) {
      findRes = await db
        .from("products")
        .select(LEGACY_PRODUCT_ADMIN_SELECT as unknown as typeof PRODUCT_ADMIN_SELECT)
        .eq("id", parsed.data.id)
        .maybeSingle();
    }

    const oldRow = findRes.data;
    if (findRes.error || !oldRow) {
      return { ok: false, message: "Không tìm thấy sản phẩm." };
    }

    if (isSeller && !isProductOwnedBySeller(oldRow, ctx.userId)) {
      return {
        ok: false,
        message: "Bạn chỉ có quyền thay đổi trạng thái sản phẩm do chính bạn đăng bán.",
      };
    }

    const oldApproval = getProductSellerApproval(oldRow);
    const oldSpecs =
      oldRow.product_specs &&
      typeof oldRow.product_specs === "object" &&
      !Array.isArray(oldRow.product_specs)
        ? (oldRow.product_specs as Record<string, unknown>)
        : {};
    if (
      isSeller &&
      parsed.data.value === true &&
      (parsed.data.field === "is_visible" || parsed.data.field === "is_on_sale") &&
      oldApproval.status !== "approved"
    ) {
      return {
        ok: false,
        message:
          "Sản phẩm đang chờ Admin duyệt hoặc bị từ chối — bạn không thể tự mở bán trước khi Admin phê duyệt.",
      };
    }

    if (
      isSeller &&
      (parsed.data.field === "is_visible" || parsed.data.field === "is_on_sale") &&
      parsed.data.value === true &&
      oldSpecs.admin_hidden === true
    ) {
      return {
        ok: false,
        message:
          "Sản phẩm này đang bị Admin tạm ẩn khỏi cửa hàng. Vui lòng liên hệ Admin để mở hiển thị lại.",
      };
    }

    const patch: Database["public"]["Tables"]["products"]["Update"] = {
      [parsed.data.field]: parsed.data.value,
    };

    let quickApprovedSeller = false;
    if (
      !isSeller &&
      parsed.data.field === "is_visible" &&
      oldApproval.isSellerProduct
    ) {
      if (parsed.data.value === false) {
        patch.product_specs = {
          ...oldSpecs,
          admin_hidden: true,
        } as unknown as Json;
      } else {
        const approvingNow = oldApproval.status !== "approved";
        if (approvingNow) {
          patch.is_on_sale = true;
          quickApprovedSeller = true;
        }
        patch.product_specs = {
          ...oldSpecs,
          admin_hidden: false,
          ...(approvingNow
            ? {
                seller_approval_status: "approved",
                seller_reviewed_at: new Date().toISOString(),
                seller_reviewed_by: ctx.username || ctx.userId,
                seller_rejection_reason: null,
              }
            : {}),
        } as unknown as Json;
      }
    }

    let updQuickRes = await db
      .from("products")
      .update(patch)
      .eq("id", parsed.data.id)
      .select(PRODUCT_ADMIN_SELECT)
      .single();

    if (updQuickRes.error && isMissingProductColumnError(updQuickRes.error, "key_pool_id")) {
      updQuickRes = await db
        .from("products")
        .update(patch)
        .eq("id", parsed.data.id)
        .select(PRODUCT_ADMIN_SELECT_NO_KEY_POOL as unknown as typeof PRODUCT_ADMIN_SELECT)
        .single();
    }

    const { data: updated, error: updateErr } = updQuickRes;

    if (updateErr || !updated) {
      return { ok: false, message: "Không thể cập nhật trạng thái sản phẩm." };
    }

    const sellerOwnerId =
      typeof oldSpecs.seller_id === "string" && oldSpecs.seller_id.trim()
        ? oldSpecs.seller_id.trim()
        : null;
    if (quickApprovedSeller && sellerOwnerId) {
      try {
        const notifyDb = tryCreateAdminClient() ?? db;
        await notifyDb.from("user_notifications").insert({
          user_id: sellerOwnerId,
          kind: "system",
          title: `Sản phẩm "${updated.name}" đã được Admin duyệt mở bán`,
          body: "Sản phẩm của bạn đã hiển thị và mở bán trên cửa hàng KetStore.",
          href: `/store/${updated.slug}`,
        });
      } catch {
        // Non-blocking seller notification
      }
    }

    const { oldDiff, newDiff } = computeAuditJsonDiff(
      oldRow as unknown as Record<string, unknown>,
      updated as unknown as Record<string, unknown>
    );
    await writeAdminAuditLog(db, {
      actorId: ctx.userId,
      action: "admin_toggle_product_flag",
      targetType: "product",
      targetId: updated.id,
      oldData: {
        name: updated.name,
        ...((oldDiff && typeof oldDiff === "object" && !Array.isArray(oldDiff)
          ? oldDiff
          : {}) as Record<string, Json>),
      } as Json,
      newData: {
        name: updated.name,
        ...((newDiff && typeof newDiff === "object" && !Array.isArray(newDiff)
          ? newDiff
          : {}) as Record<string, Json>),
      } as Json,
    });

    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/admin/sellers");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/");
    revalidatePath(`/store/${updated.slug}`);

    return {
      ok: true,
      message:
        parsed.data.field === "is_visible"
          ? parsed.data.value
            ? "Đã bật hiển thị sản phẩm trên cửa hàng."
            : "Đã ẩn sản phẩm khỏi cửa hàng."
          : parsed.data.field === "is_on_sale"
            ? parsed.data.value
              ? "Đã mở bán lại sản phẩm."
              : "Đã tạm ngừng bán sản phẩm."
            : parsed.data.value
              ? "Đã ghim sản phẩm nổi bật."
              : "Đã bỏ ghim nổi bật.",
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi cập nhật sản phẩm." };
  }
}

async function requireAdmin(): Promise<AuthContext> {
  const ctx = await requirePermission("manage_products");
  if (ctx.profile.role !== "admin") {
    throw new AuthorizationError(
      "Chỉ Chủ shop (Admin) mới có quyền chuyển đổi hàng loạt chế độ sản phẩm.",
      403,
      "FORBIDDEN"
    );
  }
  return ctx;
}

export async function convertAllProductsToManualAction(): Promise<AdminProductActionResult> {
  try {
    const ctx = await requireAdmin();
    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const { data: legacyRows, error: selectErr } = await supabase
      .from("products")
      .select("id, slug, name")
      .eq("product_mode", "paid_auto");

    if (selectErr) {
      return { ok: false, message: "Không thể kiểm tra danh sách sản phẩm." };
    }

    if (!legacyRows || legacyRows.length === 0) {
      return {
        ok: true,
        message: "Toàn bộ sản phẩm hiện đã ở chế độ duyệt thủ công.",
      };
    }

    const { error: updateErr } = await supabase
      .from("products")
      .update({
        product_mode: "paid_manual",
        allow_preorder: false,
      })
      .eq("product_mode", "paid_auto");

    if (updateErr) {
      return {
        ok: false,
        message: "Không thể chuyển đổi chế độ duyệt tay cho sản phẩm.",
      };
    }

    await writeAdminAuditLog(supabase, {
      actorId: ctx.userId,
      action: "admin_convert_products_manual",
      targetType: "product",
      targetId: null,
      oldData: { count: legacyRows.length, slugs: legacyRows.map((r) => r.slug) } as Json,
      newData: { product_mode: "paid_manual", allow_preorder: false } as Json,
    });

    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/");
    for (const row of legacyRows) {
      revalidatePath(`/store/${row.slug}`);
    }

    return {
      ok: true,
      message: `Đã chuyển ${legacyRows.length} sản phẩm sang chế độ Duyệt thủ công.`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi chuyển chế độ sản phẩm." };
  }
}

const reviewSellerProductSchema = z.object({
  productId: z.string().uuid("Mã sản phẩm không hợp lệ."),
  decision: z.enum(["approve", "reject"]),
  reason: z.string().trim().max(400, "Lý do tối đa 400 ký tự.").optional(),
});

export async function reviewSellerProductApprovalAction(input: {
  productId: string;
  decision: "approve" | "reject";
  reason?: string;
}): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_products");
    if (isSellerProfile(ctx.profile)) {
      return {
        ok: false,
        message: "Đối tác (Seller) không có quyền tự duyệt sản phẩm lên cửa hàng.",
      };
    }

    const parsed = reviewSellerProductSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Thông tin xét duyệt sản phẩm không hợp lệ.",
      };
    }

    const cleanReason = (parsed.data.reason ?? "").trim();
    if (parsed.data.decision === "reject" && cleanReason.length < 3) {
      return {
        ok: false,
        message:
          "Vui lòng nhập lý do từ chối (tối thiểu 3 ký tự) để Seller biết cách chỉnh sửa.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }
    const db = tryCreateAdminClient() ?? supabase;

    let findApprovalRes = await db
      .from("products")
      .select(PRODUCT_ADMIN_SELECT)
      .eq("id", parsed.data.productId)
      .maybeSingle();

    if (
      findApprovalRes.error &&
      isMissingProductColumnError(findApprovalRes.error, "key_pool_id")
    ) {
      findApprovalRes = await db
        .from("products")
        .select(PRODUCT_ADMIN_SELECT_NO_KEY_POOL as unknown as typeof PRODUCT_ADMIN_SELECT)
        .eq("id", parsed.data.productId)
        .maybeSingle();
    }

    const { data: oldRow, error: findErr } = findApprovalRes;

    if (findErr || !oldRow) {
      return { ok: false, message: "Không tìm thấy sản phẩm cần xét duyệt." };
    }

    const sellerInfo = getProductSellerInfo(oldRow);
    if (!sellerInfo.sellerId) {
      return {
        ok: false,
        message: "Sản phẩm này thuộc cửa hàng chính, không nằm trong hàng đợi Seller.",
      };
    }

    const oldApproval = getProductSellerApproval(oldRow);
    const oldSpecs =
      oldRow.product_specs &&
      typeof oldRow.product_specs === "object" &&
      !Array.isArray(oldRow.product_specs)
        ? (oldRow.product_specs as Record<string, unknown>)
        : {};
    const nowIso = new Date().toISOString();
    const reviewer = ctx.username || ctx.userId;
    const isApprove = parsed.data.decision === "approve";

    const nextSpecs: Record<string, unknown> = {
      ...oldSpecs,
      admin_hidden: isApprove ? false : oldSpecs.admin_hidden,
      seller_approval_status: isApprove ? "approved" : "rejected",
      seller_submitted_at: oldApproval.submittedAt ?? oldRow.created_at,
      seller_reviewed_at: nowIso,
      seller_reviewed_by: reviewer,
      seller_rejection_reason: isApprove ? null : cleanReason,
    };

    const updatePayload: Database["public"]["Tables"]["products"]["Update"] = {
      is_visible: isApprove,
      is_on_sale: isApprove,
      product_specs: nextSpecs as unknown as Json,
    };

    let updApprovalRes = await db
      .from("products")
      .update(updatePayload)
      .eq("id", oldRow.id)
      .select(PRODUCT_ADMIN_SELECT)
      .single();

    if (
      updApprovalRes.error &&
      isMissingProductColumnError(updApprovalRes.error, "key_pool_id")
    ) {
      updApprovalRes = await db
        .from("products")
        .update(updatePayload)
        .eq("id", oldRow.id)
        .select(PRODUCT_ADMIN_SELECT_NO_KEY_POOL as unknown as typeof PRODUCT_ADMIN_SELECT)
        .single();
    }

    const { data: updated, error: updErr } = updApprovalRes;

    if (updErr || !updated) {
      return {
        ok: false,
        message: "Không thể lưu kết quả xét duyệt sản phẩm lúc này.",
      };
    }

    await writeAdminAuditLog(db, {
      actorId: ctx.userId,
      action: isApprove
        ? "admin_approve_seller_product"
        : "admin_reject_seller_product",
      targetType: "product",
      targetId: updated.id,
      reason: isApprove ? cleanReason || "Admin duyệt đưa sản phẩm Seller lên shop" : cleanReason,
      oldData: {
        name: oldRow.name,
        slug: oldRow.slug,
        seller_handle: sellerInfo.sellerHandle ?? "seller",
        seller_approval_status: oldApproval.status,
        is_visible: oldRow.is_visible,
        is_on_sale: oldRow.is_on_sale,
      } as Json,
      newData: {
        name: updated.name,
        slug: updated.slug,
        seller_handle: sellerInfo.sellerHandle ?? "seller",
        seller_approval_status: isApprove ? "approved" : "rejected",
        is_visible: updated.is_visible,
        is_on_sale: updated.is_on_sale,
        ...(isApprove ? {} : { seller_rejection_reason: cleanReason }),
      } as Json,
    });

    if (sellerInfo.sellerId) {
      try {
        await db.from("user_notifications").insert({
          user_id: sellerInfo.sellerId,
          kind: "system",
          title: isApprove
            ? `Sản phẩm đã được Admin duyệt lên shop: ${updated.name}`
            : `Sản phẩm bị từ chối — cần chỉnh sửa: ${updated.name}`,
          body: isApprove
            ? `${updated.name} hiện đã mở bán và hiển thị công khai trên cửa hàng.`
            : `Lý do từ Admin: ${cleanReason}`,
          href: "/seller/products",
        });
      } catch {
        // Non-fatal Seller notification on approval decision
      }
    }

    invalidateCatalogCache();
    revalidatePath("/admin");
    revalidatePath("/admin/products");
    revalidatePath("/admin/sellers");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/store");
    revalidatePath("/");
    revalidatePath(`/store/${updated.slug}`);

    return {
      ok: true,
      productId: updated.id,
      message: isApprove
        ? `Đã duyệt và đưa sản phẩm "${updated.name}" của @${sellerInfo.sellerHandle ?? "seller"} lên cửa hàng.`
        : `Đã từ chối sản phẩm "${updated.name}" và gửi lý do để @${sellerInfo.sellerHandle ?? "seller"} chỉnh sửa.`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi xét duyệt sản phẩm Seller.",
    };
  }
}

const bulkUpdateProductsSchema = z.object({
  productIds: z.array(z.string().uuid()).min(1).max(50),
  operation: z.enum([
    "show",
    "hide",
    "enable_sale",
    "pause_sale",
    "adjust_price_percent",
  ]),
  percentDelta: z.number().int().min(-80).max(200).optional(),
});

export async function bulkUpdateProductsAction(input: {
  productIds: string[];
  operation:
    | "show"
    | "hide"
    | "enable_sale"
    | "pause_sale"
    | "adjust_price_percent";
  percentDelta?: number;
}): Promise<AdminProductActionResult & { updatedCount?: number }> {
  try {
    const ctx = await requirePermission("manage_products");
    const isSeller = isSellerProfile(ctx.profile);

    const rl = await checkRateLimit("purchase", `admin-bulk-prod:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Bạn thao tác cập nhật hàng loạt quá nhanh. Vui lòng chờ giây lát.",
      };
    }

    const parsed = bulkUpdateProductsSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ??
          "Danh sách sản phẩm hoặc thao tác hàng loạt không hợp lệ.",
      };
    }

    if (
      parsed.data.operation === "adjust_price_percent" &&
      (typeof parsed.data.percentDelta !== "number" ||
        parsed.data.percentDelta === 0)
    ) {
      return {
        ok: false,
        message: "Vui lòng nhập phần trăm điều chỉnh giá khác 0 (từ -80% đến +200%).",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }
    const db = tryCreateAdminClient() ?? supabase;

    const uniqueIds = Array.from(new Set(parsed.data.productIds));
    const { data: rows, error: fetchErr } = await db
      .from("products")
      .select(
        "id, name, slug, price, original_price, flash_sale_price, is_visible, is_on_sale, product_mode, product_specs"
      )
      .in("id", uniqueIds);

    if (fetchErr || !rows || rows.length === 0) {
      return { ok: false, message: "Không tìm thấy sản phẩm nào để cập nhật." };
    }

    const eligibleRows = rows.filter((row) => {
      const specs =
        row.product_specs &&
        typeof row.product_specs === "object" &&
        !Array.isArray(row.product_specs)
          ? (row.product_specs as Record<string, unknown>)
          : {};
      const approval = getProductSellerApproval(row);

      if (isSeller && !isProductOwnedBySeller(row, ctx.userId)) return false;
      if (isSeller) {
        if (
          parsed.data.operation === "show" ||
          parsed.data.operation === "enable_sale"
        ) {
          if (approval.status !== "approved" || specs.admin_hidden === true) {
            return false;
          }
        }
      } else if (
        parsed.data.operation === "show" &&
        approval.isSellerProduct &&
        approval.status !== "approved"
      ) {
        // Admin must approve pending/rejected Seller products via explicit approval workflow
        return false;
      }

      if (
        parsed.data.operation === "adjust_price_percent" &&
        (row.product_mode === "free_direct" || row.product_mode === "free_link")
      ) {
        return false;
      }
      return true;
    });

    if (eligibleRows.length === 0) {
      return {
        ok: false,
        message: isSeller
          ? "Không có sản phẩm hợp lệ (sản phẩm chưa duyệt hoặc đang bị Admin ẩn chưa thể tự bật bán)."
          : "Không có sản phẩm nào phù hợp cho thao tác này (sản phẩm Seller chưa duyệt cần được phê duyệt trước khi hiển thị).",
      };
    }

    let updatedCount = 0;
    let sellerReapprovalCount = 0;
    const touchedSlugs: string[] = [];
    const touchedIds: string[] = [];
    const nowIso = new Date().toISOString();

    if (parsed.data.operation === "adjust_price_percent") {
      const pct = parsed.data.percentDelta!;
      for (const row of eligibleRows) {
        const rawNext = Math.round((row.price * (100 + pct)) / 100);
        const roundedNext = Math.min(
          1_000_000_000,
          Math.max(1_000, Math.round(rawNext / 1_000) * 1_000)
        );
        if (roundedNext === row.price) continue;

        const rowSpecs =
          row.product_specs &&
          typeof row.product_specs === "object" &&
          !Array.isArray(row.product_specs)
            ? { ...(row.product_specs as Record<string, unknown>) }
            : {};
        const approval = getProductSellerApproval(row);

        const rowPatch: Database["public"]["Tables"]["products"]["Update"] = {
          price: roundedNext,
        };
        if (row.original_price !== null && row.original_price <= roundedNext) {
          rowPatch.original_price = null;
        }
        if (
          row.flash_sale_price !== null &&
          row.flash_sale_price >= roundedNext
        ) {
          rowPatch.flash_sale_price = null;
          rowPatch.flash_sale_ends_at = null;
        }
        if (isSeller && approval.status === "approved") {
          rowPatch.is_visible = false;
          rowPatch.is_on_sale = false;
          rowPatch.product_specs = {
            ...rowSpecs,
            seller_approval_status: "pending",
            seller_submitted_at: nowIso,
            seller_reviewed_at: null,
            seller_reviewed_by: null,
            seller_rejection_reason: null,
          } as unknown as Json;
        }

        const { error: uErr } = await db
          .from("products")
          .update(rowPatch)
          .eq("id", row.id);
        if (!uErr) {
          updatedCount += 1;
          touchedSlugs.push(row.slug);
          touchedIds.push(row.id);
          if (isSeller && approval.status === "approved") {
            sellerReapprovalCount += 1;
          }
        }
      }
    } else if (
      !isSeller &&
      (parsed.data.operation === "hide" || parsed.data.operation === "show")
    ) {
      const isShow = parsed.data.operation === "show";
      const shopRows = eligibleRows.filter(
        (r) => !getProductSellerApproval(r).isSellerProduct
      );
      const sellerRows = eligibleRows.filter(
        (r) => getProductSellerApproval(r).isSellerProduct
      );

      if (shopRows.length > 0) {
        const shopIds = shopRows.map((r) => r.id);
        const { error: updErr } = await db
          .from("products")
          .update({ is_visible: isShow })
          .in("id", shopIds);
        if (updErr) {
          return {
            ok: false,
            message: "Không thể cập nhật hàng loạt sản phẩm lúc này.",
          };
        }
        updatedCount += shopIds.length;
        touchedSlugs.push(...shopRows.map((r) => r.slug));
        touchedIds.push(...shopIds);
      }

      for (const sRow of sellerRows) {
        const sSpecs =
          sRow.product_specs &&
          typeof sRow.product_specs === "object" &&
          !Array.isArray(sRow.product_specs)
            ? { ...(sRow.product_specs as Record<string, unknown>) }
            : {};
        const { error: sErr } = await db
          .from("products")
          .update({
            is_visible: isShow,
            product_specs: {
              ...sSpecs,
              admin_hidden: !isShow,
            } as unknown as Json,
          })
          .eq("id", sRow.id);
        if (!sErr) {
          updatedCount += 1;
          touchedSlugs.push(sRow.slug);
          touchedIds.push(sRow.id);
        }
      }
    } else {
      const patch: Database["public"]["Tables"]["products"]["Update"] =
        parsed.data.operation === "show"
          ? { is_visible: true }
          : parsed.data.operation === "hide"
            ? { is_visible: false }
            : parsed.data.operation === "enable_sale"
              ? { is_on_sale: true }
              : { is_on_sale: false };

      const targetIds = eligibleRows.map((r) => r.id);
      const { error: updErr } = await db
        .from("products")
        .update(patch)
        .in("id", targetIds);

      if (updErr) {
        return {
          ok: false,
          message: "Không thể cập nhật hàng loạt sản phẩm lúc này.",
        };
      }
      updatedCount = targetIds.length;
      touchedSlugs.push(...eligibleRows.map((r) => r.slug));
      touchedIds.push(...targetIds);
    }

    if (sellerReapprovalCount > 0) {
      runAfterResponse(() =>
        dispatchAdminAlert({
          kind: "order",
          title: `Seller @${ctx.username || "seller"} đổi giá hàng loạt (${sellerReapprovalCount} SP cần duyệt lại)`,
          lines: [
            `Thao tác: Điều chỉnh giá ${parsed.data.percentDelta! > 0 ? `+${parsed.data.percentDelta}` : parsed.data.percentDelta}%`,
            `Số sản phẩm chuyển chờ duyệt lại: ${sellerReapprovalCount}`,
          ],
        })
      );
    }

    await writeAdminAuditLog(db, {
      actorId: ctx.userId,
      action: "admin_bulk_update_products",
      targetType: "product",
      targetId: touchedIds[0] ?? eligibleRows[0]?.id ?? null,
      reason: `Cập nhật hàng loạt (${parsed.data.operation}) cho ${updatedCount} sản phẩm`,
      oldData: {
        count: eligibleRows.length,
        operation: parsed.data.operation,
      } as Json,
      newData: {
        updated_count: updatedCount,
        target_ids: touchedIds,
        operation: parsed.data.operation,
        ...(parsed.data.percentDelta !== undefined
          ? { percent_delta: parsed.data.percentDelta }
          : {}),
        ...(sellerReapprovalCount > 0
          ? { seller_reapproval_count: sellerReapprovalCount }
          : {}),
      } as Json,
    });

    invalidateCatalogCache();
    revalidatePath("/admin");
    revalidatePath("/admin/products");
    revalidatePath("/admin/sellers");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/store");
    revalidatePath("/");
    for (const slug of touchedSlugs) {
      revalidatePath(`/store/${slug}`);
    }

    const opLabel =
      parsed.data.operation === "show"
        ? "bật hiển thị"
        : parsed.data.operation === "hide"
          ? "ẩn khỏi shop"
          : parsed.data.operation === "enable_sale"
            ? "mở bán"
            : parsed.data.operation === "pause_sale"
              ? "tạm ngừng bán"
              : `điều chỉnh giá ${parsed.data.percentDelta! > 0 ? `+${parsed.data.percentDelta}` : parsed.data.percentDelta}%`;

    return {
      ok: true,
      updatedCount,
      message:
        sellerReapprovalCount > 0
          ? `Đã ${opLabel} cho ${updatedCount} sản phẩm (${sellerReapprovalCount} sản phẩm chuyển trạng thái chờ Admin duyệt lại).`
          : `Đã ${opLabel} thành công cho ${updatedCount} sản phẩm.`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi cập nhật hàng loạt sản phẩm.",
    };
  }
}

const bulkDeleteProductsSchema = z.object({
  productIds: z
    .array(z.string().uuid("Mã sản phẩm không hợp lệ."))
    .min(1, "Vui lòng chọn ít nhất 1 sản phẩm để xóa.")
    .max(50, "Tối đa xóa 50 sản phẩm mỗi lần."),
});

export async function bulkDeleteProductsAction(input: {
  productIds: string[];
}): Promise<
  AdminProductActionResult & {
    deletedCount?: number;
    deletedIds?: string[];
    skippedCount?: number;
    skippedIds?: string[];
  }
> {
  try {
    const ctx = await requirePermission("manage_products");
    const isSeller = isSellerProfile(ctx.profile);

    const rl = await checkRateLimit(
      "purchase",
      `admin-bulk-del-prod:${ctx.userId}`
    );
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Bạn thao tác xóa hàng loạt quá nhanh. Vui lòng chờ giây lát.",
      };
    }

    const parsed = bulkDeleteProductsSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ??
          "Danh sách sản phẩm cần xóa không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const db = isSeller ? tryCreateAdminClient() : supabase;
    if (!db) {
      return {
        ok: false,
        message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ.",
      };
    }

    const uniqueIds = Array.from(new Set(parsed.data.productIds));
    const { data: candidateRows, error: fetchErr } = await db
      .from("products")
      .select("id, name, slug, thumbnail_url, gallery_urls, product_specs")
      .in("id", uniqueIds);

    if (fetchErr || !candidateRows || candidateRows.length === 0) {
      return { ok: false, message: "Không tìm thấy sản phẩm nào để xóa." };
    }

    const eligibleRows = isSeller
      ? candidateRows.filter((row) => isProductOwnedBySeller(row, ctx.userId))
      : candidateRows;

    if (eligibleRows.length === 0) {
      return {
        ok: false,
        message: isSeller
          ? "Bạn chỉ có quyền xóa sản phẩm do chính bạn đăng bán."
          : "Không có sản phẩm hợp lệ nào để xóa.",
      };
    }

    const eligibleIds = eligibleRows.map((row) => row.id);
    const orderCheckDb = tryCreateAdminClient() ?? db;
    const { data: linkedOrderRows } = await orderCheckDb
      .from("orders")
      .select("product_id")
      .in("product_id", eligibleIds);

    const orderProtectedIds = new Set(
      (linkedOrderRows ?? [])
        .map((r) => r.product_id)
        .filter((pid): pid is string => typeof pid === "string")
    );

    const skippedOrderRows = eligibleRows.filter((row) =>
      orderProtectedIds.has(row.id)
    );
    const deletableRows = eligibleRows.filter(
      (row) => !orderProtectedIds.has(row.id)
    );

    const deletedRows: typeof eligibleRows = [];
    const failedRows: typeof eligibleRows = [];

    if (deletableRows.length > 0) {
      const deletableIds = deletableRows.map((row) => row.id);
      const { error: batchDelErr } = await db
        .from("products")
        .delete()
        .in("id", deletableIds);

      if (!batchDelErr) {
        deletedRows.push(...deletableRows);
      } else if (batchDelErr.code === "23503") {
        // Rare concurrent order or FK protection: delete row-by-row so clean items still succeed
        for (const row of deletableRows) {
          const { error: singleErr } = await db
            .from("products")
            .delete()
            .eq("id", row.id);
          if (!singleErr) {
            deletedRows.push(row);
          } else if (singleErr.code === "23503") {
            skippedOrderRows.push(row);
          } else {
            failedRows.push(row);
          }
        }
      } else {
        return {
          ok: false,
          message: "Không thể xóa hàng loạt sản phẩm lúc này.",
        };
      }
    }

    if (deletedRows.length === 0) {
      const skippedIds = skippedOrderRows.map((r) => r.id);
      if (skippedOrderRows.length > 0) {
        return {
          ok: false,
          deletedCount: 0,
          deletedIds: [],
          skippedCount: skippedOrderRows.length,
          skippedIds,
          message: `Không thể xóa ${skippedOrderRows.length} sản phẩm đã chọn vì đều đã có đơn hàng. Hãy chọn Ẩn hoặc Ngừng bán.`,
        };
      }
      return {
        ok: false,
        deletedCount: 0,
        deletedIds: [],
        message: "Không thể xóa các sản phẩm đã chọn.",
      };
    }

    const deletedIds = deletedRows.map((r) => r.id);
    const skippedIds = skippedOrderRows.map((r) => r.id);

    await writeAdminAuditLog(db, {
      actorId: ctx.userId,
      action: "admin_bulk_delete_products",
      targetType: "product",
      targetId: deletedIds[0] ?? null,
      reason: `Xóa hàng loạt ${deletedRows.length} sản phẩm${skippedOrderRows.length > 0 ? ` (giữ lại ${skippedOrderRows.length} SP có đơn hàng)` : ""}`,
      oldData: {
        deleted_count: deletedRows.length,
        skipped_with_orders_count: skippedOrderRows.length,
        failed_count: failedRows.length,
        deleted_products: deletedRows.map((r) => ({
          id: r.id,
          name: r.name,
          slug: r.slug,
        })),
      } as Json,
      newData: null,
    });

    const deletedMediaUrls: Array<string | null | undefined> = [];
    for (const row of deletedRows) {
      deletedMediaUrls.push(row.thumbnail_url);
      if (Array.isArray(row.gallery_urls)) {
        for (const u of row.gallery_urls) {
          if (typeof u === "string") deletedMediaUrls.push(u);
        }
      }
    }
    await removeReplacedPublicMediaUrls(
      deletedMediaUrls,
      [],
      isSeller ? [`products/seller-${ctx.userId}`] : ["products"]
    );

    invalidateCatalogCache();
    revalidatePath("/admin");
    revalidatePath("/admin/products");
    revalidatePath("/admin/sellers");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/store");
    revalidatePath("/");
    for (const row of deletedRows) {
      revalidatePath(`/store/${row.slug}`);
    }

    const parts: string[] = [`Đã xóa ${deletedRows.length} sản phẩm.`];
    if (skippedOrderRows.length > 0) {
      parts.push(
        `Giữ lại ${skippedOrderRows.length} sản phẩm đã có đơn hàng (hãy ẩn hoặc ngừng bán).`
      );
    }
    if (failedRows.length > 0) {
      parts.push(`Có ${failedRows.length} sản phẩm chưa thể xóa.`);
    }

    return {
      ok: true,
      deletedCount: deletedRows.length,
      deletedIds,
      skippedCount: skippedOrderRows.length,
      skippedIds,
      message: parts.join(" "),
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: "Lỗi hệ thống khi xóa hàng loạt sản phẩm.",
    };
  }
}

const quickPriceStockSchema = z.object({
  productId: z.string().uuid(),
  price: z.number().int().min(0).max(1_000_000_000),
  originalPrice: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
  stockLimit: z.number().int().min(0).max(1_000_000).nullable().optional(),
});

export async function quickUpdateProductPriceStockAction(input: {
  productId: string;
  price: number;
  originalPrice?: number | null;
  stockLimit?: number | null;
}): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_products");
    const isSeller = isSellerProfile(ctx.profile);

    const rl = await checkRateLimit("status", `admin-quick-price:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Bạn sửa giá nhanh quá liên tục. Vui lòng chờ giây lát.",
      };
    }

    const parsed = quickPriceStockSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ?? "Giá bán hoặc tồn kho không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }
    const db = tryCreateAdminClient() ?? supabase;

    const { data: oldRow, error: findErr } = await db
      .from("products")
      .select(
        "id, name, slug, price, original_price, flash_sale_price, stock_limit, product_mode, product_specs"
      )
      .eq("id", parsed.data.productId)
      .maybeSingle();

    if (findErr || !oldRow) {
      return { ok: false, message: "Không tìm thấy sản phẩm." };
    }

    if (isSeller && !isProductOwnedBySeller(oldRow, ctx.userId)) {
      return { ok: false, message: "Bạn không có quyền sửa sản phẩm này." };
    }

    const isFreeMode =
      oldRow.product_mode === "free_direct" ||
      oldRow.product_mode === "free_link";
    if (isFreeMode && parsed.data.price > 0) {
      return {
        ok: false,
        message: "Sản phẩm miễn phí bắt buộc giữ giá 0 ₫.",
      };
    }
    if (!isFreeMode && parsed.data.price <= 0) {
      return {
        ok: false,
        message: "Sản phẩm trả phí hoặc dịch vụ phải có giá bán lớn hơn 0 ₫.",
      };
    }

    const oldSpecs =
      oldRow.product_specs &&
      typeof oldRow.product_specs === "object" &&
      !Array.isArray(oldRow.product_specs)
        ? { ...(oldRow.product_specs as Record<string, unknown>) }
        : {};
    const isKeyPoolAuto =
      oldRow.product_mode === "paid_auto" &&
      oldSpecs.auto_delivery_kind !== "fixed";
    if (
      isKeyPoolAuto &&
      parsed.data.stockLimit !== undefined &&
      parsed.data.stockLimit !== null
    ) {
      return {
        ok: false,
        message:
          "Sản phẩm giao tự động theo kho key tự tính tồn kho theo số key khả dụng.",
      };
    }

    const rawOrig =
      parsed.data.originalPrice === undefined
        ? oldRow.original_price
        : parsed.data.originalPrice;
    const nextOrig =
      rawOrig !== null && rawOrig > parsed.data.price ? rawOrig : null;

    const clearFlashSale =
      oldRow.flash_sale_price !== null &&
      oldRow.flash_sale_price >= parsed.data.price;

    const approval = getProductSellerApproval(oldRow);
    const priceChanged =
      parsed.data.price !== oldRow.price || nextOrig !== oldRow.original_price;
    const needsSellerReapproval =
      isSeller && approval.status === "approved" && priceChanged;

    const updatePayload: Database["public"]["Tables"]["products"]["Update"] = {
      price: parsed.data.price,
      original_price: nextOrig,
      ...(clearFlashSale
        ? { flash_sale_price: null, flash_sale_ends_at: null }
        : {}),
      ...(parsed.data.stockLimit !== undefined
        ? { stock_limit: parsed.data.stockLimit }
        : {}),
      ...(needsSellerReapproval
        ? {
            is_visible: false,
            is_on_sale: false,
            product_specs: {
              ...oldSpecs,
              seller_approval_status: "pending",
              seller_submitted_at: new Date().toISOString(),
              seller_reviewed_at: null,
              seller_reviewed_by: null,
              seller_rejection_reason: null,
            } as unknown as Json,
          }
        : {}),
    };

    const { error: updErr } = await db
      .from("products")
      .update(updatePayload)
      .eq("id", oldRow.id);

    if (updErr) {
      return { ok: false, message: "Không thể cập nhật giá bán lúc này." };
    }

    if (needsSellerReapproval) {
      runAfterResponse(() =>
        dispatchAdminAlert({
          kind: "order",
          title: `Seller @${ctx.username || "seller"} sửa giá "${oldRow.name}" (chờ duyệt lại)`,
          lines: [
            `Giá cũ: ${oldRow.price.toLocaleString("vi-VN")} ₫ -> Giá mới: ${parsed.data.price.toLocaleString("vi-VN")} ₫`,
            "Sản phẩm đã tự ẩn tạm thời cho tới khi Admin duyệt lại.",
          ],
        })
      );
    }

    await writeAdminAuditLog(db, {
      actorId: ctx.userId,
      action: "admin_quick_update_price_stock",
      targetType: "product",
      targetId: oldRow.id,
      reason: `Sửa nhanh giá ${oldRow.name}: ${oldRow.price.toLocaleString("vi-VN")}₫ → ${parsed.data.price.toLocaleString("vi-VN")}₫`,
      oldData: {
        price: oldRow.price,
        original_price: oldRow.original_price,
        flash_sale_price: oldRow.flash_sale_price,
        stock_limit: oldRow.stock_limit,
      } as Json,
      newData: {
        price: parsed.data.price,
        original_price: nextOrig,
        ...(clearFlashSale ? { flash_sale_price: null } : {}),
        ...(parsed.data.stockLimit !== undefined
          ? { stock_limit: parsed.data.stockLimit }
          : {}),
        ...(needsSellerReapproval ? { seller_reapproval_required: true } : {}),
      } as Json,
    });

    invalidateCatalogCache();
    revalidatePath("/");
    revalidatePath("/admin");
    revalidatePath("/admin/products");
    revalidatePath("/admin/sellers");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/store");
    revalidatePath(`/store/${oldRow.slug}`);

    return {
      ok: true,
      productId: oldRow.id,
      message: needsSellerReapproval
        ? `Đã cập nhật giá "${oldRow.name}" thành ${parsed.data.price.toLocaleString("vi-VN")} ₫ và chuyển sang chờ Admin duyệt lại.`
        : `Đã cập nhật nhanh giá "${oldRow.name}" thành ${parsed.data.price.toLocaleString("vi-VN")} ₫.`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi cập nhật nhanh giá bán." };
  }
}

export async function duplicateProductAction(
  productId: string
): Promise<AdminProductActionResult> {
  try {
    const ctx = await requirePermission("manage_products");
    const isSeller = isSellerProfile(ctx.profile);

    const rl = await checkRateLimit("purchase", `admin-dup-prod:${ctx.userId}`);
    if (!rl.allowed) {
      return {
        ok: false,
        message: "Bạn nhân bản sản phẩm quá nhanh. Vui lòng chờ giây lát.",
      };
    }

    if (!z.string().uuid().safeParse(productId).success) {
      return { ok: false, message: "Mã sản phẩm không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }
    const db = tryCreateAdminClient() ?? supabase;

    const { data: source, error: findErr } = await db
      .from("products")
      .select(
        "category_id, name, slug, short_description, description, price, original_price, cost_price, thumbnail_url, gallery_urls, badge_text, is_featured, sort_order, product_mode, bypass_url, free_instruction, free_public_code, operational_status, version_label, download_url, download_visibility, warranty_label, pre_purchase_note, variant_group, variant_label, variant_sort_order, hide_from_store_grid, service_fields, sla_hours, sla_label, volume_tiers, allow_preorder, low_stock_threshold, stock_limit, product_specs"
      )
      .eq("id", productId)
      .maybeSingle();

    if (findErr || !source) {
      return { ok: false, message: "Không tìm thấy sản phẩm gốc để nhân bản." };
    }

    if (isSeller && !isProductOwnedBySeller(source, ctx.userId)) {
      return {
        ok: false,
        message: "Bạn chỉ có thể nhân bản sản phẩm của chính mình.",
      };
    }

    const cleanBaseSlug =
      source.slug
        .slice(0, 86)
        .replace(/[^a-z0-9-]+/gi, "-")
        .replace(/-+/g, "-")
        .replace(/^-+|-+$/g, "")
        .toLowerCase() || "san-pham";
    const nextName = `${source.name} (Bản sao)`.slice(0, 140);
    const baseSpecs =
      source.product_specs &&
      typeof source.product_specs === "object" &&
      !Array.isArray(source.product_specs)
        ? { ...(source.product_specs as Record<string, unknown>) }
        : {};

    // Always strip unique account_code and prior moderation state on both Admin & Seller clones
    delete baseSpecs.account_code;
    delete baseSpecs.seller_reviewed_at;
    delete baseSpecs.seller_reviewed_by;
    delete baseSpecs.seller_rejection_reason;
    delete baseSpecs.admin_hidden;

    if (isSeller) {
      baseSpecs.seller_id = ctx.userId;
      baseSpecs.seller_handle = ctx.username || "seller";
      baseSpecs.seller_approval_status = "pending";
      baseSpecs.seller_submitted_at = new Date().toISOString();
    } else {
      delete baseSpecs.seller_id;
      delete baseSpecs.seller_handle;
      delete baseSpecs.seller_approval_status;
      delete baseSpecs.seller_submitted_at;
    }

    let inserted: { id: string; name: string; slug: string } | null = null;
    let lastInsertErr: { code?: string | null } | null = null;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const suffix = randomBytes(3).toString("hex");
      const nextSlug = `${cleanBaseSlug}-copy-${suffix}`;

      const { data: row, error: insertErr } = await db
        .from("products")
        .insert({
          category_id: source.category_id,
          name: nextName,
          slug: nextSlug,
          short_description: source.short_description,
          description: source.description,
          price: source.price,
          original_price: source.original_price,
          cost_price: isSeller ? 0 : source.cost_price,
          thumbnail_url: source.thumbnail_url,
          gallery_urls: source.gallery_urls,
          badge_text: source.badge_text,
          is_featured: false,
          is_visible: false,
          is_on_sale: false,
          sort_order: (source.sort_order ?? 0) + 1,
          product_mode: source.product_mode,
          bypass_url: source.bypass_url,
          free_instruction: source.free_instruction,
          free_public_code: source.free_public_code,
          operational_status: source.operational_status,
          version_label: source.version_label,
          download_url: source.download_url,
          download_visibility: source.download_visibility,
          warranty_label: source.warranty_label,
          pre_purchase_note: source.pre_purchase_note,
          variant_group: source.variant_group,
          variant_label: source.variant_label
            ? `${source.variant_label} (Mới)`.slice(0, 40)
            : "",
          variant_sort_order: (source.variant_sort_order ?? 0) + 1,
          hide_from_store_grid: source.hide_from_store_grid,
          service_fields: source.service_fields,
          sla_hours: source.sla_hours,
          sla_label: source.sla_label,
          volume_tiers: source.volume_tiers,
          allow_preorder: source.allow_preorder,
          low_stock_threshold: source.low_stock_threshold,
          stock_limit: source.stock_limit,
          product_specs: baseSpecs as unknown as Json,
        })
        .select("id, name, slug")
        .single();

      if (!insertErr && row) {
        inserted = row;
        break;
      }
      lastInsertErr = insertErr;
      if (insertErr?.code !== "23505") {
        break;
      }
    }

    if (!inserted) {
      return {
        ok: false,
        message:
          lastInsertErr?.code === "23505"
            ? "Trùng đường dẫn slug khi nhân bản — vui lòng thử lại."
            : "Không thể nhân bản sản phẩm lúc này.",
      };
    }

    if (isSeller) {
      runAfterResponse(() =>
        dispatchAdminAlert({
          kind: "order",
          title: `Seller @${ctx.username || "seller"} tạo bản sao sản phẩm chờ duyệt`,
          lines: [
            `Sản phẩm mới: ${inserted.name}`,
            `Slug: /store/${inserted.slug}`,
          ],
        })
      );
    }

    await writeAdminAuditLog(db, {
      actorId: ctx.userId,
      action: "admin_duplicate_product",
      targetType: "product",
      targetId: inserted.id,
      reason: `Nhân bản sản phẩm từ "${source.name}"`,
      oldData: { source_product_id: productId, source_slug: source.slug } as Json,
      newData: { id: inserted.id, name: inserted.name, slug: inserted.slug } as Json,
    });

    invalidateCatalogCache();
    revalidatePath("/admin");
    revalidatePath("/admin/products");
    revalidatePath("/admin/sellers");
    revalidatePath("/seller");
    revalidatePath("/seller/products");

    return {
      ok: true,
      productId: inserted.id,
      message: isSeller
        ? `Đã nhân bản "${source.name}" ở trạng thái Chờ duyệt — bạn có thể chỉnh sửa và gửi Admin duyệt.`
        : `Đã nhân bản "${source.name}" ở trạng thái Đang ẩn — bạn có thể sửa giá/tên và bật bán ngay.`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi nhân bản sản phẩm." };
  }
}

export async function bulkReviewSellerProductsAction(input: {
  productIds: string[];
  decision: "approve";
}): Promise<AdminProductActionResult & { approvedCount?: number }> {
  try {
    const ctx = await requirePermission("manage_products");
    if (isSellerProfile(ctx.profile)) {
      return {
        ok: false,
        message: "Đối tác (Seller) không có quyền duyệt sản phẩm.",
      };
    }

    const parsed = z
      .object({
        productIds: z.array(z.string().uuid()).min(1).max(30),
        decision: z.literal("approve"),
      })
      .safeParse(input);
    if (!parsed.success) {
      return { ok: false, message: "Danh sách sản phẩm cần duyệt không hợp lệ." };
    }

    let approvedCount = 0;
    const uniqueIds = Array.from(new Set(parsed.data.productIds));
    for (const id of uniqueIds) {
      const res = await reviewSellerProductApprovalAction({
        productId: id,
        decision: "approve",
        reason: "Admin duyệt hàng loạt sản phẩm Seller lên shop",
      });
      if (res.ok) approvedCount += 1;
    }

    if (approvedCount === 0) {
      return {
        ok: false,
        message: "Không có sản phẩm Seller hợp lệ nào được duyệt.",
      };
    }

    return {
      ok: true,
      approvedCount,
      message: `Đã duyệt và đưa ${approvedCount}/${uniqueIds.length} sản phẩm Seller lên cửa hàng.`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi duyệt hàng loạt sản phẩm Seller." };
  }
}
