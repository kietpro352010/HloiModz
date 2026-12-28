import { BadgeCheck } from "lucide-react";

export function VerifiedBuyerBadge() {
  return (
    <span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full border border-emerald-200 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
      <BadgeCheck className="h-3 w-3 shrink-0 text-emerald-700" aria-hidden="true" />
      <span>Đã mua</span>
    </span>
  );
}
