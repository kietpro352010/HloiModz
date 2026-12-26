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
  createStaffChangeRequest,
  getStaffApprovalPolicy,
  isDomainAutoForStaff,
} from "@/lib/admin/staff-approvals";
import { syncVariantGroupMetadata } from "@/lib/admin/variant-group-sync";
import {
  AuthorizationError,
  requireOwnerAdmin,
  requireStaff,
} from "@/lib/auth/guards";
import { isOwnerAdmin } from "@/lib/auth/roles";
import { invalidateCatalogCache } from "@/lib/catalog/store-catalog";
import {
  BLOX_FRUITS_ALL_PACKAGES,
  BLOX_FRUITS_CATALOG_VERSION,
  BLOX_FRUITS_CATEGORY_SLUG,
  BLOX_FRUITS_TEMPLATE_GROUPS,
  RETIRED_BLOX_FRUITS_TEMPLATE_SLUGS,
} from "@/lib/game/blox-fruits-catalog";
import { DEFAULT_GAME_CATEGORIES } from "@/lib/game/presets";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Database, Json } from "@/lib/supabase/types";
import { analyzeRawKeyBatch } from "@/lib/utils/admin-tools";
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
import type { SupabaseClient } from "@supabase/supabase-js";

export interface AdminProductActionResult {
  ok: boolean;
  message: string;
  productId?: string;
  poolId?: string;
  queuedForApproval?: boolean;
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

const LEGACY_PRODUCT_ADMIN_SELECT =
  "id, category_id, name, slug, short_description, description, price, original_price, thumbnail_url, gallery_urls, badge_text, is_featured, is_visible, is_on_sale, is_demo, sort_order, sold_count, created_at, updated_at, product_mode, bypass_url, free_instruction, operational_status, version_label, download_visibility, warranty_label, pre_purchase_note, variant_group, variant_label, variant_sort_order, hide_from_store_grid, service_fields, sla_hours, sla_label, volume_tiers, allow_preorder, flash_sale_price, flash_sale_ends_at, low_stock_threshold" as const;

function isMissingProductColumnError(
  err: { code?: string | null; message?: string | null } | null | undefined,
  col?: string
): boolean {
  if (!err) return false;
  const code = err.code ?? "";
  const msg = (err.message ?? "").toLowerCase();
  if (code !== "42703" && code !== "PGRST204" && code !== "42P01" && code !== "PGRST205") {
    return false;
  }
  return col ? msg.includes(col.toLowerCase()) : true;
}

function maskKeyForAudit(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length <= 6) return "••••••";
  return `${trimmed.slice(0, 3)}••••${trimmed.slice(-3)}`;
}

function revalidateCatalogAndAdmin(slugs: ReadonlyArray<string | null | undefined> = []): void {
  invalidateCatalogCache();
  const basePaths = [
    "/admin",
    "/admin/products",
    "/admin/approvals",
    "/store",
    "/",
  ];
  for (const p of basePaths) {
    try {
      revalidatePath(p);
    } catch {
      // Safe outside Next.js request lifecycle
    }
  }
  for (const slug of slugs) {
    if (slug && slug.trim()) {
      try {
        revalidatePath(`/store/${slug.trim()}`);
      } catch {
        // Safe outside Next.js request lifecycle
      }
    }
  }
}

async function revalidateProductSlugById(
  db: SupabaseClient<Database>,
  productId: string | null | undefined
): Promise<void> {
  if (!productId) return;
  try {
    const { data } = await db
      .from("products")
      .select("slug")
      .eq("id", productId)
      .maybeSingle();
    if (data?.slug) {
      revalidatePath(`/store/${data.slug}`);
    }
  } catch {
    // Non-blocking
  }
}

