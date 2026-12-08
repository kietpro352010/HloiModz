"use client";

import {
  Bell,
  Building2,
  Gift,
  Globe,
  Image as ImageIcon,
  Link2,
  Loader2,
  Plus,
  QrCode,
  Save,
  Send,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  saveGeneralSettingsAction,
  savePrivateAlertSettingsAction,
  testAdminAlertAction,
} from "@/app/admin/settings/actions";
import { createAdminPublicMediaSignedUploadAction } from "@/app/admin/upload-public-media-action";
import { AdminConfirmDialog } from "@/components/admin/AdminDialog";
import { AdminFeedbackBanner } from "@/components/admin/AdminFeedbackBanner";
import {
  VIETQR_SUPPORTED_BANKS,
  buildVietQrImageUrl,
  resolveVietQrBankId,
} from "@/lib/payments/vietqr";
import type { PrivateAlertSettings } from "@/lib/supabase/types";
import { uploadFileViaSignedToken } from "@/lib/supabase/browser-signed-upload";
import { getPublicSupabaseEnv } from "@/lib/supabase/url";
import { optimizeImageForUpload } from "@/lib/utils/client-image";
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";
import { validateProductImageFile } from "@/lib/validation/admin";
import type { SiteSettings, TopupBonusTier } from "@/lib/validation/settings";

export interface MaskedZaloPayStatusView {
  configured: boolean;
  environment: "sandbox" | "production" | "unconfigured";
  maskedAppId: string | null;
  callbackUrl: string;
  missingVars: string[];
}

export interface MaskedBankWebhookStatusView {
  configured: boolean;
  providerSource:
    | "BANK_WEBHOOK_SECRET"
    | "SEPAY_WEBHOOK_SECRET"
    | "CASSO_WEBHOOK_SECRET"
    | null;
  webhookUrl: string;
}

export interface MaskedPrivateAlertView {
  telegram_enabled: boolean;
  has_telegram_bot_token: boolean;
  masked_telegram_bot_token: string;
  telegram_chat_id: string;
  discord_enabled: boolean;
  has_discord_webhook_url: boolean;
  masked_discord_webhook_url: string;
  notify_on_order: boolean;
  notify_on_deposit: boolean;
  notify_on_withdrawal: boolean;
  notify_on_ticket: boolean;
  notify_on_low_stock: boolean;
}

type SettingsTabKey = "general" | "payment" | "footer" | "policies" | "alerts";

interface SettingsAdminClientProps {
  initialSettings: SiteSettings;
  isOwnerAdmin?: boolean;
  maskedAlertView?: MaskedPrivateAlertView;
  initialAlertSettings?: PrivateAlertSettings;
  zalopayStatus?: MaskedZaloPayStatusView;
  bankWebhookStatus?: MaskedBankWebhookStatusView;
}

const DEFAULT_ALERT_SETTINGS: PrivateAlertSettings = {
  telegram_enabled: false,
  telegram_bot_token: "",
  telegram_chat_id: "",
  discord_enabled: false,
  discord_webhook_url: "",
  notify_on_order: true,
  notify_on_deposit: true,
  notify_on_withdrawal: true,
  notify_on_ticket: true,
  notify_on_low_stock: true,
};

function isSafePreviewUrl(value: string): boolean {
  return isSafePublicMediaUrl(value);
}

