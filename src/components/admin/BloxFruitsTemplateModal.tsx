"use client";

import {
  CheckCircle2,
  Coins,
  Crown,
  Eye,
  EyeOff,
  Flame,
  Gift,
  KeyRound,
  Package,
  Power,
  RefreshCw,
  Settings2,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Wand2,
  Zap,
} from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { AdminDialog } from "@/components/admin/AdminDialog";
import {
  BLOX_FRUITS_ALL_PACKAGES,
  BLOX_FRUITS_TEMPLATE_GROUPS,
  getBloxFruitsGroupPriceRange,
  type BloxFruitsGroupIconKey,
  type BloxFruitsGroupInstalledStatus,
} from "@/lib/game/blox-fruits-catalog";

interface BloxFruitsTemplateModalProps {
  open: boolean;
  onClose: () => void;
  isPending: boolean;
  statuses: Record<string, BloxFruitsGroupInstalledStatus>;
  onInstallGroups: (opts: {
    groupIds?: string[];
    resetExisting?: boolean;
    activateImmediately?: boolean;
  }) => void;
  onToggleGroups: (groupIds: string[], enabled: boolean) => void;
  onInspectGroup: (query: string) => void;
}

function renderGroupIcon(icon: BloxFruitsGroupIconKey) {
  switch (icon) {
    case "level":
      return <Zap className="h-4 w-4 text-[#1447E6]" aria-hidden="true" />;
    case "beli":
      return <Coins className="h-4 w-4 text-amber-600" aria-hidden="true" />;
    case "mastery":
      return <Flame className="h-4 w-4 text-indigo-600" aria-hidden="true" />;
    case "weapons":
      return <Swords className="h-4 w-4 text-rose-600" aria-hidden="true" />;
    case "race_v4":
      return <Settings2 className="h-4 w-4 text-sky-600" aria-hidden="true" />;
    case "draco":
      return <Crown className="h-4 w-4 text-rose-600" aria-hidden="true" />;
    case "acc_random":
      return <KeyRound className="h-4 w-4 text-emerald-600" aria-hidden="true" />;
    case "robux":
      return <Coins className="h-4 w-4 text-emerald-600" aria-hidden="true" />;
    case "gamepass":
      return <Gift className="h-4 w-4 text-emerald-600" aria-hidden="true" />;
    case "perm_fruit":
      return <Shield className="h-4 w-4 text-indigo-600" aria-hidden="true" />;
    case "chest_fruit":
      return <Package className="h-4 w-4 text-amber-600" aria-hidden="true" />;
    case "bounty":
      return <Trophy className="h-4 w-4 text-amber-600" aria-hidden="true" />;
    case "update_quests":
      return <Sparkles className="h-4 w-4 text-indigo-600" aria-hidden="true" />;
    case "haki_ken":
      return <Eye className="h-4 w-4 text-sky-600" aria-hidden="true" />;
  }
}

