"use client";

import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Flame,
  FolderTree,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Link2,
  Loader2,
  MessageSquare,
  Package,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Star,
  Tag,
  Trash2,
  Upload,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState, useTransition } from "react";
import {
  deleteAvailableKeyAction,
  deleteCategoryAction,
  deleteProductAction,
  deleteReviewAction,
  importProductKeysAction,
  toggleProductQuickFlagAction,
  toggleReviewVisibilityAction,
  upsertCategoryAction,
  upsertProductAction,
} from "@/app/admin/products/actions";
import { MarkdownContent } from "@/components/shared/MarkdownContent";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { tryCreateClient } from "@/lib/supabase/client";
import type {
  Category,
  DownloadVisibility,
  OperationalStatus,
  ProductKey,
  ProductMode,
  ProductPublic,
  Review,
  ServiceFieldConfig,
  VolumeTierConfig,
} from "@/lib/supabase/types";
import { optimizeImageForUpload } from "@/lib/utils/client-image";
import { analyzeRawKeyBatch } from "@/lib/utils/admin-tools";
import {
  parseServiceFields,
  parseVolumeTiers,
} from "@/lib/utils/credential-format";
import { DEFAULT_PAGE_SIZE } from "@/lib/utils/pagination";
import {
  buildSafeStoragePath,
  validateProductImageFile,
} from "@/lib/validation/admin";

export type ProductsAdminTab = "products" | "categories" | "keys" | "reviews";

export interface AdminKeyListItem extends ProductKey {
  productName: string;
}

export interface AdminReviewListItem extends Review {
  productName: string;
  productSlug: string;
  reviewerEmail: string;
}

interface ProductsAdminClientProps {
  activeTab: ProductsAdminTab;
  searchQuery: string;
  modeFilter?: string;
  selectedProductId: string;
  currentPage: number;
  totalPages: number;
  totalItems: number;
  permissions: {
    canProducts: boolean;
    canKeys: boolean;
    canReviews: boolean;
  };
  categories: Category[];
  allCategories: Category[];
  products: ProductPublic[];
  productOptions: { id: string; name: string; product_mode?: ProductMode }[];
  keys: AdminKeyListItem[];
  reviews: AdminReviewListItem[];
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

function parseGalleryArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

interface ProductFormState {
  id?: string;
  category_id: string;
  name: string;
  slug: string;
  short_description: string;
  description: string;
  product_mode: ProductMode;
  bypass_url: string;
  free_instruction: string;
  free_public_code: string;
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
  volume_tiers: { min_qty: string; unit_price: string }[];
  allow_preorder: boolean;
  flash_sale_price: string;
  flash_sale_ends_at: string;
  low_stock_threshold: string;
  cost_price: string;
  price: string;
  original_price: string;
  thumbnail_url: string;
  gallery_urls: string[];
  badge_text: string;
  is_featured: boolean;
  is_visible: boolean;
  is_on_sale: boolean;
  sort_order: string;
}

interface CategoryFormState {
  id?: string;
  name: string;
  slug: string;
  description: string;
  sort_order: string;
  is_visible: boolean;
}

function toVnDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(d)
    .replace(" ", "T");
}

function fromVnDatetimeLocal(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const isoCandidate =
    trimmed.length === 16 ? `${trimmed}:00+07:00` : `${trimmed}+07:00`;
  const parsed = new Date(isoCandidate);
  return Number.isNaN(parsed.getTime()) ? trimmed : parsed.toISOString();
}

const PRODUCT_MODE_BADGES: Record<
  ProductMode,
  { label: string; className: string }
> = {
  paid_manual: {
    label: "Duyệt tay",
    className: "border-amber-500/35 bg-amber-500/15 text-amber-200",
  },
  paid_auto: {
    label: "Tự động",
    className: "border-purple-500/35 bg-purple-500/15 text-purple-200",
  },
  service: {
    label: "Dịch vụ",
    className: "border-sky-500/35 bg-sky-500/15 text-sky-200",
  },
  free_link: {
    label: "Free · Vượt link",
    className: "border-cyan-500/35 bg-cyan-500/15 text-cyan-200",
  },
  free_direct: {
    label: "Free · Nhận ngay",
    className: "border-emerald-500/35 bg-emerald-500/15 text-emerald-200",
  },
};

const PRODUCT_MODE_OPTIONS: {
  value: ProductMode;
  title: string;
  desc: string;
  icon: typeof ShieldCheck;
}[] = [
  {
    value: "paid_auto",
    title: "Giao tự động (Kho Key)",
    desc: "Trừ ví & xuất key tự động từ kho ngay lập tức.",
    icon: Zap,
  },
  {
    value: "paid_manual",
    title: "Duyệt thủ công",
    desc: "Trừ ví, tạo đơn chờ quản trị viên kiểm tra & giao kết quả.",
    icon: ShieldCheck,
  },
  {
    value: "service",
    title: "Dịch vụ theo yêu cầu",
    desc: "Khách điền thông tin tài khoản/UID, theo dõi tiến độ & cam kết SLA.",
    icon: Wrench,
  },
];

const EMPTY_PRODUCT_FORM: ProductFormState = {
  category_id: "",
  name: "",
  slug: "",
  short_description: "",
  description: "",
  product_mode: "paid_manual",
  bypass_url: "",
  free_instruction: "",
  free_public_code: "",
  operational_status: "working",
  version_label: "",
  download_url: "",
  download_visibility: "buyers_only",
  warranty_label: "",
  pre_purchase_note: "",
  variant_group: "",
  variant_label: "",
  variant_sort_order: "0",
  hide_from_store_grid: false,
  service_fields: [],
  sla_hours: "24",
  sla_label: "",
  volume_tiers: [],
  allow_preorder: false,
  flash_sale_price: "",
  flash_sale_ends_at: "",
  low_stock_threshold: "3",
  cost_price: "0",
  price: "0",
  original_price: "",
  thumbnail_url: "",
  gallery_urls: [],
  badge_text: "",
  is_featured: false,
  is_visible: true,
  is_on_sale: true,
  sort_order: "0",
};

const EMPTY_CATEGORY_FORM: CategoryFormState = {
  name: "",
  slug: "",
  description: "",
  sort_order: "0",
  is_visible: true,
};

