import { formatNumber, plural } from "../lib/format";

/**
 * Both charts show one measure in one colour with every value written beside
 * its bar, so nothing depends on hovering or on telling colours apart.
 */

export function YearColumns({ points }: { points: { year: number; total: number }[] }) {
  const first = points[0].year;
  const last = points[points.length - 1].year;
  const totals = new Map(points.map((point) => [point.year, point.total]));
  // A year with nothing in it is a finding, so it keeps its place.
  const years = Array.from({ length: last - first + 1 }, (_, index) => first + index);
  const highest = Math.max(...points.map((point) => point.total));

  return (
    <div className="overflow-x-auto pt-6">
      <ol className="flex h-64 min-w-full items-stretch" style={{ width: `${years.length * 2.75}rem` }}>
        {years.map((year) => {
          const total = totals.get(year) ?? 0;

          return (
            <li key={year} className="flex min-w-0 max-w-20 flex-1 flex-col">
              <span className="sr-only">
                {year}: {plural(total, "record")}
              </span>
              <div aria-hidden="true" className="flex flex-1 flex-col justify-end border-b border-line text-center tabular-nums">
                <span className={total === highest ? "font-semibold" : "text-ink-2"}>{formatNumber(total)}</span>
                {total > 0 && (
                  <span className="mx-auto w-3/5 max-w-10 rounded-t-ctl bg-brand" style={{ height: `${(total / highest) * 85}%` }} />
                )}
              </div>
              <span aria-hidden="true" className="pt-1.5 text-center text-[0.9375rem] tabular-nums text-ink-3">
                {year}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function Bars({ rows }: { rows: { label: string; value: number }[] }) {
  const highest = Math.max(...rows.map((row) => row.value));

  return (
    <dl className="pt-4">
      {rows.map(({ label, value }) => (
        <div key={label} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-2 sm:grid-cols-[14rem_minmax(0,1fr)]">
          <dt>{label}</dt>
          <dd className="contents">
            <span className="flex items-center gap-3 max-sm:contents">
              <span
                aria-hidden="true"
                className="h-3.5 rounded-r-ctl bg-brand max-sm:order-last max-sm:col-span-2"
                style={{ width: `${(value / highest) * 85}%`, minWidth: 2 }}
              />
              <span className="font-semibold tabular-nums">{formatNumber(value)}</span>
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
