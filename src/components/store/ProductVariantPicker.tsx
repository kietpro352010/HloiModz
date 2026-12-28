"use client";

import {
  ArrowRight,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronUp,
  Layers,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
import { useOptionalPdpVariant } from "@/components/store/PdpVariantContext";
import type { ProductVariantSibling } from "@/lib/catalog/store-catalog";
import { MAX_PURCHASE_QUANTITY } from "@/lib/constants/order";
import { dispatchToast } from "@/components/shared/ToastProvider";
import { extractExplicitGameServiceType } from "@/lib/game/presets";
import { addToCart } from "@/lib/store/cart";
import type { GameServiceType } from "@/lib/supabase/types";
import {
  parseServiceFields,
  parseVolumeTiers,
  resolveEffectiveUnitPriceClient,
} from "@/lib/utils/credential-format";
import {
  getRemainingStockLimit,
  isFixedAutoProduct,
  parseProductSpecs,
} from "@/lib/utils/product-media";
import { matchesVietnameseSearch } from "@/lib/utils/store-search";

export interface ProductVariantPickerProps {
  currentProductId: string;
  siblings: ProductVariantSibling[];
  gameServiceType?: GameServiceType | null;
  currentBalance?: number | null;
  isAuthenticated?: boolean;
  onSelectVariant?: (productId: string) => void;
  collapsibleWhenVisualActive?: boolean;
}

interface NormalizedSibling {
  raw: ProductVariantSibling;
  label: string;
  displayLabel: string;
  isFree: boolean;
  isMaintenance: boolean;
  isOnSale: boolean;
  isPurchasable: boolean;
  isFixedAuto: boolean;
  finiteStock: number | null;
  maxQty: number;
  effectivePrice: number;
  savePercent: number;
  slaHint: string;
  volumeHint: string;
}

export function formatCleanVariantLabel(rawLabel: string): string {
  // Strip redundant trailing VND price hints like "(50K)", "(65K · -7%)", "(1.050K)"
  // while preserving Robux costs "(5.000R$)" and bonus/rate info like "(170K · +80M Beli)" -> "(+80M Beli)".
  const cleaned = rawLabel
    .replace(/\s*\(\s*\d+(?:[.,]\d+)?K\s*(?:·\s*-\d+%\s*)?\)\s*$/i, "")
    .replace(
      /\s*\(\s*\d+(?:[.,]\d+)?K\s*·\s*([^)]+)\)\s*$/i,
      (_match, rest: string) => {
        const trimmedRest = rest.trim();
        if (!trimmedRest || /^-\d+%$/.test(trimmedRest)) return "";
        return ` (${trimmedRest})`;
      }
    )
    .trim();
  return cleaned || rawLabel;
}

function normalizeSibling(sibling: ProductVariantSibling): NormalizedSibling {
  const isFree =
    sibling.product_mode === "free_link" ||
    sibling.product_mode === "free_direct";
  const isMaintenance = sibling.operational_status === "maintenance";
  const isOnSale = sibling.is_on_sale !== false;
  const fixedAuto = isFixedAutoProduct(sibling);
  const finiteStock = getRemainingStockLimit({
    product_mode: sibling.product_mode,
    stock_limit: sibling.stock_limit ?? null,
    product_specs: sibling.product_specs,
  });
  const effectiveStock =
    finiteStock !== null ? finiteStock : sibling.available_keys;
  const allowPreorder = !fixedAuto && Boolean(sibling.allow_preorder);

  const isInStock =
    Boolean(sibling.in_stock) ||
    (sibling.product_mode === "paid_auto" && !fixedAuto && allowPreorder);

  const isPurchasable =
    !isFree && !isMaintenance && isOnSale && isInStock;

  const isManualOrService =
    sibling.product_mode === "paid_manual" ||
    sibling.product_mode === "service";

  const maxQty = !isPurchasable
    ? 0
    : isManualOrService || fixedAuto
      ? finiteStock !== null
        ? Math.max(0, Math.min(MAX_PURCHASE_QUANTITY, finiteStock))
        : MAX_PURCHASE_QUANTITY
      : allowPreorder
        ? MAX_PURCHASE_QUANTITY
        : Math.max(0, Math.min(MAX_PURCHASE_QUANTITY, effectiveStock));

  const effectivePrice = isFree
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

  const savePercent =
    !isFree &&
    typeof sibling.original_price === "number" &&
    sibling.original_price > effectivePrice
      ? Math.round(
          ((sibling.original_price - effectivePrice) / sibling.original_price) *
            100
        )
      : 0;

  const parsedTiers = parseVolumeTiers(sibling.volume_tiers);
  const firstVolumeTier =
    !isFree && parsedTiers.length > 0
      ? parsedTiers.find((t) => t.unit_price < effectivePrice) ?? null
      : null;
  const volumeHint = firstVolumeTier
    ? `x${firstVolumeTier.min_qty}: ${Math.round(firstVolumeTier.unit_price / 1_000).toLocaleString("vi-VN")}K`
    : "";

  const rawLabel = sibling.variant_label.trim() || sibling.name;
  return {
    raw: sibling,
    label: rawLabel,
    displayLabel: formatCleanVariantLabel(rawLabel),
    isFree,
    isMaintenance,
    isOnSale,
    isPurchasable,
    isFixedAuto: fixedAuto,
    finiteStock,
    maxQty,
    effectivePrice,
    savePercent,
    slaHint: sibling.sla_label?.trim() || "",
    volumeHint,
  };
}

