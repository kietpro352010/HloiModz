"use client";

import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  Calculator,
  Calendar,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  ExternalLink,
  Gift,
  History,
  Link2,
  Loader2,
  Lock,
  Radar,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Swords,
  Trash2,
  Unlock,
  UserCheck,
  UserRound,
  Users,
  Wrench,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { calcRobuxItemVnd } from "@/lib/game/blox-fruits-catalog";
import {
  calcNetRobuxFromGamepassPrice,
  extractRobloxGamePassId,
  ROBUX_120H_PACKAGE_SPECS,
  type RobloxScannedGamePass,
} from "@/lib/roblox/gamepass";
import {
  analyzeBloxFruitsLevel,
  BLOX_FRUITS_MAX_LEVEL,
  BLOX_FRUITS_TRADE_FRUITS,
  estimateGamepassForTargetNet,
  estimateRobux120hVnd,
  evaluateBloxFruitsTrade40,
  formatRobloxAccountAge,
  type RobloxAccountScanResult,
} from "@/lib/roblox/utilities";

export interface UtilityGiftCatalogItem {
  slug: string;
  label: string;
  category: "gamepass" | "perm";
  robuxCost: number;
  priceVnd: number;
}

export interface RobloxUtilitiesHubProps {
  giftCatalogItems: readonly UtilityGiftCatalogItem[];
  initialTab?: UtilityTabId;
}

export type UtilityTabId = "account" | "robux" | "gift" | "bloxfruits";

interface RecentScannedAccount {
  id: number;
  username: string;
  displayName: string;
}

const RECENT_ACCOUNTS_STORAGE_KEY = "zeroxhl_recent_roblox_scans_v1";
const RECENT_ACCOUNTS_CHANGE_EVENT = "zeroxhl:recent-roblox-scans-change";
const MAX_RECENT_SCANS = 5;
const EMPTY_RECENT_SCANS: RecentScannedAccount[] = [];
let cachedRecentRaw: string | null = null;
let cachedRecentList: RecentScannedAccount[] = EMPTY_RECENT_SCANS;

const TABS: readonly {
  id: UtilityTabId;
  label: string;
  shortLabel: string;
  icon: typeof UserCheck;
}[] = [
  {
    id: "account",
    label: "Quét tài khoản Roblox",
    shortLabel: "Quét nick Roblox",
    icon: UserCheck,
  },
  {
    id: "robux",
    label: "Tính thuế Robux & Check GP",
    shortLabel: "Thuế Robux & GP",
    icon: Calculator,
  },
  {
    id: "gift",
    label: "Quy đổi Gift 22K/100R$",
    shortLabel: "Quy đổi Gift 22K",
    icon: Gift,
  },
  {
    id: "bloxfruits",
    label: "Trade 40% & Mốc Level BF",
    shortLabel: "Trade 40% & Level",
    icon: Scale,
  },
] as const;

type AccountScanUiState =
  | { status: "idle" }
  | { status: "loading"; query: string }
  | { status: "found"; data: RobloxAccountScanResult }
  | { status: "error"; message: string; transient: boolean };

type DirectGpUiState =
  | { status: "idle" }
  | { status: "checking" }
  | {
      status: "verified";
      pass: RobloxScannedGamePass;
      matches: boolean | null;
      expectedPrice: number | null;
    }
  | { status: "error"; message: string };

function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString("vi-VN")} ₫`;
}

function formatBeliShort(beli: number): string {
  if (beli >= 1_000_000) {
    const m = beli / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(2).replace(/\.?0+$/, "")}M Beli`;
  }
  if (beli >= 1_000) {
    return `${Math.round(beli / 1_000)}K Beli`;
  }
  return `${beli.toLocaleString("vi-VN")} Beli`;
}

function getRecentAccountsSnapshot(): RecentScannedAccount[] {
  if (typeof window === "undefined") return EMPTY_RECENT_SCANS;
  try {
    const raw = window.localStorage.getItem(RECENT_ACCOUNTS_STORAGE_KEY);
    if (raw === cachedRecentRaw) return cachedRecentList;
    cachedRecentRaw = raw;
    if (!raw) {
      cachedRecentList = EMPTY_RECENT_SCANS;
      return cachedRecentList;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      cachedRecentList = EMPTY_RECENT_SCANS;
      return cachedRecentList;
    }
    cachedRecentList = parsed
      .filter(
        (item): item is RecentScannedAccount =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as RecentScannedAccount).id === "number" &&
          typeof (item as RecentScannedAccount).username === "string"
      )
      .slice(0, MAX_RECENT_SCANS);
    return cachedRecentList;
  } catch {
    return EMPTY_RECENT_SCANS;
  }
}

function getRecentAccountsServerSnapshot(): RecentScannedAccount[] {
  return EMPTY_RECENT_SCANS;
}

function subscribeRecentAccounts(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(RECENT_ACCOUNTS_CHANGE_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(RECENT_ACCOUNTS_CHANGE_EVENT, handler);
  };
}

function saveRecentAccounts(list: RecentScannedAccount[]): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(list.slice(0, MAX_RECENT_SCANS));
    window.localStorage.setItem(RECENT_ACCOUNTS_STORAGE_KEY, serialized);
    cachedRecentRaw = serialized;
    cachedRecentList = list.slice(0, MAX_RECENT_SCANS);
    window.dispatchEvent(new Event(RECENT_ACCOUNTS_CHANGE_EVENT));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function parseUtilityTabParam(raw: string | null): UtilityTabId | null {
  if (
    raw === "account" ||
    raw === "robux" ||
    raw === "gift" ||
    raw === "bloxfruits"
  ) {
    return raw;
  }
  return null;
}

const SAMPLE_ROBLOX_ACCOUNTS = ["Roblox", "asimo3089", "Builderman"] as const;

