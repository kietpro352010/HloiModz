"use client";

import {
  AlertTriangle,
  ArrowRight,
  Bell,
  ExternalLink,
  Eye,
  Film,
  HelpCircle,
  Image as ImageIcon,
  Info,
  Loader2,
  Megaphone,
  Music,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Settings,
  Sparkles,
  Trash2,
  Type,
  Upload,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import {
  deleteMusicTrackAction,
  saveAppearanceSettingsAction,
  upsertMusicTrackAction,
} from "@/app/admin/appearance/actions";
import {
  createAdminPublicMediaSignedUploadAction,
  type AdminPublicUploadBucket,
} from "@/app/admin/upload-public-media-action";
import { AdminConfirmDialog, AdminDialog } from "@/components/admin/AdminDialog";
import { AdminFeedbackBanner } from "@/components/admin/AdminFeedbackBanner";
import type { MusicTrack } from "@/lib/supabase/types";
import { uploadFileViaSignedToken } from "@/lib/supabase/browser-signed-upload";
import { getPublicSupabaseEnv } from "@/lib/supabase/url";
import {
  normalizeSafeExternalHref,
  resolveDockCommunityLinks,
} from "@/components/shared/FloatingSocialDock";
import { optimizeImageForUpload } from "@/lib/utils/client-image";
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";
import {
  validateHeroMediaFile,
  validateMusicAudioFile,
  validateProductImageFile,
} from "@/lib/validation/admin";
import {
  DEFAULT_STOREFRONT_CONTENT,
  HEX_COLOR_REGEX,
  countActiveCharacterSlots,
  type FloatingDockButton,
  type FloatingDockButtonIcon,
  type SiteSettings,
  type ThemeSettings,
} from "@/lib/validation/settings";

const DOCK_BUTTON_PRESETS: ReadonlyArray<{
  icon: FloatingDockButtonIcon;
  label: string;
  description: string;
  placeholder: string;
  chip: string;
}> = [
  {
    icon: "telegram",
    label: "Cộng đồng Telegram",
    description: "Thông báo hàng mới & hỗ trợ nhanh 24/7",
    placeholder: "https://t.me/...",
    chip: "+ Telegram",
  },
  {
    icon: "zalo",
    label: "Nhóm Zalo Hỗ trợ",
    description: "Cập nhật ưu đãi & giải đáp đơn hàng",
    placeholder: "https://zalo.me/...",
    chip: "+ Zalo",
  },
  {
    icon: "tiktok",
    label: "Kênh TikTok chính thức",
    description: "Video hướng dẫn & tin tức mới nhất",
    placeholder: "https://tiktok.com/@...",
    chip: "+ TikTok",
  },
  {
    icon: "discord",
    label: "Discord Cộng đồng",
    description: "Giao lưu thành viên & nhận thông báo",
    placeholder: "https://discord.gg/...",
    chip: "+ Discord",
  },
  {
    icon: "facebook",
    label: "Fanpage Facebook",
    description: "Theo dõi khuyến mãi & sự kiện mới",
    placeholder: "https://facebook.com/...",
    chip: "+ Facebook",
  },
  {
    icon: "community",
    label: "Cộng đồng KetStore",
    description: "Nhấn để mở liên kết cộng đồng mới",
    placeholder: "https://...",
    chip: "+ Link khác",
  },
];

const DOCK_ICON_OPTIONS: ReadonlyArray<{
  value: FloatingDockButtonIcon;
  label: string;
}> = [
  { value: "telegram", label: "Telegram" },
  { value: "zalo", label: "Zalo" },
  { value: "tiktok", label: "TikTok" },
  { value: "discord", label: "Discord" },
  { value: "facebook", label: "Facebook" },
  { value: "youtube", label: "YouTube" },
  { value: "community", label: "Cộng đồng / Link ngoài" },
];

interface AppearanceAdminClientProps {
  initialSettings: SiteSettings;
  tracks?: MusicTrack[];
  canTheme: boolean;
  canMusic?: boolean;
}

const HOME_STYLE_PRESETS = [
  {
    id: "digital-247",
    label: "Shop Sản Phẩm Số 24/7",
    hint: "Chuẩn KetStore",
    badge: "Giao Tự Động 24/7 · Hỗ Trợ 08:00–23:00",
    title: "Sản Phẩm Số Chính Hãng, Giao Nhanh Tự Động",
    subtitle:
      "Thanh toán nhanh bằng số dư ví, nạp VietQR tự động 24/7, nhận hàng trong 1 giây và bảo hành rõ ràng ngay tại hóa đơn.",
    primaryLabel: "Khám phá cửa hàng",
    primaryHref: "/store",
    secondaryLabel: "Nạp ví VietQR",
    secondaryHref: "/deposit",
  },
  {
    id: "tools-hub",
    label: "Kho Công Cụ & Tiện Ích",
    hint: "Nhấn mạnh tốc độ",
    badge: "Kho Sẵn Hàng · Giao Tự Động < 1 Giây",
    title: "Kho Công Cụ & Tiện Ích Số — Nhận Ngay Sau 1 Chạm",
    subtitle:
      "Phân loại rõ hàng tự động giao tức thì và gói cài đặt thủ công hỗ trợ 1-1. Có giá sỉ theo số lượng và đổi bảo hành minh bạch.",
    primaryLabel: "Xem danh mục công cụ",
    primaryHref: "/store",
    secondaryLabel: "Nạp ví nhanh",
    secondaryHref: "/deposit",
  },
  {
    id: "service-account",
    label: "Tài Khoản & Dịch Vụ 1-1",
    hint: "Nhấn mạnh uy tín",
    badge: "Hỗ Trợ 1-1 · Cam Kết Hoàn Ví 100%",
    title: "Tài Khoản Số & Dịch Vụ Theo Yêu Cầu Uy Tín",
    subtitle:
      "Đặt đơn đơn giản, theo dõi tiến độ trực tiếp ngay trên hóa đơn. Sản phẩm tự động giao ngay, đơn thủ công hoàn thành đúng hẹn.",
    primaryLabel: "Chọn gói sản phẩm",
    primaryHref: "/store",
    secondaryLabel: "Hướng dẫn & Hỗ trợ",
    secondaryHref: "/support",
  },
] as const;

const STANDARD_FAQ_PACK = [
  {
    question: "Sau khi thanh toán bằng ví, bao lâu tôi nhận được sản phẩm?",
    answer:
      "Với sản phẩm gắn nhãn Tự động, hệ thống bàn giao ngay trong < 1 giây tại mục Đơn hàng & Hóa đơn. Với sản phẩm Thủ công, Shop hoặc Đối tác sẽ xử lý trực tiếp theo thông tin bạn cung cấp.",
  },
  {
    question: "Nạp tiền vào ví qua VietQR mất bao lâu để cộng số dư?",
    answer:
      "Khi bạn chuyển đúng số tiền và nội dung mã đơn hiển thị trên mã QR, hệ thống tự động đối soát và cộng số dư vào ví chỉ sau vài giây (hoạt động 24/7).",
  },
  {
    question: "Nếu sản phẩm gặp lỗi thì chính sách bảo hành thế nào?",
    answer:
      "Bạn chỉ cần vào chi tiết Hóa đơn và bấm gửi yêu cầu hỗ trợ. Shop hỗ trợ bảo hành 1-đổi-1 hoặc hoàn 100% giá trị đơn về ví theo đúng cam kết của từng sản phẩm.",
  },
  {
    question: "Tôi có thể xem lại các sản phẩm đã mua trước đó ở đâu?",
    answer:
      "Toàn bộ sản phẩm đã mua được lưu trữ an toàn trong mục Đơn hàng của tài khoản, bạn có thể đăng nhập để xem lại và sao chép bất kỳ lúc nào.",
  },
  {
    question: "Có hỗ trợ nạp bằng thẻ cào điện thoại không?",
    answer:
      "Có. Trong mục Nạp ví, bạn có thể chọn nạp bằng thẻ cào (nhập đủ nhà mạng, mệnh giá, seri, mã thẻ). Sau khi Admin xác nhận thẻ hợp lệ, hệ thống cộng 75% mệnh giá vào ví của bạn.",
  },
] as const;

type SlotKey = "gojo" | "sukuna" | "leon";

async function uploadAdminPublicAsset(params: {
  bucket?: AdminPublicUploadBucket;
  prefix: string;
  file: File;
  contentType: string;
}): Promise<{ ok: true; publicUrl: string } | { ok: false; error: string }> {
  const env = getPublicSupabaseEnv();
  if (!env) {
    return {
      ok: false,
      error: "Chưa cấu hình Supabase Storage trên trình duyệt.",
    };
  }

  const signed = await createAdminPublicMediaSignedUploadAction({
    bucket: params.bucket ?? "public-media",
    prefix: params.prefix,
    fileName: params.file.name,
    contentType: params.contentType,
    fileSize: params.file.size,
  });

  if (!signed.ok) {
    return { ok: false, error: signed.error };
  }

  // Delegates uploadToSignedUrl via lazy browser-signed-upload helper (-242 KB initial bundle)
  const { errorMessage } = await uploadFileViaSignedToken({
    bucket: signed.bucket,
    storagePath: signed.storagePath,
    token: signed.token,
    file: params.file,
    contentType: params.contentType,
  });

  if (errorMessage) {
    return { ok: false, error: errorMessage };
  }

  return { ok: true, publicUrl: signed.publicUrl };
}

const THEME_COLOR_FIELDS: {
  key: keyof SiteSettings["theme"];
  label: string;
}[] = [
  { key: "bg_primary", label: "Nền chính (--bg-primary)" },
  { key: "bg_secondary", label: "Nền bề mặt (--bg-secondary)" },
  { key: "accent_primary", label: "Điểm nhấn 1 (--accent-primary)" },
  { key: "accent_secondary", label: "Điểm nhấn 2 (--accent-secondary)" },
  { key: "text_primary", label: "Màu chữ chính (--text-primary)" },
];

const THEME_PRESETS: {
  id: string;
  name: string;
  colors: ThemeSettings;
}[] = [
  {
    id: "ocean-white",
    name: "Trắng & Xanh Biển (Cố định)",
    colors: {
      bg_primary: "#EAEFF5",
      bg_secondary: "#FFFFFF",
      accent_primary: "#1447E6",
      accent_secondary: "#0284C7",
      text_primary: "#09090B",
    },
  },
];

function safePreviewHex(candidate: string, fallback: string): string {
  return HEX_COLOR_REGEX.test(candidate.trim()) ? candidate.trim() : fallback;
}

function isSafeMediaPreviewUrl(value: string | null | undefined): value is string {
  return isSafePublicMediaUrl(value);
}

function isSafeHttpUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

const SLOT_KEYS: readonly SlotKey[] = ["gojo", "sukuna", "leon"];
const SLOT_DISPLAY_NUMBERS: Record<SlotKey, string> = {
  gojo: "01",
  sukuna: "02",
  leon: "03",
};

export function AppearanceAdminClient({
  initialSettings,
  tracks = [],
  canTheme,
  canMusic = false,
}: AppearanceAdminClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [uploadingPosterSlot, setUploadingPosterSlot] = useState<string | null>(
    null
  );
  const [uploadingHeroBanner, setUploadingHeroBanner] = useState(false);
  const [uploadingTrackAudio, setUploadingTrackAudio] = useState(false);
  const [uploadingTrackCover, setUploadingTrackCover] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Music Track Modal & Delete Confirm state
  const [trackModalOpen, setTrackModalOpen] = useState(false);
  const [deleteTrackTarget, setDeleteTrackTarget] = useState<MusicTrack | null>(null);
  const [trackForm, setTrackForm] = useState<{
    id?: string;
    title: string;
    artist: string;
    audio_url: string;
    cover_url: string;
    sort_order: string;
    is_active: boolean;
  }>({
    title: "",
    artist: "",
    audio_url: "",
    cover_url: "",
    sort_order: "0",
    is_active: true,
  });

  // Theme is permanently locked to KetStore White & Ocean Blue
  const theme = THEME_PRESETS[0]!.colors;
  const [announcement, setAnnouncement] = useState(
    initialSettings.announcement
  );
  const [globalAnnouncement, setGlobalAnnouncement] = useState(
    initialSettings.global_announcement
  );
  const [hero, setHero] = useState(initialSettings.hero);
  const [slots, setSlots] = useState(initialSettings.character_slots);
  const [sections, setSections] = useState(initialSettings.homepage_sections);
  const [storefrontContent, setStorefrontContent] = useState(
    initialSettings.storefront_content
  );
  const [support, setSupport] = useState(initialSettings.support);
  const [faqItems, setFaqItems] = useState(initialSettings.faq_items);
  const [musicWidgetEnabled, setMusicWidgetEnabled] = useState(
    Boolean(initialSettings.music_widget_enabled)
  );

  const initialSnapshotJson = useMemo(
    () =>
      JSON.stringify({
        theme,
        announcement: initialSettings.announcement,
        global_announcement: initialSettings.global_announcement,
        hero: initialSettings.hero,
        character_slots: initialSettings.character_slots,
        homepage_sections: initialSettings.homepage_sections,
        storefront_content: initialSettings.storefront_content,
        support: initialSettings.support,
        faq_items: initialSettings.faq_items,
        music_widget_enabled: Boolean(initialSettings.music_widget_enabled),
      }),
    [initialSettings, theme]
  );
  const [savedSnapshotJson, setSavedSnapshotJson] = useState(initialSnapshotJson);
  const [prevInitialSnapshotJson, setPrevInitialSnapshotJson] =
    useState(initialSnapshotJson);
  if (prevInitialSnapshotJson !== initialSnapshotJson) {
    setPrevInitialSnapshotJson(initialSnapshotJson);
    setSavedSnapshotJson(initialSnapshotJson);
  }

  const currentSnapshotJson = useMemo(
    () =>
      JSON.stringify({
        theme,
        announcement,
        global_announcement: globalAnnouncement,
        hero,
        character_slots: slots,
        homepage_sections: sections,
        storefront_content: storefrontContent,
        support,
        faq_items: faqItems,
        music_widget_enabled: musicWidgetEnabled,
      }),
    [
      theme,
      announcement,
      globalAnnouncement,
      hero,
      slots,
      sections,
      storefrontContent,
      support,
      faqItems,
      musicWidgetEnabled,
    ]
  );
  const isAppearanceDirty = currentSnapshotJson !== savedSnapshotJson;

  useEffect(() => {
    if (!isAppearanceDirty || typeof window === "undefined") return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isAppearanceDirty]);

  type AppearanceTabKey = "home" | "alerts" | "contact" | "music";
  const [activeTab, setActiveTab] = useState<AppearanceTabKey>(
    canTheme ? "home" : "music"
  );

  useEffect(() => {
    if (typeof window === "undefined") return;

    const syncTabFromHash = () => {
      const hash = window.location.hash;
      if (hash === "#music-tracks" && canMusic) {
        setActiveTab("music");
        return;
      }
      if (!canTheme) return;
      if (hash === "#hero-content" || hash === "#character-media" || hash === "#theme-colors") {
        setActiveTab("home");
      } else if (hash === "#announcement-bars" || hash === "#global-broadcast") {
        setActiveTab("alerts");
      } else if (
        hash === "#social-support" ||
        hash === "#faq-manager" ||
        hash === "#storefront-copy"
      ) {
        setActiveTab("contact");
      }
    };

    const frame = window.requestAnimationFrame(syncTabFromHash);
    window.addEventListener("hashchange", syncTabFromHash);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", syncTabFromHash);
    };
  }, [canTheme, canMusic]);

  const handleSaveAppearance = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await saveAppearanceSettingsAction({
        theme,
        announcement,
        global_announcement: globalAnnouncement,
        hero,
        character_slots: slots,
        homepage_sections: sections,
        storefront_content: storefrontContent,
        support,
        faq_items: faqItems,
        music_widget_enabled: musicWidgetEnabled,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setSavedSnapshotJson(currentSnapshotJson);
        router.refresh();
      }
    });
  };

  const handleUploadHeroBanner = useCallback(async (file: File | undefined) => {
    if (!file) return;
    const validation = validateProductImageFile(file);
    if (!validation.ok) {
      setFeedback({ type: "error", text: validation.error });
      return;
    }

    setUploadingHeroBanner(true);
    setFeedback(null);
    try {
      let optimized: { file: File; contentType: string };
      try {
        optimized = await optimizeImageForUpload(file, "banner");
      } catch {
        optimized = { file, contentType: validation.contentType };
      }

      const uploaded = await uploadAdminPublicAsset({
        bucket: "public-media",
        prefix: "hero/banner",
        file: optimized.file,
        contentType: optimized.contentType,
      });

      if (!uploaded.ok) {
        setFeedback({
          type: "error",
          text: `Tải ảnh Banner Hero thất bại: ${uploaded.error}`,
        });
        return;
      }

      setHero((prev) => ({
        ...prev,
        right_panel_mode: "custom_banner",
        banner_image_url: uploaded.publicUrl,
      }));
      setFeedback({
        type: "success",
        text: "Đã tải ảnh Banner Hero lên bucket public-media. Nhớ bấm Lưu cấu hình để áp dụng.",
      });
    } finally {
      setUploadingHeroBanner(false);
    }
  }, []);

  const handleUploadSlotMedia = useCallback(
    async (slotKey: SlotKey, file: File | undefined) => {
      if (!file) return;
      const validation = validateHeroMediaFile(file);
      if (!validation.ok) {
        setFeedback({ type: "error", text: validation.error });
        return;
      }

      setUploadingSlot(slotKey);
      setFeedback(null);
      try {
        let prepared: { file: File; contentType: string };
        if (validation.detectedKind === "image") {
          try {
            prepared = await optimizeImageForUpload(file, "banner");
          } catch {
            prepared = { file, contentType: validation.contentType };
          }
        } else {
          prepared = { file, contentType: validation.contentType };
        }

        const uploaded = await uploadAdminPublicAsset({
          bucket: "public-media",
          prefix: `hero/${slotKey}`,
          file: prepared.file,
          contentType: prepared.contentType,
        });

        if (!uploaded.ok) {
          setFeedback({
            type: "error",
            text: `Tải media thất bại: ${uploaded.error}`,
          });
          return;
        }

        const detectedType =
          validation.detectedKind === "audio"
            ? "audio"
            : validation.detectedKind === "video"
              ? "video"
              : validation.detectedKind === "lottie"
                ? "lottie"
                : "image";

        setSlots((prev) => ({
          ...prev,
          [slotKey]: {
            ...prev[slotKey],
            enabled: true,
            media_url: uploaded.publicUrl,
            media_type: detectedType,
          },
        }));
        setFeedback({
          type: "success",
          text: `Đã tải media cho Khối #${SLOT_DISPLAY_NUMBERS[slotKey]} lên Storage (public-media). Nhớ bấm Lưu cấu hình để áp dụng.`,
        });
      } finally {
        setUploadingSlot(null);
      }
    },
    []
  );

  const handleUploadSlotPoster = useCallback(
    async (slotKey: SlotKey, file: File | undefined) => {
      if (!file) return;
      const validation = validateProductImageFile(file);
      if (!validation.ok) {
        setFeedback({ type: "error", text: validation.error });
        return;
      }

      setUploadingPosterSlot(slotKey);
      setFeedback(null);
      try {
        let optimized: { file: File; contentType: string };
        try {
          optimized = await optimizeImageForUpload(file, "banner");
        } catch {
          optimized = { file, contentType: validation.contentType };
        }

        const uploaded = await uploadAdminPublicAsset({
          bucket: "public-media",
          prefix: `hero/${slotKey}/poster`,
          file: optimized.file,
          contentType: optimized.contentType,
        });

        if (!uploaded.ok) {
          setFeedback({
            type: "error",
            text: `Tải ảnh poster thất bại: ${uploaded.error}`,
          });
          return;
        }

        setSlots((prev) => ({
          ...prev,
          [slotKey]: {
            ...prev[slotKey],
            poster_url: uploaded.publicUrl,
          },
        }));
        setFeedback({
          type: "success",
          text: `Đã tải ảnh poster dự phòng cho Khối #${SLOT_DISPLAY_NUMBERS[slotKey]}. Nhớ bấm Lưu cấu hình để áp dụng.`,
        });
      } finally {
        setUploadingPosterSlot(null);
      }
    },
    []
  );

  const themeColorsSection = useMemo(
    () => (
          <section
            id="theme-colors"
            className="scroll-mt-24 space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <Palette className="h-5 w-5 text-[#1447E6]" />
                <h2 className="text-base font-bold text-slate-900">
                  Bảng màu Theme (Hex #RRGGBB)
                </h2>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                <Sparkles className="h-3.5 w-3.5 text-[#1447E6]" />
                <span>Cố định chuẩn KetStore Trắng &amp; Xanh Biển</span>
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-slate-700">
                <span>
                  Bảng màu toàn hệ thống được <strong>cố định theo phong cách Trắng – Xanh Biển (viền đậm rõ nét)</strong> kèm chế độ <strong>Tối Navy – Xanh Biển</strong> chuyển đổi 1 chạm trên thanh đầu trang.
                </span>
                <span className="shrink-0 rounded-full border border-blue-200 bg-white px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#1447E6]">
                  {THEME_PRESETS[0]?.name}
                </span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                {THEME_COLOR_FIELDS.map(({ key, label }) => {
                  const fixedHex = THEME_PRESETS[0]!.colors[key];
                  return (
                    <div
                      key={key}
                      className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                    >
                      <span
                        className="h-6 w-6 shrink-0 rounded-lg border border-slate-200 shadow-xs"
                        style={{ backgroundColor: fixedHex }}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-semibold text-slate-800">
                          {label.replace(/\s*\(--[^)]+\)/, "")}
                        </p>
                        <p className="font-mono text-[10px] text-slate-500">
                          {fixedHex}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Live Mini-Preview */}
            <div className="space-y-2 pt-1 text-xs">
              <div className="flex items-center gap-1.5 font-medium text-slate-600">
                <Eye className="h-3.5 w-3.5 text-[#1447E6]" />
                <span>Xem trước trực tiếp (Live Mini-Preview)</span>
              </div>
              <div
                data-testid="theme-live-preview"
                style={{
                  backgroundColor: safePreviewHex(theme.bg_primary, "#09090B"),
                  color: safePreviewHex(theme.text_primary, "#FAFAFA"),
                }}
                className="space-y-3 rounded-2xl border border-slate-200 p-4 transition-colors"
              >
                {announcement.enabled && (
                  <div
                    style={{
                      backgroundColor: safePreviewHex(
                        theme.bg_secondary,
                        "#121217"
                      ),
                      borderColor: `${safePreviewHex(
                        theme.accent_primary,
                        "#1447E6"
                      )}55`,
                    }}
                    className="flex flex-wrap items-center gap-2 rounded-xl border px-3 py-1.5 text-[11px]"
                  >
                    <span
                      style={{
                        backgroundColor: safePreviewHex(
                          theme.accent_primary,
                          "#1447E6"
                        ),
                      }}
                      className="rounded-md px-2 py-0.5 font-bold text-white"
                    >
                      {announcement.badge || "THÔNG BÁO"}
                    </span>
                    <span className="truncate opacity-90">
                      {announcement.text || "Nội dung thanh thông báo đầu trang"}
                    </span>
                  </div>
                )}

                <div
                  style={{
                    backgroundColor: safePreviewHex(
                      theme.bg_secondary,
                      "#FFFFFF"
                    ),
                  }}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 p-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        style={{
                          backgroundColor: `${safePreviewHex(
                            theme.accent_secondary,
                            "#0284C7"
                          )}28`,
                          color: safePreviewHex(
                            theme.accent_secondary,
                            "#0284C7"
                          ),
                          borderColor: `${safePreviewHex(
                            theme.accent_secondary,
                            "#0284C7"
                          )}66`,
                        }}
                        className="rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                      >
                        Còn 12 sản phẩm
                      </span>
                      <span className="text-sm font-bold">
                        KetStore Pro — 30 Ngày
                      </span>
                    </div>
                    <p
                      style={{
                        color: safePreviewHex(theme.accent_primary, "#1447E6"),
                      }}
                      className="font-mono text-base font-bold"
                    >
                      150.000 ₫
                    </p>
                  </div>

                  <button
                    type="button"
                    style={{
                      backgroundImage: `linear-gradient(to right, ${safePreviewHex(
                        theme.accent_primary,
                        "#1447E6"
                      )}, ${safePreviewHex(theme.accent_secondary, "#0284C7")})`,
                    }}
                    className="rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-sm"
                  >
                    Mua ngay bằng ví
                  </button>
                </div>
              </div>
            </div>
          </section>
    ),
    [theme, announcement.enabled, announcement.badge, announcement.text]
  );

  const announcementBarsSection = useMemo(
    () => (
          <section
            id="announcement-bars"
            className="scroll-mt-24 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 text-xs"
          >
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
              <Megaphone className="h-5 w-5 text-[#3B82F6]" />
              <h2 className="text-base font-bold text-slate-900">
                Thanh thông báo đầu trang
              </h2>
            </div>

            <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 font-medium text-slate-800">
              <input
                type="checkbox"
                checked={announcement.enabled}
                onChange={(e) =>
                  setAnnouncement((prev) => ({
                    ...prev,
                    enabled: e.target.checked,
                  }))
                }
              />
              <span>Bật thanh thông báo đầu trang</span>
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="block font-medium text-slate-800">
                  Nhãn badge
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={announcement.badge}
                  onChange={(e) =>
                    setAnnouncement((prev) => ({
                      ...prev,
                      badge: e.target.value,
                    }))
                  }
                  placeholder="TỰ ĐỘNG 24/7"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-slate-800">
                  Đường dẫn khi bấm
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={announcement.href}
                  onChange={(e) =>
                    setAnnouncement((prev) => ({
                      ...prev,
                      href: e.target.value,
                    }))
                  }
                  placeholder="/store"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block font-medium text-slate-800">
                Nội dung thanh thông báo
              </label>
              <input
                type="text"
                maxLength={240}
                value={announcement.text}
                onChange={(e) =>
                  setAnnouncement((prev) => ({
                    ...prev,
                    text: e.target.value,
                  }))
                }
                placeholder="Nạp ví qua mã VietQR ngân hàng kèm mã đơn..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>
          </section>
    ),
    [announcement]
  );

  const globalBroadcastSection = useMemo(
    () => (
          <section
            id="global-broadcast"
            className="scroll-mt-6 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <Bell className="h-5 w-5 text-[#1447E6]" />
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Thông báo hằng ngày &amp; Bảng tin toàn trang
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Hiển thị hộp thông báo tự động theo ngày (hoặc mỗi lần đổi nội dung) cho tất cả khách truy cập, hỗ trợ Markdown &amp; nút CTA.
                  </p>
                </div>
              </div>
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid,#1447E6)] hover:brightness-110 active:scale-[0.98] px-3.5 py-1.5 font-semibold text-white disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{isPending ? "Đang lưu..." : "Lưu thông báo"}</span>
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={globalAnnouncement.enabled}
                  onChange={(e) =>
                    setGlobalAnnouncement((prev) => ({
                      ...prev,
                      enabled: e.target.checked,
                    }))
                  }
                />
                <span>Bật Thông báo hằng ngày</span>
              </label>

              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={globalAnnouncement.show_date_badge !== false}
                  onChange={(e) =>
                    setGlobalAnnouncement((prev) => ({
                      ...prev,
                      show_date_badge: e.target.checked,
                    }))
                  }
                />
                <span>Hiện huy hiệu &ldquo;Hôm nay · DD/MM/YYYY&rdquo;</span>
              </label>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-600">
                Mẫu thông báo nhanh (bấm để điền sẵn):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  {
                    label: "Khuyến mãi nạp ví",
                    level: "promo" as const,
                    title: "Ưu đãi nạp ví VietQR tự động 24/7",
                    content_md:
                      "Hệ thống đã bật nạp ví tự động qua **VietQR / SePay** 24/7 (0₫ phụ phí). Nạp xong mua hàng nhận sản phẩm ngay trong **< 1 giây**!",
                    cta_label: "Nạp ví ngay",
                    cta_href: "/deposit",
                  },
                  {
                    label: "Lịch hỗ trợ đơn thủ công",
                    level: "info" as const,
                    title: "Khung giờ trực hỗ trợ đơn thủ công",
                    content_md:
                      "Sản phẩm **Tự động** vẫn giao 24/7 không nghỉ. Đơn **Thủ công** và phiếu bảo hành được trực xử lý từ **08:00 – 23:00** mỗi ngày.",
                    cta_label: "Xem cửa hàng",
                    cta_href: "/store",
                  },
                  {
                    label: "Thông báo cập nhật kho",
                    level: "warning" as const,
                    title: "Vừa bổ sung thêm hàng mới vào kho",
                    content_md:
                      "Shop vừa nạp bổ sung nhiều gói sản phẩm hot với giá ưu đãi khi mua số lượng. Kiểm tra ngay trước khi hết kho!",
                    cta_label: "Mua ngay",
                    cta_href: "/store",
                  },
                ].map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() =>
                      setGlobalAnnouncement((prev) => ({
                        ...prev,
                        enabled: true,
                        level: tpl.level,
                        title: tpl.title,
                        content_md: tpl.content_md,
                        cta_label: tpl.cta_label,
                        cta_href: tpl.cta_href,
                      }))
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[#1447E6] transition hover:bg-blue-100"
                  >
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    <span>{tpl.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1">
                <label className="block font-medium text-slate-800">
                  Tần suất hiển thị
                </label>
                <select
                  value={globalAnnouncement.frequency ?? "daily"}
                  onChange={(e) =>
                    setGlobalAnnouncement((prev) => ({
                      ...prev,
                      frequency: e.target.value as "daily" | "once" | "every_visit",
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                >
                  <option value="daily">Mỗi ngày 1 lần (Hằng ngày)</option>
                  <option value="once">1 lần khi đổi nội dung</option>
                  <option value="every_visit">Mỗi phiên mở web</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-slate-800">
                  Kiểu thông báo
                </label>
                <select
                  value={globalAnnouncement.level}
                  onChange={(e) =>
                    setGlobalAnnouncement((prev) => ({
                      ...prev,
                      level: e.target.value as "info" | "promo" | "warning",
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                >
                  <option value="info">Thông tin chung (Xanh dương)</option>
                  <option value="promo">Khuyến mãi / Sự kiện (Nổi bật)</option>
                  <option value="warning">Lưu ý quan trọng (Vàng cam)</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-slate-800">
                  Tiêu đề thông báo
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={globalAnnouncement.title}
                  onChange={(e) =>
                    setGlobalAnnouncement((prev) => ({
                      ...prev,
                      title: e.target.value,
                    }))
                  }
                  placeholder="Thông báo hằng ngày"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block font-medium text-slate-800">
                Nội dung thông báo (Markdown)
              </label>
              <textarea
                rows={4}
                maxLength={5000}
                value={globalAnnouncement.content_md}
                onChange={(e) =>
                  setGlobalAnnouncement((prev) => ({
                    ...prev,
                    content_md: e.target.value,
                  }))
                }
                placeholder="Nhập nội dung thông báo chi tiết (hỗ trợ **in đậm**, danh sách, liên kết...)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="block font-medium text-slate-800">
                  Nhãn nút CTA (tùy chọn)
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={globalAnnouncement.cta_label}
                  onChange={(e) =>
                    setGlobalAnnouncement((prev) => ({
                      ...prev,
                      cta_label: e.target.value,
                    }))
                  }
                  placeholder="VD: Xem cửa hàng"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-slate-800">
                  Đường dẫn nút CTA (tùy chọn)
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={globalAnnouncement.cta_href}
                  onChange={(e) =>
                    setGlobalAnnouncement((prev) => ({
                      ...prev,
                      cta_href: e.target.value,
                    }))
                  }
                  placeholder="VD: /store hoặc https://..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                />
              </div>
            </div>

            {/* Live Preview */}
            <div
              className={`rounded-xl border p-3.5 ${
                globalAnnouncement.level === "warning"
                  ? "border-amber-500/35 bg-amber-500/10 text-amber-800"
                  : globalAnnouncement.level === "promo"
                    ? "border-blue-300 bg-blue-50 text-[#1447E6]"
                    : "border-blue-500/35 bg-blue-500/10 text-blue-700 dark:text-blue-300"
              }`}
            >
              <div className="flex items-start gap-2.5">
                {globalAnnouncement.level === "warning" ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
                ) : globalAnnouncement.level === "promo" ? (
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#1447E6]" />
                ) : (
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-700 dark:text-blue-300" />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold">
                      {globalAnnouncement.title || "Thông báo từ Ban Quản Trị"}
                    </p>
                    <span className="rounded-full border border-slate-200 px-2 py-0.5 text-[10px]">
                      {globalAnnouncement.enabled ? "Đang bật" : "Đang tắt"}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap text-[11px] opacity-90">
                    {globalAnnouncement.content_md ||
                      "(Chưa nhập nội dung thông báo tổng)"}
                  </p>
                  {globalAnnouncement.cta_label && (
                    <span className="mt-1 inline-block rounded-lg border border-slate-200 bg-slate-100/80 px-2.5 py-1 text-[11px] font-semibold">
                      {globalAnnouncement.cta_label}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>
    ),
    [globalAnnouncement, isPending]
  );

  const heroContentSection = useMemo(
    () => (
          <section
            id="hero-content"
            className="scroll-mt-24 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 text-xs"
          >
            <div className="border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                Nội dung đầu Trang chủ (Hero)
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Chọn nhanh 1 bộ mẫu bên dưới hoặc tự sửa Tiêu đề &amp; Mô tả ngắn — khung xem trước cập nhật ngay lập tức.
              </p>
            </div>

            {/* 1-click Homepage Copy Presets */}
            <div className="space-y-1.5" data-testid="appearance-hero-presets">
              <p className="text-[11px] font-semibold text-slate-600">
                Chọn nhanh mẫu nội dung Trang chủ (1 chạm):
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                {HOME_STYLE_PRESETS.map((preset) => {
                  const isCurrent = hero.title.trim() === preset.title;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setHero((prev) => ({
                          ...prev,
                          badge: preset.badge,
                          title: preset.title,
                          subtitle: preset.subtitle,
                          primary_cta_label: preset.primaryLabel,
                          primary_cta_href: preset.primaryHref,
                          secondary_cta_label: preset.secondaryLabel,
                          secondary_cta_href: preset.secondaryHref,
                        }))
                      }
                      className={`rounded-xl border p-2.5 text-left transition ${
                        isCurrent
                          ? "border-[#1447E6] bg-blue-50 text-[#1447E6]"
                          : "border-slate-200 bg-slate-50 text-slate-800 hover:border-blue-300"
                      }`}
                    >
                      <p className="font-semibold">{preset.label}</p>
                      <p className="mt-0.5 text-[10px] text-slate-500">{preset.hint}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="block font-medium text-slate-800">Tiêu đề lớn đầu trang</label>
                <input
                  type="text"
                  required
                  value={hero.title}
                  onChange={(e) =>
                    setHero((prev) => ({ ...prev, title: e.target.value }))
                  }
                  placeholder="VD: Mua sản phẩm số & dịch vụ tự động 24/7"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-slate-800">Mô tả ngắn dưới tiêu đề</label>
                <textarea
                  rows={2}
                  required
                  value={hero.subtitle}
                  onChange={(e) =>
                    setHero((prev) => ({ ...prev, subtitle: e.target.value }))
                  }
                  placeholder="Giải thích ngắn gọn khách mua gì và nhận hàng như thế nào..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
            </div>

            {/* Realistic mini-storefront live preview */}
            <div
              data-testid="appearance-hero-live-preview"
              className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xs dark:border-[#272D3D]"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-[10px] text-slate-500">
                <div className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                  <span className="font-semibold text-slate-700">
                    Xem nhanh phần đầu Trang chủ
                  </span>
                </div>
                <span className="font-mono text-[10px]">ketstore / trang-chu</span>
              </div>
              <div className="space-y-3 p-4">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[10px] font-semibold text-[#1447E6]">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                  <span>{hero.badge || "Giao Tự Động 24/7"}</span>
                </span>
                <div>
                  <p className="text-base font-bold tracking-tight text-slate-900">
                    {hero.title || "Chưa nhập tiêu đề"}
                  </p>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-600">
                    {hero.subtitle || "Chưa nhập mô tả ngắn"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg bg-[var(--accent-solid,#1447E6)] px-3 py-1.5 text-[11px] font-semibold text-white">
                    {hero.primary_cta_label || "Khám phá cửa hàng"}
                  </span>
                  <span className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700">
                    {hero.secondary_cta_label || "Nạp tiền vào ví"}
                  </span>
                </div>
                <div className="grid gap-2 border-t border-slate-100 pt-2.5 sm:grid-cols-2">
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[10px] font-semibold text-emerald-700">
                    Sản phẩm Tự động · Nhận &lt; 1 giây 24/7
                  </div>
                  <div className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[10px] font-semibold text-[#1447E6]">
                    Sản phẩm Thủ công · Xử lý &amp; Hỗ trợ 1-1
                  </div>
                </div>
              </div>
            </div>

            {/* Secondary Hero controls tucked behind native <details> disclosure */}
            <details className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <summary className="cursor-pointer font-semibold text-slate-800 hover:text-[#1447E6]">
                Tùy chỉnh thêm Hero: Nhãn phụ, 2 nút bấm, Khung ảnh/Banner bên phải &amp; Chip nổi bật
              </summary>
              <div className="mt-4 space-y-4">
                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">Dòng nhãn nhỏ phía trên tiêu đề</label>
                  <input
                    type="text"
                    required
                    value={hero.badge}
                    onChange={(e) =>
                      setHero((prev) => ({ ...prev, badge: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                    <p className="font-semibold text-slate-800">Nút bấm chính</p>
                    <input
                      type="text"
                      required
                      value={hero.primary_cta_label}
                      onChange={(e) =>
                        setHero((prev) => ({
                          ...prev,
                          primary_cta_label: e.target.value,
                        }))
                      }
                      placeholder="Chữ trên nút (VD: Xem cửa hàng)"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                    />
                    <input
                      type="text"
                      value={hero.primary_cta_href}
                      onChange={(e) =>
                        setHero((prev) => ({
                          ...prev,
                          primary_cta_href: e.target.value,
                        }))
                      }
                      placeholder="/store"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                    />
                  </div>
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                    <p className="font-semibold text-slate-800">Nút bấm phụ</p>
                    <input
                      type="text"
                      required
                      value={hero.secondary_cta_label}
                      onChange={(e) =>
                        setHero((prev) => ({
                          ...prev,
                          secondary_cta_label: e.target.value,
                        }))
                      }
                      placeholder="Chữ trên nút (VD: Nạp ví ngay)"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                    />
                    <input
                      type="text"
                      value={hero.secondary_cta_href}
                      onChange={(e) =>
                        setHero((prev) => ({
                          ...prev,
                          secondary_cta_href: e.target.value,
                        }))
                      }
                      placeholder="/deposit"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                    />
                  </div>
                </div>

                {/* Hero Right Panel Mode & Custom Banner */}
                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-slate-800">
                      Khung minh họa bên phải Hero
                    </p>
                    {Boolean(hero.banner_image_url) && (
                      <button
                        type="button"
                        onClick={() =>
                          setHero((prev) => ({ ...prev, banner_image_url: null }))
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-[11px] text-red-700 dark:text-red-300 hover:bg-red-500/20"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Xóa ảnh banner</span>
                      </button>
                    )}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="block text-slate-600">Kiểu hiển thị</label>
                      <select
                        value={hero.right_panel_mode}
                        onChange={(e) =>
                          setHero((prev) => ({
                            ...prev,
                            right_panel_mode: e.target.value as
                              | "live_preview"
                              | "video_loop"
                              | "custom_banner"
                              | "hidden",
                          }))
                        }
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                      >
                        <option value="live_preview">
                          Ảnh cuộn minh họa quy trình mua 3 bước (Khuyên dùng)
                        </option>
                        <option value="custom_banner">
                          Ảnh Banner quảng bá riêng của shop
                        </option>
                        <option value="video_loop">
                          Video chuyển động tự động (MP4 / WebM)
                        </option>
                        <option value="hidden">
                          Ẩn khung bên phải (Mở rộng tiêu đề)
                        </option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-slate-600">
                        Link mở khi bấm vào Banner (tùy chọn)
                      </label>
                      <input
                        type="text"
                        maxLength={500}
                        value={hero.banner_href}
                        onChange={(e) =>
                          setHero((prev) => ({
                            ...prev,
                            banner_href: e.target.value,
                          }))
                        }
                        placeholder="/store hoặc https://..."
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                      />
                    </div>
                  </div>

                  {hero.right_panel_mode === "custom_banner" && (
                    <div className="grid gap-3 sm:grid-cols-[120px_1fr] sm:items-center">
                      <div className="relative flex h-20 w-full items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                        {isSafeMediaPreviewUrl(hero.banner_image_url) ? (
                          <Image
                            src={hero.banner_image_url.trim()}
                            alt="Xem trước Banner Hero"
                            fill
                            unoptimized
                            className="object-cover"
                          />
                        ) : (
                          <ImageIcon className="h-6 w-6 text-slate-500" />
                        )}
                      </div>
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={hero.banner_image_url ?? ""}
                            onChange={(e) =>
                              setHero((prev) => ({
                                ...prev,
                                banner_image_url: e.target.value || null,
                              }))
                            }
                            placeholder="https://... (Ảnh Banner tỷ lệ 16:10)"
                            className="min-w-0 w-full flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900 sm:w-auto sm:min-w-[180px]"
                          />
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-blue-300 bg-blue-50 px-3 py-2 font-medium text-[#1447E6] hover:bg-blue-100">
                            {uploadingHeroBanner ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Upload className="h-3.5 w-3.5" />
                            )}
                            <span>Tải ảnh Banner</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp,image/gif"
                              className="hidden"
                              disabled={uploadingHeroBanner}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                void handleUploadHeroBanner(f);
                                e.target.value = "";
                              }}
                            />
                          </label>
                        </div>
                        <input
                          type="text"
                          maxLength={120}
                          value={hero.banner_caption}
                          onChange={(e) =>
                            setHero((prev) => ({
                              ...prev,
                              banner_caption: e.target.value,
                            }))
                          }
                          placeholder="Chú thích ngắn dưới ảnh Banner (tùy chọn)"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-slate-900"
                        />
                      </div>
                    </div>
                  )}

                  {hero.right_panel_mode === "video_loop" && (
                    <div className="space-y-2.5 border-t border-slate-200 pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] font-semibold text-slate-600">
                          Cấu hình Video chuyển động bên phải Hero
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            setHero((prev) => ({
                              ...prev,
                              right_panel_mode: "video_loop",
                              video_url: "/videos/hero-workflow-loop.mp4",
                              video_poster_url: "/videos/hero-workflow-poster.png",
                            }))
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-2.5 py-1 text-[11px] font-medium text-[#1447E6] hover:bg-[var(--accent-primary)]/25"
                        >
                          <Film className="h-3.5 w-3.5" />
                          <span>Dùng Video Loop mặc định</span>
                        </button>
                      </div>

                      <div className="grid gap-2 sm:grid-cols-2">
                        <div className="space-y-1">
                          <label className="block text-slate-600">Link Video (MP4/WebM)</label>
                          <input
                            type="text"
                            value={hero.video_url ?? ""}
                            onChange={(e) =>
                              setHero((prev) => ({
                                ...prev,
                                video_url: e.target.value || null,
                              }))
                            }
                            placeholder="/videos/hero-workflow-loop.mp4"
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-slate-900"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-slate-600">Link ảnh đại diện Video</label>
                          <input
                            type="text"
                            value={hero.video_poster_url ?? ""}
                            onChange={(e) =>
                              setHero((prev) => ({
                                ...prev,
                                video_poster_url: e.target.value || null,
                              }))
                            }
                            placeholder="/videos/hero-workflow-poster.png"
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-slate-900"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Hero Highlights Chips */}
                <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-slate-800">
                      Nhãn nổi bật ngắn ({hero.highlights.length}/4)
                    </p>
                    <button
                      type="button"
                      disabled={hero.highlights.length >= 4}
                      onClick={() =>
                        setHero((prev) => ({
                          ...prev,
                          highlights: [...prev.highlights, "Tính năng mới"],
                        }))
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-blue-300 bg-blue-50 px-3 py-1.5 font-medium text-[#1447E6] hover:bg-blue-100 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Thêm nhãn</span>
                    </button>
                  </div>
                  {hero.highlights.length === 0 ? (
                    <p className="text-[11px] text-slate-500">
                      Chưa đặt nhãn nổi bật nào.
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {hero.highlights.map((chip, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input
                            type="text"
                            required
                            maxLength={60}
                            value={chip}
                            onChange={(e) => {
                              const val = e.target.value;
                              setHero((prev) => ({
                                ...prev,
                                highlights: prev.highlights.map((row, i) =>
                                  i === idx ? val : row
                                ),
                              }));
                            }}
                            className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-slate-900"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setHero((prev) => ({
                                ...prev,
                                highlights: prev.highlights.filter(
                                  (_, i) => i !== idx
                                ),
                              }))
                            }
                            className="rounded-xl border border-red-500/30 bg-red-500/10 p-1.5 text-red-700 dark:text-red-300 hover:bg-red-500/20"
                            aria-label={`Xóa chip nổi bật ${idx + 1}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </details>
          </section>
    ),
    [hero, uploadingHeroBanner, handleUploadHeroBanner]
  );

  const characterMediaSection = useMemo(() => {
    const activeSlotsCount = countActiveCharacterSlots(slots);
    const layoutHint =
      activeSlotsCount === 0
        ? "0/3 khối · Tự động ẩn trên trang chủ"
        : activeSlotsCount === 1
          ? "1/3 khối · Tự căn giữa dạng Banner lớn"
          : activeSlotsCount === 2
            ? "2/3 khối · Tự chia 2 cột cân đối (50/50)"
            : "3/3 khối · Tự chia 3 cột đều nhau";

    return (
          <section
            id="character-media"
            className="scroll-mt-24 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Ảnh, Nhạc &amp; Video Trưng bày Khối Nổi Bật (0–3 khối tùy chọn)
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Tự do đặt tên, bật/tắt 1, 2, 3 hoặc 0 khối (trang chủ tự động căn chỉnh lưới cho cân đối). Hỗ trợ Ảnh (&le; 5MB), Video MP4/WebM (&le; 15MB), Nhạc MP3/WAV/OGG/WebM (&le; 15MB).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-blue-300 bg-blue-50 px-3 py-1 text-[11px] font-medium text-[#1447E6]">
                  {layoutHint}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSlots((prev) => ({
                      gojo: {
                        ...prev.gojo,
                        enabled: true,
                        label: prev.gojo.label?.trim() || "Khối nổi bật 01",
                      },
                      sukuna: {
                        ...prev.sukuna,
                        enabled: true,
                        label: prev.sukuna.label?.trim() || "Khối nổi bật 02",
                      },
                      leon: {
                        ...prev.leon,
                        enabled: true,
                        label: prev.leon.label?.trim() || "Khối nổi bật 03",
                      },
                    }))
                  }
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-800 hover:border-slate-200"
                >
                  Bật cả 3
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSlots((prev) => ({
                      gojo: { ...prev.gojo, enabled: false },
                      sukuna: { ...prev.sukuna, enabled: false },
                      leon: { ...prev.leon, enabled: false },
                    }))
                  }
                  className="rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-[11px] text-red-700 dark:text-red-300 hover:bg-red-500/20"
                >
                  Tắt hết (0/3)
                </button>
              </div>
            </div>

            <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <label className="flex items-center gap-2 font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={sections.show_character_showcase}
                  onChange={(e) =>
                    setSections((prev) => ({
                      ...prev,
                      show_character_showcase: e.target.checked,
                    }))
                  }
                />
                <span>Hiện khu vực Trưng bày này trên Trang chủ</span>
              </label>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <label className="block text-slate-600">Nhãn nhỏ phía trên (tùy chọn)</label>
                  <input
                    type="text"
                    maxLength={60}
                    value={storefrontContent.showcase_eyebrow}
                    onChange={(e) =>
                      setStorefrontContent((prev) => ({
                        ...prev,
                        showcase_eyebrow: e.target.value,
                      }))
                    }
                    placeholder="Để trống để ẩn"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-slate-600">Tiêu đề khu vực (tùy chọn)</label>
                  <input
                    type="text"
                    maxLength={120}
                    value={storefrontContent.showcase_title}
                    onChange={(e) =>
                      setStorefrontContent((prev) => ({
                        ...prev,
                        showcase_title: e.target.value,
                      }))
                    }
                    placeholder="Để trống nếu chỉ hiện thẻ media"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-slate-600">Mô tả phụ khu vực (tùy chọn)</label>
                  <input
                    type="text"
                    maxLength={240}
                    value={storefrontContent.showcase_description}
                    onChange={(e) =>
                      setStorefrontContent((prev) => ({
                        ...prev,
                        showcase_description: e.target.value,
                      }))
                    }
                    placeholder="Mô tả ngắn hoặc để trống..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                  />
                </div>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              {SLOT_KEYS.map((slotKey, idx) => {
                const slot = slots[slotKey];
                const slotNum = SLOT_DISPLAY_NUMBERS[slotKey];
                const isEnabled = slot.enabled !== false;
                const displayHeading = slot.label?.trim() || `Khối nổi bật ${slotNum}`;

                return (
                  <div
                    key={slotKey}
                    className={`space-y-3 rounded-xl border p-4 transition ${
                      isEnabled
                        ? "border-slate-200 bg-slate-50"
                        : "border-slate-200 bg-slate-50 opacity-75"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                      <div className="min-w-0">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Khối {slotNum}
                        </span>
                        <p className="truncate text-sm font-bold text-[#1447E6]">
                          {displayHeading}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800">
                          <input
                            type="checkbox"
                            checked={isEnabled}
                            onChange={(e) =>
                              setSlots((prev) => ({
                                ...prev,
                                [slotKey]: {
                                  ...prev[slotKey],
                                  enabled: e.target.checked,
                                },
                              }))
                            }
                          />
                          <span>Bật khối</span>
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setSlots((prev) => ({
                              ...prev,
                              [slotKey]: {
                                enabled: false,
                                badge: "",
                                label: "",
                                cta_label: "",
                                subtitle: "",
                                href: "",
                                media_type: "fallback",
                                media_url: null,
                                poster_url: null,
                              },
                            }))
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-1 text-[11px] text-red-700 dark:text-red-300 hover:bg-red-500/20"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Xóa trống</span>
                        </button>
                      </div>
                    </div>

                    {!isEnabled ? (
                      <p className="rounded-xl border border-dashed border-slate-200 bg-white px-3 py-5 text-center text-[11px] text-slate-500">
                        Đang tắt — khối này sẽ ẩn hoàn toàn, các khối đang bật khác sẽ tự động căn đều trên trang chủ.
                      </p>
                    ) : (
                      <>
                        {slot.media_type === "image" &&
                        isSafeMediaPreviewUrl(slot.media_url) ? (
                          <div className="relative h-28 w-full overflow-hidden rounded-xl border border-slate-200 bg-white">
                            <Image
                              src={slot.media_url.trim()}
                              alt={`Xem trước ${displayHeading}`}
                              fill
                              unoptimized
                              className="object-cover"
                            />
                          </div>
                        ) : (
                          <div className="flex h-16 items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 bg-white text-[11px] text-slate-500">
                            {slot.media_type === "audio" ? (
                              <Music className="h-4 w-4 text-[#1447E6]" />
                            ) : (
                              <ImageIcon className="h-4 w-4 text-slate-500" />
                            )}
                            <span>
                              {slot.media_type === "fallback"
                                ? "Đồ họa nền mặc định (có video mẫu)"
                                : slot.media_type === "audio"
                                  ? slot.media_url
                                    ? "Đã gắn tệp nhạc / âm thanh"
                                    : "Chế độ Nhạc — dán URL hoặc tải MP3/WAV"
                                  : `Media loại ${slot.media_type}`}
                            </span>
                          </div>
                        )}

                        <div className="grid gap-2 sm:grid-cols-2">
                          <div className="space-y-1">
                            <label className="block text-slate-600">Tên / Tiêu đề khối</label>
                            <input
                              type="text"
                              maxLength={80}
                              value={slot.label}
                              onChange={(e) =>
                                setSlots((prev) => ({
                                  ...prev,
                                  [slotKey]: { ...prev[slotKey], label: e.target.value },
                                }))
                              }
                              placeholder={`VD: Khối ${slotNum} (hoặc để trống)`}
                              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="block text-slate-600">Nhãn góc trên (tùy chọn)</label>
                            <input
                              type="text"
                              maxLength={40}
                              value={slot.badge ?? ""}
                              onChange={(e) =>
                                setSlots((prev) => ({
                                  ...prev,
                                  [slotKey]: { ...prev[slotKey], badge: e.target.value },
                                }))
                              }
                              placeholder="VD: HOT / NHẠC / VIDEO"
                              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="block text-slate-600">Mô tả ngắn (tùy chọn)</label>
                          <input
                            type="text"
                            maxLength={160}
                            value={slot.subtitle}
                            onChange={(e) =>
                              setSlots((prev) => ({
                                ...prev,
                                [slotKey]: {
                                  ...prev[slotKey],
                                  subtitle: e.target.value,
                                },
                              }))
                            }
                            placeholder="Để trống nếu muốn ẩn mô tả"
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                          />
                        </div>

                        <div className="grid gap-2 sm:grid-cols-2">
                          <div className="space-y-1">
                            <label className="block text-slate-600">
                              Đường dẫn khi bấm (tùy chọn)
                            </label>
                            <input
                              type="text"
                              maxLength={500}
                              value={slot.href}
                              onChange={(e) =>
                                setSlots((prev) => ({
                                  ...prev,
                                  [slotKey]: { ...prev[slotKey], href: e.target.value },
                                }))
                              }
                              placeholder="/store hoặc để trống"
                              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="block text-slate-600">Nhãn nút (tùy chọn)</label>
                            <input
                              type="text"
                              maxLength={40}
                              value={slot.cta_label ?? ""}
                              onChange={(e) =>
                                setSlots((prev) => ({
                                  ...prev,
                                  [slotKey]: { ...prev[slotKey], cta_label: e.target.value },
                                }))
                              }
                              placeholder="Khám phá"
                              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="block text-slate-600">Loại nội dung hiển thị</label>
                          <select
                            value={slot.media_type}
                            onChange={(e) =>
                              setSlots((prev) => ({
                                ...prev,
                                [slotKey]: {
                                  ...prev[slotKey],
                                  media_type: e.target.value as
                                    | "fallback"
                                    | "image"
                                    | "video"
                                    | "lottie"
                                    | "audio",
                                },
                              }))
                            }
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                          >
                            <option value="fallback">Đồ họa mặc định của hệ thống</option>
                            <option value="image">Hình ảnh (PNG / JPG / WebP / GIF)</option>
                            <option value="video">Video lặp lại (MP4 / WebM)</option>
                            <option value="audio">Nhạc / Âm thanh (MP3 / WAV / OGG)</option>
                            <option value="lottie">Hoạt ảnh vector Lottie (JSON)</option>
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              setSlots((prev) => ({
                                ...prev,
                                [slotKey]: {
                                  ...prev[slotKey],
                                  media_type: "video",
                                  media_url: `/videos/slot-${slotKey}-loop.mp4`,
                                  poster_url: `/videos/slot-${slotKey}-poster.png`,
                                },
                              }))
                            }
                            className="mt-1.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/12 px-2.5 py-1.5 text-[11px] font-medium text-[#1447E6] hover:bg-[var(--accent-primary)]/22"
                          >
                            <Film className="h-3.5 w-3.5" />
                            <span>Dùng Video mẫu #{idx + 1}</span>
                          </button>
                        </div>

                        <div className="space-y-1">
                          <label className="block text-slate-600">
                            URL Media (Ảnh / Video / Nhạc)
                          </label>
                          <input
                            type="text"
                            value={slot.media_url ?? ""}
                            onChange={(e) =>
                              setSlots((prev) => ({
                                ...prev,
                                [slotKey]: {
                                  ...prev[slotKey],
                                  media_url: e.target.value || null,
                                },
                              }))
                            }
                            placeholder="https://... hoặc để trống"
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                          />
                        </div>

                        <label className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-blue-300 bg-blue-50 px-3 py-2 font-medium text-[#1447E6] hover:bg-blue-50">
                          {uploadingSlot === slotKey ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Upload className="h-3.5 w-3.5" />
                          )}
                          <span>Tải Ảnh / Video / Nhạc lên Khối #{slotNum}</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,audio/mpeg,audio/mp3,audio/wav,audio/ogg,audio/aac,audio/x-m4a,application/json"
                            className="hidden"
                            disabled={uploadingSlot === slotKey}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              void handleUploadSlotMedia(slotKey, f);
                              e.target.value = "";
                            }}
                          />
                        </label>

                        <div className="space-y-1 border-t border-slate-200 pt-2">
                          <label className="block text-slate-600">
                            Ảnh bìa / Poster dự phòng (tùy chọn)
                          </label>
                          <input
                            type="text"
                            value={slot.poster_url ?? ""}
                            onChange={(e) =>
                              setSlots((prev) => ({
                                ...prev,
                                [slotKey]: {
                                  ...prev[slotKey],
                                  poster_url: e.target.value || null,
                                },
                              }))
                            }
                            placeholder="https://... hoặc để trống"
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                          />
                        </div>

                        <label className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 font-medium text-slate-800 hover:border-slate-200">
                          {uploadingPosterSlot === slotKey ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Upload className="h-3.5 w-3.5" />
                          )}
                          <span>Tải ảnh bìa / Poster</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            className="hidden"
                            disabled={uploadingPosterSlot === slotKey}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              void handleUploadSlotPoster(slotKey, f);
                              e.target.value = "";
                            }}
                          />
                        </label>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
    );
  }, [
    slots,
    sections.show_character_showcase,
    storefrontContent.showcase_eyebrow,
    storefrontContent.showcase_title,
    storefrontContent.showcase_description,
    uploadingSlot,
    uploadingPosterSlot,
    handleUploadSlotMedia,
    handleUploadSlotPoster,
  ]);

  const homepageTogglesSection = useMemo(
    () => (
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 text-xs">
        <div className="border-b border-slate-200 pb-3">
          <h2 className="text-base font-bold text-slate-900">
            Bật / Tắt các khối trên Trang chủ
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Chọn nhanh những phần muốn hiển thị cho khách truy cập.
          </p>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { key: "show_hero" as const, label: "Banner Hero đầu trang" },
            { key: "show_featured_products" as const, label: "Danh mục sản phẩm trên Trang chủ" },
            { key: "show_how_it_works" as const, label: "Quy trình mua hàng 3 bước" },
            { key: "show_recent_reviews" as const, label: "Đánh giá khách hàng đã mua" },
            { key: "show_faq" as const, label: "Câu hỏi thường gặp (FAQ)" },
          ].map((item) => (
            <label
              key={item.key}
              className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-800 hover:border-blue-200"
            >
              <input
                type="checkbox"
                checked={
                  item.key === "show_featured_products"
                    ? sections.show_featured_products || sections.show_newest_products
                    : sections[item.key]
                }
                onChange={(e) => {
                  const checked = e.target.checked;
                  setSections((prev) =>
                    item.key === "show_featured_products"
                      ? {
                          ...prev,
                          show_featured_products: checked,
                          show_newest_products: checked,
                        }
                      : {
                          ...prev,
                          [item.key]: checked,
                        }
                  );
                }}
              />
              <span className="font-medium">{item.label}</span>
            </label>
          ))}
        </div>

        <details className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <summary className="cursor-pointer font-semibold text-slate-700 hover:text-[#1447E6]">
            Tùy chọn hiển thị mở rộng (Nút MXH nổi, Thông báo mua hàng, Khối trưng bày, Nhạc nền)
          </summary>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {[
              {
                key: "show_floating_social_dock" as const,
                label: "Hiện nút nổi Zalo · Discord · TikTok góc phải",
              },
              {
                key: "show_recent_sales_toast" as const,
                label: "Hiện thông báo khách vừa mua",
              },
              {
                key: "show_character_showcase" as const,
                label: "Hiện khu vực Trưng bày khối nổi bật (0–3 khối)",
              },
              {
                key: "show_neon_particles" as const,
                label: "Hiện hiệu ứng nền bổ trợ",
              },
            ].map((item) => (
              <label
                key={item.key}
                className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-800"
              >
                <input
                  type="checkbox"
                  checked={sections[item.key]}
                  onChange={(e) =>
                    setSections((prev) => ({
                      ...prev,
                      [item.key]: e.target.checked,
                    }))
                  }
                />
                <span>{item.label}</span>
              </label>
            ))}
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-800 sm:col-span-2">
              <input
                type="checkbox"
                checked={musicWidgetEnabled}
                onChange={(e) => setMusicWidgetEnabled(e.target.checked)}
              />
              <span>Hiện trình phát nhạc nền nổi góc trang (Music Widget)</span>
            </label>
          </div>
        </details>
      </section>
    ),
    [sections, musicWidgetEnabled]
  );

  const resolvedDockPreviewLinks = useMemo(
    () =>
      resolveDockCommunityLinks({
        communityButtons: support.floating_dock_buttons,
        telegramUrl: support.telegram_url,
        zaloUrl: support.zalo_url,
        tiktokUrl: support.tiktok_url,
        discordUrl: support.discord_url,
        facebookUrl: support.facebook_url,
        youtubeUrl: support.youtube_url,
      }),
    [support]
  );

  const socialSupportSection = useMemo(
    () => (
          <section
            id="social-support"
            className="scroll-mt-24 space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 text-xs"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Popup Hỗ trợ góc phải, Kênh cộng đồng &amp; FAQ
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Nút nổi góc phải luôn có sẵn nút gộp <strong>Hỗ trợ &amp; Gửi Ticket</strong> dẫn tới trang <code>/support</code>. Bật công tắc và điền link để hiện Zalo, TikTok, Telegram, Discord ngay trong popup.
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2 text-[11px] font-semibold text-slate-900">
                <input
                  type="checkbox"
                  checked={sections.show_floating_social_dock}
                  onChange={(e) =>
                    setSections((prev) => ({
                      ...prev,
                      show_floating_social_dock: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 rounded accent-[#1447E6]"
                />
                <span>
                  {sections.show_floating_social_dock
                    ? "Đang bật Popup góc phải"
                    : "Đang tắt Popup góc phải"}
                </span>
              </label>
            </div>

            {!sections.show_floating_social_dock && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] text-amber-800">
                Popup Hỗ trợ góc phải hiện đang tắt — bật lại công tắc ở góc trên phải rồi bấm <strong>Lưu cấu hình giao diện</strong> để khách hàng nhìn thấy các nút cộng đồng.
              </div>
            )}

            {/* Configurable Floating Popup Community Buttons */}
            <div
              data-testid="admin-floating-dock-editor"
              className="space-y-3 rounded-2xl border border-blue-200 bg-blue-50/40 p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-blue-200/70 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Nút cộng đồng trong Popup Hỗ trợ góc phải (
                    {(support.floating_dock_buttons ?? []).length}/8)
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-600">
                    Bấm thêm nhanh Telegram, Zalo, TikTok, Discord... rồi điền link (có thể dán thẳng <code>zalo.me/...</code>, <code>t.me/...</code> hoặc <code>https://...</code>) và bấm Lưu.
                  </p>
                </div>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                  Sẽ hiển thị: {resolvedDockPreviewLinks.length} nút
                </span>
              </div>

              {resolvedDockPreviewLinks.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Xem trước popup:
                  </span>
                  {resolvedDockPreviewLinks.map((item) => (
                    <span
                      key={item.id}
                      className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#1447E6]"
                    >
                      <span>{item.label}</span>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                {DOCK_BUTTON_PRESETS.map((preset) => (
                  <button
                    key={preset.icon}
                    type="button"
                    disabled={(support.floating_dock_buttons ?? []).length >= 8}
                    onClick={() => {
                      const existingList = support.floating_dock_buttons ?? [];
                      const nextBtn: FloatingDockButton = {
                        id: `${preset.icon}-${Date.now().toString(36)}-${existingList.length + 1}`,
                        enabled: true,
                        icon: preset.icon,
                        label: preset.label,
                        description: preset.description,
                        url:
                          preset.icon === "telegram"
                            ? support.telegram_url || ""
                            : preset.icon === "zalo"
                              ? support.zalo_url || ""
                              : preset.icon === "tiktok"
                                ? support.tiktok_url || ""
                                : preset.icon === "discord"
                                  ? support.discord_url || ""
                                  : preset.icon === "facebook"
                                    ? support.facebook_url || ""
                                    : "",
                      };
                      setSupport((prev) => ({
                        ...prev,
                        floating_dock_buttons: [
                          ...(prev.floating_dock_buttons ?? []),
                          nextBtn,
                        ],
                      }));
                    }}
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-blue-300 bg-white px-3 text-[11px] font-semibold text-[#1447E6] transition hover:bg-blue-50 disabled:opacity-45"
                  >
                    <span>{preset.chip}</span>
                  </button>
                ))}
              </div>

              {(support.floating_dock_buttons ?? []).length === 0 ? (
                <div className="rounded-xl border border-dashed border-blue-300 bg-white/80 p-4 text-center text-[11px] text-slate-600">
                  Chưa có nút cộng đồng tùy chỉnh nào. Bấm các nút <strong>+ Telegram</strong>, <strong>+ Zalo</strong>, <strong>+ TikTok</strong> ở trên để thêm nhanh — hoặc để trống để tự dùng các link hỗ trợ bên dưới.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {(support.floating_dock_buttons ?? []).map((btn, idx) => (
                    <div
                      key={btn.id || idx}
                      className={`space-y-2.5 rounded-xl border p-3 transition ${
                        btn.enabled
                          ? "border-slate-200 bg-white"
                          : "border-slate-200 bg-slate-100/70 opacity-75"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-slate-900">
                          <input
                            type="checkbox"
                            checked={btn.enabled}
                            onChange={(e) => {
                              const enabled = e.target.checked;
                              setSupport((prev) => ({
                                ...prev,
                                floating_dock_buttons: (
                                  prev.floating_dock_buttons ?? []
                                ).map((row, i) =>
                                  i === idx ? { ...row, enabled } : row
                                ),
                              }));
                            }}
                            className="h-4 w-4 rounded accent-[#1447E6]"
                          />
                          <span>
                            Nút #{idx + 1} · {btn.enabled ? "Đang bật" : "Đang ẩn"}
                          </span>
                        </label>

                        <div className="flex items-center gap-2">
                          {btn.enabled &&
                            !normalizeSafeExternalHref(btn.url) &&
                            !normalizeSafeExternalHref(
                              btn.icon === "telegram"
                                ? support.telegram_url
                                : btn.icon === "zalo"
                                  ? support.zalo_url
                                  : btn.icon === "tiktok"
                                    ? support.tiktok_url
                                    : btn.icon === "discord"
                                      ? support.discord_url
                                      : btn.icon === "facebook"
                                        ? support.facebook_url
                                        : btn.icon === "youtube"
                                          ? support.youtube_url
                                          : ""
                            ) && (
                              <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10.5px] font-semibold text-amber-800">
                                Cần điền link
                              </span>
                            )}
                          {normalizeSafeExternalHref(btn.url) && (
                            <a
                              href={normalizeSafeExternalHref(btn.url) ?? "#"}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-medium text-[#1447E6] hover:underline"
                            >
                              <ExternalLink className="h-3 w-3" />
                              <span>Mở thử</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setSupport((prev) => ({
                                ...prev,
                                floating_dock_buttons: (
                                  prev.floating_dock_buttons ?? []
                                ).filter((_, i) => i !== idx),
                              }))
                            }
                            aria-label={`Xóa nút cộng đồng ${idx + 1}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Xóa</span>
                          </button>
                        </div>
                      </div>

                      <div className="grid gap-2.5 sm:grid-cols-3">
                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-slate-600">
                            Kênh / Biểu tượng
                          </label>
                          <select
                            value={btn.icon}
                            onChange={(e) => {
                              const icon = e.target.value as FloatingDockButtonIcon;
                              setSupport((prev) => ({
                                ...prev,
                                floating_dock_buttons: (
                                  prev.floating_dock_buttons ?? []
                                ).map((row, i) =>
                                  i === idx ? { ...row, icon } : row
                                ),
                              }));
                            }}
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-slate-900"
                          >
                            {DOCK_ICON_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1 sm:col-span-2">
                          <label className="block text-[11px] font-medium text-slate-600">
                            Tên nút hiển thị
                          </label>
                          <input
                            type="text"
                            maxLength={60}
                            value={btn.label}
                            onChange={(e) => {
                              const label = e.target.value;
                              setSupport((prev) => ({
                                ...prev,
                                floating_dock_buttons: (
                                  prev.floating_dock_buttons ?? []
                                ).map((row, i) =>
                                  i === idx ? { ...row, label } : row
                                ),
                              }));
                            }}
                            placeholder="VD: Cộng đồng Telegram / Nhóm Zalo..."
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                          />
                        </div>
                      </div>

                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-slate-600">
                            Dòng nội dung / mô tả nút
                          </label>
                          <input
                            type="text"
                            maxLength={120}
                            value={btn.description}
                            onChange={(e) => {
                              const description = e.target.value;
                              setSupport((prev) => ({
                                ...prev,
                                floating_dock_buttons: (
                                  prev.floating_dock_buttons ?? []
                                ).map((row, i) =>
                                  i === idx ? { ...row, description } : row
                                ),
                              }));
                            }}
                            placeholder="VD: Cập nhật hàng mới & mã giảm giá mỗi ngày"
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-slate-600">
                            Liên kết mở tab mới (HTTPS)
                          </label>
                          <input
                            type="text"
                            inputMode="url"
                            maxLength={500}
                            value={btn.url}
                            onChange={(e) => {
                              const url = e.target.value;
                              setSupport((prev) => ({
                                ...prev,
                                floating_dock_buttons: (
                                  prev.floating_dock_buttons ?? []
                                ).map((row, i) =>
                                  i === idx ? { ...row, url } : row
                                ),
                              }));
                            }}
                            onBlur={(e) => {
                              const normalized = normalizeSafeExternalHref(
                                e.target.value
                              );
                              if (normalized && normalized !== e.target.value) {
                                setSupport((prev) => ({
                                  ...prev,
                                  floating_dock_buttons: (
                                    prev.floating_dock_buttons ?? []
                                  ).map((row, i) =>
                                    i === idx ? { ...row, url: normalized } : row
                                  ),
                                }));
                              }
                            }}
                            placeholder="https://t.me/... hoặc zalo.me/..."
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Primary Support Channels (Zalo · Discord · Email · Hours) */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <label className="font-medium text-slate-800">
                      Link Zalo hỗ trợ
                    </label>
                    <span className="rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] text-sky-700">
                      Nút nổi
                    </span>
                  </div>
                  {isSafeHttpUrl(support.zalo_url) && (
                    <a
                      href={support.zalo_url.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 hover:underline"
                    >
                      <ExternalLink className="h-3 w-3" />
                      <span>Mở thử</span>
                    </a>
                  )}
                </div>
                <input
                  type="text"
                  value={support.zalo_url}
                  onChange={(e) =>
                    setSupport((prev) => ({
                      ...prev,
                      zalo_url: e.target.value,
                    }))
                  }
                  placeholder="https://zalo.me/..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <label className="font-medium text-slate-800">
                      Link Discord cộng đồng
                    </label>
                    <span className="rounded-full border border-[#5865F2]/40 bg-[#5865F2]/15 px-2 py-0.5 text-[10px] text-[#5865F2]">
                      Nút nổi
                    </span>
                  </div>
                  {isSafeHttpUrl(support.discord_url) && (
                    <a
                      href={support.discord_url.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1447E6] hover:underline"
                    >
                      <ExternalLink className="h-3 w-3" />
                      <span>Mở thử</span>
                    </a>
                  )}
                </div>
                <input
                  type="text"
                  value={support.discord_url}
                  onChange={(e) =>
                    setSupport((prev) => ({
                      ...prev,
                      discord_url: e.target.value,
                    }))
                  }
                  placeholder="https://discord.gg/..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>

              <div className="space-y-1">
                <label className="block font-medium text-slate-800">
                  Email hỗ trợ khách hàng
                </label>
                <input
                  type="email"
                  value={support.email}
                  onChange={(e) =>
                    setSupport((prev) => ({ ...prev, email: e.target.value }))
                  }
                  placeholder="support@ketstore.vn"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">
                    Giờ mở trực
                  </label>
                  <input
                    type="text"
                    pattern="^([01]\d|2[0-3]):[0-5]\d$"
                    placeholder="08:00"
                    value={support.working_hours_start}
                    onChange={(e) =>
                      setSupport((prev) => ({
                        ...prev,
                        working_hours_start: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">
                    Giờ nghỉ trực
                  </label>
                  <input
                    type="text"
                    pattern="^([01]\d|2[0-3]):[0-5]\d$"
                    placeholder="23:00"
                    value={support.working_hours_end}
                    onChange={(e) =>
                      setSupport((prev) => ({
                        ...prev,
                        working_hours_end: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                  />
                </div>
              </div>
            </div>

            <details className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <summary className="cursor-pointer font-semibold text-slate-800 hover:text-[#1447E6]">
                Thêm kênh khác (TikTok, Telegram, Facebook, YouTube), Cảnh báo giả mạo &amp; Bài hướng dẫn /support
              </summary>
              <div className="mt-4 space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="block font-medium text-slate-800">TikTok URL</label>
                    <input
                      type="text"
                      value={support.tiktok_url}
                      onChange={(e) =>
                        setSupport((prev) => ({
                          ...prev,
                          tiktok_url: e.target.value,
                        }))
                      }
                      placeholder="https://tiktok.com/@..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-medium text-slate-800">Telegram URL</label>
                    <input
                      type="text"
                      value={support.telegram_url}
                      onChange={(e) =>
                        setSupport((prev) => ({
                          ...prev,
                          telegram_url: e.target.value,
                        }))
                      }
                      placeholder="https://t.me/..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-medium text-slate-800">Facebook URL</label>
                    <input
                      type="text"
                      value={support.facebook_url}
                      onChange={(e) =>
                        setSupport((prev) => ({
                          ...prev,
                          facebook_url: e.target.value,
                        }))
                      }
                      placeholder="https://facebook.com/..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-medium text-slate-800">YouTube URL</label>
                    <input
                      type="text"
                      value={support.youtube_url}
                      onChange={(e) =>
                        setSupport((prev) => ({
                          ...prev,
                          youtube_url: e.target.value,
                        }))
                      }
                      placeholder="https://youtube.com/@..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">
                    Cảnh báo chống giả mạo Admin
                  </label>
                  <input
                    type="text"
                    maxLength={240}
                    value={support.anti_phishing_note}
                    onChange={(e) =>
                      setSupport((prev) => ({
                        ...prev,
                        anti_phishing_note: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">
                    Nội dung bài hướng dẫn trang /support (Markdown)
                  </label>
                  <textarea
                    rows={4}
                    value={support.content_md}
                    onChange={(e) =>
                      setSupport((prev) => ({ ...prev, content_md: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                  />
                </div>
              </div>
            </details>

            {/* FAQ Manager */}
            <div
              id="faq-manager"
              className="scroll-mt-24 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <HelpCircle className="h-4 w-4 text-[#1447E6]" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Câu hỏi thường gặp trên Trang chủ ({faqItems.length}/20)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Tối đa 20 câu hỏi hiển thị trên trang chủ.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setFaqItems(
                        STANDARD_FAQ_PACK.map((item) => ({
                          question: item.question,
                          answer: item.answer,
                        }))
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 transition hover:border-[#1447E6] hover:text-[#1447E6]"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#1447E6]" aria-hidden="true" />
                    <span>Nạp bộ 5 FAQ chuẩn</span>
                  </button>
                  <button
                    type="button"
                    disabled={faqItems.length >= 20}
                    onClick={() =>
                      setFaqItems((prev) => [
                        ...prev,
                        { question: "", answer: "" },
                      ])
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-blue-300 bg-blue-50 px-3 py-1.5 font-semibold text-[#1447E6] hover:bg-blue-100 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Thêm câu hỏi</span>
                  </button>
                </div>
              </div>

              {faqItems.length === 0 ? (
                <p className="py-3 text-center text-slate-500">
                  Chưa có câu hỏi FAQ nào. Bấm &ldquo;Thêm câu hỏi&rdquo; để tạo mới.
                </p>
              ) : (
                <div className="space-y-3">
                  {faqItems.map((item, idx) => (
                    <div
                      key={idx}
                      className="space-y-2 rounded-xl border border-slate-200 bg-white p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#1447E6]">
                          FAQ #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setFaqItems((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-1 text-[11px] text-red-700 dark:text-red-300 hover:bg-red-500/20"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Xóa</span>
                        </button>
                      </div>
                      <input
                        type="text"
                        required
                        maxLength={200}
                        value={item.question}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setFaqItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, question: nextVal } : row
                            )
                          );
                        }}
                        placeholder="Nhập câu hỏi..."
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                      />
                      <textarea
                        rows={2}
                        required
                        maxLength={1500}
                        value={item.answer}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setFaqItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, answer: nextVal } : row
                            )
                          );
                        }}
                        placeholder="Nhập câu trả lời..."
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-solid,#1447E6)] hover:brightness-110 active:scale-[0.98] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>{isPending ? "Đang lưu..." : "Lưu cấu hình giao diện"}</span>
              </button>
            </div>
          </section>
    ),
    [support, faqItems, isPending, sections.show_floating_social_dock, resolvedDockPreviewLinks]
  );

  const storefrontCopySection = useMemo(
    () => (
          <section
            id="storefront-copy"
            className="scroll-mt-24 space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <Type className="h-5 w-5 text-[#1447E6]" />
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Tùy biến Toàn bộ Tiêu đề, Khối Ưu điểm, Quy trình, Cửa hàng &amp; Menu
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Thay đổi toàn bộ nội dung chữ hiển thị trên Trang chủ, Header Menu, trang Cửa hàng (/store) và Băng rôn CTA cuối trang.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStorefrontContent(DEFAULT_STOREFRONT_CONTENT)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-800 hover:border-blue-300 hover:text-slate-900"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Khôi phục văn bản mặc định</span>
              </button>
            </div>

            {/* Custom Header Navigation Links */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Liên kết thêm trên thanh Menu đầu trang
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Thêm tối đa 4 nút liên kết riêng trên thanh Header &amp; Menu di động.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={storefrontContent.custom_nav_links.length >= 4}
                  onClick={() =>
                    setStorefrontContent((prev) => ({
                      ...prev,
                      custom_nav_links: [
                        ...prev.custom_nav_links,
                        { label: "", href: "" },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-blue-300 bg-blue-50 px-3 py-1.5 font-semibold text-[#1447E6] hover:bg-blue-50 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm liên kết Menu ({storefrontContent.custom_nav_links.length}/4)</span>
                </button>
              </div>
              {storefrontContent.custom_nav_links.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  Chưa có mục Menu riêng nào (vẫn giữ 5 mục mặc định: Trang chủ, Cửa hàng, Nạp ví, Đơn hàng, Hỗ trợ).
                </p>
              ) : (
                <div className="space-y-2">
                  {storefrontContent.custom_nav_links.map((item, idx) => (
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
                          setStorefrontContent((prev) => ({
                            ...prev,
                            custom_nav_links: prev.custom_nav_links.map((row, i) =>
                              i === idx ? { ...row, label } : row
                            ),
                          }));
                        }}
                        placeholder="Nhãn Menu (VD: Tool Free / Group Zalo)"
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                      />
                      <input
                        type="text"
                        required
                        maxLength={500}
                        value={item.href}
                        onChange={(e) => {
                          const href = e.target.value;
                          setStorefrontContent((prev) => ({
                            ...prev,
                            custom_nav_links: prev.custom_nav_links.map((row, i) =>
                              i === idx ? { ...row, href } : row
                            ),
                          }));
                        }}
                        placeholder="/store?mode=free hoặc https://..."
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setStorefrontContent((prev) => ({
                            ...prev,
                            custom_nav_links: prev.custom_nav_links.filter(
                              (_, i) => i !== idx
                            ),
                          }))
                        }
                        className="inline-flex items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 p-2 text-red-700 dark:text-red-300 hover:bg-red-500/20"
                        aria-label={`Xóa liên kết menu ${idx + 1}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Trust Bar Items (1..4) */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Các thẻ Cam kết &amp; Ưu điểm Shop ({storefrontContent.trust_items.length}/4)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Hiển thị tối đa 4 thẻ ưu điểm ngay dưới khối Hero.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={storefrontContent.trust_items.length >= 4}
                  onClick={() =>
                    setStorefrontContent((prev) => ({
                      ...prev,
                      trust_items: [
                        ...prev.trust_items,
                        { title: "Ưu điểm mới", description: "Mô tả ngắn..." },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-blue-300 bg-blue-50 px-3 py-1.5 font-semibold text-[#1447E6] hover:bg-blue-50 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm ưu điểm</span>
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {storefrontContent.trust_items.map((item, idx) => (
                  <div
                    key={idx}
                    className="space-y-2 rounded-xl border border-slate-200 bg-white p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[#1447E6]">
                        Thẻ #{idx + 1}
                      </span>
                      <button
                        type="button"
                        disabled={storefrontContent.trust_items.length <= 1}
                        onClick={() =>
                          setStorefrontContent((prev) => ({
                            ...prev,
                            trust_items: prev.trust_items.filter(
                              (_, i) => i !== idx
                            ),
                          }))
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[11px] text-red-700 dark:text-red-300 hover:bg-red-500/20 disabled:opacity-40"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Xóa</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={item.title}
                      onChange={(e) => {
                        const title = e.target.value;
                        setStorefrontContent((prev) => ({
                          ...prev,
                          trust_items: prev.trust_items.map((row, i) =>
                            i === idx ? { ...row, title } : row
                          ),
                        }));
                      }}
                      placeholder="Tiêu đề ưu điểm..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                    />
                    <textarea
                      rows={2}
                      required
                      maxLength={220}
                      value={item.description}
                      onChange={(e) => {
                        const description = e.target.value;
                        setStorefrontContent((prev) => ({
                          ...prev,
                          trust_items: prev.trust_items.map((row, i) =>
                            i === idx ? { ...row, description } : row
                          ),
                        }));
                      }}
                      placeholder="Mô tả chi tiết..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Section Headings */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-sm font-bold text-slate-900">
                Tiêu đề các mục trên Trang chủ &amp; Trang Cửa hàng (/store)
              </h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  {
                    field: "showcase_eyebrow" as const,
                    label: "Nhãn trên Showcase",
                    required: false,
                    max: 60,
                  },
                  {
                    field: "showcase_title" as const,
                    label: "Tiêu đề Showcase",
                    required: false,
                    max: 120,
                  },
                  {
                    field: "showcase_description" as const,
                    label: "Mô tả phụ Showcase",
                    required: false,
                    max: 240,
                  },
                  {
                    field: "featured_eyebrow" as const,
                    label: "Nhãn trên Sản phẩm nổi bật",
                    required: false,
                    max: 60,
                  },
                  {
                    field: "featured_title" as const,
                    label: "Tiêu đề Sản phẩm nổi bật",
                    required: true,
                    max: 120,
                  },
                  {
                    field: "newest_eyebrow" as const,
                    label: "Nhãn trên Sản phẩm mới",
                    required: false,
                    max: 60,
                  },
                  {
                    field: "newest_title" as const,
                    label: "Tiêu đề Sản phẩm mới",
                    required: true,
                    max: 120,
                  },
                  {
                    field: "reviews_eyebrow" as const,
                    label: "Nhãn trên Đánh giá gần đây",
                    required: false,
                    max: 60,
                  },
                  {
                    field: "reviews_title" as const,
                    label: "Tiêu đề Đánh giá gần đây",
                    required: true,
                    max: 120,
                  },
                  {
                    field: "faq_eyebrow" as const,
                    label: "Nhãn trên Khối FAQ",
                    required: false,
                    max: 60,
                  },
                  {
                    field: "faq_title" as const,
                    label: "Tiêu đề Khối FAQ",
                    required: true,
                    max: 120,
                  },
                  {
                    field: "faq_description" as const,
                    label: "Mô tả Khối FAQ",
                    required: false,
                    max: 260,
                  },
                  {
                    field: "store_title" as const,
                    label: "Tiêu đề trang /store",
                    required: true,
                    max: 100,
                  },
                  {
                    field: "store_subtitle" as const,
                    label: "Mô tả trang /store",
                    required: false,
                    max: 240,
                  },
                ].map((cfg) => (
                  <div key={cfg.field} className="space-y-1">
                    <label className="block font-medium text-slate-600">
                      {cfg.label}
                    </label>
                    <input
                      type="text"
                      required={cfg.required}
                      maxLength={cfg.max}
                      value={storefrontContent[cfg.field]}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStorefrontContent((prev) => ({
                          ...prev,
                          [cfg.field]: val,
                        }));
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* How It Works Steps */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  Khối Quy trình mua &amp; nhận sản phẩm ({storefrontContent.how_it_works_steps.length}/4 bước)
                </h3>
                <button
                  type="button"
                  disabled={storefrontContent.how_it_works_steps.length >= 4}
                  onClick={() =>
                    setStorefrontContent((prev) => ({
                      ...prev,
                      how_it_works_steps: [
                        ...prev.how_it_works_steps,
                        { title: "Bước mới", description: "Mô tả bước..." },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-blue-300 bg-blue-50 px-3 py-1.5 font-semibold text-[#1447E6] hover:bg-blue-50 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm bước</span>
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-slate-600">Nhãn trên quy trình</label>
                  <input
                    type="text"
                    maxLength={60}
                    value={storefrontContent.how_it_works_eyebrow}
                    onChange={(e) =>
                      setStorefrontContent((prev) => ({
                        ...prev,
                        how_it_works_eyebrow: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-slate-600">Tiêu đề khối quy trình</label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={storefrontContent.how_it_works_title}
                    onChange={(e) =>
                      setStorefrontContent((prev) => ({
                        ...prev,
                        how_it_works_title: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {storefrontContent.how_it_works_steps.map((step, idx) => (
                  <div
                    key={idx}
                    className="space-y-2 rounded-xl border border-slate-200 bg-white p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[#3B82F6]">
                        BƯỚC 0{idx + 1}
                      </span>
                      <button
                        type="button"
                        disabled={
                          storefrontContent.how_it_works_steps.length <= 1
                        }
                        onClick={() =>
                          setStorefrontContent((prev) => ({
                            ...prev,
                            how_it_works_steps:
                              prev.how_it_works_steps.filter(
                                (_, i) => i !== idx
                              ),
                          }))
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[11px] text-red-700 dark:text-red-300 hover:bg-red-500/20 disabled:opacity-40"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Xóa</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={step.title}
                      onChange={(e) => {
                        const title = e.target.value;
                        setStorefrontContent((prev) => ({
                          ...prev,
                          how_it_works_steps: prev.how_it_works_steps.map(
                            (row, i) => (i === idx ? { ...row, title } : row)
                          ),
                        }));
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                    />
                    <textarea
                      rows={2}
                      required
                      maxLength={260}
                      value={step.description}
                      onChange={(e) => {
                        const description = e.target.value;
                        setStorefrontContent((prev) => ({
                          ...prev,
                          how_it_works_steps: prev.how_it_works_steps.map(
                            (row, i) =>
                              i === idx ? { ...row, description } : row
                          ),
                        }));
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Bottom CTA Banner */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-sm font-bold text-slate-900">
                Khung kêu gọi hành động cuối Trang chủ
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-slate-600">Dòng nhãn nhỏ phía trên</label>
                  <input
                    type="text"
                    maxLength={60}
                    value={storefrontContent.bottom_cta.eyebrow}
                    onChange={(e) =>
                      setStorefrontContent((prev) => ({
                        ...prev,
                        bottom_cta: {
                          ...prev.bottom_cta,
                          eyebrow: e.target.value,
                        },
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-slate-600">Tiêu đề chính CTA cuối</label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={storefrontContent.bottom_cta.title}
                    onChange={(e) =>
                      setStorefrontContent((prev) => ({
                        ...prev,
                        bottom_cta: {
                          ...prev.bottom_cta,
                          title: e.target.value,
                        },
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="block text-slate-600">Mô tả CTA cuối</label>
                <textarea
                  rows={2}
                  maxLength={320}
                  value={storefrontContent.bottom_cta.description}
                  onChange={(e) =>
                    setStorefrontContent((prev) => ({
                      ...prev,
                      bottom_cta: {
                        ...prev.bottom_cta,
                        description: e.target.value,
                      },
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-2">
                  <label className="font-semibold text-slate-600">
                    Nút chính (nhãn + đường dẫn)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={storefrontContent.bottom_cta.primary_cta_label}
                    onChange={(e) =>
                      setStorefrontContent((prev) => ({
                        ...prev,
                        bottom_cta: {
                          ...prev.bottom_cta,
                          primary_cta_label: e.target.value,
                        },
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                  />
                  <input
                    type="text"
                    maxLength={500}
                    value={storefrontContent.bottom_cta.primary_cta_href}
                    onChange={(e) =>
                      setStorefrontContent((prev) => ({
                        ...prev,
                        bottom_cta: {
                          ...prev.bottom_cta,
                          primary_cta_href: e.target.value,
                        },
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                  />
                </div>
                <div className="grid gap-2">
                  <label className="font-semibold text-slate-600">
                    Nút phụ (nhãn + đường dẫn)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={storefrontContent.bottom_cta.secondary_cta_label}
                    onChange={(e) =>
                      setStorefrontContent((prev) => ({
                        ...prev,
                        bottom_cta: {
                          ...prev.bottom_cta,
                          secondary_cta_label: e.target.value,
                        },
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                  />
                  <input
                    type="text"
                    maxLength={500}
                    value={storefrontContent.bottom_cta.secondary_cta_href}
                    onChange={(e) =>
                      setStorefrontContent((prev) => ({
                        ...prev,
                        bottom_cta: {
                          ...prev.bottom_cta,
                          secondary_cta_href: e.target.value,
                        },
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-solid,#1447E6)] hover:brightness-110 active:scale-[0.98] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>
                  {isPending ? "Đang lưu..." : "Lưu toàn bộ giao diện & nội dung"}
                </span>
              </button>
            </div>
          </section>
    ),
    [storefrontContent, isPending]
  );

  const handleUploadTrackAudio = useCallback(async (file: File | undefined) => {
    if (!file) return;
    const validation = validateMusicAudioFile(file);
    if (!validation.ok) {
      setFeedback({ type: "error", text: validation.error });
      return;
    }
    setUploadingTrackAudio(true);
    setFeedback(null);
    try {
      const uploaded = await uploadAdminPublicAsset({
        bucket: "music",
        prefix: "tracks",
        file,
        contentType: validation.contentType,
      });
      if (!uploaded.ok) {
        setFeedback({
          type: "error",
          text: `Tải tệp nhạc thất bại: ${uploaded.error}`,
        });
        return;
      }
      setTrackForm((prev) => ({
        ...prev,
        audio_url: uploaded.publicUrl,
        title:
          prev.title.trim() ||
          file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").slice(0, 120),
      }));
      setFeedback({
        type: "success",
        text: "Đã tải tệp nhạc lên bucket music. Nhấn Lưu bài hát để áp dụng.",
      });
    } finally {
      setUploadingTrackAudio(false);
    }
  }, []);

  const handleUploadTrackCover = useCallback(async (file: File | undefined) => {
    if (!file) return;
    const validation = validateProductImageFile(file);
    if (!validation.ok) {
      setFeedback({ type: "error", text: validation.error });
      return;
    }
    setUploadingTrackCover(true);
    setFeedback(null);
    try {
      let optimized: { file: File; contentType: string };
      try {
        optimized = await optimizeImageForUpload(file, "icon");
      } catch {
        optimized = { file, contentType: validation.contentType };
      }
      const uploaded = await uploadAdminPublicAsset({
        bucket: "public-media",
        prefix: "appearance/music-covers",
        file: optimized.file,
        contentType: optimized.contentType,
      });
      if (!uploaded.ok) {
        setFeedback({
          type: "error",
          text: `Tải ảnh bìa nhạc thất bại: ${uploaded.error}`,
        });
        return;
      }
      setTrackForm((prev) => ({ ...prev, cover_url: uploaded.publicUrl }));
      setFeedback({
        type: "success",
        text: "Đã tải ảnh bìa bài hát lên public-media.",
      });
    } finally {
      setUploadingTrackCover(false);
    }
  }, []);

  const handleSaveTrack = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);
    const parsedSort = Number.parseInt(trackForm.sort_order, 10);
    startTransition(async () => {
      const res = await upsertMusicTrackAction({
        id: trackForm.id,
        title: trackForm.title,
        artist: trackForm.artist,
        audio_url: trackForm.audio_url.trim(),
        cover_url: trackForm.cover_url.trim() || null,
        sort_order: Number.isFinite(parsedSort) ? parsedSort : 0,
        is_active: trackForm.is_active,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setTrackModalOpen(false);
        router.refresh();
      }
    });
  };

  const handleToggleTrackActive = (track: MusicTrack) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await upsertMusicTrackAction({
        id: track.id,
        title: track.title,
        artist: track.artist,
        audio_url: track.audio_url,
        cover_url: track.cover_url,
        sort_order: track.sort_order,
        is_active: !track.is_active,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setSavedSnapshotJson(currentSnapshotJson);
        router.refresh();
      }
    });
  };

  const handleConfirmDeleteTrack = () => {
    if (!deleteTrackTarget) return;
    const target = deleteTrackTarget;
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteMusicTrackAction(target.id);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      setDeleteTrackTarget(null);
      if (res.ok) router.refresh();
    });
  };

  const appearanceTabs: { key: AppearanceTabKey; label: string }[] = [
    ...(canTheme
      ? ([
          { key: "home", label: "1. Trang chủ & Banner" },
          { key: "alerts", label: "2. Thông báo" },
          { key: "contact", label: "3. Liên hệ, MXH & FAQ" },
        ] as const)
      : []),
    ...(canMusic
      ? ([
          {
            key: "music",
            label: canTheme
              ? "Danh sách Nhạc phát (Playlist)"
              : "Quản lý Danh sách Nhạc phát",
          },
        ] as const)
      : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Tùy biến Giao diện &amp; Nội dung Cửa hàng
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Chỉ cần chỉnh Tiêu đề, Mô tả và bật/tắt khối hiển thị rồi bấm Lưu. Các phần nâng cao đã gập gọn để không rối mắt.
          </p>
        </div>
        <Link
          href="/admin/settings"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:border-[#1447E6] hover:text-[#1447E6]"
        >
          <Settings className="h-3.5 w-3.5 text-[#1447E6]" aria-hidden="true" />
          <span>Tên, Logo &amp; Ngân hàng</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      <AdminFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {(canTheme || canMusic) && (
        <div className="static z-20 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-sm sm:sticky sm:top-14">
          <div
            role="tablist"
            aria-label="Khu vực tùy biến giao diện"
            className="flex flex-wrap items-center gap-1"
          >
            {appearanceTabs.map((tab) => {
              const isSelected = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setActiveTab(tab.key)}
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
                    const idx = appearanceTabs.findIndex(
                      (item) => item.key === tab.key
                    );
                    if (idx < 0 || appearanceTabs.length === 0) return;
                    const nextIdx =
                      e.key === "Home"
                        ? 0
                        : e.key === "End"
                          ? appearanceTabs.length - 1
                          : e.key === "ArrowRight"
                            ? (idx + 1) % appearanceTabs.length
                            : (idx - 1 + appearanceTabs.length) %
                              appearanceTabs.length;
                    const nextTab = appearanceTabs[nextIdx];
                    if (!nextTab) return;
                    setActiveTab(nextTab.key);
                    const tabEls =
                      e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
                        '[role="tab"]'
                      );
                    tabEls?.[nextIdx]?.focus();
                  }}
                  className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition ${
                    isSelected
                      ? "bg-blue-50 text-[#1447E6] ring-1 ring-inset ring-[#1447E6]/35"
                      : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAppearanceDirty && canTheme && activeTab !== "music" && (
              <span className="rounded-full border border-amber-200 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-medium text-amber-800">
                Chưa lưu thay đổi
              </span>
            )}
            <a
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 font-medium text-slate-800 hover:border-blue-300"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Xem trang chủ</span>
            </a>
            {canTheme && activeTab !== "music" && (
              <button
                type="submit"
                form="appearance-settings-form"
                disabled={isPending}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent-solid,#1447E6)] px-3.5 font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{isPending ? "Đang lưu..." : "Lưu cấu hình"}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {canTheme && activeTab !== "music" && (
        <form
          id="appearance-settings-form"
          noValidate
          onSubmit={handleSaveAppearance}
          className="space-y-6"
        >
          {activeTab === "home" && (
            <div className="space-y-5">
              {heroContentSection}
              {homepageTogglesSection}
              <details className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 text-xs">
                <summary className="cursor-pointer font-bold text-slate-800 hover:text-[#1447E6]">
                  Tùy chọn nâng cao: Khối Trưng bày nổi bật (0–3 khối) &amp; Bảng màu cố định
                </summary>
                <div className="mt-4 space-y-5">
                  {characterMediaSection}
                  {themeColorsSection}
                </div>
              </details>
            </div>
          )}
          {activeTab === "alerts" && (
            <div className="space-y-5">
              {announcementBarsSection}
              {globalBroadcastSection}
            </div>
          )}
          {activeTab === "contact" && (
            <div className="space-y-5">
              {socialSupportSection}
              <details className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 text-xs">
                <summary className="cursor-pointer font-bold text-slate-800 hover:text-[#1447E6]">
                  Tùy chỉnh nâng cao: Tiêu đề từng mục, Menu Header riêng &amp; Băng rôn CTA cuối trang
                </summary>
                <div className="mt-4">{storefrontCopySection}</div>
              </details>
            </div>
          )}
        </form>
      )}

      {canMusic && (activeTab === "music" || !canTheme) && (
        <section
          id="music-tracks"
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2.5">
              <Music className="h-5 w-5 text-[#1447E6]" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Danh sách Nhạc phát Cửa hàng (Music Widget)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Tải tệp âm thanh MP3/OGG/WAV/WebM (&le; 15MB) lên bucket <span className="font-mono">music</span> hoặc dán link HTTPS để phát trên trình nghe nhạc góc màn hình.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setTrackForm({
                  title: "",
                  artist: "",
                  audio_url: "",
                  cover_url: "",
                  sort_order: String(tracks.length),
                  is_active: true,
                });
                setTrackModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid,#1447E6)] px-4 py-2 font-semibold text-white transition hover:brightness-110"
            >
              <Plus className="h-4 w-4" />
              <span>Thêm bài hát mới</span>
            </button>
          </div>

          {canTheme && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <label className="inline-flex items-center gap-2 font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={musicWidgetEnabled}
                  onChange={(e) => setMusicWidgetEnabled(e.target.checked)}
                />
                <span>Hiển thị Widget Trình phát nhạc nổi ở góc cửa hàng</span>
              </label>
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  setFeedback(null);
                  startTransition(async () => {
                    const res = await saveAppearanceSettingsAction({
                      theme,
                      announcement,
                      global_announcement: globalAnnouncement,
                      hero,
                      character_slots: slots,
                      homepage_sections: sections,
                      storefront_content: storefrontContent,
                      support,
                      faq_items: faqItems,
                      music_widget_enabled: musicWidgetEnabled,
                    });
                    setFeedback({
                      type: res.ok ? "success" : "error",
                      text: res.message,
                    });
                    if (res.ok) router.refresh();
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/15 px-3 py-1.5 font-semibold text-[#1447E6] hover:bg-violet-500/25 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Lưu trạng thái Widget</span>
              </button>
            </div>
          )}

          {tracks.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 py-10 text-center text-slate-500">
              Chưa có bài hát nào trong danh sách phát. Nhấn &ldquo;Thêm bài hát mới&rdquo; để tải nhạc lên.
            </div>
          ) : (
            <div className="space-y-2.5">
              {tracks.map((track, idx) => (
                <div
                  key={track.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {isSafeMediaPreviewUrl(track.cover_url) ? (
                      <Image
                        src={track.cover_url.trim()}
                        alt={track.title}
                        width={44}
                        height={44}
                        unoptimized
                        className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-[#1447E6]">
                        <Music className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-slate-500">
                          #{idx + 1}
                        </span>
                        <p className="truncate font-semibold text-slate-900">
                          {track.title}
                        </p>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] ${
                            track.is_active
                              ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700"
                              : "border-slate-500/35 bg-slate-500/10 text-slate-500"
                          }`}
                        >
                          {track.is_active ? "Đang bật" : "Tạm tắt"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {track.artist || "KetStore Audio"} · Thứ tự: {track.sort_order}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isSafeMediaPreviewUrl(track.audio_url) && (
                      <audio
                        controls
                        preload="none"
                        src={track.audio_url}
                        className="h-8 max-w-[220px]"
                      />
                    )}
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleToggleTrackActive(track)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-800 hover:border-slate-200"
                    >
                      {track.is_active ? "Tắt" : "Bật"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFeedback(null);
                        setTrackForm({
                          id: track.id,
                          title: track.title,
                          artist: track.artist,
                          audio_url: track.audio_url,
                          cover_url: track.cover_url ?? "",
                          sort_order: String(track.sort_order),
                          is_active: track.is_active,
                        });
                        setTrackModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-800 hover:border-slate-200"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Sửa</span>
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => setDeleteTrackTarget(track)}
                      aria-label={`Xóa bài hát ${track.title}`}
                      className="inline-flex items-center rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-red-700 dark:text-red-300 hover:bg-red-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <AdminDialog
        open={trackModalOpen}
        onClose={() => {
          setTrackModalOpen(false);
          setFeedback((prev) => (prev?.type === "error" ? null : prev));
        }}
        disableBackdropClose={isPending}
        maxWidthClassName="max-w-lg"
        title={trackForm.id ? "Chỉnh sửa bài hát" : "Thêm bài hát mới"}
      >
        <form onSubmit={handleSaveTrack} className="space-y-4 text-xs">
          {feedback?.type === "error" && (
            <AdminFeedbackBanner
              feedback={feedback}
              onDismiss={() => setFeedback(null)}
              inlineOnly
            />
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="block font-medium text-slate-800">
                Tên bài hát *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={trackForm.title}
                onChange={(e) =>
                  setTrackForm((p) => ({ ...p, title: e.target.value }))
                }
                placeholder="VD: Cyber Night Lo-Fi"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-medium text-slate-800">
                Nghệ sĩ / Nguồn
              </label>
              <input
                type="text"
                maxLength={120}
                value={trackForm.artist}
                onChange={(e) =>
                  setTrackForm((p) => ({ ...p, artist: e.target.value }))
                }
                placeholder="VD: KetStore Studio"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block font-medium text-slate-800">
                File nhạc hoặc đường dẫn âm thanh *
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-[11px] font-medium text-[#1447E6] hover:bg-violet-500/25">
                {uploadingTrackAudio ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>Tải tệp MP3/OGG/WAV (&le;15MB)</span>
                <input
                  type="file"
                  accept="audio/mpeg,audio/mp3,audio/ogg,audio/wav,audio/aac,audio/mp4,audio/webm"
                  disabled={uploadingTrackAudio}
                  onChange={(e) => {
                    void handleUploadTrackAudio(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                  className="hidden"
                />
              </label>
            </div>
            <input
              type="text"
              required
              value={trackForm.audio_url}
              onChange={(e) =>
                setTrackForm((p) => ({ ...p, audio_url: e.target.value }))
              }
              placeholder="https://.../tracks/ten-bai-hat.mp3"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block font-medium text-slate-800">
                Ảnh bìa bài hát (tùy chọn)
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-800 hover:border-slate-200">
                {uploadingTrackCover ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>Tải ảnh bìa</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  disabled={uploadingTrackCover}
                  onChange={(e) => {
                    void handleUploadTrackCover(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                  className="hidden"
                />
              </label>
            </div>
            <input
              type="text"
              value={trackForm.cover_url}
              onChange={(e) =>
                setTrackForm((p) => ({ ...p, cover_url: e.target.value }))
              }
              placeholder="https://... (tùy chọn)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <label className="font-medium text-slate-800">Thứ tự phát:</label>
              <input
                type="number"
                min={0}
                max={100000}
                value={trackForm.sort_order}
                onChange={(e) =>
                  setTrackForm((p) => ({ ...p, sort_order: e.target.value }))
                }
                className="w-24 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-slate-900"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-slate-800">
              <input
                type="checkbox"
                checked={trackForm.is_active}
                onChange={(e) =>
                  setTrackForm((p) => ({ ...p, is_active: e.target.checked }))
                }
              />
              <span>Kích hoạt phát ngay</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={() => {
                setTrackModalOpen(false);
                setFeedback((prev) => (prev?.type === "error" ? null : prev));
              }}
              className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isPending || uploadingTrackAudio || uploadingTrackCover}
              className="rounded-xl bg-[var(--accent-solid,#1447E6)] px-5 py-2 font-semibold text-white hover:brightness-110 disabled:opacity-50"
            >
              {isPending ? "Đang lưu..." : "Lưu bài hát"}
            </button>
          </div>
        </form>
      </AdminDialog>

      <AdminConfirmDialog
        open={Boolean(deleteTrackTarget)}
        onClose={() => {
          setDeleteTrackTarget(null);
          setFeedback((prev) => (prev?.type === "error" ? null : prev));
        }}
        onConfirm={handleConfirmDeleteTrack}
        title="Xóa bài hát khỏi danh sách phát"
        feedback={feedback?.type === "error" ? feedback : null}
        onDismissFeedback={() => setFeedback(null)}
        description={
          deleteTrackTarget ? (
            <p>
              Bạn có chắc chắn muốn xóa bài hát{" "}
              <strong className="text-slate-900">{deleteTrackTarget.title}</strong>? Tệp âm thanh trên bucket <span className="font-mono">music</span> cũng sẽ được dọn sạch tự động.
            </p>
          ) : null
        }
        confirmLabel="Xóa bài hát"
        tone="danger"
        isPending={isPending}
      />

      {!canTheme && !canMusic && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-xs text-slate-600">
          Tài khoản nhân viên hiện chưa được cấp quyền tùy biến giao diện &amp; nội dung cửa hàng.
        </div>
      )}
    </div>
  );
}
