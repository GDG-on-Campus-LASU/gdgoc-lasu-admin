"use client";

/**
 * Editing a post that is already published.
 *
 * This dashboard does not write posts. Everyone — committee included — writes
 * on the website's public page and goes through the review queue, so the only
 * authoring surface is there and there is no second one to keep in step. What
 * is left here is maintenance: fixing a typo or a date on something already
 * live, which never was review work.
 *
 * The one thing that must not go wrong: **editing loads the Markdown source,
 * never the rendered post.** `GET /posts/:slug` answers with sanitised HTML,
 * and saving that back would store HTML in the `markdown` field and destroy
 * the source on the first save. So an edit waits on `?source=1` before the
 * form is usable, and the form is not rendered until it arrives.
 *
 * The body is edited in Quill and converted to and from Markdown at the edge
 * (see RichEditor). Only what changed is sent, and the API validates it again.
 */
import { useMemo, useState } from "react";
import { useUpdatePost } from "../lib/api/hooks";
import type { PostPatch, PostSource } from "../lib/api/types";
import { isoDayError } from "../lib/validate";
import RichEditor from "./RichEditor";
import styles from "./PostForm.module.css";

interface FormState {
  slug: string;
  title: string;
  excerpt: string;
  date: string;
  author: string;
  category: string;
  tags: string;
  markdown: string;
  draft: boolean;
}

/** Tags are one comma-separated field in the form, a list to the API. */
function parseTags(value: string): string[] {
  return [
    ...new Set(
      value
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  ];
}

function initialState(source: PostSource): FormState {
  return {
    slug: source.slug,
    title: source.title,
    excerpt: source.excerpt,
    date: source.date,
    author: source.author,
    category: source.category,
    tags: source.tags.join(", "),
    markdown: source.markdown,
    draft: source.draft,
  };
}

export default function PostForm({
  source,
  categories,
  onSaved,
  onCancel,
}: {
  source: PostSource;
  categories: string[];
  onSaved: () => void;
  onCancel: () => void;
}) {
  const update = useUpdatePost();

  const [form, setForm] = useState<FormState>(() => initialState(source));

  const busy = update.isPending;
  const writeError = update.error ?? null;

  // The slug is the post's id and its public URL, so it is not editable here.
  const errors = useMemo(
    () => ({
      title: form.title.trim() ? null : "A title is required.",
      date: isoDayError(form.date),
      markdown: form.markdown.trim() ? null : "A post needs a body.",
    }),
    [form],
  );

  const invalid = Object.values(errors).some(Boolean);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  /** Rough parity with the API's own estimate, for the word-count hint. */
  const words = useMemo(
    () => form.markdown.trim().split(/\s+/).filter(Boolean).length,
    [form.markdown],
  );

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (invalid || busy) return;

    const tags = parseTags(form.tags);
    const date = form.date.trim() ? form.date.trim() : null;

    const patch: PostPatch = {};
    if (form.title.trim() !== source.title) patch.title = form.title.trim();
    if (form.excerpt.trim() !== source.excerpt)
      patch.excerpt = form.excerpt.trim();
    if ((date ?? "") !== source.date) patch.date = date;
    if (form.author.trim() !== source.author) patch.author = form.author.trim();
    if (form.category.trim() !== source.category)
      patch.category = form.category.trim();
    // One field to the API: compared and sent whole, never merged.
    if (JSON.stringify(tags) !== JSON.stringify(source.tags)) patch.tags = tags;
    if (form.markdown !== source.markdown) patch.markdown = form.markdown;
    if (form.draft !== source.draft) patch.draft = form.draft;

    if (Object.keys(patch).length === 0) {
      onSaved();
      return;
    }

    update.mutate({ slug: source.slug, patch }, { onSuccess: onSaved });
  };

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <div className={styles.meta}>
        <div className="field">
          <label className="label" htmlFor="post-title">
            Title
          </label>
          <input
            id="post-title"
            className={errors.title ? "input input-invalid" : "input"}
            value={form.title}
            onChange={(e) => set("title", e.target.value)}
          />
          {errors.title && <p className="field-error">{errors.title}</p>}
        </div>

        <div className="field">
          <label className="label" htmlFor="post-slug">
            Slug
          </label>
          <input id="post-slug" className="input" value={form.slug} disabled />
          <p className="hint">Fixed once created: it is the post’s URL.</p>
        </div>
      </div>

      <div className="field">
        <label className="label" htmlFor="post-excerpt">
          Excerpt
        </label>
        <textarea
          id="post-excerpt"
          className="textarea"
          value={form.excerpt}
          rows={2}
          maxLength={600}
          placeholder="The summary shown on the blog index."
          onChange={(e) => set("excerpt", e.target.value)}
        />
        <p className="hint">
          {form.excerpt.length} of 600. Left empty, the index shows nothing.
        </p>
      </div>

      <div className={styles.meta3}>
        <div className="field">
          <label className="label" htmlFor="post-date">
            Date
          </label>
          <input
            id="post-date"
            type="date"
            className={errors.date ? "input input-invalid" : "input"}
            value={form.date}
            onChange={(e) => set("date", e.target.value)}
          />
          {errors.date && <p className="field-error">{errors.date}</p>}
        </div>

        <div className="field">
          <label className="label" htmlFor="post-author">
            Author
          </label>
          <input
            id="post-author"
            className="input"
            value={form.author}
            placeholder="Who wrote it"
            onChange={(e) => set("author", e.target.value)}
          />
        </div>

        <div className="field">
          <label className="label" htmlFor="post-category">
            Category
          </label>
          <input
            id="post-category"
            className="input"
            value={form.category}
            list="post-categories"
            placeholder="Engineering"
            onChange={(e) => set("category", e.target.value)}
          />
          {/* Existing categories as suggestions, while still allowing a new one. */}
          <datalist id="post-categories">
            {categories.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </div>
      </div>

      <div className="field">
        <label className="label" htmlFor="post-tags">
          Tags
        </label>
        <input
          id="post-tags"
          className="input"
          value={form.tags}
          placeholder="react, community, beginners"
          onChange={(e) => set("tags", e.target.value)}
        />
        <p className="hint">
          Separated by commas. Up to 25; duplicates are dropped.
        </p>
      </div>

      <div className="field">
        <span className="label">Body</span>
        <RichEditor
          initialMarkdown={form.markdown}
          invalid={Boolean(errors.markdown)}
          onChange={(markdown) => set("markdown", markdown)}
        />
        {errors.markdown ? (
          <p className="field-error">{errors.markdown}</p>
        ) : (
          <p className="hint">
            {words} {words === 1 ? "word" : "words"}, about{" "}
            {Math.max(1, Math.round(words / 200))} min to read.
          </p>
        )}
      </div>

      <label className={styles.draft}>
        <input
          type="checkbox"
          checked={form.draft}
          onChange={(e) => set("draft", e.target.checked)}
        />
        <span>
          <strong>Draft</strong>
          <span className="hint">
            {form.draft
              ? "Hidden from the public blog and the sitemap. Still listed here, so you can come back to it."
              : "Live on the public blog as soon as you save."}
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
          disabled={busy || invalid}
        >
          {busy
            ? "Saving…"
            : source
              ? "Save changes"
              : form.draft
                ? "Save draft"
                : "Publish post"}
        </button>
      </div>
    </form>
  );
}
