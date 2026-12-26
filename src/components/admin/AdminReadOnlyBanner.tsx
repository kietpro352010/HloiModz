import { Eye, Lock } from "lucide-react";
import Link from "next/link";

interface AdminReadOnlyBannerProps {
  title?: string;
  description?: string;
  showApprovalsLink?: boolean;
}

export function AdminReadOnlyBanner({
  title = "Chế độ Chỉ xem (Quản trị viên)",
  description = "Mục thiết lập cứng của cửa hàng được khóa cho Chủ cửa hàng (Admin). Bạn có thể theo dõi đầy đủ thông tin nhưng không thể chỉnh sửa trực tiếp.",
  showApprovalsLink = false,
}: AdminReadOnlyBannerProps) {
  return (
    <div
      role="status"
      data-testid="staff-readonly-banner"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-300/60 bg-amber-100 text-amber-700 dark:border-amber-500/35 dark:bg-amber-500/20 dark:text-amber-300">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-semibold">
            <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{title}</span>
          </p>
          <p className="mt-0.5 leading-relaxed opacity-90">{description}</p>
        </div>
      </div>

      {showApprovalsLink && (
        <Link
          href="/admin/approvals"
          className="inline-flex min-h-8 shrink-0 items-center rounded-lg border border-amber-300 bg-white px-3 py-1 font-semibold text-amber-900 transition hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
        >
          Xem mục Kiểm duyệt →
        </Link>
      )}
    </div>
  );
}
