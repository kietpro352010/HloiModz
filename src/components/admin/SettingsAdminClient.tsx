"use client";

import {
  ArrowRight,
  Bell,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Gift,
  Globe,
  Image as ImageIcon,
  Link2,
  Loader2,
  Palette,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  clearStorefrontCacheAction,
  reconcileSePayNowAction,
  saveCardGatewaySettingsAction,
  saveGeneralSettingsAction,
  savePrivateAlertSettingsAction,
  testAdminAlertAction,
} from "@/app/admin/settings/actions";
import { createAdminPublicMediaSignedUploadAction } from "@/app/admin/upload-public-media-action";
import { AdminConfirmDialog } from "@/components/admin/AdminDialog";
import { AdminFeedbackBanner } from "@/components/admin/AdminFeedbackBanner";
import { AdminReadOnlyBanner } from "@/components/admin/AdminReadOnlyBanner";
import {
  DEFAULT_SCRATCH_CARD_RATES,
  DEFAULT_SCRATCH_CARD_WRONG_DENOM_PENALTY_PERCENT,
  SCRATCH_CARD_TELCOS,
  type ScratchCardRatesMap,
} from "@/lib/constants/payment";
import type { BankWebhookSecretSource } from "@/lib/payments/bank-webhook";
import {
  SEPAY_SEVQR_BANKS,
  SEPAY_VA_REQUIRED_BANKS,
  VIETQR_SUPPORTED_BANKS,
  buildShopQrImageUrls,
  resolveVietQrBankId,
} from "@/lib/payments/vietqr";
import type { PrivateAlertSettings } from "@/lib/supabase/types";
import { uploadFileViaSignedToken } from "@/lib/supabase/browser-signed-upload";
import { getPublicSupabaseEnv } from "@/lib/supabase/url";
import { optimizeImageForUpload } from "@/lib/utils/client-image";
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";
import { validateProductImageFile } from "@/lib/constants/admin-upload";
import type { SiteSettings, TopupBonusTier } from "@/lib/validation/settings";

