"use client";

import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  FileUp,
  FolderTree,
  Gamepad2,
  ImagePlus,
  KeyRound,
  Layers,
  LayoutList,
  Link2,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  TicketPercent,
  Trash2,
  Unlink,
  Wand2,
  XCircle,
  Zap,
} from "lucide-react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState, useTransition } from "react";
import {
  bulkDeleteProductsAction,
  bulkUpdateProductsAction,
  clearAvailablePoolKeysAction,
  clearAvailableProductKeysAction,
  deleteAvailableKeyAction,
  deleteCategoryAction,
  deleteKeyPoolAction,
  deleteProductAction,
  deleteReviewAction,
  duplicateProductAction,
  getAdminProductPrivateFieldsAction,
  importPoolKeysAction,
  importProductKeysAction,
  linkProductKeyPoolAction,
  quickUpdateProductPriceStockAction,
  reorderCategoryAction,
  seedDefaultGameCategoriesAction,
  syncBloxFruitsTemplatePackAction,
  toggleBloxFruitsTemplateGroupAction,
  toggleProductQuickFlagAction,
  toggleReviewVisibilityAction,
  upsertCategoryAction,
  upsertKeyPoolAction,
  upsertProductAction,
} from "@/app/admin/products/actions";
import type { AdminKeyPoolSummary } from "@/lib/admin/key-pools-loader";
import {
  deleteAdminDraftDeliveryAssetsAction,
  uploadAdminDeliveryAssetAction,
} from "@/app/admin/upload-delivery-action";
import { createAdminPublicMediaSignedUploadAction } from "@/app/admin/upload-public-media-action";
import { AdminDialog } from "@/components/admin/AdminDialog";
import { AdminFeedbackBanner } from "@/components/admin/AdminFeedbackBanner";
import { AdminReadOnlyBanner } from "@/components/admin/AdminReadOnlyBanner";
import { ProductCatalogSummaryBar } from "@/components/admin/ProductCatalogSummaryBar";
import type { ProductPreviewData } from "@/components/admin/ProductLivePreview";
import type { StaffApprovalPolicy } from "@/lib/validation/settings";

const LazyBloxFruitsTemplateModal = dynamic(
  () =>
    import("@/components/admin/BloxFruitsTemplateModal").then(
      (m) => m.BloxFruitsTemplateModal
    ),
  { ssr: false }
);

const LazyProductLivePreview = dynamic(
  () =>
    import("@/components/admin/ProductLivePreview").then(
      (m) => m.ProductLivePreview
    ),
  { ssr: false }
);
import { PaginationBar } from "@/components/shared/PaginationBar";
import {
  classifyProductStockHealth,
  type ProductCatalogSummary,
} from "@/lib/admin/product-analytics";
import {
  BLOX_FRUITS_ALL_PACKAGES,
  BLOX_FRUITS_BASE_ACCOUNT_FIELDS,
  BLOX_FRUITS_CATEGORY_SLUG,
  BLOX_FRUITS_CHEST_FRUIT_FIELDS,
  BLOX_FRUITS_GIFT_UID_FIELDS,
  BLOX_FRUITS_MASTERY_FIELDS,
  BLOX_FRUITS_RACE_FIELDS,
  BLOX_FRUITS_RAID_FIELDS,
  BLOX_FRUITS_ROBUX_120H_FIELDS,
  type BloxFruitsGroupInstalledStatus,
} from "@/lib/game/blox-fruits-catalog";
import {
  ADMIN_GAME_PRODUCT_PRESETS,
  extractAccountCode,
  GAME_SERVICE_TYPE_META,
  GAME_SERVICE_TYPE_VALUES,
  generateRandomAccountCode,
  normalizeAccountCode,
  resolveEffectiveGameServiceType,
  type AdminGameProductPreset,
} from "@/lib/game/presets";
import { isSensitiveServiceField } from "@/lib/validation/service-inputs";
import type {
  Category,
  DownloadVisibility,
  GameServiceType,
  OperationalStatus,
  ProductCustomSpecItem,
  ProductKey,
  ProductMode,
  ProductPublic,
  Review,
  ServiceFieldConfig,
  VolumeTierConfig,
} from "@/lib/supabase/types";
import { uploadFileViaSignedToken } from "@/lib/supabase/browser-signed-upload";
import { getPublicSupabaseEnv } from "@/lib/supabase/url";
import { analyzeRawKeyBatch } from "@/lib/utils/admin-tools";
import { optimizeImageForUpload } from "@/lib/utils/client-image";
import { parseServiceFields, parseVolumeTiers } from "@/lib/utils/credential-format";
import {
  encodeStructuredDeliveryPayload,
  formatFileLineToken,
  isSafeDeliveryAssetUrl,
  parseStructuredDeliveryPayload,
} from "@/lib/utils/delivery-payload";
import { compressImageForUpload } from "@/lib/utils/image-compression";
import { DEFAULT_PAGE_SIZE } from "@/lib/utils/pagination";
import {
  getRemainingStockLimit,
  isFixedAutoProduct,
  parseProductSpecs,
  resolveConfiguredProductSpecs,
} from "@/lib/utils/product-media";
import {
  measureStructuredDeliveryBudget,
  validateProductImageFile,
} from "@/lib/constants/admin-upload";

export type ProductsAdminTab = "products" | "categories" | "keys" | "reviews";
export type { AdminKeyPoolSummary };

export interface AdminKeyListItem extends ProductKey {
  productName: string;
  poolName?: string | null;
}

export interface AdminReviewListItem extends Review {
  productName: string;
  productSlug: string;
  reviewerEmail: string;
}

export interface AdminVariantGroupOption {
  group: string;
  label: string;
  packageCount: number;
  minPrice: number;
  parentId: string;
  parentName: string;
  categoryId: string | null;
  productMode: string;
  thumbnailUrl: string | null;
  galleryUrls: string[];
  slaHours: number | null;
  slaLabel: string | null;
  serviceFields: unknown;
}

interface ProductsAdminClientProps {
  activeTab: ProductsAdminTab;
  searchQuery: string;
  modeFilter?: string;
  categoryFilter?: string;
  gridFilter?: string;
  sortFilter?: string;
  selectedProductId: string;
  selectedPoolId?: string;
  keyStatusFilter?: string;
  currentPage: number;
  totalPages: number;
  totalItems: number;
  isOwnerAdmin?: boolean;
  staffApprovalPolicy?: StaffApprovalPolicy;
  variantGroupOptions?: AdminVariantGroupOption[];
  catalogSummary?: ProductCatalogSummary;
  bloxFruitsTemplateStatuses?: Record<string, BloxFruitsGroupInstalledStatus>;
  basePath?: string;
  couponsHref?: string;
  permissions: {
    canProducts: boolean;
    canKeys: boolean;
    canReviews: boolean;
  };
  categories: Category[];
  allCategories: Category[];
  categoryProductCounts?: Record<string, number>;
  products: ProductPublic[];
  productOptions: {
    id: string;
    name: string;
    product_mode?: ProductMode;
    is_fixed_auto?: boolean;
  }[];
  keyPools?: AdminKeyPoolSummary[];
  productPoolMap?: Record<string, string | null>;
  keys: AdminKeyListItem[];
  reviews: AdminReviewListItem[];
}

interface ProductFormState {
  id?: string;
  original_product_mode?: ProductMode;
  category_id: string;
  name: string;
  slug: string;
  short_description: string;
  description: string;
  product_mode: ProductMode;
  auto_delivery_kind: "key_pool" | "fixed";
  key_pool_id: string;
  bypass_url: string;
  free_instruction: string;
  free_direct_code: string;
  allow_preorder: boolean;
  stock_limit: string;
  fixed_auto_content: string;
  fixed_auto_images: string[];
  fixed_auto_files: Array<{ url: string; name: string }>;
  operational_status: OperationalStatus;
  version_label: string;
  download_url: string;
  download_visibility: DownloadVisibility;
  warranty_label: string;
  pre_purchase_note: string;
  variant_group: string;
  variant_label: string;
  variant_sort_order: string;
  hide_from_store_grid: boolean;
  service_fields: ServiceFieldConfig[];
  sla_hours: string;
  sla_label: string;
  volume_tiers: VolumeTierConfig[];
  flash_sale_price: string;
  flash_sale_ends_at: string;
  low_stock_threshold: string;
  cost_price: string;
  product_specs: {
    preview_video_url: string;
    hwid_lock: boolean;
    require_hwid: boolean;
    game_service_type: GameServiceType;
    account_code: string;
    service_prerequisite: string;
    custom_specs: ProductCustomSpecItem[];
  };
  price: string;
  original_price: string;
  thumbnail_url: string;
  gallery_urls: string[];
  badge_text: string;
  is_featured: boolean;
  is_visible: boolean;
  is_on_sale: boolean;
  sort_order: string;
  rawInitialKeys: string;
  existingAvailableKeys?: number;
}

interface CategoryFormState {
  id?: string;
  name: string;
  slug: string;
  description: string;
  sort_order: string;
  is_visible: boolean;
}

function toKebabSlug(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function toSnakeFieldId(raw: string, fallbackIdx: number): string {
  const cleaned = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
  return cleaned || `field_${fallbackIdx + 1}`;
}

function deduplicateServiceFields(
  fields: readonly ServiceFieldConfig[]
): ServiceFieldConfig[] {
  const usedIds = new Set<string>();
  return fields.map((f, idx) => {
    const rawId = (f.id ?? "").trim();
    const keepExisting =
      /^[a-z0-9_]{1,40}$/i.test(rawId) && !/^field_\d+$/i.test(rawId);
    const baseId = keepExisting
      ? rawId.toLowerCase()
      : toSnakeFieldId(f.label || rawId, idx);
    let candidate = baseId;
    let suffix = 2;
    while (usedIds.has(candidate)) {
      const suffixStr = `_${suffix}`;
      candidate = `${baseId.slice(0, 40 - suffixStr.length)}${suffixStr}`;
      suffix += 1;
    }
    usedIds.add(candidate);
    return {
      id: candidate,
      label: f.label.trim() || `Thông tin ${idx + 1}`,
      placeholder: (f.placeholder ?? "").trim(),
      required: f.required !== false,
    };
  });
}

function resolveAccountPrefixForCategory(categorySlug: string | undefined): string {
  const slug = (categorySlug ?? "").toLowerCase();
  if (slug.includes("roblox") || slug.includes("blox")) return "BF";
  if (slug.includes("lien-quan")) return "LQ";
  if (slug.includes("free-fire")) return "FF";
  return "ACC";
}

function parseGalleryArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function isProductHwidLockEnabledClient(productSpecs: unknown): boolean {
  if (
    !productSpecs ||
    typeof productSpecs !== "object" ||
    Array.isArray(productSpecs)
  ) {
    return false;
  }
  const rec = productSpecs as Record<string, unknown>;
  if (rec.hwid_lock === true || rec.require_hwid === true) {
    return true;
  }
  if (rec.hwid_lock === false) {
    return false;
  }
  const rawDeviceLimit =
    typeof rec.device_limit === "string"
      ? rec.device_limit.trim()
      : typeof rec.device_limit === "number"
        ? String(rec.device_limit)
        : "";
  if (!rawDeviceLimit) return false;
  if (rawDeviceLimit === "1") return true;
  return /^(?:1|một|mot)\s*(?:thiết bị|thiet bi|pc|máy|may|device|hwid)(?=$|[^\p{L}\p{N}_])/iu.test(
    rawDeviceLimit
  );
}

function createEmptyProductForm(defaultCategoryId: string): ProductFormState {
  return {
    category_id: defaultCategoryId,
    name: "",
    slug: "",
    short_description: "",
    description: "",
    product_mode: "paid_manual",
    auto_delivery_kind: "key_pool",
    key_pool_id: "",
    bypass_url: "",
    free_instruction: "",
    free_direct_code: "",
    allow_preorder: false,
    stock_limit: "",
    fixed_auto_content: "",
    fixed_auto_images: [],
    fixed_auto_files: [],
    operational_status: "working",
    version_label: "",
    download_url: "",
    download_visibility: "buyers_only",
    warranty_label: "",
    pre_purchase_note:
      "Không đăng nhập vào game trong lúc đơn đang ở trạng thái Đang xử lý. Sau khi nhận ảnh bàn giao tại mục Đơn hàng, hãy đổi mật khẩu ngay.",
    variant_group: "",
    variant_label: "",
    variant_sort_order: "0",
    hide_from_store_grid: false,
    service_fields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS.map((f) => ({ ...f })),
    sla_hours: "12",
    sla_label: "2 – 12 giờ",
    volume_tiers: [],
    flash_sale_price: "",
    flash_sale_ends_at: "",
    low_stock_threshold: "3",
    cost_price: "0",
    product_specs: {
      preview_video_url: "",
      hwid_lock: false,
      require_hwid: false,
      game_service_type: "boosting",
      account_code: "",
      service_prerequisite: "Tài khoản mở khóa Sea yêu cầu · Đã tạo Mã dự phòng nếu bật 2FA",
      custom_specs: [
        { label: "Hình thức", value: "Cày tay an toàn · Giữ nguyên kho đồ" },
        { label: "Bàn giao", value: "Gửi ảnh chụp kết quả tại Hóa đơn" },
      ],
    },
    price: "",
    original_price: "",
    thumbnail_url: "",
    gallery_urls: [],
    badge_text: "",
    is_featured: false,
    is_visible: true,
    is_on_sale: true,
    sort_order: "0",
    rawInitialKeys: "",
  };
}

const EMPTY_CATEGORY_FORM: CategoryFormState = {
  name: "",
  slug: "",
  description: "",
  sort_order: "0",
  is_visible: true,
};

const ORDER_SETUP_MODES: readonly {
  value: "paid_auto" | "paid_manual";
  title: string;
  desc: string;
  icon: typeof Zap;
}[] = [
  {
    value: "paid_auto",
    title: "Hàng tự động",
    desc: "Khách mua tự trừ tiền & nhận ngay (kho tự động hoặc link cố định).",
    icon: Zap,
  },
  {
    value: "paid_manual",
    title: "Hàng thủ công",
    desc: "Khách đặt kèm thông tin (nếu có), Admin xử lý & bàn giao chữ/ảnh/tệp.",
    icon: ShieldCheck,
  },
];

function toDateTimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const vn = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  return vn.toISOString().slice(0, 16);
}

function fromDateTimeLocalValue(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return `${trimmed}:00+07:00`;
  }
  return trimmed;
}

function maskKeyForTable(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 6) return "••••••••";
  return `••••••••••••${trimmed.slice(-4)}`;
}

const PRODUCT_MODE_BADGE: Record<
  ProductMode,
  { label: string; className: string }
> = {
  paid_auto: {
    label: "Hàng tự động",
    className: "border-blue-200 bg-blue-50 text-[#1447E6]",
  },
  paid_manual: {
    label: "Hàng thủ công",
    className: "border-amber-200 bg-amber-500/15 text-amber-800",
  },
  service: {
    label: "Hàng thủ công",
    className: "border-amber-200 bg-amber-500/15 text-amber-800",
  },
  free_link: {
    label: "Miễn phí",
    className: "border-sky-200 bg-cyan-500/15 text-sky-700",
  },
  free_direct: {
    label: "Miễn phí",
    className: "border-emerald-200 bg-emerald-500/15 text-emerald-700",
  },
};

