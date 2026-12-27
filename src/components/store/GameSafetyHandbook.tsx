import { Gift, KeyRound, ShieldCheck, Swords } from "lucide-react";

const SAFETY_STEPS = [
  {
    step: "01",
    title: "Đặt Cày thuê",
    badge: "Không vào lúc đang cày",
    description:
      "Bật 2FA nhớ gửi mã dự phòng · Không đăng nhập game khi đơn đang chạy.",
    mobileHint: "Bật 2FA gửi mã dự phòng · Không vào game khi đang cày.",
    icon: Swords,
    accentClass:
      "border-blue-200 bg-blue-50 text-[var(--accent-primary)] dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300",
    topBarClass: "bg-[#1447E6] dark:bg-[#3B82F6]",
  },
  {
    step: "02",
    title: "Robux & Gift",
    badge: "Không cần mật khẩu",
    description:
      "Chỉ cần đúng Username Roblox — tuyệt đối không yêu cầu mật khẩu.",
    mobileHint: "Chỉ cần Username Roblox — không cần mật khẩu.",
    icon: Gift,
    accentClass:
      "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300",
    topBarClass: "bg-sky-500",
  },
  {
    step: "03",
    title: "Mua Acc Game",
    badge: "Đổi MK & bật 2FA",
    description:
      "Nhận TK | MK tự động ngay tại Đơn hàng — đổi mật khẩu & bật 2FA ngay.",
    mobileHint: "Nhận TK | MK < 1s — đổi mật khẩu & bật 2FA ngay.",
    icon: KeyRound,
    accentClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300",
    topBarClass: "bg-emerald-500",
  },
] as const;

export function GameSafetyHandbook() {
  return (
    <section
      aria-labelledby="game-safety-handbook-heading"
      data-testid="game-safety-handbook"
      className="mx-auto max-w-7xl px-3 py-3 sm:px-6 sm:py-8"
    >
      <div className="vault-card rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-6">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 sm:mb-5">
          <div className="min-w-0">
            <p className="hidden items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)] sm:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Giao dịch an toàn</span>
            </p>
            <h2
              id="game-safety-handbook-heading"
              className="text-sm font-bold tracking-tight text-slate-900 sm:mt-0.5 sm:text-xl"
            >
              3 lưu ý nhanh khi giao dịch
            </h2>
          </div>
          <span className="hidden rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 sm:inline-flex">
            Minh bạch · Bảo mật
          </span>
        </div>

        <div className="relative">
          <span
            aria-hidden="true"
            className="home-flow-dash pointer-events-none absolute top-[2.35rem] right-16 left-16 hidden h-[2px] sm:block"
          />
          <ol className="relative z-10 grid gap-2 sm:grid-cols-3 sm:gap-4">
          {SAFETY_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <li
                key={item.step}
                className="home-card-lift group relative flex items-start gap-2.5 overflow-hidden rounded-xl border border-slate-200/90 bg-slate-50 p-2.5 pt-3 dark:border-[#272D3D] dark:bg-[#111622] sm:flex-col sm:gap-3 sm:p-4 sm:pt-4.5"
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-x-0 top-0 h-[3px] ${item.topBarClass}`}
                />
                <div className="flex shrink-0 items-center justify-between gap-2 sm:w-full">
                  <span
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3 sm:h-9 sm:w-9 ${item.accentClass}`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="hidden rounded-full border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:border-[#272D3D] dark:bg-[#161B26] dark:text-slate-300 sm:inline-flex">
                    {item.badge}
                  </span>
                </div>

                <div className="min-w-0 flex-1 space-y-0.5 sm:space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[10px] font-bold text-[var(--accent-primary)]">
                      #{item.step}
                    </span>
                    <h3 className="text-xs font-bold text-slate-900 sm:text-sm">
                      {item.title}
                    </h3>
                  </div>
                  <p className="text-[11px] leading-snug text-slate-600 sm:hidden">
                    {item.mobileHint}
                  </p>
                  <p className="hidden text-xs leading-relaxed text-slate-600 sm:block">
                    {item.description}
                  </p>
                </div>
              </li>
            );
          })}
          </ol>
        </div>
      </div>
    </section>
  );
}
