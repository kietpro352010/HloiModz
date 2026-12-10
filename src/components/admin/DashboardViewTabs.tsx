"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { cn } from "@/lib/utils/cn";

export interface DashboardTabItem {
  id: string;
  label: string;
  badge?: number;
  badgeTone?: "amber" | "rose" | "neutral";
  content: ReactNode;
}

interface DashboardViewTabsProps {
  tabs: DashboardTabItem[];
  initialTabId: string;
  ariaLabel?: string;
}

export function DashboardViewTabs({
  tabs,
  initialTabId,
  ariaLabel = "Chuyển đổi nhóm bảng điều khiển",
}: DashboardViewTabsProps) {
  const validInitial = tabs.some((t) => t.id === initialTabId)
    ? initialTabId
    : (tabs[0]?.id ?? "");

  const [activeId, setActiveId] = useState<string>(validInitial);
  const [prevInitialTabId, setPrevInitialTabId] = useState<string>(validInitial);

  if (prevInitialTabId !== validInitial) {
    setPrevInitialTabId(validInitial);
    setActiveId(validInitial);
  }

  const effectiveId = tabs.some((t) => t.id === activeId)
    ? activeId
    : (tabs[0]?.id ?? "");

  const handleSelect = (id: string) => {
    setActiveId(id);
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("tab", id);
        window.history.replaceState(null, "", url.toString());
      } catch {
        // Ignore history errors in restricted environments
      }
    }
  };

  if (tabs.length === 0) {
    return null;
  }

  if (tabs.length === 1) {
    return <div className="space-y-6">{tabs[0]?.content}</div>;
  }

  const activeTab = tabs.find((t) => t.id === effectiveId) ?? tabs[0];

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="flex flex-wrap items-center gap-2 border-b border-white/[0.08] pb-3"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === effectiveId;
          const badge = tab.badge ?? 0;
          const badgeClass =
            tab.badgeTone === "rose"
              ? "border-rose-500/40 bg-rose-500/20 text-rose-200"
              : tab.badgeTone === "amber"
                ? "border-amber-500/40 bg-amber-500/20 text-amber-200"
                : "border-white/20 bg-white/10 text-zinc-200";

          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`dashboard-tab-${tab.id}`}
              aria-selected={isActive}
              aria-controls={`dashboard-panel-${tab.id}`}
              onClick={() => handleSelect(tab.id)}
              className={cn(
                "inline-flex min-h-10 items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors",
                isActive
                  ? "border-[#8B5CF6]/60 bg-[#8B5CF6]/20 text-white"
                  : "border-white/[0.08] bg-[#121217] text-zinc-300 hover:border-white/20 hover:text-white"
              )}
            >
              <span>{tab.label}</span>
              {badge > 0 && (
                <span
                  className={cn(
                    "inline-flex min-w-5 items-center justify-center rounded-full border px-1.5 py-0.5 font-mono text-[10px] leading-none font-bold tabular-nums",
                    badgeClass
                  )}
                >
                  {badge > 99 ? "99+" : badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {activeTab && (
        <div
          key={activeTab.id}
          role="tabpanel"
          id={`dashboard-panel-${activeTab.id}`}
          aria-labelledby={`dashboard-tab-${activeTab.id}`}
          className="space-y-6"
        >
          {activeTab.content}
        </div>
      )}
    </div>
  );
}
