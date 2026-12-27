export interface Robux120hPackageSpec {
  slug: string;
  robuxNet: number;
  gamepassPrice: number;
  priceVnd: number;
  ratePer100: number;
  badge?: string;
}

export const ROBUX_120H_PACKAGE_SPECS: readonly Robux120hPackageSpec[] = [
  { slug: "bf-robux-120h-100", robuxNet: 100, gamepassPrice: 143, priceVnd: 25_000, ratePer100: 25_000 },
  { slug: "bf-robux-120h-200", robuxNet: 200, gamepassPrice: 286, priceVnd: 50_000, ratePer100: 25_000 },
  { slug: "bf-robux-120h-500", robuxNet: 500, gamepassPrice: 715, priceVnd: 115_000, ratePer100: 23_000 },
  {
    slug: "bf-robux-120h-1000",
    robuxNet: 1_000,
    gamepassPrice: 1_429,
    priceVnd: 210_000,
    ratePer100: 21_000,
    badge: "Phổ biến",
  },
  { slug: "bf-robux-120h-2000", robuxNet: 2_000, gamepassPrice: 2_858, priceVnd: 420_000, ratePer100: 21_000 },
  {
    slug: "bf-robux-120h-5000",
    robuxNet: 5_000,
    gamepassPrice: 7_143,
    priceVnd: 975_000,
    ratePer100: 19_500,
    badge: "Lợi nhất",
  },
  {
    slug: "bf-robux-120h-10000",
    robuxNet: 10_000,
    gamepassPrice: 14_286,
    priceVnd: 1_950_000,
    ratePer100: 19_500,
    badge: "-15%",
  },
] as const;

export interface RobloxScannedGamePass {
  id: number;
  name: string;
  price: number | null;
  isForSale: boolean;
  universeId: number | null;
  gameName: string | null;
  creatorId: number | null;
  creatorName: string | null;
  url: string;
}

/**
 * Roblox charges a 30% marketplace fee on GamePass sales (seller receives floor(price * 0.7)).
 * Returns the exact GamePass listing price needed to receive `netRobux` after 30% tax.
 */
export function calcRobux120hGamepassPrice(netRobux: number): number {
  if (!Number.isFinite(netRobux) || netRobux <= 0) return 0;
  const safeNet = Math.floor(netRobux);
  const candidate = Math.ceil(safeNet / 0.7);
  // Double-check against Roblox's Math.floor(price * 0.7) rounding
  return Math.floor(candidate * 0.7) >= safeNet ? candidate : candidate + 1;
}

export function calcNetRobuxFromGamepassPrice(gpPrice: number): number {
  if (!Number.isFinite(gpPrice) || gpPrice <= 0) return 0;
  return Math.floor(Math.floor(gpPrice) * 0.7);
}

export function buildRobloxGamePassUrl(gamePassId: number): string {
  return `https://www.roblox.com/game-pass/${Math.floor(gamePassId)}`;
}

const GAMEPASS_URL_ID_REGEX =
  /(?:https?:\/\/)?(?:www\.|web\.)?roblox\.com\/(?:[a-z]{2}\/)?game-pass\/(\d{1,15})(?:[/?#]|$)/i;
const BARE_GAMEPASS_ID_REGEX = /^\d{4,15}$/;

export function extractRobloxGamePassId(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isSafeInteger(raw) && raw > 0) {
    return raw;
  }
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 400) return null;

  const urlMatch = GAMEPASS_URL_ID_REGEX.exec(trimmed);
  if (urlMatch?.[1]) {
    const id = Number(urlMatch[1]);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }

  if (BARE_GAMEPASS_ID_REGEX.test(trimmed)) {
    const id = Number(trimmed);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }

  return null;
}

export function extractRobux120hTargetFromProduct(input: {
  slug?: string | null;
  name?: string | null;
  variantLabel?: string | null;
}): { robuxNet: number; gamepassPrice: number } | null {
  const slug = (input.slug ?? "").trim().toLowerCase();
  const exact = ROBUX_120H_PACKAGE_SPECS.find((spec) => spec.slug === slug);
  if (exact) {
    return {
      robuxNet: exact.robuxNet,
      gamepassPrice: exact.gamepassPrice,
    };
  }

  const slugMatch = /robux-120h-(\d{2,6})\b/i.exec(slug);
  if (slugMatch?.[1]) {
    const net = Number.parseInt(slugMatch[1], 10);
    if (Number.isFinite(net) && net >= 10 && net <= 500_000) {
      return {
        robuxNet: net,
        gamepassPrice: calcRobux120hGamepassPrice(net),
      };
    }
  }

  const text = `${input.variantLabel ?? ""} ${input.name ?? ""}`;
  if (!/robux/i.test(text) || !/120\s*h/i.test(`${slug} ${text}`)) {
    return null;
  }

  const amountMatch = /(\d{1,3}(?:[.,]\d{3})+|\d{2,6})\s*(?:robux|r\$)/i.exec(
    text
  );
  if (amountMatch?.[1]) {
    const net = Number.parseInt(amountMatch[1].replace(/[.,]/g, ""), 10);
    if (Number.isFinite(net) && net >= 10 && net <= 500_000) {
      return {
        robuxNet: net,
        gamepassPrice: calcRobux120hGamepassPrice(net),
      };
    }
  }

  return null;
}

export function isRobux120hGamepassField(
  fieldId: string,
  fieldLabel: string
): boolean {
  const idLower = fieldId.trim().toLowerCase();
  const labelLower = fieldLabel.trim().toLowerCase();
  return (
    idLower === "gamepass_link" ||
    idLower.includes("gamepass") ||
    labelLower.includes("link gamepass") ||
    labelLower.includes("gamepass roblox")
  );
}
