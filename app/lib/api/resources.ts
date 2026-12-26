/**
 * One function per endpoint, each returning the useful part of the response.
 *
 * Kept apart from the hooks so the sign-in check can call `fetchMe` directly,
 * before React Query — and before the token is in the store — without going
 * through a hook.
 */
import { api } from "./client";
import type {
  AdminIdentity,
  AdminEvent,
  EventInput,
  EventPatch,
  EventResponse,
  EventsResponse,
  GdgEvent,
  PostApprovalInput,
  PostInput,
  PostMeta,
  PostPatch,
  PostResponse,
  PostSource,
  PostSubmission,
  PostSubmissionFilter,
  PostSubmissionListResponse,
  PostSubmissionResponse,
  PostSourceResponse,
  PostsResponse,
  ApprovalInput,
  AuthMeResponse,
  Submission,
  SubmissionFilter,
  SubmissionListResponse,
  SubmissionResponse,
  TeamListResponse,
  TeamMember,
  TeamMemberInput,
  TeamMemberPatch,
  TeamMemberResponse,
  TenureOverview,
  TenurePatch,
  TenureUpdateResponse,
  UploadedImage,
  UploadLimits,
} from "./types";

// ── auth ────────────────────────────────────────────────────────────────────

/**
 * Asks the API whether it accepts this credential, and whose it is.
 *
 * The token is passed in rather than read from the store on purpose: this is
 * the call that decides whether the token is worth storing at all. A 403 here
 * carries the API's own message — "someone@gmail.com is not on the admin
 * list" — which is the only thing worth showing a lead who cannot get in.
 */
export async function fetchMe(token: string): Promise<AdminIdentity> {
  const { data } = await api.get<AuthMeResponse>("/auth/me", {
    headers: { Authorization: `Bearer ${token}` },
  });
  return data.admin;
}

// ── submissions ─────────────────────────────────────────────────────────────

/**
 * The review queue.
 *
 * `tenure` defaults to 'all' to match the API: what is waiting for review is
 * by definition for the session being collected, not the one on the site, so
 * filtering to `current` would usually show an empty queue.
 */
export async function fetchSubmissions(
  options: { status?: SubmissionFilter; tenure?: string } = {},
): Promise<SubmissionListResponse> {
  const { data } = await api.get<SubmissionListResponse>("/team/submissions", {
    params: {
      status: options.status ?? "pending",
      tenure: options.tenure ?? "all",
    },
  });
  return data;
}

export async function fetchSubmission(id: string): Promise<Submission> {
  const { data } = await api.get<SubmissionResponse>(
    `/team/submissions/${encodeURIComponent(id)}`,
  );
  return data.submission;
}

/**
 * Approves a submission, creating or updating the member record.
 *
 * Only the overrides are sent. Anything omitted is taken from the submission
 * itself, and the API picks a free slug and a balanced accent when those are
 * left out — so an approval with no overrides at all is the normal case.
 */
export async function approveSubmission(
  id: string,
  overrides: ApprovalInput = {},
): Promise<TeamMember> {
  const { data } = await api.post<TeamMemberResponse>(
    `/team/submissions/${encodeURIComponent(id)}/approve`,
    overrides,
  );
  return data.member;
}

/** Rejects it. The note is stored on the record, not emailed by the API. */
export async function rejectSubmission(
  id: string,
  reviewNote?: string,
): Promise<void> {
  await api.post(`/team/submissions/${encodeURIComponent(id)}/reject`, {
    ...(reviewNote ? { reviewNote } : {}),
  });
}

/** Deletes the record outright. For spam, not for refusals — reject those. */
export async function deleteSubmission(id: string): Promise<void> {
  await api.delete(`/team/submissions/${encodeURIComponent(id)}`);
}

// ── team ────────────────────────────────────────────────────────────────────

export async function fetchTeam(tenure = "current"): Promise<TeamListResponse> {
  const { data } = await api.get<TeamListResponse>("/team", {
    params: { tenure },
  });
  return data;
}

export async function createTeamMember(
  input: TeamMemberInput,
): Promise<TeamMember> {
  const { data } = await api.post<TeamMemberResponse>("/team", input);
  return data.member;
}

export async function updateTeamMember(
  id: string,
  patch: TeamMemberPatch,
): Promise<TeamMember> {
  const { data } = await api.patch<TeamMemberResponse>(
    `/team/${encodeURIComponent(id)}`,
    patch,
  );
  return data.member;
}

export async function deleteTeamMember(id: string): Promise<void> {
  await api.delete(`/team/${encodeURIComponent(id)}`);
}

// ── events ──────────────────────────────────────────────────────────────────

/** Either wire shape, as the rest of the app reads it. */
function normaliseEvent(raw: GdgEvent | AdminEvent): GdgEvent {
  if (!("dateText" in raw)) return raw;

  return {
    id: raw.id,
    title: raw.title,
    label: raw.label,
    summary: raw.summary,
    date: raw.dateText,
    dateNote: raw.dateNote,
    startDate: raw.startDate ?? undefined,
    endDate: raw.endDate ?? undefined,
    time: raw.timeText ?? undefined,
    duration: raw.duration,
    format: raw.format,
    venue: raw.venue,
    seats: raw.seats,
    color: `var(--google-${raw.accent})`,
    highlights: raw.highlights,
    cta: raw.cta,
    accent: raw.accent,
    published: raw.published,
    sortOrder: raw.sortOrder,
  };
}

