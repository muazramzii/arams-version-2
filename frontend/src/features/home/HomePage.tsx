import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ButtonLink, textLink } from "../../components/Button";
import { Entries, Entry, Page, Section } from "../../components/Page";
import { Empty, LoadError, Loading, Notice } from "../../components/States";
import { statusLabel } from "../../components/Status";
import { Waited, Work } from "../../components/Work";
import { api } from "../../lib/api";
import { daysSince, daysUntil, formatDate, formatMomentDay, formatNumber, plural } from "../../lib/format";
import type { Envelope, HomeData, KpiAssignment, SubmissionStatus } from "../../types/api";
import { useAuth } from "../auth/AuthContext";

const PROGRESS: SubmissionStatus[] = ["APPROVED", "UNDER_REVIEW", "SUBMITTED", "REVISION_REQUESTED", "DRAFT"];

/** The heading is the answer to "what is waiting for me?". */
function headline({ mine, validation, oversight }: HomeData): string {
  const waiting = validation?.waiting.total ?? 0;
  const returned = mine?.revisions.total ?? 0;
  const uncovered = oversight?.units_without_tdpp.length ?? 0;
  const drafts = mine?.drafts.total ?? 0;

  if (waiting) return `${plural(waiting, "submission")} ${waiting === 1 ? "is" : "are"} waiting for your decision`;
  if (returned) return `${plural(returned, "record")} ${returned === 1 ? "was" : "were"} returned to you for changes`;
  if (uncovered) return `${plural(uncovered, "unit")} ${uncovered === 1 ? "has" : "have"} nobody to validate`;
  if (drafts) return `${plural(drafts, "draft")} ${drafts === 1 ? "has" : "have"} not been submitted`;
  return "Nothing is waiting for you";
}

export function HomePage() {
  const { user } = useAuth();
  const home = useQuery({ queryKey: ["home"], queryFn: () => api.get<Envelope<HomeData>>("/home") });

  if (!home.data) {
    return (
      <Page title="Home">
        {home.isError ? (
          <LoadError error={home.error} onRetry={() => home.refetch()} />
        ) : (
          <Loading label="Checking what is waiting for you" />
        )}
      </Page>
    );
  }

  const { mine, validation, oversight } = home.data.data;

  return (
    <Page
      title={headline(home.data.data)}
      tabTitle="Home"
      actions={
        mine && (
          <ButtonLink to="/research/new" variant={validation?.waiting.total || oversight ? "secondary" : "primary"}>
            Add a record
          </ButtonLink>
        )
      }
    >
      {validation && validation.waiting.total > 0 && (
        <Section
          title="Waiting for your decision"
          action={
            <Link to="/validation" className={textLink}>
              {validation.waiting.total > 1 ? `See all ${formatNumber(validation.waiting.total)}` : "Open validation"}
            </Link>
          }
        >
          <Entries>
            {validation.waiting.items.map((item) => (
              <Work
                key={item.id}
                margin={item.submitted_at && <Waited days={daysSince(item.submitted_at)} />}
                to={`/submissions/${item.id}`}
                title={item.title}
                author={item.author}
                type={item.type}
                status={item.status}
              />
            ))}
          </Entries>
        </Section>
      )}

      {oversight && <Oversight data={oversight} />}

      {mine && mine.revisions.total > 0 && (
        <Section title="Returned to you">
          <Entries>
            {mine.revisions.items.map((item) => (
              <Work
                key={item.id}
                margin={<span className="font-semibold text-alert">Returned</span>}
                to={`/submissions/${item.id}`}
                title={item.title}
                type={item.type}
              >
                {item.remarks && <p className="mt-2 max-w-prose">The reviewer wrote: “{item.remarks}”</p>}
              </Work>
            ))}
          </Entries>
        </Section>
      )}

      {mine && mine.drafts.total > 0 && (
        <Section
          title="Your drafts"
          note="A draft goes to nobody for review and does not count until you submit it."
          action={
            mine.drafts.total > mine.drafts.items.length && (
              <Link to="/research?status=DRAFT" className={textLink}>
                {mine.drafts.total > 1 ? `See all ${formatNumber(mine.drafts.total)}` : "Open drafts"}
              </Link>
            )
          }
        >
          <Entries>
            {mine.drafts.items.map((item) => (
              <Work
                key={item.id}
                margin="Draft"
                to={`/submissions/${item.id}`}
                title={item.title}
                type={item.type}
              />
            ))}
          </Entries>
        </Section>
      )}

      {user?.role !== "Admin" && <NextTargets />}

      {mine && (!oversight || Object.keys(mine.by_status).length > 0) && <OwnRecord mine={mine} />}
    </Page>
  );
}

