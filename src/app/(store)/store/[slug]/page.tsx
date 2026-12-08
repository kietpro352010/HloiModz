import {
  AlertTriangle,
  BellPlus,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Cpu,
  Database as DatabaseIcon,
  Download,
  Gift,
  KeyRound,
  Link2,
  ShieldCheck,
  ShoppingBag,
  Star,
  TicketPercent,
  Wallet,
  Wrench,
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
import { ProductCard } from "@/components/store/ProductCard";
import {
  getRemainingStockLimit,
  isFixedAutoProduct,
  isSafeProductImageUrl,
  resolveBuyerProductSpecs,
} from "@/lib/utils/product-media";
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
import {
  CopyProductLinkButton,
  SaveProductButton,
} from "@/components/store/SaveProductButton";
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

  const [snapshot, ctx, baseUrl] = await Promise.all([
    getProductDetailBySlug(slug),
    getOptionalAuthContextFast(),
    resolveRuntimeSiteBaseUrl(),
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
  const buyerSpecs = resolveBuyerProductSpecs(product);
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
        ? Math.max(0, Math.min(finiteStock, 10))
        : 10
      : allowPreorder
        ? 10
        : Math.max(0, Math.min(product.available_keys, 10));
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
    },
    hasMerchantReturnPolicy: {
      "@type": "MerchantReturnPolicy",
      applicableCountry: "VN",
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

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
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
          <SaveProductButton
            variant="pill"
            product={{
              id: product.id,
              slug: product.slug,
              name: product.name,
              price: isFreeMode ? 0 : effectiveBasePrice,
              product_mode: productMode,
              badge_text: product.badge_text,
            }}
          />
          <CopyProductLinkButton productName={product.name} />
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        <div className="lg:col-span-6 lg:sticky lg:top-24 lg:self-start">
          <ProductGallery
            productName={product.name}
            gallery={gallery}
            previewVideoUrl={buyerSpecs.previewVideoUrl}
            slug={product.slug}
          />
        </div>

        <div className="space-y-6 lg:col-span-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {product.badge_text && (
                <span className="rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-2.5 py-0.5 font-mono text-xs font-semibold uppercase text-[var(--accent-text)]">
                  {product.badge_text}
                </span>
              )}
              {product.is_demo && (
                <span className="rounded-lg border border-amber-400/30 bg-amber-500/15 px-2.5 py-0.5 font-mono text-xs font-semibold uppercase text-amber-200">
                  SAMPLE / DEMO
                </span>
              )}
              {isFreeMode ? (
                <span
                  className={
                    product.is_on_sale
                      ? "inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300"
                      : "inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-xs font-medium text-rose-300"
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
                      ? "inline-flex items-center gap-1 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-0.5 text-xs font-medium text-cyan-200 tabular-nums"
                      : "inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-xs font-medium text-rose-300"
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
                      ? "inline-flex items-center gap-1 rounded-full border border-sky-500/35 bg-sky-500/10 px-2.5 py-0.5 text-xs font-medium text-sky-300 tabular-nums"
                      : "inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-xs font-medium text-rose-300"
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
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-200">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  Cho phép Đặt trước (Pre-order)
                </span>
              ) : (
                <span
                  className={
                    isAvailable
                      ? "inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300 tabular-nums"
                      : "inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-xs font-medium text-rose-300"
                  }
                >
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  {isAvailable
                    ? isFixedAuto
                      ? finiteStock !== null
                        ? `Giao tự động · Còn ${finiteStock} suất`
                        : "Giao tự động tức thì"
                      : `Còn hàng (${product.available_keys} key)`
                    : product.is_on_sale
                      ? "Tạm hết hàng"
                      : "Ngừng kinh doanh"}
                </span>
              )}
              {isMaintenance ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-300">
                  <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                  Đang bảo trì
                </span>
              ) : (
                isUpdating && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-200">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    Đang cập nhật
                  </span>
                )
              )}
              {product.review_count > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-200 tabular-nums">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                  <span>{Number(product.avg_rating).toFixed(1)}</span>
                  <span className="text-slate-400">({product.review_count})</span>
                </span>
              )}
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
              {product.name}
            </h1>

            <p className="text-sm leading-relaxed text-slate-300">
              {product.short_description ||
                (isFreeMode
                  ? "Gói miễn phí công khai, không yêu cầu đăng nhập tài khoản."
                  : isServiceMode
                    ? product.sla_hours
                      ? "Dịch vụ theo yêu cầu (SLA). Điền thông tin thực hiện khi đặt đơn để Admin xử lý đúng tiến độ."
                      : "Điền thông tin yêu cầu khi đặt đơn, Admin kiểm tra và bàn giao trực tiếp vào hóa đơn."
                    : isManualMode
                      ? "Sản phẩm duyệt thủ công, Admin kiểm tra và bàn giao vào hóa đơn sau khi thanh toán bằng số dư ví."
                      : isPreorderReady
                        ? "Đơn đặt trước (Pre-order): thanh toán giữ suất và hệ thống ưu tiên giao key ngay khi kho nạp thêm."
                        : "License Key kỹ thuật số, bàn giao tự động ngay sau khi thanh toán bằng số dư ví.")}
            </p>
          </div>

          {variantSiblings.length > 1 && (
            <div className="vault-card space-y-2.5 rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)] p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Chọn gói / Thời hạn
                </p>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {variantSiblings.length} tùy chọn
                </span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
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
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs transition ${
                        isActive
                          ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-white shadow-[inset_0_1px_0_0_rgba(255,255,255,0.1)]"
                          : "vault-surface border-white/10 bg-[var(--bg-primary)] text-zinc-300 hover:border-white/25 hover:text-white"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate font-semibold">{label}</span>
                        {siblingSavePercent > 0 && (
                          <span className="shrink-0 rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300 tabular-nums">
                            -{siblingSavePercent}%
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] font-bold tabular-nums">
                        {siblingMaintenance ? (
                          <span className="text-rose-300">Bảo trì</span>
                        ) : !siblingOnSale ? (
                          <span className="text-slate-400">Tạm ngưng</span>
                        ) : !siblingInStock ? (
                          <span className="text-amber-300">Hết hàng</span>
                        ) : siblingFree ? (
                          <span className="text-emerald-300">MIỄN PHÍ</span>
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
            <div className="vault-card space-y-2.5 rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)] p-4 text-xs">
              {product.pre_purchase_note && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                  <div>
                    <p className="font-semibold text-amber-100">
                      Lưu ý trước khi mua
                    </p>
                    <p className="mt-0.5 leading-relaxed">
                      {product.pre_purchase_note}
                    </p>
                  </div>
                </div>
              )}

              {publicDownloadUrl && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {isExternalPublicDownload ? (
                    <a
                      href={publicDownloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-3 py-2 font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Tải Loader / Tài nguyên công khai</span>
                    </a>
                  ) : (
                    <Link
                      href={publicDownloadUrl}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-3 py-2 font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Tải Loader / Tài nguyên công khai</span>
                    </Link>
                  )}

                  <Link
                    href="/support"
                    className="inline-flex min-h-9 items-center gap-1 text-[11px] font-medium text-[var(--accent-text)] hover:underline"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Cần hỗ trợ?</span>
                  </Link>
                </div>
              )}
            </div>
          )}

          {isFreeMode ? (
            <div className="vault-card space-y-4 rounded-2xl border border-emerald-500/25 bg-[var(--bg-secondary)] p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-400">Chi phí truy cập</p>
                  <div className="mt-1 flex items-baseline gap-2.5">
                    <span className="font-mono text-2xl font-bold tracking-wide text-emerald-300">
                      MIỄN PHÍ
                    </span>
                    <span className="text-xs text-slate-400">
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
                freeInstruction={product.free_instruction}
              />
            </div>
          ) : (
            <div className="vault-card commercial-card-glow space-y-4 rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)] p-5">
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
                <div className="flex items-start gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3 text-xs text-cyan-200">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" aria-hidden="true" />
                  <span>
                    {product.sla_label ||
                      `Cam kết hoàn thành trong ${product.sla_hours} giờ — quá hạn bạn có thể bấm Tự hủy & Hoàn ví 100%.`}
                  </span>
                </div>
              )}

              {ctx && (
                <div className="vault-surface flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3.5 py-2.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-300">
                    <Wallet className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                    Số dư ví hiện tại:
                  </span>
                  <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                    {ctx.profile.balance.toLocaleString("vi-VN")} ₫
                  </span>
                </div>
              )}

              {publicCoupons.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/10 px-3 py-2 text-[11px] text-[var(--accent-text)]">
                  <TicketPercent className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>Mã giảm giá khả dụng:</span>
                  {publicCoupons.slice(0, 3).map((coupon) => (
                    <span
                      key={coupon.id}
                      className="vault-surface rounded border border-[var(--accent-primary)]/40 bg-[var(--bg-primary)] px-1.5 py-0.5 font-mono font-semibold text-white"
                    >
                      {coupon.code}
                    </span>
                  ))}
                  <span className="text-slate-400">(Áp dụng 1 chạm khi bấm Mua ngay)</span>
                </div>
              )}

              {isUpdating && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                  <span>
                    Mod đang trong đợt cập nhật phiên bản mới. Thời gian nhận key hoặc dùng Loader có thể chậm hơn bình thường.
                  </span>
                </div>
              )}

              {isMaintenance && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
                  <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                  <span>
                    Sản phẩm đang tạm khóa thanh toán để bảo trì kỹ thuật. Nếu cần hỗ trợ khẩn, vui lòng liên hệ{" "}
                    <Link href="/support" className="font-semibold underline hover:text-white">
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
                      className="flex min-h-11 w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-semibold text-zinc-400"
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
                      <div className="vault-surface flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-3 text-xs text-zinc-300">
                        <span className="inline-flex items-center gap-1.5">
                          <BellPlus
                            className="h-4 w-4 shrink-0 text-[var(--accent-text)]"
                            aria-hidden="true"
                          />
                          <span>Lưu sản phẩm để kiểm tra nhanh ngay khi nạp thêm kho:</span>
                        </span>
                        <SaveProductButton
                          variant="pill"
                          product={{
                            id: product.id,
                            slug: product.slug,
                            name: product.name,
                            price: effectiveBasePrice,
                            product_mode: productMode,
                            badge_text: product.badge_text,
                          }}
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <>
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
                className="vault-surface flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[var(--bg-primary)]/85 px-3.5 py-2.5 text-[11px] text-zinc-300"
              >
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-300">
                  <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {isServiceMode
                      ? "Cam kết tiến độ SLA"
                      : isManualMode
                        ? "Đối soát & bàn giao hóa đơn"
                        : "Giao tự động 24/7 (<1s)"}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-zinc-200">
                  <ShieldCheck
                    className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]"
                    aria-hidden="true"
                  />
                  <span>Bảo hành 1-đổi-1 / Hoàn ví</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-cyan-200">
                  <Wallet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>VietQR / Ví 0% phụ phí</span>
                </span>
              </div>

              <ul className="space-y-1.5 border-t border-white/10 pt-3 text-xs text-slate-400">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                  <span>
                    {isServiceMode
                      ? product.sla_hours
                        ? "Đơn dịch vụ cam kết SLA: nếu quá thời hạn cam kết, bạn có thể bấm Tự hủy & Hoàn ví 100%."
                        : "Đơn hàng chờ Admin xử lý thủ công sau khi trừ ví, bàn giao trực tiếp vào hóa đơn."
                      : isManualMode
                        ? "Đơn hàng ở trạng thái Chờ Admin duyệt sau khi trừ ví, cấp mã trực tiếp vào hóa đơn."
                        : isPreorderReady
                          ? "Đơn đặt trước (Pre-order) đang giữ suất: Admin sẽ nạp kho và bàn giao trực tiếp vào hóa đơn."
                          : "Giao key tự động ngay vào hóa đơn sau khi thanh toán."}
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>
                    {isServiceMode || isManualMode || isPreorderReady
                      ? "Hoàn tiền 100% về ví nếu hết suất hoặc không thể xử lý đơn."
                      : "Hỗ trợ hoàn tiền vào ví nếu key lỗi kỹ thuật theo chính sách."}
                  </span>
                </li>
              </ul>
            </div>
          )}
        </div>
      </div>

      <section
        aria-labelledby="product-specs-heading"
        data-testid="product-specs-matrix"
        className="vault-card rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)] p-5 sm:p-6"
      >
        <div className="mb-4 flex items-center gap-2.5 border-b border-white/10 pb-3">
          <Cpu
            className="h-5 w-5 shrink-0 text-[var(--accent-text)]"
            aria-hidden="true"
          />
          <h2
            id="product-specs-heading"
            className="text-lg font-bold text-[var(--text-primary)]"
          >
            Thông số kỹ thuật &amp; Tương thích
          </h2>
        </div>

        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="vault-surface rounded-xl border border-white/[0.08] bg-[var(--bg-primary)] p-3.5 text-xs">
            <dt className="text-zinc-400">Hình thức bàn giao</dt>
            <dd className="mt-1 font-semibold text-zinc-100">
              {buyerSpecs.keyType}
            </dd>
          </div>
          <div className="vault-surface rounded-xl border border-white/[0.08] bg-[var(--bg-primary)] p-3.5 text-xs">
            <dt className="text-zinc-400">Thời hạn gói</dt>
            <dd className="mt-1 font-semibold text-zinc-100">
              {buyerSpecs.durationLabel}
            </dd>
          </div>
          <div className="vault-surface rounded-xl border border-white/[0.08] bg-[var(--bg-primary)] p-3.5 text-xs">
            <dt className="text-zinc-400">Giới hạn thiết bị</dt>
            <dd className="mt-1 font-semibold text-zinc-100">
              {buyerSpecs.deviceLimit}
            </dd>
          </div>
          <div className="vault-surface rounded-xl border border-white/[0.08] bg-[var(--bg-primary)] p-3.5 text-xs">
            <dt className="text-zinc-400">Hệ điều hành / Tương thích</dt>
            <dd className="mt-1 font-semibold text-cyan-200">
              {buyerSpecs.compatibility}
            </dd>
          </div>
          <div className="vault-surface rounded-xl border border-white/[0.08] bg-[var(--bg-primary)] p-3.5 text-xs">
            <dt className="text-zinc-400">Thời gian nhận hàng</dt>
            <dd className="mt-1 font-semibold text-zinc-100">
              {buyerSpecs.deliveryTime}
            </dd>
          </div>
          <div className="vault-surface rounded-xl border border-white/[0.08] bg-[var(--bg-primary)] p-3.5 text-xs">
            <dt className="text-zinc-400">Chính sách bảo hành</dt>
            <dd className="mt-1 font-semibold text-emerald-300">
              {buyerSpecs.warrantyTerms}
            </dd>
          </div>
          <div className="vault-surface rounded-xl border border-white/[0.08] bg-[var(--bg-primary)] p-3.5 text-xs sm:col-span-2 lg:col-span-3">
            <dt className="text-zinc-400">Phương thức kích hoạt &amp; sử dụng</dt>
            <dd className="mt-1 font-medium leading-relaxed text-zinc-200">
              {buyerSpecs.activationMethod}
            </dd>
          </div>
        </dl>
      </section>

      <section
        aria-labelledby="product-description-heading"
        className="vault-card rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)] p-5 sm:p-6"
      >
        <h2
          id="product-description-heading"
          className="mb-4 border-b border-white/10 pb-3 text-lg font-bold text-[var(--text-primary)]"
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
            className="vault-card space-y-4 rounded-2xl border border-[var(--border-subtle,rgba(255,255,255,0.1))] bg-[var(--bg-secondary)] p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <h2
                  id="reviews-heading"
                  className="text-lg font-bold text-[var(--text-primary)]"
                >
                  Đánh giá công khai
                </h2>
                <p className="text-xs text-slate-400">
                  Chức năng gửi đánh giá chỉ dành cho các đơn hàng có thanh toán.
                </p>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3.5 py-2">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden="true" />
                <span className="font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
                  {(
                    publicReviews.reduce((sum, r) => sum + r.rating, 0) /
                    publicReviews.length
                  ).toFixed(1)}
                </span>
                <span className="text-xs text-slate-400 tabular-nums">
                  ({publicReviews.length} đánh giá)
                </span>
              </div>
            </div>

            <ul className="space-y-3">
              {publicReviews.map((review) => (
                <li
                  key={review.id}
                  className="vault-surface rounded-xl border border-white/10 bg-[var(--bg-primary)]/80 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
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
                                : "text-slate-700"
                            }`}
                            aria-hidden="true"
                          />
                        ))}
                      </div>
                    </div>

                    <time
                      dateTime={review.created_at}
                      className="font-mono text-[11px] text-zinc-400"
                    >
                      {new Intl.DateTimeFormat("vi-VN", {
                        dateStyle: "medium",
                        timeZone: "Asia/Ho_Chi_Minh",
                      }).format(new Date(review.created_at))}
                    </time>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-300">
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
          className="space-y-4 border-t border-white/10 pt-8"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2
                id="related-products-heading"
                className="text-lg font-bold text-[var(--text-primary)]"
              >
                Sản phẩm gợi ý khác
              </h2>
              <p className="text-xs text-zinc-400">
                Các gói liên quan cùng danh mục hoặc được quan tâm nhiều.
              </p>
            </div>
            <Link
              href={
                category
                  ? `/store?category=${encodeURIComponent(category.slug)}`
                  : "/store"
              }
              className="text-xs font-medium text-[var(--accent-primary)] hover:underline"
            >
              Xem thêm
            </Link>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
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
