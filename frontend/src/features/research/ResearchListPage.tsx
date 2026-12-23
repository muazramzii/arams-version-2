import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Button, ButtonLink } from "../../components/Button";
import { Checkbox, Field, Select } from "../../components/Form";
import { Entries, Page } from "../../components/Page";
import { Pager, SearchInput, useListParams } from "../../components/Pager";
import { Empty, Loaded } from "../../components/States";
import { STATUS_OPTIONS } from "../../components/Status";
import { Work } from "../../components/Work";
import { api } from "../../lib/api";
import { formatWorkDate, plural, TYPES } from "../../lib/format";
import type { Paged, ResearchRecord } from "../../types/api";
import { useAuth } from "../auth/AuthContext";

export function ResearchListPage() {
  const { user, can } = useAuth();
  const { get, page, set } = useListParams();

  const search = get("search");
  const type = get("type");
  const status = get("status");
  const needsDate = get("needs_date") === "1";
  const filtered = Boolean(search || type || status || needsDate);

  // A TDPP may also read their faculty's approved work, and an Admin everyone's.
  const mayWiden = user?.role === "Admin" || can.validate;
  const mine = !(mayWiden && get("view") === "all");
  const wideLabel = user?.role === "Admin" ? "Everyone" : "My faculty";

  const query = useQuery({
    queryKey: ["research-records", { search, type, status, needsDate, mine, page }],
    queryFn: () =>
      api.get<Paged<ResearchRecord>>("/research-records", {
        search,
        type,
        status,
        needs_date_backfill: needsDate || undefined,
        mine: mine ? 1 : undefined,
        page,
      }),
    placeholderData: keepPreviousData,
  });

  const clear = () => set({ search: null, type: null, status: null, needs_date: null });

  return (
    <Page
      title={mine ? "My research" : user?.role === "Admin" ? "All research" : "Research in my faculty"}
      lead={
        mine
          ? "Everything you have recorded, newest first. A record counts once your TDPP approves it."
          : undefined
      }
      actions={
        <ButtonLink to="/research/new" variant="primary">
          Add a record
        </ButtonLink>
      }
    >
      <div className="flex flex-col gap-6">
        {mayWiden && (
          <div role="group" aria-label="Whose research" className="flex gap-2">
            {[
              { label: "Mine", active: mine, view: null },
              { label: wideLabel, active: !mine, view: "all" },
            ].map((option) => (
              <Button
                key={option.label}
                aria-pressed={option.active}
                className={option.active ? "border-brand bg-brand-soft" : undefined}
                onClick={() => set({ view: option.view })}
              >
                {option.label}
              </Button>
            ))}
          </div>
        )}

        <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_14rem_14rem_auto]">
          <Field label={mine ? "Search by title" : "Search by title or author"} optional className="[&_label>span]:sr-only">
            <SearchInput value={search} onSearch={(value) => set({ search: value })} />
          </Field>
          <Field label="Type" optional className="[&_label>span]:sr-only">
            <Select value={type} onChange={(event) => set({ type: event.target.value })}>
              <option value="">All types</option>
              {TYPES.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.many}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Stage" optional className="[&_label>span]:sr-only">
            <Select value={status} onChange={(event) => set({ status: event.target.value })}>
              <option value="">Every stage</option>
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          <Checkbox
            label="Missing a date"
            className="md:min-h-11"
            checked={needsDate}
            onChange={(event) => set({ needs_date: event.target.checked ? "1" : null })}
          />
        </div>

        <Loaded query={query} loading="Loading the list">
          {({ data: records, meta }) =>
            records.length === 0 ? (
              filtered ? (
                <Empty title="No record matches those filters" action={<Button onClick={clear}>Clear the filters</Button>} />
              ) : mine ? (
                <Empty
                  title="You have not recorded any research yet"
                  action={
                    <ButtonLink to="/research/new" variant="primary">
                      Add your first record
                    </ButtonLink>
                  }
                >
                  Add a publication, grant, income, intellectual property or award. You can save it as a draft and finish
                  it later.
                </Empty>
              ) : (
                <Empty title="No approved research yet">Work appears here once a TDPP approves it.</Empty>
              )
            ) : (
              <div aria-busy={query.isPlaceholderData}>
                <p role="status" className="border-b-2 border-brand pb-2 text-ink-2">
                  {plural(meta.total, "record")}
                </p>
                <WorksByYear records={records} showAuthor={!mine} />
                <Pager meta={meta} onPage={(next) => set({ page: String(next) })} />
              </div>
            )
          }
        </Loaded>
      </div>
    </Page>
  );
}

/** The year hangs in the margin once, beside the first work it covers. */
function WorksByYear({ records, showAuthor }: { records: ResearchRecord[]; showAuthor: boolean }) {
  const yearOf = (record: ResearchRecord) =>
    formatWorkDate(record.effective_date, record.effective_date_precision)?.slice(-4) ?? null;

  return (
    <Entries label="Research records">
      {records.map((record, index) => {
        const year = yearOf(record);
        const repeated = index > 0 && yearOf(records[index - 1]) === year;
        const date = formatWorkDate(record.effective_date, record.effective_date_precision);

        return (
          <Work
            key={record.id}
            margin={
              year === null ? (
                <span className="font-semibold text-alert">No date</span>
              ) : (
                <span
                  className={
                    repeated
                      ? "md:sr-only"
                      : "font-serif text-xl font-semibold leading-snug text-ink md:text-2xl md:leading-none"
                  }
                >
                  {year}
                </span>
              )
            }
            to={record.submission ? `/submissions/${record.submission.id}` : undefined}
            title={record.display_title}
            author={showAuthor ? record.owner?.full_name : null}
            type={record.type}
            status={record.submission?.status}
          >
            {date && date.length > 4 && <p className="mt-1 text-ink-3">{date}</p>}
          </Work>
        );
      })}
    </Entries>
  );
}
