"use client";

/**
 * Blog posts, drafts included.
 *
 * Unlike team members and events, the API has a real admin view here:
 * `?includeDrafts=1` is admin-gated and returns unpublished work, so a draft
 * saved from this page can be found and finished later. That is why draft is
 * an ordinary toggle on the form rather than the one-way door it is on the
 * events page.
 */
import { useMemo, useState } from "react";
import Link from "next/link";
import { Inbox, Trash2 } from "lucide-react";
import { useDeletePost, usePosts, usePostSubmissions } from "../lib/api/hooks";
import type { PostMeta } from "../lib/api/types";
import Modal from "../components/Modal";
import {
  EmptyState,
  ErrorNotice,
  PageHeader,
  SkeletonRows,
} from "../components/ui";
import styles from "./page.module.css";

type Visibility = "all" | "published" | "draft";

export default function BlogPage() {
  const query = usePosts();
  const remove = useDeletePost();
  const waiting = usePostSubmissions("pending").data?.length ?? 0;

  const [deleting, setDeleting] = useState<PostMeta | null>(null);
  const [visibility, setVisibility] = useState<Visibility>("all");
  const [category, setCategory] = useState("all");

  const posts = useMemo(() => query.data?.posts ?? [], [query.data]);
  const categories = query.data?.categories ?? [];

  const draftCount = useMemo(
    () => posts.filter((post) => post.draft).length,
    [posts],
  );

  const shown = useMemo(
    () =>
      posts.filter((post) => {
        if (visibility === "published" && post.draft) return false;
        if (visibility === "draft" && !post.draft) return false;
        if (category !== "all" && post.category !== category) return false;
        return true;
      }),
    [posts, visibility, category],
  );

  return (
    <>
      <PageHeader
        title="Posts"
        lede="Everything on the public blog, plus drafts only visible here. Posts are written on the website and published from Submissions; edit here to correct one that is already live."
        actions={
          <Link href="/blog/submissions" className="btn btn-dark">
            <Inbox size={14} aria-hidden="true" />
            Submissions{waiting > 0 ? ` (${waiting})` : ""}
          </Link>
        }
      />

      <div className={styles.filters}>
        <label className={styles.inlineField}>
          <span className="label">Visibility</span>
          <select
            className="select"
            value={visibility}
            onChange={(event) =>
              setVisibility(event.target.value as Visibility)
            }
          >
            <option value="all">All posts ({posts.length})</option>
            <option value="published">
              Published ({posts.length - draftCount})
            </option>
            <option value="draft">Drafts ({draftCount})</option>
          </select>
        </label>

        <label className={styles.inlineField}>
          <span className="label">Category</span>
          <select
            className="select"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="all">Every category</option>
            {categories.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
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
                <th scope="col">Post</th>
                <th scope="col">Category</th>
                <th scope="col">Published</th>
                <th scope="col">Read</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>

            {query.isPending ? (
              <SkeletonRows rows={5} columns={5} />
            ) : (
              <tbody>
                {shown.map((post) => (
                  <tr key={post.slug}>
                    <td>
                      <div className={styles.postCell}>
                        <span className={styles.postTitle}>
                          {post.title}
                          {post.draft && (
                            <span className={styles.draftTag}>Draft</span>
                          )}
                        </span>
                        <span className="hint mono">{post.slug}</span>
                        {post.excerpt && (
                          <span className={styles.excerpt}>{post.excerpt}</span>
                        )}
                      </div>
                    </td>
                    <td>{post.category || "—"}</td>
                    <td className="mono">{post.date}</td>
                    <td className="mono">{post.readingTime} min</td>
                    <td>
                      <div className="table-actions">
                        <Link
                          href={`/blog/${encodeURIComponent(post.slug)}/edit`}
                          className="btn btn-sm"
                        >
                          Edit
                        </Link>
                        <button
                          type="button"
                          className="btn btn-sm btn-icon"
                          aria-label={`Delete ${post.title}`}
                          onClick={() => setDeleting(post)}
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

          {query.data && shown.length === 0 && (
            <EmptyState
              title={
                posts.length === 0 ? "No posts yet." : "Nothing in this view."
              }
              hint={
                posts.length === 0
                  ? "Write one and save it as a draft until it is ready."
                  : "Try another filter."
              }
            />
          )}
        </div>
      )}

      <Modal
        open={deleting !== null}
        title="Delete post"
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
                remove.mutate(deleting.slug, {
                  onSuccess: () => setDeleting(null),
                })
              }
            >
              {remove.isPending ? "Deleting…" : "Delete post"}
            </button>
          </>
        }
      >
        <div className="stack-sm">
          <p>
            This deletes <strong>{deleting?.title}</strong> and its Markdown for
            good. The blog index updates straight away.
          </p>
          <p className="hint">
            <span className="mono">/blog/{deleting?.slug}</span> will stop
            resolving. To take a post down without losing it, edit it and mark
            it a draft instead.
          </p>
          {remove.error && (
            <p className="field-error">{remove.error.fieldSummary}</p>
          )}
        </div>
      </Modal>
    </>
  );
}