export interface VariantSubFilterChip {
  id: string;
  label: string;
  count: number;
}

const MYTHICAL_FRUIT_REGEX =
  /\b(dragon|kitsune|yeti|leopard|spirit|control|venom|shadow|dough|mochi|t-?rex|mammoth|gravity|gas|tiger|mythical)\b/i;
const LEGENDARY_FRUIT_REGEX =
  /\b(portal|buddha|rumble|lightning|pain|blizzard|phoenix|sound|spider|love|quake|creation|legendary)\b/i;
const RARE_UNCOMMON_FRUIT_REGEX =
  /\b(magma|light|ghost|rubber|barrier|diamond|dark|sand|ice|flame|falcon|eagle|rare|uncommon)\b/i;

function classifyVariantSubBucket(
  sibling: Pick<ProductVariantSibling, "slug" | "name" | "variant_label">
): { family: string; bucketId: string; bucketLabel: string } | null {
  const text = `${sibling.slug} ${sibling.variant_label} ${sibling.name}`;

  // 1. Beli & Fragment group
  if (/\bbeli\b/i.test(text) && !/\bfragment\b/i.test(text)) {
    return { family: "currency", bucketId: "beli", bucketLabel: "Beli" };
  }
  if (/\b(fragment|frag)\b/i.test(text)) {
    return { family: "currency", bucketId: "fragment", bucketLabel: "Fragment" };
  }

  // 2. Mastery & Raid V2 group
  if (/\bmastery\b/i.test(text)) {
    return { family: "mastery_raid", bucketId: "mastery", bucketLabel: "Mastery" };
  }
  if (/\braid\b/i.test(text)) {
    return { family: "mastery_raid", bucketId: "raid", bucketLabel: "Raid V2" };
  }

  // 3. Draco group
  if (/\b(draco|rong|rồng)\b/i.test(text) || /\b(dai|đai|sung rong|súng rồng|kiem rong|kiếm rồng)\b/i.test(text)) {
    if (/\b(dai|đai|sung|súng|kiem|kiếm|vu khi|vũ khí)\b/i.test(text)) {
      return { family: "draco", bucketId: "draco_gear", bucketLabel: "Vũ khí & Đai" };
    }
    if (/\bdraco\b/i.test(text)) {
      return { family: "draco", bucketId: "draco_race", bucketLabel: "Tộc Draco" };
    }
  }

  // 4. Race V1-V3 & V4 Gear group
  if (/\b(v4|gear|gat can|gạt cần|trial|full gear)\b/i.test(text)) {
    return { family: "race", bucketId: "race_v4", bucketLabel: "V4 & Gear" };
  }
  if (/\b(v1|v2|v3|toc|tộc|cyborg|ghoul|quy|quỷ|mink|tho|thỏ|shark|ca|cá|angel|thien than|thiên thần|human)\b/i.test(text)) {
    return { family: "race", bucketId: "race_v13", bucketLabel: "Tộc V1–V3" };
  }

  // 5. Weapons, Fighting Styles & Bosses group
  if (/\b(godhuman|sanguine|superhuman|death step|sharkman|electric claw|dragon talon|vo|võ|melee)\b/i.test(text)) {
    return { family: "weapons", bucketId: "fighting", bucketLabel: "Võ & Melee" };
  }
  if (/\b(boss|indra|dough king|katakuri|leviathan|hydra|tiki|dao cao|đảo cáo|fox|nguyet thach|nguyệt thạch|quest|vua bien|vua biển|sea beast|darkbeard|blackbeard|reaper|soul reaper|cursed captain)\b/i.test(text)) {
    return { family: "weapons", bucketId: "boss_quest", bucketLabel: "Boss & Leviathan" };
  }
  if (/\b(cdk|yama|tushita|ttk|tam bao|tam bảo|soul guitar|shark anchor|mo neo|mỏ neo|yuru|yoru|dark blade|spikey|trident|hallow scythe|buddy sword|canvander|bisento|saber|pole|rengoku|shisui|saddi|wando|kiem|kiếm|sung|súng|vu khi|vũ khí)\b/i.test(text)) {
    return { family: "weapons", bucketId: "weapons", bucketLabel: "Kiếm & Súng" };
  }

  // 6. Gamepass, Scrolls/EXP & Update 2026 Bundles group
  if (/\b(bundle|chromatic|box|ultimate|mythical box|legendary box)\b/i.test(text)) {
    return { family: "robux_gp", bucketId: "bundles", bucketLabel: "Bundle & Box" };
  }
  if (/\b(scroll|2x\s*exp|exp)\b/i.test(text)) {
    return { family: "robux_gp", bucketId: "scrolls_exp", bucketLabel: "Scrolls & 2x EXP" };
  }
  if (/\bgamepass\b|2x\s*(mastery|money|boss)|fast\s*boat|fruit\s*notifier|dark\s*blade|\+\s*1\s*fruit/i.test(text)) {
    return { family: "robux_gp", bucketId: "gamepass", bucketLabel: "Gamepass" };
  }
  if (/\brobux\b/i.test(text)) {
    return { family: "robux_gp", bucketId: "robux", bucketLabel: "Robux 120h" };
  }

  // 7. Haki & Ken group
  if (/\b(ken|ne don|né đòn|quan sat|quan sát)\b/i.test(text)) {
    return { family: "haki_ken", bucketId: "ken", bucketLabel: "Ken & Né đòn" };
  }
  if (/\b(haki|rainbow|aura|full body|sac mau|sắc màu)\b/i.test(text)) {
    return { family: "haki_ken", bucketId: "haki", bucketLabel: "Haki Sắc Màu" };
  }

  // 8. Permanent & Chest Fruits rarity buckets
  if (MYTHICAL_FRUIT_REGEX.test(text)) {
    return { family: "fruit", bucketId: "mythical", bucketLabel: "Mythical" };
  }
  if (LEGENDARY_FRUIT_REGEX.test(text)) {
    return { family: "fruit", bucketId: "legendary", bucketLabel: "Legendary" };
  }
  if (RARE_UNCOMMON_FRUIT_REGEX.test(text)) {
    return { family: "fruit", bucketId: "rare", bucketLabel: "Rare / Phổ thông" };
  }

  return null;
}

