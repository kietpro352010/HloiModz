import {
  AlertTriangle,
  ArrowRight,
  ClipboardCheck,
  Clock,
  Cpu,
  Database as DatabaseIcon,
  Download,
  Gift,
  KeyRound,
  LifeBuoy,
  Link2,
  ShieldCheck,
  ShoppingBag,
  Star,
  TicketPercent,
  Wallet,
  Wrench,
  Zap,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { BreadcrumbNav } from "@/components/shared/BreadcrumbNav";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { MarkdownContent } from "@/components/shared/MarkdownContent";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { AddToCartButton } from "@/components/store/AddToCartButton";
import { ProductDetailPriceHeader } from "@/components/store/FlashSaleCountdown";
import { FreeProductClaimBox } from "@/components/store/FreeProductClaimBox";
import { ProductBuyOptions } from "@/components/store/ProductBuyOptions";
import { ProductCard } from "@/components/store/ProductCard";
import {
  getRemainingStockLimit,
  isFixedAutoProduct,
  isSafeProductImageUrl,
  parseProductSpecs,
  resolveConfiguredProductSpecs,
} from "@/lib/utils/product-media";
import { MAX_PURCHASE_QUANTITY } from "@/lib/validation/order";
import { ProductGallery } from "@/components/store/ProductGallery";
import {
  PurchaseModal,
  VolumeTierQuickSelect,
} from "@/components/store/PurchaseModal";
import { StickyMobileBuyBar } from "@/components/store/StickyMobileBuyBar";
import {
  RecentlyViewedSection,
  TrackRecentlyViewed,
} from "@/components/store/RecentlyViewedSection";
import {
  ReviewSection,
  VerifiedBuyerBadge,
  type OwnReviewSummary,
  type PublicReviewItem,
} from "@/components/store/ReviewSection";
import { CopyProductLinkButton } from "@/components/store/SaveProductButton";
import { getOptionalAuthContextFast } from "@/lib/auth/optional-auth";
import { getProductDetailBySlug } from "@/lib/catalog/store-catalog";
import {
  buildAbsoluteUrlForBase,
  resolveRuntimeSiteBaseUrl,
  serializeJsonLd,
} from "@/lib/seo/site-url";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { tryCreateClient } from "@/lib/supabase/server";
import type { ProductPublic } from "@/lib/supabase/types";
import {
  parseServiceFields,
  parseVolumeTiers,
  resolveEffectiveUnitPriceClient,
} from "@/lib/utils/credential-format";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const [snapshot, baseUrl, settings] = await Promise.all([
    getProductDetailBySlug(slug),
    resolveRuntimeSiteBaseUrl(),
    getSiteSettings(),
  ]);
  if (!snapshot.product) {
    return {
      title: "Không tìm thấy sản phẩm",
      description:
        "Sản phẩm không tồn tại hoặc đã ngừng hiển thị trên cửa hàng.",
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const product = snapshot.product;
  const title = product.name;
  const description =
    product.short_description?.trim() ||
    `Mua ${product.name} — bàn giao nhanh, bảo hành minh bạch tại ${settings.store_name}.`;
  const rawThumb = isSafeProductImageUrl(product.thumbnail_url)
    ? product.thumbnail_url.trim()
    : null;
  const ogImageUrl = rawThumb
    ? rawThumb.startsWith("/")
      ? buildAbsoluteUrlForBase(baseUrl, rawThumb)
      : rawThumb
    : buildAbsoluteUrlForBase(baseUrl, "/opengraph-image");
  const canonicalPath = `/store/${encodeURIComponent(product.slug)}`;
  const canonicalUrl = buildAbsoluteUrlForBase(baseUrl, canonicalPath);

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
      types: {
        "text/plain": "/llms.txt",
      },
    },
    openGraph: {
      type: "website",
      siteName: settings.store_name,
      locale: "vi_VN",
      title,
      description,
      url: canonicalUrl,
      images: rawThumb
        ? [{ url: ogImageUrl, alt: product.name }]
        : [{ url: ogImageUrl, width: 1200, height: 630, alt: product.name }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImageUrl],
    },
    ...(product.is_demo ? { robots: { index: false, follow: false } } : {}),
  };
}

type SchemaAvailabilityUrl =
  | "https://schema.org/InStock"
  | "https://schema.org/PreOrder"
  | "https://schema.org/OutOfStock";

function resolveProductSchemaAvailability(input: {
  product_mode?: ProductPublic["product_mode"];
  operational_status?: ProductPublic["operational_status"];
  is_on_sale?: boolean;
  available_keys: number;
  in_stock?: boolean;
  allow_preorder?: boolean;
  is_fixed_auto?: boolean | null;
  stock_limit?: number | null;
  product_specs?: ProductPublic["product_specs"];
}): SchemaAvailabilityUrl {
  const mode = input.product_mode ?? "paid_auto";
  const isMaint = (input.operational_status ?? "working") === "maintenance";
  const isOnSale = input.is_on_sale !== false;
  if (isMaint || !isOnSale) {
    return "https://schema.org/OutOfStock";
  }
  const fixedAuto = isFixedAutoProduct(input);
  const finiteLimit = getRemainingStockLimit(input);
  if (mode === "paid_auto") {
    if (fixedAuto) {
      return finiteLimit === null || finiteLimit >= 1
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock";
    }
    if (input.available_keys >= 1) {
      return "https://schema.org/InStock";
    }
    if (input.allow_preorder === true) {
      return "https://schema.org/PreOrder";
    }
    return "https://schema.org/OutOfStock";
  }
  return (finiteLimit === null || finiteLimit >= 1) && input.in_stock !== false
    ? "https://schema.org/InStock"
    : "https://schema.org/OutOfStock";
}

function parseGalleryUrls(raw: unknown, thumbnailUrl: string | null): string[] {
  const urls: string[] = [];
  if (isSafeProductImageUrl(thumbnailUrl)) {
    urls.push(thumbnailUrl);
  }
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (
        typeof item === "string" &&
        isSafeProductImageUrl(item) &&
        !urls.includes(item)
      ) {
        urls.push(item);
      }
    }
  }
  return urls;
}

