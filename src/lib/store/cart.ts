"use client";

import { useSyncExternalStore } from "react";
import type {
  ProductMode,
  ServiceFieldConfig,
  VolumeTierConfig,
} from "@/lib/supabase/types";
import {
  parseServiceFields,
  parseVolumeTiers,
} from "@/lib/utils/credential-format";

export interface CartItem {
  productId: string;
  slug: string;
  name: string;
  thumbnailUrl: string | null;
  productMode: Exclude<ProductMode, "free_link" | "free_direct">;
  unitPrice: number;
  flashSalePrice: number | null;
  flashSaleEndsAt: string | null;
  volumeTiers: VolumeTierConfig[];
  serviceFields: ServiceFieldConfig[];
  slaHours: number | null;
  slaLabel: string;
  allowPreorder: boolean;
  availableKeys: number;
  quantity: number;
  customerNote: string;
  serviceInputs: Record<string, string>;
  addedAt: number;
}

const STORAGE_KEY = "hloi_cart_v1";
const MAX_CART_ITEMS = 10;
const EMPTY_CART: CartItem[] = [];

const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedParsed: CartItem[] = EMPTY_CART;

function isPaidOrServiceMode(
  mode: unknown
): mode is Exclude<ProductMode, "free_link" | "free_direct"> {
  return (
    mode === "paid_auto" || mode === "paid_manual" || mode === "service"
  );
}

function sanitizeCartItems(raw: unknown): CartItem[] {
  if (!Array.isArray(raw)) return EMPTY_CART;
  const result: CartItem[] = [];
  const seenIds = new Set<string>();

  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const productId =
      typeof obj.productId === "string" ? obj.productId.trim() : "";
    const slug = typeof obj.slug === "string" ? obj.slug.trim() : "";
    const name = typeof obj.name === "string" ? obj.name.trim() : "";
    if (!productId || !slug || !name || seenIds.has(productId)) continue;
    if (!isPaidOrServiceMode(obj.productMode)) continue;

    seenIds.add(productId);

    const quantityRaw = Number(obj.quantity);
    const quantity = Number.isInteger(quantityRaw)
      ? Math.min(10, Math.max(1, quantityRaw))
      : 1;
    const unitPriceRaw = Number(obj.unitPrice);
    const unitPrice =
      Number.isFinite(unitPriceRaw) && unitPriceRaw >= 0
        ? Math.floor(unitPriceRaw)
        : 0;
    const flashSalePriceRaw = obj.flashSalePrice;
    const flashSalePrice =
      typeof flashSalePriceRaw === "number" &&
      Number.isFinite(flashSalePriceRaw) &&
      flashSalePriceRaw >= 0
        ? Math.floor(flashSalePriceRaw)
        : null;
    const flashSaleEndsAt =
      typeof obj.flashSaleEndsAt === "string" && obj.flashSaleEndsAt.trim() !== ""
        ? obj.flashSaleEndsAt.trim()
        : null;
    const availableKeysRaw = Number(obj.availableKeys);
    const availableKeys =
      Number.isFinite(availableKeysRaw) && availableKeysRaw >= 0
        ? Math.floor(availableKeysRaw)
        : 0;

    const cleanInputs: Record<string, string> = {};
    if (
      obj.serviceInputs &&
      typeof obj.serviceInputs === "object" &&
      !Array.isArray(obj.serviceInputs)
    ) {
      for (const [k, v] of Object.entries(obj.serviceInputs)) {
        if (typeof v === "string") {
          cleanInputs[k] = v.slice(0, 500);
        }
      }
    }

    result.push({
      productId,
      slug,
      name,
      thumbnailUrl:
        typeof obj.thumbnailUrl === "string" ? obj.thumbnailUrl : null,
      productMode: obj.productMode,
      unitPrice,
      flashSalePrice,
      flashSaleEndsAt,
      volumeTiers: parseVolumeTiers(obj.volumeTiers),
      serviceFields: parseServiceFields(obj.serviceFields),
      slaHours:
        typeof obj.slaHours === "number" && Number.isFinite(obj.slaHours)
          ? obj.slaHours
          : null,
      slaLabel: typeof obj.slaLabel === "string" ? obj.slaLabel : "",
      allowPreorder: obj.allowPreorder === true,
      availableKeys,
      quantity,
      customerNote:
        typeof obj.customerNote === "string"
          ? obj.customerNote.slice(0, 500)
          : "",
      serviceInputs: cleanInputs,
      addedAt:
        typeof obj.addedAt === "number" && Number.isFinite(obj.addedAt)
          ? obj.addedAt
          : 0,
    });

    if (result.length >= MAX_CART_ITEMS) break;
  }

  return result;
}

