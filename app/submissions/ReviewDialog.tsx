'use client';

/**
 * One submission, everything known about it, and the three things that can be
 * done to it.
 *
 * The decisions are not equivalent and the UI should not pretend they are:
 *
 * - **Approve** creates or updates a public member record. Overrides are the
 *   fields the submitter had no say in — slug, accent, sort order, and a
 *   corrected role title.
 * - **Reject** keeps the record, stores a note, and deletes the photo. It is
 *   the answer for "not this year", and it leaves an audit trail.
 * - **Delete** removes it entirely. For spam, not for refusals.
 *
 * Delete is therefore behind a confirmation and styled as the quiet option,
 * while Approve is the one button that looks like a button.
 */
import { useState } from 'react';
import { CheckCircle2, ExternalLink, Mail, Trash2 } from 'lucide-react';
import Modal from '../components/Modal';
import { Photo, StatusBadge, WhenText } from '../components/ui';
import {
  useApproveSubmission,
  useDeleteSubmission,
  useRejectSubmission,
  useTenure,
} from '../lib/api/hooks';
import {
  ACCENTS,
  categoryLabel,
  SOCIAL_KEYS,
  type Accent,
  type ApprovalInput,
  type Submission,
} from '../lib/api/types';
import { ACCENT_HEX } from '../lib/accents';
import { slugError, slugify, sortOrderError, tenureError } from '../lib/validate';
import styles from './ReviewDialog.module.css';

export default function ReviewDialog({
  submission,
  onClose,
}: {
  submission: Submission | null;
  onClose: () => void;
}) {
  return (
    <Modal
      open={submission !== null}
      title={submission?.name ?? 'Submission'}
      subtitle={
        submission ? `${submission.role} · ${categoryLabel(submission.category)}` : undefined
      }
      onClose={onClose}
      width="wide"
    >
      {/*
        Keyed on the id so every piece of form state — overrides, the reject
        note, a half-finished confirmation — is thrown away when a different
        submission is opened. Without the key, opening a second record would
        inherit the first one's typed slug.
      */}
      {submission && <Body key={submission.id} submission={submission} onClose={onClose} />}
    </Modal>
  );
}

type Mode = 'idle' | 'approve' | 'reject' | 'delete';