async function ProductDetailContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await paramsPromise;

  const [snapshot, ctx, baseUrl, settings] = await Promise.all([
    getProductDetailBySlug(slug),
    getOptionalAuthContextFast(),
    resolveRuntimeSiteBaseUrl(),
    getSiteSettings(),
  ]);

  if (!snapshot.configured) {
    return (
      <EmptyState
        icon={DatabaseIcon}
        headingTag="h1"
        title="Hệ thống đang bảo trì"
        description="Danh mục sản phẩm đang được cập nhật. Vui lòng quay lại sau ít phút."
        actionLabel="Quay lại cửa hàng"
        actionHref="/store"
      />
    );
  }

  if (snapshot.error) {
    return (
      <ErrorState
        title="Không tải được sản phẩm"
        message={snapshot.error}
      />
    );
  }

  if (!snapshot.product) {
    notFound();
  }

  const product = snapshot.product;
  const category = snapshot.category;
  const publicReviews: PublicReviewItem[] = snapshot.reviews;
  const productMode = product.product_mode ?? "paid_auto";
  const opStatus = product.operational_status ?? "working";
  const isMaintenance = opStatus === "maintenance";
  const isUpdating = opStatus === "updating";
  const isFreeLink = productMode === "free_link";
  const isFreeDirect = productMode === "free_direct";
  const isFreeMode = isFreeLink || isFreeDirect;
  const isManualMode = productMode === "paid_manual";
  const isServiceMode = productMode === "service";
  const isFixedAuto = isFixedAutoProduct(product);
  const allowPreorder = !isFixedAuto && product.allow_preorder === true;
  const serviceFields = parseServiceFields(product.service_fields);
  const volumeTiers = parseVolumeTiers(product.volume_tiers);
  const priceResolution = resolveEffectiveUnitPriceClient(product, 1);
  const effectiveBasePrice = priceResolution.unitPrice;
  const isPreorderReady =
    productMode === "paid_auto" &&
    product.is_on_sale &&
    product.available_keys < 1 &&
    allowPreorder;

  let eligibleOrderId: string | null = null;
  let hasAlreadyReviewed = false;
  let ownReview: OwnReviewSummary | null = null;

  if (ctx && !isFreeMode) {
    const authSupabase = await tryCreateClient();
    if (authSupabase) {
      const [ownReviewRes, ownOrderRes] = await Promise.all([
        authSupabase
          .from("reviews")
          .select("id, rating, comment, is_visible, created_at")
          .eq("product_id", product.id)
          .eq("user_id", ctx.userId)
          .maybeSingle(),
        authSupabase
          .from("orders")
          .select("id")
          .eq("product_id", product.id)
          .eq("user_id", ctx.userId)
          .eq("status", "completed")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      ownReview = ownReviewRes.data ?? null;
      hasAlreadyReviewed = Boolean(ownReview);
      eligibleOrderId = ownOrderRes.data?.id ?? null;
    }
  }

  const gallery = parseGalleryUrls(product.gallery_urls, product.thumbnail_url).slice(0, 8);
  const absoluteGallery = gallery.map((itemUrl) =>
    itemUrl.startsWith("/")
      ? buildAbsoluteUrlForBase(baseUrl, itemUrl)
      : itemUrl
  );
  const productSchemaImages =
    absoluteGallery.length > 0
      ? absoluteGallery
      : [buildAbsoluteUrlForBase(baseUrl, "/opengraph-image")];
  const parsedSpecs = parseProductSpecs(product.product_specs);
  const previewVideoUrl = parsedSpecs.preview_video_url ?? null;
  const configuredSpecs = resolveConfiguredProductSpecs(product);
  const finiteStock = getRemainingStockLimit(product);
  const effectiveStock =
    finiteStock !== null ? finiteStock : product.available_keys;
  const isAvailable = isMaintenance
    ? false
    : productMode === "paid_auto"
      ? product.is_on_sale &&
        (isFixedAuto
          ? finiteStock === null || finiteStock >= 1
          : product.available_keys >= 1 || allowPreorder)
      : product.is_on_sale && (finiteStock === null || finiteStock >= 1);
  const variantSiblings = snapshot.variantSiblings;
  const publicCoupons = snapshot.publicCoupons;
  const maxPurchasableQty =
    isServiceMode || isManualMode || isFixedAuto
      ? finiteStock !== null
        ? Math.max(0, Math.min(finiteStock, MAX_PURCHASE_QUANTITY))
        : MAX_PURCHASE_QUANTITY
      : allowPreorder
        ? MAX_PURCHASE_QUANTITY
        : Math.max(0, Math.min(product.available_keys, MAX_PURCHASE_QUANTITY));
  const publicDownloadUrl = product.public_download_url;
  const isExternalPublicDownload = Boolean(
    publicDownloadUrl &&
      (publicDownloadUrl.startsWith("https://") ||
        publicDownloadUrl.startsWith("http://"))
  );

  const canonicalProductUrl = buildAbsoluteUrlForBase(
    baseUrl,
    `/store/${encodeURIComponent(product.slug)}`
  );
  const baseShippingAndReturn = {
    seller: {
      "@type": "Organization",
      name: settings.store_name,
    },
    shippingDetails: {
      "@type": "OfferShippingDetails",
      shippingRate: {
        "@type": "MonetaryAmount",
        value: 0,
        currency: "VND",
      },
      shippingDestination: {
        "@type": "DefinedRegion",
        addressCountry: "VN",
      },
      deliveryTime: {
        "@type": "ShippingDeliveryTime",
        handlingTime: {
          "@type": "QuantitativeValue",
          minValue: 0,
          maxValue: 0,
          unitCode: "DAY",
        },
        transitTime: {
          "@type": "QuantitativeValue",
          minValue: 0,
          maxValue: 0,
          unitCode: "DAY",
        },
      },
    },
    hasMerchantReturnPolicy: {
      "@type": "MerchantReturnPolicy",
      applicableCountry: "VN",
      returnPolicyCategory:
        "https://schema.org/MerchantReturnFiniteReturnWindow",
      merchantReturnDays: 7,
      returnMethod: "https://schema.org/ReturnByMail",
      returnFees: "https://schema.org/FreeReturn",
      merchantReturnLink: buildAbsoluteUrlForBase(baseUrl, "/refund-policy"),
    },
  };

  const siblingEffectivePrices =
    variantSiblings.length > 1
      ? variantSiblings.map((sib) =>
          sib.product_mode === "free_link" || sib.product_mode === "free_direct"
            ? 0
            : resolveEffectiveUnitPriceClient(
                {
                  price: sib.price,
                  flash_sale_price: sib.flash_sale_price ?? null,
                  flash_sale_ends_at: sib.flash_sale_ends_at ?? null,
                  volume_tiers: [],
                },
                1
              ).unitPrice
        )
      : [];

  const volumeTierEffectivePrices =
    !isFreeMode && volumeTiers.length > 0
      ? volumeTiers.map((tier) => Math.min(effectiveBasePrice, tier.unit_price))
      : [];

  const primarySchemaAvailability = resolveProductSchemaAvailability(product);
  const siblingSchemaAvailabilities =
    variantSiblings.length > 1
      ? variantSiblings.map((sib) => resolveProductSchemaAvailability(sib))
      : [];
  const aggregateSiblingAvailability: SchemaAvailabilityUrl =
    siblingSchemaAvailabilities.includes("https://schema.org/InStock")
      ? "https://schema.org/InStock"
      : siblingSchemaAvailabilities.includes("https://schema.org/PreOrder")
        ? "https://schema.org/PreOrder"
        : "https://schema.org/OutOfStock";

  const volumeTierOfferEntries =
    !isFreeMode && volumeTiers.length > 0
      ? [
          {
            "@type": "Offer" as const,
            name: `${product.name} (Lẻ 1 gói)`,
            url: canonicalProductUrl,
            priceCurrency: "VND",
            price: effectiveBasePrice,
            eligibleQuantity: {
              "@type": "QuantitativeValue" as const,
              minValue: 1,
            },
            availability: primarySchemaAvailability,
            ...(priceResolution.isFlashSaleActive && product.flash_sale_ends_at
              ? { priceValidUntil: product.flash_sale_ends_at }
              : {}),
            ...baseShippingAndReturn,
          },
          ...volumeTiers.map((tier) => ({
            "@type": "Offer" as const,
            name: `${product.name} (Giá sỉ từ ${tier.min_qty} gói)`,
            url: canonicalProductUrl,
            priceCurrency: "VND",
            price: Math.min(effectiveBasePrice, tier.unit_price),
            eligibleQuantity: {
              "@type": "QuantitativeValue" as const,
              minValue: tier.min_qty,
            },
            availability: primarySchemaAvailability,
            ...baseShippingAndReturn,
          })),
        ]
      : [];

  const offersJsonLd =
    variantSiblings.length > 1 && siblingEffectivePrices.length > 1
      ? {
          "@type": "AggregateOffer",
          url: canonicalProductUrl,
          priceCurrency: "VND",
          lowPrice: Math.min(
            ...siblingEffectivePrices,
            ...volumeTierEffectivePrices
          ),
          highPrice: Math.max(
            ...siblingEffectivePrices,
            ...volumeTierEffectivePrices
          ),
          offerCount:
            variantSiblings.length +
            (volumeTierOfferEntries.length > 0
              ? volumeTiers.length
              : 0),
          availability: aggregateSiblingAvailability,
          offers: [
            ...variantSiblings.map((sib, idx) => ({
              "@type": "Offer",
              name: sib.variant_label.trim() || sib.name,
              url: buildAbsoluteUrlForBase(
                baseUrl,
                `/store/${encodeURIComponent(sib.slug)}`
              ),
              priceCurrency: "VND",
              price: siblingEffectivePrices[idx] ?? sib.price,
              eligibleQuantity: {
                "@type": "QuantitativeValue",
                minValue: 1,
              },
              availability:
                siblingSchemaAvailabilities[idx] ??
                resolveProductSchemaAvailability(sib),
              ...baseShippingAndReturn,
            })),
            ...(!isFreeMode
              ? volumeTiers.map((tier) => ({
                  "@type": "Offer",
                  name: `${product.name} (Giá sỉ từ ${tier.min_qty} gói)`,
                  url: canonicalProductUrl,
                  priceCurrency: "VND",
                  price: Math.min(effectiveBasePrice, tier.unit_price),
                  eligibleQuantity: {
                    "@type": "QuantitativeValue",
                    minValue: tier.min_qty,
                  },
                  availability: primarySchemaAvailability,
                  ...baseShippingAndReturn,
                }))
              : []),
          ],
        }
      : !isFreeMode && volumeTierOfferEntries.length > 0
        ? {
            "@type": "AggregateOffer",
            url: canonicalProductUrl,
            priceCurrency: "VND",
            lowPrice: Math.min(effectiveBasePrice, ...volumeTierEffectivePrices),
            highPrice: Math.max(effectiveBasePrice, ...volumeTierEffectivePrices),
            offerCount: volumeTierOfferEntries.length,
            availability: primarySchemaAvailability,
            offers: volumeTierOfferEntries,
          }
        : {
            "@type": "Offer",
            url: canonicalProductUrl,
            priceCurrency: "VND",
            price: isFreeMode ? 0 : effectiveBasePrice,
            availability: primarySchemaAvailability,
            ...(priceResolution.isFlashSaleActive && product.flash_sale_ends_at
              ? { priceValidUntil: product.flash_sale_ends_at }
              : {}),
            ...baseShippingAndReturn,
          };

  const productJsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.short_description || product.name,
    sku: product.slug,
    brand: {
      "@type": "Brand",
      name: settings.store_name,
    },
    url: canonicalProductUrl,
    image: productSchemaImages,
    ...(category ? { category: category.name } : {}),
    offers: offersJsonLd,
    ...(product.review_count > 0 &&
    Number.isFinite(Number(product.avg_rating)) &&
    Number(product.avg_rating) >= 1
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Number(product.avg_rating),
            reviewCount: product.review_count,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
    ...(publicReviews.length > 0
      ? {
          review: publicReviews.slice(0, 5).map((r) => ({
            "@type": "Review",
            author: {
              "@type": "Person",
              name: r.reviewerLabel,
            },
            datePublished: r.created_at,
            reviewBody: r.comment,
            reviewRating: {
              "@type": "Rating",
              ratingValue: r.rating,
              bestRating: 5,
              worstRating: 1,
            },
          })),
        }
      : {}),
  };

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Trang chủ",
        item: buildAbsoluteUrlForBase(baseUrl, "/"),
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Cửa hàng",
        item: buildAbsoluteUrlForBase(baseUrl, "/store"),
      },
      ...(category
        ? [
            {
              "@type": "ListItem",
              position: 3,
              name: category.name,
              item: buildAbsoluteUrlForBase(
                baseUrl,
                `/store?category=${encodeURIComponent(category.slug)}`
              ),
            },
          ]
        : []),
      {
        "@type": "ListItem",
        position: category ? 4 : 3,
        name: product.name,
        item: canonicalProductUrl,
      },
    ],
  };

  const relatedItemListJsonLd =
    snapshot.relatedProducts.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: `Sản phẩm liên quan — ${product.name}`,
          numberOfItems: snapshot.relatedProducts.length,
          itemListElement: snapshot.relatedProducts.map((rel, index) => ({
            "@type": "ListItem",
            position: index + 1,
            url: buildAbsoluteUrlForBase(
              baseUrl,
              `/store/${encodeURIComponent(rel.slug)}`
            ),
            name: rel.name,
          })),
        }
      : null;

  return (
    <div className="space-y-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(productJsonLd),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(breadcrumbJsonLd),
        }}
      />
      {relatedItemListJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: serializeJsonLd(relatedItemListJsonLd),
          }}
        />
      )}
      <TrackRecentlyViewed
        product={{
          id: product.id,
          slug: product.slug,
          name: product.name,
          price: isFreeMode ? 0 : effectiveBasePrice,
          product_mode: productMode,
          badge_text: product.badge_text,
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
        <BreadcrumbNav
          baseUrl={baseUrl}
          items={[
            { label: "Trang chủ", href: "/" },
            { label: "Cửa hàng", href: "/store" },
            ...(category
              ? [
                  {
                    label: category.name,
                    href: `/store?category=${encodeURIComponent(category.slug)}`,
                  },
                ]
              : []),
            { label: product.name },
          ]}
          includeJsonLd={false}
        />

        <div className="flex items-center gap-2">
          <CopyProductLinkButton productName={product.name} />
        </div>
      </div>

      <div className="vault-card rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-7">
      <div className="grid gap-5 sm:gap-8 lg:grid-cols-12">
        <div className="lg:col-span-5 lg:sticky lg:top-24 lg:self-start">
          <ProductGallery
            productName={product.name}
            gallery={gallery}
            previewVideoUrl={previewVideoUrl}
            slug={product.slug}
          />
        </div>

        <div className="space-y-5 lg:col-span-7">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {product.badge_text && (
                <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-mono text-xs font-semibold uppercase text-[var(--accent-primary)]">
                  {product.badge_text}
                </span>
              )}
              {product.is_demo && (
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-mono text-xs font-semibold uppercase text-amber-800">
                  SAMPLE / DEMO
                </span>
              )}
              {isFreeMode ? (
                <span
                  className={
                    product.is_on_sale
                      ? "inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700"
                      : "inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700"
                  }
                >
                  {isFreeLink ? (
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Gift className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {!product.is_on_sale
                    ? "Tạm ngưng"
                    : isFreeLink
                      ? "Miễn phí · Vượt link"
                      : "Miễn phí · Nhận ngay"}
                </span>
              ) : isServiceMode ? (
                <span
                  className={
                    isAvailable
                      ? "inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-700 tabular-nums"
                      : "inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700"
                  }
                >
                  <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                  {!product.is_on_sale
                    ? "Ngừng nhận đơn"
                    : !isAvailable
                      ? "Tạm hết suất"
                      : finiteStock !== null
                        ? `Giao thủ công · Còn ${finiteStock} suất`
                        : "Mở nhận đơn (Giao thủ công)"}
                </span>
              ) : isManualMode ? (
                <span
                  className={
                    isAvailable
                      ? "inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-[var(--accent-primary)] tabular-nums"
                      : "inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700"
                  }
                >
                  <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {!product.is_on_sale
                    ? "Ngừng kinh doanh"
                    : !isAvailable
                      ? "Tạm hết suất"
                      : finiteStock !== null
                        ? `Giao thủ công · Còn ${finiteStock} suất`
                        : "Mở nhận đơn (Giao thủ công)"}
                </span>
              ) : isPreorderReady ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  Cho phép Đặt trước (Pre-order)
                </span>
              ) : (
                <span
                  className={
                    isAvailable
                      ? "inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 tabular-nums"
                      : "inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700"
                  }
                >
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  {isAvailable
                    ? isFixedAuto
                      ? finiteStock !== null
                        ? `Giao tự động · Còn ${finiteStock} suất`
                        : "Giao tự động tức thì"
                      : `Còn hàng (${product.available_keys} sản phẩm)`
                    : product.is_on_sale
                      ? "Tạm hết hàng"
                      : "Ngừng kinh doanh"}
                </span>
              )}
              {isMaintenance ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
                  <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                  Đang bảo trì
                </span>
              ) : (
                isUpdating && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    Đang cập nhật
                  </span>
                )
              )}
              {product.review_count > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 tabular-nums">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                  <span>{Number(product.avg_rating).toFixed(1)}</span>
                  <span className="text-amber-800 opacity-85">({product.review_count})</span>
                </span>
              )}
            </div>

            <h1 className="text-lg font-bold leading-snug tracking-tight text-slate-900 sm:text-3xl">
              {product.name}
            </h1>

            <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
              {product.short_description ||
                (isFreeMode
                  ? "Gói miễn phí công khai, không yêu cầu đăng nhập tài khoản."
                  : isServiceMode
                    ? product.sla_hours
                      ? "Sản phẩm xử lý thủ công theo yêu cầu, cam kết hoàn thành đúng hẹn."
                      : "Điền thông tin yêu cầu khi đặt, shop sẽ kiểm tra và giao trực tiếp trong hóa đơn."
                    : isManualMode
                      ? "Sản phẩm xử lý thủ công, giao trực tiếp vào hóa đơn sau khi thanh toán."
                      : isPreorderReady
                        ? "Đặt trước giữ suất — hệ thống ưu tiên giao ngay khi có hàng."
                        : "Sản phẩm số, giao tự động ngay sau khi thanh toán.")}
            </p>

            {/* Instant 3-tile clarity summary for first-time buyers */}
            <dl
              data-testid="pdp-clarity-summary"
              className="grid gap-2.5 pt-1 sm:grid-cols-3"
            >
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs">
                <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                  {isFreeMode ? (
                    <Gift className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  ) : isServiceMode || isManualMode ? (
                    <ClipboardCheck className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                  ) : isPreorderReady ? (
                    <Clock className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                  ) : (
                    <Zap className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  )}
                  <span>Cách nhận hàng</span>
                </dt>
                <dd className="mt-1 font-bold text-slate-900">
                  {isFreeLink
                    ? "Vượt link công khai"
                    : isFreeDirect
                      ? "Nhận mã trực tiếp"
                      : isServiceMode || isManualMode
                        ? "Xử lý thủ công 1-1"
                        : isPreorderReady
                          ? "Đặt trước giữ suất"
                          : "Giao tự động < 1s"}
                </dd>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {isFreeMode
                    ? "Không cần đăng nhập"
                    : isServiceMode || isManualMode
                      ? product.sla_label || "Giao trong mục Hóa đơn"
                      : "Xuất ngay vào Hóa đơn"}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs">
                <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                  <KeyRound className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>Tình trạng kho</span>
                </dt>
                <dd className="mt-1 font-bold text-slate-900 tabular-nums">
                  {isMaintenance
                    ? "Đang bảo trì"
                    : !product.is_on_sale
                      ? "Tạm ngưng bán"
                      : isFreeMode
                        ? "Mở nhận công khai"
                        : !isAvailable
                          ? "Tạm hết hàng"
                          : isServiceMode || isManualMode
                            ? finiteStock !== null
                              ? `Còn ${finiteStock} suất`
                              : "Đang nhận đơn"
                            : isPreorderReady
                              ? "Mở đặt trước"
                              : isFixedAuto
                                ? finiteStock !== null
                                  ? `Còn ${finiteStock} suất`
                                  : "Sẵn sàng giao ngay"
                                : `Sẵn kho ${product.available_keys} SP`}
                </dd>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {product.sold_count > 0
                    ? `Đã giao ${product.sold_count.toLocaleString("vi-VN")} lượt`
                    : "Kiểm tra tồn kho thực tế"}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs">
                <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  <span>Quyền lợi &amp; Thanh toán</span>
                </dt>
                <dd className="mt-1 truncate font-bold text-slate-900">
                  {isFreeMode
                    ? "Miễn phí 100%"
                    : parsedSpecs.warranty_terms?.trim() || "Bảo hành 1-đổi-1"}
                </dd>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {isFreeMode ? "Hỗ trợ qua trang Hỗ trợ" : "Thanh toán Ví · 0% phụ phí"}
                </p>
              </div>
            </dl>
          </div>

          {variantSiblings.length > 1 && (
            <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Chọn gói / Thời hạn
                </p>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {variantSiblings.length} tùy chọn
                </span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {variantSiblings.map((sibling) => {
                  const isActive = sibling.id === product.id;
                  const siblingFree =
                    sibling.product_mode === "free_link" ||
                    sibling.product_mode === "free_direct";
                  const siblingMaintenance =
                    sibling.operational_status === "maintenance";
                  const siblingOnSale = sibling.is_on_sale !== false;
                  const siblingInStock =
                    Boolean(sibling.in_stock) ||
                    (sibling.product_mode === "paid_auto" &&
                      !isFixedAutoProduct(sibling) &&
                      Boolean(sibling.allow_preorder));
                  const siblingEffectivePrice = siblingFree
                    ? 0
                    : resolveEffectiveUnitPriceClient(
                        {
                          price: sibling.price,
                          flash_sale_price: sibling.flash_sale_price ?? null,
                          flash_sale_ends_at: sibling.flash_sale_ends_at ?? null,
                          volume_tiers: [],
                        },
                        1
                      ).unitPrice;
                  const siblingSavePercent =
                    !siblingFree &&
                    typeof sibling.original_price === "number" &&
                    sibling.original_price > siblingEffectivePrice
                      ? Math.round(
                          ((sibling.original_price - siblingEffectivePrice) /
                            sibling.original_price) *
                            100
                        )
                      : 0;
                  const label = sibling.variant_label.trim() || sibling.name;
                  return (
                    <Link
                      key={sibling.id}
                      href={`/store/${sibling.slug}`}
                      aria-current={isActive ? "page" : undefined}
                      className={`relative flex items-center justify-between gap-2 overflow-hidden rounded-xl border px-3.5 py-3 text-xs transition ${
                        isActive
                          ? "border-2 border-[var(--accent-primary)] bg-blue-50/70 text-slate-900 shadow-xs"
                          : "border-slate-200 bg-white text-slate-700 hover:border-[#1447E6]/45 hover:text-slate-900"
                      }`}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute top-0 right-0 flex h-5 w-5 items-center justify-center rounded-bl-lg bg-[var(--accent-primary)] text-[10px] font-bold text-white"
                        >
                          ✓
                        </span>
                      )}
                      <span className="flex min-w-0 items-center gap-1.5 pr-4">
                        <span className="truncate font-semibold">{label}</span>
                        {siblingSavePercent > 0 && (
                          <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700 tabular-nums">
                            -{siblingSavePercent}%
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 font-mono text-[12px] font-bold text-[var(--accent-primary)] tabular-nums">
                        {siblingMaintenance ? (
                          <span className="text-rose-600">Bảo trì</span>
                        ) : !siblingOnSale ? (
                          <span className="text-slate-500">Tạm ngưng</span>
                        ) : !siblingInStock ? (
                          <span className="text-amber-700">Hết hàng</span>
                        ) : siblingFree ? (
                          <span className="text-emerald-700">MIỄN PHÍ</span>
                        ) : (
                          `${siblingEffectivePrice.toLocaleString("vi-VN")} ₫`
                        )}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {(product.pre_purchase_note || publicDownloadUrl) && (
            <div className="space-y-2.5 text-xs">
              {product.pre_purchase_note && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                  <div>
                    <p className="font-bold text-amber-900">
                      Lưu ý trước khi mua
                    </p>
                    <p className="mt-0.5 leading-relaxed text-amber-800">
                      {product.pre_purchase_note}
                    </p>
                  </div>
                </div>
              )}

              {publicDownloadUrl && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  {isExternalPublicDownload ? (
                    <a
                      href={publicDownloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 font-semibold text-sky-700 transition hover:bg-sky-100"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Tải Loader / Tài nguyên công khai</span>
                    </a>
                  ) : (
                    <Link
                      href={publicDownloadUrl}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 font-semibold text-sky-700 transition hover:bg-sky-100"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Tải Loader / Tài nguyên công khai</span>
                    </Link>
                  )}

                  <Link
                    href="/support"
                    className="inline-flex min-h-9 items-center gap-1 text-[11px] font-semibold text-[var(--accent-primary)] hover:underline"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Cần hỗ trợ?</span>
                  </Link>
                </div>
              )}
            </div>
          )}

          {isFreeMode ? (
            <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500">Chi phí truy cập</p>
                  <div className="mt-1 flex items-baseline gap-2.5">
                    <span className="font-mono text-2xl font-bold tracking-wide text-emerald-700">
                      MIỄN PHÍ
                    </span>
                    <span className="text-xs text-slate-500">
                      Không cần đăng nhập
                    </span>
                  </div>
                </div>
              </div>

              <FreeProductClaimBox
                productName={product.name}
                productMode={isFreeLink ? "free_link" : "free_direct"}
                isOnSale={product.is_on_sale}
                isMaintenance={isMaintenance}
                bypassUrl={product.bypass_url}
                freeDirectCode={product.free_direct_code}
                renderedInstruction={
                  product.free_instruction?.trim() ? (
                    <MarkdownContent content={product.free_instruction.trim()} />
                  ) : null
                }
              />
            </div>
          ) : (
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/60 p-5">
              <ProductDetailPriceHeader
                productId={product.id}
                basePrice={product.price}
                originalPrice={product.original_price}
                flashSalePrice={product.flash_sale_price}
                flashSaleEndsAt={product.flash_sale_ends_at}
                initialDisplayPrice={effectiveBasePrice}
                initialIsFlashSale={priceResolution.isFlashSaleActive}
                soldCount={product.sold_count}
              />

              {volumeTiers.length > 0 && (
                <VolumeTierQuickSelect
                  productId={product.id}
                  volumeTiers={volumeTiers}
                  isAvailable={isAvailable}
                  maxPurchasableQty={maxPurchasableQty}
                  baseUnitPrice={effectiveBasePrice}
                  regularBasePrice={product.price}
                  flashSalePrice={product.flash_sale_price}
                  flashSaleEndsAt={product.flash_sale_ends_at}
                />
              )}

              {(isServiceMode && (product.sla_label || product.sla_hours)) && (
                <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-800">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" aria-hidden="true" />
                  <span>
                    {product.sla_label ||
                      `Cam kết hoàn thành trong ${product.sla_hours} giờ — quá hạn bạn có thể bấm Tự hủy & Hoàn ví 100%.`}
                  </span>
                </div>
              )}

              {serviceFields.length > 0 && (
                <div
                  data-testid="pdp-required-fields-preview"
                  className="space-y-1.5 rounded-xl border border-blue-200/80 bg-blue-50/50 p-3 text-xs"
                >
                  <p className="font-semibold text-slate-800">
                    Thông tin cần cung cấp khi đặt ({serviceFields.length} mục):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {serviceFields.map((field) => (
                      <span
                        key={field.id}
                        className="inline-flex items-center rounded-md border border-blue-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700"
                      >
                        {field.label}
                        {field.required !== false && (
                          <span className="ml-0.5 text-rose-600" aria-hidden="true">
                            *
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {ctx && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-600">
                    <Wallet className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                    Số dư ví hiện tại:
                  </span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    {ctx.profile.balance.toLocaleString("vi-VN")} ₫
                  </span>
                </div>
              )}

              {publicCoupons.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] text-[var(--accent-primary)]">
                  <TicketPercent className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span className="font-medium">Mã giảm giá khả dụng:</span>
                  {publicCoupons.slice(0, 3).map((coupon) => (
                    <span
                      key={coupon.id}
                      className="rounded border border-blue-200 bg-white px-1.5 py-0.5 font-mono font-bold text-[var(--accent-primary)]"
                    >
                      {coupon.code}
                    </span>
                  ))}
                  <span className="text-slate-500">(Áp dụng 1 chạm khi bấm Mua ngay)</span>
                </div>
              )}

              {isUpdating && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                  <span>
                    Sản phẩm đang trong đợt cập nhật phiên bản mới. Thời gian bàn giao có thể chậm hơn bình thường.
                  </span>
                </div>
              )}

              {isMaintenance && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                  <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                  <span>
                    Sản phẩm đang tạm khóa thanh toán để bảo trì kỹ thuật. Nếu cần hỗ trợ khẩn, vui lòng liên hệ{" "}
                    <Link href="/support" className="font-semibold underline hover:text-rose-900">
                      Trung tâm hỗ trợ
                    </Link>
                    .
                  </span>
                </div>
              )}

              <div
                id="product-primary-cta"
                data-testid="purchase-cta"
                className="space-y-2.5"
              >
                {!isAvailable ? (
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      disabled
                      className="flex min-h-11 w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-500"
                    >
                      <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {isMaintenance
                          ? "Đang bảo trì — Tạm khóa mua"
                          : !product.is_on_sale
                            ? "Ngừng kinh doanh"
                            : isServiceMode || isManualMode || finiteStock !== null
                              ? "Tạm hết suất nhận đơn"
                              : "Tạm hết hàng"}
                      </span>
                    </button>

                    {!isMaintenance && product.is_on_sale && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1.5">
                          <LifeBuoy
                            className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                            aria-hidden="true"
                          />
                          <span>Cần đặt trước hoặc hỏi lịch nạp kho tiếp theo?</span>
                        </span>
                        <Link
                          href="/support"
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-[var(--accent-primary)]"
                        >
                          <span>Liên hệ hỗ trợ</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <ProductBuyOptions
                      productId={product.id}
                      availableKeys={effectiveStock}
                      productMode={
                        isServiceMode
                          ? "service"
                          : isManualMode
                            ? "paid_manual"
                            : "paid_auto"
                      }
                      allowPreorder={allowPreorder}
                      isFixedAuto={isFixedAuto}
                      hasFiniteStock={finiteStock !== null}
                    />
                    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                      <PurchaseModal
                        productId={product.id}
                        productName={product.name}
                        productSlug={product.slug}
                        unitPrice={product.price}
                        availableKeys={effectiveStock}
                        currentBalance={ctx?.profile.balance ?? 0}
                        productMode={
                          isServiceMode
                            ? "service"
                            : isManualMode
                              ? "paid_manual"
                              : "paid_auto"
                        }
                        publicCoupons={publicCoupons}
                        isAuthenticated={Boolean(ctx)}
                        serviceFields={serviceFields}
                        slaHours={product.sla_hours}
                        slaLabel={product.sla_label}
                        volumeTiers={volumeTiers}
                        allowPreorder={allowPreorder}
                        isFixedAuto={isFixedAuto}
                        hasFiniteStock={finiteStock !== null}
                        flashSalePrice={product.flash_sale_price}
                        flashSaleEndsAt={product.flash_sale_ends_at}
                      />
                      <AddToCartButton
                        variant="button"
                        syncWithPdpQuantity
                        item={{
                          productId: product.id,
                          slug: product.slug,
                          name: product.name,
                          thumbnailUrl: product.thumbnail_url,
                          productMode: isServiceMode
                            ? "service"
                            : isManualMode
                              ? "paid_manual"
                              : "paid_auto",
                          unitPrice: product.price,
                          flashSalePrice: product.flash_sale_price,
                          flashSaleEndsAt: product.flash_sale_ends_at,
                          volumeTiers,
                          serviceFields,
                          slaHours: product.sla_hours,
                          slaLabel: product.sla_label,
                          allowPreorder,
                          availableKeys: effectiveStock,
                          autoDeliveryKind: isFixedAuto ? "fixed" : "key_pool",
                          hasFiniteStock: finiteStock !== null,
                        }}
                      />
                    </div>
                  </>
                )}
              </div>

              <div
                data-testid="pdp-cta-trust-strip"
                className="grid gap-2 rounded-xl border border-slate-200 bg-white p-3 text-[11px] sm:grid-cols-3"
              >
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                  <KeyRound className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                  <span>
                    {isServiceMode
                      ? "Cam kết đúng hẹn"
                      : isManualMode
                        ? "Kiểm tra & giao qua hóa đơn"
                        : "Giao tự động 24/7 (<1s)"}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                  <ShieldCheck
                    className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]"
                    aria-hidden="true"
                  />
                  <span>Bảo hành 1-đổi-1 / Hoàn ví</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-sky-700">
                  <Wallet className="h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden="true" />
                  <span>Thanh toán Ví · Nạp VietQR 0₫ phí</span>
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
      </div>

      {/* Product-specific 3-step fulfillment guide so first-time visitors know exactly how they receive this item */}
      <section
        aria-labelledby="pdp-steps-heading"
        data-testid="pdp-buying-steps"
        className="vault-card rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-6"
      >
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <h2
            id="pdp-steps-heading"
            className="text-base font-bold text-slate-900 sm:text-lg"
          >
            {isFreeMode
              ? "Cách nhận gói miễn phí (3 bước nhanh)"
              : isServiceMode || isManualMode
                ? "Quy trình đặt & bàn giao thủ công (3 bước)"
                : "Quy trình mua & nhận tự động (3 bước)"}
          </h2>
          <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent-primary)]">
            {isFreeMode
              ? "Miễn phí · Công khai"
              : isServiceMode || isManualMode
                ? "Hỗ trợ 1-1 · Hoàn ví nếu quá hạn"
                : "Giao tự động < 1 giây"}
          </span>
        </div>

        <ol className="grid gap-3 sm:grid-cols-3">
          {(isFreeMode
            ? [
                {
                  step: "01",
                  title: "Chọn gói công khai",
                  desc: "Không cần đăng nhập tài khoản hay nạp tiền vào ví.",
                },
                {
                  step: "02",
                  title: isFreeLink ? "Mở liên kết nhận hàng" : "Sao chép mã trực tiếp",
                  desc: isFreeLink
                    ? "Bấm nút Vượt link ở khung trên để đi tới trang tải / nhận mã."
                    : "Bấm sao chép nội dung hiển thị ngay tại khung miễn phí.",
                },
                {
                  step: "03",
                  title: "Sử dụng theo hướng dẫn",
                  desc: "Làm theo hướng dẫn đi kèm; nếu cần hỗ trợ, nhắn ngay trang Hỗ trợ.",
                },
              ]
            : isServiceMode || isManualMode
              ? [
                  {
                    step: "01",
                    title: "Nạp ví & Điền thông tin",
                    desc:
                      serviceFields.length > 0
                        ? `Nạp đủ số dư ví qua VietQR và điền ${serviceFields.length} mục yêu cầu khi bấm Mua ngay.`
                        : "Nạp đủ số dư ví qua VietQR và bấm Mua ngay để tạo đơn.",
                  },
                  {
                    step: "02",
                    title: "Shop / Đối tác xử lý 1-1",
                    desc: "Đơn được kiểm tra và thực hiện trực tiếp theo đúng yêu cầu của bạn.",
                  },
                  {
                    step: "03",
                    title: "Nhận kết quả trong Hóa đơn",
                    desc: "Theo dõi tiến độ & nhận bàn giao tại mục Đơn hàng; quá hạn được hoàn ví 100%.",
                  },
                ]
              : [
                  {
                    step: "01",
                    title: "Nạp số dư ví VietQR",
                    desc: "Quét mã QR ngân hàng tại mục Ví — hệ thống tự cộng số dư 24/7 (0₫ phụ phí).",
                  },
                  {
                    step: "02",
                    title: "Chọn số lượng & Thanh toán",
                    desc: "Chọn gói / số lượng (tự áp giá sỉ nếu có) rồi bấm Mua ngay bằng số dư ví.",
                  },
                  {
                    step: "03",
                    title: "Nhận ngay < 1 giây & Bảo hành",
                    desc: "Sản phẩm xuất trực tiếp vào Hóa đơn của bạn, lưu trọn đời và hỗ trợ bảo hành 1-đổi-1.",
                  },
                ]
          ).map((item) => (
            <li
              key={item.step}
              className="rounded-xl border border-slate-200/80 bg-slate-50/75 p-3.5 text-xs"
            >
              <span className="inline-flex rounded-md border border-blue-200 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-primary)]">
                BƯỚC {item.step}
              </span>
              <p className="mt-2 font-bold text-slate-900">{item.title}</p>
              <p className="mt-1 leading-relaxed text-slate-600">{item.desc}</p>
            </li>
          ))}
        </ol>
      </section>

      {configuredSpecs.length > 0 && (
        <section
          aria-labelledby="product-specs-heading"
          data-testid="product-specs-matrix"
          className="vault-card rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6"
        >
          <div className="mb-4 flex items-center gap-2.5 border-b border-slate-200 pb-3">
            <Cpu
              className="h-5 w-5 shrink-0 text-[var(--accent-primary)]"
              aria-hidden="true"
            />
            <h2
              id="product-specs-heading"
              className="text-lg font-bold text-slate-900"
            >
              Thông số kỹ thuật
            </h2>
          </div>

          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {configuredSpecs.map((spec, idx) => (
              <div
                key={`${spec.label}-${idx}`}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs"
              >
                <dt className="text-slate-500">{spec.label}</dt>
                <dd className="mt-1 break-words font-semibold text-slate-900">
                  {spec.value}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <section
        aria-labelledby="product-description-heading"
        className="vault-card rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6"
      >
        <h2
          id="product-description-heading"
          className="mb-4 border-b border-slate-200 pb-3 text-lg font-bold text-slate-900"
        >
          Nội dung chi tiết
        </h2>
        <MarkdownContent
          content={
            product.description ||
            "Chưa có mô tả chi tiết cho sản phẩm này."
          }
        />
      </section>

      {isFreeMode ? (
        publicReviews.length > 0 ? (
          <section
            aria-labelledby="reviews-heading"
            className="vault-card space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <h2
                  id="reviews-heading"
                  className="text-lg font-bold text-slate-900"
                >
                  Đánh giá công khai
                </h2>
                <p className="text-xs text-slate-500">
                  Chức năng gửi đánh giá chỉ dành cho các đơn hàng có thanh toán.
                </p>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden="true" />
                <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                  {(
                    publicReviews.reduce((sum, r) => sum + r.rating, 0) /
                    publicReviews.length
                  ).toFixed(1)}
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  ({publicReviews.length} đánh giá)
                </span>
              </div>
            </div>

            <ul className="space-y-3">
              {publicReviews.map((review) => (
                <li
                  key={review.id}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        {review.reviewerLabel}
                      </span>
                      <VerifiedBuyerBadge />
                      <div className="flex items-center gap-0.5" aria-label={`${review.rating} trên 5 sao`}>
                        {Array.from({ length: 5 }, (_, idx) => (
                          <Star
                            key={idx}
                            className={`h-3.5 w-3.5 ${
                              idx < review.rating
                                ? "fill-amber-400 text-amber-400"
                                : "text-slate-200"
                            }`}
                            aria-hidden="true"
                          />
                        ))}
                      </div>
                    </div>

                    <time
                      dateTime={review.created_at}
                      className="font-mono text-[11px] text-slate-500"
                    >
                      {new Intl.DateTimeFormat("vi-VN", {
                        dateStyle: "medium",
                        timeZone: "Asia/Ho_Chi_Minh",
                      }).format(new Date(review.created_at))}
                    </time>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-slate-700">
                    {review.comment}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ) : null
      ) : (
        <ReviewSection
          productId={product.id}
          productSlug={product.slug}
          reviews={publicReviews}
          eligibleOrderId={eligibleOrderId}
          hasAlreadyReviewed={hasAlreadyReviewed}
          ownReview={ownReview}
          isAuthenticated={Boolean(ctx)}
        />
      )}

      {snapshot.relatedProducts.length > 0 && (
        <section
          aria-labelledby="related-products-heading"
          className="space-y-4 border-t border-slate-200 pt-8"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2
                id="related-products-heading"
                className="text-lg font-bold text-slate-900"
              >
                Sản phẩm gợi ý khác
              </h2>
              <p className="text-xs text-slate-500">
                Các gói liên quan cùng danh mục hoặc được quan tâm nhiều.
              </p>
            </div>
            <Link
              href={
                category
                  ? `/store?category=${encodeURIComponent(category.slug)}`
                  : "/store"
              }
              className="text-xs font-semibold text-[var(--accent-primary)] hover:underline"
            >
              Xem thêm
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-3 lg:gap-5">
            {snapshot.relatedProducts.map((related) => (
              <ProductCard
                key={related.id}
                product={related}
                categoryName={
                  related.category_id && related.category_id === product.category_id
                    ? (category?.name ?? null)
                    : null
                }
              />
            ))}
          </div>
        </section>
      )}

      <RecentlyViewedSection excludeSlug={product.slug} />

      {!isFreeMode && (
        <StickyMobileBuyBar
          targetElementId="product-primary-cta"
          productId={product.id}
          productSlug={product.slug}
          productName={product.name}
          displayPrice={effectiveBasePrice}
          basePrice={product.price}
          flashSalePrice={product.flash_sale_price}
          flashSaleEndsAt={product.flash_sale_ends_at}
          volumeTiers={volumeTiers}
          productMode={productMode}
          badgeText={product.badge_text}
          isAvailable={isAvailable}
          ctaLabel={
            isServiceMode
              ? "Đặt dịch vụ"
              : isPreorderReady
                ? "Đặt trước"
                : "Mua ngay"
          }
        />
      )}
    </div>
  );
}

export default function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 pb-24 sm:px-6 sm:py-10">
      <Suspense fallback={<PageSectionSkeleton />}>
        <ProductDetailContent paramsPromise={params} />
      </Suspense>
    </div>
  );
}
