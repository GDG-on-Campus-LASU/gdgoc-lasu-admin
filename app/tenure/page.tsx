'use client';

/**
 * The two session settings, and the rollover.
 *
 * This is the most consequential page in the dashboard, and the one with the
 * fewest controls — which is exactly why it needs explaining rather than just
 * two inputs:
 *
 * - **Shown on the site** (`current`) decides which committee the public team
 *   page renders. Change it and the site changes for everyone, immediately.
 * - **Open for submissions** (`openForSubmissions`) is what a new submission
 *   gets stamped with. It is the session being assembled.
 *
 * They differ for most of the year, and the usual mistake is flipping `current`
 * to a session that has nobody in it yet — which empties the public team page.
 * The API answers a successful change with how many published members the new
 * current session has, so that mistake is caught here and reported in words.
 */
import { useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useTenure, useUpdateTenure } from '../lib/api/hooks';
import { ErrorNotice, PageHeader, Spinner } from '../components/ui';
import { nextTenure, tenureError } from '../lib/validate';
import styles from './page.module.css';

export default function TenurePage() {
  const query = useTenure();

  return (
    <>
      <PageHeader
        eyebrow="Tenure"
        title="Sessions"
        lede="Which committee the public site shows, and which one the submission form is collecting for."
      />

      {query.isPending && <Spinner label="Loading tenure settings" />}
      {query.error && <ErrorNotice error={query.error} onRetry={() => query.refetch()} />}

      {query.data && (
        <>
          <div className={styles.cards}>
            <SettingCard
              field="current"
              title="Shown on the site"
              description="The public team page renders this session. Changing it is the handover."
              value={query.data.current}
              accent="var(--google-blue)"
              counts={query.data.tenures}
            />
            <SettingCard
              field="openForSubmissions"
              title="Open for submissions"
              description="New submissions are stamped with this session. Set it before collecting next year's committee."
              value={query.data.openForSubmissions}
              accent="var(--google-green)"
              counts={query.data.tenures}
            />
          </div>

          <section className={styles.table}>
            <div className="card-head">
              <h2>Sessions on record</h2>
              <span className="hint">Counted from member records, newest first</span>
            </div>

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Session</th>
                    <th scope="col">Members</th>
                    <th scope="col">State</th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.tenures.length === 0 && (
                    <tr>
                      <td colSpan={3} className="muted">
                        No member records yet, so no sessions to count.
                      </td>
                    </tr>
                  )}
                  {query.data.tenures.map(({ tenure: session, members }) => (
                    <tr key={session}>
                      <td className="mono">{session}</td>
                      <td>{members}</td>
                      <td>
                        <div className="row-wrap">
                          {session === query.data.current && (
                            <span className="badge badge-info">On the site</span>
                          )}
                          {session === query.data.openForSubmissions && (
                            <span className="badge badge-approved">Collecting</span>
                          )}
                          {session !== query.data.current &&
                            session !== query.data.openForSubmissions && (
                              <span className="muted">Archive</span>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className={styles.guide}>
            <h2>Rolling over to a new committee</h2>
            <ol className={styles.steps}>
              <li>
                Set <strong>Open for submissions</strong> to the new session (
                <code>{nextTenure(query.data.current)}</code>), and leave the site showing the
                current one.
              </li>
              <li>
                Share the submission form. Approvals land in the new session and do not appear on
                the public page yet.
              </li>
              <li>
                Once the new committee is complete, set <strong>Shown on the site</strong> to that
                session. The handover is that one change.
              </li>
            </ol>
          </section>
        </>
      )}
    </>
  );
}

function SettingCard({
  field,
  title,
  description,
  value,
  accent,
  counts,
}: {
  field: 'current' | 'openForSubmissions';
  title: string;
  description: string;
  value: string;
  accent: string;
  counts: { tenure: string; members: number }[];
}) {
  const update = useUpdateTenure();
  const [draft, setDraft] = useState(value);
  const [saved, setSaved] = useState<string | null>(null);

  const error = tenureError(draft.trim());
  const changed = draft.trim() !== value;
  const membersInDraft = counts.find((entry) => entry.tenure === draft.trim())?.members ?? 0;

  /**
   * The warning that matters, before the fact: pointing the public site at a
   * session with no members on record empties the team page.
   */
  const emptyWarning = field === 'current' && changed && !error && membersInDraft === 0;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (error || !changed || update.isPending) return;

    setSaved(null);
    update.mutate(
      { [field]: draft.trim() },
      {
        onSuccess: (data) => {
          setSaved(
            field === 'current'
              ? `The site now shows ${data.current} — ${data.publishedInCurrent} published member${data.publishedInCurrent === 1 ? '' : 's'}.`
              : `Submissions are now stamped ${data.openForSubmissions}.`,
          );
        },
      },
    );
  };

  return (
    <form
      className={styles.card}
      style={{ ['--card-accent' as string]: accent }}
      onSubmit={submit}
      noValidate
    >
      <div className="stack-sm">
        <h2>{title}</h2>
        <p className="hint">{description}</p>
      </div>

      <p className={styles.value}>{value}</p>

      <div className="field">
        <label className="label" htmlFor={`tenure-${field}`}>
          Change to
        </label>
        <input
          id={`tenure-${field}`}
          className={error && changed ? 'input input-invalid' : 'input'}
          value={draft}
          list={`sessions-${field}`}
          onChange={(event) => {
            setDraft(event.target.value);
            setSaved(null);
          }}
        />
        <datalist id={`sessions-${field}`}>
          {counts.map(({ tenure: session }) => (
            <option key={session} value={session} />
          ))}
          <option value={nextTenure(value)} />
        </datalist>

        {changed && error && <p className="field-error">{error}</p>}
        {!error && changed && (
          <p className="hint">
            {membersInDraft > 0
              ? `${membersInDraft} member record${membersInDraft === 1 ? '' : 's'} on file for that session.`
              : 'No member records on file for that session yet.'}
          </p>
        )}
      </div>

      {emptyWarning && (
        <div className="notice notice-warn">
          <AlertTriangle size={16} className="notice-icon" />
          <span>
            Nobody is on record for <strong>{draft.trim()}</strong>. Switching the site to it will
            leave the public team page empty.
          </span>
        </div>
      )}

      {update.error && <p className="field-error">{update.error.fieldSummary}</p>}

      {saved && (
        <div className="notice notice-success">
          <CheckCircle2 size={16} className="notice-icon" />
          <span>{saved}</span>
        </div>
      )}

      <div className="row">
        <div className="spacer" />
        {changed && (
          <button
            type="button"
            className="btn-quiet"
            disabled={update.isPending}
            onClick={() => setDraft(value)}
          >
            Reset
          </button>
        )}
        <button type="submit" className="btn btn-dark" disabled={!changed || Boolean(error) || update.isPending}>
          {update.isPending ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}
