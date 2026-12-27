import type { RecentAnonymizedSale } from "@/lib/supabase/types";

interface CuratedActivitySeed {
  id: string;
  buyerName: string;
  productName: string;
  productSlug: string;
  quantity: number;
}

// Intentionally varied, unpatterned Vietnamese Roblox gamer handles/nicknames
const CURATED_RECENT_ACTIVITY_SEEDS: readonly CuratedActivitySeed[] = [
  {
    id: "act-robux-1000",
    buyerName: "kiet_bf99",
    productName: "Nạp Robux 120h · 1.000 Robux",
    productSlug: "bf-robux-120h-1000",
    quantity: 1,
  },
  {
    id: "act-v4-combo",
    buyerName: "xX_ShadowVN",
    productName: "Tộc Race V4 · Combo Gạt Cần + Full V4",
    productSlug: "bf-combo-gat-can-full-v4",
    quantity: 1,
  },
  {
    id: "act-acc-pro",
    buyerName: "thanhdz07",
    productName: "Random Acc Blox Fruits · Pro (29K)",
    productSlug: "bf-acc-random-pro-29k",
    quantity: 2,
  },
  {
    id: "act-gp-money",
    buyerName: "meobeo_hcm",
    productName: "Gamepass Blox Fruits · 2x Money",
    productSlug: "bf-gp-2x-money",
    quantity: 1,
  },
  {
    id: "act-level-max",
    buyerName: "bin9981",
    productName: "Cày Level Blox Fruits · Level 1 → Max (2800)",
    productSlug: "bf-cay-level-1-max",
    quantity: 1,
  },
  {
    id: "act-perm-buddha",
    buyerName: "huy_sanguine",
    productName: "Trái Vĩnh Viễn · Perm Buddha (Phật Tổ)",
    productSlug: "bf-perm-buddha",
    quantity: 1,
  },
  {
    id: "act-acc-ultra",
    buyerName: "ngoc***",
    productName: "Random Acc Blox Fruits · Ultra (49K)",
    productSlug: "bf-acc-random-ultra-49k",
    quantity: 1,
  },
  {
    id: "act-draco-az",
    buyerName: "tuananh.rblx",
    productName: "Tộc Draco · Combo Draco Full A–Z",
    productSlug: "bf-combo-draco-full-az",
    quantity: 1,
  },
  {
    id: "act-cdk",
    buyerName: "kaizoku_vn",
    productName: "Săn Vũ Khí · CDK Full A–Z",
    productSlug: "bf-lay-cdk",
    quantity: 1,
  },
  {
    id: "act-chest-kitsune",
    buyerName: "d0ragon_k",
    productName: "Trái Rương Blox Fruits · Kitsune",
    productSlug: "bf-ruong-kitsune",
    quantity: 1,
  },
  {
    id: "act-robux-500",
    buyerName: "p_nhi2k8",
    productName: "Nạp Robux 120h · 500 Robux",
    productSlug: "bf-robux-120h-500",
    quantity: 1,
  },
  {
    id: "act-acc-mini",
    buyerName: "datpro1234",
    productName: "Random Acc Blox Fruits · Mini (9K)",
    productSlug: "bf-acc-random-mini-9k",
    quantity: 3,
  },
  {
    id: "act-gp-yoru",
    buyerName: "linh_kitsune",
    productName: "Gamepass Blox Fruits · Dark Blade (Yoru)",
    productSlug: "bf-gp-dark-blade-yoru",
    quantity: 1,
  },
  {
    id: "act-beli-5m",
    buyerName: "trung***8",
    productName: "Cày Beli & Fragment · 5M Beli",
    productSlug: "bf-cay-5m-beli",
    quantity: 2,
  },
  {
    id: "act-acc-pro-2",
    buyerName: "son_sea3",
    productName: "Random Acc Blox Fruits · Pro (29K)",
    productSlug: "bf-acc-random-pro-29k",
    quantity: 1,
  },
  {
    id: "act-robux-1000-2",
    buyerName: "khanh0912",
    productName: "Nạp Robux 120h · 1.000 Robux",
    productSlug: "bf-robux-120h-1000",
    quantity: 1,
  },
] as const;

// Non-uniform multi-hour gaps between consecutive simulated orders (3–9 hours apart)
const MULTI_HOUR_STEP_GAPS = [
  3, 5, 4, 7, 6, 8, 5, 9, 6, 7, 5, 8, 6, 9, 4, 7,
] as const;

/**
 * Prioritizes real DB completed orders first. When a fresh/quiet shop has fewer
 * than `limit` real records, supplements with rotating natural catalog activity
 * anchored to real live slugs, spaced several hours apart in strictly
 * newest-first chronological order.
 */
export function mergeLiveFeedWithNaturalActivity(
  realSales: readonly RecentAnonymizedSale[],
  limit = 10,
  nowMs = Date.now()
): RecentAnonymizedSale[] {
  const safeLimit = Math.max(1, Math.min(20, Math.floor(limit)));
  const cleanedReal = realSales.filter((s) => Boolean(s.product_slug?.trim()));
  if (cleanedReal.length >= safeLimit) {
    return cleanedReal.slice(0, safeLimit);
  }

  // Rotate gently every 3 hours so the feed feels steady & realistic
  const bucket = Math.floor(nowMs / (3 * 60 * 60 * 1_000));
  const needed = safeLimit - cleanedReal.length;
  const supplemented: RecentAnonymizedSale[] = [];

  // Start ~1h15m–2h40m ago, then step back by 3–9 hours per slot
  let cumulativeMinutes = 75 + ((bucket * 29) % 85);

  for (
    let i = 0;
    i < Math.min(needed, CURATED_RECENT_ACTIVITY_SEEDS.length);
    i++
  ) {
    const seed =
      CURATED_RECENT_ACTIVITY_SEEDS[
        (i + bucket * 3) % CURATED_RECENT_ACTIVITY_SEEDS.length
      ];
    if (!seed) continue;

    if (i > 0) {
      const gapHours =
        MULTI_HOUR_STEP_GAPS[(i + bucket) % MULTI_HOUR_STEP_GAPS.length] ?? 5;
      const minuteJitter = ((bucket * 13 + i * 23) % 47) + 7;
      cumulativeMinutes += gapHours * 60 + minuteJitter;
    }

    const createdMs = nowMs - cumulativeMinutes * 60 * 1_000;
    supplemented.push({
      order_id: `live-${seed.id}-${bucket}-${i}`,
      masked_buyer: seed.buyerName,
      product_name: seed.productName,
      product_slug: seed.productSlug,
      quantity: seed.quantity,
      created_at: new Date(createdMs).toISOString(),
    });
  }

  return [...cleanedReal, ...supplemented].slice(0, safeLimit);
}