function Body({ submission, onClose }: { submission: Submission; onClose: () => void }) {
  const [mode, setMode] = useState<Mode>('idle');
  const [approved, setApproved] = useState<{ slug: string; tenure: string } | null>(null);

  const approve = useApproveSubmission();
  const reject = useRejectSubmission();
  const remove = useDeleteSubmission();

  const busy = approve.isPending || reject.isPending || remove.isPending;
  const pending = submission.status === 'pending';

  if (approved) {
    return (
      <div className="stack">
        <div className="notice notice-success">
          <CheckCircle2 size={16} className="notice-icon" />
          <span>
            <strong>{submission.name}</strong> is now on the {approved.tenure} team as{' '}
            <code>{approved.slug}</code>. The website has been asked to refresh its team page.
          </span>
        </div>
        <div className="row">
          <div className="spacer" />
          <button type="button" className="btn btn-dark" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.layout}>
      <section className={styles.details}>
        <div className={styles.photoRow}>
          <Photo src={submission.imageUrl} name={submission.name} size={96} />
          <div className="stack-sm">
            <StatusBadge status={submission.status} />
            <p className="hint">
              Submitted <WhenText iso={submission.createdAt} /> for{' '}
              <span className="mono">{submission.tenure}</span>
            </p>
            {submission.imageUrl && (
              <a className={styles.link} href={submission.imageUrl} target="_blank" rel="noreferrer">
                Full photo <ExternalLink size={11} aria-hidden="true" />
              </a>
            )}
          </div>
        </div>

        <dl className={styles.facts}>
          <dt>Email</dt>
          <dd>
            <a className={styles.link} href={`mailto:${submission.email}`}>
              <Mail size={12} aria-hidden="true" />
              {submission.email}
            </a>
          </dd>

          <dt>Links</dt>
          <dd>
            {SOCIAL_KEYS.some((key) => submission.socials[key]) ? (
              <ul className={styles.socials}>
                {SOCIAL_KEYS.filter((key) => submission.socials[key]).map((key) => (
                  <li key={key}>
                    <span className="eyebrow">{key}</span>
                    <a
                      className={styles.link}
                      href={submission.socials[key]}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {submission.socials[key]}
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <span className="muted">None given</span>
            )}
          </dd>

          {submission.note && (
            <>
              <dt>Their note</dt>
              <dd className={styles.note}>{submission.note}</dd>
            </>
          )}

          {submission.status !== 'pending' && (
            <>
              <dt>Reviewed</dt>
              <dd>
                {submission.reviewedAt ? <WhenText iso={submission.reviewedAt} /> : '—'}
                {submission.reviewedBy && <span className="hint"> by {submission.reviewedBy}</span>}
              </dd>
            </>
          )}

          {submission.reviewNote && (
            <>
              <dt>Review note</dt>
              <dd className={styles.note}>{submission.reviewNote}</dd>
            </>
          )}
        </dl>
      </section>

      <section className={styles.decision}>
        {!pending && (
          <div className="notice">
            <span>
              Already {submission.status}. There is nothing further to decide — delete it only if it
              should not be on record at all.
            </span>
          </div>
        )}

        {pending && mode === 'idle' && (
          <div className="stack">
            <p className="hint">
              Approving copies the name, category, photo and links across as submitted. Open the
              overrides if the slug, accent, sort order or role title need a hand.
            </p>
            <button type="button" className="btn btn-approve" onClick={() => setMode('approve')}>
              Approve…
            </button>
            <button type="button" className="btn btn-reject" onClick={() => setMode('reject')}>
              Reject…
            </button>
          </div>
        )}

        {pending && mode === 'approve' && (
          <ApproveForm
            submission={submission}
            busy={busy}
            error={approve.error?.fieldSummary ?? null}
            onCancel={() => setMode('idle')}
            onSubmit={(overrides) =>
              approve.mutate(
                { id: submission.id, overrides },
                {
                  onSuccess: (member) => setApproved({ slug: member.slug, tenure: member.tenure }),
                },
              )
            }
          />
        )}

        {pending && mode === 'reject' && (
          <RejectForm
            busy={busy}
            error={reject.error?.fieldSummary ?? null}
            onCancel={() => setMode('idle')}
            onSubmit={(reviewNote) =>
              reject.mutate({ id: submission.id, reviewNote }, { onSuccess: onClose })
            }
          />
        )}

        <div className={styles.dangerZone}>
          {mode === 'delete' ? (
            <div className="stack-sm">
              <p className="hint">
                Delete <strong>{submission.name}</strong> permanently? The record and its photo go,
                and there is no undo. For a refusal, reject instead — that keeps the trail.
              </p>
              {remove.error && <p className="field-error">{remove.error.fieldSummary}</p>}
              <div className="row">
                <button
                  type="button"
                  className="btn btn-sm btn-reject"
                  disabled={busy}
                  onClick={() => remove.mutate(submission.id, { onSuccess: onClose })}
                >
                  {remove.isPending ? 'Deleting…' : 'Delete for good'}
                </button>
                <button
                  type="button"
                  className="btn-quiet"
                  disabled={busy}
                  onClick={() => setMode('idle')}
                >
                  Keep it
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="btn-quiet danger"
              disabled={busy}
              onClick={() => setMode('delete')}
            >
              <Trash2 size={12} aria-hidden="true" /> Delete submission
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

// ── approve ─────────────────────────────────────────────────────────────────

function ApproveForm({
  submission,
  busy,
  error,
  onCancel,
  onSubmit,
}: {
  submission: Submission;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (overrides: ApprovalInput) => void;
}) {
  const tenure = useTenure();

  /**
   * Empty means "let the API decide", which is the recommended path: it picks
   * a slug that is free in that session and the accent that is least used, so
   * the team page stays colour-balanced. The placeholders say so.
   */
  const [slug, setSlug] = useState('');
  const [accent, setAccent] = useState<Accent | ''>('');
  const [role, setRole] = useState(submission.role);
  const [sortOrder, setSortOrder] = useState('');
  const [session, setSession] = useState(submission.tenure);

  const errors = {
    slug: slug.trim() ? slugError(slug.trim()) : null,
    sortOrder: sortOrderError(sortOrder),
    session: tenureError(session),
  };
  const invalid = Object.values(errors).some(Boolean) || !role.trim();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (invalid) return;

    const overrides: ApprovalInput = {};
    if (slug.trim()) overrides.slug = slug.trim();
    if (accent) overrides.accent = accent;
    if (sortOrder.trim()) overrides.sortOrder = Number(sortOrder);
    // Only sent when changed: an unchanged role is already on the submission.
    if (role.trim() !== submission.role) overrides.role = role.trim();
    if (session !== submission.tenure) overrides.tenure = session;

    onSubmit(overrides);
  };

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <h3>Approve</h3>

      <div className="field">
        <label className="label" htmlFor="approve-role">
          Role title
        </label>
        <input
          id="approve-role"
          className="input"
          value={role}
          maxLength={160}
          onChange={(event) => setRole(event.target.value)}
        />
        <p className="hint">As it will read on the site.</p>
      </div>

      <div className="field">
        <label className="label" htmlFor="approve-slug">
          Slug
        </label>
        <input
          id="approve-slug"
          className={errors.slug ? 'input input-invalid' : 'input'}
          value={slug}
          placeholder={`auto — ${slugify(submission.name) || 'from their name'}`}
          onChange={(event) => setSlug(event.target.value)}
          aria-invalid={errors.slug ? true : undefined}
        />
        {errors.slug ? (
          <p className="field-error">{errors.slug}</p>
        ) : (
          <p className="hint">Leave empty and the API takes the first free one.</p>
        )}
      </div>

      <div className={styles.pair}>
        <div className="field">
          <span className="label">Accent</span>
          <div className={styles.accentRow}>
            <button
              type="button"
              className={accent === '' ? `${styles.accentAuto} ${styles.accentOn}` : styles.accentAuto}
              onClick={() => setAccent('')}
            >
              Auto
            </button>
            {ACCENTS.map((name) => (
              <button
                key={name}
                type="button"
                title={name}
                aria-label={name}
                aria-pressed={accent === name}
                className={accent === name ? `${styles.swatch} ${styles.accentOn}` : styles.swatch}
                style={{ backgroundColor: ACCENT_HEX[name] }}
                onClick={() => setAccent(name)}
              />
            ))}
          </div>
          <p className="hint">Auto balances the four colours across the team.</p>
        </div>

        <div className="field">
          <label className="label" htmlFor="approve-sort">
            Sort order
          </label>
          <input
            id="approve-sort"
            className={errors.sortOrder ? 'input input-invalid' : 'input'}
            value={sortOrder}
            inputMode="numeric"
            placeholder="0"
            onChange={(event) => setSortOrder(event.target.value)}
            aria-invalid={errors.sortOrder ? true : undefined}
          />
          {errors.sortOrder ? (
            <p className="field-error">{errors.sortOrder}</p>
          ) : (
            <p className="hint">Lower sorts first.</p>
          )}
        </div>
      </div>

      <div className="field">
        <label className="label" htmlFor="approve-session">
          Session
        </label>
        <input
          id="approve-session"
          className={errors.session ? 'input input-invalid' : 'input'}
          value={session}
          list="known-sessions"
          onChange={(event) => setSession(event.target.value)}
          aria-invalid={errors.session ? true : undefined}
        />
        <datalist id="known-sessions">
          {tenure.data?.tenures.map(({ tenure: known }) => (
            <option key={known} value={known} />
          ))}
        </datalist>
        {errors.session ? (
          <p className="field-error">{errors.session}</p>
        ) : (
          <p className="hint">
            Stamped by the API when they submitted. Change it only to move someone between
            committees.
          </p>
        )}
      </div>

      {error && <p className="field-error">{error}</p>}

      <div className="row">
        <div className="spacer" />
        <button type="button" className="btn-quiet" disabled={busy} onClick={onCancel}>
          Back
        </button>
        <button type="submit" className="btn btn-approve" disabled={busy || invalid}>
          {busy ? 'Approving…' : 'Approve & publish'}
        </button>
      </div>
    </form>
  );
}

// ── reject ──────────────────────────────────────────────────────────────────

function RejectForm({
  busy,
  error,
  onCancel,
  onSubmit,
}: {
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (reviewNote: string) => void;
}) {
  const [note, setNote] = useState('');

  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(note.trim());
      }}
    >
      <h3>Reject</h3>

      <div className="field">
        <label className="label" htmlFor="reject-note">
          Note (optional)
        </label>
        <textarea
          id="reject-note"
          className="textarea"
          value={note}
          maxLength={1000}
          placeholder="Why this was not taken forward. Kept on the record for the committee."
          onChange={(event) => setNote(event.target.value)}
        />
        <p className="hint">
          The API does not email anyone. Nobody sees this but the people on this dashboard.
        </p>
      </div>

      {error && <p className="field-error">{error}</p>}

      <div className="row">
        <div className="spacer" />
        <button type="button" className="btn-quiet" disabled={busy} onClick={onCancel}>
          Back
        </button>
        <button type="submit" className="btn btn-reject" disabled={busy}>
          {busy ? 'Rejecting…' : 'Reject submission'}
        </button>
      </div>
    </form>
  );
}
