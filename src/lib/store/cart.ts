"use client";

import { useSyncExternalStore } from "react";
import type {
  GameServiceType,
  ProductMode,
  ServiceFieldConfig,
  VolumeTierConfig,
} from "@/lib/supabase/types";
import {
  parseServiceFields,
  parseVolumeTiers,
} from "@/lib/utils/credential-format";
import { MAX_PURCHASE_QUANTITY } from "@/lib/constants/order";
import { isSensitiveServiceField } from "@/lib/validation/service-inputs";

export { isSensitiveServiceField };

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
  autoDeliveryKind?: "key_pool" | "fixed";
  hasFiniteStock?: boolean;
  gameServiceType?: GameServiceType | null;
  accountCode?: string | null;
  variantLabel?: string | null;
  servicePrerequisite?: string | null;
  quantity: number;
  customerNote: string;
  serviceInputs: Record<string, string>;
  addedAt: number;
  isAvailable?: boolean;
  unavailableReason?: string | null;
}

export function getCartItemMaxQuantity(
  item: Pick<
    CartItem,
    | "productMode"
    | "allowPreorder"
    | "availableKeys"
    | "autoDeliveryKind"
    | "hasFiniteStock"
  >
): number {
  if (
    item.productMode === "paid_auto" &&
    item.autoDeliveryKind !== "fixed" &&
    !item.allowPreorder
  ) {
    return Math.min(MAX_PURCHASE_QUANTITY, Math.max(0, item.availableKeys));
  }
  if (item.hasFiniteStock) {
    return Math.min(MAX_PURCHASE_QUANTITY, Math.max(0, item.availableKeys));
  }
  return MAX_PURCHASE_QUANTITY;
}

const STORAGE_KEY = "hloi_cart_v1";
const MAX_CART_ITEMS = 10;
const EMPTY_CART: CartItem[] = [];

const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedParsed: CartItem[] = EMPTY_CART;
// In-memory RAM-only map for sensitive service fields (never written to localStorage/sessionStorage)
const volatileSecretsByProductId = new Map<string, Record<string, string>>();

function splitServiceInputs(
  serviceFields: readonly ServiceFieldConfig[],
  rawInputs: Record<string, string> | undefined
): {
  persistable: Record<string, string>;
  volatileOnly: Record<string, string>;
} {
  const persistable: Record<string, string> = {};
  const volatileOnly: Record<string, string> = {};
  if (!rawInputs || typeof rawInputs !== "object") {
    return { persistable, volatileOnly };
  }
  const labelById = new Map(serviceFields.map((f) => [f.id, f.label]));
  for (const [key, val] of Object.entries(rawInputs)) {
    if (typeof val !== "string") continue;
    const clipped = val.slice(0, 500);
    if (isSensitiveServiceField(key, labelById.get(key))) {
      if (clipped.length > 0) {
        volatileOnly[key] = clipped;
      }
    } else {
      persistable[key] = clipped;
    }
  }
  return { persistable, volatileOnly };
}

function subscribeHydrationNoop(): () => void {
  return () => {};
}