export function ProductsAdminClient({
  activeTab,
  searchQuery,
  modeFilter = "",
  categoryFilter = "",
  gridFilter = "",
  sortFilter = "default",
  selectedProductId,
  selectedPoolId = "",
  keyStatusFilter = "",
  currentPage,
  totalPages,
  totalItems,
  isOwnerAdmin = false,
  staffApprovalPolicy,
  variantGroupOptions = [],
  catalogSummary,
  bloxFruitsTemplateStatuses = {},
  basePath = "/admin/products",
  couponsHref = "/admin/coupons",
  permissions,
  categories,
  allCategories,
  categoryProductCounts = {},
  products,
  productOptions,
  keyPools = [],
  productPoolMap = {},
  keys,
  reviews,
}: ProductsAdminClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [searchInput, setSearchInput] = useState(searchQuery);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [productsViewMode, setProductsViewMode] = useState<"flat" | "grouped">("flat");
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [creatingNewVariantGroup, setCreatingNewVariantGroup] = useState(false);

  // Confirm inline delete states (2-step safety without intrusive browser popups)
  const [confirmDeleteProductId, setConfirmDeleteProductId] = useState<string | null>(null);
  const [confirmDeleteKeyId, setConfirmDeleteKeyId] = useState<string | null>(null);
  const [confirmDeleteCategoryId, setConfirmDeleteCategoryId] = useState<string | null>(null);
  const [confirmDeleteReviewId, setConfirmDeleteReviewId] = useState<string | null>(null);
  const [confirmClearKeys, setConfirmClearKeys] = useState(false);
  const [revealedKeyIds, setRevealedKeyIds] = useState<Record<string, boolean>>({});

  // Bulk product selection + inline quick price editor
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [bulkPercentDraft, setBulkPercentDraft] = useState("");
  const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);
  const [quickPriceTargetId, setQuickPriceTargetId] = useState<string | null>(null);
  const [quickPriceDraft, setQuickPriceDraft] = useState("");

  // Add/Edit Product Modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [bfTemplateModalOpen, setBfTemplateModalOpen] = useState(false);
  const [advancedSpecsOpen, setAdvancedSpecsOpen] = useState(false);
  const [productModalTab, setProductModalTab] = useState<"edit" | "preview">("edit");
  const [previewTarget, setPreviewTarget] = useState<ProductPublic | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [galleryUrlInput, setGalleryUrlInput] = useState("");
  const [fixedImageLinkInput, setFixedImageLinkInput] = useState("");
  const [fixedFileNameInput, setFixedFileNameInput] = useState("");
  const [fixedFileUrlInput, setFixedFileUrlInput] = useState("");
  const [uploadingFixedAsset, setUploadingFixedAsset] = useState(false);
  const [uploadingKeyAsset, setUploadingKeyAsset] = useState(false);
  const [draftVaultUrls, setDraftVaultUrls] = useState<string[]>([]);
  const [privatePreviewUrls, setPrivatePreviewUrls] = useState<Record<string, string>>({});
  const [productForm, setProductForm] = useState<ProductFormState>(() =>
    createEmptyProductForm(allCategories[0]?.id ?? "")
  );

  // Quick Key Vault Modal (from row "Nạp Key")
  const [quickKeyTarget, setQuickKeyTarget] = useState<ProductPublic | null>(null);
  const [quickRawKeys, setQuickRawKeys] = useState("");

  // Category Modal
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [categoryForm, setCategoryForm] = useState<CategoryFormState>(EMPTY_CATEGORY_FORM);

  // Keys Tab Import & Standalone Pool State
  const [poolCreateOpen, setPoolCreateOpen] = useState(false);
  const [newPoolName, setNewPoolName] = useState("");
  const [newPoolDesc, setNewPoolDesc] = useState("");
  const [confirmDeletePoolId, setConfirmDeletePoolId] = useState<string | null>(null);
  const [editingPoolId, setEditingPoolId] = useState<string | null>(null);
  const [editPoolName, setEditPoolName] = useState("");
  const [editPoolDesc, setEditPoolDesc] = useState("");

  const poolNameMap = useMemo(
    () => new Map(keyPools.map((pool) => [pool.id, pool.name])),
    [keyPools]
  );

  const autoProductOptions = useMemo(
    () =>
      productOptions.filter(
        (opt) =>
          (opt.product_mode ?? "paid_auto") === "paid_auto" &&
          !opt.is_fixed_auto
      ),
    [productOptions]
  );
  const [importTargetValue, setImportTargetValue] = useState(() => {
    if (selectedPoolId && keyPools.some((pool) => pool.id === selectedPoolId)) {
      return `pool:${selectedPoolId}`;
    }
    if (
      selectedProductId &&
      autoProductOptions.some((opt) => opt.id === selectedProductId)
    ) {
      return `product:${selectedProductId}`;
    }
    if (keyPools[0]?.id) {
      return `pool:${keyPools[0].id}`;
    }
    return autoProductOptions[0]?.id ? `product:${autoProductOptions[0].id}` : "";
  });
  const [rawKeysText, setRawKeysText] = useState("");

  const categoryNameMap = useMemo(
    () => new Map(allCategories.map((c) => [c.id, c.name])),
    [allCategories]
  );

  const keyStats = useMemo(() => analyzeRawKeyBatch(rawKeysText), [rawKeysText]);
  const quickKeyStats = useMemo(() => analyzeRawKeyBatch(quickRawKeys), [quickRawKeys]);

  const pushFilters = (overrides?: {
    tab?: ProductsAdminTab;
    q?: string;
    mode?: string;
    category?: string;
    grid?: string;
    sort?: string;
    productId?: string;
    poolId?: string;
    keyStatus?: string;
  }) => {
    const params = new URLSearchParams();
    const tabVal = overrides?.tab ?? activeTab;
    const qVal = (overrides?.q ?? searchInput).trim();
    const modeVal = overrides?.mode ?? modeFilter;
    const categoryVal = overrides?.category ?? categoryFilter;
    const gridVal = overrides?.grid ?? gridFilter;
    const sortVal = overrides?.sort ?? sortFilter;
    const prodVal = overrides?.productId ?? selectedProductId;
    const poolVal = overrides?.poolId ?? selectedPoolId;
    const keyStatusVal = overrides?.keyStatus ?? keyStatusFilter;

    params.set("tab", tabVal);
    if (qVal) params.set("q", qVal);
    if (tabVal === "products" && modeVal) params.set("mode", modeVal);
    if (tabVal === "products" && categoryVal) params.set("category", categoryVal);
    if (tabVal === "products" && gridVal) params.set("grid", gridVal);
    if (tabVal === "products" && sortVal && sortVal !== "default") {
      params.set("sort", sortVal);
    }
    if (tabVal === "keys" && poolVal) params.set("poolId", poolVal);
    else if (tabVal === "keys" && prodVal) params.set("productId", prodVal);
    if (tabVal === "keys" && keyStatusVal) params.set("keyStatus", keyStatusVal);

    startTransition(() => {
      router.push(`${basePath}?${params.toString()}`, { scroll: false });
    });
  };

  const selectedProductIdSet = useMemo(
    () => new Set(selectedProductIds),
    [selectedProductIds]
  );

  const selectedProducts = useMemo(
    () => products.filter((p) => selectedProductIdSet.has(p.id)),
    [products, selectedProductIdSet]
  );

  const selectedActiveIds = useMemo(
    () => selectedProducts.map((p) => p.id),
    [selectedProducts]
  );

  const toggleProductSelection = (id: string) => {
    setSelectedProductIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleAllProductsOnPage = () => {
    if (
      products.length > 0 &&
      products.every((p) => selectedProductIdSet.has(p.id))
    ) {
      setSelectedProductIds([]);
    } else {
      setSelectedProductIds(products.map((p) => p.id));
    }
  };

  const handleBulkProductOp = (
    operation:
      | "show"
      | "hide"
      | "enable_sale"
      | "pause_sale"
      | "adjust_price_percent",
    percentDelta?: number
  ) => {
    if (selectedActiveIds.length === 0) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await bulkUpdateProductsAction({
        productIds: selectedActiveIds,
        operation,
        percentDelta,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setSelectedProductIds([]);
        setBulkPercentDraft("");
        router.refresh();
      }
    });
  };

  const handleConfirmBulkDeleteProducts = () => {
    if (selectedActiveIds.length === 0) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await bulkDeleteProductsAction({
        productIds: selectedActiveIds,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      setBulkDeleteDialogOpen(false);
      if (res.ok) {
        setSelectedProductIds([]);
        setConfirmDeleteProductId(null);
        router.refresh();
      }
    });
  };

  const handleSaveQuickPrice = (product: ProductPublic) => {
    const parsedPrice = Number.parseInt(
      quickPriceDraft.replace(/[^\d]/g, ""),
      10
    );
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setFeedback({ type: "error", text: "Giá bán không hợp lệ." });
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await quickUpdateProductPriceStockAction({
        productId: product.id,
        price: parsedPrice,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setQuickPriceTargetId(null);
        setQuickPriceDraft("");
        router.refresh();
      }
    });
  };

  const handleDuplicateProduct = (productId: string) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await duplicateProductAction(productId);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  const [loadingPrivateFields, setLoadingPrivateFields] = useState(false);
  const [privateFieldsError, setPrivateFieldsError] = useState<string | null>(null);

  const loadPrivateFieldsForProduct = useCallback(
    async (
      productId: string,
      matchGuard: (prev: ProductFormState) => boolean
    ) => {
      setLoadingPrivateFields(true);
      setPrivateFieldsError(null);
      try {
        const res = await getAdminProductPrivateFieldsAction(productId);
        if (!res.ok) {
          setPrivateFieldsError(
            res.message ??
              "Không thể tải dữ liệu bảo mật (giá vốn / nội dung cố định). Đã khóa nút Lưu để tránh mất dữ liệu."
          );
          return;
        }
        const rawFixedNote = res.free_public_code ?? "";
        const parsedFixed = parseStructuredDeliveryPayload(rawFixedNote);
        setPrivatePreviewUrls((prev) => ({ ...prev, ...res.previewUrls }));
        setProductForm((prev) =>
          matchGuard(prev)
            ? {
                ...prev,
                download_url: res.download_url || prev.download_url,
                free_direct_code: rawFixedNote,
                fixed_auto_content: parsedFixed.text,
                fixed_auto_images: parsedFixed.images,
                fixed_auto_files: parsedFixed.files,
                cost_price: String(res.cost_price ?? 0),
              }
            : prev
        );
      } catch {
        setPrivateFieldsError(
          "Lỗi mạng khi tải dữ liệu bảo mật của sản phẩm. Vui lòng bấm Thử tải lại trước khi lưu."
        );
      } finally {
        setLoadingPrivateFields(false);
      }
    },
    []
  );

  const cleanupDraftVaultAssets = useCallback((urls: string[]) => {
    if (urls.length === 0) return;
    void deleteAdminDraftDeliveryAssetsAction(urls);
  }, []);

  const closeProductModalWithCleanup = useCallback(() => {
    cleanupDraftVaultAssets(draftVaultUrls);
    setDraftVaultUrls([]);
    setPrivateFieldsError(null);
    setFeedback((prev) => (prev?.type === "error" ? null : prev));
    setProductModalOpen(false);
  }, [cleanupDraftVaultAssets, draftVaultUrls]);

  const closeQuickKeyModalWithCleanup = useCallback(() => {
    cleanupDraftVaultAssets(draftVaultUrls);
    setDraftVaultUrls([]);
    setQuickKeyTarget(null);
    setFeedback((prev) => (prev?.type === "error" ? null : prev));
  }, [cleanupDraftVaultAssets, draftVaultUrls]);

  const openCreateProduct = () => {
    setFeedback(null);
    setProductModalTab("edit");
    setLoadingPrivateFields(false);
    setPrivateFieldsError(null);
    setDraftVaultUrls([]);
    setPrivatePreviewUrls({});
    setSlugTouched(false);
    setCreatingNewVariantGroup(false);
    setGalleryUrlInput("");
    setFixedImageLinkInput("");
    setFixedFileNameInput("");
    setFixedFileUrlInput("");
    const defaultBfCategory =
      allCategories.find((c) => c.slug === BLOX_FRUITS_CATEGORY_SLUG)?.id ??
      allCategories[0]?.id ??
      "";
    setProductForm(createEmptyProductForm(defaultBfCategory));
    setProductModalOpen(true);
  };

  const openAddMiniPackageForGroup = (groupOpt: AdminVariantGroupOption) => {
    setFeedback(null);
    setProductModalTab("edit");
    setLoadingPrivateFields(false);
    setPrivateFieldsError(null);
    setDraftVaultUrls([]);
    setPrivatePreviewUrls({});
    setSlugTouched(false);
    setCreatingNewVariantGroup(false);
    setGalleryUrlInput("");
    setFixedImageLinkInput("");
    setFixedFileNameInput("");
    setFixedFileUrlInput("");
    const baseCategoryId =
      groupOpt.categoryId ??
      allCategories.find((c) => c.slug === BLOX_FRUITS_CATEGORY_SLUG)?.id ??
      allCategories[0]?.id ??
      "";
    const normalizedMode: ProductMode =
      groupOpt.productMode === "paid_auto" ? "paid_auto" : "paid_manual";
    const inheritedGallery = Array.from(
      new Set(
        [groupOpt.thumbnailUrl ?? "", ...groupOpt.galleryUrls]
          .map((u) => u.trim())
          .filter(Boolean)
      )
    ).slice(0, 8);
    const inheritedFields = parseServiceFields(groupOpt.serviceFields);
    setProductForm({
      ...createEmptyProductForm(baseCategoryId),
      product_mode: normalizedMode,
      variant_group: groupOpt.group,
      variant_label: "",
      variant_sort_order: String(groupOpt.packageCount + 1),
      hide_from_store_grid: true,
      thumbnail_url: inheritedGallery[0] ?? "",
      gallery_urls: inheritedGallery,
      sla_hours:
        typeof groupOpt.slaHours === "number" && groupOpt.slaHours > 0
          ? String(groupOpt.slaHours)
          : "12",
      sla_label: groupOpt.slaLabel ?? "2 – 12 giờ",
      service_fields:
        normalizedMode === "paid_manual"
          ? inheritedFields.length > 0
            ? inheritedFields
            : BLOX_FRUITS_BASE_ACCOUNT_FIELDS.map((f) => ({ ...f }))
          : [],
    });
    setProductModalOpen(true);
  };

  const variantGroupOptionMap = useMemo(
    () => new Map(variantGroupOptions.map((g) => [g.group, g])),
    [variantGroupOptions]
  );

  const groupedProducts = useMemo(() => {
    const groups = new Map<
      string,
      {
        groupKey: string;
        label: string;
        option: AdminVariantGroupOption | null;
        items: ProductPublic[];
        minPrice: number;
      }
    >();

    for (const p of products) {
      const vg = p.variant_group?.trim() || "__standalone__";
      const opt = vg !== "__standalone__" ? variantGroupOptionMap.get(vg) ?? null : null;
      const existing = groups.get(vg);
      if (!existing) {
        groups.set(vg, {
          groupKey: vg,
          label:
            vg === "__standalone__"
              ? "Sản phẩm đơn lẻ (chưa gom nhóm)"
              : opt?.label || vg,
          option: opt,
          items: [p],
          minPrice: p.price,
        });
      } else {
        existing.items.push(p);
        if (p.price < existing.minPrice) existing.minPrice = p.price;
      }
    }

    return Array.from(groups.values());
  }, [products, variantGroupOptionMap]);

  const handleInstallBloxFruitsTemplates = (opts: {
    groupIds?: string[];
    resetExisting?: boolean;
    activateImmediately?: boolean;
  }) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await syncBloxFruitsTemplatePackAction(opts);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  const handleToggleBloxFruitsGroups = (
    groupIds: string[],
    enabled: boolean
  ) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await toggleBloxFruitsTemplateGroupAction({
        groupIds,
        enabled,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  const openEditProduct = (product: ProductPublic) => {
    setFeedback(null);
    setProductModalTab("edit");
    setPrivateFieldsError(null);
    setDraftVaultUrls([]);
    setPrivatePreviewUrls({});
    setSlugTouched(true);
    setGalleryUrlInput("");
    setFixedImageLinkInput("");
    setFixedFileNameInput("");
    setFixedFileUrlInput("");
    const mode: ProductMode = product.product_mode ?? "paid_auto";
    const normalizedMode: ProductMode =
      mode === "service" ? "paid_manual" : mode;
    const parsedSpecs = parseProductSpecs(product.product_specs);
    const rawSpecsObj =
      product.product_specs &&
      typeof product.product_specs === "object" &&
      !Array.isArray(product.product_specs)
        ? (product.product_specs as Record<string, unknown>)
        : {};
    const finiteStock = getRemainingStockLimit(product);
    const mergedGallery = Array.from(
      new Set(
        [product.thumbnail_url ?? "", ...parseGalleryArray(product.gallery_urls)]
          .map((u) => u.trim())
          .filter(Boolean)
      )
    ).slice(0, 8);
    const existingGroup = product.variant_group?.trim() ?? "";
    setCreatingNewVariantGroup(
      Boolean(existingGroup) &&
        !variantGroupOptions.some((g) => g.group === existingGroup)
    );
    setProductForm({
      id: product.id,
      original_product_mode: mode,
      category_id: product.category_id ?? "",
      name: product.name,
      slug: product.slug,
      short_description: product.short_description,
      description: product.description,
      product_mode: normalizedMode,
      auto_delivery_kind: parsedSpecs.auto_delivery_kind === "fixed" ? "fixed" : "key_pool",
      key_pool_id: productPoolMap[product.id] ?? "",
      bypass_url: product.bypass_url ?? "",
      free_instruction: product.free_instruction ?? "",
      free_direct_code: "",
      allow_preorder: Boolean(product.allow_preorder),
      stock_limit: finiteStock !== null ? String(finiteStock) : "",
      fixed_auto_content: "",
      fixed_auto_images: [],
      fixed_auto_files: [],
      operational_status: product.operational_status ?? "working",
      version_label: product.version_label ?? "",
      download_url: product.public_download_url ?? "",
      download_visibility: product.download_visibility ?? "buyers_only",
      warranty_label: product.warranty_label ?? "",
      pre_purchase_note: product.pre_purchase_note ?? "",
      variant_group: product.variant_group ?? "",
      variant_label: product.variant_label ?? "",
      variant_sort_order: String(product.variant_sort_order ?? 0),
      hide_from_store_grid: Boolean(product.hide_from_store_grid),
      service_fields: parseServiceFields(product.service_fields),
      sla_hours:
        typeof product.sla_hours === "number" && product.sla_hours > 0
          ? String(product.sla_hours)
          : "",
      sla_label: product.sla_label ?? "",
      volume_tiers: parseVolumeTiers(product.volume_tiers),
      flash_sale_price:
        typeof product.flash_sale_price === "number" ? String(product.flash_sale_price) : "",
      flash_sale_ends_at: toDateTimeLocalValue(product.flash_sale_ends_at),
      low_stock_threshold: String(product.low_stock_threshold ?? 3),
      cost_price: "0",
      product_specs: {
        preview_video_url: parsedSpecs.preview_video_url ?? "",
        hwid_lock: isProductHwidLockEnabledClient(product.product_specs),
        require_hwid: Boolean(rawSpecsObj.require_hwid),
        game_service_type: resolveEffectiveGameServiceType(product),
        account_code: parsedSpecs.account_code ?? "",
        service_prerequisite: parsedSpecs.service_prerequisite ?? "",
        custom_specs: resolveConfiguredProductSpecs(product),
      },
      price: String(product.price),
      original_price: product.original_price !== null ? String(product.original_price) : "",
      thumbnail_url: mergedGallery[0] ?? "",
      gallery_urls: mergedGallery,
      badge_text: product.badge_text ?? "",
      is_featured: product.is_featured,
      is_visible: product.is_visible,
      is_on_sale: product.is_on_sale,
      sort_order: String(product.sort_order),
      rawInitialKeys: "",
      existingAvailableKeys: product.available_keys,
    });
    setProductModalOpen(true);
    void loadPrivateFieldsForProduct(product.id, (prev) => prev.id === product.id);
  };

  const handleUploadGalleryFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const remainingSlots = 8 - productForm.gallery_urls.length;
    if (remainingSlots <= 0) {
      setFeedback({ type: "error", text: "Mỗi sản phẩm tối đa 8 ảnh minh họa." });
      return;
    }

    const env = getPublicSupabaseEnv();
    if (!env) {
      setFeedback({
        type: "error",
        text: "Chưa cấu hình Supabase Storage (public-media) trên trình duyệt.",
      });
      return;
    }

    const files = Array.from(fileList).slice(0, remainingSlots);
    setUploadingImage(true);
    setFeedback(null);
    const uploadedUrls: string[] = [];

    try {
      for (const file of files) {
        const validation = validateProductImageFile(file);
        if (!validation.ok) {
          setFeedback({ type: "error", text: validation.error });
          continue;
        }

        const compressedFile = await compressImageForUpload(file, {
          maxDimension: 1280,
          quality: 0.78,
        });
        let optimized: { file: File; contentType: string };
        try {
          optimized = await optimizeImageForUpload(compressedFile, "banner");
        } catch {
          optimized = {
            file: compressedFile,
            contentType: compressedFile.type || validation.contentType,
          };
        }

        const signed = await createAdminPublicMediaSignedUploadAction({
          bucket: "public-media",
          prefix: "products",
          fileName: optimized.file.name,
          contentType: optimized.contentType,
          fileSize: optimized.file.size,
        });

        if (!signed.ok) {
          setFeedback({
            type: "error",
            text: `Không thể tải ảnh minh họa lên public-media: ${signed.error}`,
          });
          continue;
        }

        // Delegates uploadToSignedUrl via lazy browser-signed-upload helper (-242 KB initial bundle)
        const { errorMessage } = await uploadFileViaSignedToken({
          bucket: "public-media",
          storagePath: signed.storagePath,
          token: signed.token,
          file: optimized.file,
          contentType: optimized.contentType,
        });
        if (errorMessage) {
          setFeedback({
            type: "error",
            text: `Không thể tải ảnh minh họa lên public-media: ${errorMessage}`,
          });
          continue;
        }

        if (signed.publicUrl) {
          uploadedUrls.push(signed.publicUrl);
        }
      }

      if (uploadedUrls.length > 0) {
        setProductForm((prev) => {
          const nextGallery = Array.from(
            new Set([...prev.gallery_urls, ...uploadedUrls])
          ).slice(0, 8);
          return {
            ...prev,
            gallery_urls: nextGallery,
            thumbnail_url: nextGallery[0] ?? prev.thumbnail_url,
          };
        });
        setFeedback({
          type: "success",
          text: `Đã tải lên ${uploadedUrls.length} ảnh (tự nén WebP tiết kiệm dung lượng).`,
        });
      }
    } finally {
      setUploadingImage(false);
    }
  };

  const handleUploadFixedDeliveryAsset = async (
    file: File | undefined,
    expected: "image" | "file"
  ) => {
    if (!file) return;
    setUploadingFixedAsset(true);
    setFeedback(null);
    try {
      const preparedFile =
        expected === "image"
          ? await compressImageForUpload(file, { maxDimension: 1280, quality: 0.78 })
          : file;
      const fd = new FormData();
      fd.append("file", preparedFile);
      const res = await uploadAdminDeliveryAssetAction(fd);
      if (!res.ok) {
        setFeedback({ type: "error", text: res.error });
        return;
      }
      setDraftVaultUrls((prev) => (prev.includes(res.url) ? prev : [...prev, res.url]));
      if (res.previewUrl) {
        setPrivatePreviewUrls((prev) => ({ ...prev, [res.url]: res.previewUrl }));
      }
      if (res.kind === "image" && expected === "image") {
        setProductForm((prev) => ({
          ...prev,
          fixed_auto_images: prev.fixed_auto_images.includes(res.url)
            ? prev.fixed_auto_images
            : [...prev.fixed_auto_images, res.url].slice(0, 6),
        }));
      } else {
        setProductForm((prev) => ({
          ...prev,
          fixed_auto_files: prev.fixed_auto_files.some((f) => f.url === res.url)
            ? prev.fixed_auto_files
            : [...prev.fixed_auto_files, { url: res.url, name: res.name }].slice(0, 4),
          download_url: prev.download_url.trim() || res.url,
        }));
      }
      setFeedback({ type: "success", text: `Đã đính kèm ${res.name}.` });
    } finally {
      setUploadingFixedAsset(false);
    }
  };

  const handleUploadQueueLineAsset = async (
    file: File | undefined,
    target: "initial" | "quick" | "tab"
  ) => {
    if (!file) return;
    setUploadingKeyAsset(true);
    setFeedback(null);
    try {
      const prepared = file.type.startsWith("image/")
        ? await compressImageForUpload(file, { maxDimension: 1280, quality: 0.78 })
        : file;
      const fd = new FormData();
      fd.append("file", prepared);
      const res = await uploadAdminDeliveryAssetAction(fd);
      if (!res.ok) {
        setFeedback({ type: "error", text: res.error });
        return;
      }
      setDraftVaultUrls((prev) => (prev.includes(res.url) ? prev : [...prev, res.url]));
      if (res.previewUrl) {
        setPrivatePreviewUrls((prev) => ({ ...prev, [res.url]: res.previewUrl }));
      }
      const lineToAppend =
        res.kind === "image" ? res.url : formatFileLineToken(res.url, res.name);
      if (target === "initial") {
        setProductForm((prev) => ({
          ...prev,
          rawInitialKeys: prev.rawInitialKeys.trim()
            ? `${prev.rawInitialKeys.trimEnd()}\n${lineToAppend}`
            : lineToAppend,
        }));
      } else if (target === "quick") {
        setQuickRawKeys((prev) =>
          prev.trim() ? `${prev.trimEnd()}\n${lineToAppend}` : lineToAppend
        );
      } else {
        setRawKeysText((prev) =>
          prev.trim() ? `${prev.trimEnd()}\n${lineToAppend}` : lineToAppend
        );
      }
      setFeedback({ type: "success", text: `Đã chèn ${res.name} vào danh sách giao.` });
    } finally {
      setUploadingKeyAsset(false);
    }
  };

  const handleSaveProduct = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (privateFieldsError) {
      setFeedback({ type: "error", text: privateFieldsError });
      return;
    }
    setFeedback(null);

    const parsedPrice = Number.parseInt(productForm.price, 10);
    const parsedOrig = productForm.original_price.trim()
      ? Number.parseInt(productForm.original_price, 10)
      : null;
    const parsedSort = Number.parseInt(productForm.sort_order, 10);
    const parsedVariantSort = Number.parseInt(productForm.variant_sort_order, 10);
    const parsedCostPrice = Number.parseInt(productForm.cost_price, 10);
    const parsedLowStock = Number.parseInt(productForm.low_stock_threshold, 10);
    const parsedFlashPrice = productForm.flash_sale_price.trim()
      ? Number.parseInt(productForm.flash_sale_price, 10)
      : null;
    const parsedSlaHours = productForm.sla_hours.trim()
      ? Number.parseInt(productForm.sla_hours, 10)
      : null;

    const isAutoOrder = productForm.product_mode === "paid_auto";
    const isFixedAuto = isAutoOrder && productForm.auto_delivery_kind === "fixed";
    const isManualOrder =
      productForm.product_mode === "paid_manual" ||
      productForm.product_mode === "service";
    const isFreeLink = productForm.product_mode === "free_link";
    const isFreeDirect = productForm.product_mode === "free_direct";

    if (isFixedAuto) {
      const budget = measureStructuredDeliveryBudget({
        text: productForm.fixed_auto_content,
        images: productForm.fixed_auto_images,
        files: productForm.fixed_auto_files,
      });
      if (!budget.ok) {
        setFeedback({
          type: "error",
          text: `Nội dung giao cố định vượt giới hạn ${budget.overBy} ký tự (tối đa ${budget.maxTextChars} ký tự chữ khi kèm tệp). Vui lòng rút gọn để không bị cắt mất dữ liệu.`,
        });
        return;
      }
    }

    const rawStockLimitStr = productForm.stock_limit.trim();
    const parsedStockLimit =
      (isFixedAuto || isManualOrder) && rawStockLimitStr !== ""
        ? Number.parseInt(rawStockLimitStr, 10)
        : null;
    if (
      parsedStockLimit !== null &&
      (!Number.isFinite(parsedStockLimit) || parsedStockLimit < 0)
    ) {
      setFeedback({
        type: "error",
        text: "Số lượng tồn kho phải là số nguyên không âm (hoặc để trống nếu không giới hạn).",
      });
      return;
    }

    const cleanGallery = productForm.gallery_urls
      .map((u) => u.trim())
      .filter((u) => isSafeDeliveryAssetUrl(u) && !u.includes("/private-vault/"))
      .slice(0, 8);
    const cleanThumb =
      cleanGallery[0] ??
      (isSafeDeliveryAssetUrl(productForm.thumbnail_url.trim()) &&
      !productForm.thumbnail_url.includes("/private-vault/")
        ? productForm.thumbnail_url.trim()
        : null);

    const encodedFixedContent = isFixedAuto
      ? encodeStructuredDeliveryPayload({
          text: productForm.fixed_auto_content,
          images: productForm.fixed_auto_images,
          files: productForm.fixed_auto_files,
        })
      : "";
    const resolvedDownloadUrl = isFixedAuto
      ? productForm.download_url.trim() || productForm.fixed_auto_files[0]?.url || null
      : productForm.download_url.trim() || null;

    const cleanedServiceFields = isManualOrder
      ? deduplicateServiceFields(productForm.service_fields)
      : [];
    const effectiveSubmitMode: ProductMode = isFreeLink
      ? "free_link"
      : isFreeDirect
        ? "free_direct"
        : isManualOrder
          ? cleanedServiceFields.length > 0 ||
            productForm.original_product_mode === "service"
            ? "service"
            : "paid_manual"
          : "paid_auto";

    const resolvedAllowPreorder =
      isAutoOrder && !isFixedAuto ? productForm.allow_preorder : false;

    const resolvedPrice =
      isFreeLink || isFreeDirect
        ? 0
        : Number.isFinite(parsedPrice)
          ? parsedPrice
          : -1;

    startTransition(async () => {
      const cleanedCustomSpecs = productForm.product_specs.custom_specs
        .map((item) => ({
          label: item.label.trim().slice(0, 80),
          value: item.value.trim().slice(0, 240),
        }))
        .filter((item) => item.label.length > 0 && item.value.length > 0)
        .slice(0, 20);

      const res = await upsertProductAction({
        id: productForm.id,
        category_id: productForm.category_id || null,
        name: productForm.name,
        slug: productForm.slug,
        short_description: productForm.short_description,
        description: productForm.description,
        product_mode: effectiveSubmitMode,
        bypass_url: isFreeLink ? productForm.bypass_url.trim() || null : null,
        free_instruction:
          isFreeLink || isFreeDirect ? productForm.free_instruction.trim() : "",
        free_public_code: isFixedAuto
          ? encodedFixedContent || null
          : isFreeDirect
            ? productForm.free_direct_code.trim() || null
            : null,
        operational_status: productForm.operational_status,
        version_label: productForm.version_label.trim(),
        download_url: resolvedDownloadUrl,
        download_visibility: isFixedAuto ? "buyers_only" : productForm.download_visibility,
        warranty_label: productForm.warranty_label.trim(),
        pre_purchase_note: productForm.pre_purchase_note.trim(),
        variant_group: productForm.variant_group.trim() || null,
        variant_label: productForm.variant_label.trim(),
        variant_sort_order: Number.isFinite(parsedVariantSort) ? parsedVariantSort : 0,
        hide_from_store_grid: productForm.hide_from_store_grid,
        service_fields: cleanedServiceFields,
        sla_hours:
          isManualOrder && parsedSlaHours !== null && Number.isFinite(parsedSlaHours)
            ? parsedSlaHours
            : null,
        sla_label: isManualOrder ? productForm.sla_label.trim() : "",
        volume_tiers: productForm.volume_tiers,
        allow_preorder: resolvedAllowPreorder,
        flash_sale_price:
          parsedFlashPrice !== null && Number.isFinite(parsedFlashPrice)
            ? parsedFlashPrice
            : null,
        flash_sale_ends_at: fromDateTimeLocalValue(productForm.flash_sale_ends_at),
        low_stock_threshold: Number.isFinite(parsedLowStock) ? parsedLowStock : 3,
        cost_price: Number.isFinite(parsedCostPrice) ? parsedCostPrice : 0,
        stock_limit: parsedStockLimit,
        key_pool_id:
          isAutoOrder && !isFixedAuto ? productForm.key_pool_id || null : null,
        product_specs: {
          auto_delivery_kind: isAutoOrder ? productForm.auto_delivery_kind : "key_pool",
          stock_limit: parsedStockLimit,
          preview_video_url: productForm.product_specs.preview_video_url.trim() || null,
          hwid_lock: productForm.product_specs.hwid_lock,
          require_hwid: productForm.product_specs.require_hwid,
          game_service_type: productForm.product_specs.game_service_type,
          account_code:
            productForm.product_specs.game_service_type === "account" ||
            productForm.product_specs.game_service_type === "account_random"
              ? normalizeAccountCode(productForm.product_specs.account_code) || null
              : null,
          service_prerequisite:
            productForm.product_specs.game_service_type === "item" ||
            productForm.product_specs.game_service_type === "boosting"
              ? productForm.product_specs.service_prerequisite.trim().slice(0, 240) || null
              : null,
          custom_specs: cleanedCustomSpecs,
          key_type: "",
          duration_label: "",
          device_limit: "",
          compatibility: "",
          activation_method: "",
          delivery_time: "",
          warranty_terms: "",
        },
        price: resolvedPrice,
        original_price: parsedOrig,
        thumbnail_url: cleanThumb,
        gallery_urls: cleanGallery,
        badge_text: productForm.badge_text.trim() || null,
        is_featured: productForm.is_featured,
        is_visible: productForm.is_visible,
        is_on_sale: productForm.is_on_sale,
        sort_order: Number.isFinite(parsedSort) ? parsedSort : 0,
      });

      if (!res.ok) {
        setFeedback({ type: "error", text: res.message });
        return;
      }

      setDraftVaultUrls([]);
      let finalMessage = res.message;
      const trimmedKeys = productForm.rawInitialKeys.trim();
      if (
        isAutoOrder &&
        !isFixedAuto &&
        trimmedKeys &&
        res.productId &&
        permissions.canKeys
      ) {
        const importRes = await importProductKeysAction({
          productId: res.productId,
          rawKeys: trimmedKeys,
        });
        finalMessage = importRes.ok
          ? `${res.message} ${importRes.message}`
          : `${res.message} (Nạp kho chưa xong: ${importRes.message})`;
      }

      setFeedback({ type: "success", text: finalMessage });
      setProductModalOpen(false);
      router.refresh();
    });
  };

  const handleToggleQuickFlag = (
    product: ProductPublic,
    field: "is_visible" | "is_on_sale"
  ) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await toggleProductQuickFlagAction({
        id: product.id,
        field,
        value: !product[field],
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  const handleConfirmDeleteProduct = (productId: string) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteProductAction(productId);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      setConfirmDeleteProductId(null);
      if (res.ok) router.refresh();
    });
  };

  const handleQuickImportKeys = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!quickKeyTarget || !quickRawKeys.trim()) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await importProductKeysAction({
        productId: quickKeyTarget.id,
        rawKeys: quickRawKeys,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setDraftVaultUrls([]);
        setQuickRawKeys("");
        setQuickKeyTarget(null);
        router.refresh();
      }
    });
  };

  const buildPreviewFromProductRow = (p: ProductPublic): ProductPreviewData => {
    return {
      name: p.name,
      slug: p.slug,
      categoryName: p.category_id ? categoryNameMap.get(p.category_id) ?? null : null,
      shortDescription: p.short_description,
      description: p.description,
      productMode: p.product_mode ?? "paid_auto",
      isFixedAuto: isFixedAutoProduct(p),
      price: p.price,
      originalPrice: p.original_price,
      flashSalePrice: p.flash_sale_price,
      flashSaleEndsAt: p.flash_sale_ends_at,
      badgeText: p.badge_text,
      thumbnailUrl: p.thumbnail_url,
      galleryUrls: parseGalleryArray(p.gallery_urls),
      availableKeys: p.available_keys,
      stockLimit: getRemainingStockLimit(p),
      operationalStatus: p.operational_status,
      slaLabel: p.sla_label,
      customSpecs: resolveConfiguredProductSpecs(p),
      gameServiceType: resolveEffectiveGameServiceType(p),
      accountCode: extractAccountCode(p),
      servicePrerequisite: parseProductSpecs(p.product_specs).service_prerequisite ?? null,
      volumeTiers: parseVolumeTiers(p.volume_tiers),
      serviceFields: parseServiceFields(p.service_fields),
    };
  };

  const formPreviewData = useMemo<ProductPreviewData>(() => {
    const computePreviewKeys =
      productModalOpen && productModalTab === "preview"
        ? (() => {
            const existingCount = productForm.id
              ? (productForm.existingAvailableKeys ?? 0)
              : 0;
            const addedCount = productForm.rawInitialKeys
              ? analyzeRawKeyBatch(productForm.rawInitialKeys).validUniqueKeys
                  .length
              : 0;
            if (productForm.id) return existingCount + addedCount;
            return productForm.rawInitialKeys ? addedCount : undefined;
          })()
        : undefined;

    return {
      name: productForm.name,
      slug: productForm.slug,
      categoryName: productForm.category_id
        ? categoryNameMap.get(productForm.category_id) ?? null
        : null,
      shortDescription: productForm.short_description,
      description: productForm.description,
      productMode:
        productForm.product_mode === "paid_manual" &&
        productForm.service_fields.length > 0
          ? "service"
          : productForm.product_mode,
      isFixedAuto:
        productForm.product_mode === "paid_auto" &&
        productForm.auto_delivery_kind === "fixed",
      price: (() => {
        const n = Number.parseInt(productForm.price || "0", 10);
        return Number.isFinite(n) && n >= 0 ? n : 0;
      })(),
      originalPrice: (() => {
        if (!productForm.original_price.trim()) return null;
        const n = Number.parseInt(productForm.original_price, 10);
        return Number.isFinite(n) && n >= 0 ? n : null;
      })(),
      flashSalePrice: (() => {
        if (!productForm.flash_sale_price.trim()) return null;
        const n = Number.parseInt(productForm.flash_sale_price, 10);
        return Number.isFinite(n) && n >= 0 ? n : null;
      })(),
      flashSaleEndsAt: productForm.flash_sale_ends_at || null,
      badgeText: productForm.badge_text || null,
      thumbnailUrl:
        productForm.thumbnail_url || productForm.gallery_urls[0] || null,
      galleryUrls: productForm.gallery_urls,
      availableKeys: computePreviewKeys,
      stockLimit: (() => {
        if (!productForm.stock_limit.trim()) return null;
        const n = Number.parseInt(productForm.stock_limit, 10);
        return Number.isFinite(n) && n >= 0 ? n : null;
      })(),
      operationalStatus: productForm.operational_status,
      slaLabel: productForm.sla_label,
      customSpecs: productForm.product_specs.custom_specs,
      gameServiceType: productForm.product_specs.game_service_type,
      accountCode:
        productForm.product_specs.game_service_type === "account" ||
        productForm.product_specs.game_service_type === "account_random"
          ? normalizeAccountCode(productForm.product_specs.account_code) || null
          : null,
      servicePrerequisite:
        productForm.product_specs.game_service_type === "item" ||
        productForm.product_specs.game_service_type === "boosting"
          ? productForm.product_specs.service_prerequisite.trim() || null
          : null,
      volumeTiers: productForm.volume_tiers,
      serviceFields:
        productForm.product_mode === "paid_manual" ||
        productForm.product_mode === "service"
          ? productForm.service_fields
          : [],
    };
  }, [
    productModalOpen,
    productModalTab,
    productForm,
    categoryNameMap,
  ]);

  const handleImportKeysTabSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!importTargetValue || !rawKeysText.trim()) return;
    setFeedback(null);
    startTransition(async () => {
      const res = importTargetValue.startsWith("pool:")
        ? await importPoolKeysAction({
            poolId: importTargetValue.slice("pool:".length),
            rawKeys: rawKeysText,
          })
        : await importProductKeysAction({
            productId: importTargetValue.startsWith("product:")
              ? importTargetValue.slice("product:".length)
              : importTargetValue,
            rawKeys: rawKeysText,
          });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setRawKeysText("");
        router.refresh();
      }
    });
  };

  const handleCreateKeyPool = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!newPoolName.trim()) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await upsertKeyPoolAction({
        name: newPoolName.trim(),
        description: newPoolDesc.trim(),
        is_active: true,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setNewPoolName("");
        setNewPoolDesc("");
        setPoolCreateOpen(false);
        if (res.poolId) {
          setImportTargetValue(`pool:${res.poolId}`);
        }
        router.refresh();
      }
    });
  };

  const handleSavePoolEdit = (pool: AdminKeyPoolSummary) => {
    if (!editPoolName.trim()) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await upsertKeyPoolAction({
        id: pool.id,
        name: editPoolName.trim(),
        description: editPoolDesc.trim(),
        is_active: pool.is_active,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setEditingPoolId(null);
        router.refresh();
      }
    });
  };

  const handleTogglePoolActive = (pool: AdminKeyPoolSummary) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await upsertKeyPoolAction({
        id: pool.id,
        name: pool.name,
        description: pool.description,
        is_active: !pool.is_active,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  const handleDeleteKeyPool = (poolId: string) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteKeyPoolAction(poolId);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      setConfirmDeletePoolId(null);
      if (res.ok) {
        if (importTargetValue === `pool:${poolId}`) {
          setImportTargetValue("");
        }
        if (selectedPoolId === poolId) {
          pushFilters({ tab: "keys", poolId: "", productId: "" });
        } else {
          router.refresh();
        }
      }
    });
  };

  const handleLinkProductToPool = (productId: string, keyPoolId: string | null) => {
    if (!productId) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await linkProductKeyPoolAction({ productId, keyPoolId });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  const handleClearAvailableKeys = (target: { productId?: string; poolId?: string }) => {
    setFeedback(null);
    startTransition(async () => {
      const res = target.poolId
        ? await clearAvailablePoolKeysAction(target.poolId)
        : target.productId
          ? await clearAvailableProductKeysAction(target.productId)
          : { ok: false, message: "Chưa chọn kho cần dọn." };
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      setConfirmClearKeys(false);
      if (res.ok) router.refresh();
    });
  };

  const handleSaveCategory = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);
    const parsedSort = Number.parseInt(categoryForm.sort_order, 10);
    startTransition(async () => {
      const res = await upsertCategoryAction({
        id: categoryForm.id,
        name: categoryForm.name,
        slug: categoryForm.slug,
        description: categoryForm.description.trim() || null,
        sort_order: Number.isFinite(parsedSort) ? parsedSort : 0,
        is_visible: categoryForm.is_visible,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setCategoryModalOpen(false);
        router.refresh();
      }
    });
  };

  const tabs: {
    id: ProductsAdminTab;
    label: string;
    icon: typeof Package;
    allowed: boolean;
  }[] = [
    { id: "products", label: "Sản phẩm", icon: Package, allowed: permissions.canProducts },
    { id: "keys", label: "Kho hàng tự động", icon: KeyRound, allowed: permissions.canKeys },
    {
      id: "categories",
      label: "Danh mục",
      icon: FolderTree,
      allowed: permissions.canProducts,
    },
    { id: "reviews", label: "Đánh giá", icon: Star, allowed: isOwnerAdmin && permissions.canReviews },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Sản phẩm &amp; Kho hàng
          </h1>
          <p className="text-xs text-slate-500">
            Quản lý gói cày thuê Blox Fruits, kho Acc tự động, danh mục và đánh giá khách hàng.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {permissions.canProducts && (
            <>
              {isOwnerAdmin && (
                <button
                  type="button"
                  data-testid="open-bf-template-studio-btn"
                  onClick={() => setBfTemplateModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 font-semibold text-[#1447E6] transition hover:border-[#1447E6] hover:bg-blue-100/70"
                >
                  <Wand2 className="h-4 w-4" aria-hidden="true" />
                  <span>
                    Bộ mẫu Blox Fruits (
                    {Object.values(bloxFruitsTemplateStatuses).reduce(
                      (sum, s) => sum + s.activeCount,
                      0
                    )}
                    /{BLOX_FRUITS_ALL_PACKAGES.length})
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={openCreateProduct}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid,#193CB8)] px-4 py-2 font-semibold text-white transition hover:brightness-110"
              >
                <Plus className="h-4 w-4" />
                <span>{isOwnerAdmin ? "Thêm sản phẩm" : "Đề xuất / Thêm SP"}</span>
              </button>
              <Link
                href={couponsHref}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-medium text-slate-800 hover:border-slate-200"
              >
                <TicketPercent className="h-4 w-4 text-[#1447E6]" />
                <span>Mã giảm giá</span>
              </Link>
            </>
          )}
        </div>
      </div>

      {/* Staff Approval Policy Banner for Quản trị viên */}
      {!isOwnerAdmin && (
        <div
          data-testid="staff-products-policy-banner"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-sky-200 bg-sky-50/85 px-4 py-3 text-xs text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-100"
        >
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-semibold">
                Chế độ Quản trị viên — Quyền thao tác theo thiết lập của Chủ shop:
              </p>
              <p className="text-[11px] opacity-90">
                Kho Key &amp; Acc:{" "}
                <strong>
                  {staffApprovalPolicy?.key_pool_mode === "auto"
                    ? "Tự động áp dụng"
                    : "Gửi chờ Admin duyệt"}
                </strong>
                {" · "}
                Sản phẩm &amp; Giá:{" "}
                <strong>
                  {staffApprovalPolicy?.product_mode === "auto"
                    ? "Tự động áp dụng"
                    : "Gửi chờ Admin duyệt"}
                </strong>
                {" · "}
                Xóa sản phẩm, Bộ mẫu, Danh mục &amp; Giá vốn chỉ dành cho Chủ shop.
              </p>
            </div>
          </div>
          <Link
            href="/admin/approvals"
            className="inline-flex min-h-8 shrink-0 items-center rounded-lg border border-sky-300 bg-white px-3 py-1 text-[11px] font-semibold text-sky-800 hover:bg-sky-50 dark:border-sky-500/40 dark:bg-[#0D1321] dark:text-sky-200"
          >
            Xem hàng đợi duyệt →
          </Link>
        </div>
      )}

      {/* 1-Click Blox Fruits Pre-Configured Setup / Price Sync Banner (Owner Admin only) */}
      {isOwnerAdmin &&
        permissions.canProducts &&
        activeTab === "products" &&
        (() => {
          const allStatuses = Object.values(bloxFruitsTemplateStatuses);
          const totalInstalled = allStatuses.reduce(
            (sum, s) => sum + s.installedCount,
            0
          );
          const totalOutdated = allStatuses.reduce(
            (sum, s) => sum + (s.outdatedCount ?? 0),
            0
          );
          const missingCount = BLOX_FRUITS_ALL_PACKAGES.length - totalInstalled;
          if (missingCount <= 0 && totalOutdated <= 0) return null;

          return (
            <div
              data-testid="bf-quick-sync-banner"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/75 px-4 py-3 text-xs dark:border-[#2A3B5E] dark:bg-[#111A2E]"
            >
              <div className="min-w-0 space-y-0.5">
                <p className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                  <Sparkles
                    className="h-4 w-4 shrink-0 text-[#1447E6]"
                    aria-hidden="true"
                  />
                  <span>
                    {totalInstalled === 0
                      ? `Bộ mẫu Blox Fruits đã setup sẵn (3 mục · 13 thẻ · ${BLOX_FRUITS_ALL_PACKAGES.length} gói)`
                      : `Có ${totalOutdated + Math.max(0, missingCount)} gói Blox Fruits cần đồng bộ bố cục 3 mục & bảng giá mới`}
                  </span>
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  {totalInstalled === 0
                    ? "Đủ 13 ảnh bìa WebP riêng theo 3 mục dọc: Robux, Gamepass & Trái Rương (4 thẻ), Cày Thuê chất lượng (6 chủ đề từ 15K) & Random Acc (3 thẻ Mini 9K · Pro 29K · Ultra 49K) — bấm 1 lần là bán ngay."
                    : `Bấm 1 lần để cập nhật 13 ảnh bìa riêng theo 3 mục dọc (Robux/Gamepass/Trái Rương · Cày Thuê · 3 thẻ Random Acc), đủ ${BLOX_FRUITS_ALL_PACKAGES.length} gói (tự dọn gói cũ) & rate Robux 25K → 22.5K → 20K.`}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isPending}
                  data-testid="bf-quick-sync-now-btn"
                  onClick={() =>
                    handleInstallBloxFruitsTemplates({
                      activateImmediately: true,
                      resetExisting: totalInstalled > 0,
                    })
                  }
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[var(--accent-solid,#193CB8)] px-3.5 py-2 font-semibold text-white shadow-xs transition hover:brightness-110 disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {totalInstalled === 0
                      ? `Cài & Mở bán ngay (${BLOX_FRUITS_ALL_PACKAGES.length} gói)`
                      : "Đồng bộ giá & mẫu mới ngay"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setBfTemplateModalOpen(true)}
                  className="inline-flex min-h-9 items-center rounded-xl border border-blue-200 bg-white px-3 py-2 font-semibold text-[#1447E6] transition hover:bg-blue-50"
                >
                  Xem từng nhóm
                </button>
              </div>
            </div>
          );
        })()}

      {/* Sub Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {tabs
          .filter((t) => t.allowed)
          .map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <Link
                key={t.id}
                href={`${basePath}?tab=${t.id}`}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
                  active
                    ? "border-[#1447E6] bg-blue-50 text-[#1447E6]"
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
                {t.id === "categories" && !isOwnerAdmin && (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-500">
                    Xem
                  </span>
                )}
              </Link>
            );
          })}
      </div>

      <AdminFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {activeTab === "products" && catalogSummary && (
        <ProductCatalogSummaryBar
          summary={catalogSummary}
          activeModeFilter={modeFilter}
          onSelectMode={(nextMode) => pushFilters({ mode: nextMode })}
          onOpenKeysTab={
            permissions.canKeys
              ? () => pushFilters({ tab: "keys" })
              : undefined
          }
        />
      )}

      {/* Search & Mode Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs">
        {activeTab === "products" ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { value: "", label: "Tất cả" },
              { value: "paid_auto", label: "Hàng tự động" },
              { value: "paid_manual", label: "Hàng thủ công" },
              {
                value: "stock_alert",
                label:
                  catalogSummary && catalogSummary.stockAlertCount > 0
                    ? `Sắp hết / Hết hàng (${catalogSummary.stockAlertCount})`
                    : "Sắp hết / Hết hàng",
              },
              {
                value: "inactive",
                label:
                  catalogSummary && catalogSummary.inactive > 0
                    ? `Đang ẩn (${catalogSummary.inactive})`
                    : "Đang ẩn",
              },
            ].map((pill) => {
              const active =
                modeFilter === pill.value ||
                (pill.value === "paid_manual" && modeFilter === "service");
              return (
                <button
                  key={pill.value || "all"}
                  type="button"
                  aria-pressed={active}
                  onClick={() => pushFilters({ mode: pill.value })}
                  className={`rounded-lg border px-3 py-1.5 font-medium transition ${
                    active
                      ? "border-[#1447E6] bg-blue-50 text-[#1447E6]"
                      : "border-slate-200 bg-slate-50 text-slate-600 hover:border-[var(--accent-primary)]/45 hover:text-slate-900"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        ) : activeTab === "keys" ? (
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Lọc kho key theo kho hoặc sản phẩm"
              value={
                selectedPoolId
                  ? `pool:${selectedPoolId}`
                  : selectedProductId
                    ? `product:${selectedProductId}`
                    : ""
              }
              onChange={(e) => {
                const val = e.target.value;
                if (val.startsWith("pool:")) {
                  pushFilters({
                    tab: "keys",
                    poolId: val.slice("pool:".length),
                    productId: "",
                  });
                } else if (val.startsWith("product:")) {
                  pushFilters({
                    tab: "keys",
                    poolId: "",
                    productId: val.slice("product:".length),
                  });
                } else {
                  pushFilters({ tab: "keys", poolId: "", productId: "" });
                }
              }}
              className="w-full min-w-0 max-w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-slate-900 sm:w-auto"
            >
              <option value="">Tất cả kho &amp; sản phẩm</option>
              {keyPools.length > 0 && (
                <optgroup label="Kho key tạo sẵn">
                  {keyPools.map((pool) => (
                    <option key={pool.id} value={`pool:${pool.id}`}>
                      [Kho] {pool.name} ({pool.availableCount} còn)
                    </option>
                  ))}
                </optgroup>
              )}
              {productOptions.length > 0 && (
                <optgroup label="Theo sản phẩm">
                  {productOptions.map((opt) => (
                    <option key={opt.id} value={`product:${opt.id}`}>
                      {opt.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            <div className="inline-flex flex-wrap items-center gap-1">
              {[
                { value: "", label: "Tất cả" },
                { value: "available", label: "Chưa bán" },
                { value: "sold", label: "Đã bán" },
                { value: "revoked", label: "Đã thu hồi" },
              ].map((st) => {
                const active = keyStatusFilter === st.value;
                return (
                  <button
                    key={st.value || "all"}
                    type="button"
                    onClick={() => pushFilters({ tab: "keys", keyStatus: st.value })}
                    className={`rounded-lg border px-2.5 py-1.5 font-medium transition ${
                      active
                        ? "border-[#1447E6] bg-blue-50 text-[#1447E6]"
                        : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    {st.label}
                  </button>
                );
              })}
            </div>
            {(selectedPoolId || selectedProductId) && (
              confirmClearKeys ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      handleClearAvailableKeys(
                        selectedPoolId
                          ? { poolId: selectedPoolId }
                          : { productId: selectedProductId }
                      )
                    }
                    className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-500"
                  >
                    Xác nhận xóa hết?
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearKeys(false)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-600"
                  >
                    Hủy
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearKeys(true)}
                  className="rounded-lg border border-rose-200 bg-red-500/10 px-3 py-1.5 text-rose-700 hover:bg-red-500/20"
                >
                  Xóa hết key chưa bán
                </button>
              )
            )}
          </div>
        ) : (
          <span className="font-medium text-slate-600">
            Tổng: {totalItems.toLocaleString("vi-VN")} mục
          </span>
        )}

        <div className="flex w-full flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 sm:border-t-0 sm:pt-0">
          {activeTab === "products" && (
            <div className="flex flex-wrap items-center gap-2">
              {allCategories.length > 0 && (
                <select
                  aria-label="Lọc theo danh mục"
                  data-testid="admin-products-category-filter"
                  value={categoryFilter}
                  onChange={(e) => pushFilters({ category: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800"
                >
                  <option value="">Tất cả danh mục</option>
                  {allCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
              <select
                aria-label="Lọc thẻ chính hoặc gói phụ"
                data-testid="admin-products-grid-filter"
                value={gridFilter}
                onChange={(e) => pushFilters({ grid: e.target.value })}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800"
              >
                <option value="">Tất cả gói</option>
                <option value="primary">Chỉ thẻ chính (/store)</option>
                <option value="variant">Chỉ gói phụ trong nhóm</option>
              </select>
              <select
                aria-label="Sắp xếp danh sách sản phẩm"
                data-testid="admin-products-sort-filter"
                value={sortFilter}
                onChange={(e) => pushFilters({ sort: e.target.value })}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800"
              >
                <option value="default">Thứ tự mặc định</option>
                <option value="price_asc">Giá tăng dần</option>
                <option value="price_desc">Giá giảm dần</option>
                <option value="best_selling">Bán chạy nhất</option>
                <option value="newest">Mới tạo nhất</option>
              </select>
              <div
                role="group"
                aria-label="Chế độ hiển thị danh sách sản phẩm"
                className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
              >
                <button
                  type="button"
                  data-testid="admin-products-view-flat"
                  aria-pressed={productsViewMode === "flat"}
                  onClick={() => setProductsViewMode("flat")}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                    productsViewMode === "flat"
                      ? "bg-white text-[#1447E6] shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <LayoutList className="h-3 w-3" aria-hidden="true" />
                  <span>Phẳng</span>
                </button>
                <button
                  type="button"
                  data-testid="admin-products-view-grouped"
                  aria-pressed={productsViewMode === "grouped"}
                  onClick={() => setProductsViewMode("grouped")}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                    productsViewMode === "grouped"
                      ? "bg-white text-[#1447E6] shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Layers className="h-3 w-3" aria-hidden="true" />
                  <span>Theo nhóm SP</span>
                </button>
              </div>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              pushFilters({ q: searchInput });
            }}
            className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto"
          >
            <div className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm tên, slug hoặc key..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-slate-900 placeholder:text-slate-500"
              />
            </div>
            <button
              type="submit"
              className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-800 hover:border-slate-300"
            >
              Tìm
            </button>
          </form>
        </div>
      </div>

      {/* Main Panel */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        {activeTab === "products" && (
          <>
            {products.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                <p>Chưa có sản phẩm nào.</p>
                {permissions.canProducts && (
                  <button
                    type="button"
                    onClick={openCreateProduct}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid,#193CB8)] px-4 py-2 font-semibold text-white"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Tạo sản phẩm đầu tiên</span>
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Bulk Action Toolbar (Owner Admin only) */}
                {isOwnerAdmin && permissions.canProducts && selectedActiveIds.length > 0 && (
                  <div
                    data-testid="admin-products-bulk-bar"
                    className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/80 px-3.5 py-2.5 text-xs dark:border-blue-500/35 dark:bg-blue-500/15"
                  >
                    <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                      Đã chọn {selectedActiveIds.length} sản phẩm
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleBulkProductOp("show")}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-800 hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] disabled:opacity-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Hiện</span>
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleBulkProductOp("hide")}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:border-slate-400 disabled:opacity-50"
                      >
                        <EyeOff className="h-3.5 w-3.5" />
                        <span>Ẩn</span>
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleBulkProductOp("enable_sale")}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                      >
                        <span>Mở bán</span>
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleBulkProductOp("pause_sale")}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                      >
                        <span>Ngừng bán</span>
                      </button>
                      <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5">
                        <input
                          type="number"
                          step={1}
                          min={-80}
                          max={200}
                          value={bulkPercentDraft}
                          onChange={(e) => setBulkPercentDraft(e.target.value)}
                          placeholder="±%"
                          aria-label="Phần trăm điều chỉnh giá hàng loạt"
                          className="h-7 w-14 bg-transparent text-center font-mono text-xs text-slate-900 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={
                            isPending ||
                            !/^-?\d+$/.test(bulkPercentDraft.trim()) ||
                            Number(bulkPercentDraft.trim()) === 0
                          }
                          onClick={() => {
                            const raw = bulkPercentDraft.trim();
                            if (!/^-?\d+$/.test(raw)) return;
                            const pct = Number.parseInt(raw, 10);
                            if (Number.isInteger(pct) && pct !== 0) {
                              handleBulkProductOp("adjust_price_percent", pct);
                            }
                          }}
                          className="rounded-md bg-[var(--accent-solid)] px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-40"
                        >
                          Đổi giá
                        </button>
                      </div>
                      <button
                        type="button"
                        data-testid="admin-products-bulk-delete-btn"
                        disabled={isPending}
                        onClick={() => setBulkDeleteDialogOpen(true)}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-rose-300 bg-rose-600 px-2.5 py-1 font-semibold text-white transition hover:bg-rose-500 active:scale-[0.98] disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Xóa ({selectedActiveIds.length})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedProductIds([])}
                        className="px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-rose-600 hover:underline"
                      >
                        Bỏ chọn
                      </button>
                    </div>
                  </div>
                )}

                {/* Mobile Select-All Bar (375px · Owner Admin only) */}
                {isOwnerAdmin && permissions.canProducts && products.length > 0 && productsViewMode === "flat" && (
                  <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs md:hidden dark:border-[#272D3D] dark:bg-white/[0.03]">
                    <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        data-testid="admin-products-mobile-select-all"
                        aria-label="Chọn tất cả sản phẩm trên trang này"
                        checked={
                          products.length > 0 &&
                          products.every((p) => selectedProductIdSet.has(p.id))
                        }
                        onChange={toggleAllProductsOnPage}
                        className="h-4 w-4 rounded border-slate-300 accent-[var(--accent-primary)]"
                      />
                      <span>Chọn tất cả trang này ({products.length})</span>
                    </label>
                    {selectedActiveIds.length > 0 && (
                      <span className="font-mono text-[11px] font-semibold text-[var(--accent-text)] tabular-nums">
                        Đã chọn: {selectedActiveIds.length}
                      </span>
                    )}
                  </div>
                )}

                {/* Grouped Accordion View */}
                {productsViewMode === "grouped" ? (
                  <div
                    data-testid="admin-products-grouped-accordion"
                    className="space-y-3"
                  >
                    {groupedProducts.map((grp) => {
                      const isCollapsed = Boolean(collapsedGroups[grp.groupKey]);
                      return (
                        <div
                          key={grp.groupKey}
                          className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/60"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-3.5 py-2.5 text-xs">
                            <button
                              type="button"
                              aria-expanded={!isCollapsed}
                              onClick={() =>
                                setCollapsedGroups((prev) => ({
                                  ...prev,
                                  [grp.groupKey]: !prev[grp.groupKey],
                                }))
                              }
                              className="flex min-w-0 flex-1 items-center gap-2 text-left"
                            >
                              {isCollapsed ? (
                                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                              ) : (
                                <ChevronDown className="h-4 w-4 shrink-0 text-[#1447E6]" />
                              )}
                              <div className="min-w-0">
                                <p className="truncate font-bold text-slate-900">
                                  {grp.label}
                                </p>
                                <p className="font-mono text-[10.5px] text-slate-500 tabular-nums">
                                  {grp.groupKey !== "__standalone__"
                                    ? `#${grp.groupKey} · `
                                    : ""}
                                  {grp.items.length} gói trên trang này
                                  {grp.option
                                    ? ` (tổng ${grp.option.packageCount} gói)`
                                    : ""}{" "}
                                  · Từ {grp.minPrice.toLocaleString("vi-VN")} ₫
                                </p>
                              </div>
                            </button>
                            {grp.option && permissions.canProducts && (
                              <button
                                type="button"
                                data-testid={`add-mini-package-${grp.groupKey}`}
                                onClick={() => openAddMiniPackageForGroup(grp.option!)}
                                className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[#1447E6] transition hover:bg-blue-100"
                              >
                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>+ Thêm gói mini</span>
                              </button>
                            )}
                          </div>

                          {!isCollapsed && (
                            <div className="divide-y divide-slate-200 border-t border-slate-200 bg-white/70">
                              {grp.items.map((p) => (
                                <div
                                  key={`grp-row-${p.id}`}
                                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-semibold text-slate-900">
                                        {p.variant_label?.trim() || p.name}
                                      </span>
                                      {!p.hide_from_store_grid && (
                                        <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#1447E6]">
                                          Thẻ chính
                                        </span>
                                      )}
                                      {!p.is_visible && (
                                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                                          Ẩn
                                        </span>
                                      )}
                                      {!p.is_on_sale && (
                                        <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] text-rose-700">
                                          Ngừng bán
                                        </span>
                                      )}
                                    </div>
                                    <p className="truncate font-mono text-[10.5px] text-slate-500">
                                      {p.name} · /{p.slug}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono font-semibold text-[#1447E6] tabular-nums">
                                      {p.price.toLocaleString("vi-VN")} ₫
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => openEditProduct(p)}
                                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-[#1447E6] hover:text-[#1447E6]"
                                    >
                                      <Pencil className="h-3 w-3" />
                                      <span>Sửa</span>
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <>
                {/* Mobile Cards (375px) */}
                <div className="space-y-3 md:hidden">
                  {products.map((p) => {
                    const mode: ProductMode = p.product_mode ?? "paid_auto";
                    const modeBadge = PRODUCT_MODE_BADGE[mode];
                    const isConfirmingDelete = confirmDeleteProductId === p.id;
                    const isAuto = mode === "paid_auto";
                    const isFixedAuto = isFixedAutoProduct(p);
                    const isManualLike =
                      mode === "paid_manual" || mode === "service";
                    const finiteStock = getRemainingStockLimit(p);
                    const isFreeItem =
                      mode === "free_direct" || mode === "free_link";
                    const stockStatus = classifyProductStockHealth(p);

                    return (
                      <div
                        key={`mob-${p.id}`}
                        className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
                      >
                        <div className="flex items-start gap-2.5">
                          {isOwnerAdmin && permissions.canProducts && (
                            <input
                              type="checkbox"
                              aria-label={`Chọn ${p.name}`}
                              checked={selectedProductIdSet.has(p.id)}
                              onChange={() => toggleProductSelection(p.id)}
                              className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 accent-[var(--accent-primary)]"
                            />
                          )}
                          {p.thumbnail_url ? (
                            <Image
                              src={p.thumbnail_url}
                              alt={p.name}
                              width={44}
                              height={44}
                              className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 object-cover"
                            />
                          ) : (
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500">
                              <Package className="h-4 w-4" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="break-words font-semibold text-slate-900">
                              {p.name}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-slate-500">
                              {p.category_id
                                ? categoryNameMap.get(p.category_id) ?? "Danh mục"
                                : "Chưa phân loại"}{" "}
                              · <span className="font-mono">/{p.slug}</span>
                            </p>
                            {(p.variant_label?.trim() || p.variant_group?.trim()) && (
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                {p.variant_label?.trim() && (
                                  <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#1447E6]">
                                    Gói: {p.variant_label.trim()}
                                  </span>
                                )}
                                {p.variant_group?.trim() && (
                                  <span className="inline-flex items-center rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[9.5px] text-slate-600">
                                    #{p.variant_group.trim()}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="font-mono font-semibold text-[#1447E6] tabular-nums">
                              {isFreeItem
                                ? "0 ₫"
                                : `${p.price.toLocaleString("vi-VN")} ₫`}
                            </p>
                            <p className="mt-0.5 text-[10px] text-slate-500 tabular-nums">
                              Bán: {p.sold_count.toLocaleString("vi-VN")}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${modeBadge.className}`}
                          >
                            {modeBadge.label}
                          </span>
                          {isAuto &&
                            (isFixedAuto ? (
                              <span
                                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-[11px] ${
                                  finiteStock === 0
                                    ? "border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-300"
                                    : "border-cyan-500/35 bg-cyan-500/10 text-sky-700 dark:text-sky-300"
                                }`}
                              >
                                {finiteStock !== null
                                  ? `Còn ${finiteStock} suất`
                                  : "Không giới hạn"}
                              </span>
                            ) : (
                              <span
                                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-[11px] ${
                                  p.available_keys > 0
                                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                    : "border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-300"
                                }`}
                              >
                                <KeyRound className="h-3 w-3" />
                                <span>Kho: {p.available_keys}</span>
                              </span>
                            ))}
                          {isAuto &&
                            !isFixedAuto &&
                            productPoolMap[p.id] &&
                            poolNameMap.get(productPoolMap[p.id]!) && (
                              <span className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10.5px] font-medium text-[#1447E6]">
                                <Link2 className="h-3 w-3" />
                                <span>
                                  {poolNameMap.get(productPoolMap[p.id]!)}
                                </span>
                              </span>
                            )}
                          {isManualLike && finiteStock !== null && (
                            <span
                              className={`inline-flex rounded-lg border px-2 py-0.5 font-mono text-[11px] ${
                                finiteStock > 0
                                  ? "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                                  : "border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-300"
                              }`}
                            >
                              Còn {finiteStock} suất
                            </span>
                          )}
                          {(stockStatus.health === "out_of_stock" ||
                            stockStatus.health === "low_stock") && (
                            <span
                              className={`inline-flex rounded-lg border px-2 py-0.5 text-[10px] font-semibold ${
                                stockStatus.health === "out_of_stock"
                                  ? "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                  : "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                              }`}
                            >
                              {stockStatus.label}
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleToggleQuickFlag(p, "is_on_sale")}
                            className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
                              p.is_on_sale
                                ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                            }`}
                          >
                            {p.is_on_sale ? "Đang bán" : "Ngừng bán"}
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleToggleQuickFlag(p, "is_visible")}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] disabled:cursor-not-allowed disabled:opacity-50 ${
                              p.is_visible
                                ? "border-slate-200 bg-white text-slate-800"
                                : "border-slate-500/30 bg-slate-500/10 text-slate-400"
                            }`}
                          >
                            {p.is_visible ? "Hiện" : "Ẩn"}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-slate-200 pt-2.5">
                          <button
                            type="button"
                            onClick={() => setPreviewTarget(p)}
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-[#1447E6] hover:border-blue-200"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Xem trước</span>
                          </button>
                          {isAuto && !isFixedAuto && permissions.canKeys && (
                            <button
                              type="button"
                              onClick={() => {
                                setFeedback(null);
                                setQuickKeyTarget(p);
                                setQuickRawKeys("");
                              }}
                              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-500/15 px-3 py-1.5 font-medium text-emerald-700 hover:bg-emerald-500/25"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                              <span>Nạp kho</span>
                            </button>
                          )}
                          {permissions.canProducts && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditProduct(p)}
                                className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-slate-800 hover:border-slate-200"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                <span>Sửa</span>
                              </button>
                              {isOwnerAdmin && (
                                isConfirmingDelete ? (
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() => handleConfirmDeleteProduct(p.id)}
                                    className="min-h-9 rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-500"
                                  >
                                    Chắc chắn xóa?
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteProductId(p.id)}
                                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-rose-200 bg-red-500/10 px-3 py-1.5 text-rose-700 hover:bg-red-500/20"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    <span>Xóa</span>
                                  </button>
                                )
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 uppercase text-slate-500">
                      {isOwnerAdmin && permissions.canProducts && (
                        <th scope="col" className="w-8 py-2.5 pr-2 font-medium">
                          <input
                            type="checkbox"
                            aria-label="Chọn tất cả sản phẩm trên trang này"
                            data-testid="admin-products-select-all"
                            checked={
                              products.length > 0 &&
                              products.every((p) => selectedProductIdSet.has(p.id))
                            }
                            onChange={toggleAllProductsOnPage}
                            className="h-4 w-4 rounded border-slate-300 accent-[var(--accent-primary)]"
                          />
                        </th>
                      )}
                      <th scope="col" className="py-2.5 pr-4 font-medium">Sản phẩm</th>
                      <th scope="col" className="py-2.5 pr-4 font-medium">Cách giao đơn</th>
                      <th scope="col" className="py-2.5 pr-4 font-medium">Giá bán</th>
                      <th scope="col" className="py-2.5 pr-4 font-medium">Trạng thái</th>
                      <th scope="col" className="py-2.5 text-right font-medium">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {products.map((p) => {
                      const mode: ProductMode = p.product_mode ?? "paid_auto";
                      const modeBadge = PRODUCT_MODE_BADGE[mode];
                      const isConfirmingDelete = confirmDeleteProductId === p.id;
                      const isAuto = mode === "paid_auto";
                      const isFixedAuto = isFixedAutoProduct(p);
                      const isManualLike = mode === "paid_manual" || mode === "service";
                      const finiteStock = getRemainingStockLimit(p);
                      const customFieldsCount = isManualLike
                        ? parseServiceFields(p.service_fields).length
                        : 0;
                      const stockStatus = classifyProductStockHealth(p);

                      return (
                        <tr key={p.id} className="text-slate-800">
                          {isOwnerAdmin && permissions.canProducts && (
                            <td className="py-3 pr-2 align-top">
                              <input
                                type="checkbox"
                                aria-label={`Chọn sản phẩm ${p.name}`}
                                checked={selectedProductIdSet.has(p.id)}
                                onChange={() => toggleProductSelection(p.id)}
                                className="mt-1 h-4 w-4 rounded border-slate-300 accent-[var(--accent-primary)]"
                              />
                            </td>
                          )}
                          <td className="py-3 pr-4 align-top">
                            <div className="flex items-center gap-3">
                              {p.thumbnail_url ? (
                                <Image
                                  src={p.thumbnail_url}
                                  alt={p.name}
                                  width={44}
                                  height={44}
                                  className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 object-cover"
                                />
                              ) : (
                                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500">
                                  <Package className="h-4 w-4" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900">{p.name}</p>
                                <p className="mt-0.5 text-[11px] text-slate-500">
                                  {p.category_id
                                    ? categoryNameMap.get(p.category_id) ?? "Danh mục"
                                    : "Chưa phân loại"}{" "}
                                  · <span className="font-mono">/{p.slug}</span>
                                </p>
                                {(p.variant_group || p.variant_label) && (
                                  <div className="mt-1 flex flex-wrap items-center gap-1">
                                    {p.variant_label && (
                                      <span className="inline-flex rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#1447E6]">
                                        Gói: {p.variant_label}
                                      </span>
                                    )}
                                    {p.variant_group && (
                                      <span className="inline-flex rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                                        Nhóm: {p.variant_group}
                                        {p.hide_from_store_grid ? " (gói phụ)" : " (thẻ chính)"}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="py-3 pr-4 align-top">
                            <div className="flex flex-col items-start gap-1.5">
                              <span
                                className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${modeBadge.className}`}
                              >
                                {modeBadge.label}
                              </span>
                              {customFieldsCount > 0 && (
                                <span className="inline-flex rounded-md border border-sky-200 bg-sky-500/10 px-2 py-0.5 text-[11px] text-sky-700">
                                  +{customFieldsCount} ô nhập
                                </span>
                              )}
                              {isAuto && (
                                isFixedAuto ? (
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-[11px] ${
                                      finiteStock === 0
                                        ? "border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-300"
                                        : "border-cyan-500/35 bg-cyan-500/10 text-sky-700 dark:text-sky-300"
                                    }`}
                                  >
                                    {finiteStock !== null
                                      ? `Có sẵn · Còn ${finiteStock} suất`
                                      : "Có sẵn · Không giới hạn"}
                                  </span>
                                ) : permissions.canKeys ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setFeedback(null);
                                      setQuickKeyTarget(p);
                                      setQuickRawKeys("");
                                    }}
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-[11px] ${
                                      p.available_keys > 0
                                        ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                        : "border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-300"
                                    }`}
                                  >
                                    <KeyRound className="h-3 w-3" />
                                    <span>Kho: {p.available_keys} mục</span>
                                  </button>
                                ) : (
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-[11px] ${
                                      p.available_keys > 0
                                        ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                        : "border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-300"
                                    }`}
                                  >
                                    <KeyRound className="h-3 w-3" />
                                    <span>Kho: {p.available_keys} mục</span>
                                  </span>
                                )
                              )}
                              {isAuto &&
                                !isFixedAuto &&
                                productPoolMap[p.id] &&
                                poolNameMap.get(productPoolMap[p.id]!) && (
                                  <span className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10.5px] font-medium text-[#1447E6]">
                                    <Link2 className="h-3 w-3" />
                                    <span>
                                      Kho chung: {poolNameMap.get(productPoolMap[p.id]!)}
                                    </span>
                                  </span>
                                )}
                              {isManualLike && finiteStock !== null && (
                                <span
                                  className={`inline-flex rounded-lg border px-2 py-0.5 font-mono text-[11px] ${
                                    finiteStock > 0
                                      ? "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                                      : "border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-300"
                                  }`}
                                >
                                  Còn {finiteStock} suất
                                </span>
                              )}
                              {(stockStatus.health === "out_of_stock" ||
                                stockStatus.health === "low_stock") && (
                                <span
                                  className={`inline-flex rounded-lg border px-2 py-0.5 text-[10px] font-semibold ${
                                    stockStatus.health === "out_of_stock"
                                      ? "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                      : "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                                  }`}
                                >
                                  {stockStatus.label}
                                  {stockStatus.health === "low_stock" &&
                                  stockStatus.threshold > 0
                                    ? ` (≤${stockStatus.threshold})`
                                    : ""}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3 pr-4 align-top">
                            {quickPriceTargetId === p.id ? (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  handleSaveQuickPrice(p);
                                }}
                                className="flex items-center gap-1"
                              >
                                <input
                                  type="number"
                                  min={0}
                                  step={1000}
                                  aria-label={`Sửa nhanh giá ${p.name}`}
                                  value={quickPriceDraft}
                                  onChange={(e) =>
                                    setQuickPriceDraft(e.target.value)
                                  }
                                  className="h-7 w-24 rounded-md border border-[var(--accent-primary)] bg-white px-1.5 font-mono text-xs font-semibold text-slate-900"
                                />
                                <button
                                  type="submit"
                                  disabled={isPending}
                                  aria-label="Lưu giá mới"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label="Hủy sửa giá"
                                  onClick={() => {
                                    setQuickPriceTargetId(null);
                                    setQuickPriceDraft("");
                                  }}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-600"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                </button>
                              </form>
                            ) : (
                              <div className="flex items-center gap-1 whitespace-nowrap">
                                <p className="font-mono font-semibold text-[#1447E6] tabular-nums whitespace-nowrap">
                                  {p.price.toLocaleString("vi-VN")} ₫
                                </p>
                                {permissions.canProducts &&
                                  mode !== "free_direct" &&
                                  mode !== "free_link" && (
                                    <button
                                      type="button"
                                      data-testid={`quick-price-edit-${p.slug}`}
                                      aria-label={`Sửa nhanh giá ${p.name}`}
                                      title="Sửa nhanh giá bán"
                                      onClick={() => {
                                        setQuickPriceTargetId(p.id);
                                        setQuickPriceDraft(String(p.price));
                                      }}
                                      className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-[var(--accent-primary)]"
                                    >
                                      <Pencil className="h-3 w-3" />
                                    </button>
                                  )}
                              </div>
                            )}
                            <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                              Đã bán: {p.sold_count.toLocaleString("vi-VN")}
                            </p>
                          </td>

                          <td className="py-3 pr-4 align-top">
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleToggleQuickFlag(p, "is_on_sale")}
                                className={`rounded-lg border px-2 py-1 text-[11px] font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
                                  p.is_on_sale
                                    ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                    : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                                }`}
                              >
                                {p.is_on_sale ? "Đang bán" : "Ngừng bán"}
                              </button>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleToggleQuickFlag(p, "is_visible")}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] disabled:cursor-not-allowed disabled:opacity-50 ${
                                  p.is_visible
                                    ? "border-slate-200 bg-slate-50 text-slate-800"
                                    : "border-slate-500/30 bg-slate-500/10 text-slate-400"
                                }`}
                              >
                                {p.is_visible ? (
                                  <>
                                    <Eye className="h-3 w-3" />
                                    <span>Hiện</span>
                                  </>
                                ) : (
                                  <>
                                    <EyeOff className="h-3 w-3" />
                                    <span>Ẩn</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </td>

                          <td className="py-3 text-right align-top">
                            <div className="inline-flex flex-wrap justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setPreviewTarget(p)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-medium text-[#1447E6] hover:border-blue-200"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>Xem trước</span>
                              </button>
                              {isAuto && !isFixedAuto && permissions.canKeys && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFeedback(null);
                                    setQuickKeyTarget(p);
                                    setQuickRawKeys("");
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-500/15 px-2.5 py-1.5 font-medium text-emerald-700 hover:bg-emerald-500/25"
                                >
                                  <KeyRound className="h-3.5 w-3.5" />
                                  <span>Nạp kho</span>
                                </button>
                              )}
                              {permissions.canProducts && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditProduct(p)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800 hover:border-[var(--accent-primary)]/45 hover:text-[var(--accent-primary)]"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                    <span>Sửa</span>
                                  </button>
                                  {isOwnerAdmin && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={isPending}
                                        title="Nhân bản thành sản phẩm mới (nháp ẩn)"
                                        onClick={() => handleDuplicateProduct(p.id)}
                                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-slate-700 hover:border-[var(--accent-primary)]/45 hover:text-[var(--accent-primary)] disabled:opacity-50"
                                      >
                                        <Copy className="h-3.5 w-3.5" />
                                        <span className="sr-only sm:not-sr-only">Nhân bản</span>
                                      </button>
                                      {isConfirmingDelete ? (
                                        <button
                                          type="button"
                                          disabled={isPending}
                                          onClick={() => handleConfirmDeleteProduct(p.id)}
                                          className="rounded-lg bg-red-600 px-2.5 py-1.5 font-semibold text-white hover:bg-red-500"
                                        >
                                          Chắc chắn xóa?
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteProductId(p.id)}
                                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-red-500/10 px-2.5 py-1.5 text-rose-700 hover:bg-red-500/20"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                          <span>Xóa</span>
                                        </button>
                                      )}
                                    </>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
                  </>
                )}
              </>
            )}
          </>
        )}

        {activeTab === "keys" && (
          <div className="space-y-4 text-xs">
            {/* Standalone Pre-Created Key Pools Section */}
            <div
              data-testid="standalone-key-pools-section"
              className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-start gap-2">
                  <Layers className="mt-0.5 h-4 w-4 shrink-0 text-[#1447E6]" />
                  <div>
                    <p className="font-semibold text-slate-900">
                      Kho key tạo sẵn ({keyPools.length})
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Tạo kho và nạp sẵn key trước, rồi gắn vào 1 hoặc nhiều sản phẩm sau. Phân phối FIFO chặt chẽ, chống trùng key.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPoolCreateOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid,#193CB8)] px-3.5 py-2 font-semibold text-white transition hover:brightness-110"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{poolCreateOpen ? "Đóng form" : "Tạo kho mới"}</span>
                </button>
              </div>

              {poolCreateOpen && (
                <form
                  onSubmit={handleCreateKeyPool}
                  className="grid gap-2.5 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-3 sm:items-end"
                >
                  <div className="space-y-1">
                    <label
                      htmlFor="new-key-pool-name"
                      className="block text-[11px] font-medium text-slate-700"
                    >
                      Tên kho key *
                    </label>
                    <input
                      id="new-key-pool-name"
                      type="text"
                      required
                      maxLength={120}
                      value={newPoolName}
                      onChange={(e) => setNewPoolName(e.target.value)}
                      placeholder="VD: Kho Key VIP 30 Ngày · Đợt T12"
                      className="min-h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-slate-900"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="new-key-pool-desc"
                      className="block text-[11px] font-medium text-slate-700"
                    >
                      Ghi chú (tùy chọn)
                    </label>
                    <input
                      id="new-key-pool-desc"
                      type="text"
                      maxLength={500}
                      value={newPoolDesc}
                      onChange={(e) => setNewPoolDesc(e.target.value)}
                      placeholder="VD: Nguồn đối tác A, dùng chung gói 1 tháng"
                      className="min-h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-slate-900"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={isPending || !newPoolName.trim()}
                      className="min-h-10 flex-1 rounded-lg bg-[var(--accent-solid,#193CB8)] px-3.5 py-2 font-semibold text-white hover:brightness-110 disabled:opacity-50"
                    >
                      {isPending ? "Đang tạo..." : "Lưu kho mới"}
                    </button>
                  </div>
                </form>
              )}

              {keyPools.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 bg-white px-3 py-4 text-center text-[11px] text-slate-500">
                  Chưa có kho key tạo sẵn nào. Bấm <strong>Tạo kho mới</strong> để nạp sẵn key ngay cả khi chưa tạo sản phẩm.
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {keyPools.map((pool) => {
                    const isEditing = editingPoolId === pool.id;
                    const isConfirmingPoolDelete = confirmDeletePoolId === pool.id;
                    const canDeletePool =
                      pool.linkedProducts.length === 0 &&
                      pool.soldCount === 0 &&
                      pool.revokedCount === 0;
                    const linkableProducts = autoProductOptions.filter(
                      (opt) => productPoolMap[opt.id] !== pool.id
                    );
                    const isSelectedPool = selectedPoolId === pool.id;

                    return (
                      <div
                        key={pool.id}
                        className={`flex flex-col justify-between gap-2.5 rounded-xl border bg-white p-3.5 transition ${
                          isSelectedPool
                            ? "border-[#1447E6] ring-1 ring-[#1447E6]/30"
                            : "border-slate-200"
                        }`}
                      >
                        <div className="space-y-2">
                          {isEditing ? (
                            <div className="space-y-2">
                              <input
                                type="text"
                                maxLength={120}
                                value={editPoolName}
                                onChange={(e) => setEditPoolName(e.target.value)}
                                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                              />
                              <input
                                type="text"
                                maxLength={500}
                                value={editPoolDesc}
                                onChange={(e) => setEditPoolDesc(e.target.value)}
                                placeholder="Ghi chú ngắn..."
                                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700"
                              />
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isPending || !editPoolName.trim()}
                                  onClick={() => handleSavePoolEdit(pool)}
                                  className="rounded-lg bg-[var(--accent-solid,#193CB8)] px-2.5 py-1 text-[11px] font-semibold text-white"
                                >
                                  Lưu
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingPoolId(null)}
                                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600"
                                >
                                  Hủy
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="truncate font-semibold text-slate-900">
                                    {pool.name}
                                  </p>
                                </div>
                                {pool.description && (
                                  <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">
                                    {pool.description}
                                  </p>
                                )}
                              </div>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleTogglePoolActive(pool)}
                                title={
                                  pool.is_active
                                    ? "Bấm để tạm dừng phát key từ kho này"
                                    : "Bấm để mở lại phân phối key từ kho này"
                                }
                                className={`shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold transition ${
                                  pool.is_active
                                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700"
                                    : "border-slate-300 bg-slate-100 text-slate-600"
                                }`}
                              >
                                {pool.is_active ? "Đang mở" : "Tạm tắt"}
                              </button>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                            <span
                              className={`rounded-md border px-2 py-0.5 font-semibold ${
                                pool.availableCount > 0 && pool.is_active
                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700"
                                  : "border-rose-500/30 bg-rose-500/10 text-rose-700"
                              }`}
                            >
                              Còn {pool.availableCount}
                            </span>
                            <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-600">
                              Đã bán {pool.soldCount}
                            </span>
                            {pool.revokedCount > 0 && (
                              <span className="rounded-md border border-amber-200 bg-amber-500/10 px-2 py-0.5 text-amber-800">
                                Thu hồi {pool.revokedCount}
                              </span>
                            )}
                          </div>

                          {/* Linked products list + quick link selector */}
                          <div className="space-y-1.5 border-t border-slate-100 pt-2">
                            {pool.linkedProducts.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {pool.linkedProducts.map((lp) => (
                                  <span
                                    key={lp.id}
                                    className="inline-flex max-w-full items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10.5px] font-medium text-[#1447E6]"
                                  >
                                    <Link2 className="h-3 w-3 shrink-0" />
                                    <span className="truncate">{lp.name}</span>
                                    {permissions.canProducts && (
                                      <button
                                        type="button"
                                        disabled={isPending}
                                        aria-label={`Gỡ sản phẩm ${lp.name} khỏi kho ${pool.name}`}
                                        title="Gỡ liên kết sản phẩm này"
                                        onClick={() =>
                                          handleLinkProductToPool(lp.id, null)
                                        }
                                        className="ml-0.5 rounded p-0.5 text-slate-500 hover:bg-blue-100 hover:text-rose-700"
                                      >
                                        <Unlink className="h-3 w-3" />
                                      </button>
                                    )}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <p className="text-[11px] text-slate-500">
                                Chưa gắn sản phẩm nào (có thể nạp key trước).
                              </p>
                            )}

                            {permissions.canProducts && linkableProducts.length > 0 && (
                              <select
                                aria-label={`Gắn sản phẩm vào kho ${pool.name}`}
                                defaultValue=""
                                disabled={isPending}
                                onChange={(e) => {
                                  const nextProductId = e.target.value;
                                  if (!nextProductId) return;
                                  e.target.value = "";
                                  handleLinkProductToPool(nextProductId, pool.id);
                                }}
                                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700"
                              >
                                <option value="">+ Gắn vào sản phẩm tự động...</option>
                                {linkableProducts.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    {opt.name}
                                    {productPoolMap[opt.id] ? " (đổi kho)" : ""}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 pt-2">
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setImportTargetValue(`pool:${pool.id}`);
                                const el = document.getElementById("quick-import-keys-textarea");
                                el?.focus();
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-500/20"
                            >
                              <KeyRound className="h-3 w-3" />
                              <span>Nạp key</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                pushFilters({
                                  tab: "keys",
                                  poolId: isSelectedPool ? "" : pool.id,
                                  productId: "",
                                })
                              }
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                                isSelectedPool
                                  ? "border-[#1447E6] bg-blue-50 text-[#1447E6]"
                                  : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300"
                              }`}
                            >
                              <Eye className="h-3 w-3" />
                              <span>{isSelectedPool ? "Đang xem" : "Xem key"}</span>
                            </button>
                            {!isEditing && (
                              <button
                                type="button"
                                aria-label={`Sửa tên kho ${pool.name}`}
                                onClick={() => {
                                  setEditingPoolId(pool.id);
                                  setEditPoolName(pool.name);
                                  setEditPoolDesc(pool.description);
                                }}
                                className="rounded-lg border border-slate-200 bg-slate-50 p-1 text-slate-600 hover:text-slate-900"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                            )}
                          </div>

                          {isConfirmingPoolDelete ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleDeleteKeyPool(pool.id)}
                                className="rounded-lg bg-red-600 px-2 py-1 text-[11px] font-semibold text-white"
                              >
                                Xóa?
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeletePoolId(null)}
                                className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] text-slate-600"
                              >
                                Hủy
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isPending || !canDeletePool}
                              title={
                                pool.linkedProducts.length > 0
                                  ? "Hãy gỡ liên kết sản phẩm trước khi xóa kho"
                                  : pool.soldCount > 0 || pool.revokedCount > 0
                                    ? "Kho đã có key lịch sử đã bán, hãy bấm Tạm tắt thay vì xóa"
                                    : "Xóa kho key trống / chưa bán"
                              }
                              onClick={() => setConfirmDeletePoolId(pool.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-red-500/10 px-2 py-1 text-[11px] text-rose-700 hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Xóa</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <form
              onSubmit={handleImportKeysTabSubmit}
              className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900">
                    Nạp nhanh vào kho tự động (mỗi dòng 1 key / tài khoản)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Xuất lần lượt từ trên xuống dưới (FIFO), tự bỏ qua dòng trùng. Chọn kho tạo sẵn hoặc sản phẩm cụ thể.
                  </p>
                </div>
                {rawKeysText.trim() && (
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-emerald-700">
                      {keyStats.validUniqueKeys.length} hợp lệ
                      {keyStats.duplicateCount > 0
                        ? ` · ${keyStats.duplicateCount} trùng`
                        : ""}
                    </span>
                    {keyStats.duplicateCount > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setRawKeysText(keyStats.validUniqueKeys.join("\n"))
                        }
                        className="rounded-lg border border-amber-200 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-500/20"
                      >
                        Lọc trùng
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3 md:items-start">
                <select
                  aria-label="Chọn kho hoặc sản phẩm nạp key"
                  value={importTargetValue}
                  onChange={(e) => setImportTargetValue(e.target.value)}
                  className="min-h-11 w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                >
                  {keyPools.length === 0 && autoProductOptions.length === 0 ? (
                    <option value="">
                      Hãy tạo kho key mới hoặc tạo sản phẩm tự động trước
                    </option>
                  ) : (
                    <>
                      {keyPools.length > 0 && (
                        <optgroup label="Kho key tạo sẵn">
                          {keyPools.map((pool) => (
                            <option key={pool.id} value={`pool:${pool.id}`}>
                              [Kho] {pool.name} ({pool.availableCount} còn)
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {autoProductOptions.length > 0 && (
                        <optgroup label="Theo sản phẩm tự động">
                          {autoProductOptions.map((opt) => {
                            const linkedPoolId = productPoolMap[opt.id];
                            const linkedPoolName = linkedPoolId
                              ? poolNameMap.get(linkedPoolId)
                              : null;
                            return (
                              <option key={opt.id} value={`product:${opt.id}`}>
                                {opt.name}
                                {linkedPoolName ? ` → Kho: ${linkedPoolName}` : ""}
                              </option>
                            );
                          })}
                        </optgroup>
                      )}
                    </>
                  )}
                </select>
                <div className="min-w-0 space-y-2 md:col-span-2">
                  <textarea
                    id="quick-import-keys-textarea"
                    rows={3}
                    value={rawKeysText}
                    onChange={(e) => setRawKeysText(e.target.value)}
                    placeholder="Dán mỗi dòng 1 key, tài khoản (user|pass) hoặc link..."
                    className="w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-800 hover:border-slate-300">
                      <FileUp className="h-3.5 w-3.5 text-sky-700" />
                      <span>
                        {uploadingKeyAsset ? "Đang tải..." : "+ Ảnh / Tệp (≤4MB)"}
                      </span>
                      <input
                        type="file"
                        disabled={uploadingKeyAsset}
                        onChange={(e) => {
                          void handleUploadQueueLineAsset(e.target.files?.[0], "tab");
                          e.target.value = "";
                        }}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={isPending || !importTargetValue || !rawKeysText.trim()}
                      className="shrink-0 rounded-xl bg-[var(--accent-solid,#193CB8)] px-4 py-2 font-semibold text-white hover:brightness-110 disabled:opacity-50"
                    >
                      Nạp kho
                    </button>
                  </div>
                </div>
              </div>
            </form>

            {keys.length === 0 ? (
              <p className="py-8 text-center text-slate-500">
                Chưa có key nào trong bộ lọc này.
              </p>
            ) : (
              <>
                {/* Mobile Key Cards (<768px) */}
                <div className="space-y-2.5 md:hidden">
                  {keys.map((k, idx) => {
                    const isRevealed = Boolean(revealedKeyIds[k.id]);
                    const isConfirmingKeyDelete = confirmDeleteKeyId === k.id;
                    return (
                      <div
                        key={k.id}
                        className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold text-slate-900">
                            <span className="mr-1.5 font-mono text-[11px] text-slate-500">
                              #{(currentPage - 1) * DEFAULT_PAGE_SIZE + idx + 1}
                            </span>
                            {k.productName}
                            {k.poolName && k.product_id && (
                              <span className="ml-1.5 inline-flex rounded border border-blue-200 bg-blue-50 px-1.5 py-0.2 text-[10px] font-medium text-[#1447E6]">
                                {k.poolName}
                              </span>
                            )}
                          </span>
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${
                              k.status === "available"
                                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                : k.status === "sold"
                                  ? "border-slate-200 bg-slate-100/80 text-slate-600"
                                  : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                            }`}
                          >
                            {k.status === "available"
                              ? "Chưa bán"
                              : k.status === "sold"
                                ? "Đã bán"
                                : "Đã thu hồi"}
                          </span>
                        </div>
                        <p className="break-all rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-emerald-700">
                          {isRevealed ? k.key_value : maskKeyForTable(k.key_value)}
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label={isRevealed ? "Ẩn nội dung key" : "Hiện nội dung key"}
                              onClick={() =>
                                setRevealedKeyIds((prev) => ({
                                  ...prev,
                                  [k.id]: !prev[k.id],
                                }))
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700"
                            >
                              {isRevealed ? (
                                <EyeOff className="h-3 w-3" />
                              ) : (
                                <Eye className="h-3 w-3" />
                              )}
                              <span>{isRevealed ? "Ẩn" : "Xem"}</span>
                            </button>
                            <button
                              type="button"
                              aria-label="Sao chép key"
                              onClick={() => {
                                if (navigator.clipboard?.writeText) {
                                  void navigator.clipboard.writeText(k.key_value);
                                  setFeedback({
                                    type: "success",
                                    text: "Đã sao chép dòng kho vào bộ nhớ tạm.",
                                  });
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700"
                            >
                              <Copy className="h-3 w-3" />
                              <span>Copy</span>
                            </button>
                          </div>
                          {k.status === "available" &&
                            (isConfirmingKeyDelete ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() => {
                                    setFeedback(null);
                                    startTransition(async () => {
                                      const res = await deleteAvailableKeyAction(k.id);
                                      setFeedback({
                                        type: res.ok ? "success" : "error",
                                        text: res.message,
                                      });
                                      setConfirmDeleteKeyId(null);
                                      if (res.ok) router.refresh();
                                    });
                                  }}
                                  className="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                                >
                                  Xóa
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKeyId(null)}
                                  className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] text-slate-600"
                                >
                                  Hủy
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => setConfirmDeleteKeyId(k.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-red-500/10 px-2 py-1 text-[11px] text-rose-700"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Xóa</span>
                              </button>
                            ))}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Key Table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-slate-200 uppercase text-slate-500">
                        <th scope="col" className="py-2 pr-3 font-medium">Thứ tự</th>
                        <th scope="col" className="py-2 pr-4 font-medium">Kho / Sản phẩm</th>
                        <th scope="col" className="py-2 pr-4 font-medium">Nội dung bàn giao</th>
                        <th scope="col" className="py-2 pr-4 font-medium">Trạng thái</th>
                        <th scope="col" className="py-2 text-right font-medium">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {keys.map((k, idx) => {
                        const isRevealed = Boolean(revealedKeyIds[k.id]);
                        const isConfirmingKeyDelete = confirmDeleteKeyId === k.id;
                        return (
                          <tr key={k.id} className="text-slate-800">
                            <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-500">
                              #{(currentPage - 1) * DEFAULT_PAGE_SIZE + idx + 1}
                            </td>
                            <td className="py-2.5 pr-4">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span>{k.productName}</span>
                                {k.poolName && k.product_id && (
                                  <span className="inline-flex rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-[#1447E6]">
                                    Kho: {k.poolName}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 pr-4 font-mono text-emerald-700">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="max-w-md break-all">
                                  {isRevealed ? k.key_value : maskKeyForTable(k.key_value)}
                                </span>
                                <button
                                  type="button"
                                  aria-label={isRevealed ? "Ẩn nội dung key" : "Hiện nội dung key"}
                                  onClick={() =>
                                    setRevealedKeyIds((prev) => ({
                                      ...prev,
                                      [k.id]: !prev[k.id],
                                    }))
                                  }
                                  className="rounded border border-slate-200 bg-slate-50 p-1 text-slate-600 hover:border-slate-200 hover:text-slate-900"
                                >
                                  {isRevealed ? (
                                    <EyeOff className="h-3 w-3" />
                                  ) : (
                                    <Eye className="h-3 w-3" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  aria-label="Sao chép key"
                                  onClick={() => {
                                    if (navigator.clipboard?.writeText) {
                                      void navigator.clipboard.writeText(k.key_value);
                                      setFeedback({
                                        type: "success",
                                        text: "Đã sao chép dòng kho vào bộ nhớ tạm.",
                                      });
                                    }
                                  }}
                                  className="rounded border border-slate-200 bg-slate-50 p-1 text-slate-600 hover:border-slate-200 hover:text-slate-900"
                                >
                                  <Copy className="h-3 w-3" />
                                </button>
                              </div>
                            </td>
                            <td className="py-2.5 pr-4">
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[11px] ${
                                  k.status === "available"
                                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                    : k.status === "sold"
                                      ? "border-slate-200 bg-slate-100/80 text-slate-600"
                                      : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                                }`}
                              >
                                {k.status === "available"
                                  ? "Chưa bán"
                                  : k.status === "sold"
                                    ? "Đã bán"
                                    : "Đã thu hồi"}
                              </span>
                            </td>
                            <td className="py-2.5 text-right">
                              {k.status === "available" && (
                                isConfirmingKeyDelete ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={isPending}
                                      onClick={() => {
                                        setFeedback(null);
                                        startTransition(async () => {
                                          const res = await deleteAvailableKeyAction(k.id);
                                          setFeedback({
                                            type: res.ok ? "success" : "error",
                                            text: res.message,
                                          });
                                          setConfirmDeleteKeyId(null);
                                          if (res.ok) router.refresh();
                                        });
                                      }}
                                      className="rounded-lg bg-red-600 px-2.5 py-1 font-semibold text-white hover:bg-red-500"
                                    >
                                      Xác nhận xóa
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteKeyId(null)}
                                      className="rounded-lg border border-slate-200 px-2 py-1 text-slate-600"
                                    >
                                      Hủy
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() => setConfirmDeleteKeyId(k.id)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-red-500/10 px-2.5 py-1 text-rose-700 hover:bg-red-500/20"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                    <span>Xóa</span>
                                  </button>
                                )
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}

        {activeTab === "categories" && (
          <div className="space-y-4 text-xs">
            {!isOwnerAdmin && (
              <AdminReadOnlyBanner
                title="Chế độ Chỉ xem — Danh mục cửa hàng"
                description="Bạn có thể xem danh sách danh mục game hiện tại. Chỉ Chủ shop mới được tạo, sửa, sắp xếp hoặc xóa danh mục."
              />
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-slate-500">
                Mỗi danh mục tương ứng 1 Tựa Game trên Game Hub &amp; bộ lọc Cửa hàng.
              </p>
              {isOwnerAdmin && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isPending}
                    data-testid="seed-game-categories-btn"
                    onClick={() => {
                      setFeedback(null);
                      startTransition(async () => {
                        const res = await seedDefaultGameCategoriesAction();
                        setFeedback({
                          type: res.ok ? "success" : "error",
                          text: res.message,
                        });
                        if (res.ok) router.refresh();
                      });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 font-semibold text-[#1447E6] transition hover:bg-blue-100 disabled:opacity-50"
                  >
                    <Gamepad2 className="h-4 w-4" aria-hidden="true" />
                    <span>Tạo nhanh 4 danh mục Game chuẩn</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFeedback(null);
                      setCategoryForm(EMPTY_CATEGORY_FORM);
                      setCategoryModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid,#193CB8)] px-4 py-2 font-semibold text-white"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Thêm danh mục</span>
                  </button>
                </div>
              )}
            </div>

            {categories.length === 0 ? (
              <p className="py-8 text-center text-slate-500">
                Chưa có danh mục nào.
              </p>
            ) : (
              <>
              {/* Mobile Category Cards */}
              <div className="space-y-2.5 md:hidden">
                {categories.map((cat, idx) => (
                  <div
                    key={`mob-cat-${cat.id}`}
                    className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">{cat.name}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                          /{cat.slug} · {categoryProductCounts[cat.id] ?? 0} SP
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] ${
                          cat.is_visible
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700"
                            : "border-slate-200 bg-white text-slate-500"
                        }`}
                      >
                        {cat.is_visible ? "Đang hiện" : "Đang ẩn"}
                      </span>
                    </div>
                    {isOwnerAdmin && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isPending || idx === 0}
                          aria-label={`Đưa ${cat.name} lên trên`}
                          onClick={() => {
                            setFeedback(null);
                            startTransition(async () => {
                              const res = await reorderCategoryAction(cat.id, "up");
                              setFeedback({ type: res.ok ? "success" : "error", text: res.message });
                              if (res.ok) router.refresh();
                            });
                          }}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-800 disabled:opacity-35"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isPending || idx === categories.length - 1}
                          aria-label={`Đưa ${cat.name} xuống dưới`}
                          onClick={() => {
                            setFeedback(null);
                            startTransition(async () => {
                              const res = await reorderCategoryAction(cat.id, "down");
                              setFeedback({ type: res.ok ? "success" : "error", text: res.message });
                              if (res.ok) router.refresh();
                            });
                          }}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-800 disabled:opacity-35"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setFeedback(null);
                            setCategoryForm({
                              id: cat.id,
                              name: cat.name,
                              slug: cat.slug,
                              description: cat.description ?? "",
                              sort_order: String(cat.sort_order),
                              is_visible: cat.is_visible,
                            });
                            setCategoryModalOpen(true);
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-800"
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => setConfirmDeleteCategoryId(cat.id)}
                          className="rounded-lg border border-rose-200 bg-red-500/10 px-2.5 py-1.5 text-rose-700"
                        >
                          Xóa
                        </button>
                      </div>
                    </div>
                    )}
                  </div>
                ))}
              </div>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-slate-200 uppercase text-slate-500">
                      <th scope="col" className="py-2 pr-4 font-medium">Danh mục</th>
                      <th scope="col" className="py-2 pr-4 font-medium">Sản phẩm</th>
                      <th scope="col" className="py-2 pr-4 font-medium">Vị trí hiển thị</th>
                      <th scope="col" className="py-2 pr-4 font-medium">Hiển thị</th>
                      {isOwnerAdmin && (
                        <th scope="col" className="py-2 text-right font-medium">Thao tác</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {categories.map((cat, idx) => (
                      <tr key={cat.id}>
                        <td className="py-3 pr-4">
                          <p className="font-semibold text-slate-900">{cat.name}</p>
                          {cat.description ? (
                            <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500">
                              {cat.description}
                            </p>
                          ) : (
                            <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                              /{cat.slug}
                            </p>
                          )}
                        </td>
                        <td className="py-3 pr-4 font-mono text-slate-600 tabular-nums">
                          {categoryProductCounts[cat.id] ?? 0} SP
                        </td>
                        <td className="py-3 pr-4">
                          {isOwnerAdmin ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isPending || idx === 0}
                              aria-label={`Đưa ${cat.name} lên trên`}
                              onClick={() => {
                                setFeedback(null);
                                startTransition(async () => {
                                  const res = await reorderCategoryAction(cat.id, "up");
                                  setFeedback({ type: res.ok ? "success" : "error", text: res.message });
                                  if (res.ok) router.refresh();
                                });
                              }}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-200 disabled:opacity-35"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isPending || idx === categories.length - 1}
                              aria-label={`Đưa ${cat.name} xuống dưới`}
                              onClick={() => {
                                setFeedback(null);
                                startTransition(async () => {
                                  const res = await reorderCategoryAction(cat.id, "down");
                                  setFeedback({ type: res.ok ? "success" : "error", text: res.message });
                                  if (res.ok) router.refresh();
                                });
                              }}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-200 disabled:opacity-35"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          ) : (
                            <span className="font-mono text-slate-500">#{cat.sort_order}</span>
                          )}
                        </td>
                        <td className="py-3 pr-4">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] ${
                              cat.is_visible
                                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                : "border-slate-200 bg-slate-100/80 text-slate-500"
                            }`}
                          >
                            {cat.is_visible ? "Đang hiện" : "Đang ẩn"}
                          </span>
                        </td>
                        {isOwnerAdmin && (
                        <td className="py-3 text-right">
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setFeedback(null);
                                setCategoryForm({
                                  id: cat.id,
                                  name: cat.name,
                                  slug: cat.slug,
                                  description: cat.description ?? "",
                                  sort_order: String(cat.sort_order),
                                  is_visible: cat.is_visible,
                                });
                                setCategoryModalOpen(true);
                              }}
                              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800"
                            >
                              Sửa
                            </button>
                            {confirmDeleteCategoryId === cat.id ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() => {
                                    setFeedback(null);
                                    startTransition(async () => {
                                      const res = await deleteCategoryAction(cat.id);
                                      setFeedback({
                                        type: res.ok ? "success" : "error",
                                        text: res.message,
                                      });
                                      setConfirmDeleteCategoryId(null);
                                      if (res.ok) router.refresh();
                                    });
                                  }}
                                  className="rounded-lg bg-red-600 px-2.5 py-1.5 font-semibold text-white hover:bg-red-500"
                                >
                                  Chắc chắn xóa?
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCategoryId(null)}
                                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-600"
                                >
                                  Hủy
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => setConfirmDeleteCategoryId(cat.id)}
                                className="rounded-lg border border-rose-200 bg-red-500/10 px-2.5 py-1.5 text-rose-700"
                              >
                                Xóa
                              </button>
                            )}
                          </div>
                        </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </div>
        )}

        {activeTab === "reviews" && (
          <div className="space-y-3 text-xs">
            {reviews.length === 0 ? (
              <p className="py-8 text-center text-slate-500">
                Chưa có đánh giá nào từ khách hàng.
              </p>
            ) : (
              reviews.map((rev) => (
                <div
                  key={rev.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-slate-900">
                        {rev.reviewerEmail}
                      </span>
                      <span className="text-amber-800">{"★".repeat(rev.rating)}</span>
                      <span className="text-slate-500">· {rev.productName}</span>
                    </div>
                    <p className="text-slate-800">{rev.comment}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          const res = await toggleReviewVisibilityAction({
                            reviewId: rev.id,
                            isVisible: !rev.is_visible,
                          });
                          setFeedback({
                            type: res.ok ? "success" : "error",
                            text: res.message,
                          });
                          if (res.ok) router.refresh();
                        })
                      }
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-800"
                    >
                      {rev.is_visible ? "Đang hiện" : "Đang ẩn"}
                    </button>
                    {confirmDeleteReviewId === rev.id ? (
                      <>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() =>
                            startTransition(async () => {
                              const res = await deleteReviewAction(rev.id);
                              setFeedback({
                                type: res.ok ? "success" : "error",
                                text: res.message,
                              });
                              setConfirmDeleteReviewId(null);
                              if (res.ok) router.refresh();
                            })
                          }
                          className="rounded-lg bg-red-600 px-2.5 py-1.5 font-semibold text-white hover:bg-red-500"
                        >
                          Chắc chắn xóa?
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteReviewId(null)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-600"
                        >
                          Hủy
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => setConfirmDeleteReviewId(rev.id)}
                        className="rounded-lg border border-rose-200 bg-red-500/10 px-2.5 py-1.5 text-rose-700"
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        <PaginationBar
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={totalItems}
          pageSize={DEFAULT_PAGE_SIZE}
          basePath={basePath}
          queryParams={{
            tab: activeTab,
            q: searchQuery || undefined,
            mode: activeTab === "products" && modeFilter ? modeFilter : undefined,
            category:
              activeTab === "products" && categoryFilter ? categoryFilter : undefined,
            grid: activeTab === "products" && gridFilter ? gridFilter : undefined,
            sort:
              activeTab === "products" && sortFilter && sortFilter !== "default"
                ? sortFilter
                : undefined,
            poolId:
              activeTab === "keys" && selectedPoolId ? selectedPoolId : undefined,
            productId:
              activeTab === "keys" && !selectedPoolId && selectedProductId
                ? selectedProductId
                : undefined,
            keyStatus:
              activeTab === "keys" && keyStatusFilter ? keyStatusFilter : undefined,
          }}
        />
      </section>

      {/* Streamlined Add / Edit Product Modal */}
      <AdminDialog
        open={productModalOpen}
        onClose={closeProductModalWithCleanup}
        disableBackdropClose={isPending}
        maxWidthClassName="max-w-3xl"
        title={productForm.id ? "Sửa sản phẩm" : "Thêm sản phẩm mới"}
      >
        <div className="space-y-4 text-xs">
          {privateFieldsError && productForm.id && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-500/10 px-3.5 py-2.5 text-rose-700"
            >
              <span>{privateFieldsError}</span>
              <button
                type="button"
                disabled={loadingPrivateFields}
                onClick={() => {
                  if (!productForm.id) return;
                  const targetId = productForm.id;
                  void loadPrivateFieldsForProduct(targetId, (prev) => prev.id === targetId);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-500/20 px-2.5 py-1 font-semibold text-slate-900 hover:bg-rose-500/30"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Thử tải lại dữ liệu bảo mật</span>
              </button>
            </div>
          )}

          {feedback?.type === "error" && (
            <AdminFeedbackBanner
              feedback={feedback}
              onDismiss={() => setFeedback(null)}
              inlineOnly
            />
          )}

          {/* Editor / Storefront Live Preview Tabs */}
          <div className="flex items-center gap-2 border-b border-slate-200 pb-2.5">
            <button
              type="button"
              onClick={() => setProductModalTab("edit")}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium transition ${
                productModalTab === "edit"
                  ? "border-[#1447E6] bg-blue-50 text-[#1447E6]"
                  : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-200"
              }`}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Chỉnh sửa thông tin</span>
            </button>
            <button
              type="button"
              onClick={() => setProductModalTab("preview")}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium transition ${
                productModalTab === "preview"
                  ? "border-[#1447E6] bg-blue-50 text-[#1447E6]"
                  : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-200"
              }`}
            >
              <Eye className="h-3.5 w-3.5 text-[#1447E6]" aria-hidden="true" />
              <span>Xem trước trên Cửa hàng</span>
            </button>
          </div>

          {productModalTab === "preview" && (
            <div className="space-y-4">
              <LazyProductLivePreview product={formPreviewData} defaultTab="card" />
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
                <button
                  type="button"
                  onClick={() => setProductModalTab("edit")}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600 hover:text-slate-900"
                >
                  Quay lại chỉnh sửa
                </button>
                <button
                  type="button"
                  onClick={closeProductModalWithCleanup}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600"
                >
                  Đóng
                </button>
              </div>
            </div>
          )}

          <form
            onSubmit={handleSaveProduct}
            className={productModalTab === "edit" ? "space-y-5" : "hidden"}
          >
              {/* 0. 1-Click Game Product Presets */}
              <div
                data-testid="admin-game-presets-bar"
                className="space-y-2 rounded-xl border border-blue-200/80 bg-blue-50/50 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="inline-flex items-center gap-1.5 font-semibold text-[#1447E6]">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Mẫu đăng nhanh Dịch vụ Game (1 chạm)</span>
                  </p>
                  <span className="text-[11px] text-slate-500">
                    Tự điền loại dịch vụ, khung chỉ số / trường nhập &amp; mã #MS
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ADMIN_GAME_PRODUCT_PRESETS.map((preset: AdminGameProductPreset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        const matchedCat = preset.suggestedCategorySlug
                          ? allCategories.find(
                              (c) => c.slug === preset.suggestedCategorySlug
                            )
                          : null;
                        const generatedCode = preset.accountCodePrefix
                          ? generateRandomAccountCode(preset.accountCodePrefix)
                          : "";
                        const normalizedUiMode: ProductMode =
                          preset.productMode === "service"
                            ? "paid_manual"
                            : preset.productMode;
                        setAdvancedSpecsOpen(true);
                        setProductForm((prev) => ({
                          ...prev,
                          category_id: matchedCat ? matchedCat.id : prev.category_id,
                          product_mode: normalizedUiMode,
                          auto_delivery_kind: preset.autoDeliveryKind,
                          pre_purchase_note: preset.prePurchaseNote,
                          sla_hours:
                            preset.slaHours !== null
                              ? String(preset.slaHours)
                              : "",
                          sla_label: preset.slaLabel || "",
                          service_fields: preset.serviceFields.map((sf) => ({
                            ...sf,
                          })),
                          product_specs: {
                            ...prev.product_specs,
                            game_service_type: preset.gameServiceType,
                            account_code:
                              generatedCode ||
                              (preset.gameServiceType === "account"
                                ? prev.product_specs.account_code
                                : ""),
                            service_prerequisite: preset.servicePrerequisite,
                            custom_specs: preset.customSpecs.map((cs) => ({
                              ...cs,
                            })),
                          },
                        }));
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 shadow-2xs transition hover:border-[#1447E6] hover:bg-blue-50 hover:text-[#1447E6]"
                    >
                      <Wand2 className="h-3 w-3 text-[#1447E6]" aria-hidden="true" />
                      <span>{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 1. Basic Info */}
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="font-semibold text-slate-900">1. Thông tin sản phẩm</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="block font-medium text-slate-800">Tên sản phẩm</label>
                    <input
                      type="text"
                      required
                      value={productForm.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setProductForm((prev) => ({
                          ...prev,
                          name: val,
                          slug: !slugTouched && !prev.id ? toKebabSlug(val) : prev.slug,
                        }));
                      }}
                      placeholder="VD: Acc Blox Fruits Max Lv · Tộc V4 Full Gear"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-medium text-slate-800">Đường dẫn (Slug)</label>
                    <input
                      type="text"
                      required
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={productForm.slug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setProductForm((prev) => ({
                          ...prev,
                          slug: toKebabSlug(e.target.value),
                        }));
                      }}
                      placeholder="acc-blox-fruits-bf-1042"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                    />
                  </div>
                </div>

                {/* Game Service Classification Row */}
                <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="block font-medium text-slate-800">
                      Loại dịch vụ Game
                    </label>
                    <select
                      value={productForm.product_specs.game_service_type}
                      onChange={(e) => {
                        const nextType = e.target.value as GameServiceType;
                        setProductForm((prev) => {
                          let nextServiceFields = prev.service_fields;
                          if (nextType === "item") {
                            const safeFields = prev.service_fields.filter(
                              (f) => !isSensitiveServiceField(f.id, f.label)
                            );
                            const itemPreset = ADMIN_GAME_PRODUCT_PRESETS.find(
                              (p) => p.id === "ingame_item"
                            );
                            nextServiceFields =
                              safeFields.length > 0
                                ? safeFields
                                : (itemPreset?.serviceFields ?? []).map((sf) => ({
                                    ...sf,
                                  }));
                          } else if (nextType === "boosting") {
                            const boostPreset = ADMIN_GAME_PRODUCT_PRESETS.find(
                              (p) => p.id === "boosting_service"
                            );
                            nextServiceFields =
                              prev.service_fields.length > 0
                                ? prev.service_fields
                                : (boostPreset?.serviceFields ?? []).map((sf) => ({
                                    ...sf,
                                  }));
                          } else if (
                            nextType === "account" ||
                            nextType === "account_random"
                          ) {
                            nextServiceFields = [];
                          }
                          return {
                            ...prev,
                            product_mode:
                              nextType === "account" ||
                              nextType === "account_random"
                                ? "paid_auto"
                                : nextType === "item" || nextType === "boosting"
                                  ? "paid_manual"
                                  : prev.product_mode,
                            service_fields: nextServiceFields,
                            product_specs: {
                              ...prev.product_specs,
                              game_service_type: nextType,
                              account_code:
                                nextType === "account" ||
                                nextType === "account_random"
                                  ? prev.product_specs.account_code
                                  : "",
                              service_prerequisite:
                                nextType === "item" || nextType === "boosting"
                                  ? prev.product_specs.service_prerequisite
                                  : "",
                            },
                          };
                        });
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-medium text-slate-900"
                    >
                      {GAME_SERVICE_TYPE_VALUES.map((val) => (
                        <option key={val} value={val}>
                          {GAME_SERVICE_TYPE_META[val].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {productForm.product_specs.game_service_type === "account" ||
                  productForm.product_specs.game_service_type ===
                    "account_random" ? (
                    <div className="space-y-1">
                      <label className="block font-medium text-slate-800">
                        Mã Acc (#MS) — hiển thị trên thẻ &amp; tìm nhanh
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          maxLength={32}
                          value={productForm.product_specs.account_code}
                          onChange={(e) =>
                            setProductForm((prev) => ({
                              ...prev,
                              product_specs: {
                                ...prev.product_specs,
                                account_code: e.target.value.toUpperCase(),
                              },
                            }))
                          }
                          placeholder="VD: BF-1042, LQ-8821"
                          className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono uppercase text-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setProductForm((prev) => {
                              const selectedCat = allCategories.find(
                                (c) => c.id === prev.category_id
                              );
                              const prefix = resolveAccountPrefixForCategory(
                                selectedCat?.slug
                              );
                              return {
                                ...prev,
                                product_specs: {
                                  ...prev.product_specs,
                                  account_code: generateRandomAccountCode(prefix),
                                },
                              };
                            })
                          }
                          className="shrink-0 rounded-xl border border-blue-200 bg-blue-50 px-2.5 py-2 text-[11px] font-semibold text-[#1447E6] hover:bg-blue-100"
                        >
                          Sinh mã
                        </button>
                      </div>
                    </div>
                  ) : productForm.product_specs.game_service_type === "item" ||
                    productForm.product_specs.game_service_type ===
                      "boosting" ? (
                    <div className="space-y-1">
                      <label className="block font-medium text-slate-800">
                        Điều kiện tiên quyết (hiện nổi bật trên trang SP)
                      </label>
                      <input
                        type="text"
                        maxLength={240}
                        value={productForm.product_specs.service_prerequisite}
                        onChange={(e) =>
                          setProductForm((prev) => ({
                            ...prev,
                            product_specs: {
                              ...prev.product_specs,
                              service_prerequisite: e.target.value,
                            },
                          }))
                        }
                        placeholder={
                          productForm.product_specs.game_service_type === "item"
                            ? "VD: Tài khoản đã mở Sea 2 hoặc đủ level nhận Gift"
                            : "VD: Yêu cầu đã mở Sea 2/3 · Có sẵn Mã dự phòng nếu bật 2FA"
                        }
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                      />
                    </div>
                  ) : (
                    <div className="flex items-center text-[11px] text-slate-500">
                      Sản phẩm số tổng quát — có thể dùng kho key tự động hoặc xử lý thủ công như bình thường.
                    </div>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <label className="block font-medium text-slate-800">Danh mục</label>
                    <select
                      value={productForm.category_id}
                      onChange={(e) =>
                        setProductForm((prev) => ({ ...prev, category_id: e.target.value }))
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                    >
                      <option value="">Không phân loại</option>
                      {allCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block font-medium text-slate-800">
                      {productForm.product_mode === "free_direct" ||
                      productForm.product_mode === "free_link"
                        ? "Giá bán (VND · Tự động 0 ₫)"
                        : "Giá bán (VND)"}
                    </label>
                    <input
                      type="number"
                      min={0}
                      required={
                        productForm.product_mode !== "free_direct" &&
                        productForm.product_mode !== "free_link"
                      }
                      disabled={
                        productForm.product_mode === "free_direct" ||
                        productForm.product_mode === "free_link"
                      }
                      value={
                        productForm.product_mode === "free_direct" ||
                        productForm.product_mode === "free_link"
                          ? "0"
                          : productForm.price
                      }
                      onChange={(e) =>
                        setProductForm((prev) => ({ ...prev, price: e.target.value }))
                      }
                      placeholder="150000"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-medium text-slate-800">Giá gốc (tuỳ chọn)</label>
                    <input
                      type="number"
                      min={0}
                      value={productForm.original_price}
                      onChange={(e) =>
                        setProductForm((prev) => ({ ...prev, original_price: e.target.value }))
                      }
                      placeholder="200000"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                    />
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block font-medium text-slate-800">
                      Ảnh sản phẩm (Tối đa 8 ảnh · Ảnh đầu tiên làm ảnh bìa)
                    </label>
                    <span className="font-mono text-[11px] text-slate-500">
                      {productForm.gallery_urls.length}/8 ảnh
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 font-medium text-[#1447E6] hover:bg-blue-50">
                      <ImagePlus className="h-3.5 w-3.5" />
                      <span>
                        {uploadingImage ? "Đang nén & tải..." : "Tải ảnh lên (nhiều ảnh)"}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        disabled={uploadingImage || productForm.gallery_urls.length >= 8}
                        onChange={(e) => {
                          void handleUploadGalleryFiles(e.target.files);
                          e.target.value = "";
                        }}
                        className="hidden"
                      />
                    </label>
                    <input
                      type="text"
                      value={galleryUrlInput}
                      onChange={(e) => setGalleryUrlInput(e.target.value)}
                      placeholder="Hoặc dán link ảnh https://... (tiết kiệm dung lượng)"
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                    />
                    <button
                      type="button"
                      disabled={
                        !galleryUrlInput.trim() || productForm.gallery_urls.length >= 8
                      }
                      onClick={() => {
                        const clean = galleryUrlInput.trim();
                        if (!isSafeDeliveryAssetUrl(clean)) {
                          setFeedback({
                            type: "error",
                            text: "Link ảnh không hợp lệ (cần https:// hoặc đường dẫn /...).",
                          });
                          return;
                        }
                        setProductForm((prev) => {
                          const nextGallery = Array.from(
                            new Set([...prev.gallery_urls, clean])
                          ).slice(0, 8);
                          return {
                            ...prev,
                            gallery_urls: nextGallery,
                            thumbnail_url: nextGallery[0] ?? prev.thumbnail_url,
                          };
                        });
                        setGalleryUrlInput("");
                      }}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-medium text-slate-800 hover:border-slate-200 disabled:opacity-40"
                    >
                      + Thêm link
                    </button>
                  </div>

                  {productForm.gallery_urls.length > 0 && (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {productForm.gallery_urls.map((imgUrl, idx) => (
                        <div
                          key={`${imgUrl}-${idx}`}
                          className="group relative overflow-hidden rounded-xl border border-slate-200 bg-white"
                        >
                          <Image
                            src={imgUrl}
                            alt={`Ảnh ${idx + 1}`}
                            width={180}
                            height={110}
                            className="h-20 w-full object-cover"
                          />
                          {idx === 0 && (
                            <span className="absolute top-1 left-1 rounded bg-[var(--accent-solid,#193CB8)] px-1.5 py-0.5 text-[10px] font-bold text-white">
                              Ảnh bìa
                            </span>
                          )}
                          <div className="flex items-center justify-between gap-1 border-t border-slate-200 px-1.5 py-1 text-[10px]">
                            {idx > 0 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setProductForm((prev) => {
                                    const next = [
                                      imgUrl,
                                      ...prev.gallery_urls.filter((_, i) => i !== idx),
                                    ].slice(0, 8);
                                    return {
                                      ...prev,
                                      gallery_urls: next,
                                      thumbnail_url: next[0] ?? "",
                                    };
                                  })
                                }
                                className="text-[#1447E6] hover:text-slate-900"
                              >
                                Đặt bìa
                              </button>
                            ) : (
                              <span className="text-slate-500">#{idx + 1}</span>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setProductForm((prev) => {
                                  const next = prev.gallery_urls.filter((_, i) => i !== idx);
                                  return {
                                    ...prev,
                                    gallery_urls: next,
                                    thumbnail_url: next[0] ?? "",
                                  };
                                })
                              }
                              className="text-rose-700 hover:text-rose-700"
                            >
                              Xóa
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">Mô tả ngắn</label>
                  <input
                    type="text"
                    maxLength={300}
                    value={productForm.short_description}
                    onChange={(e) =>
                      setProductForm((prev) => ({ ...prev, short_description: e.target.value }))
                    }
                    placeholder="Tóm tắt 1-2 câu hiển thị trên thẻ sản phẩm..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">
                    Nội dung chi tiết (hiển thị đầy đủ trong trang sản phẩm)
                  </label>
                  <textarea
                    rows={5}
                    value={productForm.description}
                    onChange={(e) =>
                      setProductForm((prev) => ({ ...prev, description: e.target.value }))
                    }
                    placeholder="Nhập mô tả chi tiết tính năng, hướng dẫn sử dụng, quy định bảo hành..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                  />
                </div>
              </div>

              {/* 2. Setup Order Fulfillment */}
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="font-semibold text-slate-900">2. Setup cách giao đơn hàng</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {ORDER_SETUP_MODES.map((opt) => {
                    const Icon = opt.icon;
                    const active =
                      opt.value === "paid_manual"
                        ? productForm.product_mode === "paid_manual" ||
                          productForm.product_mode === "service"
                        : productForm.product_mode === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          setProductForm((prev) => ({
                            ...prev,
                            product_mode: opt.value,
                          }))
                        }
                        className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition ${
                          active
                            ? "border-[#1447E6] bg-blue-50 text-[#1447E6]"
                            : "border-slate-200 bg-white text-slate-600 hover:border-slate-200"
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <Icon className="h-3.5 w-3.5 text-[#1447E6]" />
                          <span>{opt.title}</span>
                        </span>
                        <span className="text-[11px] text-slate-500">{opt.desc}</span>
                      </button>
                    );
                  })}
                </div>

                {productForm.product_mode === "paid_auto" && (
                  <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-500/5 p-3">
                    <div className="space-y-1.5">
                      <p className="font-medium text-emerald-700">
                        Hình thức giao tự động khi khách mua
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <button
                          type="button"
                          onClick={() =>
                            setProductForm((prev) => ({
                              ...prev,
                              auto_delivery_kind: "key_pool",
                            }))
                          }
                          className={`rounded-lg border p-2.5 text-left transition ${
                            productForm.auto_delivery_kind === "key_pool"
                              ? "border-emerald-400 bg-emerald-500/20 text-emerald-800"
                              : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-200"
                          }`}
                        >
                          <span className="block font-semibold">
                            Kho mã / Tài khoản riêng (Lấy theo thứ tự)
                          </span>
                          <span className="text-[11px] text-slate-500">
                            Giao lần lượt từng dòng từ trên xuống dưới, không trùng lặp.
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setProductForm((prev) => ({
                              ...prev,
                              auto_delivery_kind: "fixed",
                            }))
                          }
                          className={`rounded-lg border p-2.5 text-left transition ${
                            productForm.auto_delivery_kind === "fixed"
                              ? "border-sky-400 bg-sky-500/15 text-sky-800 dark:text-sky-200"
                              : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300"
                          }`}
                        >
                          <span className="block font-semibold">
                            Link cố định / Nội dung cố định
                          </span>
                          <span className="text-[11px] text-slate-500">
                            Giao ngay 1 link Drive / Hướng dẫn dùng chung cho nhiều khách.
                          </span>
                        </button>
                      </div>
                    </div>

                    {productForm.auto_delivery_kind === "fixed" ? (
                      <div className="space-y-3 border-t border-slate-200 pt-3">
                        <div className="space-y-1">
                          <label className="block font-medium text-sky-700">
                            Số lượng có sẵn (để trống nếu bán không giới hạn)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={1000000}
                            value={productForm.stock_limit}
                            onChange={(e) =>
                              setProductForm((prev) => ({
                                ...prev,
                                stock_limit: e.target.value,
                              }))
                            }
                            placeholder="VD: 50 (trống = không giới hạn)"
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="block font-medium text-sky-700">
                            Chữ / Số / Nội dung giao ngay cho khách
                          </label>
                          <textarea
                            rows={3}
                            maxLength={3000}
                            value={productForm.fixed_auto_content}
                            onChange={(e) =>
                              setProductForm((prev) => ({
                                ...prev,
                                fixed_auto_content: e.target.value,
                              }))
                            }
                            placeholder="VD: Pass giải nén: 123456 · Mã dùng chung / Hướng dẫn sử dụng..."
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                          />
                        </div>

                        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium text-slate-800">
                              Ảnh giao kèm ({productForm.fixed_auto_images.length}/6)
                            </span>
                            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sky-200 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-700 hover:bg-cyan-500/25">
                              <ImagePlus className="h-3.5 w-3.5" />
                              <span>{uploadingFixedAsset ? "Đang tải..." : "+ Tải ảnh giao"}</span>
                              <input
                                type="file"
                                accept="image/*"
                                disabled={
                                  uploadingFixedAsset ||
                                  productForm.fixed_auto_images.length >= 6
                                }
                                onChange={(e) => {
                                  void handleUploadFixedDeliveryAsset(
                                    e.target.files?.[0],
                                    "image"
                                  );
                                  e.target.value = "";
                                }}
                                className="hidden"
                              />
                            </label>
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={fixedImageLinkInput}
                              onChange={(e) => setFixedImageLinkInput(e.target.value)}
                              placeholder="Hoặc dán link ảnh https://..."
                              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900"
                            />
                            <button
                              type="button"
                              disabled={
                                !fixedImageLinkInput.trim() ||
                                productForm.fixed_auto_images.length >= 6
                              }
                              onClick={() => {
                                const clean = fixedImageLinkInput.trim();
                                if (!isSafeDeliveryAssetUrl(clean)) {
                                  setFeedback({ type: "error", text: "Link ảnh không hợp lệ." });
                                  return;
                                }
                                setProductForm((prev) => ({
                                  ...prev,
                                  fixed_auto_images: prev.fixed_auto_images.includes(clean)
                                    ? prev.fixed_auto_images
                                    : [...prev.fixed_auto_images, clean].slice(0, 6),
                                }));
                                setFixedImageLinkInput("");
                              }}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] text-slate-800 disabled:opacity-40"
                            >
                              + Thêm
                            </button>
                          </div>
                          {productForm.fixed_auto_images.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {productForm.fixed_auto_images.map((u, idx) => (
                                <div
                                  key={`${u}-${idx}`}
                                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
                                >
                                  <a
                                    href={privatePreviewUrls[u] ?? u}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="max-w-[160px] truncate font-mono text-sky-700 hover:underline"
                                  >
                                    Ảnh {idx + 1}
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setProductForm((prev) => ({
                                        ...prev,
                                        fixed_auto_images: prev.fixed_auto_images.filter(
                                          (_, i) => i !== idx
                                        ),
                                      }))
                                    }
                                    className="text-rose-700 hover:text-rose-700"
                                  >
                                    Xóa
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium text-slate-800">
                              Tệp / Link tải (≤4MB hoặc Drive/Mega · {productForm.fixed_auto_files.length}/4)
                            </span>
                            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sky-200 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-700 hover:bg-cyan-500/25">
                              <FileUp className="h-3.5 w-3.5" />
                              <span>{uploadingFixedAsset ? "Đang tải..." : "+ Tải tệp ≤4MB"}</span>
                              <input
                                type="file"
                                disabled={
                                  uploadingFixedAsset ||
                                  productForm.fixed_auto_files.length >= 4
                                }
                                onChange={(e) => {
                                  void handleUploadFixedDeliveryAsset(
                                    e.target.files?.[0],
                                    "file"
                                  );
                                  e.target.value = "";
                                }}
                                className="hidden"
                              />
                            </label>
                          </div>
                          <input
                            type="text"
                            value={productForm.download_url}
                            onChange={(e) =>
                              setProductForm((prev) => ({
                                ...prev,
                                download_url: e.target.value,
                              }))
                            }
                            placeholder="Link tải chính (Google Drive / Mediafire / link trực tiếp)..."
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900"
                          />
                          <div className="flex flex-wrap gap-2">
                            <input
                              type="text"
                              value={fixedFileNameInput}
                              onChange={(e) => setFixedFileNameInput(e.target.value)}
                              placeholder="Tên tệp (tuỳ chọn)"
                              className="w-36 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-900"
                            />
                            <input
                              type="text"
                              value={fixedFileUrlInput}
                              onChange={(e) => setFixedFileUrlInput(e.target.value)}
                              placeholder="Thêm link tệp đính kèm https://..."
                              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900"
                            />
                            <button
                              type="button"
                              disabled={
                                !fixedFileUrlInput.trim() ||
                                productForm.fixed_auto_files.length >= 4
                              }
                              onClick={() => {
                                const cleanUrl = fixedFileUrlInput.trim();
                                if (!isSafeDeliveryAssetUrl(cleanUrl)) {
                                  setFeedback({ type: "error", text: "Link tệp không hợp lệ." });
                                  return;
                                }
                                const fileName = fixedFileNameInput.trim() || "Tệp đính kèm";
                                setProductForm((prev) => ({
                                  ...prev,
                                  fixed_auto_files: [
                                    ...prev.fixed_auto_files,
                                    { url: cleanUrl, name: fileName },
                                  ].slice(0, 4),
                                  download_url: prev.download_url.trim() || cleanUrl,
                                }));
                                setFixedFileNameInput("");
                                setFixedFileUrlInput("");
                              }}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] text-slate-800 disabled:opacity-40"
                            >
                              + Thêm tệp
                            </button>
                          </div>
                          {productForm.fixed_auto_files.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {productForm.fixed_auto_files.map((f, idx) => (
                                <div
                                  key={`${f.url}-${idx}`}
                                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
                                >
                                  <span className="max-w-[180px] truncate text-emerald-700">
                                    {f.name}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setProductForm((prev) => ({
                                        ...prev,
                                        fixed_auto_files: prev.fixed_auto_files.filter(
                                          (_, i) => i !== idx
                                        ),
                                      }))
                                    }
                                    className="text-rose-700 hover:text-rose-700"
                                  >
                                    Xóa
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                        <div className="space-y-3 border-t border-slate-200 pt-2.5">
                          <div className="space-y-1">
                            <label
                              htmlFor="product-key-pool-select"
                              className="block font-medium text-slate-800"
                            >
                              Nguồn kho key tự động
                            </label>
                            <select
                              id="product-key-pool-select"
                              value={productForm.key_pool_id}
                              onChange={(e) =>
                                setProductForm((prev) => ({
                                  ...prev,
                                  key_pool_id: e.target.value,
                                }))
                              }
                              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                            >
                              <option value="">
                                Kho riêng của sản phẩm này (mặc định)
                              </option>
                              {keyPools.map((pool) => (
                                  <option key={pool.id} value={pool.id}>
                                    Kho tạo sẵn: {pool.name} (còn {pool.availableCount} key
                                    {pool.is_active ? "" : " · Tạm tắt"})
                                  </option>
                                ))}
                            </select>
                            <p className="text-[11px] text-slate-500">
                              {keyPools.length > 0
                                ? "Gắn kho tạo sẵn để dùng ngay số key đã nạp sẵn (có thể gắn chung cho nhiều sản phẩm, không lo trùng key)."
                                : "Mẹo: Bạn có thể tạo sẵn kho key ở tab Kho hàng tự động trước, rồi quay lại gắn vào sản phẩm sau."}
                            </p>
                          </div>
                          {permissions.canKeys && (
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <label className="block font-medium text-emerald-700">
                                  {productForm.key_pool_id
                                    ? "Nạp thêm key vào kho tạo sẵn đang chọn (mỗi dòng 1 key)"
                                    : "Nạp sẵn vào kho (mỗi dòng 1 key / tài khoản)"}
                                </label>
                                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-500/25">
                                  <FileUp className="h-3.5 w-3.5" />
                                  <span>{uploadingKeyAsset ? "Đang tải..." : "+ Ảnh / Tệp"}</span>
                                  <input
                                    type="file"
                                    disabled={uploadingKeyAsset}
                                    onChange={(e) => {
                                      void handleUploadQueueLineAsset(e.target.files?.[0], "initial");
                                      e.target.value = "";
                                    }}
                                    className="hidden"
                                  />
                                </label>
                              </div>
                              <textarea
                                rows={3}
                                value={productForm.rawInitialKeys}
                                onChange={(e) =>
                                  setProductForm((prev) => ({
                                    ...prev,
                                    rawInitialKeys: e.target.value,
                                  }))
                                }
                                placeholder="taikhoan|matkhau&#10;taikhoan|matkhau|ma2fa|ghichu&#10;https://.../anh.webp"
                                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                              />
                              <p className="text-[10.5px] text-slate-500">
                                Mẹo nạp Acc Game: dùng định dạng <code className="rounded bg-slate-100 px-1 font-mono text-slate-700">taikhoan|matkhau</code> hoặc <code className="rounded bg-slate-100 px-1 font-mono text-slate-700">taikhoan|matkhau|ma2fa|ghichu</code> để hóa đơn tự tách nút Copy từng dòng.
                              </p>
                              {productForm.rawInitialKeys.trim() && (() => {
                                const initialStats = analyzeRawKeyBatch(productForm.rawInitialKeys);
                                return (
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="font-mono text-[11px] text-emerald-700">
                                      {initialStats.validUniqueKeys.length} mục hợp lệ
                                      {initialStats.duplicateCount > 0
                                        ? ` · ${initialStats.duplicateCount} trùng sẽ bỏ qua`
                                        : ""}
                                    </p>
                                    {initialStats.duplicateCount > 0 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setProductForm((prev) => ({
                                            ...prev,
                                            rawInitialKeys: initialStats.validUniqueKeys.join("\n"),
                                          }))
                                        }
                                        className="rounded-lg border border-amber-200 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-500/20"
                                      >
                                        Lọc trùng
                                      </button>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          )}

                          <details
                            className="rounded-xl border border-slate-200 bg-white px-3 py-2"
                          >
                            <summary className="cursor-pointer font-medium text-slate-700 select-none">
                              Tùy chọn thêm (Đặt trước khi hết kho / Link tải kèm)
                            </summary>
                            <div className="mt-2.5 space-y-2.5 border-t border-slate-200 pt-2.5">
                              <label className="inline-flex items-center gap-2 text-emerald-700">
                                <input
                                  type="checkbox"
                                  checked={productForm.allow_preorder}
                                  onChange={(e) =>
                                    setProductForm((prev) => ({
                                      ...prev,
                                      allow_preorder: e.target.checked,
                                    }))
                                  }
                                />
                                <span>Cho phép đặt trước khi tạm hết kho key</span>
                              </label>
                              <div className="grid gap-2 sm:grid-cols-2">
                                <div className="space-y-1">
                                  <label className="block text-[11px] text-slate-600">
                                    Link tải tệp / Hướng dẫn (tùy chọn)
                                  </label>
                                  <input
                                    type="text"
                                    value={productForm.download_url}
                                    onChange={(e) =>
                                      setProductForm((prev) => ({
                                        ...prev,
                                        download_url: e.target.value,
                                      }))
                                    }
                                    placeholder="https://... (tùy chọn)"
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <label className="block text-[11px] text-slate-600">
                                    Quyền xem link tải
                                  </label>
                                  <select
                                    value={productForm.download_visibility}
                                    onChange={(e) =>
                                      setProductForm((prev) => ({
                                        ...prev,
                                        download_visibility: e.target.value as DownloadVisibility,
                                      }))
                                    }
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                                  >
                                    <option value="buyers_only">Chỉ hiện sau khi mua</option>
                                    <option value="public">Hiện công khai trên trang SP</option>
                                  </select>
                                </div>
                              </div>
                            </div>
                          </details>
                        </div>
                    )}
                  </div>
                )}

                {(productForm.product_mode === "paid_manual" ||
                  productForm.product_mode === "service") && (
                  <div
                    data-testid="admin-manual-service-panel"
                    className="space-y-3 rounded-xl border border-amber-200 bg-amber-500/5 p-3"
                  >
                    <div className="space-y-1">
                      <label className="block font-medium text-amber-800">
                        Số lượng nhận đơn (để trống nếu nhận không giới hạn)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={1000000}
                        value={productForm.stock_limit}
                        onChange={(e) =>
                          setProductForm((prev) => ({
                            ...prev,
                            stock_limit: e.target.value,
                          }))
                        }
                        placeholder="VD: 20 (trống = không giới hạn)"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-medium text-amber-800">
                          Ô nhập thông tin khách khi đặt ({productForm.service_fields.length}/6)
                        </span>
                        <p className="text-[11px] text-slate-500">
                          Ô chứa &ldquo;Mật khẩu / Mã dự phòng / 2FA&rdquo; tự động che kín bảo mật (không lưu trình duyệt). Bấm mẫu nhanh bên dưới để lắp sẵn.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={productForm.service_fields.length >= 6}
                        onClick={() =>
                          setProductForm((prev) => ({
                            ...prev,
                            service_fields: [
                              ...prev.service_fields.slice(0, 5),
                              {
                                id: `field_${prev.service_fields.length + 1}`,
                                label: "",
                                placeholder: "",
                                required: true,
                              },
                            ],
                          }))
                        }
                        className="shrink-0 rounded-lg border border-amber-200 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-500/20 disabled:opacity-40"
                      >
                        + Thêm ô nhập
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10.5px] font-semibold text-slate-500">
                        Lắp nhanh ô Cày Thuê:
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setProductForm((prev) => ({
                            ...prev,
                            service_fields: BLOX_FRUITS_BASE_ACCOUNT_FIELDS.map(
                              (f) => ({ ...f })
                            ),
                          }))
                        }
                        className="rounded-md border border-blue-200 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-[#1447E6] hover:bg-blue-50"
                      >
                        TK / MK / 2FA Roblox
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setProductForm((prev) => ({
                            ...prev,
                            service_fields: BLOX_FRUITS_MASTERY_FIELDS.map(
                              (f) => ({ ...f })
                            ),
                          }))
                        }
                        className="rounded-md border border-indigo-200 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-indigo-700 hover:bg-indigo-50"
                      >
                        + Ô Vũ khí / Trái (Mastery)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setProductForm((prev) => ({
                            ...prev,
                            service_fields: BLOX_FRUITS_RACE_FIELDS.map((f) => ({
                              ...f,
                            })),
                          }))
                        }
                        className="rounded-md border border-sky-200 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-sky-700 hover:bg-sky-50"
                      >
                        + Ô Tộc &amp; Gear hiện tại
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setProductForm((prev) => ({
                            ...prev,
                            service_fields: BLOX_FRUITS_RAID_FIELDS.map((f) => ({
                              ...f,
                            })),
                          }))
                        }
                        className="rounded-md border border-emerald-200 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 hover:bg-emerald-50"
                      >
                        + Ô Tên Trái cần Raid
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setProductForm((prev) => ({
                            ...prev,
                            service_fields: BLOX_FRUITS_ROBUX_120H_FIELDS.map(
                              (f) => ({ ...f })
                            ),
                          }))
                        }
                        className="rounded-md border border-amber-200 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-amber-800 hover:bg-amber-50"
                      >
                        Form Robux 120h (Link GP)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setProductForm((prev) => ({
                            ...prev,
                            service_fields: BLOX_FRUITS_GIFT_UID_FIELDS.map(
                              (f) => ({ ...f })
                            ),
                          }))
                        }
                        className="rounded-md border border-rose-200 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        Form Gift (Gamepass / Perm)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setProductForm((prev) => ({
                            ...prev,
                            service_fields: BLOX_FRUITS_CHEST_FRUIT_FIELDS.map(
                              (f) => ({ ...f })
                            ),
                          }))
                        }
                        className="rounded-md border border-amber-300 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-amber-800 hover:bg-amber-50"
                      >
                        Form Trái Rương (Trade Sea 2/3)
                      </button>
                    </div>

                    {productForm.service_fields.map((field, idx) => (
                      <div key={idx} className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          required
                          value={field.label}
                          onChange={(e) => {
                            const label = e.target.value;
                            setProductForm((prev) => ({
                              ...prev,
                              service_fields: prev.service_fields.map((f, i) => {
                                if (i !== idx) return f;
                                const keepId =
                                  Boolean(f.id) && !/^field_\d+$/i.test(f.id);
                                return {
                                  ...f,
                                  label,
                                  id: keepId ? f.id : toSnakeFieldId(label, i),
                                };
                              }),
                            }));
                          }}
                          placeholder="Tên ô (vd: Tài khoản Roblox / Tên Vũ khí)"
                          className="min-w-[160px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-900"
                        />
                        {isSensitiveServiceField(field.id, field.label) && (
                          <span className="rounded-md border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                            Che bảo mật
                          </span>
                        )}
                        <input
                          type="text"
                          value={field.placeholder ?? ""}
                          onChange={(e) => {
                            const placeholder = e.target.value;
                            setProductForm((prev) => ({
                              ...prev,
                              service_fields: prev.service_fields.map((f, i) =>
                                i === idx ? { ...f, placeholder } : f
                              ),
                            }));
                          }}
                          placeholder="Gợi ý nhập..."
                          className="min-w-[130px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-900"
                        />
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
                          <input
                            type="checkbox"
                            checked={field.required !== false}
                            onChange={(e) => {
                              const req = e.target.checked;
                              setProductForm((prev) => ({
                                ...prev,
                                service_fields: prev.service_fields.map((f, i) =>
                                  i === idx ? { ...f, required: req } : f
                                ),
                              }));
                            }}
                          />
                          <span>Bắt buộc</span>
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setProductForm((prev) => ({
                              ...prev,
                              service_fields: prev.service_fields.filter((_, i) => i !== idx),
                            }))
                          }
                          className="rounded-lg border border-rose-200 px-2 py-1.5 text-rose-700 hover:bg-red-500/10"
                        >
                          Xóa
                        </button>
                      </div>
                    ))}
                    {/* Contextual Boosting / Service Delivery SLA & Group Pack setup */}
                    <div className="grid gap-2.5 border-t border-amber-200/70 pt-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-800">
                          Thời gian hoàn thành dự kiến (hiển thị trên SP)
                        </label>
                        <input
                          type="text"
                          maxLength={100}
                          value={productForm.sla_label}
                          onChange={(e) =>
                            setProductForm((prev) => ({
                              ...prev,
                              sla_label: e.target.value,
                            }))
                          }
                          placeholder="VD: 2 – 12 giờ"
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-800">
                          Hạn SLA (giờ · tự mở hủy nếu trễ hẹn)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={720}
                          value={productForm.sla_hours}
                          onChange={(e) =>
                            setProductForm((prev) => ({
                              ...prev,
                              sla_hours: e.target.value,
                            }))
                          }
                          placeholder="VD: 12"
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-slate-900"
                        />
                      </div>
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-3">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-800">
                          Nhóm gói (gom chung 1 trang SP)
                        </label>
                        <select
                          aria-label="Chọn nhóm gói sản phẩm"
                          data-testid="product-variant-group-select"
                          value={
                            creatingNewVariantGroup
                              ? "__new__"
                              : productForm.variant_group
                          }
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === "__new__") {
                              setCreatingNewVariantGroup(true);
                              setProductForm((prev) => ({
                                ...prev,
                                variant_group: "",
                              }));
                            } else {
                              setCreatingNewVariantGroup(false);
                              setProductForm((prev) => ({
                                ...prev,
                                variant_group: val,
                              }));
                            }
                          }}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                        >
                          <option value="">Không gom nhóm (SP độc lập)</option>
                          {variantGroupOptions.map((g) => (
                            <option key={g.group} value={g.group}>
                              {g.label} (#{g.group} · {g.packageCount} gói)
                            </option>
                          ))}
                          <option value="__new__">➕ Tạo nhóm mới...</option>
                        </select>
                        {creatingNewVariantGroup && (
                          <input
                            type="text"
                            value={productForm.variant_group}
                            onChange={(e) =>
                              setProductForm((prev) => ({
                                ...prev,
                                variant_group: toKebabSlug(e.target.value),
                              }))
                            }
                            placeholder="Nhập mã nhóm mới (vd: bf-cay-level)"
                            className="mt-1 w-full rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                          />
                        )}
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-800">
                          Tên nút gói con (hiển thị khi chọn)
                        </label>
                        <input
                          type="text"
                          maxLength={40}
                          value={productForm.variant_label}
                          onChange={(e) =>
                            setProductForm((prev) => ({
                              ...prev,
                              variant_label: e.target.value,
                            }))
                          }
                          placeholder="VD: Lv 1 → Max"
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900"
                        />
                      </div>
                      <div className="flex items-end pb-1">
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700">
                          <input
                            type="checkbox"
                            checked={productForm.hide_from_store_grid}
                            onChange={(e) =>
                              setProductForm((prev) => ({
                                ...prev,
                                hide_from_store_grid: e.target.checked,
                              }))
                            }
                          />
                          <span>Ẩn gói phụ khỏi lưới /store</span>
                        </label>
                      </div>
                    </div>
                  </div>
                )}

                {(productForm.product_mode === "free_direct" ||
                  productForm.product_mode === "free_link") && (
                  <div className="space-y-3 rounded-xl border border-sky-200 bg-cyan-500/5 p-3">
                    {productForm.product_mode === "free_link" ? (
                      <div className="space-y-1">
                        <label className="block font-medium text-sky-700">
                          Đường dẫn vượt link nhận mã miễn phí (bypass_url) *
                        </label>
                        <input
                          type="text"
                          required
                          value={productForm.bypass_url}
                          onChange={(e) =>
                            setProductForm((prev) => ({
                              ...prev,
                              bypass_url: e.target.value,
                            }))
                          }
                          placeholder="https://..."
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                        />
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <label className="block font-medium text-emerald-700">
                          Mã code / Nội dung miễn phí hiển thị trực tiếp (free_public_code) *
                        </label>
                        <textarea
                          rows={2}
                          required
                          value={productForm.free_direct_code}
                          onChange={(e) =>
                            setProductForm((prev) => ({
                              ...prev,
                              free_direct_code: e.target.value,
                            }))
                          }
                          placeholder="VD: FREE-TRIAL-2026 hoặc link tải bản dùng thử..."
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                        />
                      </div>
                    )}
                    <div className="space-y-1">
                      <label className="block font-medium text-slate-800">
                        Hướng dẫn nhận &amp; kích hoạt miễn phí
                      </label>
                      <textarea
                        rows={2}
                        maxLength={2000}
                        value={productForm.free_instruction}
                        onChange={(e) =>
                          setProductForm((prev) => ({
                            ...prev,
                            free_instruction: e.target.value,
                          }))
                        }
                        placeholder="Hướng dẫn ngắn gọn cho khách..."
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 3. Commercial Advanced Settings (COGS, SLA, Flash Sale, Volume Tiers, Variants, Specs & HWID) */}
              <details
                open={advancedSpecsOpen}
                className="rounded-xl border border-slate-200 bg-slate-50 p-4"
              >
                <summary
                  onClick={(e) => {
                    e.preventDefault();
                    setAdvancedSpecsOpen((prev) => !prev);
                  }}
                  className="flex cursor-pointer items-center justify-between gap-2 font-semibold text-slate-900"
                >
                  <span className="inline-flex items-center gap-2">
                    <SlidersHorizontal className="h-4 w-4 text-[#1447E6]" />
                    <span>
                      3. Nâng cao (Giá vốn, Thời gian xử lý, Flash Sale, Giá sỉ &amp; Biến thể)
                    </span>
                  </span>
                  <span className="text-[11px] font-normal text-slate-500">
                    Mở để cấu hình nâng cao
                  </span>
                </summary>

                <div className="mt-4 space-y-4 border-t border-slate-200 pt-4">
                  {/* Cost Price, Low Stock, Sort Order, Badge, Version, Warranty */}
                  <div className="grid gap-3 sm:grid-cols-3">
                    {isOwnerAdmin && (
                      <div className="space-y-1">
                        <label className="block font-medium text-amber-800">
                          Giá vốn nhập (VND · Chỉ Chủ shop)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={productForm.cost_price}
                          onChange={(e) =>
                            setProductForm((prev) => ({
                              ...prev,
                              cost_price: e.target.value,
                            }))
                          }
                          className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 font-mono text-slate-900"
                        />
                      </div>
                    )}
                    <div className="space-y-1">
                      <label className="block font-medium text-slate-800">
                        Ngưỡng báo sắp hết kho
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        value={productForm.low_stock_threshold}
                        onChange={(e) =>
                          setProductForm((prev) => ({
                            ...prev,
                            low_stock_threshold: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block font-medium text-slate-800">
                        Thứ tự hiển thị (0 = ưu tiên đầu)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100000}
                        value={productForm.sort_order}
                        onChange={(e) =>
                          setProductForm((prev) => ({
                            ...prev,
                            sort_order: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                      <label className="block font-medium text-slate-800">
                        Nhãn nổi bật
                      </label>
                      <input
                        type="text"
                        maxLength={40}
                        value={productForm.badge_text}
                        onChange={(e) =>
                          setProductForm((prev) => ({
                            ...prev,
                            badge_text: e.target.value,
                          }))
                        }
                        placeholder="VD: HOT, BEST SELLER"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block font-medium text-slate-800">
                        Phiên bản
                      </label>
                      <input
                        type="text"
                        maxLength={40}
                        value={productForm.version_label}
                        onChange={(e) =>
                          setProductForm((prev) => ({
                            ...prev,
                            version_label: e.target.value,
                          }))
                        }
                        placeholder="VD: v4.2 Stable"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block font-medium text-slate-800">
                        Nhãn bảo hành
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={productForm.warranty_label}
                        onChange={(e) =>
                          setProductForm((prev) => ({
                            ...prev,
                            warranty_label: e.target.value,
                          }))
                        }
                        placeholder="VD: Bảo hành 1 đổi 1 trọn gói"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                      />
                    </div>
                  </div>

                  {/* SLA (only rendered here when not already in manual/service panel) */}
                  {productForm.product_mode !== "paid_manual" &&
                    productForm.product_mode !== "service" && (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1">
                          <label className="block font-medium text-slate-800">
                            Thời gian hẹn xử lý đơn thủ công (giờ · khách được hủy nếu quá hẹn)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={720}
                            value={productForm.sla_hours}
                            onChange={(e) =>
                              setProductForm((prev) => ({
                                ...prev,
                                sla_hours: e.target.value,
                              }))
                            }
                            placeholder="VD: 2 (để trống = mặc định)"
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block font-medium text-slate-800">
                            Nhãn thời gian xử lý hiển thị
                          </label>
                          <input
                            type="text"
                            maxLength={100}
                            value={productForm.sla_label}
                            onChange={(e) =>
                              setProductForm((prev) => ({
                                ...prev,
                                sla_label: e.target.value,
                              }))
                            }
                            placeholder="VD: Bàn giao trong 15–30 phút"
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                          />
                        </div>
                      </div>
                    )}

                  <div className="space-y-1">
                    <label className="block font-medium text-slate-800">
                      Lưu ý trước khi mua
                    </label>
                    <textarea
                      rows={2}
                      maxLength={600}
                      value={productForm.pre_purchase_note}
                      onChange={(e) =>
                        setProductForm((prev) => ({
                          ...prev,
                          pre_purchase_note: e.target.value,
                        }))
                      }
                      placeholder="VD: Quay video từ lúc nhận TK|MK đến khi đăng nhập game, đổi mật khẩu ngay..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                    />
                  </div>

                  {/* Flash Sale */}
                  <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="block font-medium text-rose-700">
                        Giá Flash Sale (VND · nhỏ hơn giá bán thường)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={productForm.flash_sale_price}
                        onChange={(e) =>
                          setProductForm((prev) => ({
                            ...prev,
                            flash_sale_price: e.target.value,
                          }))
                        }
                        placeholder="Để trống nếu không chạy Flash Sale"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block font-medium text-rose-700">
                        Kết thúc Flash Sale (GMT+7)
                      </label>
                      <input
                        type="datetime-local"
                        value={productForm.flash_sale_ends_at}
                        onChange={(e) =>
                          setProductForm((prev) => ({
                            ...prev,
                            flash_sale_ends_at: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                      />
                    </div>
                  </div>

                  {/* Volume Tiers */}
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-slate-800">
                        Bảng giá sỉ theo số lượng ({productForm.volume_tiers.length}/5 bậc)
                      </span>
                      <button
                        type="button"
                        disabled={productForm.volume_tiers.length >= 5}
                        onClick={() =>
                          setProductForm((prev) => ({
                            ...prev,
                            volume_tiers: [
                              ...prev.volume_tiers,
                              { min_qty: 2, unit_price: 0 },
                            ],
                          }))
                        }
                        className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-[#1447E6] disabled:opacity-40"
                      >
                        + Thêm bậc giá sỉ
                      </button>
                    </div>
                    {productForm.volume_tiers.map((tier, idx) => (
                      <div key={idx} className="flex flex-wrap items-center gap-2">
                        <span className="text-slate-500">Từ</span>
                        <input
                          type="number"
                          min={2}
                          max={10000}
                          value={tier.min_qty}
                          onChange={(e) => {
                            const val = Number.parseInt(e.target.value, 10);
                            setProductForm((prev) => ({
                              ...prev,
                              volume_tiers: prev.volume_tiers.map((t, i) =>
                                i === idx
                                  ? { ...t, min_qty: Number.isFinite(val) ? val : 2 }
                                  : t
                              ),
                            }));
                          }}
                          className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-slate-900"
                        />
                        <span className="text-slate-500">món → đơn giá</span>
                        <input
                          type="number"
                          min={0}
                          value={tier.unit_price}
                          onChange={(e) => {
                            const val = Number.parseInt(e.target.value, 10);
                            setProductForm((prev) => ({
                              ...prev,
                              volume_tiers: prev.volume_tiers.map((t, i) =>
                                i === idx
                                  ? { ...t, unit_price: Number.isFinite(val) ? val : 0 }
                                  : t
                              ),
                            }));
                          }}
                          className="w-36 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setProductForm((prev) => ({
                              ...prev,
                              volume_tiers: prev.volume_tiers.filter((_, i) => i !== idx),
                            }))
                          }
                          className="rounded-lg border border-rose-200 px-2 py-1 text-rose-700"
                        >
                          Xóa
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Variant Grouping (only rendered here when not already in manual/service panel) */}
                  {productForm.product_mode !== "paid_manual" &&
                    productForm.product_mode !== "service" && (
                      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                        <p className="font-medium text-slate-800">
                          Nhóm biến thể gói / thời hạn (Variant Group)
                        </p>
                        <div className="grid gap-2.5 sm:grid-cols-3">
                          <div className="space-y-1">
                            <select
                              aria-label="Chọn nhóm biến thể"
                              value={
                                creatingNewVariantGroup
                                  ? "__new__"
                                  : productForm.variant_group
                              }
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === "__new__") {
                                  setCreatingNewVariantGroup(true);
                                  setProductForm((prev) => ({
                                    ...prev,
                                    variant_group: "",
                                  }));
                                } else {
                                  setCreatingNewVariantGroup(false);
                                  setProductForm((prev) => ({
                                    ...prev,
                                    variant_group: val,
                                  }));
                                }
                              }}
                              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900"
                            >
                              <option value="">Không gom nhóm</option>
                              {variantGroupOptions.map((g) => (
                                <option key={g.group} value={g.group}>
                                  {g.label} (#{g.group})
                                </option>
                              ))}
                              <option value="__new__">➕ Tạo nhóm mới...</option>
                            </select>
                            {creatingNewVariantGroup && (
                              <input
                                type="text"
                                value={productForm.variant_group}
                                onChange={(e) =>
                                  setProductForm((prev) => ({
                                    ...prev,
                                    variant_group: toKebabSlug(e.target.value),
                                  }))
                                }
                                placeholder="Mã nhóm mới (vd: cay-thue-blox-fruits)"
                                className="w-full rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                              />
                            )}
                          </div>
                          <input
                            type="text"
                            maxLength={40}
                            value={productForm.variant_label}
                            onChange={(e) =>
                              setProductForm((prev) => ({
                                ...prev,
                                variant_label: e.target.value,
                              }))
                            }
                            placeholder="Nhãn gói (vd: 7 Ngày / 30 Ngày)"
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-900"
                          />
                          <input
                            type="number"
                            min={0}
                            max={1000}
                            value={productForm.variant_sort_order}
                            onChange={(e) =>
                              setProductForm((prev) => ({
                                ...prev,
                                variant_sort_order: e.target.value,
                              }))
                            }
                            placeholder="Thứ tự gói (0, 1, 2...)"
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-slate-900"
                          />
                        </div>
                        <label className="inline-flex items-center gap-2 text-slate-600">
                          <input
                            type="checkbox"
                            checked={productForm.hide_from_store_grid}
                            onChange={(e) =>
                              setProductForm((prev) => ({
                                ...prev,
                                hide_from_store_grid: e.target.checked,
                              }))
                            }
                          />
                          <span>
                            Ẩn biến thể phụ khỏi lưới /store (chỉ hiện trong bộ chọn gói của sản phẩm chính)
                          </span>
                        </label>
                      </div>
                    )}

                  {/* Specs & HWID Lock */}
                  <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
                    <p className="font-medium text-slate-800">
                      Thông số kỹ thuật tùy chỉnh &amp; Xác thực HWID
                    </p>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <label className="flex items-start gap-2 rounded-lg border border-sky-200 bg-slate-50 p-2.5 text-sky-700">
                        <input
                          type="checkbox"
                          checked={productForm.product_specs.hwid_lock}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setProductForm((prev) => ({
                              ...prev,
                              product_specs: {
                                ...prev.product_specs,
                                hwid_lock: checked,
                                ...(checked ? {} : { require_hwid: false }),
                              },
                            }));
                          }}
                          className="mt-0.5"
                        />
                        <span>
                          <span className="block font-semibold text-sky-700">
                            Khóa thiết bị HWID (hwid_lock)
                          </span>
                          <span className="text-[11px] text-slate-500">
                            Ghi nhận HWID khi xác thực có gửi mã máy &amp; cho phép khách tự Reset HWID 7 ngày/lần trong trang Đơn hàng.
                          </span>
                        </span>
                      </label>
                      <label className="flex items-start gap-2 rounded-lg border border-sky-200 bg-slate-50 p-2.5 text-sky-700">
                        <input
                          type="checkbox"
                          checked={productForm.product_specs.require_hwid}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setProductForm((prev) => ({
                              ...prev,
                              product_specs: {
                                ...prev.product_specs,
                                require_hwid: checked,
                                ...(checked ? { hwid_lock: true } : {}),
                              },
                            }));
                          }}
                          className="mt-0.5"
                        />
                        <span>
                          <span className="block font-semibold text-sky-700">
                            Bắt buộc gửi HWID trên API (require_hwid)
                          </span>
                          <span className="text-[11px] text-slate-500">
                            Từ chối yêu cầu /api/v1/license/verify nếu thiếu HWID và tự động khóa cố định vào 1 thiết bị.
                          </span>
                        </span>
                      </label>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] text-slate-500">
                        Video preview MP4/WebM (tùy chọn)
                      </label>
                      <input
                        type="text"
                        value={productForm.product_specs.preview_video_url}
                        onChange={(e) =>
                          setProductForm((prev) => ({
                            ...prev,
                            product_specs: {
                              ...prev.product_specs,
                              preview_video_url: e.target.value,
                            },
                          }))
                        }
                        placeholder="https://... (để trống nếu không dùng)"
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-slate-900"
                      />
                    </div>

                    <div className="space-y-2.5 border-t border-slate-200 pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-medium text-slate-800">
                            Thẻ thông số tự đặt ({productForm.product_specs.custom_specs.length}/20)
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Chỉ các thông số bạn thêm ở đây mới hiển thị trên trang chi tiết sản phẩm.
                          </p>
                        </div>
                        <button
                          type="button"
                          data-testid="add-custom-spec-btn"
                          disabled={productForm.product_specs.custom_specs.length >= 20}
                          onClick={() =>
                            setProductForm((prev) => ({
                              ...prev,
                              product_specs: {
                                ...prev.product_specs,
                                custom_specs: [
                                  ...prev.product_specs.custom_specs,
                                  { label: "", value: "" },
                                ],
                              },
                            }))
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-[#1447E6]/45 bg-[#1447E6]/15 px-3 py-1.5 text-[11px] font-semibold text-[#1447E6] transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>+ Thêm thông số</span>
                        </button>
                      </div>

                      {productForm.product_specs.custom_specs.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] text-slate-500">
                          Chưa có thông số nào — trang sản phẩm sẽ tự ẩn mục Thông số kỹ thuật cho đến khi bạn thêm.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {productForm.product_specs.custom_specs.map((spec, idx) => (
                            <div
                              key={idx}
                              data-testid={`custom-spec-row-${idx}`}
                              className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 sm:grid-cols-[1fr_1.4fr_auto] sm:items-center"
                            >
                              <input
                                type="text"
                                maxLength={80}
                                value={spec.label}
                                aria-label={`Tên thông số ${idx + 1}`}
                                onChange={(e) => {
                                  const nextLabel = e.target.value;
                                  setProductForm((prev) => ({
                                    ...prev,
                                    product_specs: {
                                      ...prev.product_specs,
                                      custom_specs:
                                        prev.product_specs.custom_specs.map(
                                          (row, rIdx) =>
                                            rIdx === idx
                                              ? { ...row, label: nextLabel }
                                              : row
                                        ),
                                    },
                                  }));
                                }}
                                placeholder="Tên thông số (vd: Phiên bản, Định dạng...)"
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900"
                              />
                              <input
                                type="text"
                                maxLength={240}
                                value={spec.value}
                                aria-label={`Chi tiết thông số ${idx + 1}`}
                                onChange={(e) => {
                                  const nextValue = e.target.value;
                                  setProductForm((prev) => ({
                                    ...prev,
                                    product_specs: {
                                      ...prev.product_specs,
                                      custom_specs:
                                        prev.product_specs.custom_specs.map(
                                          (row, rIdx) =>
                                            rIdx === idx
                                              ? { ...row, value: nextValue }
                                              : row
                                        ),
                                    },
                                  }));
                                }}
                                placeholder="Chi tiết (vd: Max 2600, Trắng thông tin, Cao Thủ...)"
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900"
                              />
                              <button
                                type="button"
                                aria-label={`Xóa thông số ${idx + 1}`}
                                onClick={() =>
                                  setProductForm((prev) => ({
                                    ...prev,
                                    product_specs: {
                                      ...prev.product_specs,
                                      custom_specs:
                                        prev.product_specs.custom_specs.filter(
                                          (_, rIdx) => rIdx !== idx
                                        ),
                                    },
                                  }))
                                }
                                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rose-200 bg-rose-500/10 text-rose-700 transition hover:bg-rose-500/20"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </details>

              {/* Compact Visibility & Status Controls */}
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                <label className="flex items-center gap-2 text-slate-800">
                  <input
                    type="checkbox"
                    checked={productForm.is_on_sale}
                    onChange={(e) =>
                      setProductForm((prev) => ({
                        ...prev,
                        is_on_sale: e.target.checked,
                      }))
                    }
                  />
                  <span>Mở bán</span>
                </label>
                <label className="flex items-center gap-2 text-slate-800">
                  <input
                    type="checkbox"
                    checked={productForm.is_visible}
                    onChange={(e) =>
                      setProductForm((prev) => ({
                        ...prev,
                        is_visible: e.target.checked,
                      }))
                    }
                  />
                  <span>Hiện trên cửa hàng</span>
                </label>
                {isOwnerAdmin && (
                  <label className="flex items-center gap-2 text-slate-800">
                    <input
                      type="checkbox"
                      checked={productForm.is_featured}
                      onChange={(e) =>
                        setProductForm((prev) => ({
                          ...prev,
                          is_featured: e.target.checked,
                        }))
                      }
                    />
                    <span>Ghim nổi bật trang chủ</span>
                  </label>
                )}
                <select
                  aria-label="Trạng thái vận hành"
                  value={productForm.operational_status}
                  onChange={(e) =>
                    setProductForm((prev) => ({
                      ...prev,
                      operational_status: e.target.value as OperationalStatus,
                    }))
                  }
                  className="ml-auto rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-900"
                >
                  <option value="working">Hoạt động ổn</option>
                  <option value="updating">Đang cập nhật</option>
                  <option value="maintenance">Tạm bảo trì</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
                <button
                  type="button"
                  onClick={closeProductModalWithCleanup}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={
                    isPending || loadingPrivateFields || Boolean(privateFieldsError)
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid,#193CB8)] px-5 py-2 font-semibold text-white hover:brightness-110 disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                  <span>
                    {loadingPrivateFields
                      ? "Đang tải dữ liệu bảo mật..."
                      : privateFieldsError
                        ? "Đang khóa Lưu (cần tải lại)"
                        : isPending
                          ? "Đang lưu..."
                          : "Lưu sản phẩm"}
                  </span>
                </button>
              </div>
            </form>
        </div>
      </AdminDialog>

      {/* Quick Key Import Modal */}
      <AdminDialog
        open={Boolean(quickKeyTarget)}
        onClose={closeQuickKeyModalWithCleanup}
        disableBackdropClose={isPending}
        maxWidthClassName="max-w-lg"
        title={quickKeyTarget ? `Nạp kho · ${quickKeyTarget.name}` : "Nạp kho"}
        subtitle={
          quickKeyTarget
            ? `Hiện có ${quickKeyTarget.available_keys} key sẵn sàng giao tự động.`
            : undefined
        }
      >
        {quickKeyTarget && (
          <form onSubmit={handleQuickImportKeys} className="space-y-3 text-xs">
            {feedback?.type === "error" && (
              <AdminFeedbackBanner
                feedback={feedback}
                onDismiss={() => setFeedback(null)}
                inlineOnly
              />
            )}
            <div className="flex items-center justify-end">
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-500/25">
                <FileUp className="h-3.5 w-3.5" />
                <span>
                  {uploadingKeyAsset
                    ? "Đang tải..."
                    : "+ Đính kèm ảnh / tệp vào 1 dòng (≤4MB)"}
                </span>
                <input
                  type="file"
                  disabled={uploadingKeyAsset}
                  onChange={(e) => {
                    void handleUploadQueueLineAsset(e.target.files?.[0], "quick");
                    e.target.value = "";
                  }}
                  className="hidden"
                />
              </label>
            </div>
            <textarea
              rows={6}
              required
              value={quickRawKeys}
              onChange={(e) => setQuickRawKeys(e.target.value)}
              placeholder="Dán chữ / số / tk|mk / link ảnh / link tệp mới (mỗi dòng 1 món)..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
            />
            {quickRawKeys.trim() && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-[11px] text-emerald-700">
                  {quickKeyStats.validUniqueKeys.length} key hợp lệ
                  {quickKeyStats.duplicateCount > 0
                    ? ` · ${quickKeyStats.duplicateCount} key trùng`
                    : ""}
                </p>
                {quickKeyStats.duplicateCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setQuickRawKeys(quickKeyStats.validUniqueKeys.join("\n"))
                    }
                    className="rounded-lg border border-amber-200 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-500/20"
                  >
                    Lọc trùng
                  </button>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <Link
                href={`${basePath}?tab=keys&productId=${encodeURIComponent(quickKeyTarget.id)}`}
                className="text-sky-700 hover:underline"
              >
                Xem / Xóa key hiện có →
              </Link>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={closeQuickKeyModalWithCleanup}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={isPending || !quickRawKeys.trim()}
                  className="rounded-xl bg-[var(--accent-solid,#193CB8)] px-4 py-2 font-semibold text-white hover:brightness-110 disabled:opacity-50"
                >
                  {isPending ? "Đang nạp..." : "Nạp vào kho"}
                </button>
              </div>
            </div>
          </form>
        )}
      </AdminDialog>

      {/* Category Modal */}
      <AdminDialog
        open={categoryModalOpen}
        onClose={() => {
          setCategoryModalOpen(false);
          setFeedback((prev) => (prev?.type === "error" ? null : prev));
        }}
        disableBackdropClose={isPending}
        maxWidthClassName="max-w-md"
        title={categoryForm.id ? "Sửa danh mục" : "Thêm danh mục"}
      >
        <form onSubmit={handleSaveCategory} className="space-y-3 text-xs">
          {feedback?.type === "error" && (
            <AdminFeedbackBanner
              feedback={feedback}
              onDismiss={() => setFeedback(null)}
              inlineOnly
            />
          )}
          <div className="space-y-1">
            <label className="block font-medium text-slate-800">
              Tên danh mục
            </label>
            <input
              type="text"
              required
              value={categoryForm.name}
              onChange={(e) => {
                const name = e.target.value;
                setCategoryForm((prev) => ({
                  ...prev,
                  name,
                  slug: prev.id ? prev.slug : toKebabSlug(name),
                }));
              }}
              placeholder="VD: Tài khoản VIP, Tool Mod, Game Pass..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
            />
          </div>
          <div className="space-y-1">
            <label className="block font-medium text-slate-800">
              Mô tả ngắn (tuỳ chọn)
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={categoryForm.description}
              onChange={(e) =>
                setCategoryForm((prev) => ({
                  ...prev,
                  description: e.target.value,
                }))
              }
              placeholder="Mô tả ngắn giúp khách dễ nhận biết danh mục..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
            />
          </div>
          {categoryForm.slug && (
            <p className="font-mono text-[11px] text-slate-500">
              Đường dẫn danh mục:{" "}
              <span className="text-slate-800">/store?category={categoryForm.slug}</span>
            </p>
          )}
          <label className="flex items-center gap-2 text-slate-800">
            <input
              type="checkbox"
              checked={categoryForm.is_visible}
              onChange={(e) =>
                setCategoryForm((prev) => ({ ...prev, is_visible: e.target.checked }))
              }
            />
            <span>Hiện trên cửa hàng</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setCategoryModalOpen(false);
                setFeedback((prev) => (prev?.type === "error" ? null : prev));
              }}
              className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-xl bg-[var(--accent-solid,#193CB8)] px-4 py-2 font-semibold text-white hover:brightness-110 disabled:opacity-50"
            >
              Lưu danh mục
            </button>
          </div>
        </form>
      </AdminDialog>

      {/* Quick Storefront Preview Modal */}
      <AdminDialog
        open={Boolean(previewTarget)}
        onClose={() => setPreviewTarget(null)}
        feedback={feedback}
        onDismissFeedback={() => setFeedback(null)}
        maxWidthClassName="max-w-3xl"
        title={previewTarget ? `Xem trước: ${previewTarget.name}` : "Xem trước sản phẩm"}
        subtitle={
          previewTarget
            ? `Đường dẫn: /store/${previewTarget.slug}`
            : undefined
        }
      >
        {previewTarget && (
          <div className="space-y-4 text-xs">
            <LazyProductLivePreview
              product={buildPreviewFromProductRow(previewTarget)}
              defaultTab="card"
            />
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setPreviewTarget(null)}
                className="min-h-9 rounded-xl border border-slate-200 px-4 py-2 text-slate-600 hover:text-slate-900"
              >
                Đóng
              </button>
            </div>
          </div>
        )}
      </AdminDialog>

      {/* Bulk Delete Products Confirmation Modal (Owner Admin only) */}
      {isOwnerAdmin && (
        <AdminDialog
          open={bulkDeleteDialogOpen && selectedProducts.length > 0}
          onClose={() => {
            if (!isPending) setBulkDeleteDialogOpen(false);
          }}
          disableBackdropClose={isPending}
          maxWidthClassName="max-w-md"
          title={`Xóa ${selectedProducts.length} sản phẩm đã chọn?`}
          subtitle="Thao tác xóa vĩnh viễn và không thể hoàn tác."
        >
          <div
            data-testid="admin-products-bulk-delete-dialog"
            className="space-y-3.5 text-xs"
          >
            <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-500/10 p-3 text-rose-800 dark:border-rose-500/35 dark:text-rose-200">
              <p className="font-semibold">
                Danh sách sản phẩm sẽ xóa ({selectedProducts.length}):
              </p>
              <ul className="max-h-40 space-y-1 overflow-y-auto pl-4 list-disc text-[11px]">
                {selectedProducts.slice(0, 8).map((item) => (
                  <li key={item.id} className="truncate">
                    {item.name}
                  </li>
                ))}
                {selectedProducts.length > 8 && (
                  <li className="list-none font-semibold">
                    ...và {selectedProducts.length - 8} sản phẩm khác
                  </li>
                )}
              </ul>
              <p className="pt-1 text-[11px] opacity-90">
                Lưu ý: Sản phẩm nào đã phát sinh đơn hàng sẽ tự động được giữ lại
                để bảo toàn lịch sử đơn hàng (bạn có thể Ẩn hoặc Ngừng bán thay vì
                xóa).
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isPending}
                onClick={() => setBulkDeleteDialogOpen(false)}
                className="min-h-9 rounded-xl border border-slate-200 px-4 py-2 font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                data-testid="admin-products-bulk-delete-confirm"
                disabled={isPending}
                onClick={handleConfirmBulkDeleteProducts}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 font-semibold text-white transition hover:bg-rose-500 active:scale-[0.98] disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isPending
                    ? "Đang xóa..."
                    : `Xác nhận xóa ${selectedProducts.length} sản phẩm`}
                </span>
              </button>
            </div>
          </div>
        </AdminDialog>
      )}
      {isOwnerAdmin && bfTemplateModalOpen && (
        <LazyBloxFruitsTemplateModal
          open={bfTemplateModalOpen}
          onClose={() => setBfTemplateModalOpen(false)}
          isPending={isPending}
          statuses={bloxFruitsTemplateStatuses}
          onInstallGroups={handleInstallBloxFruitsTemplates}
          onToggleGroups={handleToggleBloxFruitsGroups}
          onInspectGroup={(groupQuery) => {
            setSearchInput(groupQuery);
            pushFilters({
              tab: "products",
              q: groupQuery,
              mode: "",
              category: "",
              grid: "",
            });
          }}
        />
      )}
    </div>
  );
}
