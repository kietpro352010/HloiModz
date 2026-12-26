import { extractExplicitGameServiceType } from "@/lib/game/presets";
import type { ProductPublic } from "@/lib/supabase/types";

export type StoreSectionId =
  | "sec-robux"
  | "sec-cay-thue"
  | "sec-random-acc"
  | "sec-khac";

export interface StoreSectionMeta {
  id: StoreSectionId;
  title: string;
  quickLabel: string;
  shortLabel: string;
  description: string;
  tone: "emerald" | "blue" | "amber" | "slate";
}

export const STORE_MAIN_SECTIONS: readonly StoreSectionMeta[] = [
  {
    id: "sec-robux",
    title: "Robux, Gamepass & Trái Blox Fruits",
    quickLabel: "Robux & Gamepass",
    shortLabel: "Robux",
    description:
      "Robux 120h (100/200R$ giá cũ 25K/50K · từ 500R$ rate 23K → 19.5K), Gamepass & Gói Update 2026, 35 Trái Vĩnh Viễn & 21 Trái Rương.",
    tone: "emerald",
  },
  {
    id: "sec-cay-thue",
    title: "Cày Thuê Blox Fruits",
    quickLabel: "Cày Thuê",
    shortLabel: "Cày Thuê",
    description:
      "Đủ 9 chủ đề cày thuê sát giá thị trường (Level tặng Beli, Beli/Frag, Mastery/Raid, Vũ Khí/Leviathan, Race V4, Draco, Bounty, Quest Update 26/27 & Haki).",
    tone: "blue",
  },
  {
    id: "sec-random-acc",
    title: "Random Acc Blox Fruits",
    quickLabel: "Random Acc",
    shortLabel: "Random Acc",
    description:
      "3 hạng Acc Random Mini (9K), Pro (29K), Ultra (49K) & kho Acc giao TK|MK tự động 24/7.",
    tone: "amber",
  },
] as const;

export const STORE_OTHER_SECTION: StoreSectionMeta = {
  id: "sec-khac",
  title: "Sản phẩm & Dịch vụ khác",
  quickLabel: "Sản phẩm khác",
  shortLabel: "Khác",
  description: "Các sản phẩm và dịch vụ bổ sung đang mở bán tại cửa hàng.",
  tone: "slate",
};

export const ALL_STORE_SECTIONS: readonly StoreSectionMeta[] = [
  ...STORE_MAIN_SECTIONS,
  STORE_OTHER_SECTION,
] as const;

export function classifyProductStoreSection(
  product: Pick<
    ProductPublic,
    "slug" | "name" | "product_mode" | "product_specs"
  >
): StoreSectionId {
  const explicit = extractExplicitGameServiceType(product.product_specs);
  if (explicit === "item") return "sec-robux";
  if (explicit === "boosting") return "sec-cay-thue";
  if (explicit === "account_random" || explicit === "account") {
    return "sec-random-acc";
  }

  const blob = `${product.slug} ${product.name}`.toLowerCase();
  if (
    blob.includes("robux") ||
    blob.includes("gamepass") ||
    blob.includes("perm") ||
    blob.includes("vĩnh viễn") ||
    blob.includes("ruong") ||
    blob.includes("trái rương") ||
    blob.includes("scroll") ||
    blob.includes("2x exp") ||
    blob.includes("bundle") ||
    blob.includes("chromatic")
  ) {
    return "sec-robux";
  }
  if (
    blob.includes("random") ||
    blob.includes("acc ") ||
    blob.startsWith("acc-") ||
    blob.includes("bf-acc-")
  ) {
    return "sec-random-acc";
  }
  if (
    product.product_mode === "service" ||
    blob.includes("cày") ||
    blob.includes("cay-") ||
    blob.includes("bf-")
  ) {
    return "sec-cay-thue";
  }

  return "sec-khac";
}

export interface GroupedStoreSection {
  meta: StoreSectionMeta;
  products: ProductPublic[];
}

export function groupStoreProductsBySection(
  products: readonly ProductPublic[]
): GroupedStoreSection[] {
  const buckets = new Map<StoreSectionId, ProductPublic[]>();
  for (const meta of ALL_STORE_SECTIONS) {
    buckets.set(meta.id, []);
  }
  for (const product of products) {
    const secId = classifyProductStoreSection(product);
    buckets.get(secId)!.push(product);
  }
  return ALL_STORE_SECTIONS.map((meta) => ({
    meta,
    products: buckets.get(meta.id) ?? [],
  })).filter((entry) => entry.products.length > 0);
}