export function useCartHydrated(): boolean {
  return useSyncExternalStore(
    subscribeHydrationNoop,
    () => true,
    () => false
  );
}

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
      ? Math.min(MAX_PURCHASE_QUANTITY, Math.max(1, quantityRaw))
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

    const parsedServiceFields = parseServiceFields(obj.serviceFields);
    const labelById = new Map(
      parsedServiceFields.map((f) => [f.id, f.label])
    );

    const cleanInputs: Record<string, string> = {};
    if (
      obj.serviceInputs &&
      typeof obj.serviceInputs === "object" &&
      !Array.isArray(obj.serviceInputs)
    ) {
      for (const [k, v] of Object.entries(obj.serviceInputs)) {
        if (typeof v === "string" && !isSensitiveServiceField(k, labelById.get(k))) {
          cleanInputs[k] = v.slice(0, 500);
        }
      }
    }
    const volatileInputs = volatileSecretsByProductId.get(productId);
    const mergedInputs = volatileInputs
      ? { ...cleanInputs, ...volatileInputs }
      : cleanInputs;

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
      serviceFields: parsedServiceFields,
      slaHours:
        typeof obj.slaHours === "number" && Number.isFinite(obj.slaHours)
          ? obj.slaHours
          : null,
      slaLabel: typeof obj.slaLabel === "string" ? obj.slaLabel : "",
      allowPreorder: obj.allowPreorder === true,
      availableKeys,
      autoDeliveryKind: obj.autoDeliveryKind === "fixed" ? "fixed" : "key_pool",
      hasFiniteStock: obj.hasFiniteStock === true,
      gameServiceType:
        obj.gameServiceType === "account" ||
        obj.gameServiceType === "account_random" ||
        obj.gameServiceType === "item" ||
        obj.gameServiceType === "boosting" ||
        obj.gameServiceType === "other"
          ? obj.gameServiceType
          : null,
      accountCode:
        typeof obj.accountCode === "string" && obj.accountCode.trim()
          ? obj.accountCode.trim().slice(0, 32)
          : null,
      variantLabel:
        typeof obj.variantLabel === "string" && obj.variantLabel.trim()
          ? obj.variantLabel.trim().slice(0, 60)
          : null,
      servicePrerequisite:
        typeof obj.servicePrerequisite === "string" &&
        obj.servicePrerequisite.trim()
          ? obj.servicePrerequisite.trim().slice(0, 240)
          : null,
      quantity,
      customerNote:
        typeof obj.customerNote === "string"
          ? obj.customerNote.slice(0, 500)
          : "",
      serviceInputs: mergedInputs,
      addedAt:
        typeof obj.addedAt === "number" && Number.isFinite(obj.addedAt)
          ? obj.addedAt
          : 0,
      isAvailable: obj.isAvailable !== false,
      unavailableReason:
        typeof obj.unavailableReason === "string" &&
        obj.unavailableReason.trim() !== ""
          ? obj.unavailableReason.trim()
          : null,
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

let storageListenerAttached = false;

function handleCartStorageEvent(event: StorageEvent) {
  if (event.key === STORAGE_KEY || event.key === null) {
    cachedRaw = null;
    emitCartChange();
  }
}

function subscribeCart(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === "undefined") {
    return () => {
      listeners.delete(listener);
    };
  }

  if (!storageListenerAttached) {
    window.addEventListener("storage", handleCartStorageEvent);
    storageListenerAttached = true;
  }

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && storageListenerAttached) {
      window.removeEventListener("storage", handleCartStorageEvent);
      storageListenerAttached = false;
    }
  };
}

