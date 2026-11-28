"use client";

import {
  CheckCircle2,
  Loader2,
  Music,
  Palette,
  Pencil,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  deleteMusicTrackAction,
  saveAppearanceSettingsAction,
  upsertMusicTrackAction,
} from "@/app/admin/appearance/actions";
import { tryCreateClient } from "@/lib/supabase/client";
import type { MusicTrack } from "@/lib/supabase/types";
import {
  buildSafeStoragePath,
  validateHeroMediaFile,
  validateMusicAudioFile,
  validateProductImageFile,
} from "@/lib/validation/admin";
import type { SiteSettings } from "@/lib/validation/settings";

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
  const [uploadingAudio, setUploadingAudio] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Appearance state
  const [theme, setTheme] = useState(initialSettings.theme);
  const [hero, setHero] = useState(initialSettings.hero);
  const [slots, setSlots] = useState(initialSettings.character_slots);
  const [sections, setSections] = useState(initialSettings.homepage_sections);
  const [support, setSupport] = useState(initialSettings.support);
  const [musicWidgetEnabled, setMusicWidgetEnabled] = useState(
    initialSettings.music_widget_enabled
  );

  // Track modal state
  const [trackModalOpen, setTrackModalOpen] = useState(false);
  const [trackForm, setTrackForm] = useState<TrackFormState>(EMPTY_TRACK_FORM);

  const handleSaveAppearance = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await saveAppearanceSettingsAction({
        theme,
        hero,
        character_slots: slots,
        homepage_sections: sections,
        support,
        music_widget_enabled: musicWidgetEnabled,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  const handleUploadSlotMedia = async (
    slotKey: SlotKey,
    file: File | undefined
  ) => {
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
      const storagePath = buildSafeStoragePath(`hero/${slotKey}`, file.name);
      const { error } = await supabase.storage
        .from("public-media")
        .upload(storagePath, file, {
          contentType: validation.contentType,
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
  };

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
      const storagePath = buildSafeStoragePath("music-covers", file.name);
      const { error } = await supabase.storage
        .from("public-media")
        .upload(storagePath, file, {
          contentType: validation.contentType,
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

  const handleDeleteTrack = (track: MusicTrack) => {
    if (!window.confirm(`Xóa bài hát "${track.title}"?`)) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteMusicTrackAction(track.id);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-[#F8FAFC]">
          Tùy biến Giao diện, Hero &amp; Nhạc nền
        </h1>
        <p className="text-xs text-slate-400">
          Chỉnh màu CSS theme, nội dung Hero, 3 slot nhân vật Gojo/Sukuna/Leon, hỗ trợ và danh sách nhạc nền.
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
        <form onSubmit={handleSaveAppearance} className="space-y-6">
          {/* Theme Colors */}
          <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0F0B1A] p-5 sm:p-6">
            <div className="flex items-center gap-2 border-b border-white/10 pb-3">
              <Palette className="h-5 w-5 text-[#A855F7]" />
              <h2 className="text-base font-bold text-[#F8FAFC]">
                Bảng màu Theme (Hex #RRGGBB)
              </h2>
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
                          : "#A855F7"
                      }
                      onChange={(e) =>
                        setTheme((prev) => ({
                          ...prev,
                          [key]: e.target.value.toUpperCase(),
                        }))
                      }
                      className="h-9 w-12 cursor-pointer rounded-lg border border-white/10 bg-[#06060A]"
                    />
                    <input
                      type="text"
                      required
                      value={theme[key]}
                      onChange={(e) =>
                        setTheme((prev) => ({ ...prev, [key]: e.target.value }))
                      }
                      className="flex-1 rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 font-mono text-[#F8FAFC]"
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Hero Section */}
          <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0F0B1A] p-5 sm:p-6 text-xs">
            <h2 className="border-b border-white/10 pb-3 text-base font-bold text-[#F8FAFC]">
              Nội dung Hero &amp; Nút hành động (CTA)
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
                  className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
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
                  className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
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
                className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-white/10 bg-[#06060A] p-3">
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
                  className="w-full rounded-xl border border-white/10 bg-[#0F0B1A] px-3 py-2 text-[#F8FAFC]"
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
                  className="w-full rounded-xl border border-white/10 bg-[#0F0B1A] px-3 py-2 font-mono text-[#F8FAFC]"
                />
              </div>
              <div className="space-y-2 rounded-xl border border-white/10 bg-[#06060A] p-3">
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
                  className="w-full rounded-xl border border-white/10 bg-[#0F0B1A] px-3 py-2 text-[#F8FAFC]"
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
                  className="w-full rounded-xl border border-white/10 bg-[#0F0B1A] px-3 py-2 font-mono text-[#F8FAFC]"
                />
              </div>
            </div>
          </section>

          {/* Character Slots */}
          <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0F0B1A] p-5 sm:p-6 text-xs">
            <h2 className="border-b border-white/10 pb-3 text-base font-bold text-[#F8FAFC]">
              Character Slots (Gojo / Sukuna / Leon)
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
                    className="space-y-3 rounded-xl border border-white/10 bg-[#06060A] p-4"
                  >
                    <p className="font-mono text-sm font-bold uppercase text-[#c084fc]">
                      {slotKey}
                    </p>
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
                        className="w-full rounded-xl border border-white/10 bg-[#0F0B1A] px-3 py-2 text-[#F8FAFC]"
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
                        className="w-full rounded-xl border border-white/10 bg-[#0F0B1A] px-3 py-2 text-[#F8FAFC]"
                      >
                        <option value="fallback">fallback (Vector mặc định)</option>
                        <option value="image">image (Ảnh)</option>
                        <option value="video">video (MP4/WebM)</option>
                        <option value="lottie">lottie (JSON)</option>
                      </select>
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
                        className="w-full rounded-xl border border-white/10 bg-[#0F0B1A] px-3 py-2 font-mono text-[#F8FAFC]"
                      />
                    </div>
                    <label className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#A855F7]/40 bg-[#A855F7]/15 px-3 py-2 font-medium text-purple-200 hover:bg-[#A855F7]/25">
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
                  </div>
                );
              })}
            </div>
          </section>

          {/* Homepage Sections & Music Widget Toggle & Support */}
          <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0F0B1A] p-5 sm:p-6 text-xs">
            <h2 className="border-b border-white/10 pb-3 text-base font-bold text-[#F8FAFC]">
              Hiển thị Trang chủ, Widget nhạc &amp; Hỗ trợ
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
                  key: "show_how_it_works" as const,
                  label: "Hiện Quy trình 3 bước",
                },
                { key: "show_trust_bar" as const, label: "Hiện Thanh ưu điểm" },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#06060A] p-3 text-slate-200"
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

              <label className="flex items-center gap-2 rounded-xl border border-[#A855F7]/30 bg-[#A855F7]/10 p-3 font-medium text-purple-100">
                <input
                  type="checkbox"
                  checked={musicWidgetEnabled}
                  onChange={(e) => setMusicWidgetEnabled(e.target.checked)}
                />
                <span>Bật Widget phát nhạc ngoài Store</span>
              </label>
            </div>

            <div className="grid gap-4 pt-2 sm:grid-cols-3">
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
                  Discord URL
                </label>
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
                  className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
                  Telegram URL
                </label>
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
                  className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
                  Email hỗ trợ
                </label>
                <input
                  type="email"
                  value={support.email}
                  onChange={(e) =>
                    setSupport((prev) => ({ ...prev, email: e.target.value }))
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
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
                <span>{isPending ? "Đang lưu..." : "Lưu cấu hình giao diện"}</span>
              </button>
            </div>
          </section>
        </form>
      )}

      {/* Music Tracks CRUD */}
      {canMusic && (
        <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0F0B1A] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <Music className="h-5 w-5 text-[#3B82F6]" />
              <div>
                <h2 className="text-base font-bold text-[#F8FAFC]">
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
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#A855F7] to-[#3B82F6] px-3.5 py-2 text-xs font-semibold text-white"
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
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#06060A] p-3.5 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#F8FAFC]">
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
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#0F0B1A] px-2.5 py-1.5 text-slate-200 hover:border-white/25"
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
      )}

      {/* Music Track Modal */}
      {trackModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Biểu mẫu bài hát"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#0F0B1A] p-6">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-base font-bold text-[#F8FAFC]">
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
                    className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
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
                    className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
                  />
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-white/10 bg-[#06060A] p-3">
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
                    className="min-w-[180px] flex-1 rounded-xl border border-white/10 bg-[#0F0B1A] px-3 py-2 font-mono text-[#F8FAFC]"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#A855F7]/40 bg-[#A855F7]/15 px-3 py-2 font-medium text-purple-200">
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

              <div className="space-y-2 rounded-xl border border-white/10 bg-[#06060A] p-3">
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
                    className="min-w-[180px] flex-1 rounded-xl border border-white/10 bg-[#0F0B1A] px-3 py-2 font-mono text-[#F8FAFC]"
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
                    className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 font-mono text-[#F8FAFC]"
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
                  className="rounded-xl bg-gradient-to-r from-[#A855F7] to-[#3B82F6] px-4 py-2 font-semibold text-white disabled:opacity-50"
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
