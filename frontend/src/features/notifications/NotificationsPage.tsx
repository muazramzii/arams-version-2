import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Button } from "../../components/Button";
import { Entries, Entry, Page } from "../../components/Page";
import { Pager, useListParams } from "../../components/Pager";
import { Empty, Loaded } from "../../components/States";
import { api } from "../../lib/api";
import { formatDate, formatMomentDay, formatMomentTime, formatNumber, plural } from "../../lib/format";
import type { Notification, Paged } from "../../types/api";

/**
 * Written here from the type and its data, not stored as finished sentences,
 * so the wording can change or be translated without touching old rows.
 */
export function describe({ type, data }: Notification): { title: string; body?: string } {
  const text = (key: string) => (data[key] === null || data[key] === undefined ? "" : String(data[key]));
  const amount = (key: string) => formatNumber(Number(data[key] ?? 0));

  switch (type) {
    case "submission.received":
      return { title: `${text("author") || "A lecturer"} submitted a record for validation`, body: text("title") };
    case "submission.approved":
      return { title: "Your record was approved", body: text("title") };
    case "submission.rejected":
      return { title: "Your record was rejected", body: [text("title"), text("remarks")].filter(Boolean).join(": ") };
    case "submission.revision_requested":
      return { title: "Your record was returned for changes", body: [text("title"), text("remarks")].filter(Boolean).join(": ") };
    case "kpi.assigned":
      return {
        title: `You have a new target: ${text("measure")}, ${amount("target_value")}`,
        body: data.deadline ? `Due ${formatDate(text("deadline"))}` : undefined,
      };
    case "kpi.deadline_near": {
      const days = Number(data.days_left ?? 0);
      return {
        title: `${text("measure")} is due ${days === 0 ? "today" : `in ${plural(days, "day")}`}`,
        body: `You have reached ${amount("achieved")} of ${amount("target_value")}.`,
      };
    }
    case "kpi.milestone":
      return { title: `You met your target for ${text("measure")}`, body: `${amount("achieved")} of ${amount("target_value")}, ${text("period")}` };
    case "faculty.no_validator":
      return {
        title: `${text("faculty_code")} has no serving TDPP`,
        body: "Records submitted there cannot be validated until someone is appointed.",
      };
    default:
      return { title: "Something changed in ARAMS" };
  }
}

export function NotificationsPage() {
  const queryClient = useQueryClient();
  const { page, set } = useListParams();

  const query = useQuery({
    queryKey: ["notifications", "all", page],
    queryFn: () => api.get<Paged<Notification, { unread: number }>>("/notifications", { page }),
    placeholderData: keepPreviousData,
  });

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["notifications"] });
  const markAll = useMutation({ mutationFn: () => api.post("/notifications/read-all"), onSuccess: refresh });
  const markOne = useMutation({ mutationFn: (id: string) => api.post(`/notifications/${id}/read`), onSuccess: refresh });

  const unread = query.data?.meta.unread ?? 0;

  return (
    <Page
      title="Notifications"
      lead={query.data && (unread > 0 ? `${formatNumber(unread)} unread` : "You have read them all.")}
      actions={
        unread > 0 && (
          <Button onClick={() => markAll.mutate()} disabled={markAll.isPending}>
            Mark all as read
          </Button>
        )
      }
    >
      <Loaded query={query} loading="Loading notifications">
        {({ data: items, meta }) =>
          items.length === 0 ? (
            <Empty title="No notification yet">
              You will be told here when a record is decided, a target is set, or a deadline is near.
            </Empty>
          ) : (
            <div aria-busy={query.isPlaceholderData} className="border-t-2 border-brand">
              <Entries label="Notifications">
                {items.map((item) => {
                  const { title, body } = describe(item);
                  const isUnread = !item.read_at;

                  return (
                    <Entry
                      key={item.id}
                      margin={
                        <>
                          {formatMomentDay(item.created_at)}
                          <span className="md:block"> {formatMomentTime(item.created_at)}</span>
                        </>
                      }
                    >
                      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                        <div className="min-w-0 max-w-prose">
                          <p className={isUnread ? "font-semibold" : undefined}>
                            {isUnread && <span className="text-alert">Unread. </span>}
                            {item.action_url ? (
                              <Link
                                to={item.action_url}
                                onClick={() => isUnread && markOne.mutate(item.id)}
                                className="text-brand underline-offset-4 hover:underline"
                              >
                                {title}
                              </Link>
                            ) : (
                              title
                            )}
                          </p>
                          {body && <p className="mt-0.5 break-words text-ink-2">{body}</p>}
                        </div>
                        {isUnread && (
                          <Button
                            size="sm"
                            variant="quiet"
                            aria-label={`Mark as read: ${title}`}
                            onClick={() => markOne.mutate(item.id)}
                          >
                            Mark as read
                          </Button>
                        )}
                      </div>
                    </Entry>
                  );
                })}
              </Entries>
              <Pager meta={meta} onPage={(next) => set({ page: String(next) })} />
            </div>
          )
        }
      </Loaded>
    </Page>
  );
}