function CopyTextButton({
  value,
  label,
  ariaLabel,
  className = "",
}: {
  value: string;
  label: string;
  ariaLabel: string;
  className?: string;
}) {
  const [copyState, setCopyState] = useState<{
    status: "idle" | "copied" | "failed";
    seq: number;
  }>({ status: "idle", seq: 0 });
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    try {
      await navigator.clipboard.writeText(value);
      setCopyState((prev) => ({ status: "copied", seq: prev.seq + 1 }));
    } catch {
      setCopyState((prev) => ({ status: "failed", seq: prev.seq + 1 }));
    }
    timerRef.current = window.setTimeout(() => {
      setCopyState((prev) => ({ status: "idle", seq: prev.seq }));
    }, 2000);
  };

  return (
    <span className="inline-flex items-center">
      <button
        type="button"
        onClick={() => void handleCopy()}
        aria-label={ariaLabel}
        data-copied={copyState.status === "copied" ? "" : undefined}
        data-failed={copyState.status === "failed" ? "" : undefined}
        className={`inline-flex min-h-9 min-w-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] active:scale-[0.98] dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-200 dark:hover:border-blue-400 ${className}`}
      >
        {copyState.status === "copied" ? (
          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        ) : (
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span>
          {copyState.status === "copied"
            ? "Đã chép"
            : copyState.status === "failed"
              ? "Chép lỗi"
              : label}
        </span>
      </button>
      <span role="status" className="visually-hidden">
        {copyState.status === "copied"
          ? `Đã sao chép ${ariaLabel}${"\u00A0".repeat(copyState.seq % 2)}`
          : copyState.status === "failed"
            ? "Không thể sao chép vào khay nhớ tạm"
            : ""}
      </span>
    </span>
  );
}

export function RobloxUtilitiesHub({
  giftCatalogItems,
  initialTab = "account",
}: RobloxUtilitiesHubProps) {
  const tabBaseId = useId();
  const searchParams = useSearchParams();
  const [selectedTab, setSelectedTab] = useState<UtilityTabId | null>(null);
  const activeTab: UtilityTabId =
    selectedTab ?? parseUtilityTabParam(searchParams.get("tab")) ?? initialTab;
  const tabRefs = useRef<Partial<Record<UtilityTabId, HTMLButtonElement | null>>>(
    {}
  );

  // --- Tab 1: Roblox Account Scanner ---
  const [accountQuery, setAccountQuery] = useState("");
  const [scanState, setScanState] = useState<AccountScanUiState>({
    status: "idle",
  });
  const recentScans = useSyncExternalStore(
    subscribeRecentAccounts,
    getRecentAccountsSnapshot,
    getRecentAccountsServerSnapshot
  );
  const [avatarFullFailed, setAvatarFullFailed] = useState(false);
  const [avatarHeadFailed, setAvatarHeadFailed] = useState(false);
  const [scanTrigger, setScanTrigger] = useState<{
    query: string;
    seq: number;
  } | null>(null);

  // --- Tab 2: Robux 120h 2-Way Tax Calculator + Direct GP Verify ---
  const [robuxCalcMode, setRobuxCalcMode] = useState<"gross_to_net" | "net_to_gross">(
    "gross_to_net"
  );
  const [robuxInputStr, setRobuxInputStr] = useState("1000");
  const [gpUrlInput, setGpUrlInput] = useState("");
  const [gpExpectedPriceStr, setGpExpectedPriceStr] = useState("");
  const [directGpState, setDirectGpState] = useState<DirectGpUiState>({
    status: "idle",
  });
  const gpAbortRef = useRef<AbortController | null>(null);

  // --- Tab 3: Gift 22K/100R$ Converter ---
  const [customGiftRobuxStr, setCustomGiftRobuxStr] = useState("1200");
  const [giftSearch, setGiftSearch] = useState("");
  const [giftCategoryFilter, setGiftCategoryFilter] = useState<
    "all" | "gamepass" | "perm"
  >("all");

  // --- Tab 4: Blox Fruits Trade 40% + Level Sea Checker ---
  const [wantFruitIds, setWantFruitIds] = useState<string[]>(["kitsune"]);
  const [offerFruitIds, setOfferFruitIds] = useState<string[]>([
    "dough",
    "venom",
  ]);
  const [bfLevelStr, setBfLevelStr] = useState("1500");

  useEffect(() => {
    return () => {
      gpAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!scanTrigger) return;
    const controller = new AbortController();

    void (async () => {
      try {
        const res = await fetch("/api/roblox/account-scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: scanTrigger.query }),
          signal: controller.signal,
        });
        const json = (await res.json()) as {
          ok?: boolean;
          transient?: boolean;
          error?: string;
        } & Partial<RobloxAccountScanResult>;

        if (controller.signal.aborted) return;

        if (json.ok && json.profile) {
          const result: RobloxAccountScanResult = {
            profile: json.profile,
            stats: json.stats ?? {
              friendsCount: null,
              followersCount: null,
              followingsCount: null,
              canViewInventory: null,
            },
            presence: json.presence ?? { status: "unknown", lastLocation: null },
            gamesCount: Number(json.gamesCount ?? 0),
            gamePasses: Array.isArray(json.gamePasses) ? json.gamePasses : [],
            cached: json.cached,
          };
          setScanState({ status: "found", data: result });
          const currentRecent = getRecentAccountsSnapshot();
          const nextRecent: RecentScannedAccount[] = [
            {
              id: result.profile.id,
              username: result.profile.username,
              displayName: result.profile.displayName,
            },
            ...currentRecent.filter((item) => item.id !== result.profile.id),
          ].slice(0, MAX_RECENT_SCANS);
          saveRecentAccounts(nextRecent);
          return;
        }

        setScanState({
          status: "error",
          transient: Boolean(
            json.transient || res.status === 429 || res.status >= 500
          ),
          message:
            json.error ||
            "Không tìm thấy tài khoản Roblox này. Kiểm tra lại Username hoặc User ID.",
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setScanState({
          status: "error",
          transient: true,
          message:
            "Kết nối máy chủ Roblox đang chậm — vui lòng thử bấm Quét lại sau vài giây.",
        });
      }
    })();

    return () => {
      controller.abort();
    };
  }, [scanTrigger]);

  const selectTab = (nextTab: UtilityTabId) => {
    setSelectedTab(nextTab);
    tabRefs.current[nextTab]?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
  };

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = TABS[(idx + 1) % TABS.length]!;
      selectTab(next.id);
      tabRefs.current[next.id]?.focus();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = TABS[(idx - 1 + TABS.length) % TABS.length]!;
      selectTab(prev.id);
      tabRefs.current[prev.id]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      selectTab(TABS[0]!.id);
      tabRefs.current[TABS[0]!.id]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      const last = TABS[TABS.length - 1]!;
      selectTab(last.id);
      tabRefs.current[last.id]?.focus();
    }
  };

  const triggerAccountScan = (overrideQuery?: string) => {
    const q = (overrideQuery ?? accountQuery).trim();
    if (!q) {
      setScanState({
        status: "error",
        transient: false,
        message: "Nhập Username Roblox, User ID hoặc link hồ sơ để quét.",
      });
      return;
    }
    if (overrideQuery !== undefined) {
      setAccountQuery(overrideQuery);
    }
    setAvatarFullFailed(false);
    setAvatarHeadFailed(false);
    setScanState({ status: "loading", query: q });
    setScanTrigger((prev) => ({ query: q, seq: (prev?.seq ?? 0) + 1 }));
  };

  const runDirectGamepassVerify = async () => {
    const trimmed = gpUrlInput.trim();
    if (!trimmed) {
      setDirectGpState({
        status: "error",
        message: "Dán link hoặc ID GamePass Roblox trước khi kiểm tra.",
      });
      return;
    }

    const expectedNum = Number.parseInt(gpExpectedPriceStr.replace(/[^\d]/g, ""), 10);
    const expectedPrice =
      Number.isFinite(expectedNum) && expectedNum > 0 ? expectedNum : null;

    gpAbortRef.current?.abort();
    const controller = new AbortController();
    gpAbortRef.current = controller;
    setDirectGpState({ status: "checking" });

    try {
      const res = await fetch("/api/roblox/gamepasses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "verify",
          gamePassUrl: trimmed,
          expectedPrice: expectedPrice ?? undefined,
        }),
        signal: controller.signal,
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        gamePass?: RobloxScannedGamePass;
        matchesExpectedPrice?: boolean | null;
      };

      if (controller.signal.aborted) return;

      if (json.ok && json.gamePass) {
        setDirectGpState({
          status: "verified",
          pass: json.gamePass,
          matches:
            typeof json.matchesExpectedPrice === "boolean"
              ? json.matchesExpectedPrice
              : null,
          expectedPrice,
        });
        return;
      }

      setDirectGpState({
        status: "error",
        message:
          json.error ||
          "Không tìm thấy GamePass này. Hãy kiểm tra lại đường dẫn GamePass.",
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setDirectGpState({
        status: "error",
        message: "Máy chủ Roblox đang phản hồi chậm — vui lòng thử lại.",
      });
    }
  };

  // --- Computed values ---
  const parsedRobuxNumber = useMemo(() => {
    const clean = Number.parseInt(robuxInputStr.replace(/[^\d]/g, ""), 10);
    return Number.isFinite(clean) && clean > 0 ? clean : 0;
  }, [robuxInputStr]);

  const grossEstimate = useMemo(
    () => estimateRobux120hVnd(parsedRobuxNumber),
    [parsedRobuxNumber]
  );

  const targetNetEstimate = useMemo(
    () => estimateGamepassForTargetNet(parsedRobuxNumber),
    [parsedRobuxNumber]
  );

  const customGiftRobux = useMemo(() => {
    const clean = Number.parseInt(customGiftRobuxStr.replace(/[^\d]/g, ""), 10);
    return Number.isFinite(clean) && clean > 0 ? Math.min(clean, 500_000) : 0;
  }, [customGiftRobuxStr]);

  const customGiftVnd = useMemo(
    () => calcRobuxItemVnd(customGiftRobux),
    [customGiftRobux]
  );

  const equivalentRobux120hIfSelfBuy = useMemo(
    () => estimateGamepassForTargetNet(customGiftRobux),
    [customGiftRobux]
  );

  const filteredGiftItems = useMemo(() => {
    const q = giftSearch.trim().toLowerCase();
    return giftCatalogItems.filter((item) => {
      if (giftCategoryFilter !== "all" && item.category !== giftCategoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        String(item.robuxCost).includes(q)
      );
    });
  }, [giftCatalogItems, giftCategoryFilter, giftSearch]);

  const fruitById = useMemo(
    () => new Map(BLOX_FRUITS_TRADE_FRUITS.map((f) => [f.id, f])),
    []
  );

  const wantTotalBeli = useMemo(
    () =>
      wantFruitIds.reduce((sum, id) => sum + (fruitById.get(id)?.beli ?? 0), 0),
    [wantFruitIds, fruitById]
  );

  const offerTotalBeli = useMemo(
    () =>
      offerFruitIds.reduce(
        (sum, id) => sum + (fruitById.get(id)?.beli ?? 0),
        0
      ),
    [offerFruitIds, fruitById]
  );

  const tradeEval = useMemo(
    () => evaluateBloxFruitsTrade40(wantTotalBeli, offerTotalBeli),
    [wantTotalBeli, offerTotalBeli]
  );

  const levelAnalysis = useMemo(() => {
    const num = Number.parseInt(bfLevelStr.replace(/[^\d]/g, ""), 10);
    return analyzeBloxFruitsLevel(Number.isFinite(num) ? num : 1);
  }, [bfLevelStr]);

  const parsedDirectGpId = extractRobloxGamePassId(gpUrlInput);

  return (
    <div data-testid="roblox-utilities-hub" className="space-y-4 sm:space-y-5">
      {/* Accessible Single-Row Scrollable Tablist (Modern Web Guidance) */}
      <div className="vault-card overflow-hidden rounded-2xl bg-[var(--bg-secondary)]">
        <div
          role="tablist"
          aria-label="Danh mục tiện ích Roblox & Blox Fruits"
          className="no-scrollbar flex overflow-x-auto border-b border-slate-200/90 px-2 pt-1 dark:border-[#272D3D] sm:px-3"
        >
          {TABS.map((tab, idx) => {
            const Icon = tab.icon;
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                type="button"
                role="tab"
                id={`${tabBaseId}-tab-${tab.id}`}
                data-testid={`utility-tab-${tab.id}`}
                aria-selected={isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => selectTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`relative inline-flex min-h-12 shrink-0 items-center gap-2 whitespace-nowrap px-3.5 py-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--accent-primary)] sm:px-4 sm:text-[13px] ${
                  isSelected
                    ? "text-[var(--accent-primary)] dark:text-sky-300"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="sm:hidden">{tab.shortLabel}</span>
                <span className="hidden sm:inline">{tab.label}</span>
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-2 bottom-0 border-b-[3px] border-[var(--accent-primary)] dark:border-sky-400"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* ============================================================== */}
        {/* TAB 1: QUÉT TÀI KHOẢN ROBLOX (USERNAME / USER ID / PROFILE URL) */}
        {/* ============================================================== */}
        <div
          role="tabpanel"
          aria-labelledby={`${tabBaseId}-tab-account`}
          hidden={activeTab !== "account"}
        >
          <div className="space-y-4 p-4 sm:p-6">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-slate-900 dark:text-white sm:text-lg">
                Quét &amp; Kiểm Tra Tài Khoản Roblox Trực Tiếp
              </h2>
              <p className="max-w-2xl text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Kiểm tra chính xác Avatar, User ID, ngày tạo &amp; tuổi nick, trạng thái hoạt động, quyền xem kho đồ và tự động quét toàn bộ GamePass công khai — hoàn toàn miễn phí, không cần mật khẩu.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                triggerAccountScan();
              }}
              className="flex flex-col gap-2.5 sm:flex-row"
            >
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={accountQuery}
                  onChange={(e) => setAccountQuery(e.target.value)}
                  data-testid="roblox-scan-input"
                  placeholder="Nhập Username (vd: Roblox), User ID hoặc dán link roblox.com/users/..."
                  aria-label="Username, User ID hoặc link hồ sơ Roblox"
                  autoComplete="off"
                  spellCheck={false}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white pr-9 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[var(--accent-primary)] focus:outline-none dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-white"
                />
                {accountQuery && (
                  <button
                    type="button"
                    aria-label="Xóa ô nhập"
                    onClick={() => setAccountQuery("")}
                    className="absolute top-1/2 right-2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <button
                type="submit"
                data-testid="roblox-scan-submit-btn"
                disabled={scanState.status === "loading"}
                className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] px-5 text-xs font-bold text-white shadow-xs transition hover:brightness-110 active:scale-[0.98] disabled:opacity-60 sm:text-sm"
              >
                {scanState.status === "loading" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Radar className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {scanState.status === "loading"
                    ? "Đang quét Roblox..."
                    : "Quét tài khoản"}
                </span>
              </button>
            </form>

            {/* Quick sample + recent history */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="inline-flex items-center gap-1 font-semibold text-slate-500 dark:text-slate-400">
                <History className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{recentScans.length > 0 ? "Vừa tra:" : "Thử nhanh:"}</span>
              </span>
              {recentScans.length > 0 ? (
                <>
                  {recentScans.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => triggerAccountScan(item.username)}
                      className="inline-flex min-h-8 items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-700 transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-200"
                    >
                      <span>@{item.username}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      saveRecentAccounts([]);
                    }}
                    aria-label="Xóa lịch sử tra cứu"
                    className="inline-flex min-h-8 items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    <span>Xóa</span>
                  </button>
                </>
              ) : (
                SAMPLE_ROBLOX_ACCOUNTS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => triggerAccountScan(sample)}
                    className="inline-flex min-h-8 items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-700 transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-200"
                  >
                    @{sample}
                  </button>
                ))
              )}
            </div>

            {/* Loading skeleton */}
            {scanState.status === "loading" && (
              <div
                role="status"
                aria-live="polite"
                className="grid gap-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-[#272D3D] dark:bg-[#0D1321] lg:grid-cols-12"
              >
                <div className="flex flex-col items-center justify-center gap-3 lg:col-span-4">
                  <div className="h-44 w-44 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
                  <div className="h-4 w-32 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                </div>
                <div className="space-y-3 lg:col-span-8">
                  <div className="h-6 w-52 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {[1, 2, 3, 4].map((n) => (
                      <div
                        key={n}
                        className="h-16 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800"
                      />
                    ))}
                  </div>
                  <div className="h-24 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
                </div>
              </div>
            )}

            {/* Error state */}
            {scanState.status === "error" && (
              <div
                role="alert"
                data-testid="roblox-scan-error"
                className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs leading-relaxed ${
                  scanState.transient
                    ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
                    : "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
                }`}
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{scanState.message}</span>
              </div>
            )}

            {/* Found result */}
            {scanState.status === "found" && (() => {
              const { profile, stats, presence, gamesCount, gamePasses } =
                scanState.data;
              const ageInfo = formatRobloxAccountAge(profile.created);
              const fullImgSrc = !avatarFullFailed
                ? profile.avatarFullDataUrl || profile.avatarFullUrl
                : null;
              const headImgSrc = !avatarHeadFailed
                ? profile.avatarHeadshotDataUrl || profile.avatarHeadshotUrl
                : null;

              const presenceMeta =
                presence.status === "in_game"
                  ? {
                      label: presence.lastLocation || "Đang trong game",
                      cls: "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300",
                    }
                  : presence.status === "online"
                    ? {
                        label: "Đang Online Web",
                        cls: "border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300",
                      }
                    : presence.status === "in_studio"
                      ? {
                          label: "Đang mở Roblox Studio",
                          cls: "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300",
                        }
                      : presence.status === "offline"
                        ? {
                            label: "Đang Offline",
                            cls: "border-slate-200 bg-slate-100 text-slate-600 dark:border-[#272D3D] dark:bg-white/5 dark:text-slate-300",
                          }
                        : null;

              return (
                <div
                  data-testid="roblox-scan-result"
                  className="grid gap-4 rounded-2xl border border-slate-200/90 bg-slate-50/75 p-4 dark:border-[#272D3D] dark:bg-[#0D1321] lg:grid-cols-12"
                >
                  {/* Left: Full Avatar & Actions */}
                  <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-[#272D3D] dark:bg-[#161B26] lg:col-span-4">
                    <div className="relative flex h-44 w-44 items-center justify-center overflow-hidden rounded-2xl border border-slate-200/80 bg-gradient-to-b from-blue-50/70 to-slate-50 dark:border-[#272D3D] dark:from-[#0F172A] dark:to-[#0B111E]">
                      {fullImgSrc ? (
                        <Image
                          src={fullImgSrc}
                          alt={`Nhân vật Roblox của ${profile.username}`}
                          width={176}
                          height={176}
                          unoptimized
                          referrerPolicy="no-referrer"
                          onError={() => setAvatarFullFailed(true)}
                          className="h-44 w-44 object-contain"
                        />
                      ) : headImgSrc ? (
                        <Image
                          src={headImgSrc}
                          alt={`Avatar Roblox của ${profile.username}`}
                          width={128}
                          height={128}
                          unoptimized
                          referrerPolicy="no-referrer"
                          onError={() => setAvatarHeadFailed(true)}
                          className="h-32 w-32 rounded-full object-cover"
                        />
                      ) : (
                        <UserRound
                          className="h-16 w-16 text-slate-400"
                          aria-hidden="true"
                        />
                      )}
                    </div>

                    <div className="w-full space-y-1.5 text-center">
                      <p className="flex items-center justify-center gap-1.5 text-base font-bold text-slate-900 dark:text-white">
                        <span className="truncate">{profile.displayName}</span>
                        {profile.hasVerifiedBadge && (
                          <BadgeCheck
                            className="h-4 w-4 shrink-0 text-[#1447E6] dark:text-sky-400"
                            aria-label="Đã xác minh bởi Roblox"
                          />
                        )}
                      </p>
                      <p className="font-mono text-xs text-slate-600 dark:text-slate-300">
                        @{profile.username} · ID #{profile.id}
                      </p>

                      <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                        {profile.isBanned ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300">
                            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Tài khoản bị khóa</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300">
                            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Hoạt động tốt</span>
                          </span>
                        )}

                        {presenceMeta && (
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${presenceMeta.cls}`}
                          >
                            {presenceMeta.label}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex w-full flex-wrap items-center justify-center gap-1.5 pt-1">
                      <CopyTextButton
                        value={profile.username}
                        label="Username"
                        ariaLabel={`Username ${profile.username}`}
                      />
                      <CopyTextButton
                        value={String(profile.id)}
                        label="ID"
                        ariaLabel={`User ID ${profile.id}`}
                      />
                      <a
                        href={profile.profileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-200"
                      >
                        <span>Hồ sơ</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    </div>
                  </div>

                  {/* Right: Stats + Bio + Auto-Scanned GamePasses */}
                  <div className="space-y-3.5 lg:col-span-8">
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <div className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-[#272D3D] dark:bg-[#161B26]">
                        <p className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Tuổi tài khoản</span>
                        </p>
                        <p className="mt-1 text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                          {ageInfo ? ageInfo.ageText : "Chưa rõ"}
                        </p>
                        <p className="mt-0.5 text-[10.5px] text-slate-500 tabular-nums dark:text-slate-400">
                          {ageInfo ? `Tạo ${ageInfo.createdDateText}` : "—"}
                        </p>
                      </div>

                      <div className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-[#272D3D] dark:bg-[#161B26]">
                        <p className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Bạn bè</span>
                        </p>
                        <p className="mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                          {stats.friendsCount !== null
                            ? stats.friendsCount.toLocaleString("vi-VN")
                            : "—"}
                        </p>
                        <p className="mt-0.5 text-[10.5px] text-slate-500 tabular-nums dark:text-slate-400">
                          Đang theo dõi:{" "}
                          {stats.followingsCount !== null
                            ? stats.followingsCount.toLocaleString("vi-VN")
                            : "—"}
                        </p>
                      </div>

                      <div className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-[#272D3D] dark:bg-[#161B26]">
                        <p className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Người theo dõi</span>
                        </p>
                        <p className="mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                          {stats.followersCount !== null
                            ? stats.followersCount.toLocaleString("vi-VN")
                            : "—"}
                        </p>
                        <p className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                          Followers công khai
                        </p>
                      </div>

                      <div className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-[#272D3D] dark:bg-[#161B26]">
                        <p className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {stats.canViewInventory ? (
                            <Unlock className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <Lock className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                          )}
                          <span>Kho đồ</span>
                        </p>
                        <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                          {stats.canViewInventory === true
                            ? "Công khai"
                            : stats.canViewInventory === false
                              ? "Đang ẩn"
                              : "Chưa rõ"}
                        </p>
                        <p className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                          {stats.canViewInventory === true
                            ? "Kiểm tra được vật phẩm"
                            : "Chủ nick đặt riêng tư"}
                        </p>
                      </div>
                    </div>

                    {profile.description && (
                      <div className="rounded-xl border border-slate-200/80 bg-white p-3 text-xs leading-relaxed text-slate-600 dark:border-[#272D3D] dark:bg-[#161B26] dark:text-slate-300">
                        <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                          Tiểu sử hồ sơ
                        </p>
                        <p className="whitespace-pre-line break-words">
                          {profile.description}
                        </p>
                      </div>
                    )}

                    {/* Auto-scanned GamePasses of this account */}
                    <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 dark:border-[#272D3D] dark:bg-[#161B26]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                          <Radar className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                          <span>
                            GamePass công khai tìm thấy ({gamePasses.length} GP ·{" "}
                            {gamesCount} Experience)
                          </span>
                        </p>
                        <Link
                          href="/store/bf-robux-120h-1000"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-primary)] hover:underline dark:text-sky-300"
                        >
                          <span>Nạp Robux 120h (22K→20K)</span>
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </Link>
                      </div>

                      {gamePasses.length === 0 ? (
                        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                          Nick này chưa có GamePass công khai nào (hoặc game đang để Private). Nếu đã tạo GP trong game Private, sang tab{" "}
                          <button
                            type="button"
                            onClick={() => selectTab("robux")}
                            className="font-semibold text-[var(--accent-primary)] underline dark:text-sky-300"
                          >
                            Thuế Robux &amp; Check GP
                          </button>{" "}
                          để kiểm tra thẳng bằng link GamePass.
                        </p>
                      ) : (
                        <div className="mt-2.5 max-h-56 space-y-2 overflow-y-auto pr-0.5">
                          {gamePasses.slice(0, 15).map((gp) => {
                            const net70 =
                              gp.price !== null
                                ? calcNetRobuxFromGamepassPrice(gp.price)
                                : 0;
                            return (
                              <div
                                key={gp.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs dark:border-[#272D3D] dark:bg-[#0D1321]"
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate font-semibold text-slate-900 dark:text-white">
                                    {gp.name}
                                  </p>
                                  <p className="truncate text-[10.5px] text-slate-500 dark:text-slate-400">
                                    {gp.gameName ?? "Experience"} · ID #{gp.id}
                                    {gp.isForSale && gp.price !== null
                                      ? ` · Thực nhận 70%: ${net70.toLocaleString("vi-VN")} R$`
                                      : ""}
                                  </p>
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                  <span
                                    className={`font-mono text-xs font-bold tabular-nums ${
                                      gp.isForSale
                                        ? "text-emerald-700 dark:text-emerald-300"
                                        : "text-rose-600 dark:text-rose-400"
                                    }`}
                                  >
                                    {gp.isForSale && gp.price !== null
                                      ? `${gp.price.toLocaleString("vi-VN")} R$`
                                      : "Tắt bán"}
                                  </span>
                                  <CopyTextButton
                                    value={gp.url}
                                    label="Link"
                                    ariaLabel={`Link GamePass ${gp.name}`}
                                    className="min-h-8 px-2 py-1 text-[11px]"
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Quick order shortcuts */}
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <Link
                        href="/store/bf-robux-120h-1000"
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-4 text-xs font-semibold text-white transition hover:brightness-110"
                      >
                        <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Nạp Robux 120h cho @{profile.username}</span>
                      </Link>
                      <Link
                        href="/store/bf-gp-dark-blade-yoru"
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] dark:border-[#272D3D] dark:bg-[#161B26] dark:text-slate-100"
                      >
                        <Gift className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        <span>Gift Gamepass / Trái Perm (22K)</span>
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>

        {/* ============================================================== */}
        {/* TAB 2: TÍNH THUẾ ROBUX 120H (2 CHIỀU) & KIỂM TRA LINK GAMEPASS */}
        {/* ============================================================== */}
        <div
          role="tabpanel"
          aria-labelledby={`${tabBaseId}-tab-robux`}
          hidden={activeTab !== "robux"}
        >
          <div className="grid gap-5 p-4 sm:p-6 lg:grid-cols-12">
            {/* Left: 2-Way Robux Tax Calculator */}
            <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4 dark:border-[#272D3D] dark:bg-[#0D1321] lg:col-span-7">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Máy Tính Thuế Robux 30% (2 Chiều)
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Tính nhanh thuế Roblox 30% khi mua Robux 120h qua GamePass và quy đổi ước tính theo rate{" "}
                  <span className="font-mono font-semibold text-[var(--accent-primary)] dark:text-sky-300">
                    22K → 21K → 20K / 100R$
                  </span>
                  .
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-1 dark:border-[#272D3D] dark:bg-[#161B26]">
                <button
                  type="button"
                  onClick={() => setRobuxCalcMode("gross_to_net")}
                  className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition ${
                    robuxCalcMode === "gross_to_net"
                      ? "bg-[var(--accent-solid)] text-white shadow-2xs"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                  }`}
                >
                  Chưa qua thuế (GP → Nhận 70%)
                </button>
                <button
                  type="button"
                  onClick={() => setRobuxCalcMode("net_to_gross")}
                  className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition ${
                    robuxCalcMode === "net_to_gross"
                      ? "bg-[var(--accent-solid)] text-white shadow-2xs"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                  }`}
                >
                  Muốn nhận đủ (Net → Giá GP)
                </button>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor={`${tabBaseId}-robux-input`}
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  {robuxCalcMode === "gross_to_net"
                    ? "Nhập giá GamePass bạn tạo (Robux chưa qua thuế):"
                    : "Nhập số Robux bạn muốn thực nhận vào nick (sau thuế 30%):"}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id={`${tabBaseId}-robux-input`}
                    type="text"
                    inputMode="numeric"
                    data-testid="robux-calc-input"
                    value={robuxInputStr}
                    onChange={(e) =>
                      setRobuxInputStr(e.target.value.replace(/[^\d]/g, "").slice(0, 6))
                    }
                    className="h-11 w-44 rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm font-bold text-slate-900 tabular-nums focus:border-[var(--accent-primary)] focus:outline-none dark:border-[#272D3D] dark:bg-[#161B26] dark:text-white"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[100, 200, 500, 1000, 2000, 5000, 10000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setRobuxInputStr(String(preset))}
                        className={`min-h-9 rounded-lg border px-2.5 font-mono text-xs font-semibold tabular-nums transition ${
                          parsedRobuxNumber === preset
                            ? "border-[var(--accent-primary)] bg-blue-50 text-[var(--accent-primary)] dark:border-blue-400 dark:bg-blue-500/20 dark:text-sky-200"
                            : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-[#272D3D] dark:bg-[#161B26] dark:text-slate-300"
                        }`}
                      >
                        {preset.toLocaleString("vi-VN")}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {(() => {
                const gpPrice =
                  robuxCalcMode === "gross_to_net"
                    ? grossEstimate.robuxGross
                    : targetNetEstimate.requiredGamepassPrice;
                const taxDeducted =
                  robuxCalcMode === "gross_to_net"
                    ? grossEstimate.taxDeducted
                    : targetNetEstimate.taxDeducted;
                const netReceived =
                  robuxCalcMode === "gross_to_net"
                    ? grossEstimate.robuxNet
                    : targetNetEstimate.actualNet;
                const activeEstimate =
                  robuxCalcMode === "gross_to_net"
                    ? grossEstimate
                    : targetNetEstimate.estimate;

                return (
                  <>
                    <div
                      data-testid="robux-calc-breakdown"
                      className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200/90 bg-white p-3 text-center dark:border-[#272D3D] dark:bg-[#161B26]"
                    >
                      <div>
                        <p className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                          Giá GamePass
                        </p>
                        <p className="mt-1 font-mono text-sm font-bold text-[#1447E6] tabular-nums dark:text-sky-300 sm:text-base">
                          {gpPrice.toLocaleString("vi-VN")} R$
                        </p>
                      </div>
                      <div className="border-x border-slate-200/80 dark:border-[#272D3D]">
                        <p className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                          Thuế Roblox (-30%)
                        </p>
                        <p className="mt-1 font-mono text-sm font-bold text-rose-600 tabular-nums dark:text-rose-400 sm:text-base">
                          -{taxDeducted.toLocaleString("vi-VN")} R$
                        </p>
                      </div>
                      <div>
                        <p className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                          Thực nhận (120h)
                        </p>
                        <p className="mt-1 font-mono text-sm font-bold text-emerald-700 tabular-nums dark:text-emerald-300 sm:text-base">
                          {netReceived.toLocaleString("vi-VN")} R$
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200/80 bg-blue-50/70 px-3.5 py-3 dark:border-blue-500/30 dark:bg-blue-500/10">
                      <div>
                        <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          Ước tính tại Shop ZeroxHL (Rate{" "}
                          <span className="font-mono font-bold">
                            {(activeEstimate.ratePer100 / 1000).toLocaleString("vi-VN")}K / 100R$
                          </span>
                          ):
                        </p>
                        <p className="mt-0.5 font-mono text-lg font-extrabold text-slate-900 tabular-nums dark:text-white">
                          {formatVnd(activeEstimate.estimatedVnd)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <CopyTextButton
                          value={String(gpPrice)}
                          label={`Chép giá ${gpPrice.toLocaleString("vi-VN")}`}
                          ariaLabel={`giá GamePass ${gpPrice} Robux`}
                        />
                        <Link
                          href={`/store/${activeEstimate.recommendedSlug}`}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--accent-solid)] px-3.5 text-xs font-semibold text-white transition hover:brightness-110"
                        >
                          <span>Đặt {activeEstimate.recommendedLabel}</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>

            {/* Right: Direct GamePass Link Verifier (works even for Private games) */}
            <div className="space-y-3.5 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4 dark:border-[#272D3D] dark:bg-[#0D1321] lg:col-span-5">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Kiểm Tra Link / ID GamePass
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Hỗ trợ cả Experience để Private. Kiểm tra xem GamePass đã bật{" "}
                  <em>Item for Sale</em> và đúng giá hay chưa trước khi gửi đơn.
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runDirectGamepassVerify();
                }}
                className="space-y-2.5"
              >
                <div>
                  <label
                    htmlFor={`${tabBaseId}-gp-url`}
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Link hoặc ID GamePass Roblox
                  </label>
                  <input
                    id={`${tabBaseId}-gp-url`}
                    type="text"
                    value={gpUrlInput}
                    onChange={(e) => setGpUrlInput(e.target.value)}
                    data-testid="utility-gp-url-input"
                    placeholder="https://www.roblox.com/game-pass/123456789/..."
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[var(--accent-primary)] focus:outline-none dark:border-[#272D3D] dark:bg-[#161B26] dark:text-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${tabBaseId}-gp-expected`}
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Giá cần đối chiếu (tùy chọn — vd: 1000)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id={`${tabBaseId}-gp-expected`}
                      type="text"
                      inputMode="numeric"
                      value={gpExpectedPriceStr}
                      onChange={(e) =>
                        setGpExpectedPriceStr(
                          e.target.value.replace(/[^\d]/g, "").slice(0, 6)
                        )
                      }
                      placeholder="Bỏ trống nếu chỉ xem thông tin"
                      className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-[var(--accent-primary)] focus:outline-none dark:border-[#272D3D] dark:bg-[#161B26] dark:text-white"
                    />
                    <button
                      type="submit"
                      data-testid="utility-gp-verify-btn"
                      disabled={
                        directGpState.status === "checking" || !gpUrlInput.trim()
                      }
                      className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-4 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
                    >
                      {directGpState.status === "checking" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Kiểm tra GP</span>
                    </button>
                  </div>
                </div>

                {parsedDirectGpId && (
                  <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Nhận diện GamePass ID: #{parsedDirectGpId}
                  </p>
                )}
              </form>

              {directGpState.status === "verified" && (
                <div
                  role="status"
                  data-testid="utility-gp-verify-result"
                  className={`space-y-1.5 rounded-xl border p-3 text-xs ${
                    !directGpState.pass.isForSale || directGpState.matches === false
                      ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
                      : "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200"
                  }`}
                >
                  <p className="flex items-center gap-1.5 font-bold">
                    {directGpState.pass.isForSale &&
                    directGpState.matches !== false ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                    )}
                    <span className="truncate">{directGpState.pass.name}</span>
                  </p>
                  <p className="tabular-nums">
                    Giá bán:{" "}
                    <strong className="font-mono">
                      {directGpState.pass.isForSale &&
                      directGpState.pass.price !== null
                        ? `${directGpState.pass.price.toLocaleString("vi-VN")} R$`
                        : "Chưa bật bán (Item for Sale = OFF)"}
                    </strong>
                    {directGpState.pass.isForSale &&
                    directGpState.pass.price !== null
                      ? ` · Thực nhận 70%: ${calcNetRobuxFromGamepassPrice(directGpState.pass.price).toLocaleString("vi-VN")} R$`
                      : ""}
                  </p>
                  <p className="text-[11px] opacity-85">
                    Chủ sở hữu: {directGpState.pass.creatorName ?? "Roblox"} · ID #
                    {directGpState.pass.id}
                  </p>
                  {directGpState.matches === false &&
                    directGpState.expectedPrice && (
                      <p className="font-semibold">
                        Giá đang lệch — hãy chỉnh GamePass về đúng{" "}
                        {directGpState.expectedPrice.toLocaleString("vi-VN")} R$.
                      </p>
                    )}
                </div>
              )}

              {directGpState.status === "error" && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{directGpState.message}</span>
                </div>
              )}

              <div className="rounded-xl border border-slate-200/80 bg-white p-3 text-[11px] text-slate-600 dark:border-[#272D3D] dark:bg-[#161B26] dark:text-slate-300">
                <p className="font-bold text-slate-900 dark:text-white">
                  Bảng nhanh 7 gói Robux 120h chưa thuế:
                </p>
                <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-[11px] tabular-nums">
                  {ROBUX_120H_PACKAGE_SPECS.map((s) => (
                    <Link
                      key={s.slug}
                      href={`/store/${s.slug}`}
                      className="flex items-center justify-between rounded-lg border border-slate-200/80 px-2 py-1.5 transition hover:border-[var(--accent-primary)] dark:border-[#272D3D]"
                    >
                      <span>{s.robuxGross.toLocaleString("vi-VN")} R$</span>
                      <span className="font-bold text-[var(--accent-primary)] dark:text-sky-300">
                        {(s.priceVnd / 1000).toLocaleString("vi-VN")}K
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ============================================================== */}
        {/* TAB 3: QUY ĐỔI GIÁ GIFT GAMEPASS & 35 TRÁI PERM (22K/100R$)    */}
        {/* ============================================================== */}
        <div
          role="tabpanel"
          aria-labelledby={`${tabBaseId}-tab-gift`}
          hidden={activeTab !== "gift"}
        >
          <div className="space-y-4 p-4 sm:p-6">
            <div className="grid gap-4 lg:grid-cols-12">
              <div className="space-y-3 rounded-2xl border border-emerald-200/90 bg-emerald-50/55 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10 lg:col-span-5">
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Quy Đổi Giá Gift Robux (22K / 100R$)
                  </h2>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    Gift Gamepass, Scrolls, Bundle &amp; Trái Vĩnh Viễn trực tiếp qua Username <strong>không bị trừ 30% thuế Roblox</strong> và <strong>nhận ngay lập tức</strong> (không phải chờ 120h).
                  </p>
                </div>

                <div>
                  <label
                    htmlFor={`${tabBaseId}-gift-robux`}
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Nhập giá Robux trong game của vật phẩm muốn Gift:
                  </label>
                  <input
                    id={`${tabBaseId}-gift-robux`}
                    type="text"
                    inputMode="numeric"
                    data-testid="gift-robux-input"
                    value={customGiftRobuxStr}
                    onChange={(e) =>
                      setCustomGiftRobuxStr(
                        e.target.value.replace(/[^\d]/g, "").slice(0, 6)
                      )
                    }
                    className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm font-bold text-slate-900 tabular-nums focus:border-emerald-500 focus:outline-none dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-white"
                  />
                </div>

                <div className="rounded-xl border border-emerald-300/80 bg-white p-3.5 dark:border-emerald-500/35 dark:bg-[#0D1321]">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Giá Gift tròn (22K / 100R$ · không thuế 30%):
                  </p>
                  <p
                    data-testid="gift-converted-vnd"
                    className="mt-1 font-mono text-2xl font-extrabold text-emerald-700 tabular-nums dark:text-emerald-300"
                  >
                    {formatVnd(customGiftVnd)}
                  </p>
                  {customGiftRobux > 0 && (
                    <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      So với tự nạp Robux 120h chịu thuế 30% (phải mua GP{" "}
                      <strong className="font-mono">
                        {equivalentRobux120hIfSelfBuy.requiredGamepassPrice.toLocaleString("vi-VN")}{" "}
                        R$
                      </strong>{" "}
                      ≈{" "}
                      <strong className="font-mono">
                        {formatVnd(equivalentRobux120hIfSelfBuy.estimate.estimatedVnd)}
                      </strong>{" "}
                      và chờ 5 ngày): Gift tiết kiệm ngay{" "}
                      <strong className="font-mono text-emerald-700 dark:text-emerald-300">
                        {formatVnd(
                          Math.max(
                            0,
                            equivalentRobux120hIfSelfBuy.estimate.estimatedVnd -
                              customGiftVnd
                          )
                        )}
                      </strong>
                      !
                    </p>
                  )}
                </div>
              </div>

              {/* Right: Searchable 53-item Gift Catalog (18 GP/Bundle + 35 Perm) */}
              <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4 dark:border-[#272D3D] dark:bg-[#0D1321] lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Tra giá nhanh {giftCatalogItems.length} món Gift (18 GP/Bundle &amp; 35 Trái Perm)
                  </h3>
                  <div className="flex gap-1">
                    {(
                      [
                        { id: "all", label: "Tất cả" },
                        { id: "gamepass", label: "GP / Bundle" },
                        { id: "perm", label: "35 Trái Perm" },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setGiftCategoryFilter(f.id)}
                        className={`min-h-8 rounded-lg px-2.5 text-[11px] font-semibold transition ${
                          giftCategoryFilter === f.id
                            ? "bg-[var(--accent-solid)] text-white"
                            : "border border-slate-200 bg-white text-slate-600 dark:border-[#272D3D] dark:bg-[#161B26] dark:text-slate-300"
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={giftSearch}
                    onChange={(e) => setGiftSearch(e.target.value)}
                    placeholder="Tìm nhanh: Dragon, Buddha, Dark Blade, Notifier, 2x Mastery..."
                    aria-label="Tìm nhanh Gamepass hoặc Trái Vĩnh Viễn"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[var(--accent-primary)] focus:outline-none dark:border-[#272D3D] dark:bg-[#161B26] dark:text-white"
                  />
                </div>

                <div className="max-h-72 space-y-1.5 overflow-y-auto pr-0.5">
                  {filteredGiftItems.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500">
                      Không tìm thấy vật phẩm khớp &ldquo;{giftSearch}&rdquo;.
                    </p>
                  ) : (
                    filteredGiftItems.map((item) => (
                      <Link
                        key={item.slug}
                        href={`/store/${item.slug}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-xs transition hover:border-[var(--accent-primary)] dark:border-[#272D3D] dark:bg-[#161B26] dark:hover:border-blue-400"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900 dark:text-white">
                            {item.label}
                          </p>
                          <p className="font-mono text-[10.5px] text-slate-500 tabular-nums dark:text-slate-400">
                            {item.robuxCost.toLocaleString("vi-VN")} R$ · Gift ngay
                          </p>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1 font-mono text-xs font-bold text-emerald-700 tabular-nums dark:text-emerald-300">
                          <span>{formatVnd(item.priceVnd)}</span>
                          <ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        </span>
                      </Link>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ============================================================== */}
        {/* TAB 4: MÁY TÍNH TRADE ≤ 40% & TRA MỐC LEVEL SEA 1/2/3         */}
        {/* ============================================================== */}
        <div
          role="tabpanel"
          aria-labelledby={`${tabBaseId}-tab-bloxfruits`}
          hidden={activeTab !== "bloxfruits"}
        >
          <div className="grid gap-5 p-4 sm:p-6 lg:grid-cols-12">
            {/* Left: Blox Fruits 40% Trade Value Calculator */}
            <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4 dark:border-[#272D3D] dark:bg-[#0D1321] lg:col-span-7">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Máy Tính Chênh Lệch Trade ≤ 40% (Blox Fruits)
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Chuẩn bị sẵn trái rác đủ giá trị Beli NPC (≥ 60% giá trị trái nhận) để Trade Trái Rương tại Cafe Sea 2 / Mansion Sea 3 không bị game chặn 40%.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setWantFruitIds([]);
                    setOfferFruitIds([]);
                  }}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-600 hover:text-rose-600 dark:border-[#272D3D] dark:bg-[#161B26] dark:text-slate-300"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  <span>Đặt lại</span>
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {/* Side A: Fruits customer wants (from shop / other trader) */}
                <div className="space-y-2 rounded-xl border border-slate-200/80 bg-white p-3 dark:border-[#272D3D] dark:bg-[#161B26]">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Trái bạn muốn nhận ({wantFruitIds.length}/4)
                    </p>
                    <span className="font-mono text-xs font-bold text-[#1447E6] tabular-nums dark:text-sky-300">
                      {formatBeliShort(wantTotalBeli)}
                    </span>
                  </div>
                  <select
                    aria-label="Thêm trái muốn nhận"
                    value=""
                    disabled={wantFruitIds.length >= 4}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val && wantFruitIds.length < 4) {
                        setWantFruitIds((prev) => [...prev, val]);
                      }
                    }}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-200"
                  >
                    <option value="">+ Chọn thêm trái nhận (tối đa 4)...</option>
                    {BLOX_FRUITS_TRADE_FRUITS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.vnName}) — {formatBeliShort(f.beli)}
                      </option>
                    ))}
                  </select>
                  <div className="flex min-h-10 flex-wrap gap-1.5">
                    {wantFruitIds.map((id, idx) => {
                      const f = fruitById.get(id);
                      if (!f) return null;
                      return (
                        <button
                          key={`${id}-${idx}`}
                          type="button"
                          onClick={() =>
                            setWantFruitIds((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[#1447E6] dark:border-blue-500/40 dark:bg-blue-500/20 dark:text-sky-200"
                        >
                          <span>
                            {f.name} ({formatBeliShort(f.beli).replace(" Beli", "")})
                          </span>
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Side B: Filler fruits customer puts in */}
                <div className="space-y-2 rounded-xl border border-slate-200/80 bg-white p-3 dark:border-[#272D3D] dark:bg-[#161B26]">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Trái bạn bỏ vào ({offerFruitIds.length}/4)
                    </p>
                    <span className="font-mono text-xs font-bold text-emerald-700 tabular-nums dark:text-emerald-300">
                      {formatBeliShort(offerTotalBeli)}
                    </span>
                  </div>
                  <select
                    aria-label="Thêm trái bạn bỏ vào"
                    value=""
                    disabled={offerFruitIds.length >= 4}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val && offerFruitIds.length < 4) {
                        setOfferFruitIds((prev) => [...prev, val]);
                      }
                    }}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-200"
                  >
                    <option value="">+ Chọn thêm trái bỏ vào (tối đa 4)...</option>
                    {BLOX_FRUITS_TRADE_FRUITS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.vnName}) — {formatBeliShort(f.beli)}
                      </option>
                    ))}
                  </select>
                  <div className="flex min-h-10 flex-wrap gap-1.5">
                    {offerFruitIds.map((id, idx) => {
                      const f = fruitById.get(id);
                      if (!f) return null;
                      return (
                        <button
                          key={`${id}-${idx}`}
                          type="button"
                          onClick={() =>
                            setOfferFruitIds((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-200"
                        >
                          <span>
                            {f.name} ({formatBeliShort(f.beli).replace(" Beli", "")})
                          </span>
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Trade evaluation banner */}
              <div
                data-testid="trade-40-result"
                className={`rounded-xl border p-3.5 text-xs ${
                  tradeEval.isValid
                    ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200"
                    : tradeEval.status === "empty"
                      ? "border-slate-200 bg-white text-slate-600 dark:border-[#272D3D] dark:bg-[#161B26] dark:text-slate-300"
                      : "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
                }`}
              >
                {tradeEval.status === "empty" ? (
                  <p>Chọn ít nhất 1 trái ở mỗi bên để tính chênh lệch 40%.</p>
                ) : tradeEval.isValid ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 font-bold">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                      <span>
                        HỢP LỆ TRADE — Chênh lệch {tradeEval.diffPercent}% (≤ 40%)
                      </span>
                    </p>
                    <Link
                      href="/store/bf-ruong-dragon"
                      className="inline-flex items-center gap-1 font-semibold underline"
                    >
                      <span>Xem 21 Trái Rương</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="flex items-center gap-1.5 font-bold">
                      <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                      <span>
                        CHƯA ĐỦ ĐIỀU KIỆN — Chênh lệch {tradeEval.diffPercent}% (&gt; 40%)
                      </span>
                    </p>
                    {tradeEval.shortfallBeli > 0 ? (
                      <p className="tabular-nums">
                        Cần tối thiểu{" "}
                        <strong className="font-mono">
                          {formatBeliShort(tradeEval.minRequiredOfferBeli)}
                        </strong>{" "}
                        → bạn cần thêm trái bù khoảng{" "}
                        <strong className="font-mono">
                          +{formatBeliShort(tradeEval.shortfallBeli)}
                        </strong>
                        .
                      </p>
                    ) : (
                      <p>
                        Tổng giá trị bên bạn bỏ vào đang vượt quá 40% bên nhận — hãy bỏ bớt trái dư.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Right: Blox Fruits Level & Sea Progress Analyzer */}
            <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4 dark:border-[#272D3D] dark:bg-[#0D1321] lg:col-span-5">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Tra Mốc Sea &amp; Lộ Trình Max Level {BLOX_FRUITS_MAX_LEVEL}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Nhập cấp độ hiện tại để xem nick đã đủ điều kiện Trade Sea 2 (Lv 700+) hay lên Sea 3 (Lv 1.500+) chưa.
                </p>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor={`${tabBaseId}-bf-level`}
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Level Blox Fruits hiện tại (1 – {BLOX_FRUITS_MAX_LEVEL}):
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id={`${tabBaseId}-bf-level`}
                    type="text"
                    inputMode="numeric"
                    data-testid="bf-level-input"
                    value={bfLevelStr}
                    onChange={(e) =>
                      setBfLevelStr(
                        e.target.value.replace(/[^\d]/g, "").slice(0, 4)
                      )
                    }
                    className="h-10 w-28 rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm font-bold text-slate-900 tabular-nums focus:border-[var(--accent-primary)] focus:outline-none dark:border-[#272D3D] dark:bg-[#161B26] dark:text-white"
                  />
                  <div className="flex flex-wrap gap-1">
                    {[1, 700, 1500, 2400, 2800].map((lv) => (
                      <button
                        key={lv}
                        type="button"
                        onClick={() => setBfLevelStr(String(lv))}
                        className="min-h-8 rounded-lg border border-slate-200 bg-white px-2 font-mono text-[11px] font-semibold text-slate-700 hover:border-[var(--accent-primary)] dark:border-[#272D3D] dark:bg-[#161B26] dark:text-slate-300"
                      >
                        Lv {lv}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-3.5 dark:border-[#272D3D] dark:bg-[#161B26]">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-900 dark:text-white">
                    {levelAnalysis.seaName}
                  </span>
                  <span className="font-mono font-bold text-[var(--accent-primary)] tabular-nums dark:text-sky-300">
                    {levelAnalysis.progressPercent}% Max
                  </span>
                </div>

                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-[var(--accent-solid)] transition-[width] duration-200"
                    style={{ width: `${levelAnalysis.progressPercent}%` }}
                  />
                </div>

                <ul className="space-y-1.5 text-xs text-slate-600 tabular-nums dark:text-slate-300">
                  <li className="flex items-center justify-between">
                    <span>Trade Trái Rương (Cafe Sea 2):</span>
                    <strong
                      className={
                        levelAnalysis.canTradeChestFruit
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "text-amber-700 dark:text-amber-300"
                      }
                    >
                      {levelAnalysis.canTradeChestFruit
                        ? "Đã mở khóa ✓"
                        : `Thiếu ${levelAnalysis.levelsToSea2} Lv`}
                    </strong>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>Vào Sea 3 (Tộc V4 / CDK / Draco):</span>
                    <strong>
                      {levelAnalysis.levelsToSea3 === 0
                        ? "Đã vào Sea 3 ✓"
                        : `Thiếu ${levelAnalysis.levelsToSea3.toLocaleString("vi-VN")} Lv`}
                    </strong>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>Còn lại tới Max {BLOX_FRUITS_MAX_LEVEL}:</span>
                    <strong className="font-mono">
                      {levelAnalysis.levelsToMax === 0
                        ? "ĐÃ MAX LEVEL!"
                        : `${levelAnalysis.levelsToMax.toLocaleString("vi-VN")} Lv`}
                    </strong>
                  </li>
                </ul>

                <div className="rounded-lg border border-blue-200/80 bg-blue-50/70 p-2.5 text-xs dark:border-blue-500/30 dark:bg-blue-500/10">
                  <p className="font-bold text-slate-900 dark:text-white">
                    Gợi ý gói phù hợp: {levelAnalysis.recommendedName}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                    {levelAnalysis.recommendedNote}
                  </p>
                  <Link
                    href={`/store/${levelAnalysis.recommendedSlug}`}
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-[var(--accent-primary)] hover:underline dark:text-sky-300"
                  >
                    <Swords className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Xem chi tiết gói này</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Compact bottom shortcut strip to key Shop ZeroxHL hubs */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <Link
          href="/store/bf-combo-gat-can-full-v4"
          className="vault-card flex items-center justify-between gap-3 rounded-xl bg-[var(--bg-secondary)] px-4 py-3 text-xs transition hover:border-[var(--accent-primary)]"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[var(--accent-primary)] dark:bg-blue-500/15 dark:text-sky-300">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="font-bold text-slate-900 dark:text-white">
                Nâng Tộc V4 (7 Tộc + Draco)
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Bộ chọn V4 tích hợp sẵn trong sản phẩm
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        </Link>

        <Link
          href="/tui-mu"
          className="vault-card flex items-center justify-between gap-3 rounded-xl bg-[var(--bg-secondary)] px-4 py-3 text-xs transition hover:border-amber-400"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
              <Gift className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="font-bold text-slate-900 dark:text-white">
                Xé Túi Mù 8 Túi (9K–49K)
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Thử xé demo &amp; mua Acc tự động 24/7
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        </Link>

        <Link
          href="/store"
          className="vault-card flex items-center justify-between gap-3 rounded-xl bg-[var(--bg-secondary)] px-4 py-3 text-xs transition hover:border-emerald-400"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              <Wrench className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="font-bold text-slate-900 dark:text-white">
                Toàn bộ Cửa hàng (185 gói)
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Robux · Gamepass · Cày thuê · Acc Random
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
