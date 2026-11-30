"use client";

import {
  AlertTriangle,
  Bell,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Globe,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  Plus,
  QrCode,
  Save,
  Send,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  X,
  Zap,
} from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  saveGeneralSettingsAction,
  saveOperationsQuickSettingsAction,
  savePrivateAlertSettingsAction,
  testAdminAlertAction,
} from "@/app/admin/settings/actions";
import {
  VIETQR_SUPPORTED_BANKS,
  resolveVietQrBankId,
} from "@/lib/payments/vietqr";
import { tryCreateClient } from "@/lib/supabase/client";
import type { PrivateAlertSettings } from "@/lib/supabase/types";
import { optimizeImageForUpload } from "@/lib/utils/client-image";
import {
  buildSafeStoragePath,
  validateProductImageFile,
} from "@/lib/validation/admin";
import type { SiteSettings } from "@/lib/validation/settings";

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

interface SettingsAdminClientProps {
  initialSettings: SiteSettings;
  initialAlertSettings?: PrivateAlertSettings;
  zalopayStatus: MaskedZaloPayStatusView;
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
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/")) return !trimmed.startsWith("//");
  try {
    return new URL(trimmed).protocol === "https:";
  } catch {
    return false;
  }
}

export function SettingsAdminClient({
  initialSettings,
  initialAlertSettings = DEFAULT_ALERT_SETTINGS,
  zalopayStatus,
  bankWebhookStatus,
}: SettingsAdminClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<
    "logo" | "qr" | "favicon" | "og" | null
  >(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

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
  const [maintenanceMode, setMaintenanceMode] = useState(
    initialSettings.maintenance_mode
  );
  const [maintenanceMessage, setMaintenanceMessage] = useState(
    initialSettings.maintenance_message
  );
  const [bankInfo, setBankInfo] = useState(initialSettings.bank_info);
  const [footer, setFooter] = useState(initialSettings.footer);
  const [policies, setPolicies] = useState(initialSettings.policies);
  const [alertSettings, setAlertSettings] =
    useState<PrivateAlertSettings>(initialAlertSettings);
  const [workingHoursStart, setWorkingHoursStart] = useState(
    initialSettings.support.working_hours_start ?? "08:00"
  );
  const [workingHoursEnd, setWorkingHoursEnd] = useState(
    initialSettings.support.working_hours_end ?? "23:00"
  );
  const [antiPhishingNote, setAntiPhishingNote] = useState(
    initialSettings.support.anti_phishing_note ?? ""
  );
  const [showRecentSalesToast, setShowRecentSalesToast] = useState(
    Boolean(initialSettings.homepage_sections.show_recent_sales_toast)
  );
  const [activeTab, setActiveTab] = useState<
    "general" | "payment" | "footer" | "policies" | "alerts"
  >("general");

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

    const supabase = tryCreateClient();
    if (!supabase) {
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
      const optimized = await optimizeImageForUpload(file, preset);
      const storagePath = buildSafeStoragePath(prefix, optimized.file.name);
      const { error } = await supabase.storage
        .from("public-media")
        .upload(storagePath, optimized.file, {
          contentType: optimized.contentType,
          cacheControl: "31536000",
          upsert: false,
        });

      if (error) {
        setFeedback({
          type: "error",
          text: `Tải ảnh thất bại: ${error.message}`,
        });
        return;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from("public-media").getPublicUrl(storagePath);

      onSuccess(publicUrl);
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
        deposit_min_vnd: Number.isFinite(parsedMin) ? parsedMin : 0,
        deposit_max_vnd: Number.isFinite(parsedMax) ? parsedMax : 0,
        maintenance_mode: maintenanceMode,
        maintenance_message: maintenanceMessage,
        bank_info: {
          ...bankInfo,
          qr_image_url: bankInfo.qr_image_url?.trim() || null,
        },
        footer,
        policies,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  const handleSaveAlerts = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await savePrivateAlertSettingsAction(alertSettings);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  const handleTestAlert = (channel: "telegram" | "discord") => {
    setFeedback(null);
    startTransition(async () => {
      const res = await testAdminAlertAction({
        channel,
        settings: alertSettings,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
    });
  };

  const handleSaveOperations = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await saveOperationsQuickSettingsAction({
        working_hours_start: workingHoursStart,
        working_hours_end: workingHoursEnd,
        anti_phishing_note: antiPhishingNote,
        show_recent_sales_toast: showRecentSalesToast,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  const SETTINGS_TABS = [
    { key: "general", label: "1. Thương hiệu & Chung" },
    { key: "payment", label: "2. Thanh toán & Hạn mức" },
    { key: "footer", label: "3. Chân trang (Footer)" },
    { key: "policies", label: "4. Điều khoản & Chính sách" },
    { key: "alerts", label: "5. Thông báo & Vận hành" },
  ] as const;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#FAFAFA]">
          Cài đặt Hệ thống, Thanh toán &amp; Chính sách
        </h1>
        <p className="text-xs text-zinc-400">
          Quản lý thương hiệu, tài khoản ngân hàng &amp; QR, hạn mức nạp ví, Bot cảnh báo Telegram/Discord, chân trang và chính sách.
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "error"
              ? "border-red-500/30 bg-red-500/10 text-red-200"
              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{feedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="sticky top-14 z-20 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#121217]/95 px-3.5 py-2.5 text-xs shadow-lg shadow-black/40 backdrop-blur-md">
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
                onClick={() => setActiveTab(tab.key)}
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

        {activeTab === "alerts" ? (
          <button
            type="button"
            disabled={isPending}
            onClick={handleSaveAlerts}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#8B5CF6] px-4 font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{isPending ? "Đang lưu..." : "Lưu Bot cảnh báo"}</span>
          </button>
        ) : (
          <button
            type="submit"
            form="general-settings-form"
            disabled={isPending}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#8B5CF6] px-4 font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{isPending ? "Đang lưu..." : "Lưu cài đặt hệ thống"}</span>
          </button>
        )}
      </div>

      {/* General Settings & Policies Form */}
      <form
        id="general-settings-form"
        onSubmit={handleSubmit}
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

          <div className="space-y-3 rounded-xl border border-white/10 bg-[#06060A] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageIcon className="h-4 w-4 text-[#A855F7]" />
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
              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#0F0B1A]">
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
                  <ShieldCheck className="h-6 w-6 text-[#A855F7]" />
                )}
              </div>

              <div className="min-w-[220px] flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="https://... hoặc /logo.png (để trống dùng biểu tượng mặc định)"
                    className="min-w-[200px] flex-1 rounded-xl border border-white/10 bg-[#0F0B1A] px-3 py-2 font-mono text-[#F8FAFC]"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#A855F7]/40 bg-[#A855F7]/15 px-3 py-2 font-medium text-purple-200 hover:bg-[#A855F7]/25">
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
            <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#06060A] p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-[#A855F7]" />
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
                <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#0F0B1A]">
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
                    <Globe className="h-5 w-5 text-slate-500" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <input
                    type="text"
                    value={faviconUrl}
                    onChange={(e) => setFaviconUrl(e.target.value)}
                    placeholder="https://... hoặc /favicon.ico"
                    className="w-full rounded-xl border border-white/10 bg-[#0F0B1A] px-3 py-1.5 font-mono text-[#F8FAFC]"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-[#0F0B1A] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-[#A855F7]/50">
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

            <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#06060A] p-4">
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
                <div className="flex h-11 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#0F0B1A]">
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
                    <ImageIcon className="h-5 w-5 text-slate-500" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <input
                    type="text"
                    value={ogImageUrl}
                    onChange={(e) => setOgImageUrl(e.target.value)}
                    placeholder="https://... (ảnh thumbnail 1200×630 khi gửi link)"
                    className="w-full rounded-xl border border-white/10 bg-[#0F0B1A] px-3 py-1.5 font-mono text-[#F8FAFC]"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-[#0F0B1A] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-[#3B82F6]/50">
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
                className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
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
                className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
              />
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-white/10 bg-[#06060A] p-4">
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
                className="w-full rounded-xl border border-white/10 bg-[#0F0B1A] px-3 py-2 text-[#F8FAFC]"
              />
            </div>
          </div>
          </section>
        )}

        {activeTab === "payment" && (
          <div className="space-y-6">
            {/* Read-only Masked ZaloPay API Status Card */}
            <section
              aria-label="Trạng thái kết nối ZaloPay API"
              className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121217] p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
                <div className="flex items-center gap-2">
                  <Lock className="h-5 w-5 text-indigo-400" />
                  <div>
                    <h2 className="text-base font-bold text-[#FAFAFA]">
                      ZaloPay API Status (Chỉ đọc · Đã che khóa bí mật)
                    </h2>
                    <p className="text-xs text-zinc-400">
                      Các khóa ký HMAC chỉ tồn tại ở môi trường máy chủ và không bao giờ gửi xuống trình duyệt.
                    </p>
                  </div>
                </div>

                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                    zalopayStatus.configured
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-200"
                  }`}
                >
                  {zalopayStatus.configured ? (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {zalopayStatus.configured ? "Đã cấu hình" : "Chưa cấu hình"}
                  </span>
                </span>
              </div>

              <div className="grid gap-3 text-xs sm:grid-cols-3">
                <div className="rounded-xl border border-white/[0.08] bg-[#09090B] p-3">
                  <p className="text-zinc-400">Môi trường</p>
                  <p className="mt-1 font-mono font-semibold uppercase text-[#FAFAFA]">
                    {zalopayStatus.environment}
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#09090B] p-3">
                  <p className="text-zinc-400">App ID (đã che)</p>
                  <p className="mt-1 font-mono font-semibold text-violet-300">
                    {zalopayStatus.maskedAppId ?? "Chưa thiết lập"}
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#09090B] p-3">
                  <p className="text-zinc-400">Callback URL</p>
                  <p className="mt-1 truncate font-mono text-zinc-200">
                    {zalopayStatus.callbackUrl}
                  </p>
                </div>
              </div>

              {zalopayStatus.missingVars.length > 0 && (
                <p className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  Biến môi trường đang thiếu:{" "}
                  <span className="font-mono">
                    {zalopayStatus.missingVars.join(", ")}
                  </span>
                </p>
              )}
            </section>

            {/* Read-only Masked Auto-Bank Webhook Status Card */}
            {bankWebhookStatus && (
              <section
                aria-label="Trạng thái Ngân hàng tự động SePay Casso"
                className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121217] p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
                  <div className="flex items-center gap-2">
                    <Zap className="h-5 w-5 text-emerald-400" />
                    <div>
                      <h2 className="text-base font-bold text-[#FAFAFA]">
                        Ngân hàng tự động · Webhook (SePay / Casso)
                      </h2>
                      <p className="text-xs text-zinc-400">
                        Khi khách chuyển khoản VietQR kèm mã <span className="font-mono text-zinc-200">HLOI XXXXXX</span>, Webhook tự động khớp giao dịch và cộng số dư ví sau vài giây.
                      </p>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                      bankWebhookStatus.configured
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        : "border-amber-500/30 bg-amber-500/10 text-amber-200"
                    }`}
                  >
                    {bankWebhookStatus.configured ? (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {bankWebhookStatus.configured
                        ? "Đã kích hoạt tự động"
                        : "Đang chạy duyệt tay"}
                    </span>
                  </span>
                </div>

                <div className="grid gap-3 text-xs sm:grid-cols-3">
                  <div className="rounded-xl border border-white/[0.08] bg-[#09090B] p-3">
                    <p className="text-zinc-400">Biến bí mật (Server-only)</p>
                    <p className="mt-1 font-mono font-semibold text-emerald-300">
                      {bankWebhookStatus.providerSource ?? "BANK_WEBHOOK_SECRET (Chưa đặt)"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-[#09090B] p-3 sm:col-span-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-zinc-400">Webhook Endpoint URL</p>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(bankWebhookStatus.webhookUrl);
                          setCopiedWebhook(true);
                          setTimeout(() => setCopiedWebhook(false), 1800);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#121217] px-2 py-0.5 text-[11px] font-medium text-zinc-200 hover:border-white/25"
                      >
                        {copiedWebhook ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-400" />
                            <span>Đã chép</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copy URL</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="mt-1 truncate font-mono text-zinc-200">
                      {bankWebhookStatus.webhookUrl}
                    </p>
                  </div>
                </div>

                {!bankWebhookStatus.configured && (
                  <p className="rounded-xl border border-white/[0.08] bg-[#09090B] px-3 py-2 text-xs text-zinc-300">
                    Đặt biến môi trường <span className="font-mono text-white">BANK_WEBHOOK_SECRET</span> (tối thiểu 8 ký tự) trên Render rồi dán URL + API Key / Secure Token vào dashboard SePay hoặc Casso để bật tự động cộng tiền 24/7.
                  </p>
                )}
              </section>
            )}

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

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block font-medium text-zinc-200">
                    Hạn mức nạp tối thiểu (VND)
                  </label>
                  <input
                    type="number"
                    min={1000}
                    required
                    value={depositMin}
                    onChange={(e) => setDepositMin(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.08] bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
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
                    value={depositMax}
                    onChange={(e) => setDepositMax(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.08] bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                  />
                </div>
              </div>

          <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#06060A] p-3 font-medium text-slate-200">
            <input
              type="checkbox"
              checked={bankInfo.enabled}
              onChange={(e) =>
                setBankInfo((prev) => ({ ...prev, enabled: e.target.checked }))
              }
            />
            <span>
              Bật hiển thị Chuyển khoản ngân hàng duyệt tay tại /deposit &amp;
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
                className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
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
                className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-medium text-slate-200">
                Số tài khoản
              </label>
              <input
                type="text"
                maxLength={50}
                value={bankInfo.account_number}
                onChange={(e) =>
                  setBankInfo((prev) => ({
                    ...prev,
                    account_number: e.target.value,
                  }))
                }
                placeholder="VD: 0123456789"
                className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 font-mono text-[#F8FAFC]"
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
                className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
              />
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-white/10 bg-[#06060A] p-4">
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
              <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#0F0B1A]">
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
                  <QrCode className="h-8 w-8 text-slate-500" />
                )}
              </div>

              <div className="min-w-[220px] flex-1 space-y-2">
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
                    className="min-w-[200px] flex-1 rounded-xl border border-white/10 bg-[#0F0B1A] px-3 py-2 font-mono text-[#F8FAFC]"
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
              className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
            />
          </div>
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
                placeholder="Giao License Key tự động 24/7."
                className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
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
                className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
              />
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-white/10 bg-[#06060A] p-4">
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
                className="inline-flex items-center gap-1 rounded-xl border border-[#A855F7]/40 bg-[#A855F7]/15 px-3 py-1.5 font-medium text-purple-200 hover:bg-[#A855F7]/25 disabled:opacity-50"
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
                      className="rounded-xl border border-white/10 bg-[#0F0B1A] px-3 py-2 text-[#F8FAFC]"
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
                      className="rounded-xl border border-white/10 bg-[#0F0B1A] px-3 py-2 font-mono text-[#F8FAFC]"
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
              className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 font-mono text-[#F8FAFC]"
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
              className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 font-mono text-[#F8FAFC]"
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
              className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 font-mono text-[#F8FAFC]"
            />
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex items-center gap-2 rounded-lg bg-[#8B5CF6] px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{isPending ? "Đang lưu..." : "Lưu cài đặt hệ thống"}</span>
            </button>
          </div>
          </section>
        )}
      </form>

      {activeTab === "alerts" && (
        <div className="space-y-6 text-xs">
          {/* Private Telegram / Discord Alerts */}
          <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121217] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <Bell className="h-5 w-5 text-[#8B5CF6]" />
                <div>
                  <h2 className="text-base font-bold text-[#FAFAFA]">
                    Cảnh báo Telegram Bot &amp; Discord Webhook (Bảo mật Server)
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    Token và Webhook URL được lưu riêng trong bảng bảo mật admin_private_settings, không bao giờ gửi ra storefront công khai.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isPending}
                onClick={handleSaveAlerts}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#8B5CF6] px-4 py-2 font-semibold text-white hover:brightness-110 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Lưu cấu hình Bot</span>
              </button>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-cyan-500/25 bg-[#06060A] p-4">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 font-semibold text-cyan-200">
                    <input
                      type="checkbox"
                      checked={alertSettings.telegram_enabled}
                      onChange={(e) =>
                        setAlertSettings((prev) => ({
                          ...prev,
                          telegram_enabled: e.target.checked,
                        }))
                      }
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
                  <label className="block font-medium text-slate-200">
                    Bot Token (@BotFather)
                  </label>
                  <input
                    type="password"
                    value={alertSettings.telegram_bot_token}
                    onChange={(e) =>
                      setAlertSettings((prev) => ({
                        ...prev,
                        telegram_bot_token: e.target.value,
                      }))
                    }
                    placeholder="123456789:ABCdefGHIjklMNO..."
                    className="w-full rounded-xl border border-white/10 bg-[#0F0B1A] px-3 py-2 font-mono text-[#F8FAFC]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
                    Telegram Chat ID (hoặc Group ID)
                  </label>
                  <input
                    type="text"
                    value={alertSettings.telegram_chat_id}
                    onChange={(e) =>
                      setAlertSettings((prev) => ({
                        ...prev,
                        telegram_chat_id: e.target.value,
                      }))
                    }
                    placeholder="-1001234567890"
                    className="w-full rounded-xl border border-white/10 bg-[#0F0B1A] px-3 py-2 font-mono text-[#F8FAFC]"
                  />
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-indigo-500/25 bg-[#06060A] p-4">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 font-semibold text-indigo-200">
                    <input
                      type="checkbox"
                      checked={alertSettings.discord_enabled}
                      onChange={(e) =>
                        setAlertSettings((prev) => ({
                          ...prev,
                          discord_enabled: e.target.checked,
                        }))
                      }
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
                  <label className="block font-medium text-slate-200">
                    Discord Webhook URL (https://discord.com/api/webhooks/...)
                  </label>
                  <input
                    type="password"
                    value={alertSettings.discord_webhook_url}
                    onChange={(e) =>
                      setAlertSettings((prev) => ({
                        ...prev,
                        discord_webhook_url: e.target.value,
                      }))
                    }
                    placeholder="https://discord.com/api/webhooks/..."
                    className="w-full rounded-xl border border-white/10 bg-[#0F0B1A] px-3 py-2 font-mono text-[#F8FAFC]"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-white/10 bg-[#06060A] p-4">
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
                    className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#0F0B1A] px-3 py-2 text-slate-200"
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

          {/* Operations, Support Hours & Social Proof Toast */}
          <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121217] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-emerald-400" />
                <div>
                  <h2 className="text-base font-bold text-[#FAFAFA]">
                    Giờ làm việc, Chống giả mạo &amp; Thông báo đơn mới
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    Hiển thị trạng thái Online/Offline trên nút Hỗ trợ nổi và góc popup khách vừa mua ẩn danh.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isPending}
                onClick={handleSaveOperations}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-4 py-2 font-semibold text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Lưu vận hành nhanh</span>
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
                  Giờ mở cửa (UTC+7, HH:MM)
                </label>
                <input
                  type="text"
                  value={workingHoursStart}
                  onChange={(e) => setWorkingHoursStart(e.target.value)}
                  placeholder="08:00"
                  className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 font-mono text-[#F8FAFC]"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
                  Giờ nghỉ (UTC+7, HH:MM)
                </label>
                <input
                  type="text"
                  value={workingHoursEnd}
                  onChange={(e) => setWorkingHoursEnd(e.target.value)}
                  placeholder="23:00"
                  className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 font-mono text-[#F8FAFC]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block font-medium text-slate-200">
                Cảnh báo chống giả mạo Admin (hiển thị trong Smart Support Launcher)
              </label>
              <input
                type="text"
                maxLength={240}
                value={antiPhishingNote}
                onChange={(e) => setAntiPhishingNote(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
              />
            </div>

            <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#06060A] p-3 text-slate-200">
              <input
                type="checkbox"
                checked={showRecentSalesToast}
                onChange={(e) => setShowRecentSalesToast(e.target.checked)}
              />
              <span>
                Bật popup thông báo khách vừa mua ẩn danh trên Storefront (Social Proof Toast)
              </span>
            </label>
          </section>
        </div>
      )}
    </div>
  );
}