export function BloxFruitsTemplateModal({
  open,
  onClose,
  isPending,
  statuses,
  onInstallGroups,
  onToggleGroups,
  onInspectGroup,
}: BloxFruitsTemplateModalProps) {
  const [confirmResetGroupId, setConfirmResetGroupId] = useState<string | null>(
    null
  );
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const totalTemplates = BLOX_FRUITS_ALL_PACKAGES.length;
  const totalGroups = BLOX_FRUITS_TEMPLATE_GROUPS.length;
  const totalInstalled = Object.values(statuses).reduce(
    (sum, s) => sum + s.installedCount,
    0
  );
  const totalActive = Object.values(statuses).reduce(
    (sum, s) => sum + s.activeCount,
    0
  );
  const allGroupIds = BLOX_FRUITS_TEMPLATE_GROUPS.map((g) => g.id);

  return (
    <AdminDialog
      open={open}
      onClose={() => {
        setConfirmResetGroupId(null);
        setConfirmResetAll(false);
        onClose();
      }}
      title={`Bộ mẫu Blox Fruits (${totalGroups} nhóm · ${totalTemplates} gói)`}
      maxWidthClassName="max-w-4xl"
    >
      <div
        data-testid="blox-fruits-template-modal"
        className="space-y-4 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/90 p-3.5 dark:border-[#272D3D] dark:bg-[#111622]">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
              <Wand2 className="h-4 w-4 text-[#1447E6]" aria-hidden="true" />
              <span>
                Đã cài {totalInstalled}/{totalTemplates} gói · Đang mở bán {totalActive}
              </span>
            </p>
            <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
              Chia sẵn thành <strong>3 mục dọc trên Cửa hàng (16 thẻ · {totalTemplates} gói)</strong>: <strong>Mục 1 Robux, Gamepass &amp; Trái</strong> (Robux 120h 100/200R$ giá cũ · từ 500R$ rate 23K→19.5K, 18 Gamepass &amp; Gói Update 100% Gift được, 35 Trái Perm tròn 5/0 &amp; 21 Trái Rương từ 20K), <strong>Mục 2 Cày Thuê</strong> (9 chủ đề gồm Level tặng Beli, Beli/Frag, Mastery/Raid, Vũ Khí/Leviathan, Race V4, Draco, Bounty, Quest Update 26/27 &amp; Haki) và <strong>Mục 3 Random Acc</strong> (Mini 9K / Pro 29K / Ultra 49K giao tự động 24/7).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isPending}
              data-testid="bf-install-all-btn"
              onClick={() =>
                onInstallGroups({
                  activateImmediately: true,
                  resetExisting: false,
                })
              }
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[var(--accent-solid,#193CB8)] px-3.5 py-2 font-semibold text-white shadow-xs transition hover:brightness-110 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {totalInstalled === 0
                  ? `Cài & Mở bán tất cả (${totalTemplates} gói)`
                  : totalInstalled < totalTemplates
                    ? `Cài nốt ${totalTemplates - totalInstalled} gói còn thiếu`
                    : "Kiểm tra đồng bộ"}
              </span>
            </button>
            {totalInstalled > 0 && (
              <>
                {confirmResetAll ? (
                  <div className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1.5">
                    <span className="text-[11px] font-semibold text-amber-900">
                      Cập nhật giá &amp; mẫu mới cho tất cả?
                    </span>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => {
                        setConfirmResetAll(false);
                        onInstallGroups({
                          activateImmediately: true,
                          resetExisting: true,
                        });
                      }}
                      className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                    >
                      Xác nhận
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => setConfirmResetAll(false)}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600"
                    >
                      Hủy
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isPending}
                    title="Cập nhật toàn bộ gói đã cài sang bảng giá mẫu mới và cài nốt gói mới (giữ nguyên ảnh đã tải lên)"
                    onClick={() => setConfirmResetAll(true)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Đồng bộ giá mới</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => onToggleGroups(allGroupIds, true)}
                  className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Bật tất cả</span>
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => onToggleGroups(allGroupIds, false)}
                  className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tạm ẩn tất cả</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {BLOX_FRUITS_TEMPLATE_GROUPS.map((group) => {
            const st = statuses[group.id] ?? {
              groupId: group.id,
              installedCount: 0,
              activeCount: 0,
              totalCount: group.packages.length,
              outdatedCount: 0,
            };
            const range = getBloxFruitsGroupPriceRange(group);
            const isFullyInstalled = st.installedCount === st.totalCount;
            const isGroupOn = st.activeCount > 0;

            return (
              <div
                key={group.id}
                data-testid={`bf-template-group-${group.id}`}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs"
              >
                <div className="space-y-2">
                  <div className="relative aspect-[16/10] w-full overflow-hidden rounded-lg border border-slate-200/80 bg-slate-900">
                    <Image
                      src={group.thumbnailUrl}
                      alt={group.title}
                      fill
                      sizes="(max-width: 640px) 100vw, 420px"
                      className="object-cover"
                    />
                  </div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50">
                        {renderGroupIcon(group.icon)}
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate font-bold text-slate-900">
                          {group.title}
                        </h3>
                        <p className="font-mono text-[10.5px] font-semibold text-[#1447E6] tabular-nums">
                          {group.packages.length} gói ·{" "}
                          {range.min === range.max
                            ? `${range.min.toLocaleString("vi-VN")} ₫`
                            : `${range.min.toLocaleString("vi-VN")} ₫ – ${range.max.toLocaleString("vi-VN")} ₫`}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        st.installedCount === 0
                          ? "border-slate-200 bg-slate-50 text-slate-500"
                          : (st.outdatedCount ?? 0) > 0
                            ? "border-blue-200 bg-blue-50 text-[#1447E6]"
                            : isGroupOn
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-amber-200 bg-amber-50 text-amber-800"
                      }`}
                    >
                      {st.installedCount === 0
                        ? "Chưa cài"
                        : (st.outdatedCount ?? 0) > 0
                          ? `Có giá mới (${st.outdatedCount})`
                          : isGroupOn
                            ? `Đang bật ${st.activeCount}/${st.totalCount}`
                            : `Đang ẩn (${st.installedCount})`}
                    </span>
                  </div>

                  <p className="text-[11px] leading-snug text-slate-600">
                    {group.summary}
                  </p>

                  <div className="flex flex-wrap gap-1">
                    {group.packages.slice(0, 6).map((pkg) => (
                      <span
                        key={pkg.slug}
                        className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-700"
                      >
                        {pkg.variantLabel}:{" "}
                        <strong className="font-mono text-slate-900">
                          {(pkg.price / 1000).toLocaleString("vi-VN")}k
                        </strong>
                      </span>
                    ))}
                    {group.packages.length > 6 && (
                      <span className="rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#1447E6]">
                        +{group.packages.length - 6} gói nữa
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 pt-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!isFullyInstalled ? (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          onInstallGroups({
                            groupIds: [group.id],
                            activateImmediately: true,
                            resetExisting: false,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[#1447E6] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:brightness-110 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        <span>Cài &amp; Mở bán</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => onToggleGroups([group.id], !isGroupOn)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition disabled:opacity-50 ${
                          isGroupOn
                            ? "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                            : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        }`}
                      >
                        <Power className="h-3 w-3" aria-hidden="true" />
                        <span>{isGroupOn ? "Tạm tắt nhóm" : "Bật mở bán"}</span>
                      </button>
                    )}

                    {st.installedCount > 0 &&
                      (confirmResetGroupId === group.id ? (
                        <div className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-1.5 py-1">
                          <span className="text-[10.5px] font-semibold text-amber-900">
                            Đặt lại giá &amp; mô tả?
                          </span>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => {
                              setConfirmResetGroupId(null);
                              onInstallGroups({
                                groupIds: [group.id],
                                activateImmediately: isGroupOn,
                                resetExisting: true,
                              });
                            }}
                            className="rounded bg-amber-600 px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                          >
                            Xác nhận
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => setConfirmResetGroupId(null)}
                            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-slate-600 hover:bg-slate-50"
                          >
                            Hủy
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isPending}
                          title="Đặt lại giá & nội dung nhóm này về mẫu chuẩn (giữ nguyên ảnh đã tải lên)"
                          onClick={() => setConfirmResetGroupId(group.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                        >
                          <RefreshCw className="h-3 w-3" aria-hidden="true" />
                          <span>Về mẫu gốc</span>
                        </button>
                      ))}
                  </div>

                  {st.installedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onInspectGroup(group.variantGroup ?? group.shortTitle);
                        onClose();
                      }}
                      className="text-[11px] font-semibold text-[#1447E6] hover:underline"
                    >
                      Sửa từng gói →
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </AdminDialog>
  );
}
