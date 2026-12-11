import type {
  Json,
  ServiceFieldConfig,
  VolumeTierConfig,
} from "@/lib/supabase/types";
import { extractBase32TotpSecret } from "@/lib/utils/totp";

export interface StructuredCredentialField {
  label: string;
  value: string;
  isSecret: boolean;
  totpSecret?: string | null;
}

export interface ParsedCredentialResult {
  isStructured: boolean;
  raw: string;
  fields: StructuredCredentialField[];
}

export function parseStructuredCredential(
  rawValue: string
): ParsedCredentialResult {
  const raw = String(rawValue ?? "");
  if (!raw.includes("|")) {
    return { isStructured: false, raw, fields: [] };
  }

  const parts = raw.split("|").map((part) => part.trim());
  const nonEmptyCount = parts.filter((part) => part.length > 0).length;
  if (parts.length < 2 || nonEmptyCount < 2) {
    return { isStructured: false, raw, fields: [] };
  }

  const fields: StructuredCredentialField[] = [];
  if (parts[0]) {
    fields.push({
      label: "Tài khoản / Email",
      value: parts[0],
      isSecret: false,
    });
  }
  if (parts[1]) {
    fields.push({
      label: "Mật khẩu",
      value: parts[1],
      isSecret: true,
    });
  }
  if (parts[2]) {
    const totpSecret = extractBase32TotpSecret(parts[2]);
    fields.push({
      label: totpSecret ? "Khóa 2FA (TOTP 6 số)" : "Mã 2FA / Backup",
      value: parts[2],
      isSecret: true,
      totpSecret,
    });
  }
  const trailingNote = parts
    .slice(3)
    .filter((segment) => segment.length > 0)
    .join(" | ");
  if (trailingNote) {
    fields.push({
      label: "Ghi chú",
      value: trailingNote,
      isSecret: false,
    });
  }

  return {
    isStructured: fields.length >= 2,
    raw,
    fields,
  };
}

export function parseServiceFields(raw: Json | unknown): ServiceFieldConfig[] {
  if (!Array.isArray(raw)) return [];
  const result: ServiceFieldConfig[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < raw.length && result.length < 6; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const rawId =
      typeof obj.id === "string" && obj.id.trim().length > 0
        ? obj.id.trim()
        : `field_${i + 1}`;
    const label =
      typeof obj.label === "string" && obj.label.trim().length > 0
        ? obj.label.trim().slice(0, 80)
        : rawId;
    if (seenIds.has(rawId)) continue;
    seenIds.add(rawId);
    const placeholder =
      typeof obj.placeholder === "string"
        ? obj.placeholder.trim().slice(0, 120)
        : "";
    const required = typeof obj.required === "boolean" ? obj.required : true;
    result.push({ id: rawId, label, placeholder, required });
  }

  return result;
}

export function parseVolumeTiers(raw: Json | unknown): VolumeTierConfig[] {
  if (!Array.isArray(raw)) return [];
  const byQty = new Map<number, VolumeTierConfig>();

  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const minQty = Number(obj.min_qty);
    const unitPrice = Number(obj.unit_price);
    if (
      !Number.isInteger(minQty) ||
      minQty < 2 ||
      minQty > 10_000 ||
      !Number.isInteger(unitPrice) ||
      unitPrice < 0
    ) {
      continue;
    }
    const existing = byQty.get(minQty);
    if (!existing || unitPrice < existing.unit_price) {
      byQty.set(minQty, { min_qty: minQty, unit_price: unitPrice });
    }
  }

  return Array.from(byQty.values())
    .sort((a, b) => a.min_qty - b.min_qty)
    .slice(0, 5);
}

export interface EffectivePriceResolution {
  unitPrice: number;
  basePrice: number;
  isFlashSaleActive: boolean;
  flashSaleEndsAtMs: number | null;
  appliedTier: VolumeTierConfig | null;
}

export function resolveEffectiveUnitPriceClient(
  product: {
    price: number;
    flash_sale_price?: number | null;
    flash_sale_ends_at?: string | null;
    volume_tiers?: Json | VolumeTierConfig[] | null;
  },
  quantity = 1,
  nowMs = Date.now()
): EffectivePriceResolution {
  const safeBase = Math.max(0, Math.floor(product.price || 0));
  const safeQty = Math.max(1, Math.floor(quantity || 1));

  let effective = safeBase;
  let isFlashSaleActive = false;
  let flashSaleEndsAtMs: number | null = null;

  if (
    typeof product.flash_sale_price === "number" &&
    Number.isFinite(product.flash_sale_price) &&
    product.flash_sale_price >= 0 &&
    product.flash_sale_price < safeBase
  ) {
    const parsedEnd =
      product.flash_sale_ends_at && product.flash_sale_ends_at.trim() !== ""
        ? Date.parse(product.flash_sale_ends_at)
        : null;
    const endValid =
      parsedEnd === null ||
      (!Number.isNaN(parsedEnd) && parsedEnd > nowMs);

    if (endValid) {
      effective = product.flash_sale_price;
      isFlashSaleActive = true;
      flashSaleEndsAtMs = parsedEnd;
    }
  }

  const tiers = parseVolumeTiers(product.volume_tiers ?? []);
  let appliedTier: VolumeTierConfig | null = null;
  for (const tier of tiers) {
    if (tier.min_qty <= safeQty && tier.unit_price < effective) {
      effective = tier.unit_price;
      appliedTier = tier;
      isFlashSaleActive = false;
    }
  }

  return {
    unitPrice: effective,
    basePrice: safeBase,
    isFlashSaleActive,
    flashSaleEndsAtMs,
    appliedTier,
  };
}
