/**
 * The admin-side contract, hand-written against gdgoc-lasu-api.
 *
 * Two things are different from the website's copy of these types, and both
 * matter:
 *
 * 1. `Submission` exists here at all. It carries an email address, a
 *    submitter IP and a reviewer's address, which is why every route serving
 *    it is admin-only. None of it belongs in a public bundle.
 * 2. A `TeamMember` from the API has `color`/`glowColor`, not the `accent`
 *    name that was stored. Editing wants the name back, so `accentFromColor`
 *    in lib/accents.ts reverses that mapping.
 *
 * Keep in step with the API's zod schemas: src/modules/team/repo.ts,
 * src/modules/team/submissions.repo.ts and src/modules/tenure/repo.ts.
 */

/**
 * The committee's teams, in the order the site lists them. Mirrors the API's
 * enum in src/modules/team/repo.ts.
 *
 * `leads` is the campus leadership — Campus Lead and Community Co-Leads —
 * rather than a team of its own.
 */
export const TEAM_CATEGORIES = [
  "leads",
  "programs",
  "technical",
  "community",
  "content",
  "mentorship",
  "design",
] as const;

/**
 * The label for a category id, falling back to the id itself.
 *
 * Takes a plain string because that is what the API returns: `category` on a
 * member or submission is not narrowed to the enum, so a record written before
 * a rename would otherwise render as "undefined" rather than as the stale
 * value it actually holds.
 */
export function categoryLabel(category: string): string {
  return (TEAM_CATEGORY_LABELS as Record<string, string>)[category] ?? category;
}

/** What to show a lead for each category id. */
export const TEAM_CATEGORY_LABELS: Record<TeamCategory, string> = {
  leads: "Community Lead / Co-Lead",
  programs: "Programs Team",
  technical: "Technical Team",
  community: "Community Management Team",
  content: "Content Creation Team",
  mentorship: "Mentorship Team",
  design: "Design Team",
};
export type TeamCategory = (typeof TEAM_CATEGORIES)[number];

export const ACCENTS = ["blue", "green", "red", "yellow"] as const;
export type Accent = (typeof ACCENTS)[number];

export const SUBMISSION_STATUSES = ["pending", "approved", "rejected"] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];
export type SubmissionFilter = SubmissionStatus | "all";

export const SOCIAL_KEYS = [
  "linkedin",
  "twitter",
  "github",
  "instagram",
  "website",
] as const;
export type SocialKey = (typeof SOCIAL_KEYS)[number];

export type TeamSocials = Partial<Record<SocialKey, string>>;

// ── who is signed in ────────────────────────────────────────────────────────

/**
 * What /auth/me answers with. `kind` is 'machine' only for a script using
 * ADMIN_API_TOKEN, which this dashboard never does — but the field is in the
 * contract, so it is in the type.
 */
export type AdminIdentity =
  { kind: "person"; email: string; name: string } | { kind: "machine" };

export interface AuthMeResponse {
  admin: AdminIdentity;
}

// ── team ────────────────────────────────────────────────────────────────────

export interface TeamMember {
  id: string;
  slug: string;
  /** Academic session this person served in, e.g. "2025/2026". */
  tenure: string;
  name: string;
  role: string;
  category: string;
  /** A `var(--...)` reference, not a literal colour. Derived from the accent. */
  color: string;
  glowColor: string;
  image?: string;
  socials: TeamSocials;
  sortOrder: number;
}

export interface TeamListResponse {
  /** Which session the API served. Null only for ?tenure=all. */
  tenure: string | null;
  members: TeamMember[];
}

export interface TeamMemberResponse {
  member: TeamMember;
}

/** POST /team. Mirrors teamMemberInput: these five are required. */
export interface TeamMemberInput {
  slug: string;
  name: string;
  role: string;
  category: TeamCategory;
  accent: Accent;
  tenure?: string;
  imageUrl?: string | null;
  socials?: TeamSocials;
  sortOrder?: number;
  published?: boolean;
}

/**
 * PATCH /team/:id. Every field optional, but an empty object is a 400 rather
 * than a no-op — the API refuses a patch that asks for nothing.
 *
 * `socials` replaces wholesale rather than merging, so send the complete
 * object you want stored.
 */
export type TeamMemberPatch = Partial<TeamMemberInput>;

// ── submissions ─────────────────────────────────────────────────────────────

