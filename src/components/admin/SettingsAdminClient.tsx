"use client";

import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  Lock,
  QrCode,
  Save,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveGeneralSettingsAction } from "@/app/admin/settings/actions";
import { tryCreateClient } from "@/lib/supabase/client";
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

interface SettingsAdminClientProps {
  initialSettings: SiteSettings;
  zalopayStatus: MaskedZaloPayStatusView;
}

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
  zalopayStatus,
}: SettingsAdminClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [storeName, setStoreName] = useState(initialSettings.store_name);
  const [storeTagline, setStoreTagline] = useState(
    initialSettings.store_tagline
  );
  const [logoUrl, setLogoUrl] = useState(initialSettings.logo_url ?? "");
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
  const [policies, setPolicies] = useState(initialSettings.policies);

  const handleUploadLogo = async (file: File | undefined) => {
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

    setUploadingLogo(true);
    setFeedback(null);
    try {
      const storagePath = buildSafeStoragePath("brand", file.name);
      const { error } = await supabase.storage
        .from("public-media")
        .upload(storagePath, file, {
          contentType: validation.contentType,
          upsert: false,
        });

      if (error) {
        setFeedback({
          type: "error",
          text: `Tải logo thất bại: ${error.message}`,
        });
        return;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from("public-media").getPublicUrl(storagePath);

      setLogoUrl(publicUrl);
      setFeedback({
        type: "success",
        text: "Đã tải logo lên bucket public-media. Nhớ bấm Lưu cài đặt hệ thống để áp dụng.",
      });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleUploadBankQr = async (file: File | undefined) => {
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

    setUploadingQr(true);
    setFeedback(null);
    try {
      const storagePath = buildSafeStoragePath("bank-qr", file.name);
      const { error } = await supabase.storage
        .from("public-media")
        .upload(storagePath, file, {
          contentType: validation.contentType,
          upsert: false,
        });

      if (error) {
        setFeedback({
          type: "error",
          text: `Tải ảnh mã QR thất bại: ${error.message}`,
        });
        return;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from("public-media").getPublicUrl(storagePath);

      setBankInfo((prev) => ({ ...prev, qr_image_url: publicUrl }));
      setFeedback({
        type: "success",
        text: "Đã tải ảnh mã QR ngân hàng lên bucket public-media. Nhớ bấm Lưu cài đặt hệ thống để áp dụng.",
      });
    } finally {
      setUploadingQr(false);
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
        deposit_min_vnd: Number.isFinite(parsedMin) ? parsedMin : 0,
        deposit_max_vnd: Number.isFinite(parsedMax) ? parsedMax : 0,
        maintenance_mode: maintenanceMode,
        maintenance_message: maintenanceMessage,
        bank_info: {
          ...bankInfo,
          qr_image_url: bankInfo.qr_image_url?.trim() || null,
        },
        policies,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#F8FAFC]">
          Cài đặt Hệ thống, Chính sách &amp; Cổng ZaloPay
        </h1>
        <p className="text-xs text-slate-400">
          Quản lý thông tin cửa hàng, hạn mức nạp ví, chế độ bảo trì, chính sách và trạng thái kết nối ZaloPay.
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

      {/* Read-only Masked ZaloPay API Status Card */}
      <section
        aria-label="Trạng thái kết nối ZaloPay API"
        className="space-y-4 rounded-2xl border border-white/10 bg-[#0F0B1A] p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-[#3B82F6]" />
            <div>
              <h2 className="text-base font-bold text-[#F8FAFC]">
                ZaloPay API Status (Chỉ đọc · Đã che khóa bí mật)
              </h2>
              <p className="text-xs text-slate-400">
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
          <div className="rounded-xl border border-white/10 bg-[#06060A] p-3">
            <p className="text-slate-400">Môi trường</p>
            <p className="mt-1 font-mono font-semibold uppercase text-[#F8FAFC]">
              {zalopayStatus.environment}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#06060A] p-3">
            <p className="text-slate-400">App ID (đã che)</p>
            <p className="mt-1 font-mono font-semibold text-[#c084fc]">
              {zalopayStatus.maskedAppId ?? "Chưa thiết lập"}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#06060A] p-3">
            <p className="text-slate-400">Callback URL</p>
            <p className="mt-1 truncate font-mono text-slate-200">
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

      {/* General Settings & Policies Form */}
      <form onSubmit={handleSubmit} className="space-y-6 text-xs">
        <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0F0B1A] p-5 sm:p-6">
          <div className="flex items-center gap-2 border-b border-white/10 pb-3">
            <Settings className="h-5 w-5 text-[#A855F7]" />
            <h2 className="text-base font-bold text-[#F8FAFC]">
              Thông tin cửa hàng &amp; Hạn mức nạp ví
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
                    {uploadingLogo ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    <span>Tải ảnh logo</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="hidden"
                      disabled={uploadingLogo}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        void handleUploadLogo(f);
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

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="block font-medium text-slate-200">
                Hạn mức nạp tối thiểu (VND)
              </label>
              <input
                type="number"
                min={1000}
                required
                value={depositMin}
                onChange={(e) => setDepositMin(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 font-mono text-[#F8FAFC]"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-medium text-slate-200">
                Hạn mức nạp tối đa (VND)
              </label>
              <input
                type="number"
                min={1000}
                required
                value={depositMax}
                onChange={(e) => setDepositMax(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 font-mono text-[#F8FAFC]"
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

        <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0F0B1A] p-5 sm:p-6">
          <div className="flex items-center gap-2 border-b border-white/10 pb-3">
            <Building2 className="h-5 w-5 text-[#3B82F6]" />
            <div>
              <h2 className="text-base font-bold text-[#F8FAFC]">
                Thông tin ngân hàng &amp; Nạp tiền duyệt tay (bank_info)
              </h2>
              <p className="text-[11px] text-slate-400">
                Thông tin tài khoản và mã QR dùng cho kênh Nạp tiền Chuyển
                khoản duyệt tay tại trang /deposit (và hiển thị tham khảo tại
                /support). Admin xác nhận cộng tiền thủ công trong mục Giao dịch.
              </p>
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

          <div className="grid gap-4 sm:grid-cols-3">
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
                    {uploadingQr ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    <span>Tải ảnh QR</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="hidden"
                      disabled={uploadingQr}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        void handleUploadBankQr(f);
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

        <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0F0B1A] p-5 sm:p-6">
          <h2 className="border-b border-white/10 pb-3 text-base font-bold text-[#F8FAFC]">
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
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#A855F7] to-[#3B82F6] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{isPending ? "Đang lưu..." : "Lưu cài đặt hệ thống"}</span>
            </button>
          </div>
        </section>
      </form>
    </div>
  );
}
