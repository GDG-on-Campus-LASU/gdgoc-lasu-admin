"use client";

/**
 * Posts written by people outside the committee, waiting on a lead.
 *
 * Deliberately thin, like the team review queue: a reviewer scans titles and
 * authors here, then opens one and reads it. Deciding from a table row would
 * mean deciding without reading.
 */
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { usePostSubmissions } from "../../lib/api/hooks";
import {
  POST_SUBMISSION_LABELS,
  type PostSubmissionFilter,
  type PostSubmissionStatus,
} from "../../lib/api/types";
import {
  EmptyState,
  ErrorNotice,
  PageHeader,
  SkeletonRows,
  WhenText,
} from "../../components/ui";
import PostStatusBadge from "./PostStatusBadge";
import styles from "./page.module.css";

const FILTERS: PostSubmissionFilter[] = [
  "pending",
  "changes_requested",
  "approved",
  "rejected",
  "all",
];

function filterLabel(filter: PostSubmissionFilter): string {
  return filter === "all"
    ? "All"
    : POST_SUBMISSION_LABELS[filter as PostSubmissionStatus];
}

export default function PostSubmissionsPage() {
  const [status, setStatus] = useState<PostSubmissionFilter>("pending");
  const query = usePostSubmissions(status);
  const submissions = query.data ?? [];

  return (
    <>
      <PageHeader
        title="Post submissions"
        lede="Posts written by people outside the committee. Approving one publishes it on the blog; requesting changes sends it back to its author."
        actions={
          <Link href="/blog" className="btn">
            <ArrowLeft size={14} aria-hidden="true" />
            Back to posts
          </Link>
        }
      />

      <div className={styles.tabs} role="tablist" aria-label="Status">
        {FILTERS.map((filter) => (
          <button
            key={filter}
            type="button"
            role="tab"
            aria-selected={status === filter}
            className={
              status === filter ? `${styles.tab} ${styles.tabOn}` : styles.tab
            }
            onClick={() => setStatus(filter)}
          >
            {filterLabel(filter)}
          </button>
        ))}
      </div>

      {query.error && (
        <ErrorNotice error={query.error} onRetry={() => query.refetch()} />
      )}

      {!query.error && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Post</th>
                <th scope="col">Author</th>
                <th scope="col">Submitted</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>

            {query.isPending ? (
              <SkeletonRows rows={5} columns={5} />
            ) : (
              <tbody>
                {submissions.map((submission) => (
                  <tr key={submission.id}>
                    <td>
                      <div className={styles.postCell}>
                        <span className={styles.postTitle}>
                          {submission.title}
                        </span>
                        <span className="hint">
                          {submission.category || "No category"},{" "}
                          {submission.readingTime} min read
                        </span>
                      </div>
                    </td>
                    <td>
                      <div className={styles.postCell}>
                        <span>{submission.authorName}</span>
                        <span className="hint">{submission.authorEmail}</span>
                      </div>
                    </td>
                    <td>
                      {submission.submittedAt ? (
                        <WhenText iso={submission.submittedAt} />
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <PostStatusBadge status={submission.status} />
                    </td>
                    <td>
                      <div className="table-actions">
                        <Link
                          href={`/blog/submissions/${encodeURIComponent(submission.id)}`}
                          className="btn btn-sm"
                        >
                          {submission.status === "pending" ? "Review" : "Open"}
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            )}
          </table>

          {query.data && submissions.length === 0 && (
            <EmptyState
              title={
                status === "pending"
                  ? "Nothing is waiting."
                  : "Nothing in this view."
              }
              hint="Posts appear here when someone submits one from the public site."
            />
          )}
        </div>
      )}
    </>
  );
}
