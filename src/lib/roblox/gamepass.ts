export interface Robux120hPackageSpec {
  slug: string;
  /** Gross Robux listed on the GamePass before Roblox's 30% tax (chưa qua thuế). */
  robuxGross: number;
  /** Net Robux the customer receives after 120h (floor(gamepassPrice * 0.7)). */
  robuxNet: number;
  /** Exact GamePass listing price the customer must create (= robuxGross for chưa qua thuế). */
  gamepassPrice: number;
  priceVnd: number;
  ratePer100: number;
  badge?: string;
}

/**
 * Robux 120h (Chưa qua thuế — khách tạo GamePass đúng bằng số Robux mua,
 * Roblox trừ thuế 30%, thực nhận 70% sau 120h):
 * - 100–500 R$: rate 22K / 100R$ (22K · 44K · 110K)
 * - 1.000–2.000 R$: rate 21K / 100R$ (210K · 420K)
 * - 5.000–10.000 R$: rate 20K / 100R$ (1.000K · 2.000K)
 */
export const ROBUX_120H_PACKAGE_SPECS: readonly Robux120hPackageSpec[] = [
  {
    slug: "bf-robux-120h-100",
    robuxGross: 100,
    robuxNet: 70,
    gamepassPrice: 100,
    priceVnd: 22_000,
    ratePer100: 22_000,
  },
  {
    slug: "bf-robux-120h-200",
    robuxGross: 200,
    robuxNet: 140,
    gamepassPrice: 200,
    priceVnd: 44_000,
    ratePer100: 22_000,
  },
  {
    slug: "bf-robux-120h-500",
    robuxGross: 500,
    robuxNet: 350,
    gamepassPrice: 500,
    priceVnd: 110_000,
    ratePer100: 22_000,
  },
  {
    slug: "bf-robux-120h-1000",
    robuxGross: 1_000,
    robuxNet: 700,
    gamepassPrice: 1_000,
    priceVnd: 210_000,
    ratePer100: 21_000,
    badge: "Phổ biến",
  },
  {
    slug: "bf-robux-120h-2000",
    robuxGross: 2_000,
    robuxNet: 1_400,
    gamepassPrice: 2_000,
    priceVnd: 420_000,
    ratePer100: 21_000,
  },
  {
    slug: "bf-robux-120h-5000",
    robuxGross: 5_000,
    robuxNet: 3_500,
    gamepassPrice: 5_000,
    priceVnd: 1_000_000,
    ratePer100: 20_000,
    badge: "Lợi nhất",
  },
  {
    slug: "bf-robux-120h-10000",
    robuxGross: 10_000,
    robuxNet: 7_000,
    gamepassPrice: 10_000,
    priceVnd: 2_000_000,
    ratePer100: 20_000,
    badge: "-9%",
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
 * Returns the exact GamePass listing price needed if someone wants a target net Robux after 30% tax.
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
}): { robuxGross: number; robuxNet: number; gamepassPrice: number } | null {
  const slug = (input.slug ?? "").trim().toLowerCase();
  const exact = ROBUX_120H_PACKAGE_SPECS.find((spec) => spec.slug === slug);
  if (exact) {
    return {
      robuxGross: exact.robuxGross,
      robuxNet: exact.robuxNet,
      gamepassPrice: exact.gamepassPrice,
    };
  }

  // Fallback for custom admin-created Robux 120h packages (chưa qua thuế: GP = amount, net = 70%)
  const slugMatch = /robux-120h-(\d{2,6})\b/i.exec(slug);
  if (slugMatch?.[1]) {
    const gross = Number.parseInt(slugMatch[1], 10);
    if (Number.isFinite(gross) && gross >= 10 && gross <= 500_000) {
      return {
        robuxGross: gross,
        robuxNet: calcNetRobuxFromGamepassPrice(gross),
        gamepassPrice: gross,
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
    const gross = Number.parseInt(amountMatch[1].replace(/[.,]/g, ""), 10);
    if (Number.isFinite(gross) && gross >= 10 && gross <= 500_000) {
      return {
        robuxGross: gross,
        robuxNet: calcNetRobuxFromGamepassPrice(gross),
        gamepassPrice: gross,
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
