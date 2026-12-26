'use client';

/**
 * Overview: the three numbers worth knowing on arrival, and whatever is
 * waiting to be reviewed.
 *
 * Every figure here is a link to the page that can act on it. A dashboard that
 * only reports is a dead end — the point of "4 pending" is to get to those
 * four.
 */
import Link from 'next/link';
import { ArrowRight, Inbox } from 'lucide-react';
import { useSubmissions, useTeam, useTenure } from './lib/api/hooks';
import { ErrorNotice, PageHeader, Photo, Spinner, StatusBadge, WhenText } from './components/ui';
import styles from './page.module.css';

export default function OverviewPage() {
  const pending = useSubmissions('pending');
  const tenure = useTenure();
  const team = useTeam('current');

  const pendingCount = pending.data?.submissions.length ?? 0;
  const memberCount = team.data?.members.length ?? 0;
  const sessionCount = tenure.data?.tenures.length ?? 0;

  /** Newest first: a queue is worked from the top, and the API sorts oldest-first. */
  const queue = [...(pending.data?.submissions ?? [])]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5);

  return (
    <>
      <PageHeader
        title="Overview"
        lede="What is waiting on a decision, and the state of the records behind the public site."
      />

      <div className={styles.stats}>
        <Tile
          href="/submissions"
          label="Awaiting review"
          value={pendingCount}
          loading={pending.isPending}
          accent="var(--google-yellow)"
          note={pendingCount === 0 ? 'Queue is clear' : 'Needs a decision'}
        />
        <Tile
          href="/team"
          label={`Members, ${tenure.data?.current ?? 'current session'}`}
          value={memberCount}
          loading={team.isPending}
          accent="var(--google-blue)"
          note="Published on the site"
        />
        <Tile
          href="/tenure"
          label="Sessions on record"
          value={sessionCount}
          loading={tenure.isPending}
          accent="var(--google-green)"
          note={tenure.data ? `Collecting ${tenure.data.openForSubmissions}` : 'Tenure settings'}
        />
      </div>

      {tenure.data && tenure.data.current === tenure.data.openForSubmissions && (
        <div className={`notice notice-warn ${styles.spaced}`}>
          <Inbox size={16} className="notice-icon" />
          <span>
            The site is showing <strong>{tenure.data.current}</strong> and collecting for the same
            session, so an approval appears on the public team page immediately. That is right
            while this year&rsquo;s committee is being assembled — but if you are collecting next
            year&rsquo;s, change <Link href="/tenure">the session open for submissions</Link> first.
          </span>
        </div>
      )}

      <section className={styles.panel}>
        <div className="card-head">
          <h2>Latest submissions</h2>
          <Link href="/submissions" className="btn btn-sm">
            Review queue
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </div>

        <div className="card-body">
          {pending.isPending && <Spinner label="Loading the queue" />}

          {pending.error && <ErrorNotice error={pending.error} onRetry={() => pending.refetch()} />}

          {pending.data && queue.length === 0 && (
            <p className="muted">Nothing is waiting. Approved and rejected records stay on the submissions page.</p>
          )}

          {queue.length > 0 && (
            <ul className={styles.queue}>
              {queue.map((submission) => (
                <li key={submission.id} className={styles.queueItem}>
                  <Photo src={submission.imageUrl} name={submission.name} />
                  <div className={styles.queueText}>
                    <p className={styles.queueName}>{submission.name}</p>
                    <p className="hint">
                      {submission.role}, {submission.category}, {submission.tenure}
                    </p>
                  </div>
                  <StatusBadge status={submission.status} />
                  <span className="hint">
                    <WhenText iso={submission.createdAt} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}

function Tile({
  href,
  label,
  value,
  note,
  accent,
  loading,
}: {
  href: string;
  label: string;
  value: number;
  note: string;
  accent: string;
  loading: boolean;
}) {
  return (
    <Link href={href} className={styles.stat} style={{ ['--dot' as string]: accent }}>
      <span className={styles.statLabel}>
        <span className={styles.dot} aria-hidden="true" />
        {label}
      </span>
      <span className={styles.statValue}>{loading ? '—' : value}</span>
      <span className="hint">{note}</span>
    </Link>
  );
}
