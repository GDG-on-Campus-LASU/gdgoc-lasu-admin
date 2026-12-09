'use client';

/**
 * Small pieces used on more than one page.
 *
 * Deliberately plain: a page header, a status pill, the three states every
 * list has (loading, failed, empty), and a photo that copes with a URL that no
 * longer serves. Anything used once lives with the page that uses it.
 */
import { AlertTriangle, ImageOff, Loader2 } from 'lucide-react';
import { useState } from 'react';
import type { ApiError } from '../lib/api/client';
import type { SubmissionStatus } from '../lib/api/types';
import styles from './ui.module.css';

export function PageHeader({
  eyebrow,
  title,
  lede,
  actions,
}: {
  eyebrow?: string;
  title: string;
  lede?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className={styles.pageHead}>
      <div className={styles.pageHeadText}>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {lede && <p className={styles.lede}>{lede}</p>}
      </div>
      {actions && <div className="row-wrap">{actions}</div>}
    </header>
  );
}

const STATUS_CLASS: Record<SubmissionStatus, string> = {
  pending: 'badge badge-pending',
  approved: 'badge badge-approved',
  rejected: 'badge badge-rejected',
};

export function StatusBadge({ status }: { status: SubmissionStatus }) {
  return <span className={STATUS_CLASS[status]}>{status}</span>;
}

export function Spinner({ label }: { label?: string }) {
  return (
    <p className={styles.spinnerRow}>
      <Loader2 size={15} className={styles.spin} aria-hidden="true" />
      <span>{label ?? 'Loading'}…</span>
    </p>
  );
}

/**
 * A failed request, with the API's own message.
 *
 * `onRetry` is optional because not everything can be retried usefully: a 400
 * will fail the same way, and offering a button that cannot help is worse than
 * offering none.
 */
export function ErrorNotice({ error, onRetry }: { error: ApiError; onRetry?: () => void }) {
  return (
    <div className="notice notice-error">
      <AlertTriangle size={16} className="notice-icon" />
      <div className="stack-sm">
        <span>{error.fieldSummary}</span>
        {onRetry && (
          <button type="button" className="btn-quiet" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className={styles.empty}>
      <p className={styles.emptyTitle}>{title}</p>
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

/** Placeholder rows, so a loading table does not collapse to nothing. */
export function SkeletonRows({ rows = 4, columns = 4 }: { rows?: number; columns?: number }) {
  return (
    <tbody>
      {Array.from({ length: rows }, (_, row) => (
        <tr key={row}>
          {Array.from({ length: columns }, (_, column) => (
            <td key={column}>
              <span className={`skeleton ${styles.skeletonBar}`} />
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  );
}

/**
 * A member or submitter photo.
 *
 * A plain <img>, not next/image: these are Cloudinary URLs that are already
 * sized, and routing them through the optimiser would mean declaring the host
 * and paying for transforms a four-person review page does not need.
 *
 * The fallback matters more than it looks. An approval renames the file in
 * Cloudinary, so a stale record can point at a URL that 404s — showing initials
 * instead of a broken-image icon keeps the row readable.
 */
export function Photo({ src, name, size = 36 }: { src?: string | null; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  if (!src || failed) {
    return (
      <span
        className={styles.photoFallback}
        style={{ width: size, height: size }}
        title={src ? 'Photo failed to load' : 'No photo'}
      >
        {initials || <ImageOff size={14} aria-hidden="true" />}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={name}
      width={size}
      height={size}
      className={styles.photo}
      style={{ width: size, height: size }}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

/** A date as a committee member would say it, with the exact time on hover. */
export function WhenText({ iso }: { iso: string }) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return <span className="muted">—</span>;

  return (
    <time dateTime={iso} title={date.toLocaleString()}>
      {date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
    </time>
  );
}
