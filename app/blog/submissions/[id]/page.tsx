"use client";

/**
 * Reading one submitted post and deciding what happens to it.
 *
 * The body is the API's own rendered, sanitised HTML — the same render a
 * visitor will get — not the author's Markdown run through anything in this
 * app. A stranger's text is never interpreted by dashboard code, and what the
 * reviewer reads is what the blog will show.
 *
 * Three outcomes, one at a time. "Request changes" is the one a team
 * submission does not have: the post goes back to its author with a note
 * rather than being thrown away.
 */
import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import {
  useApprovePostSubmission,
  usePostSubmission,
  useRejectPostSubmission,
  useRequestPostChanges,
} from "../../../lib/api/hooks";
import type { PostApprovalInput } from "../../../lib/api/types";
import {
  ErrorNotice,
  PageHeader,
  Spinner,
  WhenText,
} from "../../../components/ui";
import { isoDayError, slugError } from "../../../lib/validate";
import PostStatusBadge from "../PostStatusBadge";
import styles from "./page.module.css";

type Decision = "approve" | "changes" | "reject";

const DECISIONS: { value: Decision; label: string }[] = [
  { value: "approve", label: "Approve" },
  { value: "changes", label: "Request changes" },
  { value: "reject", label: "Reject" },
];

export default function ReviewPostPage() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const query = usePostSubmission(decodeURIComponent(id));
  const submission = query.data;

  const approve = useApprovePostSubmission();
  const requestChanges = useRequestPostChanges();
  const reject = useRejectPostSubmission();

  const [decision, setDecision] = useState<Decision>("approve");
  const [slug, setSlug] = useState("");
  const [category, setCategory] = useState("");
  const [date, setDate] = useState("");
  const [publish, setPublish] = useState(true);
  const [note, setNote] = useState("");

  const toQueue = () => router.push("/blog/submissions");

  const busy =
    approve.isPending || requestChanges.isPending || reject.isPending;
  const error = approve.error ?? requestChanges.error ?? reject.error ?? null;

  const slugProblem = slug.trim() ? slugError(slug.trim()) : null;
  const dateProblem = date ? isoDayError(date) : null;
  const noteProblem =
    decision === "changes" && !note.trim()
      ? "Say what needs to change. The author sees this."
      : null;

  const canDecide = submission?.status === "pending";
  const blocked =
    busy ||
    (decision === "approve" && Boolean(slugProblem || dateProblem)) ||
    Boolean(noteProblem);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!submission || blocked) return;

    if (decision === "approve") {
      const overrides: PostApprovalInput = {
        ...(slug.trim() ? { slug: slug.trim() } : {}),
        ...(category.trim() ? { category: category.trim() } : {}),
        ...(date ? { date } : {}),
        publish,
      };
      approve.mutate({ id: submission.id, overrides }, { onSuccess: toQueue });
    } else if (decision === "changes") {
      requestChanges.mutate(
        { id: submission.id, reviewNote: note.trim() },
        { onSuccess: toQueue },
      );
    } else {
      reject.mutate(
        {
          id: submission.id,
          ...(note.trim() ? { reviewNote: note.trim() } : {}),
        },
        { onSuccess: toQueue },
      );
    }
  };

  return (
    <>
      <PageHeader
        title={submission?.title ?? "Review post"}
        lede={submission ? `By ${submission.authorName}` : undefined}
        actions={
          <Link href="/blog/submissions" className="btn">
            <ArrowLeft size={14} aria-hidden="true" />
            Back to submissions
          </Link>
        }
      />

      {query.isPending && <Spinner label="Loading the submission" />}
      {query.error && (
        <ErrorNotice error={query.error} onRetry={() => query.refetch()} />
      )}

      {submission && (
        <div className={styles.layout}>
          <article className={styles.article}>
            {submission.excerpt && (
              <p className={styles.excerpt}>{submission.excerpt}</p>
            )}
            {/* Server-rendered and sanitised by the API; see the file header. */}
            <div
              className={styles.body}
              dangerouslySetInnerHTML={{ __html: submission.html ?? "" }}
            />
          </article>

          <aside className={styles.side}>
            <section className={styles.panel}>
              <h2>Author</h2>
              <p className={styles.strong}>{submission.authorName}</p>
              <p className="hint">{submission.authorEmail}</p>
              <dl className={styles.facts}>
                <div>
                  <dt>Status</dt>
                  <dd>
                    <PostStatusBadge status={submission.status} />
                  </dd>
                </div>
                <div>
                  <dt>Category</dt>
                  <dd>{submission.category || "—"}</dd>
                </div>
                <div>
                  <dt>Tags</dt>
                  <dd>
                    {submission.tags.length ? submission.tags.join(", ") : "—"}
                  </dd>
                </div>
                <div>
                  <dt>Length</dt>
                  <dd>{submission.readingTime} min read</dd>
                </div>
                {submission.submittedAt && (
                  <div>
                    <dt>Submitted</dt>
                    <dd>
                      <WhenText iso={submission.submittedAt} />
                    </dd>
                  </div>
                )}
              </dl>
              {submission.reviewNote && (
                <p className="hint">
                  <strong>Last note:</strong> {submission.reviewNote}
                </p>
              )}
              {submission.postSlug && (
                <p className="hint">
                  Published as{" "}
                  <span className="mono">/blog/{submission.postSlug}</span>
                </p>
              )}
            </section>

            {canDecide ? (
              <form className={styles.panel} onSubmit={submit} noValidate>
                <h2>Decision</h2>

                <div
                  className={styles.choices}
                  role="radiogroup"
                  aria-label="Decision"
                >
                  {DECISIONS.map(({ value, label }) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={decision === value}
                      className={
                        decision === value
                          ? `${styles.choice} ${styles.choiceOn}`
                          : styles.choice
                      }
                      onClick={() => setDecision(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {decision === "approve" && (
                  <div className="stack-sm">
                    <div className="field">
                      <label className="label" htmlFor="approve-slug">
                        URL slug
                      </label>
                      <input
                        id="approve-slug"
                        className={
                          slugProblem ? "input input-invalid" : "input"
                        }
                        value={slug}
                        placeholder="Made from the title"
                        onChange={(e) => setSlug(e.target.value)}
                      />
                      {slugProblem ? (
                        <p className="field-error">{slugProblem}</p>
                      ) : (
                        <p className="hint">
                          Leave empty to use the title. Cannot change later.
                        </p>
                      )}
                    </div>

                    <div className="field">
                      <label className="label" htmlFor="approve-category">
                        Category
                      </label>
                      <input
                        id="approve-category"
                        className="input"
                        value={category}
                        placeholder={submission.category || "Updates"}
                        onChange={(e) => setCategory(e.target.value)}
                      />
                    </div>

                    <div className="field">
                      <label className="label" htmlFor="approve-date">
                        Publication date
                      </label>
                      <input
                        id="approve-date"
                        type="date"
                        className={
                          dateProblem ? "input input-invalid" : "input"
                        }
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                      />
                      <p className="hint">
                        {dateProblem ?? "Empty: dated today."}
                      </p>
                    </div>

                    <label className={styles.check}>
                      <input
                        type="checkbox"
                        checked={publish}
                        onChange={(e) => setPublish(e.target.checked)}
                      />
                      <span>
                        <strong>Publish now</strong>
                        <span className="hint">
                          {publish
                            ? "Goes live on the blog straight away."
                            : "Saved as a draft post you can finish in Posts."}
                        </span>
                      </span>
                    </label>
                  </div>
                )}

                {decision !== "approve" && (
                  <div className="field">
                    <label className="label" htmlFor="review-note">
                      {decision === "changes"
                        ? "What needs to change"
                        : "Reason (optional)"}
                    </label>
                    <textarea
                      id="review-note"
                      className={
                        noteProblem && note
                          ? "textarea input-invalid"
                          : "textarea"
                      }
                      rows={5}
                      maxLength={1000}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder={
                        decision === "changes"
                          ? "Be specific. The author edits and resubmits."
                          : "Shown to the author."
                      }
                    />
                    <p className="hint">
                      {decision === "changes"
                        ? "The author gets the post back with this note and can resubmit it."
                        : "Rejecting is final. The author is not given a way to resubmit."}
                    </p>
                  </div>
                )}

                {error && <p className="field-error">{error.fieldSummary}</p>}

                <button
                  type="submit"
                  className={
                    decision === "reject" ? "btn btn-reject" : "btn btn-dark"
                  }
                  disabled={blocked}
                >
                  {busy
                    ? "Saving…"
                    : decision === "approve"
                      ? publish
                        ? "Approve and publish"
                        : "Approve as draft"
                      : decision === "changes"
                        ? "Send back to author"
                        : "Reject post"}
                </button>
              </form>
            ) : (
              <section className={styles.panel}>
                <h2>Decision</h2>
                <p className="hint">
                  This post is {submission.status.replace("_", " ")}, so there
                  is nothing to decide. Only posts awaiting review can be
                  approved, sent back or rejected.
                </p>
              </section>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
