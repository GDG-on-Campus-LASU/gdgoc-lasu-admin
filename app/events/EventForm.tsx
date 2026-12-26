"use client";

/**
 * The event form itself, shared by the "add" page and the edit dialog.
 *
 * It lives apart from both so the two cannot drift: the same validation,
 * the same patch-only-what-changed logic, and the same copy, whichever
 * way it is reached.
 *
 * The event id is not asked for: the API derives it from the title on create
 * and it is fixed afterwards.
 *
 * Three things here are easy to get wrong and costly when you do:
 *
 * 1. **The read shape is not the write shape.** The API returns `date`,
 *    `time` and a `color` CSS variable, but accepts `dateText`, `timeText`
 *    and an `accent` name. Every one of those has to be translated back, or
 *    an edit silently rewrites the field with the wrong value.
 * 2. **Empty is `null`, not `''`.** The date fields are validated against a
 *    ISO-day regex, so an empty string is a 400. Sending `null` is what
 *    clears a stored date; omitting the key leaves it untouched.
 * 3. **`highlights` replaces wholesale.** It is one field to the API, so the
 *    form always sends the complete list rather than a delta.
 *
 * `published` and `sortOrder` are returned by the admin view. The form leaves
 * them out of a patch unless deliberately changed, which preserves the
 * stored value.
 */
import { useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import { useCreateEvent, useUpdateEvent } from "../lib/api/hooks";
import {
  ACCENTS,
  type Accent,
  type EventInput,
  type EventPatch,
  type GdgEvent,
} from "../lib/api/types";
import { accentFromColor, ACCENT_HEX } from "../lib/accents";
import {
  ctaHrefError,
  dateRangeError,
  isoDayError,
  sortOrderError,
} from "../lib/validate";
import styles from "./EventForm.module.css";

interface FormState {
  id: string;
  title: string;
  label: string;
  summary: string;
  dateText: string;
  dateNote: string;
  startDate: string;
  endDate: string;
  timeText: string;
  duration: string;
  format: string;
  venue: string;
  seats: string;
  accent: Accent;
  highlights: string[];
  ctaLabel: string;
  ctaHref: string;
  sortOrder: string;
  published: boolean;
}

function initialState(event: GdgEvent | null): FormState {
  if (!event) {
    return {
      id: "",
      title: "",
      label: "",
      summary: "",
      dateText: "",
      dateNote: "",
      startDate: "",
      endDate: "",
      timeText: "",
      duration: "",
      format: "",
      venue: "",
      seats: "",
      accent: "blue",
      highlights: [],
      ctaLabel: "",
      ctaHref: "",
      sortOrder: "",
      // A new event is published by default.
      published: true,
    };
  }

  return {
    id: event.id,
    title: event.title,
    label: event.label,
    summary: event.summary,
    // `date` on the way out is `dateText` on the way in.
    dateText: event.date,
    dateNote: event.dateNote,
    startDate: event.startDate ?? "",
    endDate: event.endDate ?? "",
    timeText: event.time ?? "",
    duration: event.duration,
    format: event.format,
    venue: event.venue,
    seats: event.seats,
    accent: event.accent ?? accentFromColor(event.color),
    highlights: [...event.highlights],
    ctaLabel: event.cta.label,
    ctaHref: event.cta.href,
    // Only the admin view returns these. Against an older API they are
    // absent, so the form starts blank and sends them only when touched.
    sortOrder: event.sortOrder !== undefined ? String(event.sortOrder) : "",
    published: event.published ?? true,
  };
}

export default function EventForm({
  event,
  onSaved,
  onCancel,
  submitLabel,
}: {
  /** The event being edited, or null to create one. */
  event: GdgEvent | null;
  /** Called once the API has accepted the write. */
  onSaved: () => void;
  onCancel: () => void;
  /** The page and the dialog word the primary action differently. */
  submitLabel?: string;
}) {
  const create = useCreateEvent();
  const update = useUpdateEvent();
  const [form, setForm] = useState<FormState>(() => initialState(event));
  const [highlight, setHighlight] = useState("");
  const [publishedTouched, setPublishedTouched] = useState(false);

  const busy = create.isPending || update.isPending;
  const writeError = create.error ?? update.error ?? null;

  const [submitted, setSubmitted] = useState(false);

  const allErrors = useMemo(
    () => ({
      title: form.title.trim() ? null : "A title is required.",
      label: form.label.trim() ? null : "A label is required.",
      summary: form.summary.trim() ? null : "A summary is required.",
      dateText: form.dateText.trim() ? null : "Say when it is, in words.",
      startDate: isoDayError(form.startDate),
      endDate:
        isoDayError(form.endDate) ??
        dateRangeError(form.startDate, form.endDate),
      ctaLabel: form.ctaLabel.trim() ? null : "A button label is required.",
      ctaHref: ctaHrefError(form.ctaHref),
      sortOrder: sortOrderError(form.sortOrder),
    }),
    [form],
  );

  const invalid = Object.values(allErrors).some(Boolean);

  // Stay quiet until the first submit attempt, then validate live.
  const errors = submitted
    ? allErrors
    : (Object.fromEntries(
        Object.keys(allErrors).map((key) => [key, null]),
      ) as Record<keyof typeof allErrors, string | null>);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const addHighlight = () => {
    const value = highlight.trim();
    if (!value || form.highlights.length >= 20) return;
    setForm((current) => ({
      ...current,
      highlights: [...current.highlights, value],
    }));
    setHighlight("");
  };

  const removeHighlight = (index: number) =>
    setForm((current) => ({
      ...current,
      highlights: current.highlights.filter((_, i) => i !== index),
    }));

  /**
   * Empty means "not set", which the API spells `null` rather than `''`.
   * Used for the dates and for `timeText`, all of which are nullable: sending
   * `null` clears the stored value, where omitting the key leaves it alone.
   */
  const orNull = (value: string) => (value.trim() ? value.trim() : null);

  const submit = (formEvent: React.FormEvent) => {
    formEvent.preventDefault();
    setSubmitted(true);
    if (invalid || busy) return;

    const cta = { label: form.ctaLabel.trim(), href: form.ctaHref.trim() };

    if (!event) {
      const input: EventInput = {
        title: form.title.trim(),
        label: form.label.trim(),
        summary: form.summary.trim(),
        dateText: form.dateText.trim(),
        dateNote: form.dateNote.trim(),
        startDate: orNull(form.startDate),
        endDate: orNull(form.endDate),
        timeText: orNull(form.timeText),
        duration: form.duration.trim(),
        format: form.format.trim(),
        venue: form.venue.trim(),
        seats: form.seats.trim(),
        accent: form.accent,
        highlights: form.highlights,
        cta,
        published: form.published,
        ...(form.sortOrder.trim() ? { sortOrder: Number(form.sortOrder) } : {}),
      };
      create.mutate(input, { onSuccess: onSaved });
      return;
    }

    // Only what changed. The API refuses an empty patch, which is the right
    // answer to pressing Save without editing anything.
    const patch: EventPatch = {};
    if (form.title.trim() !== event.title) patch.title = form.title.trim();
    if (form.label.trim() !== event.label) patch.label = form.label.trim();
    if (form.summary.trim() !== event.summary)
      patch.summary = form.summary.trim();
    if (form.dateText.trim() !== event.date)
      patch.dateText = form.dateText.trim();
    if (form.dateNote.trim() !== event.dateNote)
      patch.dateNote = form.dateNote.trim();
    if (orNull(form.startDate) !== (event.startDate ?? null)) {
      patch.startDate = orNull(form.startDate);
    }
    if (orNull(form.endDate) !== (event.endDate ?? null)) {
      patch.endDate = orNull(form.endDate);
    }
    if (orNull(form.timeText) !== (event.time ?? null)) {
      patch.timeText = orNull(form.timeText);
    }
    if (form.duration.trim() !== event.duration)
      patch.duration = form.duration.trim();
    if (form.format.trim() !== event.format) patch.format = form.format.trim();
    if (form.venue.trim() !== event.venue) patch.venue = form.venue.trim();
    if (form.seats.trim() !== event.seats) patch.seats = form.seats.trim();
    if (form.accent !== accentFromColor(event.color))
      patch.accent = form.accent;

    // One field to the API, so it is compared and sent as a whole.
    if (JSON.stringify(form.highlights) !== JSON.stringify(event.highlights)) {
      patch.highlights = form.highlights;
    }
    if (cta.label !== event.cta.label || cta.href !== event.cta.href)
      patch.cta = cta;

    // Write-only fields: sent only when deliberately set, because the form
    // cannot know what is stored and a blank would otherwise overwrite it.
    if (form.sortOrder.trim()) patch.sortOrder = Number(form.sortOrder);
    if (publishedTouched) patch.published = form.published;

    if (Object.keys(patch).length === 0) {
      onSaved();
      return;
    }

    update.mutate({ id: event.id, patch }, { onSuccess: onSaved });
  };

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <div className={styles.grid}>
        <div className="stack">
          <div className="field">
            <label className="label" htmlFor="event-title">
              Title
            </label>
            <input
              id="event-title"
              className={errors.title ? "input input-invalid" : "input"}
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
            />
            {errors.title && <p className="field-error">{errors.title}</p>}
          </div>

          {event && (
            <div className="field">
              <label className="label" htmlFor="event-id">
                Id
              </label>
              <input
                id="event-id"
                className="input"
                value={form.id}
                disabled
                readOnly
              />
              <p className="hint">
                Fixed once created: the public page anchors links to it.
              </p>
            </div>
          )}

          <div className={styles.pair}>
            <div className="field">
              <label className="label" htmlFor="event-label">
                Label
              </label>
              <input
                id="event-label"
                className={errors.label ? "input input-invalid" : "input"}
                value={form.label}
                placeholder="Flagship"
                onChange={(e) => set("label", e.target.value)}
              />
              {errors.label && <p className="field-error">{errors.label}</p>}
            </div>

            <div className="field">
              <label className="label" htmlFor="event-sort">
                Sort order
              </label>
              <input
                id="event-sort"
                className={errors.sortOrder ? "input input-invalid" : "input"}
                value={form.sortOrder}
                inputMode="numeric"
                placeholder={event ? "unchanged" : "0"}
                onChange={(e) => set("sortOrder", e.target.value)}
              />
              {errors.sortOrder && (
                <p className="field-error">{errors.sortOrder}</p>
              )}
            </div>
          </div>

          <div className="field">
            <label className="label" htmlFor="event-summary">
              Summary
            </label>
            <textarea
              id="event-summary"
              className={errors.summary ? "textarea input-invalid" : "textarea"}
              value={form.summary}
              rows={4}
              onChange={(e) => set("summary", e.target.value)}
            />
            {errors.summary && <p className="field-error">{errors.summary}</p>}
          </div>

          <div className="field">
            <span className="label">Accent</span>
            <div className={styles.accentRow}>
              {ACCENTS.map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-label={name}
                  aria-pressed={form.accent === name}
                  className={
                    form.accent === name
                      ? `${styles.swatch} ${styles.swatchOn}`
                      : styles.swatch
                  }
                  style={{ backgroundColor: ACCENT_HEX[name] }}
                  onClick={() => set("accent", name)}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="stack">
          <div className="field">
            <label className="label" htmlFor="event-date-text">
              When, in words
            </label>
            <input
              id="event-date-text"
              className={errors.dateText ? "input input-invalid" : "input"}
              value={form.dateText}
              placeholder="Applications open now"
              onChange={(e) => set("dateText", e.target.value)}
            />
            {errors.dateText ? (
              <p className="field-error">{errors.dateText}</p>
            ) : (
              <p className="hint">
                The status line the card shows. Free text, not a date.
              </p>
            )}
          </div>

          <div className="field">
            <label className="label" htmlFor="event-date-note">
              Date note
            </label>
            <input
              id="event-date-note"
              className="input"
              value={form.dateNote}
              placeholder="Cohort two closes 30 March"
              onChange={(e) => set("dateNote", e.target.value)}
            />
          </div>

          <div className={styles.pair3}>
            <div className="field">
              <label className="label" htmlFor="event-start">
                Starts
              </label>
              <input
                id="event-start"
                type="date"
                className={errors.startDate ? "input input-invalid" : "input"}
                value={form.startDate}
                onChange={(e) => set("startDate", e.target.value)}
              />
              {errors.startDate && (
                <p className="field-error">{errors.startDate}</p>
              )}
            </div>

            <div className="field">
              <label className="label" htmlFor="event-end">
                Ends
              </label>
              <input
                id="event-end"
                type="date"
                className={errors.endDate ? "input input-invalid" : "input"}
                value={form.endDate}
                onChange={(e) => set("endDate", e.target.value)}
              />
              {errors.endDate && (
                <p className="field-error">{errors.endDate}</p>
              )}
            </div>

            <div className="field">
              <label className="label" htmlFor="event-time">
                Time
              </label>
              <input
                id="event-time"
                className="input"
                value={form.timeText}
                placeholder="4:00 PM WAT"
                onChange={(e) => set("timeText", e.target.value)}
              />
            </div>
          </div>

          <p className="hint">
            Leave the dates empty for a rolling programme. Without a start date
            an event is listed but never appears on the calendar.
          </p>

          <div className={styles.pair}>
            <div className="field">
              <label className="label" htmlFor="event-venue">
                Venue
              </label>
              <input
                id="event-venue"
                className="input"
                value={form.venue}
                placeholder="LASU Main Auditorium"
                onChange={(e) => set("venue", e.target.value)}
              />
            </div>

            <div className="field">
              <label className="label" htmlFor="event-duration">
                Duration
              </label>
              <input
                id="event-duration"
                className="input"
                value={form.duration}
                placeholder="3 hours"
                onChange={(e) => set("duration", e.target.value)}
              />
            </div>
          </div>

          <div className={styles.pair}>
            <div className="field">
              <label className="label" htmlFor="event-format">
                Format
              </label>
              <input
                id="event-format"
                className="input"
                value={form.format}
                placeholder="In person"
                onChange={(e) => set("format", e.target.value)}
              />
            </div>

            <div className="field">
              <label className="label" htmlFor="event-seats">
                Seats
              </label>
              <input
                id="event-seats"
                className="input"
                value={form.seats}
                placeholder="120 seats"
                onChange={(e) => set("seats", e.target.value)}
              />
            </div>
          </div>
        </div>
      </div>

      <fieldset className="form-section">
        <legend>Highlights</legend>

        {form.highlights.length > 0 && (
          <ul className={styles.highlights}>
            {form.highlights.map((item, index) => (
              <li key={`${item}-${index}`} className={styles.highlight}>
                <span>{item}</span>
                <button
                  type="button"
                  className="btn btn-sm btn-icon"
                  aria-label={`Remove ${item}`}
                  onClick={() => removeHighlight(index)}
                >
                  <X size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className={styles.addRow}>
          <input
            className="input"
            value={highlight}
            placeholder="What someone takes away from it"
            maxLength={500}
            onChange={(e) => setHighlight(e.target.value)}
            onKeyDown={(e) => {
              // Enter adds a highlight rather than submitting the whole form,
              // which is what a bare Enter in a single input would otherwise do.
              if (e.key === "Enter") {
                e.preventDefault();
                addHighlight();
              }
            }}
          />
          <button
            type="button"
            className="btn"
            onClick={addHighlight}
            disabled={!highlight.trim() || form.highlights.length >= 20}
          >
            <Plus size={14} aria-hidden="true" />
            Add
          </button>
        </div>
        <p className="hint">{form.highlights.length} of 20.</p>
      </fieldset>

      <fieldset className="form-section">
        <legend>Call to action</legend>
        <div className={styles.pair}>
          <div className="field">
            <label className="hint" htmlFor="event-cta-label">
              Button label
            </label>
            <input
              id="event-cta-label"
              className={errors.ctaLabel ? "input input-invalid" : "input"}
              value={form.ctaLabel}
              placeholder="Apply now"
              onChange={(e) => set("ctaLabel", e.target.value)}
            />
            {errors.ctaLabel && (
              <p className="field-error">{errors.ctaLabel}</p>
            )}
          </div>

          <div className="field">
            <label className="hint" htmlFor="event-cta-href">
              Links to
            </label>
            <input
              id="event-cta-href"
              className={errors.ctaHref ? "input input-invalid" : "input"}
              value={form.ctaHref}
              placeholder="/events or https://…"
              onChange={(e) => set("ctaHref", e.target.value)}
            />
            {errors.ctaHref && <p className="field-error">{errors.ctaHref}</p>}
          </div>
        </div>
      </fieldset>

      <label className={styles.publish}>
        <input
          type="checkbox"
          checked={form.published}
          onChange={(e) => {
            setPublishedTouched(true);
            set("published", e.target.checked);
          }}
        />
        <span>
          <strong>Published</strong>
          <span className="hint">
            {form.published
              ? "Visible on the public events page."
            : "Hidden from the public site. It stays in this dashboard, marked as a draft, so you can publish it later."}
          </span>
        </span>
      </label>

      {writeError && (
        <p className={`field-error ${styles.formError}`}>
          {writeError.fieldSummary}
        </p>
      )}

      <div className={styles.actions}>
        <button
          type="button"
          className="btn-quiet"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="btn btn-dark"
          disabled={busy}
        >
          {busy
            ? "Saving…"
            : (submitLabel ?? (event ? "Save changes" : "Create event"))}
        </button>
      </div>
    </form>
  );
}