function Oversight({ data }: { data: NonNullable<HomeData["oversight"]> }) {
  return (
    <Section
      title="Across the university"
      action={
        <Link to="/admin" className={textLink}>
          Manage units
        </Link>
      }
    >
      <Entries>
        {data.units_without_tdpp.map((unit) => (
          <Entry key={unit.id} margin={<span className="font-semibold text-alert">No TDPP</span>}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-2xl">
                <strong>
                  {unit.name} ({unit.code})
                </strong>{" "}
                has {plural(unit.people, "person", "people")} whose submissions nobody can validate.
              </p>
              <ButtonLink to={`/admin?appoint=${unit.id}`} size="sm">
                Appoint a TDPP
              </ButtonLink>
            </div>
          </Entry>
        ))}
        <Entry margin="Waiting">
          <p>
            {data.waiting === 0
              ? "No submission is waiting for a TDPP."
              : `${plural(data.waiting, "submission is", "submissions are")} waiting for a TDPP.`}
            {data.waiting_since && ` The oldest was sent on ${formatMomentDay(data.waiting_since)}.`}
          </p>
        </Entry>
        {data.undated > 0 && (
          <Entry margin="No date">
            <p>
              {plural(data.undated, "record has", "records have")} no date, so{" "}
              {data.undated === 1 ? "it" : "they"} cannot count toward a KPI period.{" "}
              <Link to="/research?view=all&needs_date=1" className={textLink}>
                Show {data.undated === 1 ? "it" : "them"}
              </Link>
            </p>
          </Entry>
        )}
      </Entries>
    </Section>
  );
}

function NextTargets() {
  const query = useQuery({
    queryKey: ["kpi", "assignments"],
    queryFn: () => api.get<Envelope<KpiAssignment[]>>("/kpi/assignments"),
  });

  const open = (query.data?.data ?? [])
    .filter((assignment) => assignment.status === "OPEN")
    .sort((a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"))
    .slice(0, 3);

  if (open.length === 0) return null;

  return (
    <Section
      title="Your next targets"
      action={
        <Link to="/kpi" className={textLink}>
          See all targets
        </Link>
      }
    >
      <Entries>
        {open.map((assignment) => {
          const left = assignment.deadline ? daysUntil(assignment.deadline) : null;

          return (
            <Entry
              key={assignment.id}
              margin={
                assignment.deadline ? (
                  <span className={left !== null && left <= 30 ? "font-semibold text-alert" : undefined}>
                    {formatDate(assignment.deadline)}
                  </span>
                ) : (
                  "No deadline"
                )
              }
            >
              <p>
                <strong>{assignment.target.measure.label}</strong>, {assignment.target.period.label}:{" "}
                <span className="tabular-nums">
                  {formatNumber(Number(assignment.progress[0]?.achieved_value ?? 0))} of{" "}
                  {formatNumber(Number(assignment.target.target_value))}
                </span>
              </p>
            </Entry>
          );
        })}
      </Entries>
    </Section>
  );
}

function OwnRecord({ mine }: { mine: NonNullable<HomeData["mine"]> }) {
  const shown = PROGRESS.filter((status) => mine.by_status[status]);

  return (
    <Section
      title="Your research so far"
      action={
        <Link to="/research" className={textLink}>
          Open your list
        </Link>
      }
    >
      {shown.length === 0 ? (
        <Empty
          title="You have not recorded any research yet"
          action={
            <ButtonLink to="/research/new" variant="primary">
              Add your first record
            </ButtonLink>
          }
        >
          Publications, grants, income, intellectual property and awards all go here. Your TDPP validates each one
          before it counts.
        </Empty>
      ) : (
        <dl className="flex flex-wrap gap-x-12 gap-y-4 pt-5">
          {shown.map((status) => (
            <div key={status} className="flex flex-col-reverse">
              <dt>
                <Link to={`/research?status=${status}`} className={textLink}>
                  {statusLabel(status)}
                </Link>
              </dt>
              <dd className="font-serif text-4xl font-semibold tabular-nums leading-tight">
                {formatNumber(mine.by_status[status] ?? 0)}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {mine.undated > 0 && (
        <div className="mt-6">
          <Notice
            action={
              <ButtonLink to="/research?needs_date=1" size="sm">
                Show {mine.undated === 1 ? "it" : "them"}
              </ButtonLink>
            }
          >
            {plural(mine.undated, "record has", "records have")} no date, so {mine.undated === 1 ? "it" : "they"} cannot
            count toward a KPI period.
          </Notice>
        </div>
      )}
    </Section>
  );
}
