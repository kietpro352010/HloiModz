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
    <div className="space-y-3.5 sm:space-y-6">
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="flex flex-nowrap items-center gap-1.5 overflow-x-auto border-b border-slate-200 pb-2 sm:flex-wrap sm:gap-2 sm:pb-3"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === effectiveId;
          const badge = tab.badge ?? 0;
          const badgeClass =
            tab.badgeTone === "rose"
              ? "border-rose-200 bg-rose-500/20 text-rose-700"
              : tab.badgeTone === "amber"
                ? "border-amber-200 bg-amber-500/20 text-amber-800"
                : "border-slate-200 bg-slate-100/80 text-slate-800";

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
                "inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-[11px] font-semibold transition-colors sm:min-h-10 sm:gap-2 sm:px-4 sm:py-2 sm:text-xs",
                isActive
                  ? "border-[#1447E6]/60 bg-[#1447E6]/20 text-slate-900"
                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-200 hover:text-slate-900"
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
          className="space-y-3.5 sm:space-y-6"
        >
          {activeTab.content}
        </div>
      )}
    </div>
  );
}
