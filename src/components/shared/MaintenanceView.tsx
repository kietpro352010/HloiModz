import { Mail, Wrench } from "lucide-react";
import Link from "next/link";
import type { SiteSettings } from "@/lib/validation/settings";

interface MaintenanceViewProps {
  settings: SiteSettings;
}

export function MaintenanceView({ settings }: MaintenanceViewProps) {
  return (
    <main id="main-content" className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-primary,#09090B)] px-6 py-16 text-center text-[var(--text-primary,#FAFAFA)]">
      <div className="w-full max-w-lg space-y-6 rounded-2xl border border-[var(--accent-primary,#8B5CF6)]/25 bg-[var(--bg-secondary,#121217)] p-8 shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--accent-primary,#8B5CF6)]/30 bg-[var(--accent-primary,#8B5CF6)]/15">
          <Wrench className="h-7 w-7 text-[var(--accent-primary,#8B5CF6)]" />
        </div>

        <div className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--accent-primary,#8B5CF6)]">
            {settings.store_name} · Bảo trì hệ thống
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary,#FAFAFA)]">
            Hệ thống đang tạm bảo trì
          </h1>
          <p className="text-sm leading-relaxed text-zinc-300">
            {settings.maintenance_message}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {settings.support.email && (
            <a
              href={`mailto:${settings.support.email}`}
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[var(--bg-primary,#09090B)] px-4 py-2 text-xs font-medium text-zinc-200 transition hover:border-[var(--accent-primary,#8B5CF6)]/50"
            >
              <Mail className="h-3.5 w-3.5 text-[var(--accent-primary,#8B5CF6)]" />
              <span>{settings.support.email}</span>
            </a>
          )}
          <Link
            href="/login"
            className="inline-flex items-center rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/10"
          >
            Đăng nhập quản trị
          </Link>
        </div>
      </div>
    </main>
  );
}
