"use client";

import {
  Bell,
  ChevronDown,
  ChevronUp,
  Edit3,
  Power,
  Save,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveDailyAnnouncementAction } from "@/app/admin/appearance/actions";
import type { GlobalAnnouncementSettings } from "@/lib/validation/settings";

const FREQUENCY_LABELS: Record<
  GlobalAnnouncementSettings["frequency"],
  string
> = {
  daily: "Mỗi ngày 1 lần (GMT+7)",
  once: "1 lần khi đổi nội dung",
  every_visit: "Mỗi phiên truy cập",
};

export function AdminDailyAnnouncementCard({
  initialAnnouncement,
}: {
  initialAnnouncement: GlobalAnnouncementSettings;
}) {
  const router = useRouter();
  const [form, setForm] = useState<GlobalAnnouncementSettings>(
    initialAnnouncement
  );
  const serializedInitial = JSON.stringify(initialAnnouncement);
  const [prevSerializedInitial, setPrevSerializedInitial] =
    useState(serializedInitial);
  if (prevSerializedInitial !== serializedInitial) {
    setPrevSerializedInitial(serializedInitial);
    setForm(initialAnnouncement);
  }
  const [expanded, setExpanded] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  function saveState(nextState: GlobalAnnouncementSettings) {
    setFeedback(null);
    startTransition(async () => {
      const res = await saveDailyAnnouncementAction(nextState);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setForm(nextState);
        router.refresh();
      }
    });
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    saveState(form);
  }

  return (
    <section
      aria-labelledby="admin-daily-announcement-heading"
      data-testid="admin-daily-announcement-card"
      className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#1447E6]/35 bg-[#1447E6]/15">
            <Bell className="h-5 w-5 text-[#1447E6]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="admin-daily-announcement-heading"
                className="text-sm font-bold text-slate-900 sm:text-base"
              >
                Thông báo hằng ngày (Popup toàn trang)
              </h2>
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                  form.enabled
                    ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "border-zinc-500/35 bg-zinc-500/15 text-slate-600"
                }`}
              >
                {form.enabled
                  ? `Đang bật · ${FREQUENCY_LABELS[form.frequency ?? "daily"]}`
                  : "Đang tắt"}
              </span>
            </div>
            <p className="mt-0.5 truncate text-xs text-slate-500">
              {form.title || "Thông báo hằng ngày"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isPending}
            onClick={() => saveState({ ...form, enabled: !form.enabled })}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
              form.enabled
                ? "border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300 hover:bg-amber-500/25"
                : "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25"
            }`}
          >
            <Power className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{form.enabled ? "Tắt nhanh" : "Bật ngay"}</span>
          </button>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:border-slate-200 hover:text-slate-900"
          >
            <Edit3 className="h-3.5 w-3.5 text-[#1447E6]" aria-hidden="true" />
            <span>{expanded ? "Thu gọn" : "Chỉnh sửa nội dung"}</span>
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`mt-3 rounded-xl border px-3.5 py-2 text-xs ${
            feedback.type === "error"
              ? "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
              : "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {expanded && (
        <form
          onSubmit={handleSubmit}
          className="mt-4 space-y-4 border-t border-slate-200 pt-4 text-xs"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <label
                htmlFor="daily-ann-frequency"
                className="block font-medium text-slate-800"
              >
                Tần suất hiển thị
              </label>
              <select
                id="daily-ann-frequency"
                disabled={isPending}
                value={form.frequency ?? "daily"}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    frequency: e.target
                      .value as GlobalAnnouncementSettings["frequency"],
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
              <label
                htmlFor="daily-ann-level"
                className="block font-medium text-slate-800"
              >
                Mức độ
              </label>
              <select
                id="daily-ann-level"
                disabled={isPending}
                value={form.level}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    level: e.target
                      .value as GlobalAnnouncementSettings["level"],
                  }))
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              >
                <option value="info">Thông tin hệ thống</option>
                <option value="promo">Ưu đãi &amp; Sự kiện</option>
                <option value="warning">Lưu ý quan trọng</option>
              </select>
            </div>

            <div className="flex items-end sm:col-span-2">
              <label className="flex min-h-9 w-full items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-800">
                <input
                  type="checkbox"
                  disabled={isPending}
                  checked={form.show_date_badge !== false}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      show_date_badge: e.target.checked,
                    }))
                  }
                />
                <span>Hiện huy hiệu &ldquo;Hôm nay · DD/MM/YYYY&rdquo;</span>
              </label>
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="daily-ann-title"
              className="block font-medium text-slate-800"
            >
              Tiêu đề Thông báo hằng ngày
            </label>
            <input
              id="daily-ann-title"
              type="text"
              maxLength={120}
              disabled={isPending}
              value={form.title}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, title: e.target.value }))
              }
              placeholder="VD: Thông báo hằng ngày"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="daily-ann-content"
              className="block font-medium text-slate-800"
            >
              Nội dung chi tiết (hỗ trợ Markdown)
            </label>
            <textarea
              id="daily-ann-content"
              rows={4}
              maxLength={5000}
              disabled={isPending}
              value={form.content_md}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, content_md: e.target.value }))
              }
              placeholder="- Giờ trực 08:00–23:00...&#10;- Khuyến mãi hôm nay..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="daily-ann-cta-label"
                className="block font-medium text-slate-800"
              >
                Nhãn nút bấm (tùy chọn)
              </label>
              <input
                id="daily-ann-cta-label"
                type="text"
                maxLength={60}
                disabled={isPending}
                value={form.cta_label}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, cta_label: e.target.value }))
                }
                placeholder="VD: Khám phá Cửa hàng"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="daily-ann-cta-href"
                className="block font-medium text-slate-800"
              >
                Đường dẫn nút bấm (tùy chọn)
              </label>
              <input
                id="daily-ann-cta-href"
                type="text"
                maxLength={500}
                disabled={isPending}
                value={form.cta_href}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, cta_href: e.target.value }))
                }
                placeholder="VD: /store hoặc https://..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#1447E6] px-4 py-2 font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>
                {isPending ? "Đang lưu..." : "Lưu Thông báo hằng ngày"}
              </span>
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
