"use client";

/**
 * The post body editor: Quill, a what-you-see-is-what-you-get editor.
 *
 * The API stores posts as Markdown and renders them itself, so this component
 * speaks Markdown at its edges: the initial value is converted to HTML for
 * Quill, and every edit is converted back before it leaves. Nothing else in
 * the app needs to know Quill is involved.
 *
 * It is uncontrolled after mount. Pushing the value back into Quill on each
 * keystroke would reset the cursor, and `onChange` only fires for edits the
 * person made — so opening a post and saving without touching the body never
 * rewrites its Markdown.
 *
 * What Quill can express is what survives: headings, bold, italic,
 * strikethrough, quotes, code blocks, lists and links. Markdown the toolbar
 * cannot make (tables, task lists, images) is not preserved once the body is
 * edited here.
 */
import { useEffect, useRef } from "react";
import { marked } from "marked";
import TurndownService from "turndown";
import "quill/dist/quill.snow.css";
import styles from "./RichEditor.module.css";

const turndown = new TurndownService({
  headingStyle: "atx",
  bulletListMarker: "-",
  codeBlockStyle: "fenced",
  emDelimiter: "*",
});

// Quill writes code blocks as a bare <pre>; Turndown only fences <pre><code>.
turndown.addRule("quillCodeBlock", {
  filter: (node) => node.nodeName === "PRE",
  replacement: (_content, node) =>
    `\n\n\`\`\`\n${node.textContent?.replace(/\n$/, "") ?? ""}\n\`\`\`\n\n`,
});

function toMarkdown(html: string): string {
  return turndown.turndown(html).replace(/ /g, " ").trim();
}

export default function RichEditor({
  initialMarkdown,
  onChange,
  invalid,
}: {
  initialMarkdown: string;
  onChange: (markdown: string) => void;
  invalid?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  // Latest callback without re-running the mount effect.
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let cancelled = false;
    let teardown: (() => void) | undefined;

    // Quill touches `document` on import, so it loads in the browser only.
    void import("quill").then(({ default: Quill }) => {
      if (cancelled) return;

      const mount = document.createElement("div");
      element.appendChild(mount);

      const quill = new Quill(mount, {
        theme: "snow",
        placeholder: "Start writing…",
        modules: {
          toolbar: [
            [{ header: [1, 2, 3, false] }],
            ["bold", "italic", "strike"],
            ["blockquote", "code-block"],
            [{ list: "ordered" }, { list: "bullet" }],
            ["link"],
            ["clean"],
          ],
        },
      });

      if (initialMarkdown.trim()) {
        quill.clipboard.dangerouslyPasteHTML(
          marked.parse(initialMarkdown, { async: false }),
        );
        quill.history.clear();
      }

      quill.on("text-change", (_delta, _old, source) => {
        if (source !== "user") return;
        onChangeRef.current(toMarkdown(quill.getSemanticHTML()));
      });

      teardown = () => {
        element.innerHTML = "";
      };
    });

    return () => {
      cancelled = true;
      teardown?.();
    };
    // Mount once: the initial value is deliberately not reactive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={host}
      className={invalid ? `${styles.editor} ${styles.invalid}` : styles.editor}
      aria-label="Post body"
    />
  );
}
