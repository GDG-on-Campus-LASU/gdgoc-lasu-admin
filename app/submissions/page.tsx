'use client';

/**
 * The review queue.
 *
 * Two filters, one table, and a dialog that holds every decision. The list is
 * deliberately thin — a reviewer scans names and dates here, then opens one
 * record and acts on it with everything in front of them. Approving straight
 * from a table row would mean approving without having read the note.
 */
import { useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useSubmissions, useTenure } from '../lib/api/hooks';
import {
  categoryLabel,
  SUBMISSION_STATUSES,
  type Submission,
  type SubmissionFilter,
} from '../lib/api/types';
import {
  EmptyState,
  ErrorNotice,
  PageHeader,
  Photo,
  SkeletonRows,
  StatusBadge,
  WhenText,
} from '../components/ui';
import ReviewDialog from './ReviewDialog';
import styles from './page.module.css';

const FILTERS: { value: SubmissionFilter; label: string }[] = [
  ...SUBMISSION_STATUSES.map((status) => ({ value: status as SubmissionFilter, label: status })),
  { value: 'all', label: 'all' },
];

export default function SubmissionsPage() {
  const params = useSearchParams();

  // A deep link from elsewhere can open a filter directly: ?status=approved.
  const initial = params.get('status');
  const [status, setStatus] = useState<SubmissionFilter>(
    FILTERS.some((filter) => filter.value === initial) ? (initial as SubmissionFilter) : 'pending',
  );

  /**
   * 'all' sessions by default, matching the API. What is waiting for review is
   * for the session being *collected*, which is usually not the one the site
   * shows — filtering to the current session would show an empty queue and
   * look like a bug.
   */
  const [tenureFilter, setTenureFilter] = useState('all');
  const [openId, setOpenId] = useState<string | null>(null);

  const tenure = useTenure();
  const query = useSubmissions(status, tenureFilter);

  const submissions = useMemo(
    () =>
      [...(query.data?.submissions ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [query.data],
  );

  /**
   * Read from the list rather than held in state, so the dialog re-renders
   * with fresh data after a refetch instead of showing a stale snapshot of the
   * record it was opened with.
   */
  const open = submissions.find((submission) => submission.id === openId) ?? null;

  return (
    <>
      <PageHeader
        eyebrow="Submissions"
        title="Review queue"
        lede="Profiles submitted through the public form. Approving one creates or updates a team member and refreshes the site."
      />

      <div className={styles.filters}>
        <div className={styles.tabs} role="tablist" aria-label="Status">
          {FILTERS.map((filter) => {
            const active = filter.value === status;
            return (
              <button
                key={filter.value}
                type="button"
                role="tab"
                aria-selected={active}
                className={active ? `${styles.tab} ${styles.tabActive}` : styles.tab}
                onClick={() => setStatus(filter.value)}
              >
                {filter.label}
                {filter.value === status && query.data && (
                  <span className={styles.tabCount}>{submissions.length}</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="spacer" />

        <label className={styles.inlineField}>
          <span className="label">Session</span>
          <select
            className="select"
            value={tenureFilter}
            onChange={(event) => setTenureFilter(event.target.value)}
          >
            <option value="all">Every session</option>
            <option value="current">
              Current{tenure.data ? ` (${tenure.data.current})` : ''}
            </option>
            {tenure.data?.tenures.map(({ tenure: session }) => (
              <option key={session} value={session}>
                {session}
              </option>
            ))}
          </select>
        </label>
      </div>

      {query.error && <ErrorNotice error={query.error} onRetry={() => query.refetch()} />}

      {!query.error && (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">
              Submissions with status {status}, {tenureFilter === 'all' ? 'all sessions' : tenureFilter}
            </caption>
            <thead>
              <tr>
                <th scope="col">Person</th>
                <th scope="col">Role</th>
                <th scope="col">Team</th>
                <th scope="col">Session</th>
                <th scope="col">Submitted</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>

            {query.isPending ? (
              <SkeletonRows rows={5} columns={7} />
            ) : (
              <tbody>
                {submissions.map((submission) => (
                  <Row key={submission.id} submission={submission} onOpen={setOpenId} />
                ))}
              </tbody>
            )}
          </table>

          {query.data && submissions.length === 0 && (
            <EmptyState
              title={emptyTitle(status)}
              hint={
                status === 'pending'
                  ? 'New submissions arrive from the public form at /team/submit on the website.'
                  : undefined
              }
            />
          )}
        </div>
      )}

      <ReviewDialog submission={open} onClose={() => setOpenId(null)} />
    </>
  );
}

function Row({
  submission,
  onOpen,
}: {
  submission: Submission;
  onOpen: (id: string) => void;
}) {
  return (
    <tr>
      <td>
        <div className={styles.person}>
          <Photo src={submission.imageUrl} name={submission.name} />
          <div className={styles.personText}>
            <span className={styles.personName}>{submission.name}</span>
            <span className="hint">{submission.email}</span>
          </div>
        </div>
      </td>
      <td>{submission.role}</td>
      <td>{categoryLabel(submission.category)}</td>
      <td className="mono">{submission.tenure}</td>
      <td>
        <WhenText iso={submission.createdAt} />
      </td>
      <td>
        <StatusBadge status={submission.status} />
      </td>
      <td>
        <div className="table-actions">
          <button type="button" className="btn btn-sm btn-dark" onClick={() => onOpen(submission.id)}>
            {submission.status === 'pending' ? 'Review' : 'Open'}
          </button>
        </div>
      </td>
    </tr>
  );
}

function emptyTitle(status: SubmissionFilter): string {
  if (status === 'pending') return 'Nothing is waiting for review.';
  if (status === 'approved') return 'No approved submissions in this session.';
  if (status === 'rejected') return 'Nothing has been rejected.';
  return 'No submissions on record.';
}
