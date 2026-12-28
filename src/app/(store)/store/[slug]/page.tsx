import {
  ArrowRight,
  ClipboardCheck,
  Clock,
  Database as DatabaseIcon,
  Gift,
  KeyRound,
  ShieldCheck,
  Sparkles,
  TicketPercent,
  Wallet,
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
import { BlindBagVisualPicker } from "@/components/store/BlindBagVisualPicker";
import { ProductDetailPriceHeader } from "@/components/store/FlashSaleCountdown";
import { FreeProductClaimBox } from "@/components/store/FreeProductClaimBox";
import { RaceV4VisualBuilder } from "@/components/store/RaceV4VisualBuilder";
import { Robux120hVisualCalculator } from "@/components/store/Robux120hVisualCalculator";
import { ShopVisualConfigurator } from "@/components/store/ShopVisualConfigurator";
import { RANDOM_ACC_SLUGS } from "@/lib/game/blind-bag";
import {
  RACE_V4_BUILDER_SLUGS,
  type GearTargetChoice,
  type RaceId,
} from "@/lib/game/race-v4-builder";
import { resolveVisualConfiguratorKind } from "@/lib/game/visual-configurators";
import { extractRobux120hTargetFromProduct } from "@/lib/roblox/gamepass";
import {
  PdpReactiveBreadcrumbName,
  PdpReactiveBuySwitch,
  PdpReactiveClarityValue,
  PdpReactiveCopyLinkButton,
  PdpReactiveDescriptionBody,
  PdpReactiveHeader,
  PdpReactiveOperationalAlerts,
  PdpReactiveRequiredFields,
  PdpReactiveSafetyAndNotes,
  PdpReactiveSlaBanner,
  PdpReactiveSpecsSection,
  PdpVariantProvider,
  type ResolvedPdpVariant,
} from "@/components/store/PdpVariantContext";
import { ProductBuyOptions } from "@/components/store/ProductBuyOptions";
import { ProductCard } from "@/components/store/ProductCard";
import { ProductDetailSectionNav } from "@/components/store/ProductDetailSectionNav";
import { ProductVariantPicker } from "@/components/store/ProductVariantPicker";
import {
  getProductCardHighlightSpecs,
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
  type OwnReviewSummary,
  type PublicReviewItem,
} from "@/components/store/ReviewSection";
import { getOptionalAuthContextFast } from "@/lib/auth/optional-auth";
import { formatAccountHandle } from "@/lib/auth/username";
import {
  getProductDetailBySlug,
  getPublicProductsBySlugs,
  type ProductVariantSibling,
} from "@/lib/catalog/store-catalog";
import { extractExplicitGameServiceType } from "@/lib/game/presets";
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

  if (ctx) {
    const authSupabase = await tryCreateClient();
    if (authSupabase) {
      const [ownReviewRes, ownOrderRes] = await Promise.all([
        authSupabase
          .from("reviews")
          .select("id, rating, comment, is_visible, created_at")
          .eq("product_id", product.id)
          .eq("user_id", ctx.userId)
          .maybeSingle(),
        !isFreeMode
          ? authSupabase
              .from("orders")
              .select("id")
              .eq("product_id", product.id)
              .eq("user_id", ctx.userId)
              .eq("status", "completed")
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle()
          : Promise.resolve({ data: null }),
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
  const accountCode = parsedSpecs.account_code?.trim() || null;
  const servicePrerequisite = parsedSpecs.service_prerequisite?.trim() || null;
  const isSelectedAcc = gameServiceType === "account";
  const isRandomAcc = gameServiceType === "account_random";
  const isAccProduct = isSelectedAcc || isRandomAcc;
  const visualConfiguratorKind = resolveVisualConfiguratorKind({
    variantGroup: product.variant_group,
    slug: product.slug,
    gameServiceType,
  });
  const [raceV4BuilderProducts, randomAccBuilderProducts] = await Promise.all([
    visualConfiguratorKind === "race_v4"
      ? getPublicProductsBySlugs(RACE_V4_BUILDER_SLUGS)
      : Promise.resolve([] as ProductPublic[]),
    visualConfiguratorKind === "blind_bag"
      ? getPublicProductsBySlugs(RANDOM_ACC_SLUGS)
      : Promise.resolve([] as ProductPublic[]),
  ]);
  const initialV4Race: RaceId =
    product.variant_group === "bf-draco-dojo" || product.slug.includes("draco")
      ? "draco"
      : product.slug.includes("dac-biet")
        ? "cyborg"
        : "shark";
  const initialV4Gear: GearTargetChoice = product.slug.includes("1-gear")
    ? "1_gear"
    : product.slug.includes("2-gear")
      ? "2_gear"
      : product.slug.includes("v1-v3") ||
          product.slug.includes("dojo") ||
          product.slug.includes("trung-rong") ||
          product.slug.includes("kiem-rong") ||
          product.slug.includes("sung-rong") ||
          product.slug === "bf-gat-can-a-z"
        ? "none"
        : "full_5";
  const initialV4NeedGatCan =
    product.slug === "bf-gat-can-a-z" ||
    product.slug === "bf-combo-gat-can-full-v4";
  const initialV4NeedV1ToV3 =
    product.slug.includes("v1-v3") || product.slug.includes("draco-v1");
  const hasInlineShopVisual =
    snapshot.variantSiblings.length > 1 &&
    visualConfiguratorKind !== null &&
    visualConfiguratorKind !== "race_v4" &&
    visualConfiguratorKind !== "robux_120h" &&
    visualConfiguratorKind !== "blind_bag";
  const hasRobux120hCalculator = Boolean(
    extractRobux120hTargetFromProduct({
      slug: product.slug,
      name: product.name,
      variantLabel: product.variant_label,
    })
  );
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

  const pdpCartItemPayload = !isFreeMode
    ? {
        productId: product.id,
        slug: product.slug,
        name: product.name,
        thumbnailUrl: product.thumbnail_url,
        productMode: (isServiceMode
          ? "service"
          : isManualMode
            ? "paid_manual"
            : "paid_auto") as "paid_auto" | "paid_manual" | "service",
        unitPrice: product.price,
        flashSalePrice: product.flash_sale_price,
        flashSaleEndsAt: product.flash_sale_ends_at,
        volumeTiers,
        serviceFields,
        slaHours: product.sla_hours,
        slaLabel: product.sla_label,
        allowPreorder,
        availableKeys: effectiveStock,
        autoDeliveryKind: (isFixedAuto ? "fixed" : "key_pool") as
          | "fixed"
          | "key_pool",
        hasFiniteStock: finiteStock !== null,
        gameServiceType,
        accountCode,
        variantLabel: product.variant_label?.trim() || null,
        servicePrerequisite,
      }
    : null;

  const buildShortDescriptionFallback = (opts: {
    free: boolean;
    svcType: typeof gameServiceType;
    serviceOrManual: boolean;
    preorder: boolean;
  }): string =>
    opts.free
      ? "Gói miễn phí, không cần đăng nhập."
      : opts.svcType === "boosting"
        ? "Gói cày thuê an toàn: nhập thông tin bảo mật, theo dõi tiến độ trực tiếp và nhận ảnh chụp bàn giao."
        : opts.svcType === "item"
          ? "Gift vật phẩm / Gamepass trực tiếp qua Username hoặc Game ID (UID) — không yêu cầu mật khẩu."
          : opts.svcType === "account" || opts.svcType === "account_random"
            ? "Thanh toán bằng số dư ví để nhận TK | MK tự động 24/7 ngay trong mục Đơn hàng."
            : opts.serviceOrManual
              ? "Điền thông tin cần thiết khi đặt, shop sẽ kiểm tra và gửi kết quả trực tiếp vào đơn hàng."
              : opts.preorder
                ? "Đặt trước giữ suất — shop sẽ ưu tiên giao ngay khi có hàng."
                : "Thanh toán bằng số dư ví và nhận ngay trong mục Đơn hàng.";

  const resolveSiblingVariant = (
    raw: ProductVariantSibling
  ): ResolvedPdpVariant => {
    if (raw.id === product.id) {
      const publicDownloadUrl = product.public_download_url;
      return {
        id: product.id,
        slug: product.slug,
        name: product.name,
        shortDescription:
          product.short_description ||
          buildShortDescriptionFallback({
            free: isFreeMode,
            svcType: gameServiceType,
            serviceOrManual: isServiceMode || isManualMode,
            preorder: isPreorderReady,
          }),
        badgeText: product.badge_text?.trim() || null,
        isDemo: Boolean(product.is_demo),
        productMode,
        operationalStatus: product.operational_status ?? "working",
        isOnSale: product.is_on_sale,
        isFree: isFreeMode,
        isFreeLink,
        isFreeDirect,
        isManualMode,
        isServiceMode,
        isMaintenance,
        isUpdating,
        isFixedAuto,
        finiteStock,
        availableKeys: product.available_keys,
        effectiveStock,
        allowPreorder,
        isPreorderReady,
        isAvailable,
        maxPurchasableQty,
        price: product.price,
        originalPrice: product.original_price,
        flashSalePrice: product.flash_sale_price,
        flashSaleEndsAt: product.flash_sale_ends_at,
        effectiveBasePrice,
        isFlashSaleActive: priceResolution.isFlashSaleActive,
        soldCount: product.sold_count,
        avgRating: Number(product.avg_rating ?? 0),
        reviewCount: product.review_count ?? 0,
        variantLabel: product.variant_label?.trim() || null,
        slaHours: product.sla_hours,
        slaLabel: product.sla_label ?? "",
        explicitWarranty,
        prePurchaseNote: product.pre_purchase_note ?? null,
        publicDownloadUrl: publicDownloadUrl ?? null,
        isExternalPublicDownload: Boolean(
          publicDownloadUrl &&
            (publicDownloadUrl.startsWith("https://") ||
              publicDownloadUrl.startsWith("http://"))
        ),
        gameServiceType,
        accountCode,
        servicePrerequisite,
        previewVideoUrl,
        gallery,
        highlightSpecs: galleryHighlightSpecs,
        configuredSpecs,
        volumeTiers,
        serviceFields,
        cartItem: pdpCartItemPayload,
        ctaLabel:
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
                    : "Mua ngay",
      };
    }

    const sibMode = raw.product_mode ?? "paid_auto";
    const sibOp = raw.operational_status ?? "working";
    const sibFreeLink = sibMode === "free_link";
    const sibFreeDirect = sibMode === "free_direct";
    const sibFree = sibFreeLink || sibFreeDirect;
    const sibManual = sibMode === "paid_manual";
    const sibService = sibMode === "service";
    const sibMaint = sibOp === "maintenance";
    const sibUpdating = sibOp === "updating";
    const sibOnSale = raw.is_on_sale !== false;
    const sibFixedAuto = isFixedAutoProduct(raw);
    const sibFinite = getRemainingStockLimit({
      product_mode: sibMode,
      stock_limit: raw.stock_limit ?? null,
      product_specs: raw.product_specs,
    });
    const sibEffStock = sibFinite !== null ? sibFinite : raw.available_keys;
    const sibAllowPreorder = !sibFixedAuto && raw.allow_preorder === true;
    const sibPreorderReady =
      sibMode === "paid_auto" &&
      !sibFixedAuto &&
      sibOnSale &&
      raw.available_keys < 1 &&
      sibAllowPreorder;
    const sibAvailable = sibMaint
      ? false
      : sibMode === "paid_auto"
        ? sibOnSale &&
          (sibFixedAuto
            ? sibFinite === null || sibFinite >= 1
            : raw.available_keys >= 1 || sibAllowPreorder)
        : sibOnSale && (sibFinite === null || sibFinite >= 1);
    const sibMaxQty =
      sibService || sibManual || sibFixedAuto
        ? sibFinite !== null
          ? Math.max(0, Math.min(sibFinite, MAX_PURCHASE_QUANTITY))
          : MAX_PURCHASE_QUANTITY
        : sibAllowPreorder
          ? MAX_PURCHASE_QUANTITY
          : Math.max(0, Math.min(raw.available_keys, MAX_PURCHASE_QUANTITY));
    const sibParsedSpecs = parseProductSpecs(raw.product_specs);
    const sibSvcType =
      extractExplicitGameServiceType(raw.product_specs) ?? gameServiceType;
    const sibAccountCode = sibParsedSpecs.account_code?.trim() || null;
    const sibPrereq = sibParsedSpecs.service_prerequisite?.trim() || null;
    const sibWarranty =
      raw.warranty_label?.trim() ||
      sibParsedSpecs.warranty_terms?.trim() ||
      "";
    const sibVolTiers = parseVolumeTiers(raw.volume_tiers);
    const sibSvcFields =
      raw.service_fields !== undefined
        ? parseServiceFields(raw.service_fields)
        : serviceFields;
    const sibPriceRes = resolveEffectiveUnitPriceClient(
      {
        price: raw.price,
        flash_sale_price: raw.flash_sale_price ?? null,
        flash_sale_ends_at: raw.flash_sale_ends_at ?? null,
        volume_tiers: [],
      },
      1
    );
    const sibGallery = parseGalleryUrls(
      raw.gallery_urls,
      raw.thumbnail_url ?? product.thumbnail_url
    ).slice(0, 8);
    const sibPublicUrl = raw.public_download_url ?? null;
    const sibSpecInput = {
      product_specs: raw.product_specs,
      version_label: "",
      sla_label: raw.sla_label ?? "",
      warranty_label: raw.warranty_label ?? "",
    };
    const sibConfiguredSpecs = resolveConfiguredProductSpecs(sibSpecInput);
    const sibHighlightSpecs = getProductCardHighlightSpecs(sibSpecInput, 3);
    const sibCartItem = !sibFree
      ? {
          productId: raw.id,
          slug: raw.slug,
          name: raw.name,
          thumbnailUrl: raw.thumbnail_url ?? product.thumbnail_url,
          productMode: (sibService
            ? "service"
            : sibManual
              ? "paid_manual"
              : "paid_auto") as "paid_auto" | "paid_manual" | "service",
          unitPrice: raw.price,
          flashSalePrice: raw.flash_sale_price ?? null,
          flashSaleEndsAt: raw.flash_sale_ends_at ?? null,
          volumeTiers: sibVolTiers,
          serviceFields: sibSvcFields,
          slaHours: raw.sla_hours ?? null,
          slaLabel: raw.sla_label ?? "",
          allowPreorder: sibAllowPreorder,
          availableKeys: sibEffStock,
          autoDeliveryKind: (sibFixedAuto ? "fixed" : "key_pool") as
            | "fixed"
            | "key_pool",
          hasFiniteStock: sibFinite !== null,
          gameServiceType: sibSvcType,
          accountCode: sibAccountCode,
          variantLabel: raw.variant_label?.trim() || null,
          servicePrerequisite: sibPrereq,
        }
      : null;

    return {
      id: raw.id,
      slug: raw.slug,
      name: raw.name,
      shortDescription:
        raw.short_description?.trim() ||
        buildShortDescriptionFallback({
          free: sibFree,
          svcType: sibSvcType,
          serviceOrManual: sibService || sibManual,
          preorder: sibPreorderReady,
        }),
      badgeText: raw.badge_text?.trim() || null,
      isDemo: Boolean(raw.is_demo),
      productMode: sibMode,
      operationalStatus: sibOp,
      isOnSale: sibOnSale,
      isFree: sibFree,
      isFreeLink: sibFreeLink,
      isFreeDirect: sibFreeDirect,
      isManualMode: sibManual,
      isServiceMode: sibService,
      isMaintenance: sibMaint,
      isUpdating: sibUpdating,
      isFixedAuto: sibFixedAuto,
      finiteStock: sibFinite,
      availableKeys: raw.available_keys,
      effectiveStock: sibEffStock,
      allowPreorder: sibAllowPreorder,
      isPreorderReady: sibPreorderReady,
      isAvailable: sibAvailable,
      maxPurchasableQty: sibMaxQty,
      price: raw.price,
      originalPrice: raw.original_price,
      flashSalePrice: raw.flash_sale_price ?? null,
      flashSaleEndsAt: raw.flash_sale_ends_at ?? null,
      effectiveBasePrice: sibPriceRes.unitPrice,
      isFlashSaleActive: sibPriceRes.isFlashSaleActive,
      soldCount: raw.sold_count ?? 0,
      avgRating: Number(raw.avg_rating ?? 0),
      reviewCount: raw.review_count ?? 0,
      variantLabel: raw.variant_label?.trim() || null,
      slaHours: raw.sla_hours ?? null,
      slaLabel: raw.sla_label ?? "",
      explicitWarranty: sibWarranty,
      prePurchaseNote: raw.pre_purchase_note ?? null,
      publicDownloadUrl: sibPublicUrl,
      isExternalPublicDownload: Boolean(
        sibPublicUrl &&
          (sibPublicUrl.startsWith("https://") ||
            sibPublicUrl.startsWith("http://"))
      ),
      gameServiceType: sibSvcType,
      accountCode: sibAccountCode,
      servicePrerequisite: sibPrereq,
      previewVideoUrl: sibParsedSpecs.preview_video_url ?? null,
      gallery: sibGallery.length > 0 ? sibGallery : gallery,
      highlightSpecs:
        sibHighlightSpecs.length > 0 ? sibHighlightSpecs : galleryHighlightSpecs,
      configuredSpecs: sibConfiguredSpecs,
      volumeTiers: sibVolTiers,
      serviceFields: sibSvcFields,
      cartItem: sibCartItem,
      ctaLabel:
        sibSvcType === "boosting"
          ? "Đặt cày"
          : sibSvcType === "item"
            ? "Mua vật phẩm"
            : sibSvcType === "account"
              ? "Mua Acc ngay"
              : sibService
                ? "Đặt dịch vụ"
                : sibPreorderReady
                  ? "Đặt trước"
                  : "Mua ngay",
    };
  };

  const resolvedPdpVariants: ResolvedPdpVariant[] =
    variantSiblings.length > 0
      ? variantSiblings.map(resolveSiblingVariant)
      : [
          resolveSiblingVariant({
            id: product.id,
            name: product.name,
            slug: product.slug,
            price: product.price,
            original_price: product.original_price,
            product_mode: productMode,
            operational_status: product.operational_status ?? "working",
            available_keys: product.available_keys,
            in_stock: product.in_stock,
            variant_label: product.variant_label ?? "",
            variant_sort_order: product.variant_sort_order ?? 0,
          }),
        ];

  const defaultDescriptionNode = (
    <MarkdownContent
      content={
        product.description || "Chưa có mô tả chi tiết cho sản phẩm này."
      }
    />
  );
  const renderedDescriptionsById: Record<string, React.ReactNode> = {
    [product.id]: defaultDescriptionNode,
  };
  for (const sib of variantSiblings) {
    if (sib.id === product.id) continue;
    renderedDescriptionsById[sib.id] = (
      <MarkdownContent
        content={
          sib.description || "Chưa có mô tả chi tiết cho sản phẩm này."
        }
      />
    );
  }

  const anyVariantHasSpecs = resolvedPdpVariants.some(
    (item) => item.configuredSpecs.length > 0
  );

  const pdpSectionAnchors = [
    { id: "pdp-steps-section", label: "Quy trình" },
    ...(anyVariantHasSpecs
      ? [{ id: "pdp-specs-section", label: "Thông số" }]
      : []),
    { id: "pdp-description-section", label: "Chi tiết" },
    ...(!isFreeMode || publicReviews.length > 0
      ? [
          {
            id: "pdp-reviews-section",
            label:
              publicReviews.length > 0
                ? `Đánh giá (${publicReviews.length})`
                : "Đánh giá",
          },
        ]
      : []),
  ];

  return (
    <PdpVariantProvider
      initialProductId={product.id}
      storeName={settings.store_name}
      category={category}
      variants={resolvedPdpVariants}
    >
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
        <div className="min-w-0 flex-1 overflow-hidden [&_ol]:flex-nowrap [&_ol]:whitespace-nowrap">
          <BreadcrumbNav
            baseUrl={baseUrl}
            items={[
              { label: "Trang chủ", href: "/", hideOnMobile: true },
              { label: "Cửa hàng", href: "/store" },
              ...(category
                ? [
                    {
                      label: category.name,
                      href: `/store?category=${encodeURIComponent(category.slug)}`,
                      hideOnMobile: true,
                    },
                  ]
                : []),
              {
                label: product.name,
                displayLabel: (
                  <PdpReactiveBreadcrumbName fallback={product.name} />
                ),
              },
            ]}
            includeJsonLd={false}
          />
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <PdpReactiveCopyLinkButton fallbackName={product.name} />
        </div>
      </div>

      <div className="vault-card min-w-0 rounded-2xl border border-slate-200/90 bg-white p-3 sm:p-7">
      <div className="grid min-w-0 gap-3.5 sm:gap-8 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-5 lg:sticky lg:top-24 lg:self-start">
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

        <div className="min-w-0 space-y-3 sm:space-y-5 lg:col-span-7">
          <PdpReactiveHeader />

          {hasRobux120hCalculator && (
            <Robux120hVisualCalculator
              currentSlug={product.slug}
              currentName={product.name}
              currentVariantLabel={product.variant_label}
            />
          )}

          {hasInlineShopVisual && (
            <ShopVisualConfigurator
              kind={visualConfiguratorKind}
              siblings={variantSiblings}
              currentProductId={product.id}
            />
          )}

          {visualConfiguratorKind === "race_v4" && (
            <div
              data-testid="pdp-race-v4-builder-callout"
              className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-blue-200/90 bg-gradient-to-r from-blue-50/90 to-sky-50/70 px-3.5 py-3 text-xs dark:border-blue-500/35 dark:from-blue-500/15 dark:to-sky-500/10"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-solid)] text-white shadow-2xs">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 dark:text-white">
                    Tích hợp Bộ Chọn Trực Quan 7 Tộc &amp; 5 Gear ngay bên dưới
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Đủ mọi tộc (Người, Thỏ, Cá, Thiên Thần, Cyborg, Quỷ &amp; Draco) · Tự động tối ưu giá Combo.
                  </p>
                </div>
              </div>
              <a
                href="#pdp-v4-builder"
                className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl bg-[var(--accent-solid)] px-3 text-[11px] font-bold text-white shadow-2xs transition hover:brightness-110"
              >
                <span>Chọn tộc trực quan</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          )}

          {variantSiblings.length > 1 && (
            <ProductVariantPicker
              currentProductId={product.id}
              siblings={variantSiblings}
              gameServiceType={gameServiceType}
              currentBalance={ctx?.profile.balance ?? null}
              isAuthenticated={Boolean(ctx)}
              collapsibleWhenVisualActive={
                hasInlineShopVisual || hasRobux120hCalculator
              }
            />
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
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 dark:border-[#272D3D] dark:bg-[#111622]/75 sm:space-y-4 sm:p-5">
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
                  <span className="text-slate-500">(Áp dụng 1 chạm khi đặt)</span>
                </div>
              )}

              <PdpReactiveOperationalAlerts />

              <div
                id="product-primary-cta"
                data-testid="purchase-cta"
                className="space-y-2.5"
              >
                <PdpReactiveBuySwitch>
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
                    basePrice={product.price}
                    flashSalePrice={product.flash_sale_price}
                    flashSaleEndsAt={product.flash_sale_ends_at}
                    volumeTiers={volumeTiers}
                    currentBalance={ctx?.profile.balance ?? null}
                    isAuthenticated={Boolean(ctx)}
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
                      variantSiblings={variantSiblings}
                    />
                    {pdpCartItemPayload && (
                      <AddToCartButton
                        variant="button"
                        syncWithPdpQuantity
                        item={pdpCartItemPayload}
                      />
                    )}
                  </div>
                </PdpReactiveBuySwitch>
              </div>

              {ctx && maxPurchasableQty <= 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Wallet className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                    Số dư ví hiện tại:
                  </span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-white">
                    {ctx.profile.balance.toLocaleString("vi-VN")} ₫
                  </span>
                </div>
              )}

              <PdpReactiveSlaBanner />

              <PdpReactiveRequiredFields data-testid="pdp-required-fields-preview" />

              <div
                data-testid="pdp-cta-trust-strip"
                className="hidden flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-200/80 pt-2.5 text-[11px] dark:border-[#243047] sm:flex"
              >
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-300">
                  <KeyRound className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                  <span>
                    {isServiceMode || isManualMode
                      ? "Gửi kết quả vào Đơn hàng"
                      : "Giao tự động 24/7"}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-sky-700 dark:text-sky-300">
                  <Wallet className="h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden="true" />
                  <span>Ví · VietQR / Thẻ cào</span>
                </span>
                {explicitWarranty && (
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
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

          {/* Contextual Game Safety & Prerequisite Callout + Pre-Purchase Notes */}
          <PdpReactiveSafetyAndNotes />

          {/* Unified 3-column factual summary strip */}
          <dl
            data-testid="pdp-clarity-summary"
            className="grid grid-cols-3 divide-x divide-slate-200/80 rounded-xl border border-slate-200/85 bg-slate-50/60 dark:divide-[#243047] dark:border-[#272D3D] dark:bg-[#111622]/70"
          >
            <div className="min-w-0 p-2 text-[10.5px] sm:p-3 sm:text-xs">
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
              <PdpReactiveClarityValue slot="delivery" />
            </div>

            <div className="min-w-0 p-2 text-[10.5px] sm:p-3 sm:text-xs">
              <dt className="flex items-center gap-1 text-[10px] font-medium text-slate-500 sm:gap-1.5 sm:text-[11px]">
                <KeyRound className="h-3 w-3 shrink-0 text-[var(--accent-primary)] sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                <span className="truncate">Tình trạng kho</span>
              </dt>
              <PdpReactiveClarityValue slot="stock" />
            </div>

            <div className="min-w-0 p-2 text-[10.5px] sm:p-3 sm:text-xs">
              <dt className="flex items-center gap-1 text-[10px] font-medium text-slate-500 sm:gap-1.5 sm:text-[11px]">
                {explicitWarranty && !isFreeMode ? (
                  <ShieldCheck className="h-3 w-3 shrink-0 text-emerald-600 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                ) : (
                  <Wallet className="h-3 w-3 shrink-0 text-[var(--accent-primary)] sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                )}
                <span className="truncate">{explicitWarranty && !isFreeMode ? "Bảo hành" : "Thanh toán"}</span>
              </dt>
              <PdpReactiveClarityValue slot="payment" />
            </div>
          </dl>
        </div>
      </div>
      </div>

      {/* Embedded Interactive 7-Race & 5-Gear Visual Builder directly inside V4 / Race / Draco PDPs */}
      {visualConfiguratorKind === "race_v4" && (
        <section
          id="pdp-v4-builder"
          aria-labelledby="pdp-v4-builder-heading"
          data-testid="pdp-embedded-v4-builder"
          className="scroll-mt-24 space-y-3"
        >
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--accent-primary)]">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Bộ chọn trực quan tích hợp</span>
              </p>
              <h2
                id="pdp-v4-builder-heading"
                className="mt-0.5 text-base font-bold text-slate-900 dark:text-white sm:text-xl"
              >
                Chọn Tộc (Đủ 7 Tộc) &amp; Kéo Số Gear V4 Muốn Nâng
              </h2>
            </div>
            <Link
              href="/up-toc-v4"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-primary)] hover:underline"
            >
              <span>Mở toàn màn hình</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          <RaceV4VisualBuilder
            products={
              raceV4BuilderProducts.length > 0
                ? raceV4BuilderProducts
                : [product]
            }
            initialRace={initialV4Race}
            initialGearTarget={initialV4Gear}
            initialNeedGatCan={initialV4NeedGatCan}
            initialNeedV1ToV3={initialV4NeedV1ToV3}
            embeddedInPdp
          />
        </section>
      )}

      {/* Interactive 8-Bag Blind Bag Demo & Picker directly on Random Acc PDPs */}
      {isRandomAcc && (
        <BlindBagVisualPicker
          products={
            randomAccBuilderProducts.length > 0
              ? randomAccBuilderProducts
              : [product]
          }
          initialSlug={product.slug}
          compact
        />
      )}

      {/* Quick section jump bar for fast scanning on mobile & desktop */}
      <ProductDetailSectionNav sections={pdpSectionAnchors} />

      {/* Product-specific 3-step fulfillment guide so first-time visitors know exactly how they receive this item */}
      <section
        id="pdp-steps-section"
        aria-labelledby="pdp-steps-heading"
        data-testid="pdp-buying-steps"
        className="vault-card scroll-mt-32 rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-6"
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
                  desc: "Nhận miễn phí trực tiếp tại đây.",
                },
                {
                  step: "02",
                  title: isFreeLink ? "Mở link nhận hàng" : "Sao chép mã",
                  desc: isFreeLink
                    ? "Bấm nút Vượt link ở trên."
                    : "Sao chép mã hiển thị ngay phía trên.",
                },
                {
                  step: "03",
                  title: "Sử dụng ngay",
                  desc: "Cần hỗ trợ nhắn mục Hỗ trợ.",
                },
              ]
            : gameServiceType === "boosting"
              ? [
                  {
                    step: "01",
                    title: "Điền TK, MK & 2FA",
                    desc: "Ô nhập che bảo mật, có nút Kiểm tra nick Roblox.",
                  },
                  {
                    step: "02",
                    title: "Thợ cày xử lý",
                    desc: "Không đăng nhập game khi đơn đang chạy.",
                  },
                  {
                    step: "03",
                    title: "Nhận ảnh & đổi MK",
                    desc: "Xem ảnh bàn giao tại Đơn hàng rồi đổi mật khẩu.",
                  },
                ]
              : gameServiceType === "item"
                ? [
                    {
                      step: "01",
                      title: "Nhập Username",
                      desc: "Bấm Kiểm tra nick hiện Avatar — không cần mật khẩu.",
                    },
                    {
                      step: "02",
                      title: "Shop tiến hành Gift",
                      desc: "Giao trực tiếp vào tài khoản Roblox của bạn.",
                    },
                    {
                      step: "03",
                      title: "Xác nhận hoàn tất",
                      desc: "Nhận thông báo & ảnh bàn giao tại Đơn hàng.",
                    },
                  ]
                : isAccProduct
                  ? [
                      {
                        step: "01",
                        title: "Nạp ví 24/7",
                        desc: "VietQR tự động hoặc thẻ cào.",
                      },
                      {
                        step: "02",
                        title: "Nhận TK | MK < 1s",
                        desc: "Tự động trả ngay tại mục Đơn hàng.",
                      },
                      {
                        step: "03",
                        title: "Đổi MK & bật 2FA",
                        desc: "Quay video khi mở acc và đổi mật khẩu ngay.",
                      },
                    ]
                  : isServiceMode || isManualMode
                    ? [
                        {
                          step: "01",
                          title: "Nạp ví & đặt đơn",
                          desc:
                            serviceFields.length > 0
                              ? `Điền ${serviceFields.length} mục thông tin khi đặt.`
                              : "Thanh toán bằng số dư ví.",
                        },
                        {
                          step: "02",
                          title: "Shop xử lý",
                          desc: "Thực hiện đúng theo đơn bạn đặt.",
                        },
                        {
                          step: "03",
                          title: "Nhận tại Đơn hàng",
                          desc: "Cập nhật kết quả trực tiếp trong đơn.",
                        },
                      ]
                    : [
                        {
                          step: "01",
                          title: "Nạp tiền vào ví",
                          desc: "VietQR tự động hoặc thẻ cào.",
                        },
                        {
                          step: "02",
                          title: "Thanh toán ví",
                          desc: "Chọn số lượng và bấm Mua ngay.",
                        },
                        {
                          step: "03",
                          title: "Nhận tại Đơn hàng",
                          desc: "Tự động giao ngay và lưu trong tài khoản.",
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

      <PdpReactiveSpecsSection />

      <section
        id="pdp-description-section"
        aria-labelledby="product-description-heading"
        className="vault-card scroll-mt-32 rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6"
      >
        <h2
          id="product-description-heading"
          className="mb-4 border-b border-slate-200 pb-3 text-lg font-bold text-slate-900"
        >
          Nội dung chi tiết
        </h2>
        <PdpReactiveDescriptionBody
          descriptionsById={renderedDescriptionsById}
          fallback={defaultDescriptionNode}
        />
      </section>

      <div id="pdp-reviews-section" className="scroll-mt-24">
        <ReviewSection
          productId={product.id}
          productSlug={product.slug}
          reviews={publicReviews}
          eligibleOrderId={eligibleOrderId}
          hasAlreadyReviewed={hasAlreadyReviewed}
          ownReview={ownReview}
          isAuthenticated={Boolean(ctx)}
          currentUserLabel={ctx ? `@${formatAccountHandle(ctx.profile)}` : null}
        />
      </div>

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
          cartItem={pdpCartItemPayload}
        />
      )}
    </div>
    </PdpVariantProvider>
  );
}

export default function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <div className="mx-auto max-w-6xl px-3 pt-2.5 pb-24 sm:px-6 sm:py-6">
      <Suspense fallback={<PageSectionSkeleton />}>
        <ProductDetailContent paramsPromise={params} />
      </Suspense>
    </div>
  );
}
