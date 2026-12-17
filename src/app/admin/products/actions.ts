"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { computeAuditJsonDiff, writeAdminAuditLog } from "@/lib/admin/audit";
import {
  buildSignedPreviewMapForDeliveryNote,
  removeReplacedPublicMediaUrls,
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
import { dispatchAdminAlert } from "@/lib/notifications/admin-alerts";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Database, Json } from "@/lib/supabase/types";
import { analyzeRawKeyBatch } from "@/lib/utils/admin-tools";
import { runAfterResponse } from "@/lib/utils/after-response";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import {
  categoryUpsertSchema,
  importKeysSchema,
  productUpsertSchema,
  type CategoryUpsertInput,
  type ImportKeysInput,
  type ProductUpsertInput,
} from "@/lib/validation/admin";

export interface AdminProductActionResult {
  ok: boolean;
  message: string;
  productId?: string;
  summary?: {
    submitted: number;
    inserted: number;
    skipped: number;
  };
}

const PRODUCT_ADMIN_SELECT =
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

    const isFixedAuto =
      effectiveMode === "paid_auto" &&
      rawFields.product_specs?.auto_delivery_kind === "fixed";
    const supportsSla =
      effectiveMode === "service" || effectiveMode === "paid_manual";
    const resolvedStockLimit =
      isFixedAuto || effectiveMode === "paid_manual" || effectiveMode === "service"
        ? (rawFields.stock_limit ?? rawFields.product_specs?.stock_limit ?? null)
        : null;
    const syncedSpecs: Record<string, unknown> = {
      ...(rawFields.product_specs ?? {}),
      auto_delivery_kind: isFixedAuto ? ("fixed" as const) : ("key_pool" as const),
      stock_limit: null,
    };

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
        effectiveMode === "paid_auto"
          ? isFixedAuto
            ? resolvedStockLimit === null || resolvedStockLimit > 0
            : Boolean(rawFields.allow_preorder)
          : false,
      flash_sale_price: isFreeMode ? null : rawFields.flash_sale_price,
      flash_sale_ends_at: isFreeMode ? null : rawFields.flash_sale_ends_at,
      low_stock_threshold: rawFields.low_stock_threshold,
      stock_limit: resolvedStockLimit,
      product_specs: syncedSpecs as unknown as Json,
      gallery_urls: rawFields.gallery_urls as unknown as Json,
    };

    const SELECT_WITHOUT_STOCK_LIMIT = PRODUCT_ADMIN_SELECT.replace(", stock_limit", "");

    if (id) {
      let oldRes = await db
        .from("products")
        .select(PRODUCT_ADMIN_SELECT)
        .eq("id", id)
        .maybeSingle();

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
      const oldSpecs =
        oldRow.product_specs &&
        typeof oldRow.product_specs === "object" &&
        !Array.isArray(oldRow.product_specs)
          ? (oldRow.product_specs as Record<string, unknown>)
          : {};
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

      if (updateRes.error && isMissingProductColumnError(updateRes.error, "stock_limit")) {
        const noStockFields = {
          ...fields,
          product_specs: buildSpecsPayload(syncedSpecs, resolvedStockLimit) as unknown as Json,
        };
        delete (noStockFields as { stock_limit?: unknown }).stock_limit;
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
          return {
            ok: false,
            message: "Slug sản phẩm đã tồn tại. Vui lòng chọn slug khác.",
          };
        }
        return {
          ok: false,
          message: "Không thể cập nhật sản phẩm. Vui lòng thử lại.",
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

    let insertRes = await db
      .from("products")
      .insert(fields)
      .select(PRODUCT_ADMIN_SELECT)
      .single();

    if (insertRes.error && isMissingProductColumnError(insertRes.error, "stock_limit")) {
      const noStockFields = {
        ...fields,
        product_specs: buildSpecsPayload(syncedSpecs, resolvedStockLimit) as unknown as Json,
      };
      delete (noStockFields as { stock_limit?: unknown }).stock_limit;
      insertRes = await db
        .from("products")
        .insert(noStockFields)
        .select(SELECT_WITHOUT_STOCK_LIMIT as unknown as typeof PRODUCT_ADMIN_SELECT)
        .single();
    }

    if (insertRes.error && isMissingProductColumnError(insertRes.error, "product_specs")) {
      const legacyFields = { ...fields };
      delete (legacyFields as { stock_limit?: unknown }).stock_limit;
      delete (legacyFields as { product_specs?: unknown }).product_specs;
      insertRes = await db
        .from("products")
        .insert(legacyFields)
        .select(LEGACY_PRODUCT_ADMIN_SELECT as unknown as typeof PRODUCT_ADMIN_SELECT)
        .single();
    }

    if (insertRes.error || !insertRes.data) {
      if (insertRes.error?.code === "23505") {
        return {
          ok: false,
          message: "Slug sản phẩm đã tồn tại. Vui lòng chọn slug khác.",
        };
      }
      return {
        ok: false,
        message: "Không thể tạo sản phẩm mới. Vui lòng thử lại.",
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

    const { data: oldRow } = isSeller
      ? await db
          .from("products")
          .select(PRODUCT_ADMIN_SELECT)
          .eq("id", validId.data)
          .maybeSingle()
      : await db
          .from("products")
          .select(LEGACY_PRODUCT_ADMIN_SELECT)
          .eq("id", validId.data)
          .maybeSingle();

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

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    if (isSellerProfile(ctx.profile)) {
      const adminClient = tryCreateAdminClient();
      if (!adminClient) {
        return { ok: false, message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ." };
      }

      const { data: prodRow } = await adminClient
        .from("products")
        .select("id, slug, product_specs")
        .eq("id", parsed.data.productId)
        .maybeSingle();

      if (!prodRow || !isProductOwnedBySeller(prodRow, ctx.userId)) {
        return {
          ok: false,
          message: "Bạn chỉ có quyền nạp kho cho sản phẩm do chính bạn đăng bán.",
        };
      }

      const existingSet = new Set<string>();
      const LOOKUP_CHUNK_SIZE = 200;
      for (let i = 0; i < batch.validUniqueKeys.length; i += LOOKUP_CHUNK_SIZE) {
        const chunk = batch.validUniqueKeys.slice(i, i + LOOKUP_CHUNK_SIZE);
        const { data: existingKeyRows, error: existingErr } = await adminClient
          .from("product_keys")
          .select("key_value")
          .eq("product_id", parsed.data.productId)
          .in("key_value", chunk);

        if (existingErr) {
          return { ok: false, message: "Không thể kiểm tra danh sách kho hiện có." };
        }
        for (const row of existingKeyRows ?? []) {
          existingSet.add(row.key_value);
        }
      }

      const toInsert = batch.validUniqueKeys.filter((k) => !existingSet.has(k));
      let inserted = 0;

      if (toInsert.length > 0) {
        const { data: latestRow } = await adminClient
          .from("product_keys")
          .select("created_at")
          .eq("product_id", parsed.data.productId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        const latestMs = latestRow?.created_at
          ? new Date(latestRow.created_at).getTime()
          : 0;
        const baseMs = Math.max(Date.now(), Number.isFinite(latestMs) ? latestMs + 1 : 0);

        const rowsToInsert = toInsert.map((keyVal, idx) => ({
          product_id: parsed.data.productId,
          key_value: keyVal,
          status: "available" as const,
          created_by: ctx.userId,
          created_at: new Date(baseMs + idx).toISOString(),
        }));

        const INSERT_CHUNK_SIZE = 500;
        for (let i = 0; i < rowsToInsert.length; i += INSERT_CHUNK_SIZE) {
          const chunk = rowsToInsert.slice(i, i + INSERT_CHUNK_SIZE);
          const { data: insertedRows, error: insertKeysErr } = await adminClient
            .from("product_keys")
            .upsert(chunk, {
              onConflict: "product_id,key_value",
              ignoreDuplicates: true,
            })
            .select("id");

          if (insertKeysErr) {
            return { ok: false, message: mapRpcErrorToVietnamese(insertKeysErr) };
          }
          inserted += insertedRows?.length ?? 0;
        }
      }

      const skipped = Math.max(0, submitted - inserted);
      await writeAdminAuditLog(adminClient, {
        actorId: ctx.userId,
        action: "admin_import_keys",
        targetType: "product",
        targetId: parsed.data.productId,
        oldData: null,
        newData: {
          submitted,
          inserted,
          skipped,
          fifo_ordered: true,
        },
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
        message: `Đã nạp ${inserted}/${submitted} mục theo đúng thứ tự (bỏ qua ${skipped} mục trùng).`,
        summary: { submitted, inserted, skipped },
      };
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
    };
    const inserted = Number(payload.inserted ?? 0);
    const skipped = Math.max(0, submitted - inserted);

    await writeAdminAuditLog(supabase, {
      actorId: ctx.userId,
      action: "admin_import_keys",
      targetType: "product",
      targetId: parsed.data.productId,
      oldData: null,
      newData: {
        submitted,
        inserted,
        skipped,
        fifo_ordered: true,
      },
    });

    invalidateCatalogCache();
    revalidatePath("/admin/products");
    revalidatePath("/seller");
    revalidatePath("/seller/products");
    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/");
    await revalidateProductSlugById(supabase, parsed.data.productId);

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

    const isSeller = isSellerProfile(ctx.profile);
    const db = isSeller ? tryCreateAdminClient() : supabase;
    if (!db) {
      return { ok: false, message: "Chưa cấu hình đầy đủ quyền dịch vụ máy chủ." };
    }

    const { data: existing } = await db
      .from("product_keys")
      .select("id, product_id, key_value, status")
      .eq("id", validId.data)
      .maybeSingle();

    if (!existing) {
      return { ok: false, message: "Không tìm thấy license key." };
    }

    if (isSeller) {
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

    if (isSeller) {
      const { data: prodRow } = await db
        .from("products")
        .select("id, product_specs")
        .eq("id", validId.data)
        .maybeSingle();
      if (!prodRow || !isProductOwnedBySeller(prodRow, ctx.userId)) {
        return {
          ok: false,
          message: "Bạn chỉ có quyền dọn kho key cho sản phẩm của chính bạn.",
        };
      }
    }

    const {
      data: deletedRows,
      count,
      error,
    } = await db
      .from("product_keys")
      .delete({ count: "exact" })
      .eq("product_id", validId.data)
      .eq("status", "available")
      .select("id");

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
      parsed.data.field === "is_visible" &&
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

    const { data: updated, error: updateErr } = await db
      .from("products")
      .update(patch)
      .eq("id", parsed.data.id)
      .select(PRODUCT_ADMIN_SELECT)
      .single();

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

    const { data: oldRow, error: findErr } = await db
      .from("products")
      .select(PRODUCT_ADMIN_SELECT)
      .eq("id", parsed.data.productId)
      .maybeSingle();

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

    const { data: updated, error: updErr } = await db
      .from("products")
      .update(updatePayload)
      .eq("id", oldRow.id)
      .select(PRODUCT_ADMIN_SELECT)
      .single();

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
