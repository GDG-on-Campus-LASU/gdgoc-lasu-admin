"use client";

/** Events as managed through the API's admin listing, including drafts. */
import { useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { useDeleteEvent, useEvents } from "../lib/api/hooks";
import type { GdgEvent } from "../lib/api/types";
import { accentFromColor, ACCENT_HEX } from "../lib/accents";
import Modal from "../components/Modal";
import {
  EmptyState,
  ErrorNotice,
  PageHeader,
  SkeletonRows,
} from "../components/ui";
import EventDialog from "./EventDialog";
import styles from "./page.module.css";

/** Dated events first and soonest first; undated programmes after them. */
type Timing = "upcoming" | "past" | "undated";

function timingOf(event: GdgEvent, today: string): Timing {
  if (!event.startDate) return "undated";
  // An event runs until its end date, so a multi-day event is still
  // "upcoming" on its middle days rather than dropping into the past.
  return (event.endDate ?? event.startDate) >= today ? "upcoming" : "past";
}

const TIMING_LABEL: Record<Timing, string> = {
  upcoming: "Upcoming",
  past: "Past",
  undated: "No date",
};

export default function EventsPage() {
  const query = useEvents();
  const remove = useDeleteEvent();

  const [editing, setEditing] = useState<GdgEvent | null>(null);
  const [deleting, setDeleting] = useState<GdgEvent | null>(null);
  const [filter, setFilter] = useState<Timing | "all">("all");

  /** Local today, as an ISO day, to compare against stored ISO days. */
  const today = useMemo(() => {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${now.getFullYear()}-${month}-${day}`;
  }, []);

  /**
   * Memoised because `?? []` would be a fresh array on every render, and both
   * derivations below take it as a dependency — they would recompute each
   * time even when nothing changed.
   */
  const events = useMemo(() => query.data ?? [], [query.data]);

  const counts = useMemo(() => {
    const tally: Record<Timing, number> = { upcoming: 0, past: 0, undated: 0 };
    for (const event of events) tally[timingOf(event, today)] += 1;
    return tally;
  }, [events, today]);

  const shown = useMemo(
    () =>
      filter === "all"
        ? events
        : events.filter((e) => timingOf(e, today) === filter),
    [events, filter, today],
  );

  return (
    <>
      <PageHeader
        eyebrow="Events"
        title="What we are running"
        lede="Every event the public site lists, in the order it lists them. Saving one rebuilds the events page and the home calendar."
        actions={
          <Link href="/events/new" className="btn btn-dark">
            <Plus size={14} aria-hidden="true" />
            Add event
          </Link>
        }
      />

      <div className={styles.filters}>
        <label className={styles.inlineField}>
          <span className="label">Showing</span>
          <select
            className="select"
            value={filter}
            onChange={(event) =>
              setFilter(event.target.value as Timing | "all")
            }
          >
            <option value="all">All events ({events.length})</option>
            <option value="upcoming">Upcoming ({counts.upcoming})</option>
            <option value="past">Past ({counts.past})</option>
            <option value="undated">No date ({counts.undated})</option>
          </select>
        </label>

        <div className="spacer" />

        <p className="hint">{query.data ? `${shown.length} shown` : ""}</p>
      </div>

      {query.error && (
        <ErrorNotice error={query.error} onRetry={() => query.refetch()} />
      )}

      {!query.error && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Event</th>
                <th scope="col">When</th>
                <th scope="col">Where</th>
                <th scope="col">Accent</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>

            {query.isPending ? (
              <SkeletonRows rows={5} columns={5} />
            ) : (
              <tbody>
                {shown.map((event) => {
                  const timing = timingOf(event, today);
                  return (
                    <tr key={event.id}>
                      <td>
                        <div className={styles.eventCell}>
                          <span className={styles.eventTitle}>
                            {event.title}
                            {event.published === false && (
                              <span className="badge badge-pending">Draft</span>
                            )}
                          </span>
                          <span className="hint mono">{event.id}</span>
                          {event.label && (
                            <span className={styles.chip}>{event.label}</span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className={styles.whenCell}>
                          <span>{event.date}</span>
                          {event.startDate && (
                            <span className="hint mono">
                              {event.startDate}
                              {event.endDate &&
                              event.endDate !== event.startDate
                                ? ` → ${event.endDate}`
                                : ""}
                              {event.time ? ` · ${event.time}` : ""}
                            </span>
                          )}
                          <span
                            className={
                              timing === "past"
                                ? `${styles.timing} ${styles.past}`
                                : styles.timing
                            }
                          >
                            {TIMING_LABEL[timing]}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className={styles.whereCell}>
                          <span>{event.venue || "—"}</span>
                          {event.format && (
                            <span className="hint">{event.format}</span>
                          )}
                        </div>
                      </td>
                      <td>
                        <span
                          className={styles.accentDot}
                          style={{
                            backgroundColor:
                              ACCENT_HEX[accentFromColor(event.color)],
                          }}
                          title={accentFromColor(event.color)}
                        />
                      </td>
                      <td>
                        <div className="table-actions">
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setEditing(event)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-icon"
                            aria-label={`Delete ${event.title}`}
                            onClick={() => setDeleting(event)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            )}
          </table>

          {query.data && shown.length === 0 && (
            <EmptyState
              title={
                events.length === 0 ? "No events yet." : "Nothing in this view."
              }
              hint={
                events.length === 0
                  ? "Add one and it appears on the public events page straight away."
                  : "Try another filter."
              }
            />
          )}
        </div>
      )}

      <EventDialog event={editing} onClose={() => setEditing(null)} />

      <Modal
        open={deleting !== null}
        title="Delete event"
        subtitle={deleting?.title}
        onClose={() => {
          remove.reset();
          setDeleting(null);
        }}
        dismissable={!remove.isPending}
        footer={
          <>
            <button
              type="button"
              className="btn-quiet"
              disabled={remove.isPending}
              onClick={() => setDeleting(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-reject"
              disabled={remove.isPending}
              onClick={() =>
                deleting &&
                remove.mutate(deleting.id, {
                  onSuccess: () => setDeleting(null),
                })
              }
            >
              {remove.isPending ? "Deleting…" : "Delete event"}
            </button>
          </>
        }
      >
        <div className="stack-sm">
          <p>
            This removes <strong>{deleting?.title}</strong> from the public
            events page and the home calendar. It cannot be undone from here.
          </p>
          <p className="hint">
            Anything linking to{" "}
            <span className="mono">/events#{deleting?.id}</span> will stop
            resolving.
          </p>
          {remove.error && (
            <p className="field-error">{remove.error.fieldSummary}</p>
          )}
        </div>
      </Modal>
    </>
  );
}
