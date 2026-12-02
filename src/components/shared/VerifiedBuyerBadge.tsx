import { BadgeCheck } from "lucide-react";

export function VerifiedBuyerBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
      <BadgeCheck className="h-3 w-3 text-emerald-300" aria-hidden="true" />
      <span>Đã mua</span>
    </span>
  );
}
