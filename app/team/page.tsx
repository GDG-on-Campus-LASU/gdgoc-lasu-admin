'use client';

/**
 * Team records for a session.
 *
 * One honest limitation, visible in the UI rather than buried here: `GET /team`
 * serves only published members, so a member who is hidden from the site
 * cannot be listed — and therefore cannot be edited back into view from this
 * page. That is why there is no "hide from site" toggle on the form: offering
 * one would let a lead make a record they can no longer reach. Deleting and
 * re-adding is the available path, and the note on this page says so.
 */
import { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useDeleteTeamMember, useTeam, useTenure } from '../lib/api/hooks';
import {
  categoryLabel,
  TEAM_CATEGORIES,
  TEAM_CATEGORY_LABELS,
  type TeamMember,
} from '../lib/api/types';
import { accentFromColor, ACCENT_HEX } from '../lib/accents';
import Modal from '../components/Modal';
import {
  EmptyState,
  ErrorNotice,
  PageHeader,
  Photo,
  SkeletonRows,
} from '../components/ui';
import MemberDialog from './MemberDialog';
import styles from './page.module.css';

export default function TeamPage() {
  const tenure = useTenure();
  const [session, setSession] = useState('current');
  const [category, setCategory] = useState<string>('all');
  const [editing, setEditing] = useState<TeamMember | 'new' | null>(null);
  const [deleting, setDeleting] = useState<TeamMember | null>(null);

  const query = useTeam(session);
  const remove = useDeleteTeamMember();

  const members = useMemo(() => {
    const all = query.data?.members ?? [];
    return category === 'all' ? all : all.filter((member) => member.category === category);
  }, [query.data, category]);

  /**
   * Which session a new member lands in, and what the form pre-fills.
   *
   * `openForSubmissions`, not `current`: adding somebody by hand is nearly
   * always part of assembling the committee being collected. The form lets it
   * be changed.
   */
  const defaultSession =
    session !== 'current' && session !== 'all'
      ? session
      : (tenure.data?.openForSubmissions ?? tenure.data?.current ?? '');

  return (
    <>
      <PageHeader
        eyebrow="Team"
        title="Member records"
        lede="What the public team page renders. Approving a submission writes a record here; these are the same records, editable by hand."
        actions={
          <button
            type="button"
            className="btn btn-dark"
            onClick={() => setEditing('new')}
            disabled={!defaultSession}
          >
            <Plus size={14} aria-hidden="true" />
            Add member
          </button>
        }
      />

      <div className={styles.filters}>
        <label className={styles.inlineField}>
          <span className="label">Session</span>
          <select
            className="select"
            value={session}
            onChange={(event) => setSession(event.target.value)}
          >
            <option value="current">
              Current{tenure.data ? ` (${tenure.data.current})` : ''}
            </option>
            <option value="all">Every session</option>
            {tenure.data?.tenures.map(({ tenure: known, members: count }) => (
              <option key={known} value={known}>
                {known} ({count})
              </option>
            ))}
          </select>
        </label>

        <label className={styles.inlineField}>
          <span className="label">Category</span>
          <select
            className="select"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="all">All teams</option>
            {TEAM_CATEGORIES.map((name) => (
              <option key={name} value={name}>
                {TEAM_CATEGORY_LABELS[name]}
              </option>
            ))}
          </select>
        </label>

        <div className="spacer" />

        <p className="hint">
          {query.data ? `${members.length} shown` : ''}
        </p>
      </div>

      {query.error && <ErrorNotice error={query.error} onRetry={() => query.refetch()} />}

      {!query.error && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Member</th>
                <th scope="col">Role</th>
                <th scope="col">Team</th>
                <th scope="col">Session</th>
                <th scope="col">Accent</th>
                <th scope="col">Sort</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>

            {query.isPending ? (
              <SkeletonRows rows={6} columns={7} />
            ) : (
              <tbody>
                {members.map((member) => (
                  <tr key={member.id}>
                    <td>
                      <div className={styles.person}>
                        <Photo src={member.image} name={member.name} />
                        <div className={styles.personText}>
                          <span className={styles.personName}>{member.name}</span>
                          <span className="hint mono">{member.slug}</span>
                        </div>
                      </div>
                    </td>
                    <td>{member.role}</td>
                    <td>{categoryLabel(member.category)}</td>
                    <td className="mono">{member.tenure}</td>
                    <td>
                      <span
                        className={styles.accentDot}
                        style={{ backgroundColor: ACCENT_HEX[accentFromColor(member.color)] }}
                        title={accentFromColor(member.color)}
                      />
                    </td>
                    <td className="mono">{member.sortOrder}</td>
                    <td>
                      <div className="table-actions">
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setEditing(member)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-icon"
                          aria-label={`Delete ${member.name}`}
                          onClick={() => setDeleting(member)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            )}
          </table>

          {query.data && members.length === 0 && (
            <EmptyState
              title="No members in this view."
              hint={
                category === 'all'
                  ? 'Approve a submission, or add someone by hand.'
                  : 'Try another category.'
              }
            />
          )}
        </div>
      )}

      <p className={styles.footnote}>
        Members hidden from the public site are not listed here: the API serves only published
        records, so there is no way to list or restore a hidden one from this dashboard.
      </p>

      <MemberDialog
        target={editing}
        defaultTenure={defaultSession}
        onClose={() => setEditing(null)}
      />

      <Modal
        open={deleting !== null}
        title="Delete member"
        subtitle={deleting?.name}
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
              {remove.isPending ? 'Deleting…' : 'Delete member'}
            </button>
          </>
        }
      >
        <div className="stack-sm">
          <p>
            This removes <strong>{deleting?.name}</strong> from the {deleting?.tenure} team and
            deletes their photo from storage. The public team page updates straight away.
          </p>
          <p className="hint">
            Their original submission, if there was one, stays on the submissions page.
          </p>
          {remove.error && <p className="field-error">{remove.error.fieldSummary}</p>}
        </div>
      </Modal>
    </>
  );
}
