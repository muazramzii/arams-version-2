import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Button } from "../../components/Button";
import { Entries, Entry, Page } from "../../components/Page";
import { useListParams } from "../../components/Pager";
import { Empty, Loaded } from "../../components/States";
import { api } from "../../lib/api";
import { cn } from "../../lib/cn";
import { daysUntil, formatDate, plural } from "../../lib/format";
import type { Envelope, KpiAssignment } from "../../types/api";
import { useAuth } from "../auth/AuthContext";
import { FacultyTargets } from "./FacultyTargets";
import { Outcome, Progress } from "./Progress";

type Contribution = {
  research_record_id: number;
  title: string | null;
  counted_on: string | null;
  contributed_value: number;
};

export function KpiPage() {
  const { can } = useAuth();
  const { get, set } = useListParams();
  const faculty = can.validate && get("view") === "faculty";

  return (
    <Page
      title={faculty ? "Targets in my faculty" : "My KPI targets"}
      tabTitle="KPI"
      lead={
        faculty
          ? "Choose one or more researchers, then set the same target for all of them."
          : "Approved work counts by its own date, not by the day it was approved."
      }
    >
      <div className="flex flex-col gap-6">
        {can.validate && (
          <div role="group" aria-label="Whose targets" className="flex gap-2">
            {[
              { label: "Mine", active: !faculty, view: null },
              { label: "My faculty", active: faculty, view: "faculty" },
            ].map((option) => (
              <Button
                key={option.label}
                aria-pressed={option.active}
                className={option.active ? "border-brand bg-brand-soft" : undefined}
                onClick={() => set({ view: option.view, search: null })}
              >
                {option.label}
              </Button>
            ))}
          </div>
        )}
        {faculty ? <FacultyTargets /> : <MyTargets />}
      </div>
    </Page>
  );
}

function MyTargets() {
  const query = useQuery({
    queryKey: ["kpi", "assignments"],
    queryFn: () => api.get<Envelope<KpiAssignment[]>>("/kpi/assignments"),
  });

  return (
    <Loaded query={query} loading="Loading your targets">
      {({ data }) => {
        if (data.length === 0) {
          return (
            <Empty title="You have no KPI target">
              Your faculty's TDPP sets them. Approved work dated inside the period will count by itself.
            </Empty>
          );
        }

        // What can still be met comes first, the nearest deadline at the top.
        const order = [...data].sort(
          (a, b) =>
            Number(a.status !== "OPEN") - Number(b.status !== "OPEN") ||
            (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"),
        );
        const open = data.filter((assignment) => assignment.status === "OPEN").length;

        return (
          <div>
            <p className="border-b-2 border-brand pb-2 text-ink-2">
              {open > 0 ? `${plural(open, "target")} still open` : "No target is still open"}
            </p>
            <Entries label="KPI targets">
              {order.map((assignment) => (
                <Target key={assignment.id} assignment={assignment} />
              ))}
            </Entries>
          </div>
        );
      }}
    </Loaded>
  );
}

function Target({ assignment }: { assignment: KpiAssignment }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const { target, deadline, status } = assignment;
  const left = deadline ? daysUntil(deadline) : null;
  const urgent = status === "OPEN" && left !== null && left <= 30;

  return (
    <Entry
      margin={
        deadline ? (
          <span className={cn(urgent && "font-semibold text-alert")}>
            <span className="sr-only">Due </span>
            {formatDate(deadline)}
            {status === "OPEN" && left !== null && (
              <span className="block">{left < 0 ? "Overdue" : left === 0 ? "Due today" : `${plural(left, "day")} left`}</span>
            )}
          </span>
        ) : (
          "No deadline"
        )
      }
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="font-serif text-xl font-semibold leading-snug">{target.measure.label}</h2>
        <Outcome status={status} />
      </div>
      <p className="text-ink-2">
        {target.period.label}
        {target.description && `. ${target.description}`}
      </p>
      <Progress
        achieved={Number(assignment.progress[0]?.achieved_value ?? 0)}
        target={Number(target.target_value)}
        unit={target.measure.unit}
      />
      <Button
        variant="quiet"
        size="sm"
        className="-ml-3 mt-2"
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => setOpen((is) => !is)}
      >
        {open ? "Hide what counted" : "Show what counted"}
      </Button>
      <div id={panel}>{open && <Contributions assignmentId={assignment.id} />}</div>
    </Entry>
  );
}

/** A progress number nobody can check is only a claim. This is the evidence. */
function Contributions({ assignmentId }: { assignmentId: number }) {
  const query = useQuery({
    queryKey: ["kpi", "contributions", assignmentId],
    queryFn: () => api.get<Envelope<{ contributions: Contribution[] }>>(`/kpi/assignments/${assignmentId}/contributions`),
  });

  return (
    <Loaded query={query} loading="Finding the records">
      {({ data: { contributions } }) =>
        contributions.length === 0 ? (
          <p className="py-2 text-ink-2">
            Nothing has counted yet. A record counts once it is approved and its date falls inside the period.
          </p>
        ) : (
          <ul className="max-w-3xl">
            {contributions.map((contribution) => (
              <li key={contribution.research_record_id} className="flex justify-between gap-6 border-t border-rule py-2.5">
                <span className="font-serif font-semibold">
                  {contribution.title ?? `Record ${contribution.research_record_id}`}
                </span>
                {contribution.counted_on && (
                  <span className="shrink-0 tabular-nums text-ink-3">{formatDate(contribution.counted_on)}</span>
                )}
              </li>
            ))}
          </ul>
        )
      }
    </Loaded>
  );
}
