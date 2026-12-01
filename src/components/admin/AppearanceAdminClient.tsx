"use client";

import {
  AlertTriangle,
  Bell,
  CheckCircle2,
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
  Sparkles,
  Trash2,
  Type,
  Upload,
  X,
} from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import {
  deleteMusicTrackAction,
  saveAppearanceSettingsAction,
  upsertMusicTrackAction,
} from "@/app/admin/appearance/actions";
import { tryCreateClient } from "@/lib/supabase/client";
import type { MusicTrack } from "@/lib/supabase/types";
import { optimizeImageForUpload } from "@/lib/utils/client-image";
import {
  buildSafeStoragePath,
  validateHeroMediaFile,
  validateMusicAudioFile,
  validateProductImageFile,
} from "@/lib/validation/admin";
import {
  DEFAULT_STOREFRONT_CONTENT,
  HEX_COLOR_REGEX,
  type SiteSettings,
  type ThemeSettings,
} from "@/lib/validation/settings";

interface AppearanceAdminClientProps {
  initialSettings: SiteSettings;
  tracks: MusicTrack[];
  canTheme: boolean;
  canMusic: boolean;
}

type SlotKey = "gojo" | "sukuna" | "leon";

interface TrackFormState {
  id?: string;
  title: string;
  artist: string;
  audio_url: string;
  cover_url: string;
  sort_order: string;
  is_active: boolean;
}

const EMPTY_TRACK_FORM: TrackFormState = {
  title: "",
  artist: "",
  audio_url: "",
  cover_url: "",
  sort_order: "0",
  is_active: true,
};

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
    id: "quiet-dark",
    name: "Tối Tinh Gọn (Mặc định)",
    colors: {
      bg_primary: "#09090B",
      bg_secondary: "#121217",
      accent_primary: "#8B5CF6",
      accent_secondary: "#6366F1",
      text_primary: "#FAFAFA",
    },
  },
  {
    id: "neon-purple",
    name: "Tím Neon HLoi",
    colors: {
      bg_primary: "#06060A",
      bg_secondary: "#0F0B1A",
      accent_primary: "#A855F7",
      accent_secondary: "#3B82F6",
      text_primary: "#F8FAFC",
    },
  },
  {
    id: "crimson-seal",
    name: "Đỏ Huyết Ấn",
    colors: {
      bg_primary: "#0A0507",
      bg_secondary: "#190B10",
      accent_primary: "#EF4444",
      accent_secondary: "#F97316",
      text_primary: "#FFF1F2",
    },
  },
  {
    id: "tactical-blue",
    name: "Xanh Chiến Thuật",
    colors: {
      bg_primary: "#040914",
      bg_secondary: "#0B1528",
      accent_primary: "#06B6D4",
      accent_secondary: "#3B82F6",
      text_primary: "#F0F9FF",
    },
  },
  {
    id: "emerald-matrix",
    name: "Lục Bảo Matrix",
    colors: {
      bg_primary: "#040B08",
      bg_secondary: "#091912",
      accent_primary: "#10B981",
      accent_secondary: "#14B8A6",
      text_primary: "#ECFDF5",
    },
  },
  {
    id: "imperial-gold",
    name: "Vàng Hoàng Kim",
    colors: {
      bg_primary: "#090804",
      bg_secondary: "#181308",
      accent_primary: "#F59E0B",
      accent_secondary: "#EAB308",
      text_primary: "#FEFCE8",
    },
  },
];

function safePreviewHex(candidate: string, fallback: string): string {
  return HEX_COLOR_REGEX.test(candidate.trim()) ? candidate.trim() : fallback;
}

function isSafeMediaPreviewUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/")) return !trimmed.startsWith("//");
  try {
    return new URL(trimmed).protocol === "https:";
  } catch {
    return false;
  }
}

function isSafeHttpUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

const SLOT_KEYS: readonly SlotKey[] = ["gojo", "sukuna", "leon"];