/** Fetches the admin event list, including unpublished events. */
export async function fetchEvents(): Promise<GdgEvent[]> {
  const { data } = await api.get<EventsResponse>("/events", {
    params: { view: "admin" },
  });
  return data.events.map(normaliseEvent);
}

export async function createEvent(input: EventInput): Promise<GdgEvent> {
  const { data } = await api.post<EventResponse>("/events", input);
  return data.event;
}

export async function updateEvent(
  id: string,
  patch: EventPatch,
): Promise<GdgEvent> {
  const { data } = await api.patch<EventResponse>(
    `/events/${encodeURIComponent(id)}`,
    patch,
  );
  return data.event;
}

export async function deleteEvent(id: string): Promise<void> {
  await api.delete(`/events/${encodeURIComponent(id)}`);
}

// ── blog posts ──────────────────────────────────────────────────────────────

/**
 * The post list, drafts included.
 *
 * `includeDrafts` is admin-only at the API and answers 401 without a
 * credential — which is correct, and also why this is never called from
 * anywhere but behind the gate.
 */
export async function fetchPosts(includeDrafts = true): Promise<PostsResponse> {
  const { data } = await api.get<PostsResponse>("/posts", {
    params: includeDrafts ? { includeDrafts: 1 } : {},
  });
  return data;
}

/**
 * The raw Markdown behind a post.
 *
 * The edit form loads this rather than the rendered post: `GET /posts/:slug`
 * answers with sanitised HTML, and saving that back would store HTML in the
 * `markdown` field and lose the source for good.
 */
export async function fetchPostSource(slug: string): Promise<PostSource> {
  const { data } = await api.get<PostSourceResponse>(
    `/posts/${encodeURIComponent(slug)}`,
    {
      params: { source: 1 },
    },
  );
  return data.post;
}

export async function createPost(input: PostInput): Promise<PostMeta> {
  const { data } = await api.post<PostResponse>("/posts", input);
  return data.post;
}

export async function updatePost(
  slug: string,
  patch: PostPatch,
): Promise<PostMeta> {
  const { data } = await api.patch<PostResponse>(
    `/posts/${encodeURIComponent(slug)}`,
    patch,
  );
  return data.post;
}

export async function deletePost(slug: string): Promise<void> {
  await api.delete(`/posts/${encodeURIComponent(slug)}`);
}

// ── blog submissions ────────────────────────────────────────────────────────

export async function fetchPostSubmissions(
  status: PostSubmissionFilter = "pending",
): Promise<PostSubmission[]> {
  const { data } = await api.get<PostSubmissionListResponse>(
    "/posts/submissions",
    {
      params: { status },
    },
  );
  return data.submissions;
}

/** One submission with its rendered body, for the review page. */
export async function fetchPostSubmission(id: string): Promise<PostSubmission> {
  const { data } = await api.get<PostSubmissionResponse>(
    `/posts/submissions/${encodeURIComponent(id)}`,
  );
  return data.submission;
}

export async function approvePostSubmission(
  id: string,
  overrides: PostApprovalInput = {},
): Promise<PostMeta> {
  const { data } = await api.post<PostResponse>(
    `/posts/submissions/${encodeURIComponent(id)}/approve`,
    overrides,
  );
  return data.post;
}

/** Sends it back to its author. The note is required: it is the whole point. */
export async function requestPostChanges(
  id: string,
  reviewNote: string,
): Promise<void> {
  await api.post(
    `/posts/submissions/${encodeURIComponent(id)}/request-changes`,
    { reviewNote },
  );
}

export async function rejectPostSubmission(
  id: string,
  reviewNote?: string,
): Promise<void> {
  await api.post(`/posts/submissions/${encodeURIComponent(id)}/reject`, {
    ...(reviewNote ? { reviewNote } : {}),
  });
}

export async function deletePostSubmission(id: string): Promise<void> {
  await api.delete(`/posts/submissions/${encodeURIComponent(id)}`);
}

// ── tenure ──────────────────────────────────────────────────────────────────

export async function fetchTenure(): Promise<TenureOverview> {
  const { data } = await api.get<TenureOverview>("/tenure");
  return data;
}

export async function updateTenure(
  patch: TenurePatch,
): Promise<TenureUpdateResponse> {
  const { data } = await api.patch<TenureUpdateResponse>("/tenure", patch);
  return data;
}

// ── uploads ─────────────────────────────────────────────────────────────────

export async function fetchUploadLimits(): Promise<UploadLimits> {
  const { data } = await api.get<UploadLimits>("/uploads");
  return data;
}

/**
 * Uploads an image and returns its stored URL.
 *
 * multipart, and the Content-Type header is deliberately not set: the browser
 * has to add the multipart boundary itself, and naming the type by hand omits
 * it and breaks parsing on the server.
 */
export async function uploadImage(
  file: File,
  prefix: "team" | "events" | "blog" = "team",
): Promise<UploadedImage> {
  const form = new FormData();
  form.set("file", file);
  form.set("prefix", prefix);

  const { data } = await api.post<UploadedImage>("/uploads", form);
  return data;
}