function isSafeHttpUrl(href: string | null | undefined): href is string {
  if (!href) return false;
  const trimmed = href.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function ProductsAdminClient({
  activeTab,
  searchQuery,
  modeFilter = "",
  selectedProductId,
  currentPage,
  totalPages,
  totalItems,
  permissions,
  categories,
  allCategories,
  products,
  productOptions,
  keys,
  reviews,
}: ProductsAdminClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [searchInput, setSearchInput] = useState(searchQuery);
  const [modeSelect, setModeSelect] = useState(modeFilter);
  const [keyProductFilter, setKeyProductFilter] = useState(selectedProductId);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Product modal state
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [productStudioTab, setProductStudioTab] = useState<
    "info" | "media" | "pricing" | "promo"
  >("info");
  const [descriptionPreviewMode, setDescriptionPreviewMode] = useState<
    "edit" | "preview"
  >("edit");
  const [productForm, setProductForm] = useState<ProductFormState>(EMPTY_PRODUCT_FORM);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [loadingFreeCode, setLoadingFreeCode] = useState(false);
  const [copiedRowSlug, setCopiedRowSlug] = useState<string | null>(null);

  // Category modal state
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [categoryForm, setCategoryForm] = useState<CategoryFormState>(EMPTY_CATEGORY_FORM);

  const keyCapableProductOptions = useMemo(
    () =>
      productOptions.filter(
        (opt) => (opt.product_mode ?? "paid_auto") === "paid_auto"
      ),
    [productOptions]
  );

  // Key import modal state
  const [keyModalOpen, setKeyModalOpen] = useState(false);
  const [importProductId, setImportProductId] = useState(
    (selectedProductId &&
    keyCapableProductOptions.some((opt) => opt.id === selectedProductId)
      ? selectedProductId
      : "") ||
      keyCapableProductOptions[0]?.id ||
      ""
  );
  const [rawKeysText, setRawKeysText] = useState("");
  const keyBatchStats = useMemo(
    () => analyzeRawKeyBatch(rawKeysText),
    [rawKeysText]
  );

  const categoryNameMap = useMemo(
    () => new Map(allCategories.map((c) => [c.id, c.name])),
    [allCategories]
  );

  const navigateWithParams = (updates: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    const tab = updates.tab ?? activeTab;
    const q = updates.q !== undefined ? updates.q : searchInput;
    const mode = updates.mode !== undefined ? updates.mode : modeSelect;
    const productId =
      updates.productId !== undefined ? updates.productId : keyProductFilter;

    params.set("tab", tab);
    if (q.trim()) params.set("q", q.trim());
    if (tab === "products" && mode.trim()) params.set("mode", mode.trim());
    if (tab === "keys" && productId.trim()) params.set("productId", productId.trim());
    if (updates.page && updates.page !== "1") params.set("page", updates.page);

    startTransition(() => {
      router.push(`/admin/products?${params.toString()}`, { scroll: false });
    });
  };

  const handleToggleVisibility = useCallback(
    (product: ProductPublic) => {
      setFeedback(null);
      startTransition(async () => {
        const res = await toggleProductQuickFlagAction({
          id: product.id,
          field: "is_visible",
          value: !product.is_visible,
        });
        setFeedback({ type: res.ok ? "success" : "error", text: res.message });
        if (res.ok) router.refresh();
      });
    },
    [router]
  );

  const handleCopyRowFreeUrl = useCallback((slug: string) => {
    const pathUrl = `/free/${slug}`;
    const fullUrl =
      typeof window !== "undefined" ? `${window.location.origin}${pathUrl}` : pathUrl;
    void navigator.clipboard?.writeText(fullUrl);
    setCopiedRowSlug(slug);
    setTimeout(() => {
      setCopiedRowSlug((prev) => (prev === slug ? null : prev));
    }, 1800);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    navigateWithParams({ q: searchInput, mode: modeSelect, page: "1" });
  };

  const openCreateProduct = () => {
    setFeedback(null);
    setLoadingFreeCode(false);
    setProductStudioTab("info");
    setDescriptionPreviewMode("edit");
    setProductForm({
      ...EMPTY_PRODUCT_FORM,
      category_id: allCategories[0]?.id ?? "",
    });
    setProductModalOpen(true);
  };

  const loadPrivateFieldsForProduct = useCallback(
    async (
      product: ProductPublic,
      mode: ProductMode,
      matchGuard: (prev: ProductFormState) => boolean
    ) => {
      const supabase = tryCreateClient();
      if (!supabase) return;

      setLoadingFreeCode(true);
      try {
        const { data, error } = await supabase.rpc(
          "admin_get_product_private_fields",
          {
            p_product_id: product.id,
          }
        );

        if (!error && data && typeof data === "object" && !Array.isArray(data)) {
          const rec = data as {
            free_public_code?: unknown;
            download_url?: unknown;
            cost_price?: unknown;
          };
          setProductForm((prev) =>
            matchGuard(prev)
              ? {
                  ...prev,
                  ...(typeof rec.free_public_code === "string"
                    ? { free_public_code: rec.free_public_code }
                    : {}),
                  ...(typeof rec.download_url === "string"
                    ? { download_url: rec.download_url }
                    : {}),
                  ...(typeof rec.cost_price === "number" &&
                  Number.isFinite(rec.cost_price)
                    ? { cost_price: String(rec.cost_price) }
                    : {}),
                }
              : prev
          );
          return;
        }

        if (mode === "free_link") {
          const legacyRes = await supabase.rpc("admin_get_product_free_code", {
            p_product_id: product.id,
          });
          if (typeof legacyRes.data === "string") {
            setProductForm((prev) =>
              matchGuard(prev)
                ? { ...prev, free_public_code: legacyRes.data as string }
                : prev
            );
          }
        }
      } finally {
        setLoadingFreeCode(false);
      }
    },
    []
  );

  const openEditProduct = useCallback(
    (product: ProductPublic) => {
      setFeedback(null);
      setProductStudioTab("info");
      setDescriptionPreviewMode("edit");
      const mode = product.product_mode ?? "paid_auto";
      setProductForm({
        id: product.id,
        category_id: product.category_id ?? "",
        name: product.name,
        slug: product.slug,
        short_description: product.short_description,
        description: product.description,
        product_mode: mode,
        bypass_url: product.bypass_url ?? "",
        free_instruction: product.free_instruction ?? "",
        free_public_code: product.free_direct_code ?? "",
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
          typeof product.sla_hours === "number"
            ? String(product.sla_hours)
            : "",
        sla_label: product.sla_label ?? "",
        volume_tiers: parseVolumeTiers(product.volume_tiers).map((tier) => ({
          min_qty: String(tier.min_qty),
          unit_price: String(tier.unit_price),
        })),
        allow_preorder: Boolean(product.allow_preorder),
        flash_sale_price:
          typeof product.flash_sale_price === "number"
            ? String(product.flash_sale_price)
            : "",
        flash_sale_ends_at: toVnDatetimeLocal(product.flash_sale_ends_at),
        low_stock_threshold: String(product.low_stock_threshold ?? 3),
        cost_price: "0",
        price: String(product.price),
        original_price:
          typeof product.original_price === "number"
            ? String(product.original_price)
            : "",
        thumbnail_url: product.thumbnail_url ?? "",
        gallery_urls: parseGalleryArray(product.gallery_urls),
        badge_text: product.badge_text ?? "",
        is_featured: product.is_featured,
        is_visible: product.is_visible,
        is_on_sale: product.is_on_sale,
        sort_order: String(product.sort_order),
      });
      setProductModalOpen(true);

      void loadPrivateFieldsForProduct(
        product,
        mode,
        (prev) => prev.id === product.id
      );
    },
    [loadPrivateFieldsForProduct]
  );

  const openCloneVariantProduct = useCallback(
    (product: ProductPublic) => {
      setFeedback(null);
      setProductStudioTab("promo");
      const mode = product.product_mode ?? "paid_auto";
      const baseGroup = (product.variant_group || product.slug).trim();
      const cloneSlug = `${product.slug}-goi-moi`.slice(0, 160);
      setProductForm({
        ...EMPTY_PRODUCT_FORM,
        category_id: product.category_id ?? "",
        name: `${product.name} - Gói mới`,
        slug: cloneSlug,
        short_description: product.short_description,
        description: product.description,
        product_mode: mode,
        bypass_url: product.bypass_url ?? "",
        free_instruction: product.free_instruction ?? "",
        free_public_code: product.free_direct_code ?? "",
        operational_status: product.operational_status ?? "working",
        version_label: product.version_label ?? "",
        download_url: product.public_download_url ?? "",
        download_visibility: product.download_visibility ?? "buyers_only",
        warranty_label: product.warranty_label ?? "",
        pre_purchase_note: product.pre_purchase_note ?? "",
        variant_group: baseGroup,
        variant_label: "7 Ngày",
        variant_sort_order: String((product.variant_sort_order ?? 0) + 1),
        hide_from_store_grid: true,
        service_fields: parseServiceFields(product.service_fields),
        sla_hours:
          typeof product.sla_hours === "number"
            ? String(product.sla_hours)
            : "",
        sla_label: product.sla_label ?? "",
        volume_tiers: parseVolumeTiers(product.volume_tiers).map((tier) => ({
          min_qty: String(tier.min_qty),
          unit_price: String(tier.unit_price),
        })),
        allow_preorder: Boolean(product.allow_preorder),
        flash_sale_price:
          typeof product.flash_sale_price === "number"
            ? String(product.flash_sale_price)
            : "",
        flash_sale_ends_at: toVnDatetimeLocal(product.flash_sale_ends_at),
        low_stock_threshold: String(product.low_stock_threshold ?? 3),
        price: String(product.price),
        original_price:
          typeof product.original_price === "number"
            ? String(product.original_price)
            : "",
        thumbnail_url: product.thumbnail_url ?? "",
        gallery_urls: parseGalleryArray(product.gallery_urls),
        badge_text: product.badge_text ?? "",
        is_featured: false,
        is_visible: true,
        is_on_sale: true,
        sort_order: String(product.sort_order + 1),
      });
      setProductModalOpen(true);

      void loadPrivateFieldsForProduct(
        product,
        mode,
        (prev) => !prev.id && prev.slug === cloneSlug
      );
    },
    [loadPrivateFieldsForProduct]
  );

  const handleUploadProductImage = async (
    file: File | undefined,
    target: "thumbnail" | "gallery"
  ) => {
    if (!file) return;
    const validation = validateProductImageFile(file);
    if (!validation.ok) {
      setFeedback({ type: "error", text: validation.error });
      return;
    }

    const supabase = tryCreateClient();
    if (!supabase) {
      setFeedback({
        type: "error",
        text: "Chưa cấu hình Supabase Storage trên trình duyệt.",
      });
      return;
    }

    setUploadingImage(true);
    setFeedback(null);
    try {
      const optimized = await optimizeImageForUpload(file, "card");
      const storagePath = buildSafeStoragePath("products", optimized.file.name);
      const { error } = await supabase.storage
        .from("public-media")
        .upload(storagePath, optimized.file, {
          contentType: optimized.contentType,
          cacheControl: "31536000",
          upsert: false,
        });

      if (error) {
        setFeedback({
          type: "error",
          text: `Tải ảnh lên thất bại: ${error.message}`,
        });
        return;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from("public-media").getPublicUrl(storagePath);

      if (target === "thumbnail") {
        setProductForm((prev) => ({ ...prev, thumbnail_url: publicUrl }));
      } else {
        setProductForm((prev) => ({
          ...prev,
          gallery_urls: [...prev.gallery_urls, publicUrl].slice(0, 12),
        }));
      }

      setFeedback({
        type: "success",
        text: "Đã tải ảnh lên kho lưu trữ thành công.",
      });
    } finally {
      setUploadingImage(false);
    }
  };

  const handleUploadMultipleGalleryImages = async (
    fileList: FileList | null
  ) => {
    if (!fileList || fileList.length === 0) return;
    const remainingSlots = Math.max(0, 12 - productForm.gallery_urls.length);
    if (remainingSlots <= 0) {
      setFeedback({
        type: "error",
        text: "Thư viện đã đạt tối đa 12 ảnh trưng bày.",
      });
      return;
    }

    const files = Array.from(fileList).slice(0, remainingSlots);
    const supabase = tryCreateClient();
    if (!supabase) {
      setFeedback({
        type: "error",
        text: "Chưa cấu hình kho lưu trữ trên trình duyệt.",
      });
      return;
    }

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
        const optimized = await optimizeImageForUpload(file, "card");
        const storagePath = buildSafeStoragePath("products", optimized.file.name);
        const { error } = await supabase.storage
          .from("public-media")
          .upload(storagePath, optimized.file, {
            contentType: optimized.contentType,
            cacheControl: "31536000",
            upsert: false,
          });
        if (!error) {
          const {
            data: { publicUrl },
          } = supabase.storage.from("public-media").getPublicUrl(storagePath);
          uploadedUrls.push(publicUrl);
        }
      }

      if (uploadedUrls.length > 0) {
        setProductForm((prev) => ({
          ...prev,
          thumbnail_url: prev.thumbnail_url.trim()
            ? prev.thumbnail_url
            : uploadedUrls[0]!,
          gallery_urls: [...prev.gallery_urls, ...uploadedUrls].slice(0, 12),
        }));
        setFeedback({
          type: "success",
          text: `Đã tải lên ${uploadedUrls.length} ảnh trưng bày thành công.`,
        });
      }
    } finally {
      setUploadingImage(false);
    }
  };

  const moveGalleryImage = (index: number, delta: -1 | 1) => {
    setProductForm((prev) => {
      const next = [...prev.gallery_urls];
      const targetIndex = index + delta;
      if (targetIndex < 0 || targetIndex >= next.length) return prev;
      const current = next[index]!;
      next[index] = next[targetIndex]!;
      next[targetIndex] = current;
      return { ...prev, gallery_urls: next };
    });
  };

  const insertMarkdownSnippet = (snippet: string) => {
    setProductForm((prev) => ({
      ...prev,
      description: prev.description.trim()
        ? `${prev.description.trimEnd()}\n\n${snippet}`
        : snippet,
    }));
  };

  const handleSaveProduct = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);
    const isFreeMode =
      productForm.product_mode === "free_link" ||
      productForm.product_mode === "free_direct";
    const parsedPrice = Number.parseInt(productForm.price, 10);
    const parsedOrig = productForm.original_price.trim()
      ? Number.parseInt(productForm.original_price, 10)
      : null;
    const parsedSort = Number.parseInt(productForm.sort_order, 10);
    const parsedVariantSort = Number.parseInt(productForm.variant_sort_order, 10);
    const parsedCostPrice = Number.parseInt(productForm.cost_price, 10);
    const parsedLowStockThreshold = Number.parseInt(
      productForm.low_stock_threshold,
      10
    );
    const parsedSlaHours = productForm.sla_hours.trim()
      ? Number.parseInt(productForm.sla_hours, 10)
      : null;
    const parsedFlashSalePrice = productForm.flash_sale_price.trim()
      ? Number.parseInt(productForm.flash_sale_price, 10)
      : null;
    const parsedVolumeTiers: VolumeTierConfig[] = productForm.volume_tiers
      .map((row) => ({
        min_qty: Number.parseInt(row.min_qty, 10),
        unit_price: Number.parseInt(row.unit_price, 10),
      }))
      .filter((row) => Number.isFinite(row.min_qty) && Number.isFinite(row.unit_price));

    startTransition(async () => {
      const res = await upsertProductAction({
        id: productForm.id,
        category_id: productForm.category_id || null,
        name: productForm.name,
        slug: productForm.slug,
        short_description: productForm.short_description,
        description: productForm.description,
        product_mode: productForm.product_mode,
        bypass_url:
          productForm.product_mode === "free_link"
            ? productForm.bypass_url.trim() || null
            : null,
        free_instruction: isFreeMode ? productForm.free_instruction : "",
        free_public_code: isFreeMode
          ? productForm.free_public_code.trim() || null
          : null,
        operational_status: productForm.operational_status,
        version_label: productForm.version_label.trim(),
        download_url: productForm.download_url.trim() || null,
        download_visibility: productForm.download_visibility,
        warranty_label: productForm.warranty_label.trim(),
        pre_purchase_note: productForm.pre_purchase_note.trim(),
        variant_group: productForm.variant_group.trim() || null,
        variant_label: productForm.variant_label.trim(),
        variant_sort_order: Number.isFinite(parsedVariantSort)
          ? parsedVariantSort
          : 0,
        hide_from_store_grid: productForm.hide_from_store_grid,
        service_fields:
          productForm.product_mode === "service"
            ? productForm.service_fields
            : [],
        sla_hours:
          productForm.product_mode === "service" ||
          productForm.product_mode === "paid_manual"
            ? parsedSlaHours !== null && Number.isFinite(parsedSlaHours)
              ? parsedSlaHours
              : null
            : null,
        sla_label:
          productForm.product_mode === "service" ||
          productForm.product_mode === "paid_manual"
            ? productForm.sla_label.trim()
            : "",
        volume_tiers: isFreeMode ? [] : parsedVolumeTiers,
        allow_preorder:
          productForm.product_mode === "paid_auto"
            ? productForm.allow_preorder
            : false,
        flash_sale_price:
          isFreeMode ||
          parsedFlashSalePrice === null ||
          !Number.isFinite(parsedFlashSalePrice)
            ? null
            : parsedFlashSalePrice,
        flash_sale_ends_at: isFreeMode
          ? null
          : fromVnDatetimeLocal(productForm.flash_sale_ends_at),
        low_stock_threshold: Number.isFinite(parsedLowStockThreshold)
          ? parsedLowStockThreshold
          : 3,
        cost_price: isFreeMode
          ? 0
          : Number.isFinite(parsedCostPrice)
            ? parsedCostPrice
            : 0,
        price: isFreeMode ? 0 : Number.isFinite(parsedPrice) ? parsedPrice : -1,
        original_price: isFreeMode ? null : parsedOrig,
        thumbnail_url: productForm.thumbnail_url || null,
        gallery_urls: productForm.gallery_urls,
        badge_text: productForm.badge_text || null,
        is_featured: productForm.is_featured,
        is_visible: productForm.is_visible,
        is_on_sale: productForm.is_on_sale,
        sort_order: Number.isFinite(parsedSort) ? parsedSort : 0,
      });

      setFeedback({
        type: res.ok ? "success" : "error",
        text: res.message,
      });
      if (res.ok) {
        setProductModalOpen(false);
        router.refresh();
      }
    });
  };

  const handleDeleteProduct = useCallback(
    (product: ProductPublic) => {
      if (!window.confirm(`Xóa sản phẩm "${product.name}"?`)) return;
      setFeedback(null);
      startTransition(async () => {
        const res = await deleteProductAction(product.id);
        setFeedback({ type: res.ok ? "success" : "error", text: res.message });
        if (res.ok) router.refresh();
      });
    },
    [router]
  );

  const openCreateCategory = () => {
    setFeedback(null);
    setCategoryForm(EMPTY_CATEGORY_FORM);
    setCategoryModalOpen(true);
  };

  const openEditCategory = useCallback((cat: Category) => {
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
  }, []);

  const handleSaveCategory = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);
    const parsedSort = Number.parseInt(categoryForm.sort_order, 10);

    startTransition(async () => {
      const res = await upsertCategoryAction({
        id: categoryForm.id,
        name: categoryForm.name,
        slug: categoryForm.slug,
        description: categoryForm.description || null,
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

  const handleDeleteCategory = useCallback(
    (cat: Category) => {
      if (!window.confirm(`Xóa danh mục "${cat.name}"?`)) return;
      setFeedback(null);
      startTransition(async () => {
        const res = await deleteCategoryAction(cat.id);
        setFeedback({ type: res.ok ? "success" : "error", text: res.message });
        if (res.ok) router.refresh();
      });
    },
    [router]
  );

  const openImportKeysModal = useCallback(
    (productId?: string) => {
      setFeedback(null);
      setImportProductId(
        productId ||
          (selectedProductId &&
          keyCapableProductOptions.some((opt) => opt.id === selectedProductId)
            ? selectedProductId
            : "") ||
          keyCapableProductOptions[0]?.id ||
          ""
      );
      setRawKeysText("");
      setKeyModalOpen(true);
    },
    [selectedProductId, keyCapableProductOptions]
  );

  const handleImportKeys = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await importProductKeysAction({
        productId: importProductId,
        rawKeys: rawKeysText,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setKeyModalOpen(false);
        setRawKeysText("");
        router.refresh();
      }
    });
  };

  const handleDeleteAvailableKey = useCallback(
    (keyRow: AdminKeyListItem) => {
      if (!window.confirm("Xóa license key khả dụng này khỏi kho?")) return;
      setFeedback(null);
      startTransition(async () => {
        const res = await deleteAvailableKeyAction(keyRow.id);
        setFeedback({ type: res.ok ? "success" : "error", text: res.message });
        if (res.ok) router.refresh();
      });
    },
    [router]
  );

  const handleToggleReview = useCallback(
    (review: AdminReviewListItem) => {
      setFeedback(null);
      startTransition(async () => {
        const res = await toggleReviewVisibilityAction({
          reviewId: review.id,
          isVisible: !review.is_visible,
        });
        setFeedback({ type: res.ok ? "success" : "error", text: res.message });
        if (res.ok) router.refresh();
      });
    },
    [router]
  );

  const handleDeleteReview = useCallback(
    (review: AdminReviewListItem) => {
      if (!window.confirm("Xóa vĩnh viễn đánh giá này?")) return;
      setFeedback(null);
      startTransition(async () => {
        const res = await deleteReviewAction(review.id);
        setFeedback({ type: res.ok ? "success" : "error", text: res.message });
        if (res.ok) router.refresh();
      });
    },
    [router]
  );

  const tabs: {
    id: ProductsAdminTab;
    label: string;
    icon: typeof Package;
    allowed: boolean;
  }[] = [
    {
      id: "products",
      label: "Sản phẩm",
      icon: Package,
      allowed: permissions.canProducts,
    },
    {
      id: "categories",
      label: "Danh mục",
      icon: FolderTree,
      allowed: permissions.canProducts,
    },
    {
      id: "keys",
      label: "Kho License Key",
      icon: KeyRound,
      allowed: permissions.canKeys,
    },
    {
      id: "reviews",
      label: "Kiểm duyệt đánh giá",
      icon: MessageSquare,
      allowed: permissions.canReviews,
    },
  ];

  const baseQueryParams = useMemo<Record<string, string | undefined>>(
    () => ({
      tab: activeTab,
      q: searchQuery || undefined,
      mode: activeTab === "products" && modeFilter ? modeFilter : undefined,
      productId:
        activeTab === "keys" && selectedProductId
          ? selectedProductId
          : undefined,
    }),
    [activeTab, searchQuery, modeFilter, selectedProductId]
  );

  const tabContentSection = useMemo(
    () => (
      <section className="rounded-2xl border border-white/10 bg-[#121217] p-4 sm:p-6">
        {activeTab === "products" && (
          <>
            {products.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">
                Không có sản phẩm nào phù hợp.
              </p>
            ) : (
              <>
                <div className="space-y-3 md:hidden">
                  {products.map((p) => {
                    const mode = p.product_mode ?? "paid_auto";
                    const modeBadge = PRODUCT_MODE_BADGES[mode];
                    const isFree =
                      mode === "free_link" || mode === "free_direct";
                    return (
                      <div
                        key={p.id}
                        className="space-y-2.5 rounded-xl border border-white/10 bg-[#09090B] p-3.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#FAFAFA]">
                              {p.name}
                            </p>
                            <p className="truncate font-mono text-[11px] text-slate-400">
                              {p.slug}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 font-mono font-bold ${
                              isFree ? "text-emerald-300" : "text-[#c084fc]"
                            }`}
                          >
                            {isFree
                              ? "Miễn phí"
                              : `${p.price.toLocaleString("vi-VN")} ₫`}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 text-[11px]">
                          <span
                            className={`rounded-full border px-2 py-0.5 font-medium ${modeBadge.className}`}
                          >
                            {modeBadge.label}
                          </span>
                          {!isFree && (
                            <>
                              <span className="rounded-full border border-white/10 px-2 py-0.5 text-slate-300">
                                {mode === "service"
                                  ? "Dịch vụ"
                                  : `Key còn: ${p.available_keys}`}
                              </span>
                              <span className="rounded-full border border-white/10 px-2 py-0.5 text-slate-300">
                                Đã bán: {p.sold_count}
                              </span>
                            </>
                          )}
                          {mode === "paid_auto" &&
                            p.available_keys > 0 &&
                            p.available_keys <= p.low_stock_threshold && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-amber-200">
                                <AlertTriangle className="h-3 w-3" />
                                Sắp hết ({p.available_keys})
                              </span>
                            )}
                          {mode === "paid_auto" &&
                            p.available_keys === 0 &&
                            p.allow_preorder && (
                              <span className="rounded-full border border-fuchsia-500/35 bg-fuchsia-500/15 px-2 py-0.5 text-fuchsia-200">
                                Nhận đặt trước
                              </span>
                            )}
                          {p.flash_sale_price !== null && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-rose-200">
                              <Flame className="h-3 w-3" />
                              {p.flash_sale_price.toLocaleString("vi-VN")} ₫
                            </span>
                          )}
                          <span
                            className={`rounded-full border px-2 py-0.5 ${
                              p.is_visible
                                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                : "border-slate-500/30 bg-slate-500/10 text-slate-400"
                            }`}
                          >
                            {p.is_visible ? "Hiển thị" : "Đang ẩn"}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => openEditProduct(p)}
                            className="rounded-lg border border-white/10 px-2.5 py-1 text-slate-200 hover:border-white/25"
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            onClick={() => openCloneVariantProduct(p)}
                            className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-cyan-200 hover:bg-cyan-500/20"
                          >
                            <Layers className="h-3 w-3" />
                            <span>Thêm gói</span>
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleToggleVisibility(p)}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-slate-200 hover:border-white/25"
                          >
                            {p.is_visible ? (
                              <EyeOff className="h-3 w-3 text-slate-400" />
                            ) : (
                              <Eye className="h-3 w-3 text-emerald-400" />
                            )}
                            <span>{p.is_visible ? "Ẩn" : "Hiện"}</span>
                          </button>
                          <a
                            href={`/store/${p.slug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-slate-200 hover:border-white/25"
                          >
                            <ExternalLink className="h-3 w-3" />
                            <span>Xem</span>
                          </a>
                          {isFree && (
                            <button
                              type="button"
                              onClick={() => handleCopyRowFreeUrl(p.slug)}
                              className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-cyan-200"
                            >
                              {copiedRowSlug === p.slug ? (
                                <Check className="h-3 w-3" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              <span>
                                {copiedRowSlug === p.slug
                                  ? "Đã chép"
                                  : "Link /free"}
                              </span>
                            </button>
                          )}
                          {mode === "free_link" && isSafeHttpUrl(p.bypass_url) && (
                            <a
                              href={p.bypass_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-cyan-200"
                            >
                              <Link2 className="h-3 w-3" />
                              <span>Mở vượt link</span>
                            </a>
                          )}
                          {permissions.canKeys && mode === "paid_auto" && (
                            <button
                              type="button"
                              onClick={() => openImportKeysModal(p.id)}
                              className="rounded-lg border border-[#8B5CF6]/30 bg-[#8B5CF6]/15 px-2.5 py-1 text-purple-200"
                            >
                              Nhập Key
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleDeleteProduct(p)}
                            className="rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-red-300"
                          >
                            Xóa
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/10 uppercase text-slate-400">
                        <th className="py-2.5 pr-4 font-medium">Sản phẩm</th>
                        <th className="py-2.5 pr-4 font-medium">Loại mặt hàng</th>
                        <th className="py-2.5 pr-4 font-medium">Danh mục</th>
                        <th className="py-2.5 pr-4 font-medium">Giá bán</th>
                        <th className="py-2.5 pr-4 font-medium">Kho / Bàn giao</th>
                        <th className="py-2.5 pr-4 font-medium">Trạng thái</th>
                        <th className="py-2.5 text-right font-medium">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {products.map((p) => {
                        const mode = p.product_mode ?? "paid_auto";
                        const modeBadge = PRODUCT_MODE_BADGES[mode];
                        const isFree =
                          mode === "free_link" || mode === "free_direct";
                        return (
                          <tr key={p.id} className="text-slate-200">
                            <td className="py-3 pr-4">
                              <div className="font-semibold text-[#FAFAFA]">
                                {p.name}
                              </div>
                              <div className="font-mono text-[11px] text-slate-400">
                                {p.slug}
                              </div>
                            </td>
                            <td className="py-3 pr-4">
                              <span
                                className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${modeBadge.className}`}
                              >
                                {modeBadge.label}
                              </span>
                            </td>
                            <td className="py-3 pr-4 text-slate-300">
                              {p.category_id
                                ? categoryNameMap.get(p.category_id) ?? "—"
                                : "Chưa phân loại"}
                            </td>
                            <td className="py-3 pr-4 font-mono font-semibold tabular-nums">
                              {isFree ? (
                                <span className="text-emerald-300">
                                  Miễn phí (0 ₫)
                                </span>
                              ) : (
                                <span className="text-[#c084fc]">
                                  {p.price.toLocaleString("vi-VN")} ₫
                                </span>
                              )}
                            </td>
                            <td className="py-3 pr-4 font-mono tabular-nums">
                              {isFree ? (
                                <span className="text-slate-400">
                                  Công khai
                                </span>
                              ) : mode === "paid_manual" || mode === "service" ? (
                                <>
                                  <span className="text-amber-200">
                                    {mode === "service" ? "Dịch vụ" : "Duyệt tay"}
                                  </span>
                                  <span className="text-slate-500">
                                    {" "}
                                    · bán {p.sold_count}
                                  </span>
                                  {p.available_keys > 0 && (
                                    <span className="text-slate-400">
                                      {" "}
                                      · kho {p.available_keys}
                                    </span>
                                  )}
                                </>
                              ) : (
                                <>
                                  <span className="text-emerald-300">
                                    {p.available_keys}
                                  </span>
                                  <span className="text-slate-500">
                                    {" "}
                                    · bán {p.sold_count}
                                  </span>
                                </>
                              )}
                            </td>
                            <td className="py-3 pr-4">
                              <div className="flex flex-wrap gap-1">
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[11px] ${
                                    p.is_visible
                                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                      : "border-slate-500/30 bg-slate-500/10 text-slate-400"
                                  }`}
                                >
                                  {p.is_visible ? "Hiển thị" : "Ẩn"}
                                </span>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[11px] ${
                                    p.is_on_sale
                                      ? "border-blue-500/30 bg-blue-500/10 text-blue-300"
                                      : "border-amber-500/30 bg-amber-500/10 text-amber-300"
                                  }`}
                                >
                                  {p.is_on_sale ? "Đang bán" : "Ngừng bán"}
                                </span>
                                {mode === "paid_auto" &&
                                  p.available_keys > 0 &&
                                  p.available_keys <= p.low_stock_threshold && (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-200">
                                      <AlertTriangle className="h-3 w-3" />
                                      Sắp hết ({p.available_keys})
                                    </span>
                                  )}
                                {mode === "paid_auto" &&
                                  p.available_keys === 0 &&
                                  p.allow_preorder && (
                                    <span className="rounded-full border border-fuchsia-500/35 bg-fuchsia-500/15 px-2 py-0.5 text-[11px] text-fuchsia-200">
                                      Đặt trước
                                    </span>
                                  )}
                                {p.flash_sale_price !== null && (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-[11px] text-rose-200">
                                    <Flame className="h-3 w-3" />
                                    Sale
                                  </span>
                                )}
                                {p.operational_status &&
                                  p.operational_status !== "working" && (
                                    <span
                                      className={`rounded-full border px-2 py-0.5 text-[11px] ${
                                        p.operational_status === "maintenance"
                                          ? "border-rose-500/40 bg-rose-500/15 text-rose-200"
                                          : "border-amber-400/40 bg-amber-500/15 text-amber-200"
                                      }`}
                                    >
                                      {p.operational_status === "maintenance"
                                        ? "Bảo trì"
                                        : "Đang cập nhật"}
                                    </span>
                                  )}
                                {p.variant_label && (
                                  <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] text-cyan-200">
                                    {p.variant_label}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 text-right">
                              <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditProduct(p)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1.5 text-slate-200 hover:border-white/25"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                  <span>Sửa</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openCloneVariantProduct(p)}
                                  title="Tạo gói thời hạn / phiên bản khác liên kết cùng nhóm"
                                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 text-cyan-200 hover:bg-cyan-500/20"
                                >
                                  <Layers className="h-3.5 w-3.5" />
                                  <span>Thêm gói</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() => handleToggleVisibility(p)}
                                  title={
                                    p.is_visible
                                      ? "Ẩn sản phẩm khỏi cửa hàng"
                                      : "Hiển thị sản phẩm trên cửa hàng"
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1.5 text-slate-200 hover:border-white/25"
                                >
                                  {p.is_visible ? (
                                    <EyeOff className="h-3.5 w-3.5 text-slate-400" />
                                  ) : (
                                    <Eye className="h-3.5 w-3.5 text-emerald-400" />
                                  )}
                                  <span>{p.is_visible ? "Ẩn" : "Hiện"}</span>
                                </button>
                                <a
                                  href={`/store/${p.slug}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1.5 text-slate-200 hover:border-white/25"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                  <span>Xem</span>
                                </a>
                                {isFree && (
                                  <button
                                    type="button"
                                    onClick={() => handleCopyRowFreeUrl(p.slug)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 text-cyan-200 hover:bg-cyan-500/20"
                                  >
                                    {copiedRowSlug === p.slug ? (
                                      <Check className="h-3.5 w-3.5" />
                                    ) : (
                                      <Copy className="h-3.5 w-3.5" />
                                    )}
                                    <span>
                                      {copiedRowSlug === p.slug
                                        ? "Đã chép"
                                        : "Link /free"}
                                    </span>
                                  </button>
                                )}
                                {mode === "free_link" &&
                                  isSafeHttpUrl(p.bypass_url) && (
                                    <a
                                      href={p.bypass_url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1.5 text-cyan-200 hover:border-cyan-400/50"
                                    >
                                      <Link2 className="h-3.5 w-3.5" />
                                      <span>Vượt link</span>
                                    </a>
                                  )}
                                {permissions.canKeys && mode === "paid_auto" && (
                                  <button
                                    type="button"
                                    onClick={() => openImportKeysModal(p.id)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#8B5CF6]/30 bg-[#8B5CF6]/15 px-2.5 py-1.5 text-purple-200 hover:bg-[#8B5CF6]/25"
                                  >
                                    <KeyRound className="h-3.5 w-3.5" />
                                    <span>Nhập Key</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() => handleDeleteProduct(p)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-red-300 hover:bg-red-500/20"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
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

        {activeTab === "categories" && (
          <>
            {categories.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">
                Chưa có danh mục nào phù hợp.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 uppercase text-slate-400">
                      <th className="py-2.5 pr-4 font-medium">Tên danh mục</th>
                      <th className="py-2.5 pr-4 font-medium">Slug</th>
                      <th className="py-2.5 pr-4 font-medium">Thứ tự</th>
                      <th className="py-2.5 pr-4 font-medium">Trạng thái</th>
                      <th className="py-2.5 text-right font-medium">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {categories.map((cat) => (
                      <tr key={cat.id} className="text-slate-200">
                        <td className="py-3 pr-4 font-semibold text-[#FAFAFA]">
                          {cat.name}
                        </td>
                        <td className="py-3 pr-4 font-mono text-slate-400">
                          {cat.slug}
                        </td>
                        <td className="py-3 pr-4 font-mono">{cat.sort_order}</td>
                        <td className="py-3 pr-4">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] ${
                              cat.is_visible
                                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                : "border-slate-500/30 bg-slate-500/10 text-slate-400"
                            }`}
                          >
                            {cat.is_visible ? "Hiển thị" : "Ẩn"}
                          </span>
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditCategory(cat)}
                              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1.5 text-slate-200 hover:border-white/25"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Sửa</span>
                            </button>
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleDeleteCategory(cat)}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-red-300 hover:bg-red-500/20"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {activeTab === "keys" && (
          <>
            {keys.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">
                Không có license key nào trong bộ lọc hiện tại.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 uppercase text-slate-400">
                      <th className="py-2.5 pr-4 font-medium">Sản phẩm</th>
                      <th className="py-2.5 pr-4 font-medium">License Key</th>
                      <th className="py-2.5 pr-4 font-medium">Trạng thái</th>
                      <th className="py-2.5 pr-4 font-medium">Ngày tạo</th>
                      <th className="py-2.5 text-right font-medium">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {keys.map((k) => (
                      <tr key={k.id} className="text-slate-200">
                        <td className="py-3 pr-4 font-medium text-[#FAFAFA]">
                          {k.productName}
                        </td>
                        <td className="py-3 pr-4 font-mono text-slate-200">
                          {k.key_value}
                        </td>
                        <td className="py-3 pr-4">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                              k.status === "available"
                                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                : k.status === "sold"
                                  ? "border-blue-500/30 bg-blue-500/10 text-blue-300"
                                  : "border-red-500/30 bg-red-500/10 text-red-300"
                            }`}
                          >
                            {k.status}
                          </span>
                        </td>
                        <td className="py-3 pr-4 text-slate-400">
                          {new Intl.DateTimeFormat("vi-VN", {
                            dateStyle: "short",
                            timeStyle: "short",
                            timeZone: "Asia/Ho_Chi_Minh",
                          }).format(new Date(k.created_at))}
                        </td>
                        <td className="py-3 text-right">
                          {k.status === "available" ? (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleDeleteAvailableKey(k)}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-red-300 hover:bg-red-500/20"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Xóa</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-500">
                              Đã gắn đơn
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {activeTab === "reviews" && (
          <>
            {reviews.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">
                Chưa có đánh giá nào.
              </p>
            ) : (
              <div className="space-y-3">
                {reviews.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-[#09090B] p-4 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-[#FAFAFA]">
                          {r.productName}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-slate-300">
                          {r.reviewerEmail}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono text-amber-400">
                          <Star className="h-3.5 w-3.5 fill-amber-400" />
                          {r.rating}/5
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] ${
                            r.is_visible
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                              : "border-amber-500/30 bg-amber-500/10 text-amber-200"
                          }`}
                        >
                          {r.is_visible ? "Đang hiển thị" : "Chờ duyệt / Ẩn"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300">{r.comment}</p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleToggleReview(r)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#121217] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-[#8B5CF6]/40"
                      >
                        {r.is_visible ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" />
                            <span>Ẩn</span>
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5 text-emerald-400" />
                            <span>Duyệt hiện</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleDeleteReview(r)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-xs text-red-300 hover:bg-red-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        <PaginationBar
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={totalItems}
          pageSize={DEFAULT_PAGE_SIZE}
          basePath="/admin/products"
          queryParams={baseQueryParams}
        />
      </section>
    ),
    [
      activeTab,
      products,
      categories,
      keys,
      reviews,
      categoryNameMap,
      isPending,
      copiedRowSlug,
      permissions.canKeys,
      currentPage,
      totalPages,
      totalItems,
      baseQueryParams,
      openEditProduct,
      openCloneVariantProduct,
      handleToggleVisibility,
      handleCopyRowFreeUrl,
      openImportKeysModal,
      handleDeleteProduct,
      openEditCategory,
      handleDeleteCategory,
      handleDeleteAvailableKey,
      handleToggleReview,
      handleDeleteReview,
    ]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#FAFAFA]">
            Quản lý Sản phẩm, Danh mục, Key &amp; Đánh giá
          </h1>
          <p className="text-xs text-slate-400">
            Mỗi thao tác ghi đều tạo bản ghi Audit Log và kiểm tra phân quyền chi tiết.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {permissions.canProducts && activeTab === "products" && (
            <button
              type="button"
              onClick={openCreateProduct}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#8B5CF6] hover:brightness-110 active:scale-[0.98] px-4 py-2 text-xs font-semibold text-white transition hover:opacity-95"
            >
              <Plus className="h-4 w-4" />
              <span>Thêm sản phẩm</span>
            </button>
          )}
          {permissions.canProducts && activeTab === "categories" && (
            <button
              type="button"
              onClick={openCreateCategory}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#8B5CF6] hover:brightness-110 active:scale-[0.98] px-4 py-2 text-xs font-semibold text-white transition hover:opacity-95"
            >
              <Plus className="h-4 w-4" />
              <span>Thêm danh mục</span>
            </button>
          )}
          {permissions.canKeys && activeTab === "keys" && (
            <button
              type="button"
              onClick={() => openImportKeysModal()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#8B5CF6] hover:brightness-110 active:scale-[0.98] px-4 py-2 text-xs font-semibold text-white transition hover:opacity-95"
            >
              <Plus className="h-4 w-4" />
              <span>Nhập kho Key</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3">
        {tabs
          .filter((tab) => tab.allowed)
          .map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <Link
                key={tab.id}
                href={`/admin/products?tab=${tab.id}`}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
                  isActive
                    ? "border-[#8B5CF6] bg-[#8B5CF6]/20 text-white"
                    : "border-white/10 bg-[#121217] text-slate-300 hover:border-white/25"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </Link>
            );
          })}
      </div>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "error"
              ? "border-red-500/30 bg-red-500/10 text-red-200"
              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{feedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Đóng thông báo"
            className="text-xs opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Search & Filter Bar */}
      <form
        onSubmit={handleSearchSubmit}
        className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-[#121217] p-4"
      >
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={
              activeTab === "products"
                ? "Tìm theo tên hoặc mô tả sản phẩm..."
                : activeTab === "categories"
                  ? "Tìm danh mục theo tên hoặc slug..."
                  : activeTab === "keys"
                    ? "Tìm theo chuỗi license key..."
                    : "Tìm theo nội dung bình luận..."
            }
            className="w-full rounded-xl border border-white/10 bg-[#09090B] py-2 pr-3 pl-9 text-xs text-[#FAFAFA] placeholder:text-slate-500 focus:border-[#8B5CF6] focus:outline-none"
          />
        </div>

        {activeTab === "products" && (
          <select
            aria-label="Lọc theo loại sản phẩm"
            value={modeSelect}
            onChange={(e) => {
              const nextMode = e.target.value;
              setModeSelect(nextMode);
              navigateWithParams({ tab: "products", mode: nextMode, page: "1" });
            }}
            className="rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs text-[#FAFAFA]"
          >
            <option value="">Tất cả loại mặt hàng</option>
            <option value="paid_auto">Giao tự động (Kho Key)</option>
            <option value="paid_manual">Duyệt thủ công</option>
            <option value="service">Dịch vụ theo yêu cầu</option>
          </select>
        )}

        {activeTab === "keys" && (
          <select
            aria-label="Lọc theo sản phẩm"
            value={keyProductFilter}
            onChange={(e) => {
              const nextPid = e.target.value;
              setKeyProductFilter(nextPid);
              navigateWithParams({ tab: "keys", productId: nextPid, page: "1" });
            }}
            className="rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs text-[#FAFAFA]"
          >
            <option value="">Tất cả sản phẩm</option>
            {productOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.name}
              </option>
            ))}
          </select>
        )}

        <button
          type="submit"
          className="rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/20 px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#8B5CF6]/30"
        >
          Lọc
        </button>

        {(searchQuery ||
          (activeTab === "products" && modeFilter) ||
          (activeTab === "keys" && selectedProductId)) && (
          <Link
            href={`/admin/products?tab=${activeTab}`}
            onClick={() => {
              setSearchInput("");
              setModeSelect("");
              setKeyProductFilter("");
            }}
            className="rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs text-slate-300 hover:border-white/25"
          >
            Đặt lại
          </Link>
        )}
      </form>

      {/* Tab Content */}
      {tabContentSection}

      {/* Product Studio Modal (4 Tabs) */}
      {productModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Biểu mẫu quản lý sản phẩm"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-white/15 bg-[#121217] p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h2 className="text-lg font-bold text-[#FAFAFA]">
                  {productForm.id ? "Cập nhật sản phẩm" : "Thêm sản phẩm mới"}
                </h2>
                <p className="text-[11px] text-slate-400">
                  Thiết lập nội dung trưng bày, bộ sưu tập ảnh, giá bán, tồn kho và gói biến thể.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                aria-label="Đóng biểu mẫu sản phẩm"
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div
              role="tablist"
              aria-label="Khu vực thiết lập sản phẩm"
              className="mb-5 grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-[#09090B] p-1.5 sm:grid-cols-4"
            >
              {(
                [
                  { id: "info", label: "1. Thông tin & Nội dung", icon: FileText },
                  { id: "media", label: "2. Hình ảnh & Trưng bày", icon: ImageIcon },
                  { id: "pricing", label: "3. Giá bán & Giao hàng", icon: Zap },
                  { id: "promo", label: "4. Khuyến mãi & Biến thể", icon: Tag },
                ] as const
              ).map((tab) => {
                const TabIcon = tab.icon;
                const active = productStudioTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setProductStudioTab(tab.id)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-[11px] font-semibold transition ${
                      active
                        ? "bg-[#8B5CF6] text-white shadow-sm"
                        : "text-slate-300 hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    <TabIcon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-4 text-xs">
              {feedback && feedback.type === "error" && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
                >
                  {feedback.text}
                </div>
              )}
              {/* TAB 1: INFO & CONTENT */}
              <div className={productStudioTab === "info" ? "space-y-4" : "hidden"}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="block font-medium text-slate-200">
                      Tên sản phẩm *
                    </label>
                    <input
                      type="text"
                      required
                      value={productForm.name}
                      onChange={(e) =>
                        setProductForm((prev) => ({
                          ...prev,
                          name: e.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="font-medium text-slate-200">
                        Đường dẫn sản phẩm (slug) *
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setProductForm((prev) => ({
                            ...prev,
                            slug: toKebabSlug(prev.name),
                          }))
                        }
                        className="text-[11px] text-[#c084fc] hover:underline"
                      >
                        Tạo tự động từ tên
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      value={productForm.slug}
                      onChange={(e) =>
                        setProductForm((prev) => ({
                          ...prev,
                          slug: e.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <label className="block font-medium text-slate-200">
                      Danh mục
                    </label>
                    <select
                      value={productForm.category_id}
                      onChange={(e) =>
                        setProductForm((prev) => ({
                          ...prev,
                          category_id: e.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                    >
                      <option value="">Không có danh mục</option>
                      {allCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block font-medium text-slate-200">
                      Nhãn nổi bật (VD: HOT, PRO)
                    </label>
                    <input
                      type="text"
                      value={productForm.badge_text}
                      onChange={(e) =>
                        setProductForm((prev) => ({
                          ...prev,
                          badge_text: e.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block font-medium text-slate-200">
                      Thứ tự hiển thị
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={productForm.sort_order}
                      onChange={(e) =>
                        setProductForm((prev) => ({
                          ...prev,
                          sort_order: e.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
                    Mô tả ngắn (hiển thị trên thẻ sản phẩm)
                  </label>
                  <input
                    type="text"
                    value={productForm.short_description}
                    onChange={(e) =>
                      setProductForm((prev) => ({
                        ...prev,
                        short_description: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
                    Lưu ý trước khi mua (hiển thị cạnh nút Mua ngay)
                  </label>
                  <input
                    type="text"
                    maxLength={600}
                    value={productForm.pre_purchase_note}
                    onChange={(e) =>
                      setProductForm((prev) => ({
                        ...prev,
                        pre_purchase_note: e.target.value,
                      }))
                    }
                    placeholder="VD: Yêu cầu Windows 10/11 64-bit, đọc kỹ hướng dẫn trước khi kích hoạt."
                    className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                  />
                </div>

                <div className="space-y-2 rounded-xl border border-white/10 bg-[#09090B] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="font-semibold text-slate-200">
                      Mô tả chi tiết &amp; Hướng dẫn sử dụng (Hỗ trợ định dạng văn bản)
                    </label>
                    <div className="inline-flex rounded-lg border border-white/10 bg-[#121217] p-0.5">
                      <button
                        type="button"
                        onClick={() => setDescriptionPreviewMode("edit")}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                          descriptionPreviewMode === "edit"
                            ? "bg-[#8B5CF6] text-white"
                            : "text-slate-300"
                        }`}
                      >
                        Soạn thảo
                      </button>
                      <button
                        type="button"
                        onClick={() => setDescriptionPreviewMode("preview")}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                          descriptionPreviewMode === "preview"
                            ? "bg-[#8B5CF6] text-white"
                            : "text-slate-300"
                        }`}
                      >
                        Xem trước thực tế
                      </button>
                    </div>
                  </div>

                  {descriptionPreviewMode === "edit" ? (
                    <>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { label: "+ Tiêu đề mục", snippet: "## Tính năng nổi bật" },
                          { label: "+ Chữ in đậm", snippet: "**Điểm quan trọng**" },
                          { label: "+ Danh sách", snippet: "- Hỗ trợ đa phiên bản\n- Bảo hành trọn hạn" },
                          { label: "+ Khối mã / lệnh", snippet: "```\nBước 1: Giải nén và chạy\n```" },
                        ].map((tool) => (
                          <button
                            key={tool.label}
                            type="button"
                            onClick={() => insertMarkdownSnippet(tool.snippet)}
                            className="rounded-lg border border-white/10 bg-[#121217] px-2.5 py-1 text-[11px] text-slate-300 hover:border-[#8B5CF6]/50 hover:text-white"
                          >
                            {tool.label}
                          </button>
                        ))}
                      </div>
                      <textarea
                        rows={7}
                        value={productForm.description}
                        onChange={(e) =>
                          setProductForm((prev) => ({
                            ...prev,
                            description: e.target.value,
                          }))
                        }
                        placeholder="Nhập mô tả tính năng, yêu cầu hệ thống, hướng dẫn cài đặt..."
                        className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
                      />
                    </>
                  ) : (
                    <div className="min-h-[168px] rounded-xl border border-white/10 bg-[#121217] p-4">
                      <MarkdownContent
                        content={
                          productForm.description.trim() ||
                          "_Chưa có nội dung mô tả chi tiết._"
                        }
                      />
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-4 pt-1">
                  <label className="inline-flex items-center gap-2 text-slate-200">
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
                    <span>Hiển thị trên cửa hàng</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-slate-200">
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
                    <span>Cho phép mua</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-slate-200">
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
                    <span>Đưa lên mục Sản phẩm nổi bật</span>
                  </label>
                </div>
              </div>

              {/* TAB 2: MEDIA & GALLERY */}
              <div className={productStudioTab === "media" ? "space-y-4" : "hidden"}>
                <div className="space-y-2 rounded-xl border border-white/10 bg-[#09090B] p-4">
                  <label className="block font-medium text-slate-200">
                    Ảnh đại diện chính (Link HTTPS hoặc tải trực tiếp tối đa 5MB)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={productForm.thumbnail_url}
                      onChange={(e) =>
                        setProductForm((prev) => ({
                          ...prev,
                          thumbnail_url: e.target.value,
                        }))
                      }
                      placeholder="https://..."
                      className="min-w-[200px] flex-1 rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 py-2 font-medium text-purple-200 hover:bg-[#8B5CF6]/25">
                      {uploadingImage ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      <span>Tải ảnh đại diện</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="hidden"
                        disabled={uploadingImage}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          void handleUploadProductImage(f, "thumbnail");
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                  {productForm.thumbnail_url && (
                    <div className="relative h-32 w-56 overflow-hidden rounded-xl border border-white/10">
                      <Image
                        src={productForm.thumbnail_url}
                        alt="Xem trước ảnh đại diện"
                        fill
                        unoptimized
                        className="object-cover"
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-3 rounded-xl border border-white/10 bg-[#09090B] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-slate-200">
                        Bộ sưu tập ảnh trưng bày ({productForm.gallery_urls.length}/12)
                      </span>
                      <p className="text-[11px] text-slate-400">
                        Khách hàng có thể chuyển ảnh mượt mà và phóng to xem chi tiết trên trang sản phẩm.
                      </p>
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 py-1.5 text-[11px] font-medium text-purple-200 hover:bg-[#8B5CF6]/25">
                      {uploadingImage ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      <span>Tải nhiều ảnh cùng lúc</span>
                      <input
                        type="file"
                        multiple
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="hidden"
                        disabled={uploadingImage}
                        onChange={(e) => {
                          void handleUploadMultipleGalleryImages(e.target.files);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>

                  {productForm.gallery_urls.length > 0 && (
                    <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
                      {productForm.gallery_urls.map((url, idx) => {
                        const isThumb =
                          productForm.thumbnail_url.trim() === url.trim();
                        return (
                          <div
                            key={`${url}-${idx}`}
                            className={`overflow-hidden rounded-xl border bg-[#121217] ${
                              isThumb
                                ? "border-[#8B5CF6] ring-1 ring-[#8B5CF6]/50"
                                : "border-white/10"
                            }`}
                          >
                            <div className="relative aspect-[16/10] w-full bg-black">
                              {isSafeHttpUrl(url) ? (
                                <Image
                                  src={url.trim()}
                                  alt={`Ảnh trưng bày ${idx + 1}`}
                                  fill
                                  unoptimized
                                  className="object-cover"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center px-1 text-center font-mono text-[10px] text-amber-300">
                                  Đường dẫn ảnh không hợp lệ
                                </div>
                              )}
                            </div>
                            <div className="flex items-center justify-between gap-1 border-t border-white/10 px-2 py-1.5">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveGalleryImage(idx, -1)}
                                  aria-label={`Di chuyển ảnh ${idx + 1} sang trái`}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded border border-white/10 text-slate-300 hover:text-white disabled:opacity-35"
                                >
                                  <ChevronLeft className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    idx === productForm.gallery_urls.length - 1
                                  }
                                  onClick={() => moveGalleryImage(idx, 1)}
                                  aria-label={`Di chuyển ảnh ${idx + 1} sang phải`}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded border border-white/10 text-slate-300 hover:text-white disabled:opacity-35"
                                >
                                  <ChevronRight className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setProductForm((prev) => ({
                                    ...prev,
                                    thumbnail_url: url.trim(),
                                  }))
                                }
                                title="Đặt làm ảnh đại diện chính"
                                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                  isThumb
                                    ? "bg-[#8B5CF6]/25 text-violet-200"
                                    : "border border-white/10 text-slate-300 hover:text-white"
                                }`}
                              >
                                <Star className="h-3 w-3" />
                                <span>{isThumb ? "Ảnh chính" : "Đặt chính"}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setProductForm((prev) => ({
                                    ...prev,
                                    gallery_urls: prev.gallery_urls.filter(
                                      (_, i) => i !== idx
                                    ),
                                  }))
                                }
                                aria-label={`Xóa ảnh thư viện ${idx + 1}`}
                                className="inline-flex h-6 w-6 items-center justify-center rounded border border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500 hover:text-white"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <textarea
                    rows={3}
                    value={productForm.gallery_urls.join("\n")}
                    onChange={(e) =>
                      setProductForm((prev) => ({
                        ...prev,
                        gallery_urls: e.target.value
                          .split(/\r?\n/)
                          .map((s) => s.trim())
                          .filter(Boolean),
                      }))
                    }
                    placeholder="Danh sách URL ảnh HTTPS (mỗi dòng 1 ảnh)..."
                    className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[11px] text-[#FAFAFA]"
                  />
                </div>
              </div>

              {/* TAB 3: PRICING, INVENTORY & DELIVERY */}
              <div className={productStudioTab === "pricing" ? "space-y-4" : "hidden"}>
                <div className="space-y-2">
                  <label className="block font-medium text-slate-200">
                    Hình thức bán &amp; Bàn giao sản phẩm
                  </label>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {PRODUCT_MODE_OPTIONS.map((opt) => {
                      const ModeIcon = opt.icon;
                      const selected = productForm.product_mode === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={selected}
                          onClick={() =>
                            setProductForm((prev) => ({
                              ...prev,
                              product_mode: opt.value,
                            }))
                          }
                          className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                            selected
                              ? "border-[#8B5CF6] bg-[#8B5CF6]/15 text-white"
                              : "border-white/10 bg-[#09090B] text-slate-300 hover:border-white/25"
                          }`}
                        >
                          <ModeIcon
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              selected ? "text-[#c084fc]" : "text-slate-400"
                            }`}
                          />
                          <div className="min-w-0">
                            <p className="font-semibold">{opt.title}</p>
                            <p className="mt-0.5 text-[11px] text-slate-400">
                              {opt.desc}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {(productForm.product_mode === "paid_manual" ||
                  productForm.product_mode === "paid_auto" ||
                  productForm.product_mode === "service") && (
                  <div className="space-y-4 rounded-xl border border-purple-500/25 bg-purple-500/5 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-purple-200">
                        Giá bán, Giá vốn &amp; Kiểm soát tồn kho
                      </span>
                      {(() => {
                        const sellPrice = Number.parseInt(
                          productForm.flash_sale_price || productForm.price,
                          10
                        );
                        const costPrice = Number.parseInt(
                          productForm.cost_price,
                          10
                        );
                        if (
                          !Number.isFinite(sellPrice) ||
                          !Number.isFinite(costPrice) ||
                          sellPrice <= 0
                        ) {
                          return null;
                        }
                        const profit = sellPrice - costPrice;
                        const margin = Math.round((profit / sellPrice) * 100);
                        return (
                          <span
                            className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${
                              profit >= 0
                                ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-200"
                                : "border-rose-500/35 bg-rose-500/15 text-rose-200"
                            }`}
                          >
                            Lãi ước tính: {profit.toLocaleString("vi-VN")} ₫ ({margin}%)
                          </span>
                        );
                      })()}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-4">
                      <div className="space-y-1">
                        <label className="block font-medium text-slate-200">
                          Giá bán (VND) *
                        </label>
                        <input
                          type="number"
                          min={0}
                          required
                          value={productForm.price}
                          onChange={(e) =>
                            setProductForm((prev) => ({
                              ...prev,
                              price: e.target.value,
                            }))
                          }
                          className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="block font-medium text-slate-200">
                          Giá gốc (tùy chọn)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={productForm.original_price}
                          onChange={(e) =>
                            setProductForm((prev) => ({
                              ...prev,
                              original_price: e.target.value,
                            }))
                          }
                          className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="block font-medium text-slate-200">
                          Giá vốn nội bộ (VND)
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
                          className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="block font-medium text-slate-200">
                          Ngưỡng cảnh báo hết key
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
                          className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                        />
                      </div>
                    </div>

                    {productForm.product_mode === "paid_auto" && (
                      <label className="inline-flex items-center gap-2 rounded-xl border border-fuchsia-500/30 bg-fuchsia-500/10 px-3 py-2 text-fuchsia-100">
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
                        <span>
                          Cho phép đặt trước khi hết kho Key (tạo đơn Chờ Admin duyệt nhập hàng)
                        </span>
                      </label>
                    )}
                  </div>
                )}

                {(productForm.product_mode === "service" ||
                  productForm.product_mode === "paid_manual") && (
                  <div className="space-y-3 rounded-xl border border-sky-500/30 bg-sky-500/5 p-4">
                    <div className="flex items-center gap-2 font-semibold text-sky-200">
                      <Clock className="h-4 w-4" />
                      <span>Cam kết thời gian xử lý (SLA) &amp; Thông tin khách cần nhập</span>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label className="block font-medium text-slate-200">
                          Thời hạn cam kết tối đa (giờ, để trống nếu không giới hạn)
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
                          placeholder="VD: 24"
                          className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block font-medium text-slate-200">
                          Nhãn thời gian hiển thị (VD: Giao trong 1–2 giờ)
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
                          placeholder="VD: Xử lý trong 2 giờ (08:00 - 23:00)"
                          className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                        />
                      </div>
                    </div>

                    {productForm.product_mode === "service" && (
                      <div className="space-y-2 rounded-lg border border-white/10 bg-[#09090B] p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-slate-200">
                            Các trường khách cần điền khi đặt (tối đa 6 trường)
                          </span>
                          <button
                            type="button"
                            disabled={productForm.service_fields.length >= 6}
                            onClick={() =>
                              setProductForm((prev) => ({
                                ...prev,
                                service_fields: [
                                  ...prev.service_fields,
                                  {
                                    id: `field_${prev.service_fields.length + 1}`,
                                    label: "UID / Tài khoản",
                                    placeholder: "Nhập UID hoặc Email tài khoản",
                                    required: true,
                                  },
                                ],
                              }))
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] text-sky-200 disabled:opacity-50"
                          >
                            <Plus className="h-3 w-3" />
                            <span>Thêm trường dịch vụ</span>
                          </button>
                        </div>
                        {productForm.service_fields.map((field, idx) => (
                          <div
                            key={idx}
                            className="grid gap-2 rounded-lg border border-white/10 bg-[#121217] p-2.5 sm:grid-cols-[120px_1fr_1fr_auto_auto]"
                          >
                            <input
                              type="text"
                              maxLength={40}
                              value={field.id}
                              onChange={(e) =>
                                setProductForm((prev) => ({
                                  ...prev,
                                  service_fields: prev.service_fields.map(
                                    (f, i) =>
                                      i === idx
                                        ? {
                                            ...f,
                                            id: e.target.value.replace(
                                              /[^a-z0-9_]/gi,
                                              ""
                                            ),
                                          }
                                        : f
                                  ),
                                }))
                              }
                              placeholder="mã_trường"
                              className="rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1.5 font-mono text-[#FAFAFA]"
                            />
                            <input
                              type="text"
                              maxLength={80}
                              value={field.label}
                              onChange={(e) =>
                                setProductForm((prev) => ({
                                  ...prev,
                                  service_fields: prev.service_fields.map(
                                    (f, i) =>
                                      i === idx
                                        ? { ...f, label: e.target.value }
                                        : f
                                  ),
                                }))
                              }
                              placeholder="Nhãn hiển thị"
                              className="rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1.5 text-[#FAFAFA]"
                            />
                            <input
                              type="text"
                              maxLength={120}
                              value={field.placeholder ?? ""}
                              onChange={(e) =>
                                setProductForm((prev) => ({
                                  ...prev,
                                  service_fields: prev.service_fields.map(
                                    (f, i) =>
                                      i === idx
                                        ? { ...f, placeholder: e.target.value }
                                        : f
                                  ),
                                }))
                              }
                              placeholder="Gợi ý nhập..."
                              className="rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1.5 text-[#FAFAFA]"
                            />
                            <label className="inline-flex items-center gap-1.5 px-2 text-slate-200">
                              <input
                                type="checkbox"
                                checked={Boolean(field.required)}
                                onChange={(e) =>
                                  setProductForm((prev) => ({
                                    ...prev,
                                    service_fields: prev.service_fields.map(
                                      (f, i) =>
                                        i === idx
                                          ? { ...f, required: e.target.checked }
                                          : f
                                    ),
                                  }))
                                }
                              />
                              <span>Bắt buộc</span>
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                setProductForm((prev) => ({
                                  ...prev,
                                  service_fields: prev.service_fields.filter(
                                    (_, i) => i !== idx
                                  ),
                                }))
                              }
                              aria-label={`Xóa trường dịch vụ ${idx + 1}`}
                              className="inline-flex items-center justify-center rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-1.5 text-red-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {productForm.product_mode === "free_link" && (
                  <div className="space-y-3 rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-3.5">
                    <div className="space-y-1">
                      <label className="block font-medium text-slate-200">
                        Đường dẫn vượt link (cấu hình cũ)
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={500}
                        value={productForm.bypass_url}
                        onChange={(e) =>
                          setProductForm((prev) => ({
                            ...prev,
                            bypass_url: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                      />
                    </div>
                  </div>
                )}

                {productForm.product_mode === "free_direct" && (
                  <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5">
                    <div className="space-y-1">
                      <label className="block font-medium text-slate-200">
                        Mã nhận trực tiếp (cấu hình cũ)
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={500}
                        value={productForm.free_public_code}
                        onChange={(e) =>
                          setProductForm((prev) => ({
                            ...prev,
                            free_public_code: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-3 rounded-xl border border-white/10 bg-[#09090B] p-4">
                  <p className="font-semibold text-cyan-200">
                    Tình trạng sản phẩm, Bảo hành &amp; File cài đặt
                  </p>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                      <label className="block font-medium text-slate-200">
                        Tình trạng vận hành
                      </label>
                      <select
                        value={productForm.operational_status}
                        onChange={(e) =>
                          setProductForm((prev) => ({
                            ...prev,
                            operational_status: e.target.value as OperationalStatus,
                          }))
                        }
                        className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
                      >
                        <option value="working">Hoạt động ổn định</option>
                        <option value="updating">Đang cập nhật phiên bản</option>
                        <option value="maintenance">Đang bảo trì — Tạm khóa mua</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="block font-medium text-slate-200">
                        Phiên bản (VD: v4.2)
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
                        placeholder="v4.2"
                        className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block font-medium text-slate-200">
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
                        placeholder="VD: Bảo hành trọn hạn"
                        className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1 sm:col-span-2">
                      <label className="block font-medium text-slate-200">
                        Link tải Loader / File cài đặt
                      </label>
                      <input
                        type="text"
                        maxLength={500}
                        value={productForm.download_url}
                        onChange={(e) =>
                          setProductForm((prev) => ({
                            ...prev,
                            download_url: e.target.value,
                          }))
                        }
                        placeholder="https://drive.google.com/... hoặc link tải trực tiếp"
                        className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block font-medium text-slate-200">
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
                        className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
                      >
                        <option value="buyers_only">
                          Chỉ khách đã mua (Hóa đơn &amp; Kho đã mua)
                        </option>
                        <option value="public">
                          Công khai tại trang sản phẩm
                        </option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              {/* TAB 4: PROMOTIONS & VARIANT BUNDLES */}
              <div className={productStudioTab === "promo" ? "space-y-4" : "hidden"}>
                <div className="space-y-4 rounded-xl border border-orange-500/25 bg-orange-500/5 p-4">
                  <div className="flex items-center gap-2 font-semibold text-orange-200">
                    <Flame className="h-4 w-4 text-orange-400" />
                    <span>Khuyến mãi chớp nhoáng (Flash Sale)</span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="block font-medium text-slate-200">
                        Giá khuyến mãi chớp nhoáng (VND)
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
                        placeholder="Bỏ trống nếu không bật"
                        className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block font-medium text-slate-200">
                        Thời gian kết thúc (Giờ Việt Nam)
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
                        className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-white/10 bg-[#09090B] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-slate-200">
                      Bảng giá ưu đãi mua nhiều (tối đa 5 mốc, SL 2–10)
                    </span>
                    <button
                      type="button"
                      disabled={productForm.volume_tiers.length >= 5}
                      onClick={() =>
                        setProductForm((prev) => ({
                          ...prev,
                          volume_tiers: [
                            ...prev.volume_tiers,
                            { min_qty: "3", unit_price: prev.price || "0" },
                          ],
                        }))
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-2.5 py-1 text-[11px] text-purple-200 disabled:opacity-50"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Thêm mốc giá sỉ</span>
                    </button>
                  </div>
                  {productForm.volume_tiers.length === 0 ? (
                    <p className="text-[11px] text-slate-400">
                      Chưa cấu hình mức giảm giá theo số lượng.
                    </p>
                  ) : (
                    productForm.volume_tiers.map((tier, idx) => (
                      <div
                        key={idx}
                        className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
                      >
                        <input
                          type="number"
                          min={2}
                          max={10}
                          value={tier.min_qty}
                          onChange={(e) =>
                            setProductForm((prev) => ({
                              ...prev,
                              volume_tiers: prev.volume_tiers.map((row, i) =>
                                i === idx ? { ...row, min_qty: e.target.value } : row
                              ),
                            }))
                          }
                          placeholder="SL tối thiểu (2-10)"
                          className="rounded-lg border border-white/10 bg-[#121217] px-2.5 py-1.5 font-mono text-[#FAFAFA]"
                        />
                        <input
                          type="number"
                          min={0}
                          value={tier.unit_price}
                          onChange={(e) =>
                            setProductForm((prev) => ({
                              ...prev,
                              volume_tiers: prev.volume_tiers.map((row, i) =>
                                i === idx
                                  ? { ...row, unit_price: e.target.value }
                                  : row
                              ),
                            }))
                          }
                          placeholder="Đơn giá mỗi sản phẩm (VND)"
                          className="rounded-lg border border-white/10 bg-[#121217] px-2.5 py-1.5 font-mono text-[#FAFAFA]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setProductForm((prev) => ({
                              ...prev,
                              volume_tiers: prev.volume_tiers.filter(
                                (_, i) => i !== idx
                              ),
                            }))
                          }
                          aria-label={`Xóa mốc giá sỉ ${idx + 1}`}
                          className="inline-flex items-center justify-center rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <div className="space-y-3 rounded-xl border border-white/10 bg-[#09090B] p-4">
                  <p className="font-semibold text-slate-200">
                    Liên kết nhóm gói thời hạn (Biến thể sản phẩm)
                  </p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                      <label className="block font-medium text-slate-200">
                        Mã nhóm biến thể
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={productForm.variant_group}
                        onChange={(e) =>
                          setProductForm((prev) => ({
                            ...prev,
                            variant_group: e.target.value.toLowerCase(),
                          }))
                        }
                        placeholder="vd: goi-vip-30-ngay"
                        className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block font-medium text-slate-200">
                        Nhãn gói (VD: 1 Ngày, 30 Ngày)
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
                        placeholder="30 Ngày"
                        className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block font-medium text-slate-200">
                        Thứ tự gói trong nhóm
                      </label>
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
                        className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
                      />
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 text-slate-200">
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
                    <span>Ẩn khỏi lưới cửa hàng chính (chỉ hiện trong trang nhóm gói)</span>
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4">
                <div className="flex items-center gap-2">
                  {productStudioTab !== "info" && (
                    <button
                      type="button"
                      onClick={() =>
                        setProductStudioTab((prev) =>
                          prev === "promo"
                            ? "pricing"
                            : prev === "pricing"
                              ? "media"
                              : "info"
                        )
                      }
                      className="rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs text-slate-200 hover:border-white/25"
                    >
                      ← Quay lại
                    </button>
                  )}
                  {productStudioTab !== "promo" && (
                    <button
                      type="button"
                      onClick={() =>
                        setProductStudioTab((prev) =>
                          prev === "info"
                            ? "media"
                            : prev === "media"
                              ? "pricing"
                              : "promo"
                        )
                      }
                      className="rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 py-2 text-xs font-medium text-violet-200 hover:bg-[#8B5CF6]/25"
                    >
                      Tiếp theo →
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setProductModalOpen(false)}
                    className="rounded-xl border border-white/10 px-4 py-2 text-slate-300"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={isPending || uploadingImage || loadingFreeCode}
                    className="rounded-xl bg-[#8B5CF6] hover:brightness-110 active:scale-[0.98] px-5 py-2 font-semibold text-white disabled:opacity-50"
                  >
                    {isPending ? "Đang lưu..." : "Lưu sản phẩm"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Category Modal */}
      {categoryModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Biểu mẫu danh mục"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#121217] p-6">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-lg font-bold text-[#FAFAFA]">
                {categoryForm.id ? "Cập nhật danh mục" : "Thêm danh mục mới"}
              </h2>
              <button
                type="button"
                onClick={() => setCategoryModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
                  Tên danh mục
                </label>
                <input
                  type="text"
                  required
                  value={categoryForm.name}
                  onChange={(e) =>
                    setCategoryForm((prev) => ({
                      ...prev,
                      name: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-medium text-slate-200">
                    Slug (kebab-case)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setCategoryForm((prev) => ({
                        ...prev,
                        slug: toKebabSlug(prev.name),
                      }))
                    }
                    className="text-[11px] text-[#c084fc] hover:underline"
                  >
                    Tạo từ tên
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={categoryForm.slug}
                  onChange={(e) =>
                    setCategoryForm((prev) => ({
                      ...prev,
                      slug: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                />
              </div>

              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
                  Mô tả
                </label>
                <textarea
                  rows={3}
                  value={categoryForm.description}
                  onChange={(e) =>
                    setCategoryForm((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
                    Thứ tự sắp xếp
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={categoryForm.sort_order}
                    onChange={(e) =>
                      setCategoryForm((prev) => ({
                        ...prev,
                        sort_order: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                  />
                </div>
                <label className="flex items-center gap-2 pt-5 text-slate-200">
                  <input
                    type="checkbox"
                    checked={categoryForm.is_visible}
                    onChange={(e) =>
                      setCategoryForm((prev) => ({
                        ...prev,
                        is_visible: e.target.checked,
                      }))
                    }
                  />
                  <span>Hiển thị</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={() => setCategoryModalOpen(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-slate-300"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-[#8B5CF6] hover:brightness-110 active:scale-[0.98] px-5 py-2 font-semibold text-white disabled:opacity-50"
                >
                  {isPending ? "Đang lưu..." : "Lưu danh mục"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import Keys Modal */}
      {keyModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Nhập kho License Key"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#121217] p-6">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-lg font-bold text-[#FAFAFA]">
                Nhập kho License Key hàng loạt
              </h2>
              <button
                type="button"
                onClick={() => setKeyModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleImportKeys} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
                  Sản phẩm đích
                </label>
                <select
                  required
                  value={importProductId}
                  onChange={(e) => setImportProductId(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                >
                  <option value="">-- Chọn sản phẩm giao key tự động --</option>
                  {keyCapableProductOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block font-medium text-slate-200">
                    Danh sách License Key (mỗi dòng 1 key, tự động lọc trùng)
                  </label>
                  {(keyBatchStats.duplicateCount > 0 ||
                    keyBatchStats.blankLineCount > 0) && (
                    <button
                      type="button"
                      onClick={() =>
                        setRawKeysText(keyBatchStats.validUniqueKeys.join("\n"))
                      }
                      className="rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/25"
                    >
                      Lọc trùng &amp; dòng trống
                    </button>
                  )}
                </div>
                <textarea
                  rows={8}
                  required
                  value={rawKeysText}
                  onChange={(e) => setRawKeysText(e.target.value)}
                  placeholder={"HLOI-KEY-0001\nHLOI-KEY-0002"}
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                />
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-emerald-300 tabular-nums">
                    Key hợp lệ: {keyBatchStats.validUniqueKeys.length}
                  </span>
                  {keyBatchStats.duplicateCount > 0 && (
                    <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-amber-200 tabular-nums">
                      Trùng: {keyBatchStats.duplicateCount}
                    </span>
                  )}
                  {keyBatchStats.blankLineCount > 0 && (
                    <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-slate-300 tabular-nums">
                      Dòng trống: {keyBatchStats.blankLineCount}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={() => setKeyModalOpen(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-slate-300"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={
                    isPending ||
                    !importProductId ||
                    keyBatchStats.validUniqueKeys.length === 0
                  }
                  className="rounded-xl bg-[#8B5CF6] px-5 py-2 font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
                >
                  {isPending
                    ? "Đang nhập..."
                    : `Nhập ${keyBatchStats.validUniqueKeys.length} Key`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
