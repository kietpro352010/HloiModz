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
  Lock,
  ShieldCheck,
  ShoppingBag,
  Star,
  Swords,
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
  getProductCardHighlightSpecs,
  getRemainingStockLimit,
  isFixedAutoProduct,
  isSafeProductImageUrl,
  parseProductSpecs,
  resolveConfiguredProductSpecs,
} from "@/lib/utils/product-media";
import { isSensitiveServiceField } from "@/lib/validation/service-inputs";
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
import {
  CopyAccountCodePill,
  CopyProductLinkButton,
} from "@/components/store/SaveProductButton";
import { getOptionalAuthContextFast } from "@/lib/auth/optional-auth";
import { getProductDetailBySlug } from "@/lib/catalog/store-catalog";
import {
  extractExplicitGameServiceType,
  GAME_SERVICE_TYPE_META,
} from "@/lib/game/presets";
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
  const gameServiceType =
    extractExplicitGameServiceType(product.product_specs) ?? "other";
  const gameServiceMeta = GAME_SERVICE_TYPE_META[gameServiceType];
  const accountCode = parsedSpecs.account_code?.trim() || null;
  const servicePrerequisite = parsedSpecs.service_prerequisite?.trim() || null;
  const isSelectedAcc = gameServiceType === "account";
  const isRandomAcc = gameServiceType === "account_random";
  const isAccProduct = isSelectedAcc || isRandomAcc;
  const isItemProduct = gameServiceType === "item";
  const isBoostingProduct = gameServiceType === "boosting";
  const explicitWarranty =
    product.warranty_label?.trim() || parsedSpecs.warranty_terms?.trim() || "";
  const previewVideoUrl = parsedSpecs.preview_video_url ?? null;
  const configuredSpecs = resolveConfiguredProductSpecs(product);
  const galleryHighlightSpecs = getProductCardHighlightSpecs(product, 3);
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
    <div className="space-y-4 sm:space-y-10">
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

      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
        <div className="min-w-0 flex-1 overflow-x-auto [&_ol]:flex-nowrap [&_ol]:whitespace-nowrap">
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
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <CopyProductLinkButton productName={product.name} />
        </div>
      </div>

      <div className="vault-card rounded-2xl border border-slate-200/90 bg-white p-3 sm:p-7">
      <div className="grid gap-3.5 sm:gap-8 lg:grid-cols-12">
        <div className="lg:col-span-5 lg:sticky lg:top-24 lg:self-start">
          <ProductGallery
            productName={product.name}
            gallery={gallery}
            previewVideoUrl={previewVideoUrl}
            slug={product.slug}
            categoryName={category?.name ?? null}
            gameServiceType={gameServiceType}
            variantLabel={product.variant_label?.trim() || null}
            slaLabel={product.sla_label?.trim() || null}
            badgeText={product.badge_text?.trim() || null}
            highlightSpecs={galleryHighlightSpecs}
            packageCount={variantSiblings.length}
            displayPrice={isFreeMode ? 0 : effectiveBasePrice}
          />
        </div>

        <div className="space-y-3 sm:space-y-5 lg:col-span-7">
          <div className="space-y-2 sm:space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {accountCode && <CopyAccountCodePill code={accountCode} />}
              {!isFreeMode && gameServiceType !== "other" && (
                <span
                  data-testid="pdp-game-service-badge"
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    isBoostingProduct
                      ? "border-sky-200 bg-sky-50 text-sky-700"
                      : isItemProduct
                        ? "border-blue-200 bg-blue-50 text-[var(--accent-primary)]"
                        : "border-emerald-200 bg-emerald-50 text-emerald-700"
                  }`}
                >
                  {isBoostingProduct ? (
                    <Swords className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : isItemProduct ? (
                    <Gift className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{gameServiceMeta.label}</span>
                </span>
              )}
              {product.badge_text && gallery.length > 0 && (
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
                    ? isAccProduct
                      ? isFixedAuto
                        ? finiteStock !== null
                          ? `Sẵn ${finiteStock} acc · Giao 24/7`
                          : "Sẵn acc · Giao tự động 24/7"
                        : `Còn ${product.available_keys} acc`
                      : isFixedAuto
                        ? finiteStock !== null
                          ? `Giao tự động · Còn ${finiteStock} suất`
                          : "Giao tự động tức thì"
                        : `Còn hàng (${product.available_keys} sản phẩm)`
                    : product.is_on_sale
                      ? isSelectedAcc
                        ? "Đã bán"
                        : "Tạm hết hàng"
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
                  ? "Gói miễn phí, không cần đăng nhập."
                  : isBoostingProduct
                    ? "Gói cày thuê an toàn: nhập thông tin bảo mật, theo dõi tiến độ trực tiếp và nhận ảnh chụp bàn giao."
                    : isItemProduct
                      ? "Gift vật phẩm / Gamepass trực tiếp qua Username hoặc Game ID (UID) — không yêu cầu mật khẩu."
                      : isAccProduct
                        ? "Thanh toán bằng số dư ví để nhận TK | MK tự động 24/7 ngay trong mục Đơn hàng."
                        : isServiceMode || isManualMode
                          ? "Điền thông tin cần thiết khi đặt, shop sẽ kiểm tra và gửi kết quả trực tiếp vào đơn hàng."
                          : isPreorderReady
                            ? "Đặt trước giữ suất — shop sẽ ưu tiên giao ngay khi có hàng."
                            : "Thanh toán bằng số dư ví và nhận ngay trong mục Đơn hàng.")}
            </p>

            {/* Contextual Game Safety & Prerequisite Callout */}
            {!isFreeMode && gameServiceType !== "other" && (
              <div
                data-testid="pdp-game-safety-callout"
                className={`rounded-xl border p-3 text-xs leading-relaxed sm:p-3.5 ${
                  isBoostingProduct
                    ? "border-sky-200 bg-sky-50/80 text-sky-900 dark:border-sky-500/35 dark:bg-sky-500/10 dark:text-sky-100"
                    : isItemProduct
                      ? "border-blue-200 bg-blue-50/80 text-slate-800 dark:border-blue-500/35 dark:bg-blue-500/10 dark:text-slate-100"
                      : "border-emerald-200 bg-emerald-50/80 text-emerald-950 dark:border-emerald-500/35 dark:bg-emerald-500/10 dark:text-emerald-100"
                }`}
              >
                {isBoostingProduct ? (
                  <div className="space-y-1.5">
                    <p className="inline-flex items-center gap-1.5 font-bold text-sky-800 dark:text-sky-200">
                      <Swords className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Lưu ý an toàn khi đặt Cày thuê</span>
                    </p>
                    {servicePrerequisite && (
                      <p className="font-semibold text-slate-900 dark:text-white">
                        Điều kiện tiên quyết: {servicePrerequisite}
                      </p>
                    )}
                    <ul className="list-disc space-y-0.5 pl-4 text-[11.5px] opacity-95">
                      <li>
                        Nếu tài khoản bật 2FA, hãy điền thêm <strong>Mã dự phòng (Backup Code)</strong> — trường nhập được che bảo mật và không lưu tạm trên trình duyệt.
                      </li>
                      <li>
                        <strong>Không đăng nhập game</strong> trong lúc trạng thái đơn đang là <strong>Đang cày</strong> để tránh văng phiên và chậm tiến độ.
                      </li>
                    </ul>
                  </div>
                ) : isItemProduct ? (
                  <div className="space-y-1">
                    <p className="inline-flex items-center gap-1.5 font-bold text-[var(--accent-primary)]">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Chỉ cần Username / UID — KHÔNG yêu cầu mật khẩu</span>
                    </p>
                    {servicePrerequisite && (
                      <p className="font-semibold text-slate-900 dark:text-white">
                        Điều kiện nhận vật phẩm: {servicePrerequisite}
                      </p>
                    )}
                    <p className="text-[11.5px] opacity-90">
                      Vui lòng kiểm tra thật kỹ Tên nhân vật hoặc Game ID (UID) trước khi xác nhận để tránh gửi nhầm tài khoản.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="inline-flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-200">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {isRandomAcc
                          ? "Acc Random trả TK | MK tức thì 24/7"
                          : "Acc tự chọn trả TK | MK tự động 24/7"}
                      </span>
                    </p>
                    <p className="text-[11.5px] opacity-95">
                      Sau khi đăng nhập thành công, hãy <strong>đổi mật khẩu, gắn Email/SĐT chính chủ và bật 2FA ngay</strong> để đảm bảo an toàn tài khoản.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Instant 3-tile factual summary */}
            <dl
              data-testid="pdp-clarity-summary"
              className="grid grid-cols-3 gap-1.5 pt-0.5 sm:gap-2.5 sm:pt-1"
            >
              <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/80 p-2 text-[10.5px] sm:p-3 sm:text-xs">
                <dt className="flex items-center gap-1 text-[10px] font-medium text-slate-500 sm:gap-1.5 sm:text-[11px]">
                  {isFreeMode ? (
                    <Gift className="h-3 w-3 shrink-0 text-emerald-600 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  ) : isServiceMode || isManualMode ? (
                    <ClipboardCheck className="h-3 w-3 shrink-0 text-[var(--accent-primary)] sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  ) : isPreorderReady ? (
                    <Clock className="h-3 w-3 shrink-0 text-amber-600 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  ) : (
                    <Zap className="h-3 w-3 shrink-0 text-emerald-600 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  )}
                  <span className="truncate sm:hidden">Cách nhận</span>
                  <span className="hidden truncate sm:inline">Cách nhận hàng</span>
                </dt>
                <dd className="mt-0.5 truncate font-bold text-slate-900 sm:mt-1">
                  {isFreeLink
                    ? "Vượt link"
                    : isFreeDirect
                      ? "Nhận trực tiếp"
                      : isBoostingProduct
                        ? "Cày thuê"
                        : isItemProduct
                          ? "Gift qua UID"
                          : isAccProduct
                            ? "Trả TK|MK < 1s"
                            : isServiceMode || isManualMode
                              ? "Xử lý thủ công"
                              : isPreorderReady
                                ? "Đặt trước"
                                : "Giao tự động"}
                </dd>
                <p className="mt-0.5 hidden text-[11px] text-slate-500 sm:block">
                  {isFreeMode
                    ? "Không cần đăng nhập"
                    : isServiceMode || isManualMode
                      ? product.sla_label || "Shop xử lý & gửi vào đơn"
                      : "Nhận ngay trong mục Đơn hàng"}
                </p>
              </div>

              <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/80 p-2 text-[10.5px] sm:p-3 sm:text-xs">
                <dt className="flex items-center gap-1 text-[10px] font-medium text-slate-500 sm:gap-1.5 sm:text-[11px]">
                  <KeyRound className="h-3 w-3 shrink-0 text-[var(--accent-primary)] sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  <span className="truncate">Tình trạng kho</span>
                </dt>
                <dd className="mt-0.5 truncate font-bold text-slate-900 tabular-nums sm:mt-1">
                  {isMaintenance
                    ? "Đang bảo trì"
                    : !product.is_on_sale
                      ? "Tạm ngưng"
                      : isFreeMode
                        ? "Mở miễn phí"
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
                                  : "Sẵn hàng"
                                : `Còn ${product.available_keys} SP`}
                </dd>
                <p className="mt-0.5 hidden text-[11px] text-slate-500 sm:block">
                  {product.sold_count > 0
                    ? `Đã giao ${product.sold_count.toLocaleString("vi-VN")} lượt`
                    : "Cập nhật theo kho thực tế"}
                </p>
              </div>

              <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/80 p-2 text-[10.5px] sm:p-3 sm:text-xs">
                <dt className="flex items-center gap-1 text-[10px] font-medium text-slate-500 sm:gap-1.5 sm:text-[11px]">
                  {explicitWarranty && !isFreeMode ? (
                    <ShieldCheck className="h-3 w-3 shrink-0 text-emerald-600 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  ) : (
                    <Wallet className="h-3 w-3 shrink-0 text-[var(--accent-primary)] sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  )}
                  <span className="truncate">{explicitWarranty && !isFreeMode ? "Bảo hành" : "Thanh toán"}</span>
                </dt>
                <dd className="mt-0.5 truncate font-bold text-slate-900 sm:mt-1">
                  {isFreeMode
                    ? "Miễn phí"
                    : explicitWarranty || "Qua số dư Ví"}
                </dd>
                <p className="mt-0.5 hidden text-[11px] text-slate-500 sm:block">
                  {isFreeMode
                    ? "Cần hỏi thêm? Nhắn mục Hỗ trợ"
                    : explicitWarranty
                      ? "Thanh toán bằng số dư Ví"
                      : "Nạp VietQR hoặc thẻ cào"}
                </p>
              </div>
            </dl>
          </div>

          {variantSiblings.length > 1 && (
            <div
              data-testid="pdp-variant-selector"
              className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 sm:space-y-2.5 sm:p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 sm:text-xs">
                  {isBoostingProduct || isItemProduct
                    ? "Chọn gói dịch vụ"
                    : "Chọn gói / Thời hạn"}
                </p>
                <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums">
                  {variantSiblings.length} gói
                  {siblingEffectivePrices.length > 0 &&
                  Math.min(...siblingEffectivePrices) > 0
                    ? ` · Từ ${Math.min(...siblingEffectivePrices).toLocaleString("vi-VN")} ₫`
                    : ""}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:gap-2.5">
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
                      className={`relative flex flex-col items-start justify-between gap-1 overflow-hidden rounded-xl border px-2.5 py-2 text-xs transition sm:flex-row sm:items-center sm:gap-2 sm:px-3.5 sm:py-2.5 ${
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
                      <span className="flex min-w-0 items-start gap-1.5 pr-4">
                        <span className="line-clamp-2 font-semibold leading-snug">
                          {label}
                        </span>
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
                      <span>Tải tệp / Hướng dẫn</span>
                    </a>
                  ) : (
                    <Link
                      href={publicDownloadUrl}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 font-semibold text-sky-700 transition hover:bg-sky-100"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Tải tệp / Hướng dẫn</span>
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
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 sm:space-y-4 sm:p-5">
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
                      `Thời gian xử lý dự kiến trong ${product.sla_hours} giờ — nếu quá giờ bạn có thể hủy đơn để hoàn tiền về ví.`}
                  </span>
                </div>
              )}

              {serviceFields.length > 0 && (
                <div
                  data-testid="pdp-required-fields-preview"
                  className="space-y-2 rounded-xl border border-blue-200/80 bg-blue-50/50 p-3 text-xs dark:border-blue-500/30 dark:bg-blue-500/10"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <p className="font-semibold text-slate-800 dark:text-slate-100">
                      Chuẩn bị sẵn {serviceFields.length} thông tin khi đặt:
                    </p>
                    {serviceFields.some((f) =>
                      isSensitiveServiceField(f.id, f.label)
                    ) && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:border-sky-500/35 dark:bg-[#111A2E] dark:text-sky-300">
                        <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                        <span>Che bảo mật · Không lưu trình duyệt</span>
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {serviceFields.map((field) => {
                      const sensitive = isSensitiveServiceField(
                        field.id,
                        field.label
                      );
                      return (
                        <span
                          key={field.id}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                            sensitive
                              ? "border-sky-200 bg-sky-50/90 text-sky-800 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-200"
                              : "border-blue-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-[#161F33] dark:text-slate-200"
                          }`}
                        >
                          {sensitive && (
                            <Lock
                              className="h-2.5 w-2.5 shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span>{field.label}</span>
                          {field.required !== false && (
                            <span
                              className="text-rose-600"
                              aria-hidden="true"
                            >
                              *
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                  {isBoostingProduct && (
                    <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      Cày thủ công 100% · Hỗ trợ gộp nhiều gói vào Giỏ hàng và điền tài khoản Roblox 1 lần duy nhất.
                    </p>
                  )}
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
                            : isSelectedAcc
                              ? "Acc này đã bán"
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
                          <span>
                            {isSelectedAcc
                              ? "Acc mã này đã có người mua. Xem thêm các Acc tương tự đang còn kho?"
                              : "Cần đặt trước hoặc hỏi lịch nạp kho tiếp theo?"}
                          </span>
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isSelectedAcc && (
                            <Link
                              href={
                                category
                                  ? `/store?category=${encodeURIComponent(category.slug)}&service=acc`
                                  : "/store?service=acc"
                              }
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[var(--accent-solid)] px-3.5 text-xs font-semibold text-white transition hover:brightness-110"
                            >
                              <span>Xem Acc tương tự</span>
                              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                          )}
                          <Link
                            href="/support"
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-[var(--accent-primary)]"
                          >
                            <span>Liên hệ hỗ trợ</span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </div>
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
                      gameServiceType={gameServiceType}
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
                        gameServiceType={gameServiceType}
                        variantLabel={product.variant_label?.trim() || null}
                        servicePrerequisite={servicePrerequisite}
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
                          gameServiceType,
                          accountCode,
                          variantLabel: product.variant_label?.trim() || null,
                          servicePrerequisite,
                        }}
                      />
                    </div>
                  </>
                )}
              </div>

              <div
                data-testid="pdp-cta-trust-strip"
                className={`grid gap-2 rounded-xl border border-slate-200 bg-white p-3 text-[11px] ${
                  explicitWarranty ? "sm:grid-cols-3" : "sm:grid-cols-2"
                }`}
              >
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                  <KeyRound className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                  <span>
                    {isServiceMode || isManualMode
                      ? "Shop kiểm tra & gửi vào đơn"
                      : "Giao tự động 24/7"}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-sky-700">
                  <Wallet className="h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden="true" />
                  <span>Thanh toán Ví · Nạp VietQR nhanh</span>
                </span>
                {explicitWarranty && (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                    <ShieldCheck
                      className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]"
                      aria-hidden="true"
                    />
                    <span className="truncate">{explicitWarranty}</span>
                  </span>
                )}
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
        className="vault-card rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-6"
      >
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 sm:mb-3.5 sm:pb-3">
          <h2
            id="pdp-steps-heading"
            className="text-base font-bold text-slate-900 sm:text-lg"
          >
            {isFreeMode
              ? "Cách nhận gói miễn phí"
              : gameServiceType === "boosting"
                ? "Quy trình đặt & bàn giao Cày thuê"
                : gameServiceType === "item"
                  ? "Quy trình Gift Vật phẩm Ingame"
                  : isAccProduct
                    ? "Quy trình mua & nhận Acc tự động"
                    : isServiceMode || isManualMode
                      ? "Cách đặt & nhận hàng thủ công"
                      : "Cách mua & nhận hàng tự động"}
          </h2>
          <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent-primary)]">
            {isFreeMode
              ? "Miễn phí"
              : gameServiceType === "boosting"
                ? "Cày tay · Có ảnh bàn giao"
                : gameServiceType === "item"
                  ? "Gift qua UID"
                  : isAccProduct
                    ? "Trả TK|MK < 1s"
                    : isServiceMode || isManualMode
                      ? "Shop xử lý"
                      : "Giao tự động"}
          </span>
        </div>

        <ol className="grid gap-2 sm:grid-cols-3 sm:gap-3">
          {(isFreeMode
            ? [
                {
                  step: "01",
                  title: "Không cần đăng nhập",
                  desc: "Bạn có thể nhận trực tiếp ngay trên trang này mà không cần nạp tiền.",
                },
                {
                  step: "02",
                  title: isFreeLink ? "Mở link nhận hàng" : "Sao chép mã trực tiếp",
                  desc: isFreeLink
                    ? "Bấm nút Vượt link ở trên để mở trang tải / nhận mã."
                    : "Bấm sao chép nội dung hiển thị ngay ở khung trên.",
                },
                {
                  step: "03",
                  title: "Dùng theo hướng dẫn",
                  desc: "Làm theo hướng dẫn đi kèm; cần hỏi thêm thì nhắn mục Hỗ trợ.",
                },
              ]
            : gameServiceType === "boosting"
              ? [
                  {
                    step: "01",
                    title: "Điền TK, MK & Mã 2FA",
                    desc: "Điền đúng thông tin acc & Mã dự phòng (Backup Code) nếu có — ô nhập được che bảo mật.",
                  },
                  {
                    step: "02",
                    title: "Thợ cày thực hiện",
                    desc: "Không đăng nhập game trong lúc đơn ở trạng thái Đang cày để tránh văng phiên.",
                  },
                  {
                    step: "03",
                    title: "Nhận ảnh & đổi mật khẩu",
                    desc: "Xem ảnh bàn giao kết quả tại mục Đơn hàng, kiểm tra acc và đổi mật khẩu lại.",
                  },
                ]
              : gameServiceType === "item"
                ? [
                    {
                      step: "01",
                      title: "Nhập Username / UID",
                      desc: "Điền chính xác Tên nhân vật hoặc Game ID (UID) — tuyệt đối không cần mật khẩu.",
                    },
                    {
                      step: "02",
                      title: "Shop tiến hành Gift",
                      desc: "Shop kiểm tra đơn và tặng vật phẩm / Gamepass trực tiếp vào tài khoản game của bạn.",
                    },
                    {
                      step: "03",
                      title: "Kiểm tra & nhận đồ",
                      desc: "Hoàn tất sẽ báo ngay tại mục Đơn hàng kèm ảnh xác nhận bàn giao.",
                    },
                  ]
                : isAccProduct
                  ? [
                      {
                        step: "01",
                        title: "Nạp ví VietQR / Thẻ cào",
                        desc: "Nạp đủ số dư vào ví trong vài giây bằng VietQR tự động hoặc thẻ cào.",
                      },
                      {
                        step: "02",
                        title: "Nhận TK | MK tự động < 1s",
                        desc: "Thanh toán xong hệ thống trả ngay Tài khoản | Mật khẩu tại mục Đơn hàng.",
                      },
                      {
                        step: "03",
                        title: "Đổi mật khẩu & bật 2FA",
                        desc: "Quay video khi đăng nhập kiểm tra acc, sau đó đổi mật khẩu & gắn bảo mật chính chủ ngay.",
                      },
                    ]
                  : isServiceMode || isManualMode
                    ? [
                        {
                          step: "01",
                          title: "Nạp ví & điền thông tin",
                          desc:
                            serviceFields.length > 0
                              ? `Nạp đủ tiền vào ví rồi điền ${serviceFields.length} mục thông tin khi bấm Mua ngay.`
                              : "Nạp đủ tiền vào ví rồi bấm Mua ngay để tạo đơn.",
                        },
                        {
                          step: "02",
                          title: "Shop kiểm tra & xử lý",
                          desc: "Shop nhận đơn và thực hiện theo đúng thông tin bạn đã gửi.",
                        },
                        {
                          step: "03",
                          title: "Nhận hàng trong mục Đơn hàng",
                          desc: "Kết quả sẽ được cập nhật trực tiếp vào đơn hàng của bạn.",
                        },
                      ]
                    : [
                        {
                          step: "01",
                          title: "Nạp tiền vào ví",
                          desc: "Quét mã VietQR hoặc nạp thẻ cào tại mục Ví để có số dư.",
                        },
                        {
                          step: "02",
                          title: "Chọn số lượng & thanh toán",
                          desc: "Chọn gói hoặc số lượng cần mua rồi bấm Mua ngay bằng số dư ví.",
                        },
                        {
                          step: "03",
                          title: "Nhận ngay trong mục Đơn hàng",
                          desc: "Hàng xuất thẳng vào mục Đơn hàng, lưu sẵn trong tài khoản để xem lại bất cứ lúc nào.",
                        },
                      ]
          ).map((item) => (
            <li
              key={item.step}
              className="flex items-start gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/75 p-2.5 text-xs sm:block sm:p-3.5"
            >
              <span className="inline-flex shrink-0 rounded-md border border-blue-200 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-primary)]">
                BƯỚC {item.step}
              </span>
              <div className="min-w-0 sm:mt-2">
                <p className="font-bold text-slate-900">{item.title}</p>
                <p className="mt-0.5 leading-snug text-slate-600 sm:mt-1 sm:leading-relaxed">{item.desc}</p>
              </div>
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
              {isAccProduct
                ? "Thông số tài khoản"
                : gameServiceType === "item" || gameServiceType === "boosting"
                  ? "Chi tiết gói dịch vụ"
                  : "Thông số sản phẩm"}
            </h2>
          </div>

          <dl className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3">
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
                                : "text-slate-300 dark:text-slate-600"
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
          isSoldAccount={isSelectedAcc && !isMaintenance && product.is_on_sale}
          similarHref={
            category
              ? `/store?category=${encodeURIComponent(category.slug)}&service=acc`
              : "/store?service=acc"
          }
          ctaLabel={
            gameServiceType === "boosting"
              ? "Đặt cày"
              : gameServiceType === "item"
                ? "Mua vật phẩm"
                : isSelectedAcc
                  ? "Mua Acc ngay"
                  : isServiceMode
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
    <div className="mx-auto max-w-6xl px-3 pt-3 pb-24 sm:px-6 sm:py-10">
      <Suspense fallback={<PageSectionSkeleton />}>
        <ProductDetailContent paramsPromise={params} />
      </Suspense>
    </div>
  );
}