export interface Submission {
  id: string;
  /** Set once approved: the member record this became. */
  memberId: string | null;
  name: string;
  role: string;
  category: string;
  email: string;
  tenure: string;
  socials: TeamSocials;
  imageUrl: string | null;
  note: string;
  status: SubmissionStatus;
  reviewNote: string;
  reviewedAt: string | null;
  /** The admin who reviewed it, or `api-token` for a script. */
  reviewedBy: string | null;
  submitterIp: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubmissionListResponse {
  tenure: string | null;
  submissions: Submission[];
}

export interface SubmissionResponse {
  submission: Submission;
}

/**
 * Overrides at approval time.
 *
 * Everything else — name, category, socials, photo — is copied from what the
 * person submitted. These are the fields the submitter had no say in: their
 * URL slug, which accent they are drawn in, where they sort, and a corrected
 * role title.
 */
export interface ApprovalInput {
  slug?: string;
  accent?: Accent;
  sortOrder?: number;
  role?: string;
  tenure?: string;
}

// ── tenure ──────────────────────────────────────────────────────────────────

/**
 * The two settings are not the same thing, and conflating them is the easy
 * mistake:
 *
 * - `current` is the committee the public site shows.
 * - `openForSubmissions` is the committee being collected.
 *
 * They differ for most of the year.
 */
export interface TenureOverview {
  current: string;
  openForSubmissions: string;
  /** Sessions that have members, newest first, with counts. */
  tenures: { tenure: string; members: number }[];
}

/**
 * PATCH /tenure also answers with how many published members the new
 * `current` session has — the check against flipping the site over to a
 * committee that is not assembled yet.
 */
export interface TenureUpdateResponse extends TenureOverview {
  publishedInCurrent: number;
}

export interface TenurePatch {
  current?: string;
  openForSubmissions?: string;
}

// ── events ──────────────────────────────────────────────────────────────────

/**
 * An event as the API *returns* it.
 *
 * Three fields are renamed on the way out, which is the whole reason this is
 * a separate interface from `EventInput`: `dateText` is served as `date`,
 * `timeText` as `time`, and the stored `accent` name as a `color` CSS var.
 * An edit form has to reverse all three — see `eventToInput`.
 *
 * `published` and `sortOrder` are *not* returned at all. They are stored, and
 * PATCH accepts them, but nothing reads them back, so a form cannot show
 * their current values. Leaving them out of a PATCH is safe: the API's schema
 * is `.partial()` with no defaults, so an omitted field is left alone.
 */
export interface GdgEvent {
  id: string;
  title: string;
  label: string;
  summary: string;
  /** Human status line, e.g. "Applications open now". Sent back as `dateText`. */
  date: string;
  dateNote: string;
  /** ISO day. Absent for rolling programmes with no single date. */
  startDate?: string;
  endDate?: string;
  /** e.g. "4:00 PM WAT". Sent back as `timeText`. */
  time?: string;
  duration: string;
  format: string;
  venue: string;
  seats: string;
  /** A `var(--google-*)` string. `accentFromColor` turns it back into a name. */
  color: string;
  highlights: string[];
  cta: { label: string; href: string };
  /**
   * Present only when the API serves its admin view (`?view=admin`, see
   * gdgoc-lasu-api docs/events-admin-spec.md). Absent against an API that
   * has not shipped it yet, so every use falls back.
   */
  accent?: Accent;
  published?: boolean;
  sortOrder?: number;
}

/**
 * An event as `GET /events?view=admin` returns it: the stored field names,
 * unrenamed, so it is also a valid PATCH body.
 */
export interface AdminEvent {
  id: string;
  title: string;
  label: string;
  summary: string;
  dateText: string;
  dateNote: string;
  startDate: string | null;
  endDate: string | null;
  timeText: string | null;
  duration: string;
  format: string;
  venue: string;
  seats: string;
  accent: Accent;
  highlights: string[];
  cta: { label: string; href: string };
  sortOrder: number;
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * POST /events. Mirrors the API's `eventInput` zod schema.
 *
 * The nullable fields are nullable on purpose: sending `null` clears a stored
 * value, where omitting the key leaves it untouched. A form that always sent
 * `''` for an empty date would fail the ISO-day regex, so empty must become
 * `null` rather than an empty string.
 */
export interface EventInput {
  /** Optional: the API derives it from the title when omitted. */
  id?: string;
  title: string;
  label: string;
  summary: string;
  dateText: string;
  dateNote?: string;
  startDate?: string | null;
  endDate?: string | null;
  timeText?: string | null;
  duration?: string;
  format?: string;
  venue?: string;
  seats?: string;
  accent: Accent;
  highlights?: string[];
  cta: { label: string; href: string };
  sortOrder?: number;
  published?: boolean;
}

/** PATCH /events/:id. `id` is the document key and is not rewritable. */
export type EventPatch = Partial<Omit<EventInput, "id">>;

export interface EventsResponse {
  /** The public shape, or the admin shape when `view=admin` is honoured. */
  events: (GdgEvent | AdminEvent)[];
}

export interface EventResponse {
  event: GdgEvent;
}

// ── blog posts ──────────────────────────────────────────────────────────────

/** A post without its body. What the list endpoint returns. */
export interface PostMeta {
  slug: string;
  title: string;
  excerpt: string;
  /** ISO day, e.g. "2026-11-28". */
  date: string;
  author: string;
  category: string;
  tags: string[];
  /** Minutes, estimated by the API from the word count. */
  readingTime: number;
  draft: boolean;
}

/** A post as the public sees it: Markdown already rendered and sanitised. */
export interface Post extends PostMeta {
  html: string;
}

/**
 * What `GET /posts/:slug?source=1` returns — the raw Markdown rather than
 * rendered HTML, and admin-only for that reason.
 *
 * An edit form must load this, never `Post`: editing the sanitised `html`
 * and saving it back would store HTML as if it were Markdown, destroying the
 * source on the first save.
 */
export interface PostSource extends PostMeta {
  markdown: string;
}

/** POST /posts. Mirrors the API's `postInput` zod schema. */
export interface PostInput {
  slug: string;
  title: string;
  excerpt?: string;
  /** ISO day, or null to let the API date it. */
  date?: string | null;
  author?: string;
  category?: string;
  tags?: string[];
  markdown: string;
  draft?: boolean;
}

/** PATCH /posts/:slug. `slug` is the document key and is not movable. */
export type PostPatch = Partial<Omit<PostInput, "slug">>;

export interface PostsResponse {
  posts: PostMeta[];
  /** Existing categories, most used first. Offered as suggestions in the form. */
  categories: string[];
}

export interface PostResponse {
  post: PostMeta;
}

export interface PostSourceResponse {
  post: PostSource;
}

// ── blog submissions ────────────────────────────────────────────────────────

/**
 * Posts written by people who are not admins, waiting on a lead.
 *
 * Contract: gdgoc-lasu-api docs/blog-submissions-spec.md. The author's email
 * is in here, which is why only admin routes serve this shape.
 */
export const POST_SUBMISSION_STATUSES = [
  "pending",
  "changes_requested",
  "approved",
  "rejected",
  "draft",
] as const;
export type PostSubmissionStatus = (typeof POST_SUBMISSION_STATUSES)[number];
export type PostSubmissionFilter = PostSubmissionStatus | "all";

export const POST_SUBMISSION_LABELS: Record<PostSubmissionStatus, string> = {
  pending: "Awaiting review",
  changes_requested: "Changes requested",
  approved: "Approved",
  rejected: "Rejected",
  draft: "Author's drafts",
};

export interface PostSubmission {
  id: string;
  title: string;
  excerpt: string;
  category: string;
  tags: string[];
  status: PostSubmissionStatus;
  /** The reviewer's feedback to the author. */
  reviewNote: string;
  /** The live post's slug, once approved. */
  postSlug: string | null;
  authorName: string;
  authorEmail: string;
  readingTime: number;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  createdAt: string;
  updatedAt: string;
  /** Detail only. */
  markdown?: string;
  /** Detail only. Server-rendered and sanitised: safe to display. */
  html?: string;
}

export interface PostSubmissionListResponse {
  submissions: PostSubmission[];
}

export interface PostSubmissionResponse {
  submission: PostSubmission;
}

/** What a reviewer may set at approval. Everything omitted is taken from the post. */
export interface PostApprovalInput {
  slug?: string;
  category?: string;
  tags?: string[];
  excerpt?: string;
  date?: string | null;
  /** false creates the post as a draft to finish later. */
  publish?: boolean;
}

// ── uploads ─────────────────────────────────────────────────────────────────

export interface UploadedImage {
  url: string;
  contentType: string;
  bytes: number;
}

export interface UploadLimits {
  maxBytes: number;
  allowedTypes: string[];
  allowedPrefixes: string[];
}

/** Every error body the API produces. */
export interface ApiErrorBody {
  error: string;
  details?: { path: string; message: string }[];
}
