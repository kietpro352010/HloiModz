import { Mail, Wrench } from "lucide-react";
import Link from "next/link";
import type { SiteSettings } from "@/lib/validation/settings";

interface MaintenanceViewProps {
  settings: SiteSettings;
}

export function MaintenanceView({ settings }: MaintenanceViewProps) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-dvh flex-col items-center justify-center bg-[var(--bg-primary)] px-6 py-16 text-center text-[var(--text-primary)] outline-none"
    >
      <div className="vault-card w-full max-w-lg space-y-6 rounded-2xl border border-[var(--accent-primary)]/25 bg-[var(--bg-secondary)] p-8 shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/15">
          <Wrench className="h-7 w-7 text-[var(--accent-primary)]" aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--accent-text)]">
            {settings.store_name} · Bảo trì hệ thống
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Hệ thống đang tạm bảo trì
          </h1>
          <p className="text-sm leading-relaxed text-slate-600">
            {settings.maintenance_message}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {settings.support.email && (
            <a
              href={`mailto:${settings.support.email}`}
              className="vault-surface inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-4 py-2 text-xs font-medium text-slate-800 transition hover:border-[var(--accent-primary)]/50 hover:text-slate-900"
            >
              <Mail className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>{settings.support.email}</span>
            </a>
          )}
          <Link
            href="/login"
            className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 bg-slate-100/80 px-4 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100/80 hover:text-slate-900"
          >
            Đăng nhập quản trị
          </Link>
        </div>
      </div>
    </main>
  );
}