export function AppearanceAdminClient({
  initialSettings,
  tracks,
  canTheme,
  canMusic,
}: AppearanceAdminClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [uploadingPosterSlot, setUploadingPosterSlot] = useState<string | null>(
    null
  );
  const [uploadingHeroBanner, setUploadingHeroBanner] = useState(false);
  const [uploadingAudio, setUploadingAudio] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Appearance state
  const [theme, setTheme] = useState(initialSettings.theme);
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
    initialSettings.music_widget_enabled
  );

  // Track modal state
  const [trackModalOpen, setTrackModalOpen] = useState(false);
  const [trackForm, setTrackForm] = useState<TrackFormState>(EMPTY_TRACK_FORM);

  type AppearanceTabKey = "theme" | "hero" | "alerts" | "content" | "music";
  const [activeTab, setActiveTab] = useState<AppearanceTabKey>(
    canTheme ? "theme" : "music"
  );

  useEffect(() => {
    if (typeof window === "undefined") return;

    const syncTabFromHash = () => {
      const hash = window.location.hash;
      if (!canTheme) {
        if (canMusic) setActiveTab("music");
        return;
      }
      if (hash === "#hero-content" || hash === "#character-media") {
        setActiveTab("hero");
      } else if (hash === "#announcement-bars" || hash === "#global-broadcast") {
        setActiveTab("alerts");
      } else if (
        hash === "#social-support" ||
        hash === "#faq-manager" ||
        hash === "#storefront-copy"
      ) {
        setActiveTab("content");
      } else if (hash === "#music-manager" && canMusic) {
        setActiveTab("music");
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
      if (res.ok) router.refresh();
    });
  };

  const handleUploadHeroBanner = useCallback(async (file: File | undefined) => {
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

    setUploadingHeroBanner(true);
    setFeedback(null);
    try {
      const optimized = await optimizeImageForUpload(file, "banner");
      const storagePath = buildSafeStoragePath(
        "hero/banner",
        optimized.file.name
      );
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
          text: `Tải ảnh Banner Hero thất bại: ${error.message}`,
        });
        return;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from("public-media").getPublicUrl(storagePath);

      setHero((prev) => ({
        ...prev,
        right_panel_mode: "custom_banner",
        banner_image_url: publicUrl,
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

      const supabase = tryCreateClient();
      if (!supabase) {
        setFeedback({
          type: "error",
          text: "Chưa cấu hình Supabase Storage trên trình duyệt.",
        });
        return;
      }

      setUploadingSlot(slotKey);
      setFeedback(null);
      try {
        const prepared =
          validation.detectedKind === "image"
            ? await optimizeImageForUpload(file, "banner")
            : { file, contentType: validation.contentType };
        const storagePath = buildSafeStoragePath(
          `hero/${slotKey}`,
          prepared.file.name
        );
        const { error } = await supabase.storage
          .from("public-media")
          .upload(storagePath, prepared.file, {
            contentType: prepared.contentType,
            cacheControl: "31536000",
            upsert: false,
          });

        if (error) {
          setFeedback({
            type: "error",
            text: `Tải media thất bại: ${error.message}`,
          });
          return;
        }

        const {
          data: { publicUrl },
        } = supabase.storage.from("public-media").getPublicUrl(storagePath);

        const detectedType =
          validation.detectedKind === "video"
            ? "video"
            : validation.detectedKind === "lottie"
              ? "lottie"
              : "image";

        setSlots((prev) => ({
          ...prev,
          [slotKey]: {
            ...prev[slotKey],
            media_url: publicUrl,
            media_type: detectedType,
          },
        }));
        setFeedback({
          type: "success",
          text: `Đã tải media cho slot ${slotKey} lên Storage (public-media). Nhớ bấm Lưu giao diện để áp dụng.`,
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

      const supabase = tryCreateClient();
      if (!supabase) {
        setFeedback({
          type: "error",
          text: "Chưa cấu hình Supabase Storage trên trình duyệt.",
        });
        return;
      }

      setUploadingPosterSlot(slotKey);
      setFeedback(null);
      try {
        const optimized = await optimizeImageForUpload(file, "banner");
        const storagePath = buildSafeStoragePath(
          `hero/${slotKey}/poster`,
          optimized.file.name
        );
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
            text: `Tải ảnh poster thất bại: ${error.message}`,
          });
          return;
        }

        const {
          data: { publicUrl },
        } = supabase.storage.from("public-media").getPublicUrl(storagePath);

        setSlots((prev) => ({
          ...prev,
          [slotKey]: {
            ...prev[slotKey],
            poster_url: publicUrl,
          },
        }));
        setFeedback({
          type: "success",
          text: `Đã tải ảnh poster dự phòng cho slot ${slotKey}. Nhớ bấm Lưu giao diện để áp dụng.`,
        });
      } finally {
        setUploadingPosterSlot(null);
      }
    },
    []
  );

  const handleUploadAudio = async (file: File | undefined) => {
    if (!file) return;
    const validation = validateMusicAudioFile(file);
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

    setUploadingAudio(true);
    setFeedback(null);
    try {
      const storagePath = buildSafeStoragePath("tracks", file.name);
      const { error } = await supabase.storage
        .from("music")
        .upload(storagePath, file, {
          contentType: validation.contentType,
          cacheControl: "31536000",
          upsert: false,
        });

      if (error) {
        setFeedback({
          type: "error",
          text: `Tải tệp nhạc thất bại: ${error.message}`,
        });
        return;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from("music").getPublicUrl(storagePath);

      setTrackForm((prev) => ({
        ...prev,
        audio_url: publicUrl,
      }));
      setFeedback({
        type: "success",
        text: "Đã tải tệp âm thanh lên bucket music thành công.",
      });
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleUploadTrackCover = async (file: File | undefined) => {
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

    setUploadingAudio(true);
    try {
      const optimized = await optimizeImageForUpload(file, "card");
      const storagePath = buildSafeStoragePath(
        "music-covers",
        optimized.file.name
      );
      const { error } = await supabase.storage
        .from("public-media")
        .upload(storagePath, optimized.file, {
          contentType: optimized.contentType,
          cacheControl: "31536000",
          upsert: false,
        });
      if (error) {
        setFeedback({ type: "error", text: error.message });
        return;
      }
      const {
        data: { publicUrl },
      } = supabase.storage.from("public-media").getPublicUrl(storagePath);
      setTrackForm((prev) => ({ ...prev, cover_url: publicUrl }));
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleSaveTrack = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);
    const sortOrder = Number.parseInt(trackForm.sort_order, 10);

    startTransition(async () => {
      const res = await upsertMusicTrackAction({
        id: trackForm.id,
        title: trackForm.title,
        artist: trackForm.artist,
        audio_url: trackForm.audio_url,
        cover_url: trackForm.cover_url || null,
        sort_order: Number.isFinite(sortOrder) ? sortOrder : 0,
        is_active: trackForm.is_active,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setTrackModalOpen(false);
        router.refresh();
      }
    });
  };

  const handleDeleteTrack = useCallback(
    (track: MusicTrack) => {
      if (!window.confirm(`Xóa bài hát "${track.title}"?`)) return;
      setFeedback(null);
      startTransition(async () => {
        const res = await deleteMusicTrackAction(track.id);
        setFeedback({ type: res.ok ? "success" : "error", text: res.message });
        if (res.ok) router.refresh();
      });
    },
    [router]
  );

  const themeColorsSection = useMemo(
    () => (
          <section
            id="theme-colors"
            className="scroll-mt-24 space-y-5 rounded-2xl border border-white/10 bg-[#121217] p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Palette className="h-5 w-5 text-[#8B5CF6]" />
                <h2 className="text-base font-bold text-[#FAFAFA]">
                  Bảng màu Theme (Hex #RRGGBB)
                </h2>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                <Sparkles className="h-3.5 w-3.5 text-[#8B5CF6]" />
                <span>Chọn nhanh Preset hoặc tinh chỉnh từng mã màu</span>
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <p className="font-medium text-slate-300">
                Theme Preset thương mại (1-click)
              </p>
              <div className="flex flex-wrap gap-2">
                {THEME_PRESETS.map((preset) => {
                  const isActive =
                    theme.bg_primary.toUpperCase() ===
                      preset.colors.bg_primary &&
                    theme.bg_secondary.toUpperCase() ===
                      preset.colors.bg_secondary &&
                    theme.accent_primary.toUpperCase() ===
                      preset.colors.accent_primary &&
                    theme.accent_secondary.toUpperCase() ===
                      preset.colors.accent_secondary;

                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setTheme({ ...preset.colors })}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 font-medium transition ${
                        isActive
                          ? "border-[#8B5CF6] bg-[#8B5CF6]/20 text-white"
                          : "border-white/10 bg-[#09090B] text-slate-200 hover:border-white/25"
                      }`}
                    >
                      <span className="inline-flex items-center -space-x-1">
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-white/25"
                          style={{ backgroundColor: preset.colors.bg_primary }}
                        />
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-white/25"
                          style={{
                            backgroundColor: preset.colors.accent_primary,
                          }}
                        />
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-white/25"
                          style={{
                            backgroundColor: preset.colors.accent_secondary,
                          }}
                        />
                      </span>
                      <span>{preset.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {THEME_COLOR_FIELDS.map(({ key, label }) => (
                <div key={key} className="space-y-1.5 text-xs">
                  <label className="block font-medium text-slate-200">
                    {label}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label={`Chọn màu ${label}`}
                      value={
                        /^#[0-9A-Fa-f]{6}$/.test(theme[key])
                          ? theme[key]
                          : "#8B5CF6"
                      }
                      onChange={(e) =>
                        setTheme((prev) => ({
                          ...prev,
                          [key]: e.target.value.toUpperCase(),
                        }))
                      }
                      className="h-9 w-12 cursor-pointer rounded-lg border border-white/10 bg-[#09090B]"
                    />
                    <input
                      type="text"
                      required
                      value={theme[key]}
                      onChange={(e) =>
                        setTheme((prev) => ({ ...prev, [key]: e.target.value }))
                      }
                      className="flex-1 rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Live Mini-Preview */}
            <div className="space-y-2 pt-1 text-xs">
              <div className="flex items-center gap-1.5 font-medium text-slate-300">
                <Eye className="h-3.5 w-3.5 text-[#8B5CF6]" />
                <span>Xem trước trực tiếp (Live Mini-Preview)</span>
              </div>
              <div
                data-testid="theme-live-preview"
                style={{
                  backgroundColor: safePreviewHex(theme.bg_primary, "#09090B"),
                  color: safePreviewHex(theme.text_primary, "#FAFAFA"),
                }}
                className="space-y-3 rounded-2xl border border-white/15 p-4 transition-colors"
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
                        "#8B5CF6"
                      )}55`,
                    }}
                    className="flex flex-wrap items-center gap-2 rounded-xl border px-3 py-1.5 text-[11px]"
                  >
                    <span
                      style={{
                        backgroundColor: safePreviewHex(
                          theme.accent_primary,
                          "#8B5CF6"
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
                      "#121217"
                    ),
                  }}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 p-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        style={{
                          backgroundColor: `${safePreviewHex(
                            theme.accent_secondary,
                            "#3B82F6"
                          )}28`,
                          color: safePreviewHex(
                            theme.accent_secondary,
                            "#3B82F6"
                          ),
                          borderColor: `${safePreviewHex(
                            theme.accent_secondary,
                            "#3B82F6"
                          )}66`,
                        }}
                        className="rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                      >
                        Còn 12 key
                      </span>
                      <span className="text-sm font-bold">
                        HLoi Mod Pro — 30 Ngày
                      </span>
                    </div>
                    <p
                      style={{
                        color: safePreviewHex(theme.accent_primary, "#8B5CF6"),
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
                        "#8B5CF6"
                      )}, ${safePreviewHex(theme.accent_secondary, "#3B82F6")})`,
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
            className="scroll-mt-24 space-y-4 rounded-2xl border border-white/10 bg-[#121217] p-5 sm:p-6 text-xs"
          >
            <div className="flex items-center gap-2 border-b border-white/10 pb-3">
              <Megaphone className="h-5 w-5 text-[#3B82F6]" />
              <h2 className="text-base font-bold text-[#FAFAFA]">
                Thanh thông báo đầu trang (Announcement)
              </h2>
            </div>

            <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#09090B] p-3 font-medium text-slate-200">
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
                <label className="block font-medium text-slate-200">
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
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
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
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block font-medium text-slate-200">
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
                placeholder="Nạp ví ZaloPay xác thực HMAC tức thì..."
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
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
            className="scroll-mt-6 space-y-4 rounded-2xl border border-white/10 bg-[#121217] p-5 sm:p-6 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Bell className="h-5 w-5 text-[#8B5CF6]" />
                <div>
                  <h2 className="text-base font-bold text-[#FAFAFA]">
                    Thông báo tổng toàn trang (Global Broadcast)
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Hiển thị hộp thông báo nổi bật trên toàn hệ thống cho tất cả
                    khách truy cập (có hỗ trợ Markdown &amp; nút CTA).
                  </p>
                </div>
              </div>
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#8B5CF6] hover:brightness-110 active:scale-[0.98] px-3.5 py-1.5 font-semibold text-white disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{isPending ? "Đang lưu..." : "Lưu thông báo"}</span>
              </button>
            </div>

            <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#09090B] p-3 font-medium text-slate-200">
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
              <span>Bật Thông báo tổng toàn trang</span>
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
                  Mức độ hiển thị
                </label>
                <select
                  value={globalAnnouncement.level}
                  onChange={(e) =>
                    setGlobalAnnouncement((prev) => ({
                      ...prev,
                      level: e.target.value as "info" | "promo" | "warning",
                    }))
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                >
                  <option value="info">info (Thông tin chung)</option>
                  <option value="promo">promo (Khuyến mãi / Sự kiện)</option>
                  <option value="warning">warning (Lưu ý / Cảnh báo)</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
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
                  placeholder="Thông báo từ Ban Quản Trị"
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block font-medium text-slate-200">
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
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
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
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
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
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                />
              </div>
            </div>

            {/* Live Preview */}
            <div
              className={`rounded-xl border p-3.5 ${
                globalAnnouncement.level === "warning"
                  ? "border-amber-500/35 bg-amber-500/10 text-amber-100"
                  : globalAnnouncement.level === "promo"
                    ? "border-[#8B5CF6]/40 bg-[#8B5CF6]/15 text-purple-100"
                    : "border-blue-500/35 bg-blue-500/10 text-blue-100"
              }`}
            >
              <div className="flex items-start gap-2.5">
                {globalAnnouncement.level === "warning" ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                ) : globalAnnouncement.level === "promo" ? (
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#c084fc]" />
                ) : (
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-300" />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold">
                      {globalAnnouncement.title || "Thông báo từ Ban Quản Trị"}
                    </p>
                    <span className="rounded-full border border-white/15 px-2 py-0.5 text-[10px]">
                      {globalAnnouncement.enabled ? "Đang bật" : "Đang tắt"}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap text-[11px] opacity-90">
                    {globalAnnouncement.content_md ||
                      "(Chưa nhập nội dung thông báo tổng)"}
                  </p>
                  {globalAnnouncement.cta_label && (
                    <span className="mt-1 inline-block rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-semibold">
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
            className="scroll-mt-24 space-y-4 rounded-2xl border border-white/10 bg-[#121217] p-5 sm:p-6 text-xs"
          >
            <h2 className="border-b border-white/10 pb-3 text-base font-bold text-[#FAFAFA]">
              Tiêu đề, Nội dung Hero &amp; Nút hành động (CTA)
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">Badge</label>
                <input
                  type="text"
                  required
                  value={hero.badge}
                  onChange={(e) =>
                    setHero((prev) => ({ ...prev, badge: e.target.value }))
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">Tiêu đề chính</label>
                <input
                  type="text"
                  required
                  value={hero.title}
                  onChange={(e) =>
                    setHero((prev) => ({ ...prev, title: e.target.value }))
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="block font-medium text-slate-200">Mô tả phụ</label>
              <textarea
                rows={2}
                required
                value={hero.subtitle}
                onChange={(e) =>
                  setHero((prev) => ({ ...prev, subtitle: e.target.value }))
                }
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-white/10 bg-[#09090B] p-3">
                <p className="font-semibold text-slate-200">CTA Chính</p>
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
                  placeholder="Nhãn nút"
                  className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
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
                  className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
                />
              </div>
              <div className="space-y-2 rounded-xl border border-white/10 bg-[#09090B] p-3">
                <p className="font-semibold text-slate-200">CTA Phụ</p>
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
                  placeholder="Nhãn nút"
                  className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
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
                  className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
                />
              </div>
            </div>

            {/* Hero Right Panel Mode & Custom Banner */}
            <div className="space-y-3 rounded-xl border border-white/10 bg-[#09090B] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-slate-200">
                  Khung bên phải Hero (right_panel_mode)
                </p>
                {Boolean(hero.banner_image_url) && (
                  <button
                    type="button"
                    onClick={() =>
                      setHero((prev) => ({ ...prev, banner_image_url: null }))
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-[11px] text-red-200 hover:bg-red-500/20"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Xóa ảnh banner</span>
                  </button>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-slate-300">Chế độ hiển thị</label>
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
                    className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
                  >
                    <option value="live_preview">
                      live_preview (Bảng minh họa quy trình 3 tab mặc định)
                    </option>
                    <option value="video_loop">
                      video_loop (Video Loop HyperFrames 3 bước tự động)
                    </option>
                    <option value="custom_banner">
                      custom_banner (Ảnh Banner quảng bá tùy chỉnh)
                    </option>
                    <option value="hidden">
                      hidden (Ẩn khung bên phải, mở rộng nội dung Hero)
                    </option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-slate-300">
                    Đường dẫn khi bấm Banner (tùy chọn)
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
                    className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-[120px_1fr] sm:items-center">
                <div className="relative flex h-20 w-full items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#121217]">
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
                      placeholder="https://... (Ảnh Banner Hero tỷ lệ 16:10)"
                      className="min-w-[180px] flex-1 rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 py-2 font-medium text-purple-200 hover:bg-[#8B5CF6]/25">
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
                    placeholder="Chú thích dưới Banner / Video Loop Hero (tùy chọn)"
                    className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-1.5 text-[#FAFAFA]"
                  />
                </div>
              </div>

              <div className="space-y-2.5 border-t border-white/10 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold text-zinc-300">
                    HyperFrames Video Loop Hero (chế độ video_loop &amp; nút xem nhanh)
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
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-2.5 py-1 text-[11px] font-medium text-violet-200 hover:bg-[var(--accent-primary)]/25"
                  >
                    <Film className="h-3.5 w-3.5" />
                    <span>Dùng Video Loop HyperFrames mặc định</span>
                  </button>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="block text-zinc-300">URL Video Loop (MP4/WebM)</label>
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
                      className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-1.5 font-mono text-[#FAFAFA]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-zinc-300">URL Poster Video Hero</label>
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
                      className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-1.5 font-mono text-[#FAFAFA]"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Hero Highlights Chips */}
            <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#09090B] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-slate-200">
                  Chip nổi bật dưới Hero ({hero.highlights.length}/4)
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
                  className="inline-flex items-center gap-1 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 py-1.5 font-medium text-purple-200 hover:bg-[#8B5CF6]/25 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm chip</span>
                </button>
              </div>
              {hero.highlights.length === 0 ? (
                <p className="text-[11px] text-slate-400">
                  Đã ẩn toàn bộ chip nổi bật. Bấm &ldquo;Thêm chip&rdquo; để hiển thị lại.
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
                        className="flex-1 rounded-xl border border-white/10 bg-[#121217] px-3 py-1.5 text-[#FAFAFA]"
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
                        className="rounded-xl border border-red-500/30 bg-red-500/10 p-1.5 text-red-300 hover:bg-red-500/20"
                        aria-label={`Xóa chip nổi bật ${idx + 1}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
    ),
    [hero, uploadingHeroBanner, handleUploadHeroBanner]
  );

  const characterMediaSection = useMemo(
    () => (
          <section
            id="character-media"
            className="scroll-mt-24 space-y-4 rounded-2xl border border-white/10 bg-[#121217] p-5 sm:p-6 text-xs"
          >
            <h2 className="border-b border-white/10 pb-3 text-base font-bold text-[#FAFAFA]">
              Ảnh &amp; Media Character Showcase (Gojo / Sukuna / Leon)
            </h2>
            <p className="text-slate-400">
              Hỗ trợ ảnh (&le; 5MB) hoặc video MP4/WebM &amp; Lottie JSON (&le; 15MB) tải lên bucket public-media.
            </p>
            <div className="grid gap-4 lg:grid-cols-3">
              {SLOT_KEYS.map((slotKey) => {
                const slot = slots[slotKey];
                return (
                  <div
                    key={slotKey}
                    className="space-y-3 rounded-xl border border-white/10 bg-[#09090B] p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-mono text-sm font-bold uppercase text-[#c084fc]">
                        {slotKey}
                      </p>
                      {(slot.media_type !== "fallback" ||
                        Boolean(slot.media_url) ||
                        Boolean(slot.poster_url)) && (
                        <button
                          type="button"
                          onClick={() =>
                            setSlots((prev) => ({
                              ...prev,
                              [slotKey]: {
                                ...prev[slotKey],
                                media_type: "fallback",
                                media_url: null,
                                poster_url: null,
                              },
                            }))
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#121217] px-2 py-1 text-[11px] text-slate-300 hover:border-white/25 hover:text-white"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Đặt về mặc định</span>
                        </button>
                      )}
                    </div>
                    {slot.media_type === "image" &&
                    isSafeMediaPreviewUrl(slot.media_url) ? (
                      <div className="relative h-28 w-full overflow-hidden rounded-xl border border-white/10 bg-[#121217]">
                        <Image
                          src={slot.media_url.trim()}
                          alt={`Xem trước ${slot.label}`}
                          fill
                          unoptimized
                          className="object-cover"
                        />
                      </div>
                    ) : (
                      <div className="flex h-16 items-center justify-center gap-2 rounded-xl border border-dashed border-white/10 bg-[#121217]/60 text-[11px] text-slate-400">
                        <ImageIcon className="h-4 w-4 text-slate-500" />
                        <span>
                          {slot.media_type === "fallback"
                            ? "Đang dùng vector mặc định"
                            : `Media loại ${slot.media_type}`}
                        </span>
                      </div>
                    )}
                    <div className="space-y-1">
                      <label className="block text-slate-300">Nhãn hiển thị</label>
                      <input
                        type="text"
                        required
                        value={slot.label}
                        onChange={(e) =>
                          setSlots((prev) => ({
                            ...prev,
                            [slotKey]: { ...prev[slotKey], label: e.target.value },
                          }))
                        }
                        className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-slate-300">
                        Mô tả phụ (subtitle)
                      </label>
                      <input
                        type="text"
                        maxLength={120}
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
                        placeholder="Để trống nếu dùng mô tả mặc định"
                        className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-slate-300">
                        Đường dẫn khi bấm thẻ (href)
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
                        placeholder="/store hoặc https://... (tùy chọn)"
                        className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-slate-300">Loại media</label>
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
                                | "lottie",
                            },
                          }))
                        }
                        className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
                      >
                        <option value="fallback">fallback (Vector / Loop mặc định)</option>
                        <option value="image">image (Ảnh)</option>
                        <option value="video">video (MP4/WebM)</option>
                        <option value="lottie">lottie (JSON)</option>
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
                        className="mt-1.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/12 px-2.5 py-1.5 text-[11px] font-medium text-violet-200 hover:bg-[var(--accent-primary)]/22"
                      >
                        <Film className="h-3.5 w-3.5" />
                        <span>Dùng Video Loop Studio ({slotKey})</span>
                      </button>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-slate-300">URL media</label>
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
                        className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
                      />
                    </div>
                    <label className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 py-2 font-medium text-purple-200 hover:bg-[#8B5CF6]/25">
                      {uploadingSlot === slotKey ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      <span>Tải tệp cho {slotKey}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,application/json"
                        className="hidden"
                        disabled={uploadingSlot === slotKey}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          void handleUploadSlotMedia(slotKey, f);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    <div className="space-y-1 pt-1 border-t border-white/10">
                      <label className="block text-slate-300">
                        Poster dự phòng (poster_url cho Video/Lottie)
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
                        className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
                      />
                    </div>
                    <label className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#121217] px-3 py-2 font-medium text-slate-200 hover:border-white/30">
                      {uploadingPosterSlot === slotKey ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      <span>Tải ảnh Poster dự phòng</span>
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
                  </div>
                );
              })}
            </div>
          </section>
    ),
    [
      slots,
      uploadingSlot,
      uploadingPosterSlot,
      handleUploadSlotMedia,
      handleUploadSlotPoster,
    ]
  );

  const socialSupportSection = useMemo(
    () => (
          <section
            id="social-support"
            className="scroll-mt-24 space-y-4 rounded-2xl border border-white/10 bg-[#121217] p-5 sm:p-6 text-xs"
          >
            <h2 className="border-b border-white/10 pb-3 text-base font-bold text-[#FAFAFA]">
              Hiển thị Trang chủ, Widget nhạc &amp; Zalo · TikTok · Discord
            </h2>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { key: "show_hero" as const, label: "Hiện khối Hero" },
                {
                  key: "show_character_showcase" as const,
                  label: "Hiện Character Showcase",
                },
                {
                  key: "show_featured_products" as const,
                  label: "Hiện Sản phẩm nổi bật",
                },
                {
                  key: "show_free_products" as const,
                  label: "Hiện Kho Key Miễn Phí",
                },
                {
                  key: "show_newest_products" as const,
                  label: "Hiện Sản phẩm mới nhất",
                },
                {
                  key: "show_how_it_works" as const,
                  label: "Hiện Quy trình 3 bước",
                },
                {
                  key: "show_recent_reviews" as const,
                  label: "Hiện Đánh giá gần đây",
                },
                {
                  key: "show_faq" as const,
                  label: "Hiện Câu hỏi thường gặp (FAQ)",
                },
                { key: "show_trust_bar" as const, label: "Hiện Thanh ưu điểm" },
                {
                  key: "show_bottom_cta" as const,
                  label: "Hiện Băng rôn CTA cuối trang",
                },
                {
                  key: "show_neon_particles" as const,
                  label: "Hiện hiệu ứng hạt Neon Hero",
                },
                {
                  key: "show_floating_social_dock" as const,
                  label: "Hiện nút nổi Discord · Zalo · TikTok",
                },
                {
                  key: "show_recent_sales_toast" as const,
                  label: "Hiện thông báo khách vừa mua (Social Proof)",
                },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#09090B] p-3 text-slate-200"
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

              <label className="flex items-center gap-2 rounded-xl border border-[#8B5CF6]/30 bg-[#8B5CF6]/10 p-3 font-medium text-purple-100">
                <input
                  type="checkbox"
                  checked={musicWidgetEnabled}
                  onChange={(e) => setMusicWidgetEnabled(e.target.checked)}
                />
                <span>Bật Widget phát nhạc ngoài Store</span>
              </label>
            </div>

            <div className="grid gap-4 pt-2 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <label className="font-medium text-slate-200">
                      Discord URL
                    </label>
                    <span className="rounded-full border border-[#5865F2]/40 bg-[#5865F2]/15 px-2 py-0.5 text-[10px] text-[#9EA8FF]">
                      Nút nổi góc phải
                    </span>
                  </div>
                  {isSafeHttpUrl(support.discord_url) && (
                    <a
                      href={support.discord_url.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9EA8FF] hover:underline"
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
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <label className="font-medium text-slate-200">
                      Zalo URL
                    </label>
                    <span className="rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] text-cyan-200">
                      Nút nổi góc phải
                    </span>
                  </div>
                  {isSafeHttpUrl(support.zalo_url) && (
                    <a
                      href={support.zalo_url.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-300 hover:underline"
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
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <label className="font-medium text-slate-200">
                      TikTok URL
                    </label>
                    <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] text-rose-200">
                      Nút nổi góc phải
                    </span>
                  </div>
                  {isSafeHttpUrl(support.tiktok_url) && (
                    <a
                      href={support.tiktok_url.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-300 hover:underline"
                    >
                      <ExternalLink className="h-3 w-3" />
                      <span>Mở thử</span>
                    </a>
                  )}
                </div>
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
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="block font-medium text-slate-200">
                    Telegram URL
                  </label>
                  {isSafeHttpUrl(support.telegram_url) && (
                    <a
                      href={support.telegram_url.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-300 hover:underline"
                    >
                      <ExternalLink className="h-3 w-3" />
                      <span>Mở thử</span>
                    </a>
                  )}
                </div>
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
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="block font-medium text-slate-200">
                    Facebook URL
                  </label>
                  {isSafeHttpUrl(support.facebook_url) && (
                    <a
                      href={support.facebook_url.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-300 hover:underline"
                    >
                      <ExternalLink className="h-3 w-3" />
                      <span>Mở thử</span>
                    </a>
                  )}
                </div>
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
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="block font-medium text-slate-200">
                    YouTube URL
                  </label>
                  {isSafeHttpUrl(support.youtube_url) && (
                    <a
                      href={support.youtube_url.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-300 hover:underline"
                    >
                      <ExternalLink className="h-3 w-3" />
                      <span>Mở thử</span>
                    </a>
                  )}
                </div>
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
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>
              <div className="space-y-1 sm:col-span-2 lg:col-span-3">
                <label className="block font-medium text-slate-200">
                  Email hỗ trợ
                </label>
                <input
                  type="email"
                  value={support.email}
                  onChange={(e) =>
                    setSupport((prev) => ({ ...prev, email: e.target.value }))
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
                  Giờ mở cửa hỗ trợ (UTC+7)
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
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
                  Giờ nghỉ hỗ trợ (UTC+7)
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
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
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
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block font-medium text-slate-200">
                Nội dung trang Hỗ trợ (Markdown)
              </label>
              <textarea
                rows={4}
                value={support.content_md}
                onChange={(e) =>
                  setSupport((prev) => ({ ...prev, content_md: e.target.value }))
                }
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
              />
            </div>

            {/* FAQ Manager */}
            <div
              id="faq-manager"
              className="scroll-mt-24 space-y-3 rounded-xl border border-white/10 bg-[#09090B] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <HelpCircle className="h-4 w-4 text-[#8B5CF6]" />
                  <div>
                    <h3 className="text-sm font-bold text-[#FAFAFA]">
                      Câu hỏi thường gặp (faq_items)
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Tối đa 20 câu hỏi hiển thị trên trang chủ.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={faqItems.length >= 20}
                  onClick={() =>
                    setFaqItems((prev) => [
                      ...prev,
                      { question: "", answer: "" },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 py-1.5 font-semibold text-purple-200 hover:bg-[#8B5CF6]/25 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm câu hỏi</span>
                </button>
              </div>

              {faqItems.length === 0 ? (
                <p className="py-3 text-center text-slate-400">
                  Chưa có câu hỏi FAQ nào. Bấm &ldquo;Thêm câu hỏi&rdquo; để tạo mới.
                </p>
              ) : (
                <div className="space-y-3">
                  {faqItems.map((item, idx) => (
                    <div
                      key={idx}
                      className="space-y-2 rounded-xl border border-white/10 bg-[#121217] p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#c084fc]">
                          FAQ #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setFaqItems((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-1 text-[11px] text-red-300 hover:bg-red-500/20"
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
                        className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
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
                        className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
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
                className="inline-flex items-center gap-2 rounded-xl bg-[#8B5CF6] hover:brightness-110 active:scale-[0.98] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>{isPending ? "Đang lưu..." : "Lưu cấu hình giao diện"}</span>
              </button>
            </div>
          </section>
    ),
    [sections, musicWidgetEnabled, support, faqItems, isPending]
  );

  const storefrontCopySection = useMemo(
    () => (
          <section
            id="storefront-copy"
            className="scroll-mt-24 space-y-5 rounded-2xl border border-white/10 bg-[#121217] p-5 sm:p-6 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Type className="h-5 w-5 text-[#8B5CF6]" />
                <div>
                  <h2 className="text-base font-bold text-[#FAFAFA]">
                    Tùy biến Toàn bộ Tiêu đề, Khối Ưu điểm, Quy trình, Cửa hàng &amp; Menu
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Thay đổi toàn bộ nội dung chữ hiển thị trên Trang chủ, Header Menu, trang Cửa hàng (/store) và Băng rôn CTA cuối trang.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStorefrontContent(DEFAULT_STOREFRONT_CONTENT)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#09090B] px-3 py-1.5 font-medium text-slate-200 hover:border-[#8B5CF6]/50 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Khôi phục văn bản mặc định</span>
              </button>
            </div>

            {/* Custom Header Navigation Links */}
            <div className="space-y-3 rounded-xl border border-white/10 bg-[#09090B] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#FAFAFA]">
                    Menu điều hướng Header tùy chỉnh (custom_nav_links)
                  </h3>
                  <p className="text-[11px] text-slate-400">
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
                  className="inline-flex items-center gap-1 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 py-1.5 font-semibold text-purple-200 hover:bg-[#8B5CF6]/25 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm liên kết Menu ({storefrontContent.custom_nav_links.length}/4)</span>
                </button>
              </div>
              {storefrontContent.custom_nav_links.length === 0 ? (
                <p className="text-[11px] text-slate-400">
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
                        className="rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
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
                        className="rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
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
                        className="inline-flex items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 p-2 text-red-300 hover:bg-red-500/20"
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
            <div className="space-y-3 rounded-xl border border-white/10 bg-[#09090B] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#FAFAFA]">
                    Thanh Ưu điểm Nền tảng (trust_items · {storefrontContent.trust_items.length}/4)
                  </h3>
                  <p className="text-[11px] text-slate-400">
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
                  className="inline-flex items-center gap-1 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 py-1.5 font-semibold text-purple-200 hover:bg-[#8B5CF6]/25 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm ưu điểm</span>
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {storefrontContent.trust_items.map((item, idx) => (
                  <div
                    key={idx}
                    className="space-y-2 rounded-xl border border-white/10 bg-[#121217] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[#c084fc]">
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
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[11px] text-red-300 hover:bg-red-500/20 disabled:opacity-40"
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
                      className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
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
                      className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Section Headings */}
            <div className="space-y-3 rounded-xl border border-white/10 bg-[#09090B] p-4">
              <h3 className="text-sm font-bold text-[#FAFAFA]">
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
                    required: true,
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
                    field: "free_eyebrow" as const,
                    label: "Nhãn trên Kho Key Free",
                    required: false,
                    max: 60,
                  },
                  {
                    field: "free_title" as const,
                    label: "Tiêu đề Kho Key Free",
                    required: true,
                    max: 120,
                  },
                  {
                    field: "free_subtitle" as const,
                    label: "Mô tả phụ Kho Key Free",
                    required: false,
                    max: 160,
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
                    <label className="block font-medium text-slate-300">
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
                      className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* How It Works Steps */}
            <div className="space-y-3 rounded-xl border border-white/10 bg-[#09090B] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#FAFAFA]">
                  Khối Quy trình mua &amp; nhận Key ({storefrontContent.how_it_works_steps.length}/4 bước)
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
                  className="inline-flex items-center gap-1 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 py-1.5 font-semibold text-purple-200 hover:bg-[#8B5CF6]/25 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm bước</span>
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-slate-300">Nhãn trên quy trình</label>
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
                    className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-slate-300">Tiêu đề khối quy trình</label>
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
                    className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {storefrontContent.how_it_works_steps.map((step, idx) => (
                  <div
                    key={idx}
                    className="space-y-2 rounded-xl border border-white/10 bg-[#121217] p-3"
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
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[11px] text-red-300 hover:bg-red-500/20 disabled:opacity-40"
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
                      className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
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
                      className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Bottom CTA Banner */}
            <div className="space-y-3 rounded-xl border border-white/10 bg-[#09090B] p-4">
              <h3 className="text-sm font-bold text-[#FAFAFA]">
                Băng rôn CTA cuối Trang chủ (bottom_cta)
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-slate-300">Nhãn nhỏ trên (eyebrow)</label>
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
                    className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-slate-300">Tiêu đề chính CTA cuối</label>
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
                    className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="block text-slate-300">Mô tả CTA cuối</label>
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
                  className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-2">
                  <label className="font-semibold text-slate-300">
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
                    className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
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
                    className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
                  />
                </div>
                <div className="grid gap-2">
                  <label className="font-semibold text-slate-300">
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
                    className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 text-[#FAFAFA]"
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
                    className="w-full rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-2 rounded-xl bg-[#8B5CF6] hover:brightness-110 active:scale-[0.98] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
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

  const musicManagerSection = useMemo(
    () => (
        <section
          id="music-manager"
          className="scroll-mt-24 space-y-4 rounded-2xl border border-white/10 bg-[#121217] p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <Music className="h-5 w-5 text-[#3B82F6]" />
              <div>
                <h2 className="text-base font-bold text-[#FAFAFA]">
                  Danh sách nhạc nền (music_tracks)
                </h2>
                <p className="text-xs text-slate-400">
                  Tải tệp âm thanh lên bucket music (&le; 20MB) và tự động làm mới cache tag music-tracks.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setTrackForm(EMPTY_TRACK_FORM);
                setTrackModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#8B5CF6] hover:brightness-110 active:scale-[0.98] px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-4 w-4" />
              <span>Thêm bài hát</span>
            </button>
          </div>

          {tracks.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">
              Chưa có bài hát nào.
            </p>
          ) : (
            <div className="space-y-2.5">
              {tracks.map((track) => (
                <div
                  key={track.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#09090B] p-3.5 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#FAFAFA]">
                        {track.title}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] ${
                          track.is_active
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                            : "border-slate-500/30 bg-slate-500/10 text-slate-400"
                        }`}
                      >
                        {track.is_active ? "Đang bật" : "Tắt"}
                      </span>
                    </div>
                    <p className="truncate font-mono text-[11px] text-slate-400">
                      {track.artist || "—"} · Thứ tự: {track.sort_order} ·{" "}
                      {track.audio_url || "(Chưa có audio URL)"}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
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
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#121217] px-2.5 py-1.5 text-slate-200 hover:border-white/25"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Sửa</span>
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleDeleteTrack(track)}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-red-300 hover:bg-red-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
    ),
    [tracks, isPending, handleDeleteTrack]
  );

  const appearanceTabs: { key: AppearanceTabKey; label: string }[] = [
    ...(canTheme
      ? ([
          { key: "theme", label: "1. Bảng màu & Preset" },
          { key: "hero", label: "2. Hero & Showcase" },
          { key: "alerts", label: "3. Thông báo & Chuông" },
          { key: "content", label: "4. Văn bản, MXH & FAQ" },
        ] satisfies { key: AppearanceTabKey; label: string }[])
      : []),
    ...(canMusic
      ? ([{ key: "music", label: canTheme ? "5. Nhạc nền" : "Nhạc nền" }] satisfies {
          key: AppearanceTabKey;
          label: string;
        }[])
      : []),
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#FAFAFA]">
          Tùy biến Giao diện, Nội dung &amp; Nhạc nền
        </h1>
        <p className="text-xs text-zinc-400">
          Chuyển từng tab để tinh chỉnh bảng màu, Hero, thông báo, văn bản cửa hàng, MXH/FAQ hoặc nhạc nền.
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

      {canTheme && (
        <form id="appearance-settings-form" onSubmit={handleSaveAppearance} className="space-y-6">
          {/* Sticky Tab Switcher & Save Bar */}
          <div className="sticky top-14 z-20 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#121217]/95 px-3.5 py-2.5 text-xs shadow-lg shadow-black/40 backdrop-blur-md">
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

            <div className="flex items-center gap-2">
              <a
                href="/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/[0.08] bg-[#09090B] px-3 font-medium text-zinc-200 hover:border-white/25"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Xem trang chủ</span>
              </a>
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#8B5CF6] px-3.5 font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{isPending ? "Đang lưu..." : "Lưu cấu hình"}</span>
              </button>
            </div>
          </div>

          {activeTab === "theme" && themeColorsSection}
          {activeTab === "hero" && (
            <div className="space-y-6">
              {heroContentSection}
              {characterMediaSection}
            </div>
          )}
          {activeTab === "alerts" && (
            <div className="space-y-6">
              {announcementBarsSection}
              {globalBroadcastSection}
            </div>
          )}
          {activeTab === "content" && (
            <div className="space-y-6">
              {storefrontCopySection}
              {socialSupportSection}
            </div>
          )}
        </form>
      )}

      {canMusic && (activeTab === "music" || !canTheme) && musicManagerSection}

      {/* Music Track Modal */}
      {trackModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Biểu mẫu bài hát"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#121217] p-6">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-base font-bold text-[#FAFAFA]">
                {trackForm.id ? "Cập nhật bài hát" : "Thêm bài hát mới"}
              </h2>
              <button
                type="button"
                onClick={() => setTrackModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTrack} className="space-y-4 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
                    Tên bài hát
                  </label>
                  <input
                    type="text"
                    required
                    value={trackForm.title}
                    onChange={(e) =>
                      setTrackForm((prev) => ({
                        ...prev,
                        title: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
                    Nghệ sĩ
                  </label>
                  <input
                    type="text"
                    value={trackForm.artist}
                    onChange={(e) =>
                      setTrackForm((prev) => ({
                        ...prev,
                        artist: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                  />
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-white/10 bg-[#09090B] p-3">
                <label className="block font-medium text-slate-200">
                  Audio URL (HTTPS hoặc tải lên bucket music &le; 20MB)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    required
                    value={trackForm.audio_url}
                    onChange={(e) =>
                      setTrackForm((prev) => ({
                        ...prev,
                        audio_url: e.target.value,
                      }))
                    }
                    placeholder="https://..."
                    className="min-w-[180px] flex-1 rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 py-2 font-medium text-purple-200">
                    {uploadingAudio ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    <span>Tải nhạc</span>
                    <input
                      type="file"
                      accept="audio/mpeg,audio/mp3,audio/wav,audio/ogg,audio/aac,audio/mp4,audio/webm"
                      className="hidden"
                      disabled={uploadingAudio}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        void handleUploadAudio(f);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-white/10 bg-[#09090B] p-3">
                <label className="block font-medium text-slate-200">
                  Cover URL (tùy chọn)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={trackForm.cover_url}
                    onChange={(e) =>
                      setTrackForm((prev) => ({
                        ...prev,
                        cover_url: e.target.value,
                      }))
                    }
                    placeholder="https://..."
                    className="min-w-[180px] flex-1 rounded-xl border border-white/10 bg-[#121217] px-3 py-2 font-mono text-[#FAFAFA]"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-white/10 px-3 py-2 text-slate-200">
                    <Upload className="h-3.5 w-3.5" />
                    <span>Ảnh bìa</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="hidden"
                      disabled={uploadingAudio}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        void handleUploadTrackCover(f);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
                    Thứ tự phát
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={trackForm.sort_order}
                    onChange={(e) =>
                      setTrackForm((prev) => ({
                        ...prev,
                        sort_order: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                  />
                </div>
                <label className="flex items-center gap-2 pt-5 text-slate-200">
                  <input
                    type="checkbox"
                    checked={trackForm.is_active}
                    onChange={(e) =>
                      setTrackForm((prev) => ({
                        ...prev,
                        is_active: e.target.checked,
                      }))
                    }
                  />
                  <span>Kích hoạt phát</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={() => setTrackModalOpen(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-slate-300"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isPending || uploadingAudio}
                  className="rounded-xl bg-[#8B5CF6] hover:brightness-110 active:scale-[0.98] px-4 py-2 font-semibold text-white disabled:opacity-50"
                >
                  {isPending ? "Đang lưu..." : "Lưu bài hát"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