export interface MaskedBankWebhookStatusView {
  configured: boolean;
  providerSource: BankWebhookSecretSource | null;
  webhookUrl: string;
  apiReconcileConfigured?: boolean;
  sandboxMode?: boolean;
  hmacRequired?: boolean;
  ipAllowlistEnabled?: boolean;
  highValueVerifyThresholdVnd?: number;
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

export interface MaskedCardGatewayView {
  card_gateway_enabled: boolean;
  card_gateway_url: string;
  card_gateway_partner_id: string;
  has_partner_key: boolean;
  masked_partner_key: string;
  callbackUrl: string;
}

type SettingsTabKey = "general" | "payment" | "footer" | "policies" | "alerts";

interface SettingsAdminClientProps {
  initialSettings: SiteSettings;
  isOwnerAdmin?: boolean;
  maskedAlertView?: MaskedPrivateAlertView;
  maskedCardGatewayView?: MaskedCardGatewayView;
  initialAlertSettings?: PrivateAlertSettings;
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

const QUICK_BANK_PRESETS = [
  { code: "MB", name: "MB Bank" },
  { code: "VCB", name: "Vietcombank" },
  { code: "ACB", name: "ACB" },
  { code: "TCB", name: "Techcombank" },
  { code: "BIDV", name: "BIDV" },
  { code: "ICB", name: "VietinBank" },
  { code: "TPB", name: "TPBank" },
  { code: "VPB", name: "VPBank" },
] as const;

function isSafePreviewUrl(value: string): boolean {
  return isSafePublicMediaUrl(value);
}

export function SettingsAdminClient({
  initialSettings,
  isOwnerAdmin = true,
  maskedAlertView,
  maskedCardGatewayView,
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
  const [scratchCardRates, setScratchCardRates] = useState<ScratchCardRatesMap>(
    () => ({
      ...DEFAULT_SCRATCH_CARD_RATES,
      ...(initialSettings.scratch_card_rates ?? {}),
    })
  );
  const [scratchCardPenaltyPercent, setScratchCardPenaltyPercent] =
    useState<number>(
      initialSettings.scratch_card_wrong_denom_penalty_percent ??
        DEFAULT_SCRATCH_CARD_WRONG_DENOM_PENALTY_PERCENT
    );
  const [cardGatewayEnabled, setCardGatewayEnabled] = useState<boolean>(
    maskedCardGatewayView?.card_gateway_enabled ?? false
  );
  const [cardGatewayUrl, setCardGatewayUrl] = useState<string>(
    maskedCardGatewayView?.card_gateway_url ?? ""
  );
  const [cardGatewayPartnerId, setCardGatewayPartnerId] = useState<string>(
    maskedCardGatewayView?.card_gateway_partner_id ?? ""
  );
  const [cardGatewayPartnerKey, setCardGatewayPartnerKey] = useState<string>("");
  const [clearCardGatewayKey, setClearCardGatewayKey] = useState<boolean>(false);
  const [savingCardGateway, setSavingCardGateway] = useState<boolean>(false);
  const hasExistingCardGatewayKey =
    maskedCardGatewayView?.has_partner_key ?? false;
  const [maintenanceMode, setMaintenanceMode] = useState(
    initialSettings.maintenance_mode
  );
  const [maintenanceMessage, setMaintenanceMessage] = useState(
    initialSettings.maintenance_message
  );
  const [bankInfo, setBankInfo] = useState(initialSettings.bank_info);
  const [copiedWebhookField, setCopiedWebhookField] = useState<string | null>(
    null
  );
  const [reconcilingSePay, setReconcilingSePay] = useState(false);

  const copyWebhookHelper = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedWebhookField(key);
      window.setTimeout(() => setCopiedWebhookField(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleRunSePayReconcile = async () => {
    setReconcilingSePay(true);
    setFeedback(null);
    try {
      const res = await reconcileSePayNowAction();
      setFeedback({
        type: res.ok ? "success" : "error",
        text: res.message,
      });
      if (res.ok && (res.credited ?? 0) > 0) {
        router.refresh();
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Không thể chạy đối soát SePay API v2 lúc này.",
      });
    } finally {
      setReconcilingSePay(false);
    }
  };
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

  const [clearingCache, setClearingCache] = useState(false);

  const handleClearStorefrontCache = () => {
    setFeedback(null);
    setClearingCache(true);
    startTransition(async () => {
      try {
        const res = await clearStorefrontCacheAction();
        setFeedback({ type: res.ok ? "success" : "error", text: res.message });
        if (res.ok) {
          router.refresh();
        }
      } finally {
        setClearingCache(false);
      }
    });
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);

    const trimmedMin = depositMin.trim();
    const trimmedMax = depositMax.trim();
    const parsedMin = Number.parseInt(trimmedMin, 10);
    const parsedMax = Number.parseInt(trimmedMax, 10);

    if (isOwnerAdmin) {
      if (!trimmedMin || !Number.isFinite(parsedMin) || parsedMin < 1000) {
        setFeedback({
          type: "error",
          text: "Vui lòng nhập hạn mức nạp tối thiểu hợp lệ (từ 1.000 ₫ trở lên).",
        });
        return;
      }
      if (!trimmedMax || !Number.isFinite(parsedMax) || parsedMax < 1000) {
        setFeedback({
          type: "error",
          text: "Vui lòng nhập hạn mức nạp tối đa hợp lệ (từ 1.000 ₫ trở lên).",
        });
        return;
      }
      if (parsedMax < parsedMin) {
        setFeedback({
          type: "error",
          text: "Hạn mức nạp tối đa phải lớn hơn hoặc bằng hạn mức tối thiểu.",
        });
        return;
      }
    }

    startTransition(async () => {
      const res = await saveGeneralSettingsAction({
        store_name: storeName,
        store_tagline: storeTagline,
        logo_url: logoUrl.trim() || null,
        favicon_url: faviconUrl.trim() || null,
        og_image_url: ogImageUrl.trim() || null,
        deposit_min_vnd:
          isOwnerAdmin ? parsedMin : initialSettings.deposit_min_vnd,
        deposit_max_vnd:
          isOwnerAdmin ? parsedMax : initialSettings.deposit_max_vnd,
        maintenance_mode: maintenanceMode,
        maintenance_message: maintenanceMessage,
        ...(isOwnerAdmin
          ? {
              topup_bonus_tiers: topupBonusTiers,
              vip_tiers_enabled: vipTiersEnabled,
              scratch_card_rates: scratchCardRates,
              scratch_card_wrong_denom_penalty_percent:
                scratchCardPenaltyPercent,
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

  const handleSaveCardGateway = async () => {
    if (!isOwnerAdmin || savingCardGateway) return;
    setSavingCardGateway(true);
    setFeedback(null);
    try {
      const res = await saveCardGatewaySettingsAction({
        card_gateway_enabled: cardGatewayEnabled,
        card_gateway_url: cardGatewayUrl.trim(),
        card_gateway_partner_id: cardGatewayPartnerId.trim(),
        card_gateway_partner_key: cardGatewayPartnerKey.trim(),
        has_existing_partner_key: hasExistingCardGatewayKey,
        clear_card_gateway_partner_key: clearCardGatewayKey,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setCardGatewayPartnerKey("");
        setClearCardGatewayKey(false);
        router.refresh();
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Không thể lưu cấu hình cổng gạch thẻ tự động lúc này.",
      });
    } finally {
      setSavingCardGateway(false);
    }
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
      ? ([{ key: "payment", label: "2. Ngân hàng & Thẻ cào" }] as const)
      : []),
    { key: "footer", label: "3. Chân trang" },
    { key: "policies", label: "4. Chính sách" },
    ...(isOwnerAdmin
      ? ([{ key: "alerts", label: "5. Bot Cảnh báo" }] as const)
      : []),
  ];

  const isBrandReady = Boolean(storeName.trim() && storeTagline.trim());
  const isBankReady = Boolean(
    bankInfo.enabled &&
      (bankInfo.bank_code?.trim() || bankInfo.bank_name.trim()) &&
      (bankInfo.va_account_number?.trim() || bankInfo.account_number.trim()) &&
      bankInfo.account_holder.trim()
  );
  const isSupportReady = Boolean(
    initialSettings.support.zalo_url.trim() ||
      initialSettings.support.discord_url.trim() ||
      initialSettings.support.telegram_url.trim() ||
      initialSettings.support.email.trim() ||
      (initialSettings.support.floating_dock_buttons ?? []).some(
        (btn) => btn.enabled && btn.url.trim().length > 0
      )
  );
  const completedSetupSteps = [
    isBrandReady,
    isBankReady,
    isSupportReady,
  ].filter(Boolean).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Cài đặt Cửa hàng &amp; Ngân hàng VietQR
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Chỉ cần hoàn thành 3 bước cơ bản bên dưới là shop sẵn sàng nhận nạp ví và bán hàng. Các tùy chọn ít dùng đã được gập gọn.
          </p>
        </div>
        <Link
          href="/admin/appearance"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:border-[#1447E6] hover:text-[#1447E6]"
        >
          <Palette className="h-3.5 w-3.5 text-[#1447E6]" aria-hidden="true" />
          <span>Tùy biến Trang chủ</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {!isOwnerAdmin && (
        <AdminReadOnlyBanner
          title="Chế độ Chỉ xem — Cài đặt cứng cửa hàng"
          description="Quản trị viên chỉ được xem thông tin cửa hàng ở chế độ chỉ đọc. Mọi cấu hình thương hiệu, ngân hàng VietQR, tỷ lệ thẻ cào, cổng gạch thẻ và Bot cảnh báo chỉ dành cho Chủ shop."
        />
      )}

      {isOwnerAdmin && (
        <section
          aria-label="Thiết lập nhanh cửa hàng 3 bước"
          data-testid="admin-quick-setup-checklist"
          className="rounded-2xl border border-blue-200 bg-blue-50/50 p-4 text-xs"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-bold text-slate-900">
                Thiết lập nhanh cửa hàng (3 bước cốt lõi)
              </p>
              <p className="text-[11px] text-slate-600">
                Bấm từng bước để điền ngay các mục bắt buộc, sau đó bấm &ldquo;Lưu cài đặt hệ thống&rdquo;.
              </p>
            </div>
            <span className="rounded-full border border-blue-200 bg-white px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#1447E6] tabular-nums">
              {completedSetupSteps}/3 bước sẵn sàng
            </span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => handleSelectTab("general")}
              className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                activeTab === "general"
                  ? "border-[#1447E6] bg-white shadow-xs"
                  : "border-slate-200 bg-white hover:border-blue-300"
              }`}
            >
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                  isBrandReady
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-blue-100 text-[#1447E6]"
                }`}
              >
                {isBrandReady ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : "1"}
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">1. Tên &amp; Logo shop</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {isBrandReady ? `Đang dùng: ${storeName}` : "Đặt tên thương hiệu & logo"}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleSelectTab("payment")}
              className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                activeTab === "payment"
                  ? "border-[#1447E6] bg-white shadow-xs"
                  : "border-slate-200 bg-white hover:border-blue-300"
              }`}
            >
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                  isBankReady
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {isBankReady ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : "2"}
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">2. Ngân hàng VietQR / VA</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {isBankReady
                    ? bankInfo.va_account_number?.trim()
                      ? `Đã gắn VA: ${bankInfo.va_account_number.trim()}`
                      : `Đã bật ${bankInfo.bank_name || "VietQR"}`
                    : "Điền STK hoặc VA SePay để nhận nạp"}
                </p>
              </div>
            </button>

            <Link
              href="/admin/appearance"
              className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-[#1447E6]"
            >
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                  isSupportReady
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                {isSupportReady ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : "3"}
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">3. Trang chủ &amp; Hỗ trợ →</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {isSupportReady
                    ? "Đã có kênh liên hệ · Chỉnh banner"
                    : "Thêm Zalo / Discord & chỉnh banner"}
                </p>
              </div>
            </Link>
          </div>
        </section>
      )}

      <AdminFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      <div className="static z-20 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-lg shadow-slate-900/10 sm:sticky sm:top-14">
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
                    ? "bg-blue-50 text-[#1447E6] ring-1 ring-inset ring-[#1447E6]/45"
                    : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {isOwnerAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            {(activeTab === "alerts" ? alertsDirty : generalDirty) && (
              <span className="rounded-full border border-amber-200 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-medium text-amber-800">
                Chưa lưu thay đổi
              </span>
            )}
            <button
              type="button"
              disabled={isPending || clearingCache}
              onClick={handleClearStorefrontCache}
              title="Xóa cache máy chủ để đồng bộ ngay sau khi reset/sửa trực tiếp trên Supabase"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 font-medium text-slate-700 transition hover:border-blue-300 hover:text-[#1447E6] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${clearingCache ? "animate-spin" : ""}`} />
              <span>{clearingCache ? "Đang đồng bộ..." : "Đồng bộ DB"}</span>
            </button>
            {activeTab === "alerts" ? (
              <button
                type="button"
                disabled={isPending}
                onClick={handleSaveAlerts}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent-solid,#193CB8)] px-4 font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{isPending ? "Đang lưu..." : "Lưu Bot cảnh báo"}</span>
              </button>
            ) : (
              <button
                type="submit"
                form="general-settings-form"
                disabled={isPending}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent-solid,#193CB8)] px-4 font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{isPending ? "Đang lưu..." : "Lưu cài đặt hệ thống"}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* General Settings & Policies Form */}
      <form
        id="general-settings-form"
        noValidate
        onSubmit={handleSubmit}
        onChange={() => {
          if (isOwnerAdmin) setGeneralDirty(true);
        }}
        className="space-y-6 text-xs"
      >
        <fieldset disabled={!isOwnerAdmin} className="space-y-6">

        {activeTab === "general" && (
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
              <Settings className="h-5 w-5 text-[#1447E6]" />
              <h2 className="text-base font-bold text-slate-900">
                Thông tin cơ bản cửa hàng
              </h2>
            </div>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageIcon className="h-4 w-4 text-[#1447E6]" />
                <span className="font-semibold text-slate-800">
                  Logo cửa hàng
                </span>
              </div>
              {logoUrl.trim() !== "" && (
                <button
                  type="button"
                  onClick={() => {
                    setGeneralDirty(true);
                    setLogoUrl("");
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-red-500/20"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Xóa logo về mặc định</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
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
                  <ShieldCheck className="h-6 w-6 text-[#1447E6]" />
                )}
              </div>

              <div className="min-w-0 w-full flex-1 space-y-2 sm:w-auto sm:min-w-[220px]">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="https://... hoặc /logo.png (để trống dùng biểu tượng mặc định)"
                    className="min-w-0 w-full flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 sm:w-auto sm:min-w-[200px]"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#1447E6]/40 bg-[#1447E6]/15 px-3 py-2 font-medium text-[#1447E6] hover:bg-slate-100">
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
                <p className="text-[11px] text-slate-500">
                  Ảnh JPEG, PNG, WebP hoặc GIF &le; 5 MB (để trống nếu dùng biểu tượng mặc định).
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="block font-medium text-slate-800">
                Tên cửa hàng
              </label>
              <input
                type="text"
                required
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-medium text-slate-800">
                Khẩu hiệu (Tagline)
              </label>
              <input
                type="text"
                required
                value={storeTagline}
                onChange={(e) => setStoreTagline(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>
          </div>

          <details className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <summary className="cursor-pointer font-semibold text-slate-800 hover:text-slate-900">
              Tùy chọn nâng cao: Bảo trì cửa hàng, Favicon &amp; Ảnh chia sẻ MXH
            </summary>
            <div className="mt-4 space-y-4">
              <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                <label className="flex items-center gap-2 font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={maintenanceMode}
                    onChange={(e) => setMaintenanceMode(e.target.checked)}
                  />
                  <span>Tạm bật chế độ bảo trì (khách tạm thời không vào được shop)</span>
                </label>
                {maintenanceMode && (
                  <div className="space-y-1">
                    <label className="block text-slate-600">
                      Lời nhắn khi bảo trì
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={maintenanceMessage}
                      onChange={(e) => setMaintenanceMessage(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                    />
                  </div>
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Globe className="h-4 w-4 text-[#1447E6]" />
                    <span className="font-semibold text-slate-800">
                      Biểu tượng tab trình duyệt (Favicon)
                    </span>
                  </div>
                  {faviconUrl.trim() !== "" && (
                    <button
                      type="button"
                      onClick={() => {
                        setGeneralDirty(true);
                        setFaviconUrl("");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-red-500/10 px-2 py-0.5 text-[11px] text-rose-700 hover:bg-red-500/20"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Xóa</span>
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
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
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-slate-900"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-800 hover:border-[#1447E6]/50">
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

              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ImageIcon className="h-4 w-4 text-[#3B82F6]" />
                    <span className="font-semibold text-slate-800">
                      Ảnh xem trước khi gửi link (Facebook / Zalo)
                    </span>
                  </div>
                  {ogImageUrl.trim() !== "" && (
                    <button
                      type="button"
                      onClick={() => {
                        setGeneralDirty(true);
                        setOgImageUrl("");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-red-500/10 px-2 py-0.5 text-[11px] text-rose-700 hover:bg-red-500/20"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Xóa</span>
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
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
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-slate-900"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-800 hover:border-[#3B82F6]/50">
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
            </div>
          </details>
          </section>
        )}

        {activeTab === "payment" && isOwnerAdmin && (
          <div className="space-y-6">
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
              <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
                <Building2 className="h-5 w-5 text-[#1447E6]" />
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Tài khoản Ngân hàng nhận tiền &amp; VietQR
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Chọn ngân hàng, điền số tài khoản (hoặc số tài khoản ảo VA SePay) và tên chủ tài khoản — hệ thống tự tạo mã QR động cho từng đơn nạp.
                  </p>
                </div>
              </div>

          <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 font-medium text-slate-800">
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

          {/* 1-click popular bank picker */}
          <div className="space-y-1.5" data-testid="admin-quick-bank-picker">
            <p className="text-[11px] font-semibold text-slate-600">
              Chọn nhanh ngân hàng phổ biến (1 chạm):
            </p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_BANK_PRESETS.map((preset) => {
                const isActive =
                  (bankInfo.bank_code ?? "").toUpperCase() === preset.code;
                return (
                  <button
                    key={preset.code}
                    type="button"
                    onClick={() => {
                      setGeneralDirty(true);
                      setBankInfo((prev) => ({
                        ...prev,
                        enabled: true,
                        bank_code: preset.code,
                        bank_name: preset.name,
                      }));
                    }}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                      isActive
                        ? "border-[#1447E6] bg-blue-50 text-[#1447E6]"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 hover:text-[#1447E6]"
                    }`}
                  >
                    {preset.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <label className="block font-medium text-slate-800">
                Mã ngân hàng VietQR
              </label>
              <select
                aria-label="Mã ngân hàng VietQR"
                value={bankInfo.bank_code ?? ""}
                onChange={(e) =>
                  setBankInfo((prev) => ({ ...prev, bank_code: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              >
                <option value="">Tự động nhận diện từ tên</option>
                {VIETQR_SUPPORTED_BANKS.map((bank) => (
                  <option key={bank.code} value={bank.code}>
                    {bank.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500">
                {resolveVietQrBankId(bankInfo.bank_code, bankInfo.bank_name)
                  ? `Tự động tạo mã VietQR: ${resolveVietQrBankId(
                      bankInfo.bank_code,
                      bankInfo.bank_name
                    )}`
                  : "Chọn mã hoặc nhập tên ngân hàng phổ biến để tự điền số tiền + mã CK."}
              </p>
            </div>
            <div className="space-y-1">
              <label className="block font-medium text-slate-800">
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
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-medium text-slate-800">
                Số tài khoản ngân hàng gốc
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
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-medium text-slate-800">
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
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>
          </div>

          {/* Direct SePay Official VA field — visible upfront so shop owners linking a VA never miss it */}
          {(() => {
            const resolvedId = resolveVietQrBankId(
              bankInfo.bank_code,
              bankInfo.bank_name
            );
            const hasVa = Boolean((bankInfo.va_account_number ?? "").trim());
            const needsVaHint = Boolean(
              resolvedId && SEPAY_VA_REQUIRED_BANKS.has(resolvedId) && !hasVa
            );
            const needsSevqrHint = Boolean(
              resolvedId &&
                SEPAY_SEVQR_BANKS.has(resolvedId) &&
                !bankInfo.require_sevqr_prefix
            );
            return (
              <div className="space-y-2.5 rounded-xl border border-blue-200/80 bg-blue-50/50 p-4 dark:border-blue-500/25 dark:bg-blue-950/20">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="sepay-va-account-input"
                    className="font-semibold text-slate-900 dark:text-slate-100"
                  >
                    Số tài khoản ảo (VA) SePay{" "}
                    <span className="font-normal text-slate-500 dark:text-slate-400">
                      (Khuyên dùng nếu đã tạo VA trên my.sepay.vn)
                    </span>
                  </label>
                  <span className="rounded-md bg-blue-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1447E6] dark:text-blue-300">
                    {hasVa ? "Đang ưu tiên VA" : "Tùy chọn"}
                  </span>
                </div>
                <input
                  id="sepay-va-account-input"
                  type="text"
                  maxLength={50}
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  value={bankInfo.va_account_number ?? ""}
                  onChange={(e) =>
                    setBankInfo((prev) => ({
                      ...prev,
                      va_account_number: e.target.value,
                    }))
                  }
                  placeholder="VD: VQRQ12345678 hoặc số VA riêng của bạn (để trống nếu dùng STK gốc)"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                  Khi điền số VA ở đây, web tự sinh mã QR động (gắn sẵn số tiền + mã <code className="font-mono font-semibold">HLM...</code>), hiển thị &amp; sao chép đúng số VA cho khách tại <code className="font-mono">/deposit</code> &amp; <code className="font-mono">/support</code>, đồng thời khóa đối soát Webhook theo đúng số VA này.
                </p>
                {needsVaHint && (
                  <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                    Lưu ý SePay: Ngân hàng {resolvedId} yêu cầu dùng Số tài khoản ảo (VA) chính thức để nhận biến động tự động.
                  </p>
                )}
                {needsSevqrHint && (
                  <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                    Lưu ý SePay: Tài khoản VietinBank cá nhân/hộ kinh doanh cần bật tiền tố SEVQR trong phần Tùy chọn nâng cao bên dưới để ngân hàng đẩy giao dịch về SePay.
                  </p>
                )}
              </div>
            );
          })()}

          <details className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/40">
            <summary className="cursor-pointer font-semibold text-slate-800 hover:text-[#1447E6] dark:text-slate-200">
              Tùy chọn nâng cao: Hạn mức nạp ({Number(depositMin || 0).toLocaleString("vi-VN")}–{Number(depositMax || 0).toLocaleString("vi-VN")} ₫), Nguồn QR, Mã TKP, SEVQR &amp; Ảnh QR tĩnh
            </summary>
            <div className="mt-4 space-y-4">
              <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="block font-medium text-slate-800">
                      Hạn mức nạp tối thiểu (VND)
                    </label>
                    <input
                      type="number"
                      min={1000}
                      required
                      disabled={!isOwnerAdmin}
                      value={depositMin}
                      onChange={(e) => setDepositMin(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-medium text-slate-800">
                      Hạn mức nạp tối đa (VND)
                    </label>
                    <input
                      type="number"
                      min={1000}
                      required
                      disabled={!isOwnerAdmin}
                      value={depositMax}
                      onChange={(e) => setDepositMax(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  Mặc định 1.000 ₫ – 50.000.000 ₫ (bội số 1.000 ₫). Chỉ Chủ shop mới thay đổi được hạn mức này.
                </p>
              </div>
          <div className="space-y-3 rounded-xl border border-blue-200/80 bg-blue-50/50 p-4 dark:border-blue-500/25 dark:bg-blue-950/20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Cấu hình SePay VietQR bổ sung (Nguồn QR / TKP / SEVQR)
              </span>
              <span className="rounded-md bg-blue-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1447E6] dark:text-blue-300">
                vietqr.app
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="block font-medium text-slate-800 dark:text-slate-200">
                  Nguồn tạo ảnh QR động
                </label>
                <select
                  aria-label="Nguồn tạo ảnh QR động"
                  value={bankInfo.qr_provider ?? "sepay"}
                  onChange={(e) =>
                    setBankInfo((prev) => ({
                      ...prev,
                      qr_provider:
                        e.target.value === "vietqr" ? "vietqr" : "sepay",
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="sepay">
                    SePay VietQR (vietqr.app — Khuyến nghị)
                  </option>
                  <option value="vietqr">VietQR.io (img.vietqr.io)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block font-medium text-slate-800 dark:text-slate-200">
                  Mã VA theo nội dung TKP (Chỉ dùng khi không có VA riêng)
                </label>
                <input
                  type="text"
                  maxLength={24}
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  value={bankInfo.content_va_code ?? ""}
                  onChange={(e) =>
                    setBankInfo((prev) => ({
                      ...prev,
                      content_va_code: e.target.value.replace(/[^A-Za-z0-9]/g, ""),
                    }))
                  }
                  placeholder="VD: 001 → tự ghép TKP001"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              <input
                type="checkbox"
                checked={Boolean(bankInfo.require_sevqr_prefix)}
                onChange={(e) =>
                  setBankInfo((prev) => ({
                    ...prev,
                    require_sevqr_prefix: e.target.checked,
                  }))
                }
              />
              <span>
                Tự động thêm tiền tố <code className="font-mono font-bold">SEVQR</code> vào nội dung chuyển khoản (bắt buộc với tài khoản VietinBank cá nhân/HKD trên SePay)
              </span>
            </label>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <QrCode className="h-4 w-4 text-[#3B82F6]" />
                <span className="font-semibold text-slate-800">
                  Ảnh mã QR tĩnh dự phòng (tùy chọn)
                </span>
              </div>
              {Boolean(bankInfo.qr_image_url?.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    setGeneralDirty(true);
                    setBankInfo((prev) => ({ ...prev, qr_image_url: null }));
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-red-500/20"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Xóa ảnh QR</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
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
                    className="min-w-0 w-full flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 sm:w-auto sm:min-w-[200px]"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#3B82F6]/40 bg-[#3B82F6]/15 px-3 py-2 font-medium text-[#1447E6] hover:bg-[#3B82F6]/25">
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
                <p className="text-[11px] text-slate-500">
                  Ảnh QR hiển thị trực tiếp cho khách quét khi tạo yêu cầu nạp
                  tiền chuyển khoản tại <span className="font-mono">/deposit</span>.
                  Hỗ trợ JPEG, PNG, WebP, GIF &le; 5 MB tải lên bucket{" "}
                  <span className="font-mono">public-media</span>.
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <label className="block font-medium text-slate-800">
              Ghi chú hiển thị cho khách khi nạp
            </label>
            <textarea
              rows={2}
              maxLength={300}
              value={bankInfo.note}
              onChange={(e) =>
                setBankInfo((prev) => ({ ...prev, note: e.target.value }))
              }
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
            />
          </div>
            </div>
          </details>

          {(() => {
            const sampleQr = buildShopQrImageUrls({
              bankInfo,
              amount: 50_000,
              transferCode: "HLM123456789",
              storeName,
              preferSePay: Boolean(bankWebhookStatus?.configured),
            });
            if (!sampleQr.primaryUrl) return null;
            return (
              <div
                data-testid="admin-deposit-live-preview"
                className="flex flex-wrap items-center gap-4 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 dark:border-emerald-500/30"
              >
                <div className="qr-quiet-zone rounded-xl border border-slate-200 p-2 shadow-2xs">
                  <Image
                    src={sampleQr.primaryUrl}
                    alt="Xem trước mã VietQR tự động kèm mã đơn"
                    width={116}
                    height={116}
                    unoptimized
                    className="h-28 w-28 object-contain"
                  />
                </div>
                <div className="min-w-0 w-full flex-1 space-y-2 sm:w-auto sm:min-w-[220px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      Khách sẽ thấy trên trang Nạp ví (Mẫu 50.000 ₫)
                    </p>
                    <span className="rounded-full border border-emerald-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700">
                      {sampleQr.provider === "sepay" ? "SePay QR" : "VietQR.io"}
                    </span>
                  </div>
                  <div className="grid gap-1.5 rounded-lg border border-slate-200 bg-white p-2.5 text-[11px] sm:grid-cols-2">
                    <p className="text-slate-600">
                      Ngân hàng:{" "}
                      <strong className="text-slate-900">
                        {bankInfo.bank_name || bankInfo.bank_code || "Chưa đặt"}
                      </strong>
                    </p>
                    <p className="text-slate-600">
                      Chủ TK:{" "}
                      <strong className="text-slate-900">
                        {bankInfo.account_holder || "Chưa điền"}
                      </strong>
                    </p>
                    <p className="font-mono text-slate-600">
                      {bankInfo.va_account_number?.trim() ? "Số VA:" : "STK:"}{" "}
                      <strong className="text-slate-900">{sampleQr.effectiveAccount}</strong>
                    </p>
                    <p className="font-mono text-slate-600">
                      Nội dung:{" "}
                      <strong className="text-[#1447E6]">{sampleQr.effectiveMemo}</strong>
                    </p>
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                    Mở App Ngân hàng quét thử mã này để kiểm tra đúng tên chủ tài khoản và số tiền 50.000 ₫ trước khi bấm Lưu.
                  </p>
                </div>
              </div>
            );
          })()}
            </section>

            {/* SePay Webhook Status & Technical Setup (Collapsed cleanly below Bank & QR setup) */}
            <details className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 text-xs dark:border-emerald-500/30 sm:p-5">
              <summary className="cursor-pointer list-item font-bold text-slate-900">
                <span className="inline-flex flex-wrap items-center gap-2 align-middle">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  <span>Kết nối Webhook tự động SePay</span>
                  {bankWebhookStatus && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        bankWebhookStatus.configured
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {bankWebhookStatus.configured ? "Đang bật tự động" : "Đang duyệt tay"}
                    </span>
                  )}
                </span>
              </summary>
              <div className="mt-4 space-y-3 border-t border-emerald-200/80 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] leading-relaxed text-slate-600">
                    Khi gắn Webhook SePay, khách chuyển đúng mã sẽ được cộng tiền vào Ví tự động 24/7 (kèm chống giả mạo nội dung, sai số tiền và sai tài khoản nhận).
                  </p>
                  {bankWebhookStatus?.apiReconcileConfigured && (
                    <button
                      type="button"
                      disabled={reconcilingSePay}
                      onClick={() => void handleRunSePayReconcile()}
                      className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-50 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${reconcilingSePay ? "animate-spin" : ""}`}
                      />
                      <span>
                        {reconcilingSePay
                          ? "Đang đối soát..."
                          : "Đối soát SePay API ngay"}
                      </span>
                    </button>
                  )}
                </div>

                {bankWebhookStatus && (
                  <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-white p-3 text-[11px] text-slate-700">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-semibold ${
                          bankWebhookStatus.configured
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        Webhook:{" "}
                        {bankWebhookStatus.configured
                          ? bankWebhookStatus.providerSource?.startsWith("SEPAY")
                            ? "Đang bật (SePay)"
                            : bankWebhookStatus.providerSource?.startsWith("CASSO")
                              ? "Đang bật (Casso)"
                              : "Đang bật"
                          : "Chưa bật (đang duyệt tay)"}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-semibold ${
                          bankWebhookStatus.apiReconcileConfigured
                            ? "bg-blue-50 text-[#1447E6]"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        SePay API v2 Đối soát:{" "}
                        {bankWebhookStatus.apiReconcileConfigured
                          ? "Đang bật"
                          : "Tùy chọn"}
                      </span>
                      {bankWebhookStatus.hmacRequired && (
                        <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800">
                          Bắt buộc HMAC-SHA256
                        </span>
                      )}
                      {bankWebhookStatus.ipAllowlistEnabled && (
                        <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800">
                          Đã khóa IP SePay
                        </span>
                      )}
                    </div>

                    <div className="grid gap-2 pt-1 sm:grid-cols-2">
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                        <div className="min-w-0">
                          <p className="text-[10px] font-medium text-slate-500">
                            Webhook URL (dán vào my.sepay.vn → Webhooks)
                          </p>
                          <p className="truncate font-mono text-[11px] font-semibold text-slate-900">
                            {bankWebhookStatus.webhookUrl}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void copyWebhookHelper(
                              "webhook-url",
                              bankWebhookStatus.webhookUrl
                            )
                          }
                          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700 hover:border-blue-300 hover:text-[#1447E6]"
                        >
                          {copiedWebhookField === "webhook-url" ? (
                            <Check className="h-3 w-3 text-emerald-500" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>
                            {copiedWebhookField === "webhook-url" ? "Đã chép" : "Chép"}
                          </span>
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                        <div className="min-w-0">
                          <p className="text-[10px] font-medium text-slate-500">
                            Cấu trúc mã thanh toán (my.sepay.vn → Cấu hình chung)
                          </p>
                          <p className="font-mono text-[11px] font-semibold text-slate-900">
                            Tiền tố: HLM · Số nguyên · Độ dài 9–9
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void copyWebhookHelper("paycode", "HLM")}
                          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700 hover:border-blue-300 hover:text-[#1447E6]"
                        >
                          {copiedWebhookField === "paycode" ? (
                            <Check className="h-3 w-3 text-emerald-500" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>
                            {copiedWebhookField === "paycode" ? "Đã chép" : "Chép HLM"}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="mt-2 rounded-lg border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                      <p className="font-semibold">
                        Kênh Nạp Thẻ Cào (75% · Duyệt tay) đang bật sẵn
                      </p>
                      <p className="mt-0.5 text-[10.5px] opacity-90">
                        4 nhà mạng (Viettel, Mobifone, Vinaphone, Garena) · 7 mệnh giá (20k–500k) · Tự tính cộng 75% vào ví khi Admin duyệt tại{" "}
                        <Link
                          href="/admin/transactions?tab=deposits"
                          className="font-semibold underline"
                        >
                          Đơn &amp; Nạp ví
                        </Link>
                        .
                      </p>
                    </div>

                    <p className="text-[11px] leading-relaxed text-slate-500">
                      Hướng dẫn nhanh: Dán Webhook URL vào <strong>my.sepay.vn → Webhooks</strong>, chọn xác thực <strong>HMAC-SHA256</strong>, bật <strong>Tiền vào</strong> + <strong>Tự động gửi lại khi server trả lỗi</strong>.
                    </p>
                  </div>
                )}
              </div>
            </details>

            {/* Dynamic Scratch Card Rates & Wrong-Denomination Penalty (Owner Admin only) */}
            <section
              data-testid="admin-scratch-card-rates-section"
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-5 w-5 text-[#1447E6]" aria-hidden="true" />
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Tỷ lệ quy đổi Thẻ cào theo nhà mạng &amp; Phạt sai mệnh giá
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Điều chỉnh % thực nhận của từng nhà mạng (50%–98%) và mức phạt sai mệnh giá. Bấm &ldquo;Lưu cài đặt hệ thống&rdquo; để áp dụng ngay cho trang /deposit &amp; SQL duyệt thẻ.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {SCRATCH_CARD_TELCOS.map((t) => (
                  <div key={t.value} className="space-y-1">
                    <label
                      htmlFor={`card-rate-${t.value}`}
                      className="block font-medium text-slate-800"
                    >
                      {t.label} (% thực nhận)
                    </label>
                    <input
                      id={`card-rate-${t.value}`}
                      type="number"
                      min={50}
                      max={98}
                      step={1}
                      value={scratchCardRates[t.value]}
                      onChange={(e) => {
                        const parsed = Number.parseInt(e.target.value, 10);
                        setGeneralDirty(true);
                        setScratchCardRates((prev) => ({
                          ...prev,
                          [t.value]: Number.isFinite(parsed)
                            ? Math.max(50, Math.min(98, parsed))
                            : 75,
                        }));
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono font-semibold text-slate-900"
                    />
                  </div>
                ))}

                <div className="space-y-1">
                  <label
                    htmlFor="card-wrong-denom-penalty"
                    className="block font-medium text-rose-800"
                  >
                    Phạt sai mệnh giá (%)
                  </label>
                  <input
                    id="card-wrong-denom-penalty"
                    type="number"
                    min={0}
                    max={90}
                    step={1}
                    value={scratchCardPenaltyPercent}
                    onChange={(e) => {
                      const parsed = Number.parseInt(e.target.value, 10);
                      setGeneralDirty(true);
                      setScratchCardPenaltyPercent(
                        Number.isFinite(parsed)
                          ? Math.max(0, Math.min(90, parsed))
                          : 50
                      );
                    }}
                    className="w-full rounded-xl border border-rose-200 bg-rose-50/40 px-3 py-2 font-mono font-semibold text-rose-900"
                  />
                  <p className="text-[10.5px] text-slate-500">
                    Tính trên MIN(mệnh giá khai, thẻ thật)
                  </p>
                </div>
              </div>
            </section>

            {/* 24/7 Automated ChargingWS v2 Card Gateway (Owner Admin only) */}
            <section
              data-testid="admin-card-gateway-section"
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Cổng gạch thẻ cào tự động 24/7 (ChargingWS v2)
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Tùy chọn kết nối TheSieuRe, GachThe1s, Doithe1s... Nếu tắt hoặc cổng đối tác lỗi, thẻ tự động chuyển về hàng đợi duyệt tay an toàn.
                    </p>
                  </div>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${
                    cardGatewayEnabled
                      ? "border-emerald-200 bg-emerald-500/15 text-emerald-700"
                      : "border-slate-200 bg-slate-100 text-slate-600"
                  }`}
                >
                  {cardGatewayEnabled ? "Đang bật tự động 24/7" : "Đang duyệt tay"}
                </span>
              </div>

              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 font-medium text-slate-800">
                <input
                  type="checkbox"
                  data-testid="card-gateway-enabled-checkbox"
                  checked={cardGatewayEnabled}
                  onChange={(e) => setCardGatewayEnabled(e.target.checked)}
                />
                <span>
                  Bật gửi thẻ tự động qua cổng ChargingWS v2 (ký MD5 + Callback tự cộng ví)
                </span>
              </label>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">
                    URL API Cổng gạch thẻ (HTTPS)
                  </label>
                  <input
                    type="url"
                    value={cardGatewayUrl}
                    onChange={(e) => setCardGatewayUrl(e.target.value)}
                    placeholder="https://thesieure.com/chargingws/v2"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">
                    Partner ID
                  </label>
                  <input
                    type="text"
                    value={cardGatewayPartnerId}
                    onChange={(e) => setCardGatewayPartnerId(e.target.value)}
                    placeholder="Nhập Partner ID đối tác"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">
                    Partner Key (Bảo mật · chỉ ghi)
                  </label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={cardGatewayPartnerKey}
                    onChange={(e) => {
                      setCardGatewayPartnerKey(e.target.value);
                      if (e.target.value) setClearCardGatewayKey(false);
                    }}
                    placeholder={
                      hasExistingCardGatewayKey
                        ? `${maskedCardGatewayView?.masked_partner_key || "••••••••"} (để trống giữ nguyên)`
                        : "Nhập Partner Key bí mật"
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900"
                  />
                  {hasExistingCardGatewayKey && (
                    <label className="inline-flex items-center gap-1.5 pt-1 text-[10.5px] text-rose-700">
                      <input
                        type="checkbox"
                        checked={clearCardGatewayKey}
                        onChange={(e) => setClearCardGatewayKey(e.target.checked)}
                      />
                      <span>Xóa Partner Key đã lưu</span>
                    </label>
                  )}
                </div>
              </div>

              {maskedCardGatewayView?.callbackUrl && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-[10.5px] font-semibold text-slate-600">
                      Callback URL (dán vào cấu hình API trên web gạch thẻ):
                    </p>
                    <p className="truncate font-mono text-[11px] font-bold text-[#1447E6]">
                      {maskedCardGatewayView.callbackUrl}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void copyWebhookHelper(
                        "card-callback-url",
                        maskedCardGatewayView.callbackUrl
                      )
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1447E6] hover:bg-blue-50"
                  >
                    {copiedWebhookField === "card-callback-url" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {copiedWebhookField === "card-callback-url"
                        ? "Đã chép"
                        : "Chép Callback URL"}
                    </span>
                  </button>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  data-testid="save-card-gateway-btn"
                  disabled={savingCardGateway || isPending}
                  onClick={() => void handleSaveCardGateway()}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                >
                  {savingCardGateway ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {savingCardGateway
                      ? "Đang lưu cổng thẻ..."
                      : "Lưu cấu hình cổng gạch thẻ"}
                  </span>
                </button>
              </div>
            </section>

            {/* Topup Bonus Tiers & VIP Loyalty Toggle (Owner Only — Collapsed by Default) */}
            <details className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
              <summary className="cursor-pointer list-item text-sm font-bold text-slate-900">
                <span className="inline-flex items-center gap-2 align-middle">
                  <Gift className="h-4 w-4 text-amber-800" />
                  <span>
                    Khuyến mãi thưởng nạp ví &amp; Bậc VIP (Tùy chọn
                    {topupBonusTiers.length > 0 ? ` · ${topupBonusTiers.length} mốc` : ""})
                  </span>
                </span>
              </summary>
              <div className="mt-4 space-y-4 border-t border-slate-200 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-slate-500">
                  Tiền thưởng nạp cộng vào Ví thưởng (dùng để mua hàng trên shop).
                </p>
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
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-500/15 px-3 py-1.5 font-medium text-amber-800 hover:bg-amber-500/25 disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm bậc thưởng nạp</span>
                </button>
              </div>

              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 font-medium text-slate-800">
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
                <p className="text-[11px] text-slate-500">
                  Hiện chưa bật bậc thưởng nạp tự động. Nhấn &ldquo;Thêm bậc thưởng nạp&rdquo; để khuyến khích khách nạp gói lớn.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {topupBonusTiers.map((tier, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
                    >
                      <span className="text-slate-600">Nạp từ</span>
                      <input
                        type="number"
                        min={10000}
                        step={1}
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
                        className="w-36 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-slate-900"
                      />
                      <span className="text-slate-600">₫ → Tặng thêm</span>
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
                        className="w-20 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-amber-800"
                      />
                      <span className="text-slate-600">% vào Ví thưởng</span>
                      <button
                        type="button"
                        onClick={() => {
                          setGeneralDirty(true);
                          setTopupBonusTiers((prev) =>
                            prev.filter((_, i) => i !== idx)
                          );
                        }}
                        className="ml-auto rounded-lg border border-rose-200 bg-red-500/10 px-2.5 py-1 text-rose-700 hover:bg-red-500/20"
                      >
                        Xóa
                      </button>
                    </div>
                  ))}
                </div>
              )}
              </div>
            </details>
          </div>
        )}

        {activeTab === "footer" && (
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <Link2 className="h-5 w-5 text-[#1447E6]" />
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Chân trang &amp; Liên kết nhanh
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Chỉnh dòng bản quyền cuối trang và tối đa 6 liên kết tùy chọn.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setGeneralDirty(true);
                  setFooter((prev) => ({
                    ...prev,
                    copyright_text:
                      "Giao tự động 24/7 & hỗ trợ đơn thủ công 08:00–23:00 (GMT+7).",
                    compliance_note:
                      "Bảo mật giao dịch & bảo vệ dữ liệu khách hàng theo Nghị định 13/2023/NĐ-CP.",
                  }));
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-[11px] font-semibold text-[#1447E6] transition hover:bg-blue-100"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Điền nhanh mẫu chuẩn</span>
              </button>
            </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="block font-medium text-slate-800">
                Dòng bản quyền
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
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-medium text-slate-800">
                Dòng ghi chú góc phải chân trang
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
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-slate-800">
                Liên kết chân trang tùy chỉnh ({footer.custom_links.length}/6)
              </p>
              <button
                type="button"
                disabled={footer.custom_links.length >= 6}
                onClick={() => {
                  setGeneralDirty(true);
                  setFooter((prev) => ({
                    ...prev,
                    custom_links: [
                      ...prev.custom_links,
                      { label: "", href: "" },
                    ],
                  }));
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-[#1447E6]/40 bg-[#1447E6]/15 px-3 py-1.5 font-medium text-[#1447E6] hover:bg-slate-100 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Thêm liên kết chân trang</span>
              </button>
            </div>

            {footer.custom_links.length === 0 ? (
              <p className="text-[11px] text-slate-500">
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
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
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
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setGeneralDirty(true);
                        setFooter((prev) => ({
                          ...prev,
                          custom_links: prev.custom_links.filter(
                            (_, i) => i !== idx
                          ),
                        }));
                      }}
                      className="inline-flex items-center justify-center rounded-xl border border-rose-200 bg-red-500/10 p-2 text-rose-700 hover:bg-red-500/20"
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
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Chính sách cửa hàng
                </h2>
                <p className="text-[11px] text-slate-500">
                  Nội dung hiển thị công khai ở 3 trang Điều khoản, Bảo mật và Hoàn tiền.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const brand = storeName.trim() || "Shop ZeroxHL";
                  setGeneralDirty(true);
                  setPolicies({
                    terms_md: `## Điều khoản sử dụng ${brand}\n\n- Khách hàng nạp số dư vào ví và thanh toán trực tiếp trên hệ thống.\n- Sản phẩm tự động được bàn giao ngay trong mục **Đơn hàng & Hóa đơn** sau khi thanh toán thành công.\n- Sản phẩm thủ công được xử lý theo thông tin khách cung cấp trong khung giờ hỗ trợ.`,
                    privacy_md: `## Chính sách bảo mật ${brand}\n\n- Hệ thống chỉ lưu trữ thông tin cần thiết để xử lý đơn hàng, nạp ví và hỗ trợ bảo hành.\n- Mật khẩu tài khoản và thông tin nhạy cảm khi đặt đơn thủ công không được công khai cho bên thứ ba.\n- Lịch sử giao dịch được bảo vệ theo phiên đăng nhập riêng của từng khách hàng.`,
                    refund_md: `## Chính sách bảo hành & hoàn tiền ${brand}\n\n- Sản phẩm tự động lỗi kỹ thuật do kho hàng được **bảo hành 1-đổi-1** hoặc **hoàn 100% về số dư ví**.\n- Đơn thủ công quá thời hạn cam kết mà chưa bàn giao sẽ được hoàn 100% giá trị đơn về ví.\n- Vui lòng mở phiếu hỗ trợ tại mục **Hỗ trợ** kèm mã đơn hàng để được xử lý nhanh nhất.`,
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-[11px] font-semibold text-[#1447E6] transition hover:bg-blue-100"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Điền nhanh bộ chính sách chuẩn</span>
              </button>
            </div>

          <div className="space-y-1">
            <label className="block font-medium text-slate-800">
              Điều khoản sử dụng (/terms)
            </label>
            <textarea
              rows={5}
              value={policies.terms_md}
              onChange={(e) =>
                setPolicies((prev) => ({ ...prev, terms_md: e.target.value }))
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
            />
          </div>

          <div className="space-y-1">
            <label className="block font-medium text-slate-800">
              Chính sách bảo mật (/privacy)
            </label>
            <textarea
              rows={5}
              value={policies.privacy_md}
              onChange={(e) =>
                setPolicies((prev) => ({ ...prev, privacy_md: e.target.value }))
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
            />
          </div>

          <div className="space-y-1">
            <label className="block font-medium text-slate-800">
              Chính sách hoàn tiền (/refund-policy)
            </label>
            <textarea
              rows={5}
              value={policies.refund_md}
              onChange={(e) =>
                setPolicies((prev) => ({ ...prev, refund_md: e.target.value }))
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
            />
          </div>

          {isOwnerAdmin && (
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-solid,#193CB8)] px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>{isPending ? "Đang lưu..." : "Lưu cài đặt hệ thống"}</span>
              </button>
            </div>
          )}
          </section>
        )}
        </fieldset>
      </form>

      {activeTab === "alerts" && isOwnerAdmin && (
        <div
          onChange={() => setAlertsDirty(true)}
          className="space-y-6 text-xs"
        >
          {/* Private Telegram / Discord Alerts */}
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <Bell className="h-5 w-5 text-[#1447E6]" />
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Thông báo qua Telegram &amp; Discord (Chỉ Chủ shop)
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Khóa kết nối được bảo mật riêng trên máy chủ. Để trống ô nhập nếu muốn giữ nguyên cấu hình cũ, rồi bấm &ldquo;Lưu Bot cảnh báo&rdquo; ở thanh trên.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-sky-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 font-semibold text-sky-700">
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
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-700 hover:bg-cyan-500/25 disabled:opacity-50"
                  >
                    <Send className="h-3 w-3" />
                    <span>Gửi thử Telegram</span>
                  </button>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block font-medium text-slate-800">
                      Bot Token (@BotFather)
                    </label>
                    {hasExistingTelegramToken && !clearTelegramToken && (
                      <span className="rounded border border-emerald-200 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-700">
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
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                  />
                  {hasExistingTelegramToken && (
                    <label className="inline-flex items-center gap-1.5 pt-1 text-[11px] text-rose-700">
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
                  <label className="block font-medium text-slate-800">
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
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                  />
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-blue-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 font-semibold text-[#1447E6]">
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
                    <span>Bật thông báo Discord</span>
                  </label>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleTestAlert("discord")}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-[#1447E6] hover:bg-blue-100 disabled:opacity-50"
                  >
                    <Send className="h-3 w-3" />
                    <span>Gửi thử Discord</span>
                  </button>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block font-medium text-slate-800">
                      Discord Webhook URL
                    </label>
                    {hasExistingDiscordWebhook && !clearDiscordWebhook && (
                      <span
                        title={maskedDiscordPlaceholder}
                        className="max-w-[220px] truncate rounded border border-emerald-200 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-700"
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
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                  />
                  {hasExistingDiscordWebhook && (
                    <label className="inline-flex items-center gap-1.5 pt-1 text-[11px] text-rose-700">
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

            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="font-semibold text-slate-800">
                Loại sự kiện gửi cảnh báo về Bot
              </p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { key: "notify_on_order" as const, label: "Đơn hàng mới" },
                  { key: "notify_on_deposit" as const, label: "Nạp ví thành công" },
                  { key: "notify_on_ticket" as const, label: "Ticket hỗ trợ" },
                  {
                    key: "notify_on_low_stock" as const,
                    label: "Kho key sắp hết",
                  },
                ].map((ev) => (
                  <label
                    key={ev.key}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-800"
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

          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-slate-900">
                Giờ làm việc, Chống giả mạo &amp; Social Proof Toast
              </h2>
              <p className="text-[11px] text-slate-500">
                Các thiết lập vận hành này được quản lý tập trung tại trang Giao diện &amp; Trưng bày để tránh chỉnh trùng lặp.
              </p>
            </div>
            <Link
              href="/admin/appearance"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[#1447E6]/40 bg-[#1447E6]/15 px-3.5 text-xs font-semibold text-[#1447E6] transition hover:bg-slate-100"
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
