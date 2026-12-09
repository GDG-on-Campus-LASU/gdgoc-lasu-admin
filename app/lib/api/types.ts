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
  'leads',
  'programs',
  'technical',
  'community',
  'content',
  'mentorship',
  'design',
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
  leads: 'Community Lead / Co-Lead',
  programs: 'Programs Team',
  technical: 'Technical Team',
  community: 'Community Management Team',
  content: 'Content Creation Team',
  mentorship: 'Mentorship Team',
  design: 'Design Team',
};
export type TeamCategory = (typeof TEAM_CATEGORIES)[number];

export const ACCENTS = ['blue', 'green', 'red', 'yellow'] as const;
export type Accent = (typeof ACCENTS)[number];

export const SUBMISSION_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];
export type SubmissionFilter = SubmissionStatus | 'all';

export const SOCIAL_KEYS = ['linkedin', 'twitter', 'github', 'instagram', 'website'] as const;
export type SocialKey = (typeof SOCIAL_KEYS)[number];

export type TeamSocials = Partial<Record<SocialKey, string>>;

// ── who is signed in ────────────────────────────────────────────────────────

/**
 * What /auth/me answers with. `kind` is 'machine' only for a script using
 * ADMIN_API_TOKEN, which this dashboard never does — but the field is in the
 * contract, so it is in the type.
 */
export type AdminIdentity =
  | { kind: 'person'; email: string; name: string }
  | { kind: 'machine' };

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