async function revalidateProductsLinkedToPool(
  db: SupabaseClient<Database>,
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
    // Non-blocking
  }
}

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
    const ctx = await requireStaff();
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

    const owner = isOwnerAdmin(ctx.profile);
    if (!owner) {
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
        .select("download_url, free_public_code")
        .eq("id", validId.data)
        .maybeSingle();

      if (!prodRow) {
        return {
          ok: false,
          message: "Không tìm thấy sản phẩm.",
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
        typeof rec.cost_price === "number" && Number.isFinite(rec.cost_price)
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

export async function upsertProductAction(
  input: ProductUpsertInput
): Promise<AdminProductActionResult> {
  try {
    const ctx = await requireStaff();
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

    const owner = isOwnerAdmin(ctx.profile);
    const { id, ...rawFields } = parsed.data;
    const hasCustomInputs =
      Array.isArray(rawFields.service_fields) && rawFields.service_fields.length > 0;
    const effectiveMode =
      rawFields.product_mode === "paid_manual" && hasCustomInputs
        ? "service"
        : rawFields.product_mode;
    const isFreeMode =
      effectiveMode === "free_link" || effectiveMode === "free_direct";

    const productVaultCheck = validatePrivateVaultUrlsForActor(
      [rawFields.download_url, rawFields.free_public_code],
      { userId: ctx.userId }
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
    if (!syncedSpecs.game_service_type) delete syncedSpecs.game_service_type;
    if (!syncedSpecs.preview_video_url) delete syncedSpecs.preview_video_url;
    if (!syncedSpecs.group_title) delete syncedSpecs.group_title;
    if (typeof syncedSpecs.group_min_price !== "number") delete syncedSpecs.group_min_price;
    if (typeof syncedSpecs.group_package_count !== "number") delete syncedSpecs.group_package_count;

    const fields = {
      ...rawFields,
      product_mode: effectiveMode,
      price: isFreeMode ? 0 : rawFields.price,
      original_price: isFreeMode ? null : rawFields.original_price,
      cost_price: isFreeMode ? 0 : owner ? rawFields.cost_price : 0,
      is_featured: owner ? rawFields.is_featured : false,
      bypass_url: effectiveMode === "free_link" ? rawFields.bypass_url : null,
      free_instruction: isFreeMode ? rawFields.free_instruction : "",
      free_public_code:
        isFreeMode || isFixedAuto ? rawFields.free_public_code : null,
      download_visibility: isFixedAuto
        ? "buyers_only"
        : rawFields.download_visibility,
      service_fields: (effectiveMode === "service"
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

    if (!owner) {
      delete (fields as { cost_price?: number }).cost_price;
      const policy = await getStaffApprovalPolicy();
      if (!isDomainAutoForStaff(policy, "product")) {
        let oldVariantGroup: string | null = null;
        if (id) {
          const { data: existingMeta } = await supabase
            .from("products")
            .select("variant_group")
            .eq("id", id)
            .maybeSingle();
          oldVariantGroup = existingMeta?.variant_group ?? null;
        }
        const queued = await createStaffChangeRequest({
          supabase,
          requesterId: ctx.userId,
          requesterUsername: ctx.username,
          category: "product",
          actionType: id ? "product_update" : "product_create",
          targetType: "product",
          targetId: id ?? null,
          title: id
            ? `Cập nhật sản phẩm "${fields.name}" (${fields.price.toLocaleString("vi-VN")} ₫)`
            : `Tạo sản phẩm mới "${fields.name}" (${fields.price.toLocaleString("vi-VN")} ₫)`,
          payload: {
            productId: id ?? null,
            oldVariantGroup,
            dbPayload: fields as unknown as Json,
          },
        });
        return {
          ok: queued.ok,
          message: queued.ok
            ? `Đã gửi đề xuất ${id ? "cập nhật" : "tạo"} sản phẩm "${fields.name}" lên hàng đợi chờ Admin duyệt.`
            : queued.message,
          queuedForApproval: queued.ok,
        };
      }
    }

    const db = owner ? supabase : (tryCreateAdminClient() ?? supabase);
    const adminSyncDb = tryCreateAdminClient() ?? db;
    const SELECT_WITHOUT_KEY_POOL = PRODUCT_ADMIN_SELECT.replace(", key_pool_id", "");

    if (id) {
      const { data: oldRow, error: findErr } = await db
        .from("products")
        .select(PRODUCT_ADMIN_SELECT)
        .eq("id", id)
        .maybeSingle();

      if (findErr || !oldRow) {
        return { ok: false, message: "Không tìm thấy sản phẩm cần cập nhật." };
      }

      const oldSpecs =
        oldRow.product_specs &&
        typeof oldRow.product_specs === "object" &&
        !Array.isArray(oldRow.product_specs)
          ? (oldRow.product_specs as Record<string, unknown>)
          : {};
      if (typeof oldSpecs.template_version === "string" && !syncedSpecs.template_version) {
        syncedSpecs.template_version = oldSpecs.template_version;
      }
      if (typeof oldSpecs.group_title === "string" && !syncedSpecs.group_title) {
        syncedSpecs.group_title = oldSpecs.group_title;
      }
      fields.product_specs = syncedSpecs as unknown as Json;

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

      if (updateRes.error || !updateRes.data) {
        if (updateRes.error?.code === "23505") {
          return {
            ok: false,
            message: "Slug hoặc mã số sản phẩm đã tồn tại. Vui lòng chọn giá trị khác.",
          };
        }
        return {
          ok: false,
          message: updateRes.error
            ? mapRpcErrorToVietnamese(updateRes.error)
            : "Không thể cập nhật sản phẩm.",
        };
      }

      const updated = updateRes.data;
      const { oldDiff, newDiff } = computeAuditJsonDiff(
        oldRow as unknown as Record<string, unknown>,
        updated as unknown as Record<string, unknown>
      );
      await writeAdminAuditLog(adminSyncDb, {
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
        ["products"]
      );

      await syncVariantGroupMetadata(adminSyncDb, [
        oldRow.variant_group,
        updated.variant_group,
      ]);

      revalidateCatalogAndAdmin([oldRow.slug, updated.slug]);
      return {
        ok: true,
        message: "Đã cập nhật sản phẩm thành công.",
        productId: updated.id,
      };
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

    if (insertRes.error || !insertRes.data) {
      if (insertRes.error?.code === "23505") {
        return {
          ok: false,
          message: "Slug hoặc mã số sản phẩm đã tồn tại. Vui lòng chọn giá trị khác.",
        };
      }
      return {
        ok: false,
        message: insertRes.error
          ? mapRpcErrorToVietnamese(insertRes.error)
          : "Không thể tạo sản phẩm mới.",
      };
    }

    const inserted = insertRes.data;
    await writeAdminAuditLog(adminSyncDb, {
      actorId: ctx.userId,
      action: "admin_create_product",
      targetType: "product",
      targetId: inserted.id,
      oldData: null,
      newData: inserted as unknown as Json,
    });

    await syncVariantGroupMetadata(adminSyncDb, [inserted.variant_group]);
    revalidateCatalogAndAdmin([inserted.slug]);

    return {
      ok: true,
      message: "Đã tạo sản phẩm mới thành công.",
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
    const ctx = await requireOwnerAdmin();
    const validId = z.string().uuid("Mã sản phẩm không hợp lệ.").safeParse(productId);
    if (!validId.success) {
      return {
        ok: false,
        message: validId.error.issues[0]?.message ?? "Mã sản phẩm không hợp lệ.",
      };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    let oldRes = await supabase
      .from("products")
      .select(PRODUCT_ADMIN_SELECT)
      .eq("id", validId.data)
      .maybeSingle();

    if (oldRes.error && isMissingProductColumnError(oldRes.error, "key_pool_id")) {
      oldRes = await supabase
        .from("products")
        .select(PRODUCT_ADMIN_SELECT_NO_KEY_POOL as unknown as typeof PRODUCT_ADMIN_SELECT)
        .eq("id", validId.data)
        .maybeSingle();
    }
    if (oldRes.error) {
      oldRes = await supabase
        .from("products")
        .select(LEGACY_PRODUCT_ADMIN_SELECT as unknown as typeof PRODUCT_ADMIN_SELECT)
        .eq("id", validId.data)
        .maybeSingle();
    }
    const oldRow = oldRes.data;

    if (!oldRow) {
      return { ok: false, message: "Không tìm thấy sản phẩm." };
    }

    const { error } = await supabase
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

    await writeAdminAuditLog(supabase, {
      actorId: ctx.userId,
      action: "admin_delete_product",
      targetType: "product",
      targetId: validId.data,
      oldData: oldRow as unknown as Json,
      newData: null,
    });

    const oldGallery = Array.isArray(oldRow.gallery_urls)
      ? oldRow.gallery_urls.filter((u): u is string => typeof u === "string")
      : [];
    await removeReplacedPublicMediaUrls(
      [oldRow.thumbnail_url, ...oldGallery],
      [],
      ["products"]
    );

    const adminSyncDb = tryCreateAdminClient() ?? supabase;
    await syncVariantGroupMetadata(adminSyncDb, [oldRow.variant_group]);

    revalidateCatalogAndAdmin([oldRow.slug]);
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
    const ctx = await requireOwnerAdmin();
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
      return { ok: false, message: mapRpcErrorToVietnamese(insertErr) };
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

    revalidateCatalogAndAdmin();
    return {
      ok: true,
      message: `Đã tạo nhanh ${insertedCount} danh mục Game chuẩn mới (${insertedList.map((c) => c.name).join(", ")}).`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi tạo nhanh danh mục Game." };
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
    const ctx = await requireOwnerAdmin();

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
      .select("id, slug, thumbnail_url, gallery_urls")
      .in("slug", targetSlugs);

    if (fetchErr) {
      return {
        ok: false,
        message: "Không thể kiểm tra danh sách gói mẫu hiện có.",
      };
    }

    const existingRowBySlug = new Map<
      string,
      { id: string; thumbnail_url: string | null; gallery_urls: string[] }
    >();
    for (const row of existingRows ?? []) {
      const parsedGallery = Array.isArray(row.gallery_urls)
        ? row.gallery_urls.filter(
            (u): u is string => typeof u === "string" && u.trim().length > 0
          )
        : [];
      existingRowBySlug.set(String(row.slug).toLowerCase(), {
        id: row.id,
        thumbnail_url:
          typeof row.thumbnail_url === "string" ? row.thumbnail_url : null,
        gallery_urls: parsedGallery,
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
        gallery_urls: [...pkg.galleryUrls] as unknown as Json,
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
        return { ok: false, message: mapRpcErrorToVietnamese(insErr) };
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
              gallery_urls: templateGallery,
              thumbnail_url: templateThumb,
              ...resetPayload
            } = toPayload(pkg);
            const hasCustomAdminThumb =
              Boolean(existing.thumbnail_url?.trim()) &&
              !existing.thumbnail_url!.trim().startsWith("/images/catalog/");
            const hasCustomAdminGallery = existing.gallery_urls.some(
              (url) => !url.trim().startsWith("/images/catalog/")
            );
            return db
              .from("products")
              .update({
                ...resetPayload,
                ...(hasCustomAdminThumb ? {} : { thumbnail_url: templateThumb }),
                ...(hasCustomAdminGallery ? {} : { gallery_urls: templateGallery }),
              })
              .eq("id", existing.id);
          })
        );
        const firstErr = results.find((r) => r.error)?.error;
        if (firstErr) {
          return { ok: false, message: mapRpcErrorToVietnamese(firstErr) };
        }
        updated += batch.length;
      }
    } else {
      skipped = existingTargets.length;
    }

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

    await syncVariantGroupMetadata(
      db,
      targetPackages.map((p) => p.variantGroup)
    );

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

    revalidateCatalogAndAdmin();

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
    const ctx = await requireOwnerAdmin();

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

    revalidateCatalogAndAdmin();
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
    const ctx = await requireOwnerAdmin();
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

      revalidateCatalogAndAdmin();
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

    revalidateCatalogAndAdmin();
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
    const ctx = await requireOwnerAdmin();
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

    revalidateCatalogAndAdmin();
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
    const ctx = await requireOwnerAdmin();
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
      return { ok: false, message: "Không tìm thấy danh mục cần xóa." };
    }

    const { error } = await supabase
      .from("categories")
      .delete()
      .eq("id", validId.data);

    if (error) {
      if (error.code === "23503") {
        return {
          ok: false,
          message:
            "Không thể xóa danh mục đang chứa sản phẩm. Hãy chuyển sản phẩm sang danh mục khác trước.",
        };
      }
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

    revalidateCatalogAndAdmin();
    return { ok: true, message: "Đã xóa danh mục thành công." };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi xóa danh mục." };
  }
}

export async function upsertKeyPoolAction(
  input: KeyPoolUpsertInput
): Promise<AdminProductActionResult> {
  try {
    const ctx = await requireStaff();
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

    const owner = isOwnerAdmin(ctx.profile);
    const { id, name, description, is_active } = parsed.data;

    if (!owner) {
      const policy = await getStaffApprovalPolicy();
      if (!isDomainAutoForStaff(policy, "key_pool")) {
        const queued = await createStaffChangeRequest({
          supabase,
          requesterId: ctx.userId,
          requesterUsername: ctx.username,
          category: "key_pool",
          actionType: id ? "key_pool_update" : "key_pool_create",
          targetType: "key_pool",
          targetId: id ?? null,
          title: id ? `Cập nhật kho key "${name}"` : `Tạo kho key / Acc mới "${name}"`,
          payload: { id: id ?? null, name, description, is_active },
        });
        return {
          ok: queued.ok,
          message: queued.ok
            ? `Đã gửi đề xuất ${id ? "cập nhật" : "tạo"} kho "${name}" lên Admin duyệt.`
            : queued.message,
          queuedForApproval: queued.ok,
        };
      }
    }

    const db = owner ? supabase : (tryCreateAdminClient() ?? supabase);

    if (id) {
      const { data: oldRow } = await db
        .from("key_pools")
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (!oldRow) {
        return { ok: false, message: mapRpcErrorToVietnamese("INVALID_KEY_POOL") };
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
        targetType: "product_key",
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

      revalidateCatalogAndAdmin();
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
        owner_id: null,
        created_by: ctx.userId,
      })
      .select("*")
      .single();

    if (error || !inserted) {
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
      targetType: "product_key",
      targetId: inserted.id,
      oldData: null,
      newData: {
        name: inserted.name,
        description: inserted.description,
        is_active: inserted.is_active,
      } as Json,
    });

    revalidateCatalogAndAdmin();
    return {
      ok: true,
      poolId: inserted.id,
      message: `Đã tạo kho key "${inserted.name}". Bạn có thể nạp key/Acc ngay và gắn sản phẩm sau.`,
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
    const ctx = await requireStaff();
    const validId = z.string().uuid("Mã kho key không hợp lệ.").safeParse(poolId);
    if (!validId.success) {
      return { ok: false, message: "Mã kho key không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const owner = isOwnerAdmin(ctx.profile);
    const { data: oldRow } = await supabase
      .from("key_pools")
      .select("*")
      .eq("id", validId.data)
      .maybeSingle();

    if (!oldRow) {
      return { ok: false, message: mapRpcErrorToVietnamese("INVALID_KEY_POOL") };
    }

    if (!owner) {
      const policy = await getStaffApprovalPolicy();
      if (!isDomainAutoForStaff(policy, "key_pool")) {
        const queued = await createStaffChangeRequest({
          supabase,
          requesterId: ctx.userId,
          requesterUsername: ctx.username,
          category: "key_pool",
          actionType: "key_pool_delete",
          targetType: "key_pool",
          targetId: validId.data,
          title: `Xóa kho key "${oldRow.name}"`,
          payload: { poolId: validId.data, name: oldRow.name },
        });
        return {
          ok: queued.ok,
          message: queued.ok
            ? `Đã gửi đề xuất xóa kho "${oldRow.name}" lên Admin duyệt.`
            : queued.message,
          queuedForApproval: queued.ok,
        };
      }
    }

    const db = owner ? supabase : (tryCreateAdminClient() ?? supabase);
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
      targetType: "product_key",
      targetId: validId.data,
      oldData: { name: oldRow.name } as Json,
      newData: null,
    });

    revalidateCatalogAndAdmin();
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
    const ctx = await requireStaff();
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
      return { ok: false, message: "Mỗi lần nhập tối đa 5.000 mục." };
    }

    const poolKeyVaultCheck = validateKeyLinesVaultOwnership(
      batch.validUniqueKeys,
      { userId: ctx.userId }
    );
    if (!poolKeyVaultCheck.ok) {
      return { ok: false, message: poolKeyVaultCheck.error };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    if (!isOwnerAdmin(ctx.profile)) {
      const policy = await getStaffApprovalPolicy();
      if (!isDomainAutoForStaff(policy, "key_pool")) {
        const { data: poolRow } = await supabase
          .from("key_pools")
          .select("name")
          .eq("id", parsed.data.poolId)
          .maybeSingle();
        const poolName = poolRow?.name ?? "Kho tạo sẵn";
        const queued = await createStaffChangeRequest({
          supabase,
          requesterId: ctx.userId,
          requesterUsername: ctx.username,
          category: "key_pool",
          actionType: "key_pool_import",
          targetType: "key_pool",
          targetId: parsed.data.poolId,
          title: `Nạp ${batch.validUniqueKeys.length} key/Acc vào kho "${poolName}"`,
          payload: {
            poolId: parsed.data.poolId,
            poolName,
            keys: batch.validUniqueKeys,
          },
        });
        return {
          ok: queued.ok,
          poolId: parsed.data.poolId,
          queuedForApproval: queued.ok,
          message: queued.ok
            ? `Đã gửi đề xuất nạp ${batch.validUniqueKeys.length} key/Acc vào kho "${poolName}" chờ Admin duyệt.`
            : queued.message,
        };
      }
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

    revalidateCatalogAndAdmin();
    await revalidateProductsLinkedToPool(supabase, parsed.data.poolId);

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
    const ctx = await requireStaff();
    const validId = z.string().uuid("Mã kho key không hợp lệ.").safeParse(poolId);
    if (!validId.success) {
      return { ok: false, message: "Mã kho key không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const owner = isOwnerAdmin(ctx.profile);
    const { data: poolRow } = await supabase
      .from("key_pools")
      .select("id, name")
      .eq("id", validId.data)
      .maybeSingle();

    if (!poolRow) {
      return { ok: false, message: mapRpcErrorToVietnamese("INVALID_KEY_POOL") };
    }

    if (!owner) {
      const policy = await getStaffApprovalPolicy();
      if (!isDomainAutoForStaff(policy, "key_pool")) {
        const queued = await createStaffChangeRequest({
          supabase,
          requesterId: ctx.userId,
          requesterUsername: ctx.username,
          category: "key_pool",
          actionType: "key_pool_clear",
          targetType: "key_pool",
          targetId: validId.data,
          title: `Dọn toàn bộ key chưa bán trong kho "${poolRow.name}"`,
          payload: { poolId: validId.data, poolName: poolRow.name },
        });
        return {
          ok: queued.ok,
          queuedForApproval: queued.ok,
          message: queued.ok
            ? `Đã gửi đề xuất dọn kho "${poolRow.name}" chờ Admin duyệt.`
            : queued.message,
        };
      }
    }

    const db = owner ? supabase : (tryCreateAdminClient() ?? supabase);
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
      targetType: "product_key",
      targetId: validId.data,
      oldData: {
        pool_name: poolRow.name,
        deleted_available_count: deletedCount,
      } as Json,
      newData: null,
    });

    revalidateCatalogAndAdmin();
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
    const ctx = await requireStaff();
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

    const owner = isOwnerAdmin(ctx.profile);
    const { data: prodRow } = await supabase
      .from("products")
      .select("id, name, slug, product_mode, product_specs, key_pool_id")
      .eq("id", parsed.data.productId)
      .maybeSingle();

    if (!prodRow) {
      return { ok: false, message: "Không tìm thấy sản phẩm." };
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
      const { data: poolRow } = await supabase
        .from("key_pools")
        .select("id, name")
        .eq("id", parsed.data.keyPoolId)
        .maybeSingle();
      if (!poolRow) {
        return { ok: false, message: mapRpcErrorToVietnamese("INVALID_KEY_POOL") };
      }
      poolName = poolRow.name;
    }

    if (!owner) {
      const policy = await getStaffApprovalPolicy();
      if (!isDomainAutoForStaff(policy, "key_pool")) {
        const queued = await createStaffChangeRequest({
          supabase,
          requesterId: ctx.userId,
          requesterUsername: ctx.username,
          category: "key_pool",
          actionType: "key_pool_link_product",
          targetType: "product",
          targetId: prodRow.id,
          title: poolName
            ? `Gắn kho "${poolName}" vào sản phẩm "${prodRow.name}"`
            : `Gỡ kho tạo sẵn khỏi sản phẩm "${prodRow.name}"`,
          payload: {
            productId: prodRow.id,
            poolId: parsed.data.keyPoolId,
            poolName,
          },
        });
        return {
          ok: queued.ok,
          queuedForApproval: queued.ok,
          message: queued.ok
            ? "Đã gửi đề xuất gắn/gỡ kho key lên Admin duyệt."
            : queued.message,
        };
      }
    }

    const db = owner ? supabase : (tryCreateAdminClient() ?? supabase);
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

    revalidateCatalogAndAdmin([prodRow.slug]);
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
    const ctx = await requireStaff();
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
      return { ok: false, message: "Mỗi lần nhập tối đa 5.000 mục." };
    }

    const prodKeyVaultCheck = validateKeyLinesVaultOwnership(
      batch.validUniqueKeys,
      { userId: ctx.userId }
    );
    if (!prodKeyVaultCheck.ok) {
      return { ok: false, message: prodKeyVaultCheck.error };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    if (!isOwnerAdmin(ctx.profile)) {
      const policy = await getStaffApprovalPolicy();
      if (!isDomainAutoForStaff(policy, "key_pool")) {
        const { data: prodRow } = await supabase
          .from("products")
          .select("name")
          .eq("id", parsed.data.productId)
          .maybeSingle();
        const prodName = prodRow?.name ?? "Sản phẩm";
        const queued = await createStaffChangeRequest({
          supabase,
          requesterId: ctx.userId,
          requesterUsername: ctx.username,
          category: "key_pool",
          actionType: "product_keys_import",
          targetType: "product",
          targetId: parsed.data.productId,
          title: `Nạp ${batch.validUniqueKeys.length} key/Acc vào "${prodName}"`,
          payload: {
            productId: parsed.data.productId,
            productName: prodName,
            keys: batch.validUniqueKeys,
          },
        });
        return {
          ok: queued.ok,
          queuedForApproval: queued.ok,
          message: queued.ok
            ? `Đã gửi đề xuất nạp ${batch.validUniqueKeys.length} key/Acc vào "${prodName}" chờ Admin duyệt.`
            : queued.message,
        };
      }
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

    revalidateCatalogAndAdmin();
    await revalidateProductSlugById(supabase, parsed.data.productId);
    if (typeof payload.pool_id === "string" && payload.pool_id) {
      await revalidateProductsLinkedToPool(supabase, payload.pool_id);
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
    const ctx = await requireStaff();
    const validId = z.string().uuid("Mã key không hợp lệ.").safeParse(keyId);
    if (!validId.success) {
      return { ok: false, message: "Mã key không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const owner = isOwnerAdmin(ctx.profile);
    const { data: existing } = await supabase
      .from("product_keys")
      .select("id, product_id, pool_id, key_value, status")
      .eq("id", validId.data)
      .maybeSingle();

    if (!existing) {
      return { ok: false, message: "Không tìm thấy license key." };
    }

    if (existing.status !== "available") {
      return {
        ok: false,
        message: "Chỉ có thể xóa license key đang ở trạng thái khả dụng (available).",
      };
    }

    if (!owner) {
      const policy = await getStaffApprovalPolicy();
      if (!isDomainAutoForStaff(policy, "key_pool")) {
        const queued = await createStaffChangeRequest({
          supabase,
          requesterId: ctx.userId,
          requesterUsername: ctx.username,
          category: "key_pool",
          actionType: "product_key_delete",
          targetType: "key_pool",
          targetId: validId.data,
          title: `Xóa 1 key chưa bán (${maskKeyForAudit(existing.key_value)})`,
          payload: { keyId: validId.data },
        });
        return {
          ok: queued.ok,
          queuedForApproval: queued.ok,
          message: queued.ok
            ? "Đã gửi đề xuất xóa key lên Admin duyệt."
            : queued.message,
        };
      }
    }

    const db = owner ? supabase : (tryCreateAdminClient() ?? supabase);
    const { data: deletedRows, error } = await db
      .from("product_keys")
      .delete()
      .eq("id", validId.data)
      .eq("status", "available")
      .select("id");

    if (error || !deletedRows || deletedRows.length !== 1) {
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

    revalidateCatalogAndAdmin();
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
    const ctx = await requireStaff();
    const validId = z.string().uuid("Mã sản phẩm không hợp lệ.").safeParse(productId);
    if (!validId.success) {
      return { ok: false, message: "Mã sản phẩm không hợp lệ." };
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return { ok: false, message: "Chưa cấu hình kết nối Supabase." };
    }

    const owner = isOwnerAdmin(ctx.profile);
    const { data: prodRow } = await supabase
      .from("products")
      .select("id, name, key_pool_id")
      .eq("id", validId.data)
      .maybeSingle();

    if (prodRow?.key_pool_id) {
      return {
        ok: false,
        message:
          "Sản phẩm đang dùng kho key tạo sẵn dùng chung. Hãy chọn đúng kho key đó để dọn key chưa bán.",
      };
    }

    if (!owner) {
      const policy = await getStaffApprovalPolicy();
      if (!isDomainAutoForStaff(policy, "key_pool")) {
        const queued = await createStaffChangeRequest({
          supabase,
          requesterId: ctx.userId,
          requesterUsername: ctx.username,
          category: "key_pool",
          actionType: "product_keys_clear",
          targetType: "product",
          targetId: validId.data,
          title: `Dọn toàn bộ key chưa bán của "${prodRow?.name ?? "Sản phẩm"}"`,
          payload: { productId: validId.data },
        });
        return {
          ok: queued.ok,
          queuedForApproval: queued.ok,
          message: queued.ok
            ? "Đã gửi đề xuất dọn kho key sản phẩm lên Admin duyệt."
            : queued.message,
        };
      }
    }

    const db = owner ? supabase : (tryCreateAdminClient() ?? supabase);
    const {
      data: deletedRows,
      count,
      error,
    } = await db
      .from("product_keys")
      .delete({ count: "exact" })
      .eq("product_id", validId.data)
      .eq("status", "available")
      .is("pool_id", null)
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

    revalidateCatalogAndAdmin();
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
    const ctx = await requireOwnerAdmin();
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

    revalidateCatalogAndAdmin();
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
    const ctx = await requireOwnerAdmin();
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

    revalidateCatalogAndAdmin();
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
    const ctx = await requireStaff();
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

    const owner = isOwnerAdmin(ctx.profile);
    if (!owner && parsed.data.field === "is_featured") {
      return {
        ok: false,
        message: "Chỉ Chủ cửa hàng (Admin) mới có quyền ghim sản phẩm nổi bật.",
      };
    }

    const { data: oldRow } = await supabase
      .from("products")
      .select(PRODUCT_ADMIN_SELECT)
      .eq("id", parsed.data.id)
      .maybeSingle();

    if (!oldRow) {
      return { ok: false, message: "Không tìm thấy sản phẩm." };
    }

    if (!owner) {
      const policy = await getStaffApprovalPolicy();
      if (!isDomainAutoForStaff(policy, "product")) {
        const queued = await createStaffChangeRequest({
          supabase,
          requesterId: ctx.userId,
          requesterUsername: ctx.username,
          category: "product",
          actionType: "product_toggle_flag",
          targetType: "product",
          targetId: oldRow.id,
          title: `Đổi trạng thái "${oldRow.name}" (${parsed.data.field} = ${parsed.data.value ? "Bật" : "Tắt"})`,
          payload: {
            productId: oldRow.id,
            field: parsed.data.field,
            value: parsed.data.value,
          },
        });
        return {
          ok: queued.ok,
          queuedForApproval: queued.ok,
          message: queued.ok
            ? `Đã gửi đề xuất đổi trạng thái "${oldRow.name}" chờ Admin duyệt.`
            : queued.message,
        };
      }
    }

    const db = owner ? supabase : (tryCreateAdminClient() ?? supabase);
    const flagPatch =
      parsed.data.field === "is_visible"
        ? { is_visible: parsed.data.value }
        : parsed.data.field === "is_on_sale"
          ? { is_on_sale: parsed.data.value }
          : { is_featured: parsed.data.value };
    const { data: updated, error: updateErr } = await db
      .from("products")
      .update(flagPatch)
      .eq("id", parsed.data.id)
      .select(PRODUCT_ADMIN_SELECT)
      .single();

    if (updateErr || !updated) {
      return { ok: false, message: "Không thể cập nhật trạng thái sản phẩm." };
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

    await syncVariantGroupMetadata(tryCreateAdminClient() ?? db, [
      updated.variant_group,
    ]);
    revalidateCatalogAndAdmin([updated.slug]);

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

export async function convertAllProductsToManualAction(): Promise<AdminProductActionResult> {
  try {
    const ctx = await requireOwnerAdmin();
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

    revalidateCatalogAndAdmin(legacyRows.map((r) => r.slug));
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

const bulkUpdateProductsSchema = z.object({
  productIds: z
    .array(z.string().uuid("Mã sản phẩm không hợp lệ."))
    .min(1, "Vui lòng chọn ít nhất 1 sản phẩm.")
    .max(50, "Tối đa cập nhật 50 sản phẩm mỗi lần."),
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
    const ctx = await requireOwnerAdmin();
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
        "id, name, slug, price, original_price, flash_sale_price, is_visible, is_on_sale, product_mode, variant_group"
      )
      .in("id", uniqueIds);

    if (fetchErr || !rows || rows.length === 0) {
      return { ok: false, message: "Không tìm thấy sản phẩm nào để cập nhật." };
    }

    const eligibleRows = rows.filter((row) => {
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
        message: "Không có sản phẩm nào phù hợp cho thao tác này.",
      };
    }

    let updatedCount = 0;
    const touchedSlugs: string[] = [];
    const touchedIds: string[] = [];
    const touchedGroups: Array<string | null> = [];

    if (parsed.data.operation === "adjust_price_percent") {
      const pct = parsed.data.percentDelta!;
      for (const row of eligibleRows) {
        const rawNext = Math.round((row.price * (100 + pct)) / 100);
        const roundedNext = Math.min(
          1_000_000_000,
          Math.max(1_000, Math.round(rawNext / 1_000) * 1_000)
        );
        if (roundedNext === row.price) continue;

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

        const { error: uErr } = await db
          .from("products")
          .update(rowPatch)
          .eq("id", row.id);
        if (!uErr) {
          updatedCount += 1;
          touchedSlugs.push(row.slug);
          touchedIds.push(row.id);
          touchedGroups.push(row.variant_group);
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
      touchedGroups.push(...eligibleRows.map((r) => r.variant_group));
    }

    await syncVariantGroupMetadata(db, touchedGroups);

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
      } as Json,
    });

    revalidateCatalogAndAdmin(touchedSlugs);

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
      message: `Đã ${opLabel} thành công cho ${updatedCount} sản phẩm.`,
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
    const ctx = await requireOwnerAdmin();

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

    const uniqueIds = Array.from(new Set(parsed.data.productIds));
    const { data: candidateRows, error: fetchErr } = await supabase
      .from("products")
      .select("id, name, slug, thumbnail_url, gallery_urls, variant_group")
      .in("id", uniqueIds);

    if (fetchErr || !candidateRows || candidateRows.length === 0) {
      return { ok: false, message: "Không tìm thấy sản phẩm nào để xóa." };
    }

    const eligibleIds = candidateRows.map((row) => row.id);
    const orderCheckDb = tryCreateAdminClient() ?? supabase;
    const { data: linkedOrderRows } = await orderCheckDb
      .from("orders")
      .select("product_id")
      .in("product_id", eligibleIds);

    const orderProtectedIds = new Set(
      (linkedOrderRows ?? [])
        .map((r) => r.product_id)
        .filter((pid): pid is string => typeof pid === "string")
    );

    const skippedOrderRows = candidateRows.filter((row) =>
      orderProtectedIds.has(row.id)
    );
    const deletableRows = candidateRows.filter(
      (row) => !orderProtectedIds.has(row.id)
    );

    const deletedRows: typeof candidateRows = [];
    const failedRows: typeof candidateRows = [];

    if (deletableRows.length > 0) {
      const deletableIds = deletableRows.map((row) => row.id);
      const { error: batchDelErr } = await supabase
        .from("products")
        .delete()
        .in("id", deletableIds);

      if (!batchDelErr) {
        deletedRows.push(...deletableRows);
      } else if (batchDelErr.code === "23503") {
        for (const row of deletableRows) {
          const { error: singleErr } = await supabase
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

    await writeAdminAuditLog(supabase, {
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
    await removeReplacedPublicMediaUrls(deletedMediaUrls, [], ["products"]);

    await syncVariantGroupMetadata(
      orderCheckDb,
      deletedRows.map((r) => r.variant_group)
    );
    revalidateCatalogAndAdmin(deletedRows.map((r) => r.slug));

    const parts: string[] = [`Đã xóa ${deletedRows.length} sản phẩm.`];
    if (skippedOrderRows.length > 0) {
      parts.push(
        `Giữ lại ${skippedOrderRows.length} sản phẩm đã có đơn hàng (hãy ẩn hoặc ngừng bán).`
      );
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
    const ctx = await requireStaff();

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

    const owner = isOwnerAdmin(ctx.profile);
    const { data: oldRow, error: findErr } = await supabase
      .from("products")
      .select(
        "id, name, slug, price, original_price, flash_sale_price, stock_limit, product_mode, product_specs, variant_group"
      )
      .eq("id", parsed.data.productId)
      .maybeSingle();

    if (findErr || !oldRow) {
      return { ok: false, message: "Không tìm thấy sản phẩm." };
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
        ? (oldRow.product_specs as Record<string, unknown>)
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

    if (!owner) {
      const policy = await getStaffApprovalPolicy();
      if (!isDomainAutoForStaff(policy, "product")) {
        const queued = await createStaffChangeRequest({
          supabase,
          requesterId: ctx.userId,
          requesterUsername: ctx.username,
          category: "product",
          actionType: "product_quick_update",
          targetType: "product",
          targetId: oldRow.id,
          title: `Sửa giá nhanh "${oldRow.name}": ${oldRow.price.toLocaleString("vi-VN")}₫ → ${parsed.data.price.toLocaleString("vi-VN")}₫`,
          payload: {
            productId: oldRow.id,
            price: parsed.data.price,
            original_price: nextOrig,
            ...(parsed.data.stockLimit !== undefined
              ? { stock_limit: parsed.data.stockLimit }
              : {}),
          },
        });
        return {
          ok: queued.ok,
          queuedForApproval: queued.ok,
          message: queued.ok
            ? `Đã gửi đề xuất đổi giá "${oldRow.name}" lên Admin duyệt.`
            : queued.message,
        };
      }
    }

    const clearFlashSale =
      oldRow.flash_sale_price !== null &&
      oldRow.flash_sale_price >= parsed.data.price;

    const db = owner ? supabase : (tryCreateAdminClient() ?? supabase);
    const { error: updErr } = await db
      .from("products")
      .update({
        price: parsed.data.price,
        original_price: nextOrig,
        ...(clearFlashSale
          ? { flash_sale_price: null, flash_sale_ends_at: null }
          : {}),
        ...(parsed.data.stockLimit !== undefined
          ? { stock_limit: parsed.data.stockLimit }
          : {}),
      })
      .eq("id", oldRow.id);

    if (updErr) {
      return { ok: false, message: "Không thể cập nhật giá bán lúc này." };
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
      } as Json,
    });

    await syncVariantGroupMetadata(tryCreateAdminClient() ?? db, [
      oldRow.variant_group,
    ]);
    revalidateCatalogAndAdmin([oldRow.slug]);

    return {
      ok: true,
      productId: oldRow.id,
      message: `Đã cập nhật nhanh giá "${oldRow.name}" thành ${parsed.data.price.toLocaleString("vi-VN")} ₫.`,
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
    const ctx = await requireOwnerAdmin();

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
    delete baseSpecs.account_code;
    delete baseSpecs.admin_hidden;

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
          cost_price: source.cost_price,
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

    await writeAdminAuditLog(db, {
      actorId: ctx.userId,
      action: "admin_duplicate_product",
      targetType: "product",
      targetId: inserted.id,
      reason: `Nhân bản sản phẩm từ "${source.name}"`,
      oldData: { source_product_id: productId, source_slug: source.slug } as Json,
      newData: { id: inserted.id, name: inserted.name, slug: inserted.slug } as Json,
    });

    await syncVariantGroupMetadata(db, [source.variant_group]);
    revalidateCatalogAndAdmin();

    return {
      ok: true,
      productId: inserted.id,
      message: `Đã nhân bản "${source.name}" ở trạng thái Đang ẩn — bạn có thể sửa giá/tên và bật bán ngay.`,
    };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: "Lỗi hệ thống khi nhân bản sản phẩm." };
  }
}