export function deriveVariantSubFilterChips(
  siblings: ReadonlyArray<Pick<ProductVariantSibling, "slug" | "name" | "variant_label">>
): {
  chips: VariantSubFilterChip[];
  matchesBucket: (
    sibling: Pick<ProductVariantSibling, "slug" | "name" | "variant_label">,
    bucketId: string
  ) => boolean;
} {
  if (siblings.length < 6) {
    return { chips: [], matchesBucket: () => true };
  }

  const familyCounts = new Map<string, number>();
  const classified = siblings.map((sib) => {
    const c = classifyVariantSubBucket(sib);
    if (c) {
      familyCounts.set(c.family, (familyCounts.get(c.family) ?? 0) + 1);
    }
    return c;
  });

  // Pick dominant family covering at least 50% of siblings
  let dominantFamily: string | null = null;
  let dominantCount = 0;
  for (const [family, count] of familyCounts.entries()) {
    if (count > dominantCount) {
      dominantFamily = family;
      dominantCount = count;
    }
  }
  if (!dominantFamily || dominantCount < Math.ceil(siblings.length * 0.5)) {
    return { chips: [], matchesBucket: () => true };
  }

  const bucketOrder: Record<string, string[]> = {
    fruit: ["mythical", "legendary", "rare"],
    currency: ["beli", "fragment"],
    mastery_raid: ["mastery", "raid"],
    race: ["race_v13", "race_v4"],
    draco: ["draco_race", "draco_gear"],
    weapons: ["weapons", "fighting", "boss_quest"],
    robux_gp: ["robux", "gamepass", "scrolls_exp", "bundles"],
    haki_ken: ["haki", "ken"],
  };

  const bucketMap = new Map<string, { label: string; count: number }>();
  let otherCount = 0;
  for (const c of classified) {
    if (c && c.family === dominantFamily) {
      const existing = bucketMap.get(c.bucketId);
      if (existing) existing.count += 1;
      else bucketMap.set(c.bucketId, { label: c.bucketLabel, count: 1 });
    } else {
      otherCount += 1;
    }
  }

  if (bucketMap.size < 2) {
    return { chips: [], matchesBucket: () => true };
  }

  const orderedIds = bucketOrder[dominantFamily] ?? Array.from(bucketMap.keys());
  const chips: VariantSubFilterChip[] = [
    { id: "all", label: "Tất cả", count: siblings.length },
  ];
  for (const id of orderedIds) {
    const entry = bucketMap.get(id);
    if (entry && entry.count > 0) {
      chips.push({ id, label: entry.label, count: entry.count });
    }
  }
  if (otherCount > 0) {
    chips.push({ id: "other", label: "Khác", count: otherCount });
  }

  const finalFamily = dominantFamily;
  return {
    chips,
    matchesBucket: (sib, bucketId) => {
      if (bucketId === "all") return true;
      const c = classifyVariantSubBucket(sib);
      if (bucketId === "other") {
        return !c || c.family !== finalFamily;
      }
      return Boolean(c && c.family === finalFamily && c.bucketId === bucketId);
    },
  };
}

