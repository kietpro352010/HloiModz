"use client";

import { useSyncExternalStore } from "react";
import type { ProductMode } from "@/lib/supabase/types";

export interface RecentlyViewedItem {
  id: string;
  slug: string;
  name: string;
  price: number;
  product_mode: ProductMode | null;
  badge_text: string | null;
  viewedAt: number;
}

export const RECENTLY_VIEWED_STORAGE_KEY = "hloi_recently_viewed_v1";
export const RECENTLY_VIEWED_CHANGE_EVENT = "hloi:recently-viewed-change";
export const MAX_RECENTLY_VIEWED = 8;

const EMPTY_ITEMS: RecentlyViewedItem[] = [];
const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedParsed: RecentlyViewedItem[] = EMPTY_ITEMS;

function sanitizeItems(raw: unknown): RecentlyViewedItem[] {
  if (!Array.isArray(raw)) return EMPTY_ITEMS;
  const result: RecentlyViewedItem[] = [];
  const seenSlugs = new Set<string>();

  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const id = typeof obj.id === "string" ? obj.id.trim() : "";
    const slug = typeof obj.slug === "string" ? obj.slug.trim() : "";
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
    const badge_text =
      typeof obj.badge_text === "string" ? obj.badge_text : null;
    const viewedAt =
      typeof obj.viewedAt === "number" && Number.isFinite(obj.viewedAt)
        ? obj.viewedAt
        : 0;

    if (!id || !slug || !name || seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);
    result.push({
      id,
      slug,
      name,
      price,
      product_mode: mode,
      badge_text,
      viewedAt,
    });
    if (result.length >= MAX_RECENTLY_VIEWED) break;
  }

  return result;
}

export function readRecentlyViewed(): RecentlyViewedItem[] {
  if (typeof window === "undefined" || !window.localStorage) {
    return EMPTY_ITEMS;
  }
  try {
    const raw = window.localStorage.getItem(RECENTLY_VIEWED_STORAGE_KEY);
    if (raw === cachedRaw) {
      return cachedParsed;
    }
    cachedRaw = raw;
    if (!raw) {
      cachedParsed = EMPTY_ITEMS;
      return cachedParsed;
    }
    cachedParsed = sanitizeItems(JSON.parse(raw) as unknown);
    return cachedParsed;
  } catch {
    cachedRaw = null;
    cachedParsed = EMPTY_ITEMS;
    return cachedParsed;
  }
}

function getServerSnapshot(): RecentlyViewedItem[] {
  return EMPTY_ITEMS;
}

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    try {
      window.dispatchEvent(new Event(RECENTLY_VIEWED_CHANGE_EVENT));
    } catch {
      // Ignore synthetic environments lacking CustomEvent/Event dispatch
    }
  }
}

let storageListenerAttached = false;

function handleRecentlyViewedStorageEvent(event: StorageEvent) {
  if (event.key === RECENTLY_VIEWED_STORAGE_KEY || event.key === null) {
    cachedRaw = null;
    for (const listener of listeners) {
      listener();
    }
  }
}

export function subscribeRecentlyViewed(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === "undefined") {
    return () => {
      listeners.delete(listener);
    };
  }

  if (!storageListenerAttached) {
    window.addEventListener("storage", handleRecentlyViewedStorageEvent);
    storageListenerAttached = true;
  }

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && storageListenerAttached) {
      window.removeEventListener("storage", handleRecentlyViewedStorageEvent);
      storageListenerAttached = false;
    }
  };
}

function writeItems(next: RecentlyViewedItem[]): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  const trimmed = next.slice(0, MAX_RECENTLY_VIEWED);
  try {
    const serialized = JSON.stringify(trimmed);
    window.localStorage.setItem(RECENTLY_VIEWED_STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedParsed = trimmed;
  } catch {
    // Ignore quota or restricted storage errors
  }
  emitChange();
}

export function useRecentlyViewed(): RecentlyViewedItem[] {
  return useSyncExternalStore(
    subscribeRecentlyViewed,
    readRecentlyViewed,
    getServerSnapshot
  );
}

export function recordRecentlyViewed(
  item: Omit<RecentlyViewedItem, "viewedAt">
): void {
  const slug = item.slug.trim();
  const id = item.id.trim();
  const name = item.name.trim();
  if (!slug || !id || !name) return;

  const current = readRecentlyViewed().filter((entry) => entry.slug !== slug);
  writeItems([
    {
      id,
      slug,
      name,
      price: item.price,
      product_mode: item.product_mode,
      badge_text: item.badge_text,
      viewedAt: Date.now(),
    },
    ...current,
  ]);
}

export function clearRecentlyViewed(): void {
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.removeItem(RECENTLY_VIEWED_STORAGE_KEY);
    } catch {
      // Ignore restricted storage failures
    }
  }
  cachedRaw = null;
  cachedParsed = EMPTY_ITEMS;
  emitChange();
}

export function syncRecentlyViewedPrices(
  latestBySlug: ReadonlyMap<string, number>
): void {
  if (latestBySlug.size === 0) return;
  const current = readRecentlyViewed();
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

export interface LiveCatalogBatchItem {
  id: string;
  slug: string;
  name: string;
  price: number;
  effective_price?: number;
  product_mode: ProductMode | null;
  badge_text: string | null;
}

export function syncRecentlyViewedCatalogBatch(
  liveBySlug: ReadonlyMap<string, LiveCatalogBatchItem>,
  queriedSlugs: readonly string[]
): void {
  if (queriedSlugs.length === 0) return;
  const current = readRecentlyViewed();
  if (current.length === 0) return;

  const queriedSet = new Set(queriedSlugs.map((s) => s.toLowerCase()));
  let changed = false;
  const next: RecentlyViewedItem[] = [];

  for (const entry of current) {
    const key = entry.slug.toLowerCase();
    if (!queriedSet.has(key)) {
      next.push(entry);
      continue;
    }
    const live = liveBySlug.get(key);
    if (!live) {
      // Product became hidden or deleted -> prune stale 404 item
      changed = true;
      continue;
    }
    const resolvedPrice =
      typeof live.effective_price === "number" &&
      Number.isFinite(live.effective_price)
        ? live.effective_price
        : live.price;
    if (
      resolvedPrice !== entry.price ||
      live.name !== entry.name ||
      live.product_mode !== entry.product_mode ||
      live.badge_text !== entry.badge_text
    ) {
      changed = true;
      next.push({
        ...entry,
        id: live.id || entry.id,
        name: live.name,
        price: resolvedPrice,
        product_mode: live.product_mode,
        badge_text: live.badge_text,
      });
    } else {
      next.push(entry);
    }
  }

  if (changed) {
    writeItems(next);
  }
}
