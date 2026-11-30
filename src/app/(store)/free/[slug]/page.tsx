import { createClient } from "@supabase/supabase-js";
import {
  ArrowLeft,
  Database as DatabaseIcon,
  Gift,
  KeyRound,
  Link2,
  ShieldCheck,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { z } from "zod";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { MarkdownContent } from "@/components/shared/MarkdownContent";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { FreeCodeCopyBox } from "@/components/store/FreeProductClaimBox";
import type { Database } from "@/lib/supabase/types";
import { getPublicSupabaseEnv } from "@/lib/supabase/url";

export const metadata: Metadata = {
  title: "Nhận Mã Miễn Phí",
  description: "Trang nhận mã miễn phí công khai, không cần đăng nhập.",
  robots: {
    index: false,
    follow: false,
  },
};

const freeDestinationSchema = z.object({
  found: z.boolean(),
  id: z.string().uuid().optional(),
  name: z.string().optional(),
  slug: z.string().optional(),
  product_mode: z.enum(["free_link", "free_direct"]).optional(),
  code: z.string().nullable().optional(),
  instruction: z.string().optional(),
  bypass_url: z.string().nullable().optional(),
});

function decodeSlugParam(rawSlug: string): string {
  try {
    return decodeURIComponent(rawSlug).trim();
  } catch {
    return rawSlug.trim();
  }
}

async function FreeDestinationContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug: rawSlug } = await paramsPromise;
  const slug = decodeSlugParam(rawSlug);

  const env = getPublicSupabaseEnv();

  if (!env) {
    return (
      <EmptyState
        icon={DatabaseIcon}
        title="Hệ thống đang bảo trì"
        description="Gói nhận mã miễn phí đang được cập nhật. Vui lòng quay lại sau ít phút."
        actionLabel="Về cửa hàng"
        actionHref="/store"
      />
    );
  }

  if (!slug) {
    return (
      <EmptyState
        icon={KeyRound}
        title="Liên kết nhận mã không hợp lệ"
        description="Không tìm thấy gói sản phẩm miễn phí bạn yêu cầu."
        actionLabel="Quay lại cửa hàng"
        actionHref="/store"
      />
    );
  }

  const publicSupabase = createClient<Database>(env.url, env.anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const { data, error } = await publicSupabase.rpc("get_free_destination_code", {
    p_slug: slug,
  });

  if (error) {
    return (
      <ErrorState
        title="Không thể tải mã miễn phí"
        message="Đã xảy ra lỗi khi truy vấn dữ liệu gói miễn phí. Vui lòng thử lại sau."
        showHomeLink
      />
    );
  }

  const parsed = freeDestinationSchema.safeParse(data);
  if (!parsed.success || !parsed.data.found) {
    return (
      <EmptyState
        icon={KeyRound}
        title="Không tìm thấy mã miễn phí"
        description="Gói mã này không tồn tại, đã tạm ngưng phát hành hoặc liên kết không đúng."
        actionLabel="Quay lại cửa hàng"
        actionHref="/store"
      />
    );
  }

  const item = parsed.data;
  const productSlug = item.slug || slug;
  const isBypassMode = item.product_mode === "free_link";
  const instructionText = item.instruction?.trim() ?? "";

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <Link
          href={`/store/${encodeURIComponent(productSlug)}`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-3 py-1.5 font-medium text-slate-200 transition-colors hover:border-white/25 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Quay lại chi tiết gói</span>
        </Link>

        <Link
          href="/store?mode=free"
          className="rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-3 py-1.5 font-medium text-slate-300 transition-colors hover:border-emerald-500/40 hover:text-white"
        >
          Xem thêm key miễn phí
        </Link>
      </div>

      <article className="space-y-6 rounded-2xl border border-emerald-500/30 bg-[var(--bg-secondary)] p-6 shadow-xl sm:p-8">
        <header className="space-y-3 border-b border-white/10 pb-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-200">
              {isBypassMode ? (
                <Link2 className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              ) : (
                <Gift className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              )}
              <span>
                {isBypassMode ? "Hoàn tất vượt link · Miễn phí" : "Nhận mã miễn phí"}
              </span>
            </span>

            <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-[var(--bg-primary)] px-2.5 py-1 text-[11px] font-medium text-slate-300">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span>Không cần đăng nhập · Không lưu lịch sử</span>
            </span>
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            {item.name || "Mã kích hoạt miễn phí"}
          </h1>
        </header>

        <FreeCodeCopyBox
          code={item.code}
          emptyMessage="Quản trị viên chưa cập nhật mã cho gói này. Vui lòng xem hướng dẫn bên dưới hoặc liên hệ hỗ trợ."
        />

        {instructionText && (
          <section
            aria-labelledby="free-instruction-heading"
            className="space-y-2 rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4"
          >
            <h2
              id="free-instruction-heading"
              className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-400"
            >
              Hướng dẫn sử dụng
            </h2>
            <MarkdownContent content={instructionText} />
          </section>
        )}
      </article>
    </div>
  );
}

export default function FreeDestinationPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Suspense fallback={<PageSectionSkeleton />}>
        <FreeDestinationContent paramsPromise={params} />
      </Suspense>
    </div>
  );
}
