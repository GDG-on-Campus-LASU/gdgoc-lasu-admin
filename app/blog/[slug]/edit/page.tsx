"use client";

/**
 * Editing a post. Waits on the Markdown source (`?source=1`) before showing
 * the form: the normal post endpoint returns rendered HTML, and saving that
 * back would overwrite the source.
 */
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ErrorNotice, PageHeader, Spinner } from "../../../components/ui";
import { usePosts, usePostSource } from "../../../lib/api/hooks";
import PostForm from "../../PostForm";
import styles from "../../form-page.module.css";

export default function EditPostPage() {
  const router = useRouter();
  const params = useParams<{ slug: string }>();
  const slug = decodeURIComponent(params.slug);

  const source = usePostSource(slug);
  const categories = usePosts().data?.categories ?? [];
  const toList = () => router.push("/blog");

  return (
    <>
      <PageHeader
        title="Edit post"
        lede={source.data?.title}
        actions={
          <Link href="/blog" className="btn">
            <ArrowLeft size={14} aria-hidden="true" />
            Back to posts
          </Link>
        }
      />
      <div className={styles.sheet}>
        {source.isPending && <Spinner label="Loading the Markdown source" />}
        {source.error && (
          <ErrorNotice error={source.error} onRetry={() => source.refetch()} />
        )}
        {source.data && (
          <PostForm
            key={source.data.slug}
            source={source.data}
            categories={categories}
            onSaved={toList}
            onCancel={toList}
          />
        )}
      </div>
    </>
  );
}