export function SettingsAdminClient({
  initialSettings,
  isOwnerAdmin = true,
  maskedAlertView,
  initialAlertSettings = DEFAULT_ALERT_SETTINGS,
  bankWebhookStatus,
}: SettingsAdminClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [uploadingAsset, setUploadingAsset] = useState<
    "logo" | "qr" | "favicon" | "og" | null
  >(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [generalDirty, setGeneralDirty] = useState(false);
  const [alertsDirty, setAlertsDirty] = useState(false);
  const [pendingTabSwitch, setPendingTabSwitch] = useState<SettingsTabKey | null>(
    null
  );
  const hasUnsavedChanges = generalDirty || alertsDirty;

  useEffect(() => {
    if (!hasUnsavedChanges || typeof window === "undefined") return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const [storeName, setStoreName] = useState(initialSettings.store_name);
  const [storeTagline, setStoreTagline] = useState(
    initialSettings.store_tagline
  );
  const [logoUrl, setLogoUrl] = useState(initialSettings.logo_url ?? "");
  const [faviconUrl, setFaviconUrl] = useState(
    initialSettings.favicon_url ?? ""
  );
  const [ogImageUrl, setOgImageUrl] = useState(
    initialSettings.og_image_url ?? ""
  );
  const [depositMin, setDepositMin] = useState(
    String(initialSettings.deposit_min_vnd)
  );
  const [depositMax, setDepositMax] = useState(
    String(initialSettings.deposit_max_vnd)
  );
  const [topupBonusTiers, setTopupBonusTiers] = useState<TopupBonusTier[]>(
    initialSettings.topup_bonus_tiers ?? []
  );
  const [vipTiersEnabled, setVipTiersEnabled] = useState<boolean>(
    initialSettings.vip_tiers_enabled !== false
  );
  const [maintenanceMode, setMaintenanceMode] = useState(
    initialSettings.maintenance_mode
  );
  const [maintenanceMessage, setMaintenanceMessage] = useState(
    initialSettings.maintenance_message
  );
  const [bankInfo, setBankInfo] = useState(initialSettings.bank_info);
  const [footer, setFooter] = useState(initialSettings.footer);
  const [policies, setPolicies] = useState(initialSettings.policies);

  const hasExistingTelegramToken =
    maskedAlertView?.has_telegram_bot_token ??
    Boolean(initialAlertSettings.telegram_bot_token.trim());
  const maskedTelegramPlaceholder =
    maskedAlertView?.masked_telegram_bot_token ||
    (hasExistingTelegramToken ? "•••••••••••• (Đã lưu bảo mật)" : "");
  const hasExistingDiscordWebhook =
    maskedAlertView?.has_discord_webhook_url ??
    Boolean(initialAlertSettings.discord_webhook_url.trim());
  const maskedDiscordPlaceholder =
    maskedAlertView?.masked_discord_webhook_url ||
    (hasExistingDiscordWebhook
      ? "https://discord.com/api/webhooks/•••••••• (Đã lưu)"
      : "");

  const [clearTelegramToken, setClearTelegramToken] = useState(false);
  const [clearDiscordWebhook, setClearDiscordWebhook] = useState(false);
  const [alertSettings, setAlertSettings] = useState<PrivateAlertSettings>(() =>
    maskedAlertView
      ? {
          telegram_enabled: maskedAlertView.telegram_enabled,
          telegram_bot_token: "",
          telegram_chat_id: maskedAlertView.telegram_chat_id,
          discord_enabled: maskedAlertView.discord_enabled,
          discord_webhook_url: "",
          notify_on_order: maskedAlertView.notify_on_order,
          notify_on_deposit: maskedAlertView.notify_on_deposit,
          notify_on_withdrawal: maskedAlertView.notify_on_withdrawal,
          notify_on_ticket: maskedAlertView.notify_on_ticket,
          notify_on_low_stock: maskedAlertView.notify_on_low_stock,
        }
      : {
          ...initialAlertSettings,
          telegram_bot_token: "",
          discord_webhook_url: "",
        }
  );
  const [activeTab, setActiveTab] = useState<SettingsTabKey>("general");

  const handleSelectTab = (nextTab: SettingsTabKey) => {
    if (nextTab === activeTab) return;
    const crossingFormBoundary =
      (activeTab === "alerts" && nextTab !== "alerts" && alertsDirty) ||
      (activeTab !== "alerts" && nextTab === "alerts" && generalDirty);
    if (crossingFormBoundary) {
      setPendingTabSwitch(nextTab);
      return;
    }
    setActiveTab(nextTab);
  };

  const uploadBrandImage = async (
    assetKind: "logo" | "qr" | "favicon" | "og",
    prefix: string,
    file: File | undefined,
    successMessage: string,
    onSuccess: (publicUrl: string) => void
  ) => {
    if (!file) return;
    const validation = validateProductImageFile(file);
    if (!validation.ok) {
      setFeedback({ type: "error", text: validation.error });
      return;
    }

    const env = getPublicSupabaseEnv();
    if (!env) {
      setFeedback({
        type: "error",
        text: "Chưa cấu hình Supabase Storage trên trình duyệt.",
      });
      return;
    }

    setUploadingAsset(assetKind);
    setFeedback(null);
    try {
      const preset =
        assetKind === "og" ? "banner" : assetKind === "qr" ? "card" : "icon";
      let optimized: { file: File; contentType: string };
      try {
        optimized = await optimizeImageForUpload(file, preset);
      } catch {
        optimized = { file, contentType: validation.contentType };
      }

      const signed = await createAdminPublicMediaSignedUploadAction({
        bucket: "public-media",
        prefix,
        fileName: optimized.file.name,
        contentType: optimized.contentType,
        fileSize: optimized.file.size,
      });

      if (!signed.ok) {
        setFeedback({
          type: "error",
          text: `Tải ảnh thất bại: ${signed.error}`,
        });
        return;
      }

      // Delegates uploadToSignedUrl via lazy browser-signed-upload helper (-242 KB initial bundle)
      const { errorMessage } = await uploadFileViaSignedToken({
        bucket: "public-media",
        storagePath: signed.storagePath,
        token: signed.token,
        file: optimized.file,
        contentType: optimized.contentType,
      });

      if (errorMessage) {
        setFeedback({
          type: "error",
          text: `Tải ảnh thất bại: ${errorMessage}`,
        });
        return;
      }

      onSuccess(signed.publicUrl);
      setGeneralDirty(true);
      setFeedback({ type: "success", text: successMessage });
    } finally {
      setUploadingAsset(null);
    }
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);

    const parsedMin = Number.parseInt(depositMin, 10);
    const parsedMax = Number.parseInt(depositMax, 10);

    startTransition(async () => {
      const res = await saveGeneralSettingsAction({
        store_name: storeName,
        store_tagline: storeTagline,
        logo_url: logoUrl.trim() || null,
        favicon_url: faviconUrl.trim() || null,
        og_image_url: ogImageUrl.trim() || null,
        deposit_min_vnd:
          isOwnerAdmin && Number.isFinite(parsedMin)
            ? parsedMin
            : initialSettings.deposit_min_vnd,
        deposit_max_vnd:
          isOwnerAdmin && Number.isFinite(parsedMax)
            ? parsedMax
            : initialSettings.deposit_max_vnd,
        maintenance_mode: maintenanceMode,
        maintenance_message: maintenanceMessage,
        ...(isOwnerAdmin
          ? {
              topup_bonus_tiers: topupBonusTiers,
              vip_tiers_enabled: vipTiersEnabled,
              bank_info: {
                ...bankInfo,
                qr_image_url: bankInfo.qr_image_url?.trim() || null,
              },
            }
          : {}),
        footer,
        policies,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setGeneralDirty(false);
        router.refresh();
      }
    });
  };

  const handleSaveAlerts = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await savePrivateAlertSettingsAction({
        ...alertSettings,
        has_existing_telegram_token: hasExistingTelegramToken,
        clear_telegram_bot_token: clearTelegramToken,
        has_existing_discord_webhook: hasExistingDiscordWebhook,
        clear_discord_webhook_url: clearDiscordWebhook,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setAlertsDirty(false);
        setClearTelegramToken(false);
        setClearDiscordWebhook(false);
        setAlertSettings((prev) => ({
          ...prev,
          telegram_bot_token: "",
          discord_webhook_url: "",
        }));
        router.refresh();
      }
    });
  };

  const handleTestAlert = (channel: "telegram" | "discord") => {
    setFeedback(null);
    startTransition(async () => {
      const res = await testAdminAlertAction({
        channel,
        settings: {
          ...alertSettings,
          has_existing_telegram_token: hasExistingTelegramToken,
          clear_telegram_bot_token: clearTelegramToken,
          has_existing_discord_webhook: hasExistingDiscordWebhook,
          clear_discord_webhook_url: clearDiscordWebhook,
        },
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
    });
  };

  const SETTINGS_TABS: { key: SettingsTabKey; label: string }[] = [
    { key: "general", label: "1. Thương hiệu" },
    ...(isOwnerAdmin
      ? ([{ key: "payment", label: "2. Ngân hàng VietQR" }] as const)
      : []),
    { key: "footer", label: "3. Chân trang" },
    { key: "policies", label: "4. Chính sách" },
    ...(isOwnerAdmin
      ? ([{ key: "alerts", label: "5. Bot Cảnh báo" }] as const)
      : []),
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#FAFAFA]">
          Cài đặt Hệ thống &amp; Ngân hàng VietQR
        </h1>
        <p className="text-xs text-zinc-400">
          Quản lý thương hiệu, tài khoản nhận chuyển khoản VietQR (duyệt tay), hạn mức nạp ví, Bot cảnh báo, chân trang và chính sách.
        </p>
      </div>

      <AdminFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      <div className="static z-20 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#121217]/95 px-3.5 py-2.5 text-xs shadow-lg shadow-black/40 backdrop-blur-md sm:sticky sm:top-14">
        <div
          role="tablist"
          aria-label="Khu vực cài đặt hệ thống"
          className="flex flex-wrap items-center gap-1"
        >
          {SETTINGS_TABS.map((tab) => {
            const isSelected = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => handleSelectTab(tab.key)}
                onKeyDown={(e) => {
                  if (
                    e.key !== "ArrowRight" &&
                    e.key !== "ArrowLeft" &&
                    e.key !== "Home" &&
                    e.key !== "End"
                  ) {
                    return;
                  }
                  e.preventDefault();
                  const idx = SETTINGS_TABS.findIndex(
                    (item) => item.key === tab.key
                  );
                  if (idx < 0 || SETTINGS_TABS.length === 0) return;
                  const nextIdx =
                    e.key === "Home"
                      ? 0
                      : e.key === "End"
                        ? SETTINGS_TABS.length - 1
                        : e.key === "ArrowRight"
                          ? (idx + 1) % SETTINGS_TABS.length
                          : (idx - 1 + SETTINGS_TABS.length) %
                            SETTINGS_TABS.length;
                  const nextTab = SETTINGS_TABS[nextIdx];
                  if (!nextTab) return;
                  handleSelectTab(nextTab.key);
                  const tabEls =
                    e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
                      '[role="tab"]'
                    );
                  tabEls?.[nextIdx]?.focus();
                }}
                className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition ${
                  isSelected
                    ? "bg-[#8B5CF6]/20 text-white ring-1 ring-inset ring-[#8B5CF6]/45"
                    : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {(activeTab === "alerts" ? alertsDirty : generalDirty) && (
            <span className="rounded-full border border-amber-500/35 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-medium text-amber-200">
              Chưa lưu thay đổi
            </span>
          )}
          {activeTab === "alerts" && isOwnerAdmin ? (
            <button
              type="button"
              disabled={isPending}
              onClick={handleSaveAlerts}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent-solid,#7C3AED)] px-4 font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{isPending ? "Đang lưu..." : "Lưu Bot cảnh báo"}</span>
            </button>
          ) : (
            <button
              type="submit"
              form="general-settings-form"
              disabled={isPending}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent-solid,#7C3AED)] px-4 font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{isPending ? "Đang lưu..." : "Lưu cài đặt hệ thống"}</span>
            </button>
          )}
        </div>
      </div>

      {/* General Settings & Policies Form */}
      <form
        id="general-settings-form"
        onSubmit={handleSubmit}
        onChange={() => setGeneralDirty(true)}
        className="space-y-6 text-xs"
      >

        {activeTab === "general" && (
          <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121217] p-5 sm:p-6">
            <div className="flex items-center gap-2 border-b border-white/[0.08] pb-3">
              <Settings className="h-5 w-5 text-[#8B5CF6]" />
              <h2 className="text-base font-bold text-[#FAFAFA]">
                Thông tin thương hiệu &amp; Chế độ bảo trì
              </h2>
            </div>

          <div className="space-y-3 rounded-xl border border-white/10 bg-[#09090B] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageIcon className="h-4 w-4 text-[#8B5CF6]" />
                <span className="font-semibold text-slate-200">
                  Logo thương hiệu (logo_url)
                </span>
              </div>
              {logoUrl.trim() !== "" && (
                <button
                  type="button"
                  onClick={() => setLogoUrl("")}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-200 hover:bg-red-500/20"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Xóa logo về mặc định</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#121217]">
                {isSafePreviewUrl(logoUrl) ? (
                  <Image
                    src={logoUrl.trim()}
                    alt="Xem trước logo cửa hàng"
                    width={56}
                    height={56}
                    unoptimized
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <ShieldCheck className="h-6 w-6 text-[#8B5CF6]" />
                )}
              </div>

              <div className="min-w-0 w-full flex-1 space-y-2 sm:w-auto sm:min-w-[220px]">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="https://... hoặc /logo.png (để trống dùng biểu tượng mặc định)"
                    className="min-w-0 w-full flex-1 rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA] sm:w-auto sm:min-w-[200px]"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 py-2 font-medium text-purple-200 hover:bg-[#8B5CF6]/25">
                    {uploadingAsset === "logo" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    <span>Tải ảnh logo</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="hidden"
                      disabled={uploadingAsset !== null}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        void uploadBrandImage(
                          "logo",
                          "brand",
                          f,
                          "Đã tải logo lên bucket public-media. Nhớ bấm Lưu cài đặt hệ thống để áp dụng.",
                          (publicUrl) => setLogoUrl(publicUrl)
                        );
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
                <p className="text-[11px] text-slate-400">
                  Hỗ trợ ảnh JPEG, PNG, WebP hoặc GIF &le; 5 MB tải lên bucket{" "}
                  <span className="font-mono">public-media</span>.
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="block font-medium text-slate-200">
                Tên cửa hàng
              </label>
              <input
                type="text"
                required
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-medium text-slate-200">
                Khẩu hiệu (Tagline)
              </label>
              <input
                type="text"
                required
                value={storeTagline}
                onChange={(e) => setStoreTagline(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
              />
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-white/10 bg-[#09090B] p-4">
            <label className="flex items-center gap-2 font-medium text-slate-200">
              <input
                type="checkbox"
                checked={maintenanceMode}
                onChange={(e) => setMaintenanceMode(e.target.checked)}
              />
              <span>Bật chế độ bảo trì cửa hàng (Maintenance Mode)</span>
            </label>
            <div className="space-y-1">
              <label className="block text-slate-300">
                Thông báo bảo trì hiển thị cho khách hàng
              </label>
              <textarea
                rows={2}
                required
                value={maintenanceMessage}
                onChange={(e) => setMaintenanceMessage(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
              />
            </div>
          </div>

          <details className="rounded-xl border border-white/10 bg-[#09090B] p-4">
            <summary className="cursor-pointer font-semibold text-slate-200 hover:text-white">
              Tùy chọn nâng cao: Favicon &amp; Ảnh chia sẻ MXH (OpenGraph)
            </summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#121217] p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Globe className="h-4 w-4 text-[#8B5CF6]" />
                    <span className="font-semibold text-slate-200">
                      Favicon trình duyệt (favicon_url)
                    </span>
                  </div>
                  {faviconUrl.trim() !== "" && (
                    <button
                      type="button"
                      onClick={() => setFaviconUrl("")}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[11px] text-red-200 hover:bg-red-500/20"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Xóa</span>
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#09090B]">
                    {isSafePreviewUrl(faviconUrl) ? (
                      <Image
                        src={faviconUrl.trim()}
                        alt="Xem trước favicon"
                        width={44}
                        height={44}
                        unoptimized
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <Globe className="h-5 w-5 text-zinc-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <input
                      type="text"
                      value={faviconUrl}
                      onChange={(e) => setFaviconUrl(e.target.value)}
                      placeholder="https://... hoặc /favicon.ico"
                      className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-1.5 font-mono text-[#FAFAFA]"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-[#09090B] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-[#8B5CF6]/50">
                      {uploadingAsset === "favicon" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      <span>Tải Favicon</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="hidden"
                        disabled={uploadingAsset !== null}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          void uploadBrandImage(
                            "favicon",
                            "brand/favicon",
                            f,
                            "Đã tải Favicon lên bucket public-media. Nhớ bấm Lưu cài đặt hệ thống để áp dụng.",
                            (publicUrl) => setFaviconUrl(publicUrl)
                          );
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#121217] p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ImageIcon className="h-4 w-4 text-[#3B82F6]" />
                    <span className="font-semibold text-slate-200">
                      Ảnh chia sẻ MXH / OpenGraph (og_image_url)
                    </span>
                  </div>
                  {ogImageUrl.trim() !== "" && (
                    <button
                      type="button"
                      onClick={() => setOgImageUrl("")}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[11px] text-red-200 hover:bg-red-500/20"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Xóa</span>
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#09090B]">
                    {isSafePreviewUrl(ogImageUrl) ? (
                      <Image
                        src={ogImageUrl.trim()}
                        alt="Xem trước ảnh chia sẻ MXH"
                        width={64}
                        height={44}
                        unoptimized
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="h-5 w-5 text-zinc-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <input
                      type="text"
                      value={ogImageUrl}
                      onChange={(e) => setOgImageUrl(e.target.value)}
                      placeholder="https://... (ảnh thumbnail 1200×630 khi gửi link)"
                      className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-1.5 font-mono text-[#FAFAFA]"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-[#09090B] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-[#3B82F6]/50">
                      {uploadingAsset === "og" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      <span>Tải ảnh OpenGraph</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="hidden"
                        disabled={uploadingAsset !== null}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          void uploadBrandImage(
                            "og",
                            "brand/og",
                            f,
                            "Đã tải ảnh OpenGraph lên bucket public-media. Nhớ bấm Lưu cài đặt hệ thống để áp dụng.",
                            (publicUrl) => setOgImageUrl(publicUrl)
                          );
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </details>
          </section>
        )}

        {activeTab === "payment" && isOwnerAdmin && (
          <div className="space-y-6">
            <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-100">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              <div>
                <p className="font-bold text-emerald-200">
                  Quy trình Nạp ví VietQR DB-First (Khóa quyền Chủ shop)
                </p>
                <p className="mt-0.5 leading-relaxed text-emerald-100/85">
                  Khách tạo lệnh nạp trong trang Ví → quét mã VietQR gắn sẵn số tiền &amp; mã nội dung <span className="font-mono font-semibold text-white">HLM + 9 số</span> → Tự động khớp qua Webhook Ngân hàng (nếu đã cấu hình biến môi trường) hoặc Admin bấm <strong>Duyệt cộng tiền</strong>.
                </p>
                {bankWebhookStatus && (
                  <p className="mt-1.5 font-mono text-[11px] text-emerald-200">
                    Trạng thái Webhook Ngân hàng:{" "}
                    {bankWebhookStatus.configured
                      ? `Đang bật (${bankWebhookStatus.providerSource})`
                      : "Chưa cấu hình (đang chạy chế độ duyệt tay)"}{" "}
                    · Endpoint: {bankWebhookStatus.webhookUrl}
                  </p>
                )}
              </div>
            </div>

            <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121217] p-5 sm:p-6">
              <div className="flex items-center gap-2 border-b border-white/[0.08] pb-3">
                <Building2 className="h-5 w-5 text-indigo-400" />
                <div>
                  <h2 className="text-base font-bold text-[#FAFAFA]">
                    Hạn mức nạp ví, Ngân hàng &amp; Mã QR (bank_info)
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    Thiết lập hạn mức nạp ví tối thiểu/tối đa, tài khoản ngân hàng và mã QR cho kênh chuyển khoản tại /deposit.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="block font-medium text-zinc-200">
                      Hạn mức nạp tối thiểu (VND)
                    </label>
                    <input
                      type="number"
                      min={1000}
                      required
                      disabled={!isOwnerAdmin}
                      value={depositMin}
                      onChange={(e) => setDepositMin(e.target.value)}
                      className="w-full rounded-xl border border-white/[0.08] bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA] disabled:cursor-not-allowed disabled:opacity-60"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-medium text-zinc-200">
                      Hạn mức nạp tối đa (VND)
                    </label>
                    <input
                      type="number"
                      min={1000}
                      required
                      disabled={!isOwnerAdmin}
                      value={depositMax}
                      onChange={(e) => setDepositMax(e.target.value)}
                      className="w-full rounded-xl border border-white/[0.08] bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA] disabled:cursor-not-allowed disabled:opacity-60"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-zinc-400">
                  Chỉ Chủ shop (Owner Admin) mới có quyền thay đổi hạn mức nạp tối thiểu và tối đa.
                </p>
              </div>

          <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#09090B] p-3 font-medium text-slate-200">
            <input
              type="checkbox"
              checked={bankInfo.enabled}
              onChange={(e) =>
                setBankInfo((prev) => ({ ...prev, enabled: e.target.checked }))
              }
            />
            <span>
              Bật nạp ví qua QR Ngân hàng (VietQR kèm mã đơn) tại /deposit &amp;
              /support
            </span>
          </label>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <label className="block font-medium text-slate-200">
                Mã ngân hàng VietQR
              </label>
              <select
                aria-label="Mã ngân hàng VietQR"
                value={bankInfo.bank_code ?? ""}
                onChange={(e) =>
                  setBankInfo((prev) => ({ ...prev, bank_code: e.target.value }))
                }
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
              >
                <option value="">Tự động nhận diện từ tên</option>
                {VIETQR_SUPPORTED_BANKS.map((bank) => (
                  <option key={bank.code} value={bank.code}>
                    {bank.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-zinc-400">
                {resolveVietQrBankId(bankInfo.bank_code, bankInfo.bank_name)
                  ? `Tự động tạo mã VietQR: ${resolveVietQrBankId(
                      bankInfo.bank_code,
                      bankInfo.bank_name
                    )}`
                  : "Chọn mã hoặc nhập tên ngân hàng phổ biến để tự điền số tiền + mã CK."}
              </p>
            </div>
            <div className="space-y-1">
              <label className="block font-medium text-slate-200">
                Tên ngân hàng
              </label>
              <input
                type="text"
                maxLength={80}
                value={bankInfo.bank_name}
                onChange={(e) =>
                  setBankInfo((prev) => ({ ...prev, bank_name: e.target.value }))
                }
                placeholder="VD: Vietcombank / MB Bank"
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-medium text-zinc-200">
                Số tài khoản
              </label>
              <input
                type="text"
                maxLength={50}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={bankInfo.account_number}
                onChange={(e) =>
                  setBankInfo((prev) => ({
                    ...prev,
                    account_number: e.target.value,
                  }))
                }
                placeholder="VD: 0123456789"
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-medium text-slate-200">
                Chủ tài khoản
              </label>
              <input
                type="text"
                maxLength={100}
                value={bankInfo.account_holder}
                onChange={(e) =>
                  setBankInfo((prev) => ({
                    ...prev,
                    account_holder: e.target.value,
                  }))
                }
                placeholder="VD: NGUYEN VAN A"
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
              />
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-white/10 bg-[#09090B] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <QrCode className="h-4 w-4 text-[#3B82F6]" />
                <span className="font-semibold text-slate-200">
                  Ảnh mã QR Chuyển khoản Ngân hàng (qr_image_url)
                </span>
              </div>
              {Boolean(bankInfo.qr_image_url?.trim()) && (
                <button
                  type="button"
                  onClick={() =>
                    setBankInfo((prev) => ({ ...prev, qr_image_url: null }))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-200 hover:bg-red-500/20"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Xóa ảnh QR</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#121217]">
                {isSafePreviewUrl(bankInfo.qr_image_url ?? "") ? (
                  <Image
                    src={(bankInfo.qr_image_url ?? "").trim()}
                    alt="Xem trước mã QR chuyển khoản ngân hàng"
                    width={96}
                    height={96}
                    unoptimized
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <QrCode className="h-8 w-8 text-zinc-400" />
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-2 sm:min-w-[220px]">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={bankInfo.qr_image_url ?? ""}
                    onChange={(e) =>
                      setBankInfo((prev) => ({
                        ...prev,
                        qr_image_url: e.target.value || null,
                      }))
                    }
                    placeholder="https://... (URL ảnh VietQR / QR ngân hàng)"
                    className="min-w-0 w-full flex-1 rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA] sm:w-auto sm:min-w-[200px]"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#3B82F6]/40 bg-[#3B82F6]/15 px-3 py-2 font-medium text-blue-200 hover:bg-[#3B82F6]/25">
                    {uploadingAsset === "qr" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    <span>Tải ảnh QR</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="hidden"
                      disabled={uploadingAsset !== null}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        void uploadBrandImage(
                          "qr",
                          "bank-qr",
                          f,
                          "Đã tải ảnh mã QR ngân hàng lên bucket public-media. Nhớ bấm Lưu cài đặt hệ thống để áp dụng.",
                          (publicUrl) =>
                            setBankInfo((prev) => ({
                              ...prev,
                              qr_image_url: publicUrl,
                            }))
                        );
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
                <p className="text-[11px] text-slate-400">
                  Ảnh QR hiển thị trực tiếp cho khách quét khi tạo yêu cầu nạp
                  tiền chuyển khoản tại <span className="font-mono">/deposit</span>.
                  Hỗ trợ JPEG, PNG, WebP, GIF &le; 5 MB tải lên bucket{" "}
                  <span className="font-mono">public-media</span>.
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <label className="block font-medium text-slate-200">
              Ghi chú hiển thị
            </label>
            <textarea
              rows={2}
              maxLength={300}
              value={bankInfo.note}
              onChange={(e) =>
                setBankInfo((prev) => ({ ...prev, note: e.target.value }))
              }
              className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
            />
          </div>

          {(() => {
            const sampleVietQr = buildVietQrImageUrl({
              bankCode: bankInfo.bank_code,
              bankName: bankInfo.bank_name,
              accountNumber: bankInfo.account_number,
              accountHolder: bankInfo.account_holder,
              amount: 50_000,
              transferNote: "HLOI DEMO01",
            });
            if (!sampleVietQr) return null;
            return (
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4">
                <div className="rounded-xl bg-white p-2">
                  <Image
                    src={sampleVietQr}
                    alt="Xem trước mã VietQR tự động kèm mã đơn"
                    width={112}
                    height={112}
                    unoptimized
                    className="h-28 w-28 object-contain"
                  />
                </div>
                <div className="min-w-0 w-full flex-1 space-y-1 sm:w-auto sm:min-w-[200px]">
                  <p className="text-xs font-semibold text-emerald-300">
                    Xem trước mã VietQR tự sinh cho khách khi nạp Ví (Mẫu 50.000 ₫ · Mã đơn HLOI DEMO01)
                  </p>
                  <p className="text-[11px] leading-relaxed text-zinc-300">
                    Khi khách tạo đơn nạp tiền trong Ví, hệ thống sẽ tự sinh mã QR ngân hàng của bạn kèm đúng số tiền và mã nội dung đơn nạp của từng giao dịch.
                  </p>
                </div>
              </div>
            );
          })()}
            </section>

            {/* Topup Bonus Tiers & VIP Loyalty Toggle (Owner Only) */}
            <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121217] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                <div className="flex items-center gap-2">
                  <Gift className="h-5 w-5 text-amber-300" />
                  <div>
                    <h2 className="text-base font-bold text-[#FAFAFA]">
                      Thưởng Nạp Ví Khuyến Mãi &amp; Bậc Thành Viên VIP
                    </h2>
                    <p className="text-[11px] text-zinc-400">
                      Tiền thưởng nạp được hạch toán riêng vào <span className="font-mono text-amber-200">bonus_balance</span> (dùng mua hàng, không cho rút tiền mặt).
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={topupBonusTiers.length >= 6}
                  onClick={() => {
                    setGeneralDirty(true);
                    setTopupBonusTiers((prev) => [
                      ...prev,
                      { min_amount: 100_000, bonus_percent: 5 },
                    ]);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 font-medium text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm bậc thưởng nạp</span>
                </button>
              </div>

              <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#09090B] p-3 font-medium text-slate-200">
                <input
                  type="checkbox"
                  checked={vipTiersEnabled}
                  onChange={(e) => {
                    setGeneralDirty(true);
                    setVipTiersEnabled(e.target.checked);
                  }}
                />
                <span>
                  Bật huy hiệu &amp; quyền lợi bậc thành viên VIP theo tổng chi tiêu tích lũy
                </span>
              </label>

              {topupBonusTiers.length === 0 ? (
                <p className="text-[11px] text-slate-400">
                  Hiện chưa bật bậc thưởng nạp tự động. Nhấn &ldquo;Thêm bậc thưởng nạp&rdquo; để khuyến khích khách nạp gói lớn.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {topupBonusTiers.map((tier, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#09090B] p-3"
                    >
                      <span className="text-slate-300">Nạp từ</span>
                      <input
                        type="number"
                        min={10000}
                        step={10000}
                        value={tier.min_amount}
                        onChange={(e) => {
                          const val = Number.parseInt(e.target.value, 10);
                          setGeneralDirty(true);
                          setTopupBonusTiers((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    min_amount: Number.isFinite(val) ? val : 10000,
                                  }
                                : row
                            )
                          );
                        }}
                        className="w-36 rounded-lg border border-white/10 bg-[#121217] px-3 py-1.5 font-mono text-[#FAFAFA]"
                      />
                      <span className="text-slate-300">₫ → Tặng thêm</span>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={tier.bonus_percent}
                        onChange={(e) => {
                          const val = Number.parseInt(e.target.value, 10);
                          setGeneralDirty(true);
                          setTopupBonusTiers((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    bonus_percent: Number.isFinite(val) ? val : 1,
                                  }
                                : row
                            )
                          );
                        }}
                        className="w-20 rounded-lg border border-white/10 bg-[#121217] px-3 py-1.5 font-mono text-amber-200"
                      />
                      <span className="text-slate-300">% vào Ví thưởng</span>
                      <button
                        type="button"
                        onClick={() => {
                          setGeneralDirty(true);
                          setTopupBonusTiers((prev) =>
                            prev.filter((_, i) => i !== idx)
                          );
                        }}
                        className="ml-auto rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-red-300 hover:bg-red-500/20"
                      >
                        Xóa
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === "footer" && (
          <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121217] p-5 sm:p-6">
            <div className="flex items-center gap-2 border-b border-white/[0.08] pb-3">
              <Link2 className="h-5 w-5 text-[#8B5CF6]" />
              <div>
                <h2 className="text-base font-bold text-[#FAFAFA]">
                  Tùy chỉnh Chân trang &amp; Liên kết phụ (footer)
                </h2>
                <p className="text-[11px] text-zinc-400">
                  Chỉnh sửa dòng bản quyền cuối trang, ghi chú tuân thủ pháp lý và thêm tối đa 6 liên kết riêng.
                </p>
              </div>
            </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="block font-medium text-slate-200">
                Dòng bản quyền (copyright_text)
              </label>
              <input
                type="text"
                maxLength={160}
                value={footer.copyright_text}
                onChange={(e) =>
                  setFooter((prev) => ({
                    ...prev,
                    copyright_text: e.target.value,
                  }))
                }
                placeholder="Duyệt đơn & bàn giao trực tiếp qua ví · Hỗ trợ 08:00–23:00 (GMT+7)."
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-medium text-slate-200">
                Ghi chú tuân thủ / phụ đề góc phải (compliance_note)
              </label>
              <input
                type="text"
                maxLength={200}
                value={footer.compliance_note}
                onChange={(e) =>
                  setFooter((prev) => ({
                    ...prev,
                    compliance_note: e.target.value,
                  }))
                }
                placeholder="Tuân thủ bảo vệ dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP."
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
              />
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-white/10 bg-[#09090B] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-slate-200">
                Liên kết chân trang tùy chỉnh ({footer.custom_links.length}/6)
              </p>
              <button
                type="button"
                disabled={footer.custom_links.length >= 6}
                onClick={() =>
                  setFooter((prev) => ({
                    ...prev,
                    custom_links: [
                      ...prev.custom_links,
                      { label: "", href: "" },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 py-1.5 font-medium text-purple-200 hover:bg-[#8B5CF6]/25 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Thêm liên kết chân trang</span>
              </button>
            </div>

            {footer.custom_links.length === 0 ? (
              <p className="text-[11px] text-slate-400">
                Chưa có liên kết chân trang riêng nào. Bạn có thể thêm link nhóm cộng đồng, hướng dẫn cài đặt hoặc đối tác.
              </p>
            ) : (
              <div className="space-y-2.5">
                {footer.custom_links.map((item, idx) => (
                  <div
                    key={idx}
                    className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto] sm:items-center"
                  >
                    <input
                      type="text"
                      required
                      maxLength={40}
                      value={item.label}
                      onChange={(e) => {
                        const label = e.target.value;
                        setFooter((prev) => ({
                          ...prev,
                          custom_links: prev.custom_links.map((row, i) =>
                            i === idx ? { ...row, label } : row
                          ),
                        }));
                      }}
                      placeholder="Nhãn hiển thị (VD: Hướng dẫn cài đặt)"
                      className="rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
                    />
                    <input
                      type="text"
                      required
                      maxLength={500}
                      value={item.href}
                      onChange={(e) => {
                        const href = e.target.value;
                        setFooter((prev) => ({
                          ...prev,
                          custom_links: prev.custom_links.map((row, i) =>
                            i === idx ? { ...row, href } : row
                          ),
                        }));
                      }}
                      placeholder="/huong-dan hoặc https://..."
                      className="rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setFooter((prev) => ({
                          ...prev,
                          custom_links: prev.custom_links.filter(
                            (_, i) => i !== idx
                          ),
                        }))
                      }
                      className="inline-flex items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 p-2 text-red-300 hover:bg-red-500/20"
                      aria-label={`Xóa liên kết chân trang ${idx + 1}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          </section>
        )}

        {activeTab === "policies" && (
          <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121217] p-5 sm:p-6">
            <h2 className="border-b border-white/[0.08] pb-3 text-base font-bold text-[#FAFAFA]">
              Chính sách (Markdown)
            </h2>

          <div className="space-y-1">
            <label className="block font-medium text-slate-200">
              Điều khoản sử dụng (/terms)
            </label>
            <textarea
              rows={5}
              value={policies.terms_md}
              onChange={(e) =>
                setPolicies((prev) => ({ ...prev, terms_md: e.target.value }))
              }
              className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
            />
          </div>

          <div className="space-y-1">
            <label className="block font-medium text-slate-200">
              Chính sách bảo mật (/privacy)
            </label>
            <textarea
              rows={5}
              value={policies.privacy_md}
              onChange={(e) =>
                setPolicies((prev) => ({ ...prev, privacy_md: e.target.value }))
              }
              className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
            />
          </div>

          <div className="space-y-1">
            <label className="block font-medium text-slate-200">
              Chính sách hoàn tiền (/refund-policy)
            </label>
            <textarea
              rows={5}
              value={policies.refund_md}
              onChange={(e) =>
                setPolicies((prev) => ({ ...prev, refund_md: e.target.value }))
              }
              className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
            />
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-solid,#7C3AED)] px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{isPending ? "Đang lưu..." : "Lưu cài đặt hệ thống"}</span>
            </button>
          </div>
          </section>
        )}
      </form>

      {activeTab === "alerts" && isOwnerAdmin && (
        <div
          onChange={() => setAlertsDirty(true)}
          className="space-y-6 text-xs"
        >
          {/* Private Telegram / Discord Alerts */}
          <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121217] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <Bell className="h-5 w-5 text-[#8B5CF6]" />
                <div>
                  <h2 className="text-base font-bold text-[#FAFAFA]">
                    Cảnh báo Telegram Bot &amp; Discord Webhook (Chỉ Chủ shop · Che kín khóa)
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    Token và Webhook URL được cất riêng trên Server, không bao giờ trả chuỗi gốc xuống trình duyệt. Để trống ô nhập nếu muốn giữ nguyên khóa cũ.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isPending}
                onClick={handleSaveAlerts}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-solid,#7C3AED)] px-4 py-2 font-semibold text-white hover:brightness-110 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Lưu cấu hình Bot</span>
              </button>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-cyan-500/25 bg-[#09090B] p-4">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 font-semibold text-cyan-200">
                    <input
                      type="checkbox"
                      checked={alertSettings.telegram_enabled}
                      onChange={(e) => {
                        setAlertsDirty(true);
                        setAlertSettings((prev) => ({
                          ...prev,
                          telegram_enabled: e.target.checked,
                        }));
                      }}
                    />
                    <span>Bật Telegram Bot Alert</span>
                  </label>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleTestAlert("telegram")}
                    className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/35 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
                  >
                    <Send className="h-3 w-3" />
                    <span>Gửi thử Telegram</span>
                  </button>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block font-medium text-slate-200">
                      Bot Token (@BotFather)
                    </label>
                    {hasExistingTelegramToken && !clearTelegramToken && (
                      <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                        Đã lưu: {maskedTelegramPlaceholder}
                      </span>
                    )}
                  </div>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={alertSettings.telegram_bot_token}
                    onChange={(e) => {
                      setAlertsDirty(true);
                      if (e.target.value) setClearTelegramToken(false);
                      setAlertSettings((prev) => ({
                        ...prev,
                        telegram_bot_token: e.target.value,
                      }));
                    }}
                    placeholder={
                      hasExistingTelegramToken && !clearTelegramToken
                        ? "Để trống để giữ nguyên Token hiện tại, hoặc dán Token mới..."
                        : "123456789:ABCdefGHIjklMNO..."
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
                  />
                  {hasExistingTelegramToken && (
                    <label className="inline-flex items-center gap-1.5 pt-1 text-[11px] text-rose-300">
                      <input
                        type="checkbox"
                        checked={clearTelegramToken}
                        onChange={(e) => {
                          setAlertsDirty(true);
                          setClearTelegramToken(e.target.checked);
                        }}
                      />
                      <span>Xóa Bot Token đã lưu trên máy chủ khi bấm Lưu</span>
                    </label>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
                    Telegram Chat ID (hoặc Group ID)
                  </label>
                  <input
                    type="text"
                    value={alertSettings.telegram_chat_id}
                    onChange={(e) => {
                      setAlertsDirty(true);
                      setAlertSettings((prev) => ({
                        ...prev,
                        telegram_chat_id: e.target.value,
                      }));
                    }}
                    placeholder="-1001234567890"
                    className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
                  />
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-indigo-500/25 bg-[#09090B] p-4">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 font-semibold text-indigo-200">
                    <input
                      type="checkbox"
                      checked={alertSettings.discord_enabled}
                      onChange={(e) => {
                        setAlertsDirty(true);
                        setAlertSettings((prev) => ({
                          ...prev,
                          discord_enabled: e.target.checked,
                        }));
                      }}
                    />
                    <span>Bật Discord Webhook Alert</span>
                  </label>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleTestAlert("discord")}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/35 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-medium text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-50"
                  >
                    <Send className="h-3 w-3" />
                    <span>Gửi thử Discord</span>
                  </button>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block font-medium text-slate-200">
                      Discord Webhook URL
                    </label>
                    {hasExistingDiscordWebhook && !clearDiscordWebhook && (
                      <span
                        title={maskedDiscordPlaceholder}
                        className="max-w-[220px] truncate rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300"
                      >
                        Đã lưu: {maskedDiscordPlaceholder}
                      </span>
                    )}
                  </div>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={alertSettings.discord_webhook_url}
                    onChange={(e) => {
                      setAlertsDirty(true);
                      if (e.target.value) setClearDiscordWebhook(false);
                      setAlertSettings((prev) => ({
                        ...prev,
                        discord_webhook_url: e.target.value,
                      }));
                    }}
                    placeholder={
                      hasExistingDiscordWebhook && !clearDiscordWebhook
                        ? "Để trống để giữ nguyên Webhook đã lưu, hoặc dán URL mới..."
                        : "https://discord.com/api/webhooks/..."
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
                  />
                  {hasExistingDiscordWebhook && (
                    <label className="inline-flex items-center gap-1.5 pt-1 text-[11px] text-rose-300">
                      <input
                        type="checkbox"
                        checked={clearDiscordWebhook}
                        onChange={(e) => {
                          setAlertsDirty(true);
                          setClearDiscordWebhook(e.target.checked);
                        }}
                      />
                      <span>Xóa Discord Webhook đã lưu trên máy chủ khi bấm Lưu</span>
                    </label>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-white/10 bg-[#09090B] p-4">
              <p className="font-semibold text-slate-200">
                Loại sự kiện gửi cảnh báo về Bot
              </p>
              <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {[
                  { key: "notify_on_order" as const, label: "Đơn hàng mới" },
                  { key: "notify_on_deposit" as const, label: "Nạp ví thành công" },
                  {
                    key: "notify_on_withdrawal" as const,
                    label: "Yêu cầu rút ví",
                  },
                  { key: "notify_on_ticket" as const, label: "Ticket hỗ trợ" },
                  {
                    key: "notify_on_low_stock" as const,
                    label: "Kho key sắp hết",
                  },
                ].map((ev) => (
                  <label
                    key={ev.key}
                    className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#121217] px-3 py-2 text-slate-200"
                  >
                    <input
                      type="checkbox"
                      checked={alertSettings[ev.key]}
                      onChange={(e) =>
                        setAlertSettings((prev) => ({
                          ...prev,
                          [ev.key]: e.target.checked,
                        }))
                      }
                    />
                    <span>{ev.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </section>

          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#121217] p-5">
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-[#FAFAFA]">
                Giờ làm việc, Chống giả mạo &amp; Social Proof Toast
              </h2>
              <p className="text-[11px] text-zinc-400">
                Các thiết lập vận hành này được quản lý tập trung tại trang Giao diện &amp; Trưng bày để tránh chỉnh trùng lặp.
              </p>
            </div>
            <Link
              href="/admin/appearance"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3.5 text-xs font-semibold text-violet-200 transition hover:bg-[#8B5CF6]/25"
            >
              <span>Mở Giao diện &amp; Vận hành</span>
            </Link>
          </section>
        </div>
      )}

      <AdminConfirmDialog
        open={Boolean(pendingTabSwitch)}
        onClose={() => setPendingTabSwitch(null)}
        onConfirm={() => {
          if (pendingTabSwitch) {
            setActiveTab(pendingTabSwitch);
            setPendingTabSwitch(null);
          }
        }}
        title="Chưa lưu thay đổi ở phân khu hiện tại"
        description="Bạn có thay đổi chưa bấm nút Lưu. Chuyển sang phân khu khác sẽ chưa tự động lưu các mục vừa sửa — bạn vẫn muốn chuyển tab?"
        confirmLabel="Vẫn chuyển tab"
        cancelLabel="Ở lại để bấm Lưu"
        tone="warning"
      />
    </div>
  );
}
