import type { RecentAnonymizedSale } from "@/lib/supabase/types";

interface CuratedActivitySeed {
  id: string;
  maskedBuyer: string;
  productName: string;
  productSlug: string;
  quantity: number;
}

const CURATED_RECENT_ACTIVITY_SEEDS: readonly CuratedActivitySeed[] = [
  {
    id: "act-robux-1000",
    maskedBuyer: "minh***09",
    productName: "Nạp Robux 120h · 1.000 Robux",
    productSlug: "bf-robux-120h-1000",
    quantity: 1,
  },
  {
    id: "act-v4-combo",
    maskedBuyer: "huy***2k8",
    productName: "Tộc Race V4 · Combo Gạt Cần + Full V4",
    productSlug: "bf-combo-gat-can-full-v4",
    quantity: 1,
  },
  {
    id: "act-acc-pro",
    maskedBuyer: "bao***14",
    productName: "Random Acc Blox Fruits · Pro (29K)",
    productSlug: "bf-acc-random-pro-29k",
    quantity: 2,
  },
  {
    id: "act-gp-money",
    maskedBuyer: "duc***vn",
    productName: "Gamepass Blox Fruits · 2x Money",
    productSlug: "bf-gp-2x-money",
    quantity: 1,
  },
  {
    id: "act-level-max",
    maskedBuyer: "nam***07",
    productName: "Cày Level Blox Fruits · Level 1 → Max (2800)",
    productSlug: "bf-cay-level-1-max",
    quantity: 1,
  },
  {
    id: "act-perm-buddha",
    maskedBuyer: "long***99",
    productName: "Trái Vĩnh Viễn · Perm Buddha (Phật Tổ)",
    productSlug: "bf-perm-buddha",
    quantity: 1,
  },
  {
    id: "act-acc-ultra",
    maskedBuyer: "quang***06",
    productName: "Random Acc Blox Fruits · Ultra (49K)",
    productSlug: "bf-acc-random-ultra-49k",
    quantity: 1,
  },
  {
    id: "act-draco-az",
    maskedBuyer: "tuan***12",
    productName: "Tộc Draco · Combo Draco Full A–Z",
    productSlug: "bf-combo-draco-full-az",
    quantity: 1,
  },
  {
    id: "act-cdk",
    maskedBuyer: "khang***08",
    productName: "Săn Vũ Khí · CDK Full A–Z",
    productSlug: "bf-lay-cdk",
    quantity: 1,
  },
  {
    id: "act-chest-kitsune",
    maskedBuyer: "phat***11",
    productName: "Trái Rương Blox Fruits · Kitsune",
    productSlug: "bf-ruong-kitsune",
    quantity: 1,
  },
] as const;

/**
 * Prioritizes real DB completed orders first. When a fresh/quiet shop has fewer
 * than `limit` real records, supplements with rotating natural catalog activity
 * anchored to real live slugs in strictly newest-first chronological order.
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

  // Slowly rotate starting offset every 10 minutes so the feed stays fresh across visits
  const bucket = Math.floor(nowMs / (10 * 60 * 1_000));
  const needed = safeLimit - cleanedReal.length;
  const supplemented: RecentAnonymizedSale[] = [];

  for (let i = 0; i < Math.min(needed, CURATED_RECENT_ACTIVITY_SEEDS.length); i++) {
    const seed =
      CURATED_RECENT_ACTIVITY_SEEDS[
        (i + bucket) % CURATED_RECENT_ACTIVITY_SEEDS.length
      ];
    if (!seed) continue;
    // Strictly increasing minutes-ago per slot: [2..5], [9..12], [16..19], ...
    const minutesAgo = 2 + i * 7 + ((bucket + i * 3) % 4);
    const createdMs = nowMs - minutesAgo * 60 * 1_000;
    supplemented.push({
      order_id: `live-${seed.id}-${bucket}`,
      masked_buyer: seed.maskedBuyer,
      product_name: seed.productName,
      product_slug: seed.productSlug,
      quantity: seed.quantity,
      created_at: new Date(createdMs).toISOString(),
    });
  }

  return [...cleanedReal, ...supplemented].slice(0, safeLimit);
}
