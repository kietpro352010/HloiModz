"use client";

import { useSyncExternalStore } from "react";
import type { ProductMode } from "@/lib/supabase/types";

export interface SavedProductItem {
  id: string;
  slug: string;
  name: string;
  price: number;
  product_mode: ProductMode | null;
  badge_text: string | null;
  savedAt: number;
}

const STORAGE_KEY = "hloi_saved_products_v1";
const MAX_SAVED_PRODUCTS = 30;
const EMPTY_SAVED: SavedProductItem[] = [];

const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedParsed: SavedProductItem[] = EMPTY_SAVED;

function sanitizeItems(raw: unknown): SavedProductItem[] {
  if (!Array.isArray(raw)) return EMPTY_SAVED;
  const result: SavedProductItem[] = [];
  const seenSlugs = new Set<string>();

  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const slug = typeof obj.slug === "string" ? obj.slug.trim() : "";
    const id = typeof obj.id === "string" ? obj.id.trim() : "";
    const name = typeof obj.name === "string" ? obj.name.trim() : "";
    const price =
      typeof obj.price === "number" && Number.isFinite(obj.price) && obj.price >= 0
        ? obj.price
        : 0;
    const mode =
      obj.product_mode === "paid_manual" ||
      obj.product_mode === "paid_auto" ||
      obj.product_mode === "service" ||
      obj.product_mode === "free_link" ||
      obj.product_mode === "free_direct"
        ? obj.product_mode
        : null;
    const badge_text = typeof obj.badge_text === "string" ? obj.badge_text : null;
    const savedAt =
      typeof obj.savedAt === "number" && Number.isFinite(obj.savedAt)
        ? obj.savedAt
        : 0;

    if (!slug || !id || !name || seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);
    result.push({
      id,
      slug,
      name,
      price,
      product_mode: mode,
      badge_text,
      savedAt,
    });
    if (result.length >= MAX_SAVED_PRODUCTS) break;
  }

  return result;
}

function readSnapshot(): SavedProductItem[] {
  if (typeof window === "undefined") {
    return EMPTY_SAVED;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) {
      return cachedParsed;
    }
    cachedRaw = raw;
    if (!raw) {
      cachedParsed = EMPTY_SAVED;
      return cachedParsed;
    }
    const parsed = JSON.parse(raw) as unknown;
    cachedParsed = sanitizeItems(parsed);
    return cachedParsed;
  } catch {
    cachedRaw = null;
    cachedParsed = EMPTY_SAVED;
    return cachedParsed;
  }
}

function getServerSnapshot(): SavedProductItem[] {
  return EMPTY_SAVED;
}

function emitWishlistChange() {
  for (const listener of listeners) {
    listener();
  }
}

let storageListenerAttached = false;

function handleWishlistStorageEvent(event: StorageEvent) {
  if (event.key === STORAGE_KEY || event.key === null) {
    cachedRaw = null;
    emitWishlistChange();
  }
}

function subscribeWishlist(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === "undefined") {
    return () => {
      listeners.delete(listener);
    };
  }

  if (!storageListenerAttached) {
    window.addEventListener("storage", handleWishlistStorageEvent);
    storageListenerAttached = true;
  }

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && storageListenerAttached) {
      window.removeEventListener("storage", handleWishlistStorageEvent);
      storageListenerAttached = false;
    }
  };
}

function writeItems(next: SavedProductItem[]): void {
  if (typeof window === "undefined") return;
  const trimmed = next.slice(0, MAX_SAVED_PRODUCTS);
  try {
    const serialized = JSON.stringify(trimmed);
    window.localStorage.setItem(STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedParsed = trimmed;
  } catch {
    // Bỏ qua khi bộ nhớ trình duyệt bị khóa hoặc đầy
  }
  emitWishlistChange();
}

export function useSavedProducts(): SavedProductItem[] {
  return useSyncExternalStore(subscribeWishlist, readSnapshot, getServerSnapshot);
}

export function toggleSavedProduct(
  item: Omit<SavedProductItem, "savedAt">
): boolean {
  const current = readSnapshot();
  const exists = current.some((entry) => entry.slug === item.slug);
  if (exists) {
    writeItems(current.filter((entry) => entry.slug !== item.slug));
    return false;
  }
  writeItems([{ ...item, savedAt: Date.now() }, ...current]);
  return true;
}

export function removeSavedProduct(slug: string): void {
  const current = readSnapshot();
  const next = current.filter((entry) => entry.slug !== slug);
  if (next.length !== current.length) {
    writeItems(next);
  }
}

export function syncSavedProductPrices(
  latestBySlug: ReadonlyMap<string, number>
): void {
  if (latestBySlug.size === 0) return;
  const current = readSnapshot();
  if (current.length === 0) return;
  let changed = false;
  const next = current.map((entry) => {
    const freshPrice = latestBySlug.get(entry.slug);
    if (
      typeof freshPrice === "number" &&
      Number.isFinite(freshPrice) &&
      freshPrice >= 0 &&
      freshPrice !== entry.price
    ) {
      changed = true;
      return { ...entry, price: freshPrice };
    }
    return entry;
  });
  if (changed) {
    writeItems(next);
  }
}