export function ProductVariantPicker({
  currentProductId,
  siblings,
  gameServiceType = null,
  currentBalance = null,
  isAuthenticated = false,
  onSelectVariant,
  collapsibleWhenVisualActive = false,
}: ProductVariantPickerProps) {
  const router = useRouter();
  const pdpCtx = useOptionalPdpVariant();
  const activeProductId = pdpCtx ? pdpCtx.activeVariant.id : currentProductId;
  const searchInputId = useId();
  const [expandedFromVisual, setExpandedFromVisual] = useState(
    !collapsibleWhenVisualActive
  );
  const [localMode, setLocalMode] = useState<"single" | "multi">("single");
  const mode: "single" | "multi" = pdpCtx
    ? pdpCtx.isMultiComboMode
      ? "multi"
      : "single"
    : localMode;
  const setPdpMultiMode = pdpCtx?.setIsMultiComboMode;
  const setMode = (next: "single" | "multi") => {
    if (setPdpMultiMode) {
      setPdpMultiMode(next === "multi");
    } else {
      setLocalMode(next);
    }
  };
  const [filterText, setFilterText] = useState("");
  const [activeSubBucket, setActiveSubBucket] = useState("all");
  const [sortByPriceAsc, setSortByPriceAsc] = useState(false);
  const [showAllMobile, setShowAllMobile] = useState(false);
  const [selectedQtyById, setSelectedQtyById] = useState<
    Record<string, number>
  >({});
  const [comboFeedback, setComboFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      setPdpMultiMode?.(false);
    };
  }, [setPdpMultiMode]);

  const normalizedSiblings = useMemo(
    () => siblings.map(normalizeSibling),
    [siblings]
  );

  const purchasableCount = useMemo(
    () => normalizedSiblings.filter((item) => item.isPurchasable).length,
    [normalizedSiblings]
  );

  const minEffectivePrice = useMemo(() => {
    const prices = normalizedSiblings
      .filter((item) => !item.isFree && item.effectivePrice > 0)
      .map((item) => item.effectivePrice);
    return prices.length > 0 ? Math.min(...prices) : 0;
  }, [normalizedSiblings]);

  const showSearchAndSort = normalizedSiblings.length >= 5;
  const canUseMultiSelect = purchasableCount >= 2;

  const subFilterMeta = useMemo(
    () => deriveVariantSubFilterChips(siblings),
    [siblings]
  );

  const effectiveSubBucket =
    subFilterMeta.chips.some((chip) => chip.id === activeSubBucket)
      ? activeSubBucket
      : "all";

  const visibleSiblings = useMemo(() => {
    const trimmedFilter = filterText.trim();
    const filtered = normalizedSiblings.filter((item) => {
      if (
        effectiveSubBucket !== "all" &&
        !subFilterMeta.matchesBucket(item.raw, effectiveSubBucket)
      ) {
        return false;
      }
      if (!trimmedFilter) return true;
      return matchesVietnameseSearch(
        `${item.label} ${item.raw.name} ${item.raw.slug.replace(/-/g, " ")}`,
        trimmedFilter
      );
    });

    if (!sortByPriceAsc) return filtered;
    return [...filtered].sort((a, b) => {
      if (a.isPurchasable !== b.isPurchasable) {
        return a.isPurchasable ? -1 : 1;
      }
      return a.effectivePrice - b.effectivePrice;
    });
  }, [
    normalizedSiblings,
    effectiveSubBucket,
    subFilterMeta,
    filterText,
    sortByPriceAsc,
  ]);

  const selectedEntries = useMemo(() => {
    const entries: Array<{ item: NormalizedSibling; qty: number; subtotal: number }> = [];
    for (const item of normalizedSiblings) {
      const qty = selectedQtyById[item.raw.id];
      if (!qty || qty < 1 || !item.isPurchasable) continue;
      const resolved = resolveEffectiveUnitPriceClient(
        {
          price: item.raw.price,
          flash_sale_price: item.raw.flash_sale_price ?? null,
          flash_sale_ends_at: item.raw.flash_sale_ends_at ?? null,
          volume_tiers: parseVolumeTiers(item.raw.volume_tiers),
        },
        qty
      );
      entries.push({
        item,
        qty,
        subtotal: resolved.unitPrice * qty,
      });
    }
    return entries;
  }, [normalizedSiblings, selectedQtyById]);

  const comboTotalPrice = useMemo(
    () => selectedEntries.reduce((sum, entry) => sum + entry.subtotal, 0),
    [selectedEntries]
  );
  const comboTotalUnits = useMemo(
    () => selectedEntries.reduce((sum, entry) => sum + entry.qty, 0),
    [selectedEntries]
  );

  const handleSwitchToMulti = () => {
    setMode("multi");
    setComboFeedback(null);
    setSelectedQtyById((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      const current = normalizedSiblings.find(
        (s) => s.raw.id === activeProductId && s.isPurchasable
      );
      return current ? { [current.raw.id]: 1 } : {};
    });
  };

  const handleSelectSingle = (item: NormalizedSibling) => {
    if (item.raw.id === activeProductId) return;
    if (pdpCtx) {
      pdpCtx.selectVariant(item.raw.id);
      return;
    }
    if (onSelectVariant) {
      onSelectVariant(item.raw.id);
      return;
    }
    router.push(`/store/${encodeURIComponent(item.raw.slug)}`);
  };

  const toggleSiblingInCombo = (item: NormalizedSibling) => {
    if (!item.isPurchasable) return;
    setComboFeedback(null);
    setSelectedQtyById((prev) => {
      const next = { ...prev };
      if (next[item.raw.id]) {
        delete next[item.raw.id];
      } else {
        next[item.raw.id] = 1;
      }
      return next;
    });
  };

  const stepSiblingQty = (item: NormalizedSibling, delta: number) => {
    if (!item.isPurchasable) return;
    setComboFeedback(null);
    setSelectedQtyById((prev) => {
      const current = prev[item.raw.id] ?? 1;
      const nextQty = Math.min(item.maxQty, Math.max(0, current + delta));
      const next = { ...prev };
      if (nextQty <= 0) {
        delete next[item.raw.id];
      } else {
        next[item.raw.id] = nextQty;
      }
      return next;
    });
  };

  const commitComboToCart = (goToCart: boolean) => {
    if (selectedEntries.length === 0) return;

    let addedCount = 0;
    let firstError: string | null = null;

    for (const { item, qty } of selectedEntries) {
      const sibling = item.raw;
      if (
        sibling.product_mode !== "paid_auto" &&
        sibling.product_mode !== "paid_manual" &&
        sibling.product_mode !== "service"
      ) {
        continue;
      }
      const parsedSpecs = parseProductSpecs(sibling.product_specs);
      const siblingServiceType =
        extractExplicitGameServiceType(sibling.product_specs) ??
        gameServiceType ??
        null;

      const res = addToCart({
        productId: sibling.id,
        slug: sibling.slug,
        name: sibling.name,
        thumbnailUrl: sibling.thumbnail_url ?? null,
        productMode: sibling.product_mode,
        unitPrice: sibling.price,
        flashSalePrice: sibling.flash_sale_price ?? null,
        flashSaleEndsAt: sibling.flash_sale_ends_at ?? null,
        volumeTiers: parseVolumeTiers(sibling.volume_tiers),
        serviceFields: parseServiceFields(sibling.service_fields),
        slaHours: sibling.sla_hours ?? null,
        slaLabel: sibling.sla_label ?? "",
        allowPreorder: !item.isFixedAuto && Boolean(sibling.allow_preorder),
        availableKeys:
          item.finiteStock !== null ? item.finiteStock : sibling.available_keys,
        autoDeliveryKind: item.isFixedAuto ? "fixed" : "key_pool",
        hasFiniteStock: item.finiteStock !== null,
        gameServiceType: siblingServiceType,
        accountCode: parsedSpecs.account_code?.trim() || null,
        variantLabel: sibling.variant_label.trim() || null,
        servicePrerequisite: parsedSpecs.service_prerequisite ?? null,
        quantity: qty,
        replaceQuantity: true,
      });

      if (res.ok) {
        addedCount += 1;
      } else if (!firstError) {
        firstError = res.error ?? "Không thể thêm một số gói vào giỏ hàng.";
      }
    }

    if (addedCount === 0) {
      setComboFeedback({
        tone: "error",
        text: firstError ?? "Không thể thêm các gói đã chọn vào giỏ hàng.",
      });
      return;
    }

    if (goToCart) {
      dispatchToast({
        title: `Đã thêm ${addedCount} gói vào Giỏ hàng`,
        description:
          gameServiceType === "boosting"
            ? "Bạn chỉ cần điền tài khoản Roblox 1 lần cho tất cả gói."
            : "Kiểm tra lại danh sách và thanh toán bằng số dư Ví.",
        tone: "success",
      });
      router.push("/cart");
      return;
    }

    const msg = firstError
      ? `Đã thêm ${addedCount}/${selectedEntries.length} gói (${firstError})`
      : `Đã thêm ${addedCount} gói (${comboTotalUnits} suất · ${comboTotalPrice.toLocaleString("vi-VN")} ₫) vào giỏ hàng.`;

    setComboFeedback({
      tone: firstError ? "error" : "success",
      text: msg,
    });
    dispatchToast({
      title: `Đã thêm ${addedCount} gói vào giỏ`,
      description: `Tổng tạm tính ${comboTotalPrice.toLocaleString("vi-VN")} ₫`,
      tone: firstError ? "info" : "success",
    });
  };

  if (siblings.length <= 1) {
    return null;
  }

  if (collapsibleWhenVisualActive && !expandedFromVisual && mode === "single") {
    return (
      <div
        data-testid="pdp-variant-selector-collapsed"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-slate-50/75 px-3 py-2 text-xs dark:border-[#272D3D] dark:bg-[#111622]/90"
      >
        <button
          type="button"
          onClick={() => setExpandedFromVisual(true)}
          className="inline-flex items-center gap-1.5 font-semibold text-slate-700 hover:text-[var(--accent-primary)] dark:text-slate-200"
        >
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Xem danh sách đầy đủ ({siblings.length} gói)</span>
        </button>

        {canUseMultiSelect && (
          <button
            type="button"
            data-testid="variant-expand-multi-btn"
            onClick={() => {
              setExpandedFromVisual(true);
              handleSwitchToMulti();
            }}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-primary)] transition hover:bg-blue-100 dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-sky-200"
          >
            <Layers className="h-3 w-3" aria-hidden="true" />
            <span>Gộp nhiều gói</span>
          </button>
        )}
      </div>
    );
  }

  const useScrollViewport = visibleSiblings.length > 8;
  const MOBILE_COLLAPSE_LIMIT = visibleSiblings.length > 10 ? 6 : 8;
  const canCollapseOnMobile =
    visibleSiblings.length > MOBILE_COLLAPSE_LIMIT &&
    !filterText.trim() &&
    effectiveSubBucket === "all";
  const hiddenMobileCount =
    canCollapseOnMobile && !showAllMobile
      ? visibleSiblings.filter(
          (item, idx) =>
            idx >= MOBILE_COLLAPSE_LIMIT &&
            item.raw.id !== activeProductId &&
            !(selectedQtyById[item.raw.id] ?? 0)
        ).length
      : 0;

  const walletAfterCombo =
    isAuthenticated && typeof currentBalance === "number"
      ? currentBalance - comboTotalPrice
      : null;

  return (
    <div
      data-testid="pdp-variant-selector"
      className="min-w-0 max-w-full space-y-2.5 rounded-2xl border border-slate-200/90 bg-slate-50/75 p-3 dark:border-[#272D3D] dark:bg-[#111622]/90 sm:space-y-3 sm:p-4"
    >
      {/* Header + Single/Combo mode switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 sm:text-xs">
            {gameServiceType === "boosting" || gameServiceType === "item"
              ? "Chọn gói dịch vụ"
              : "Chọn gói / Thời hạn"}
          </p>
          <p className="font-mono text-[11px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
            {siblings.length} gói
            {minEffectivePrice > 0
              ? ` · Từ ${minEffectivePrice.toLocaleString("vi-VN")} ₫`
              : ""}
          </p>
        </div>

        {canUseMultiSelect && (
          <div
            role="group"
            aria-label="Chế độ chọn gói"
            className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-[11px] dark:border-[#272D3D] dark:bg-[#0D1321]"
          >
            <button
              type="button"
              data-testid="variant-mode-single"
              aria-pressed={mode === "single"}
              onClick={() => {
                setMode("single");
                setComboFeedback(null);
              }}
              className={`min-h-8 rounded-lg px-2.5 py-1 font-semibold transition ${
                mode === "single"
                  ? "bg-[var(--accent-solid)] text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              Đặt 1 gói
            </button>
            <button
              type="button"
              data-testid="variant-mode-multi"
              aria-pressed={mode === "multi"}
              onClick={handleSwitchToMulti}
              className={`inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
                mode === "multi"
                  ? "bg-[var(--accent-solid)] text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              <Layers className="h-3 w-3" aria-hidden="true" />
              <span>Gộp nhiều gói</span>
            </button>
          </div>
        )}
      </div>

      {mode === "multi" && (
        <p className="rounded-xl border border-blue-200/80 bg-blue-50/70 px-3 py-1.5 text-[11px] leading-snug text-slate-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-slate-200">
          Tích chọn nhiều gói rồi bấm <strong>Đặt combo ngay</strong> —{" "}
          {gameServiceType === "boosting" ? "điền nick 1 lần." : "thanh toán 1 lượt."}
        </p>
      )}

      {/* 1-Tap Sub-Filter Chips for Large Groups (single horizontal scroll row on mobile) */}
      {subFilterMeta.chips.length > 0 && (
        <div
          data-testid="variant-subfilter-chips"
          role="group"
          aria-label="Lọc nhanh nhóm gói con"
          className="no-scrollbar flex min-w-0 max-w-full flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0"
        >
          {subFilterMeta.chips.map((chip) => {
            const active = effectiveSubBucket === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                data-testid={`variant-subfilter-${chip.id}`}
                aria-pressed={active}
                onClick={() => setActiveSubBucket(chip.id)}
                className={`inline-flex min-h-8.5 shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition active:scale-[0.98] ${
                  active
                    ? "border-[var(--accent-primary)] bg-[var(--accent-solid)] text-white shadow-2xs"
                    : "border-slate-200 bg-white text-slate-600 hover:border-[var(--accent-primary)]/45 hover:text-slate-900 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                <span>{chip.label}</span>
                <span
                  className={`font-mono text-[10px] tabular-nums ${
                    active ? "text-white/85" : "text-slate-400"
                  }`}
                >
                  {chip.count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Quick search & sort bar when a group has many options */}
      {showSearchAndSort && (
        <div className="flex items-center gap-1.5 sm:gap-2">
          <div className="relative min-w-0 flex-1">
            <label htmlFor={searchInputId} className="visually-hidden">
              Tìm nhanh gói dịch vụ
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id={searchInputId}
              data-testid="variant-search-input"
              type="search"
              value={filterText}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Tìm nhanh gói..."
              className="h-9 w-full rounded-xl border border-slate-200 bg-white pr-8 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[var(--accent-primary)] focus:outline-none dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-white"
            />
            {filterText && (
              <button
                type="button"
                aria-label="Xóa từ khóa tìm gói"
                onClick={() => setFilterText("")}
                className="absolute top-1/2 right-1 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            data-testid="variant-sort-price"
            aria-pressed={sortByPriceAsc}
            onClick={() => setSortByPriceAsc((prev) => !prev)}
            className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-semibold transition ${
              sortByPriceAsc
                ? "border-[var(--accent-primary)] bg-blue-50 text-[var(--accent-primary)] dark:bg-blue-500/15 dark:text-blue-300"
                : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-300"
            }`}
          >
            <ArrowUpDown className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="sm:hidden">Giá tăng</span>
            <span className="hidden sm:inline">Giá thấp → cao</span>
          </button>
        </div>
      )}

      {/* Package Grid */}
      {visibleSiblings.length === 0 ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-3 py-3 text-xs text-slate-600 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-300">
          <span>
            {filterText.trim()
              ? `Không tìm thấy gói khớp "${filterText.trim()}".`
              : "Không có gói nào trong nhóm lọc này."}
          </span>
          <button
            type="button"
            onClick={() => {
              setFilterText("");
              setActiveSubBucket("all");
            }}
            className="shrink-0 font-semibold text-[var(--accent-primary)] hover:underline"
          >
            Xem tất cả
          </button>
        </div>
      ) : mode === "single" ? (
        <div className="space-y-2">
        <div
          role="group"
          aria-label="Danh sách gói dịch vụ"
          className={`grid grid-cols-2 gap-1.5 sm:gap-2.5 ${
            useScrollViewport
              ? "sm:scroll-panel sm:max-h-[360px] sm:overflow-y-auto sm:overscroll-contain sm:pr-1"
              : ""
          }`}
        >
          {visibleSiblings.map((item, idx) => {
            const sibling = item.raw;
            const isActive = sibling.id === activeProductId;
            const hideOnMobileCollapsed =
              canCollapseOnMobile &&
              !showAllMobile &&
              idx >= MOBILE_COLLAPSE_LIMIT &&
              !isActive;
            return (
              <button
                key={sibling.id}
                type="button"
                aria-pressed={isActive}
                data-variant-slug={sibling.slug}
                data-testid={`variant-option-${sibling.slug}`}
                onClick={() => handleSelectSingle(item)}
                className={`relative ${
                  hideOnMobileCollapsed ? "hidden sm:flex" : "flex"
                } min-h-12 flex-col items-start justify-between gap-1 overflow-hidden rounded-xl border px-2.5 py-2 text-left text-xs transition active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] sm:flex-row sm:items-center sm:gap-2 sm:px-3.5 sm:py-2.5 ${
                  isActive
                    ? "border-[var(--accent-primary)] bg-blue-50/80 text-slate-900 ring-1 ring-[var(--accent-primary)] shadow-xs dark:bg-blue-500/15 dark:text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-[#1447E6]/45 hover:text-slate-900 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-200 dark:hover:border-[#3B82F6]/60"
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
                <span className="min-w-0 pr-4">
                  <span className="flex flex-wrap items-center gap-1">
                    <span className="line-clamp-2 font-semibold leading-snug">
                      {item.displayLabel}
                    </span>
                    {item.savePercent > 0 && (
                      <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700 tabular-nums dark:bg-emerald-500/20 dark:text-emerald-300">
                        -{item.savePercent}%
                      </span>
                    )}
                    {item.volumeHint && (
                      <span className="hidden shrink-0 rounded bg-sky-100/90 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-sky-700 tabular-nums dark:bg-sky-500/20 dark:text-sky-300 sm:inline-block">
                        {item.volumeHint}
                      </span>
                    )}
                  </span>
                  {item.slaHint && (
                    <span className="mt-0.5 hidden truncate text-[10px] text-slate-500 dark:text-slate-400 sm:block">
                      {item.slaHint}
                    </span>
                  )}
                </span>
                <span className="shrink-0 font-mono text-[12px] font-bold text-[var(--accent-primary)] tabular-nums">
                  {item.isMaintenance ? (
                    <span className="text-rose-600">Bảo trì</span>
                  ) : !item.isOnSale ? (
                    <span className="text-slate-500">Tạm ngưng</span>
                  ) : !item.isPurchasable && !item.isFree ? (
                    <span className="text-amber-700">Hết hàng</span>
                  ) : item.isFree ? (
                    <span className="text-emerald-700">MIỄN PHÍ</span>
                  ) : (
                    `${item.effectivePrice.toLocaleString("vi-VN")} ₫`
                  )}
                </span>
              </button>
            );
          })}
        </div>
        {canCollapseOnMobile && (
          <button
            type="button"
            data-testid="variant-mobile-expand-btn"
            onClick={() => setShowAllMobile((prev) => !prev)}
            className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-[var(--accent-primary)] transition hover:bg-blue-50/70 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-blue-300 sm:hidden"
          >
            {showAllMobile ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Thu gọn danh sách gói</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Xem thêm {hiddenMobileCount} gói khác</span>
              </>
            )}
          </button>
        )}
        </div>
      ) : (
        <div className="space-y-2">
        <div
          data-testid="variant-multi-grid"
          className={`grid grid-cols-2 gap-1.5 sm:gap-2.5 ${
            useScrollViewport
              ? "sm:scroll-panel sm:max-h-[360px] sm:overflow-y-auto sm:overscroll-contain sm:pr-1"
              : ""
          }`}
        >
          {visibleSiblings.map((item, idx) => {
            const sibling = item.raw;
            const qty = selectedQtyById[sibling.id] ?? 0;
            const isSelected = qty > 0;
            const isDisabled = !item.isPurchasable;
            const hideOnMobileCollapsed =
              canCollapseOnMobile &&
              !showAllMobile &&
              idx >= MOBILE_COLLAPSE_LIMIT &&
              !isSelected;

            return (
              <div
                key={sibling.id}
                className={`${
                  hideOnMobileCollapsed ? "hidden sm:flex" : "flex"
                } flex-col justify-between gap-2 rounded-xl border p-2.5 text-xs transition sm:p-3 ${
                  isDisabled
                    ? "cursor-not-allowed border-slate-200 bg-slate-100/70 opacity-55 dark:border-[#272D3D] dark:bg-[#0D1321]/50"
                    : isSelected
                      ? "border-[var(--accent-primary)] bg-blue-50/80 text-slate-900 ring-1 ring-[var(--accent-primary)] shadow-xs dark:bg-blue-500/15 dark:text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:border-[#1447E6]/45 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-200"
                }`}
              >
                <button
                  type="button"
                  disabled={isDisabled}
                  aria-pressed={isSelected}
                  data-testid={`combo-option-${sibling.slug}`}
                  onClick={() => toggleSiblingInCombo(item)}
                  className="flex w-full items-start gap-2 text-left disabled:cursor-not-allowed"
                >
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                      isSelected
                        ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white"
                        : "border-slate-300 bg-white dark:border-slate-600 dark:bg-[#161F33]"
                    }`}
                  >
                    {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 block font-semibold leading-snug">
                      {item.displayLabel}
                    </span>
                    <span className="mt-0.5 block font-mono text-[11.5px] font-bold text-[var(--accent-primary)] tabular-nums">
                      {item.isMaintenance
                        ? "Bảo trì"
                        : !item.isOnSale
                          ? "Tạm ngưng"
                          : !item.isPurchasable
                            ? "Hết hàng"
                            : `${item.effectivePrice.toLocaleString("vi-VN")} ₫`}
                    </span>
                  </span>
                </button>

                {isSelected && item.maxQty > 1 && (
                  <div className="flex items-center justify-between gap-1 border-t border-blue-200/70 pt-1.5 dark:border-blue-500/25">
                    <span className="shrink-0 whitespace-nowrap text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                      <span className="sm:hidden">SL</span>
                      <span className="hidden sm:inline">Số lượng</span>
                    </span>
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Giảm số lượng ${item.label}`}
                        onClick={() => stepSiblingQty(item, -1)}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:bg-[#161F33] dark:text-slate-200"
                      >
                        <Minus className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <span className="min-w-5 text-center font-mono text-[11px] font-bold tabular-nums">
                        {qty}
                      </span>
                      <button
                        type="button"
                        disabled={qty >= item.maxQty}
                        aria-label={`Tăng số lượng ${item.label}`}
                        onClick={() => stepSiblingQty(item, 1)}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] disabled:opacity-40 dark:border-[#272D3D] dark:bg-[#161F33] dark:text-slate-200"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {canCollapseOnMobile && (
          <button
            type="button"
            data-testid="variant-mobile-expand-btn"
            onClick={() => setShowAllMobile((prev) => !prev)}
            className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-[var(--accent-primary)] transition hover:bg-blue-50/70 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-blue-300 sm:hidden"
          >
            {showAllMobile ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Thu gọn danh sách gói</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Xem thêm {hiddenMobileCount} gói khác</span>
              </>
            )}
          </button>
        )}
        </div>
      )}

      {/* Live Multi-Package Combo Summary Bar */}
      {mode === "multi" && (
        <div
          data-testid="variant-combo-bar"
          className="space-y-2.5 rounded-xl border border-blue-200 bg-white p-3 text-xs shadow-2xs dark:border-blue-500/35 dark:bg-[#0D1321]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 dark:text-white tabular-nums">
                {selectedEntries.length > 0
                  ? `Đã chọn ${selectedEntries.length} gói (${comboTotalUnits} suất)`
                  : "Chưa chọn gói nào"}
              </p>
              {walletAfterCombo !== null && selectedEntries.length > 0 && (
                <p
                  className={`mt-0.5 font-mono text-[11px] font-medium tabular-nums ${
                    walletAfterCombo >= 0
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-amber-700 dark:text-amber-300"
                  }`}
                >
                  {walletAfterCombo >= 0
                    ? `Ví còn ${walletAfterCombo.toLocaleString("vi-VN")} ₫ sau thanh toán`
                    : `Ví còn thiếu ${Math.abs(walletAfterCombo).toLocaleString("vi-VN")} ₫`}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              {selectedEntries.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedQtyById({});
                    setComboFeedback(null);
                  }}
                  className="text-[11px] font-medium text-slate-500 hover:text-rose-600 hover:underline"
                >
                  Bỏ chọn
                </button>
              )}
              <span
                data-testid="variant-combo-total"
                className="font-mono text-base font-bold text-[var(--accent-primary)] tabular-nums"
              >
                {comboTotalPrice.toLocaleString("vi-VN")} ₫
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              data-testid="variant-combo-checkout-btn"
              disabled={selectedEntries.length === 0}
              onClick={() => commitComboToCart(true)}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3.5 py-2 text-xs font-semibold text-white transition hover:opacity-95 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <span>
                Đặt {selectedEntries.length > 0 ? `${selectedEntries.length} gói` : "combo"} ngay
              </span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-testid="variant-combo-add-btn"
              disabled={selectedEntries.length === 0}
              onClick={() => commitComboToCart(false)}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 dark:border-[#272D3D] dark:bg-[#161F33] dark:text-slate-100"
            >
              <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Thêm vào giỏ</span>
            </button>
          </div>

          {comboFeedback && (
            <div
              role="status"
              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-[11px] ${
                comboFeedback.tone === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/10 dark:text-emerald-200"
                  : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-200"
              }`}
            >
              <span>{comboFeedback.text}</span>
              <Link
                href="/cart"
                className="shrink-0 font-bold underline hover:opacity-80"
              >
                Mở Giỏ hàng
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