function readCartSnapshot(): CartItem[] {
  if (typeof window === "undefined") return EMPTY_CART;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedParsed;
    cachedRaw = raw;
    if (!raw) {
      cachedParsed = EMPTY_CART;
      return cachedParsed;
    }
    cachedParsed = sanitizeCartItems(JSON.parse(raw) as unknown);
    return cachedParsed;
  } catch {
    cachedRaw = null;
    cachedParsed = EMPTY_CART;
    return cachedParsed;
  }
}

function getServerCartSnapshot(): CartItem[] {
  return EMPTY_CART;
}

function emitCartChange() {
  for (const listener of listeners) {
    listener();
  }
}

function subscribeCart(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === "undefined") {
    return () => {
      listeners.delete(listener);
    };
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      cachedRaw = null;
      listener();
    }
  };

  window.addEventListener("storage", handleStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", handleStorage);
  };
}

function writeCartItems(next: CartItem[]): void {
  if (typeof window === "undefined") return;
  const trimmed = next.slice(0, MAX_CART_ITEMS);
  try {
    const serialized = JSON.stringify(trimmed);
    window.localStorage.setItem(STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedParsed = trimmed;
  } catch {
    // Ignore when storage quota is exceeded or blocked
  }
  emitCartChange();
}

export function useCartItems(): CartItem[] {
  return useSyncExternalStore(
    subscribeCart,
    readCartSnapshot,
    getServerCartSnapshot
  );
}

export function useCartItemCount(): number {
  const items = useCartItems();
  return items.reduce((sum, item) => sum + item.quantity, 0);
}

export type AddToCartInput = Omit<CartItem, "addedAt" | "customerNote" | "serviceInputs"> & {
  customerNote?: string;
  serviceInputs?: Record<string, string>;
};

export function addToCart(input: AddToCartInput): { ok: boolean; error?: string } {
  const current = readCartSnapshot();
  const existingIdx = current.findIndex(
    (entry) => entry.productId === input.productId
  );

  if (existingIdx === -1 && current.length >= MAX_CART_ITEMS) {
    return {
      ok: false,
      error: `Giỏ hàng tối đa ${MAX_CART_ITEMS} sản phẩm khác nhau.`,
    };
  }

  const qtyToAdd = Math.min(10, Math.max(1, Math.floor(input.quantity || 1)));

  if (existingIdx >= 0) {
    const updated = current.map((entry, idx) =>
      idx === existingIdx
        ? {
            ...entry,
            name: input.name,
            slug: input.slug,
            thumbnailUrl: input.thumbnailUrl,
            unitPrice: input.unitPrice,
            flashSalePrice: input.flashSalePrice,
            flashSaleEndsAt: input.flashSaleEndsAt,
            volumeTiers: input.volumeTiers,
            serviceFields: input.serviceFields,
            slaHours: input.slaHours,
            slaLabel: input.slaLabel,
            allowPreorder: input.allowPreorder,
            availableKeys: input.availableKeys,
            quantity: Math.min(10, entry.quantity + qtyToAdd),
            customerNote: input.customerNote ?? entry.customerNote,
            serviceInputs:
              input.serviceInputs && Object.keys(input.serviceInputs).length > 0
                ? input.serviceInputs
                : entry.serviceInputs,
          }
        : entry
    );
    writeCartItems(updated);
    return { ok: true };
  }

  const nextItem: CartItem = {
    ...input,
    quantity: qtyToAdd,
    customerNote: input.customerNote ?? "",
    serviceInputs: input.serviceInputs ?? {},
    addedAt: Date.now(),
  };
  writeCartItems([nextItem, ...current]);
  return { ok: true };
}

export function updateCartItem(
  productId: string,
  patch: Partial<Pick<CartItem, "quantity" | "customerNote" | "serviceInputs">>
): void {
  const current = readCartSnapshot();
  const updated = current.map((entry) => {
    if (entry.productId !== productId) return entry;
    const nextQty =
      typeof patch.quantity === "number"
        ? Math.min(10, Math.max(1, Math.floor(patch.quantity)))
        : entry.quantity;
    return {
      ...entry,
      quantity: nextQty,
      customerNote:
        patch.customerNote !== undefined
          ? patch.customerNote.slice(0, 500)
          : entry.customerNote,
      serviceInputs:
        patch.serviceInputs !== undefined
          ? patch.serviceInputs
          : entry.serviceInputs,
    };
  });
  writeCartItems(updated);
}

export function removeFromCart(productId: string): void {
  const current = readCartSnapshot();
  writeCartItems(current.filter((entry) => entry.productId !== productId));
}

export function clearCart(): void {
  writeCartItems([]);
}
