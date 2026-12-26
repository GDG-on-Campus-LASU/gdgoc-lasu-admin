import {
  POST_SUBMISSION_LABELS,
  type PostSubmissionStatus,
} from "../../lib/api/types";

const CLASS: Record<PostSubmissionStatus, string> = {
  pending: "badge badge-pending",
  changes_requested: "badge badge-info",
  approved: "badge badge-approved",
  rejected: "badge badge-rejected",
  draft: "badge",
};

export default function PostStatusBadge({
  status,
}: {
  status: PostSubmissionStatus;
}) {
  return (
    <span className={CLASS[status]}>{POST_SUBMISSION_LABELS[status]}</span>
  );
}
