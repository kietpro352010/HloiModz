import type { GameServiceType, ProductMode } from "@/lib/supabase/types";

export interface QuickOrderNoteChip {
  id: string;
  label: string;
  text: string;
}

const BOOSTING_NOTE_CHIPS: readonly QuickOrderNoteChip[] = [
  {
    id: "keep_currency",
    label: "Không tiêu Beli/Frag",
    text: "Không tiêu Beli/Fragment trong acc",
  },
  {
    id: "keep_fruit",
    label: "Giữ trái đang ăn",
    text: "Giữ nguyên Trái Ác Quỷ đang ăn",
  },
  {
    id: "has_2x",
    label: "Có 2x Money / Mastery",
    text: "Acc có sẵn 2x Money / 2x Mastery",
  },
  {
    id: "notify_support",
    label: "Xong báo qua Hỗ trợ",
    text: "Xong đơn nhắn báo giúp mình qua mục Hỗ trợ",
  },
] as const;

const ITEM_NOTE_CHIPS: readonly QuickOrderNoteChip[] = [
  {
    id: "online_now",
    label: "Đang online nhận ngay",
    text: "Đang online trong game, có thể nhận Gift ngay",
  },
  {
    id: "sea_2_3",
    label: "Nhận tại Sea 2 / Sea 3",
    text: "Có thể vào Sea 2 hoặc Sea 3 để nhận vật phẩm",
  },
  {
    id: "notify_before",
    label: "Nhắn trước khi vào",
    text: "Nhắn báo trước khi vào game để mình online",
  },
] as const;

const MANUAL_NOTE_CHIPS: readonly QuickOrderNoteChip[] = [
  {
    id: "priority_check",
    label: "Kiểm tra sớm giúp mình",
    text: "Kiểm tra và xử lý sớm giúp mình",
  },
  {
    id: "notify_support",
    label: "Xong báo qua Hỗ trợ",
    text: "Xong đơn nhắn báo giúp mình qua mục Hỗ trợ",
  },
] as const;

export function getQuickOrderNoteChips(
  gameServiceType?: GameServiceType | null,
  productMode?: ProductMode | null
): readonly QuickOrderNoteChip[] {
  if (gameServiceType === "boosting") {
    return BOOSTING_NOTE_CHIPS;
  }
  if (gameServiceType === "item") {
    return ITEM_NOTE_CHIPS;
  }
  if (productMode === "paid_manual" || productMode === "service") {
    return MANUAL_NOTE_CHIPS;
  }
  return [];
}

function splitNoteSegments(note: string): string[] {
  return note
    .split(/\s*(?:;|·|\r?\n)\s*/)
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);
}

export function hasQuickNoteChip(currentNote: string, chipText: string): boolean {
  const needle = chipText.trim().toLowerCase();
  if (!needle || !currentNote.trim()) return false;
  return splitNoteSegments(currentNote).some(
    (segment) => segment.toLowerCase() === needle
  );
}

export function toggleQuickNoteChip(
  currentNote: string,
  chipText: string,
  maxLength = 500
): string {
  const target = chipText.trim();
  if (!target) return currentNote;
  const targetLower = target.toLowerCase();
  const segments = splitNoteSegments(currentNote);
  const exists = segments.some((seg) => seg.toLowerCase() === targetLower);

  const nextSegments = exists
    ? segments.filter((seg) => seg.toLowerCase() !== targetLower)
    : [...segments, target];

  const joined = nextSegments.join("; ");
  if (joined.length <= maxLength) {
    return joined;
  }
  return currentNote.slice(0, maxLength);
}

const RECENT_GAME_ID_KEY = "ketstore_recent_game_id_v1";

/**
 * Reads the most recently entered non-sensitive Roblox Username / Game UID from sessionStorage.
 * NEVER stores passwords, 2FA backup codes, or recovery secrets.
 */
export function readRecentNonSensitiveGameId(): string {
  if (typeof window === "undefined") return "";
  try {
    const raw = window.sessionStorage.getItem(RECENT_GAME_ID_KEY);
    if (!raw) return "";
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 64 || /\r|\n/.test(trimmed)) return "";
    return trimmed;
  } catch {
    return "";
  }
}

export function saveRecentNonSensitiveGameId(rawValue: string): void {
  if (typeof window === "undefined") return;
  const trimmed = rawValue.trim();
  if (!trimmed || trimmed.length > 64 || /\r|\n/.test(trimmed)) return;
  try {
    window.sessionStorage.setItem(RECENT_GAME_ID_KEY, trimmed);
  } catch {
    // Ignore storage quota or private-mode failures
  }
}
