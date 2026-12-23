import { formatNumber, formatRinggit } from "../../lib/format";
import type { KpiAssignment } from "../../types/api";

const OUTCOME: Record<KpiAssignment["status"], { label: string; tone: string }> = {
  OPEN: { label: "In progress", tone: "text-ink-2" },
  MET: { label: "Met", tone: "text-brand" },
  MET_LATE: { label: "Met after the deadline", tone: "text-brand" },
  MISSED: { label: "Missed", tone: "text-alert" },
  CANCELLED: { label: "Cancelled", tone: "text-ink-3" },
};

export function Outcome({ status }: { status: KpiAssignment["status"] }) {
  return <span className={`font-semibold ${OUTCOME[status].tone}`}>{OUTCOME[status].label}</span>;
}

export function Progress({ achieved, target, unit }: { achieved: number; target: number; unit?: string | null }) {
  const money = unit === "MYR" || unit === "RM";
  const share = target > 0 ? Math.min(achieved / target, 1) : 0;

  return (
    <div className="mt-2 flex max-w-xl items-center gap-4">
      <div aria-hidden="true" className="h-2 flex-1 bg-brand-soft">
        <div className="h-full bg-brand" style={{ width: `${share * 100}%` }} />
      </div>
      <span className="shrink-0 font-semibold tabular-nums">
        {money ? formatRinggit(achieved) : formatNumber(achieved)} of {money ? formatRinggit(target) : formatNumber(target)}
      </span>
    </div>
  );
}