function writeCartItems(next: CartItem[]): void {
  if (typeof window === "undefined") return;
  const trimmed = next.slice(0, MAX_CART_ITEMS);
  const activeIds = new Set(trimmed.map((item) => item.productId));
  for (const id of Array.from(volatileSecretsByProductId.keys())) {
    if (!activeIds.has(id)) {
      volatileSecretsByProductId.delete(id);
    }
  }

  const storageSafeItems: CartItem[] = [];
  const inMemoryItems: CartItem[] = [];

  for (const item of trimmed) {
    const { persistable, volatileOnly } = splitServiceInputs(
      item.serviceFields,
      item.serviceInputs
    );
    if (Object.keys(volatileOnly).length > 0) {
      volatileSecretsByProductId.set(item.productId, volatileOnly);
    } else {
      volatileSecretsByProductId.delete(item.productId);
    }
    storageSafeItems.push({
      ...item,
      serviceInputs: persistable,
    });
    inMemoryItems.push({
      ...item,
      serviceInputs:
        Object.keys(volatileOnly).length > 0
          ? { ...persistable, ...volatileOnly }
          : persistable,
    });
  }

  try {
    const serialized = JSON.stringify(storageSafeItems);
    window.localStorage.setItem(STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedParsed = inMemoryItems;
  } catch {
    cachedParsed = inMemoryItems;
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

export type AddToCartInput = Omit<
  CartItem,
  "addedAt" | "customerNote" | "serviceInputs" | "isAvailable" | "unavailableReason"
> & {
  customerNote?: string;
  serviceInputs?: Record<string, string>;
  /** When true, sets the exact requested quantity if the product already exists in cart instead of incrementing. */
  replaceQuantity?: boolean;
};

export interface AddToCartResult {
  ok: boolean;
  error?: string;
  reason?: "cart_full" | "out_of_stock" | "max_qty";
}

export function addToCart(input: AddToCartInput): AddToCartResult {
  const current = readCartSnapshot();
  const existingIdx = current.findIndex(
    (entry) => entry.productId === input.productId
  );

  const maxAllowed = getCartItemMaxQuantity(input);
  if (maxAllowed < 1) {
    return {
      ok: false,
      error: "Sản phẩm hiện tạm hết hàng trong kho.",
      reason: "out_of_stock",
    };
  }

  if (existingIdx === -1 && current.length >= MAX_CART_ITEMS) {
    return {
      ok: false,
      error: `Giỏ hàng tối đa ${MAX_CART_ITEMS} sản phẩm khác nhau.`,
      reason: "cart_full",
    };
  }

  const qtyToAdd = Math.min(maxAllowed, Math.max(1, Math.floor(input.quantity || 1)));

  if (existingIdx >= 0) {
    const existing = current[existingIdx];
    if (existing && !input.replaceQuantity && existing.quantity >= maxAllowed) {
      const stockLimited = maxAllowed < MAX_PURCHASE_QUANTITY;
      return {
        ok: false,
        error: stockLimited
          ? `Chỉ còn tối đa ${maxAllowed} sản phẩm khả dụng trong kho.`
          : `Mỗi sản phẩm tối đa ${MAX_PURCHASE_QUANTITY.toLocaleString("vi-VN")} đơn vị.`,
        reason: stockLimited ? "out_of_stock" : "max_qty",
      };
    }
    const updated = current.map((entry, idx) =>
      idx === existingIdx
        ? {
            ...entry,
            name: input.name,
            slug: input.slug,
            thumbnailUrl: input.thumbnailUrl,
            productMode: input.productMode,
            unitPrice: input.unitPrice,
            flashSalePrice: input.flashSalePrice,
            flashSaleEndsAt: input.flashSaleEndsAt,
            volumeTiers: input.volumeTiers,
            serviceFields: input.serviceFields,
            slaHours: input.slaHours,
            slaLabel: input.slaLabel,
            allowPreorder: input.allowPreorder,
            availableKeys: input.availableKeys,
            autoDeliveryKind: input.autoDeliveryKind ?? entry.autoDeliveryKind ?? "key_pool",
            hasFiniteStock: input.hasFiniteStock ?? entry.hasFiniteStock,
            gameServiceType: input.gameServiceType ?? entry.gameServiceType ?? null,
            accountCode: input.accountCode ?? entry.accountCode ?? null,
            variantLabel: input.variantLabel ?? entry.variantLabel ?? null,
            servicePrerequisite:
              input.servicePrerequisite ?? entry.servicePrerequisite ?? null,
            isAvailable: true,
            unavailableReason: null,
            quantity: input.replaceQuantity
              ? qtyToAdd
              : Math.min(maxAllowed, entry.quantity + qtyToAdd),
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

  const { replaceQuantity: _replaceQuantity, ...cartPayload } = input;
  void _replaceQuantity;
  const nextItem: CartItem = {
    ...cartPayload,
    quantity: qtyToAdd,
    customerNote: input.customerNote ?? "",
    serviceInputs: input.serviceInputs ?? {},
    addedAt: Date.now(),
    isAvailable: true,
    unavailableReason: null,
  };
  writeCartItems([...current, nextItem]);
  return { ok: true };
}

export function updateCartItem(
  productId: string,
  patch: Partial<Pick<CartItem, "quantity" | "customerNote" | "serviceInputs">>
): void {
  const current = readCartSnapshot();
  const updated = current.map((entry) => {
    if (entry.productId !== productId) return entry;
    const maxAllowed = Math.max(1, getCartItemMaxQuantity(entry));
    const nextQty =
      typeof patch.quantity === "number"
        ? Math.min(maxAllowed, Math.max(1, Math.floor(patch.quantity)))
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

export interface CartCatalogSyncSnapshot {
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
  autoDeliveryKind?: "key_pool" | "fixed";
  hasFiniteStock?: boolean;
  gameServiceType?: GameServiceType | null;
  accountCode?: string | null;
  variantLabel?: string | null;
  servicePrerequisite?: string | null;
  isAvailable: boolean;
  unavailableReason: string | null;
}

export function syncCartCatalogProducts(
  snapshots: CartCatalogSyncSnapshot[],
  missingIds: string[] = []
): void {
  const current = readCartSnapshot();
  if (current.length === 0) return;

  const byId = new Map(snapshots.map((s) => [s.productId, s]));
  const missingSet = new Set(missingIds);
  let changed = false;

  const next = current.map((entry) => {
    if (missingSet.has(entry.productId)) {
      const reason = "Sản phẩm đã ngừng hiển thị hoặc không còn tồn tại.";
      if (entry.isAvailable !== false || entry.unavailableReason !== reason) {
        changed = true;
        return {
          ...entry,
          isAvailable: false,
          unavailableReason: reason,
        };
      }
      return entry;
    }

    const snap = byId.get(entry.productId);
    if (!snap) return entry;

    const autoDeliveryKind =
      snap.autoDeliveryKind ?? entry.autoDeliveryKind ?? "key_pool";
    const hasFiniteStock = snap.hasFiniteStock ?? entry.hasFiniteStock;
    const maxAllowed = Math.max(
      1,
      getCartItemMaxQuantity({
        productMode: snap.productMode,
        allowPreorder: snap.allowPreorder,
        availableKeys: snap.availableKeys,
        autoDeliveryKind,
        hasFiniteStock,
      })
    );
    const clampedQty = snap.isAvailable
      ? Math.min(entry.quantity, maxAllowed)
      : entry.quantity;

    const isRedactedHidden = !snap.isAvailable && !snap.name;
    const updatedEntry: CartItem = {
      ...entry,
      slug: isRedactedHidden ? entry.slug : snap.slug,
      name: isRedactedHidden ? entry.name : snap.name,
      thumbnailUrl: isRedactedHidden ? entry.thumbnailUrl : snap.thumbnailUrl,
      productMode: isRedactedHidden ? entry.productMode : snap.productMode,
      unitPrice: isRedactedHidden ? entry.unitPrice : snap.unitPrice,
      flashSalePrice: isRedactedHidden ? entry.flashSalePrice : snap.flashSalePrice,
      flashSaleEndsAt: isRedactedHidden ? entry.flashSaleEndsAt : snap.flashSaleEndsAt,
      volumeTiers: isRedactedHidden ? entry.volumeTiers : snap.volumeTiers,
      serviceFields: isRedactedHidden ? entry.serviceFields : snap.serviceFields,
      slaHours: isRedactedHidden ? entry.slaHours : snap.slaHours,
      slaLabel: isRedactedHidden ? entry.slaLabel : snap.slaLabel,
      allowPreorder: snap.allowPreorder,
      availableKeys: snap.availableKeys,
      autoDeliveryKind,
      hasFiniteStock,
      gameServiceType: isRedactedHidden
        ? entry.gameServiceType
        : (snap.gameServiceType ?? entry.gameServiceType ?? null),
      accountCode: isRedactedHidden
        ? entry.accountCode
        : (snap.accountCode ?? entry.accountCode ?? null),
      variantLabel: isRedactedHidden
        ? entry.variantLabel
        : (snap.variantLabel ?? entry.variantLabel ?? null),
      servicePrerequisite: isRedactedHidden
        ? entry.servicePrerequisite
        : (snap.servicePrerequisite ?? entry.servicePrerequisite ?? null),
      quantity: clampedQty,
      isAvailable: snap.isAvailable,
      unavailableReason: snap.unavailableReason,
    };

    if (JSON.stringify(updatedEntry) !== JSON.stringify(entry)) {
      changed = true;
    }
    return updatedEntry;
  });

  if (changed) {
    writeCartItems(next);
  }
}

export function removeFromCart(productId: string): void {
  const current = readCartSnapshot();
  writeCartItems(current.filter((entry) => entry.productId !== productId));
}

export function removeMultipleFromCart(productIds: readonly string[]): void {
  if (productIds.length === 0) return;
  const idSet = new Set(productIds);
  const current = readCartSnapshot();
  writeCartItems(current.filter((entry) => !idSet.has(entry.productId)));
}

export function clearCart(): void {
  writeCartItems([]);
}

export interface SharedBoostingAccountInput {
  gameUsername?: string;
  gamePassword?: string;
  backupCode?: string;
}

export function isBoostingAccountFieldMatch(
  field: Pick<ServiceFieldConfig, "id" | "label">,
  slot: "username" | "password" | "backup"
): boolean {
  const id = field.id.trim().toLowerCase();
  const label = field.label.trim().toLowerCase();
  if (slot === "username") {
    return (
      id === "game_username" ||
      id === "roblox_username" ||
      (id.includes("username") && !id.includes("pass")) ||
      label.includes("tài khoản roblox") ||
      label.includes("tên đăng nhập roblox")
    );
  }
  if (slot === "password") {
    return (
      id === "game_password" ||
      id === "roblox_password" ||
      id.includes("password") ||
      label.includes("mật khẩu")
    );
  }
  return (
    id === "backup_code" ||
    id === "ma_du_phong" ||
    id.includes("backup") ||
    id.includes("2fa") ||
    label.includes("mã dự phòng") ||
    label.includes("2fa")
  );
}

/**
 * Syncs a buyer's Roblox account credentials once across all eligible boosting items in the cart.
 * Sensitive values (password / backup code) are automatically kept RAM-only by writeCartItems().
 */
export function applySharedBoostingCredentialsToCart(
  input: SharedBoostingAccountInput
): number {
  const current = readCartSnapshot();
  if (current.length === 0) return 0;

  const username = input.gameUsername?.trim() ?? "";
  const password = input.gamePassword ?? "";
  const backup = input.backupCode?.trim() ?? "";
  if (!username && !password && !backup) return 0;

  let updatedCount = 0;
  const next = current.map((entry) => {
    const isBoostingOrder =
      entry.gameServiceType === "boosting" ||
      entry.serviceFields.some((field) =>
        isBoostingAccountFieldMatch(field, "password")
      );
    if (
      entry.isAvailable === false ||
      entry.productMode !== "service" ||
      entry.serviceFields.length === 0 ||
      !isBoostingOrder
    ) {
      return entry;
    }

    const nextInputs = { ...entry.serviceInputs };
    let matchedItem = false;

    for (const field of entry.serviceFields) {
      if (username && isBoostingAccountFieldMatch(field, "username")) {
        nextInputs[field.id] = username;
        matchedItem = true;
      } else if (password && isBoostingAccountFieldMatch(field, "password")) {
        nextInputs[field.id] = password;
        matchedItem = true;
      } else if (backup && isBoostingAccountFieldMatch(field, "backup")) {
        nextInputs[field.id] = backup;
        matchedItem = true;
      }
    }

    if (!matchedItem) return entry;
    updatedCount += 1;
    return {
      ...entry,
      serviceInputs: nextInputs,
    };
  });

  if (updatedCount > 0) {
    writeCartItems(next);
  }
  return updatedCount;
}
