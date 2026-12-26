"use client";

/**
 * The hooks the pages use.
 *
 * Each pairs a key from queryKeys with a function from resources, so no
 * component names an endpoint or a cache key itself.
 *
 * The invalidation in here is the part worth reading. Approving a submission
 * writes to two collections — it marks the submission and creates or updates a
 * member — so it has to invalidate both trees. Miss the team tree and a lead
 * approves someone, switches to Team, and does not see them; that looks like a
 * failed approval and invites a second one.
 */
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import { queryKeys } from "./queryKeys";
import {
  approvePostSubmission,
  approveSubmission,
  deletePostSubmission,
  fetchPostSubmission,
  fetchPostSubmissions,
  rejectPostSubmission,
  requestPostChanges,
  createEvent,
  createPost,
  createTeamMember,
  deleteEvent,
  deletePost,
  deleteSubmission,
  deleteTeamMember,
  fetchEvents,
  fetchPosts,
  fetchPostSource,
  fetchSubmissions,
  fetchTeam,
  fetchTenure,
  fetchUploadLimits,
  rejectSubmission,
  updateEvent,
  updatePost,
  updateTeamMember,
  updateTenure,
  uploadImage,
} from "./resources";
import type { ApiError } from "./client";
import type {
  ApprovalInput,
  EventInput,
  EventPatch,
  GdgEvent,
  PostApprovalInput,
  PostInput,
  PostMeta,
  PostPatch,
  PostSource,
  PostSubmission,
  PostSubmissionFilter,
  PostsResponse,
  SubmissionFilter,
  SubmissionListResponse,
  TeamListResponse,
  TeamMember,
  TeamMemberInput,
  TeamMemberPatch,
  TenureOverview,
  TenurePatch,
  TenureUpdateResponse,
  UploadedImage,
  UploadLimits,
} from "./types";

// ── reads ───────────────────────────────────────────────────────────────────

export function useSubmissions(
  status: SubmissionFilter,
  tenure = "all",
  enabled = true,
): UseQueryResult<SubmissionListResponse, ApiError> {
  return useQuery({
    queryKey: queryKeys.submissions.list(status, tenure),
    queryFn: () => fetchSubmissions({ status, tenure }),
    enabled,
  });
}

export function useTeam(
  tenure = "current",
  enabled = true,
): UseQueryResult<TeamListResponse, ApiError> {
  return useQuery({
    queryKey: queryKeys.team.list(tenure),
    queryFn: () => fetchTeam(tenure),
    enabled,
  });
}

export function useTenure(
  enabled = true,
): UseQueryResult<TenureOverview, ApiError> {
  return useQuery({
    queryKey: queryKeys.tenure.overview(),
    queryFn: fetchTenure,
    // Changes once a year, when somebody on this dashboard flips it.
    staleTime: 5 * 60_000,
    enabled,
  });
}

export function useUploadLimits(
  enabled = true,
): UseQueryResult<UploadLimits, ApiError> {
  return useQuery({
    queryKey: queryKeys.uploads.limits(),
    queryFn: fetchUploadLimits,
    staleTime: Infinity,
    enabled,
  });
}

// ── submission reviews ──────────────────────────────────────────────────────

/**
 * Invalidates everything a review touches.
 *
 * Both trees, every time, rather than a surgical per-key update. A review is a
 * handful of writes a day and refetching two small lists costs nothing, while
 * a mis-targeted manual cache update on a shared queue is how two people end
 * up looking at different truths.
 */
function useReviewInvalidation() {
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.submissions.all });
    void queryClient.invalidateQueries({ queryKey: queryKeys.team.all });
    void queryClient.invalidateQueries({ queryKey: queryKeys.tenure.all });
  };
}

export function useApproveSubmission(): UseMutationResult<
  TeamMember,
  ApiError,
  { id: string; overrides?: ApprovalInput }
> {
  const invalidate = useReviewInvalidation();

  return useMutation({
    mutationFn: ({ id, overrides }) => approveSubmission(id, overrides ?? {}),
    onSuccess: invalidate,
  });
}

export function useRejectSubmission(): UseMutationResult<
  void,
  ApiError,
  { id: string; reviewNote?: string }
> {
  const invalidate = useReviewInvalidation();

  return useMutation({
    mutationFn: ({ id, reviewNote }) => rejectSubmission(id, reviewNote),
    onSuccess: invalidate,
  });
}

export function useDeleteSubmission(): UseMutationResult<
  void,
  ApiError,
  string
> {
  const invalidate = useReviewInvalidation();

  return useMutation({
    mutationFn: (id: string) => deleteSubmission(id),
    onSuccess: invalidate,
  });
}

// ── team writes ─────────────────────────────────────────────────────────────

function useTeamInvalidation() {
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.team.all });
    // Member counts per session live on the tenure overview.
    void queryClient.invalidateQueries({ queryKey: queryKeys.tenure.all });
  };
}

export function useCreateTeamMember(): UseMutationResult<
  TeamMember,
  ApiError,
  TeamMemberInput
> {
  const invalidate = useTeamInvalidation();

  return useMutation({
    mutationFn: (input: TeamMemberInput) => createTeamMember(input),
    onSuccess: invalidate,
  });
}

export function useUpdateTeamMember(): UseMutationResult<
  TeamMember,
  ApiError,
  { id: string; patch: TeamMemberPatch }
> {
  const invalidate = useTeamInvalidation();

  return useMutation({
    mutationFn: ({ id, patch }) => updateTeamMember(id, patch),
    onSuccess: invalidate,
  });
}

export function useDeleteTeamMember(): UseMutationResult<
  void,
  ApiError,
  string
> {
  const invalidate = useTeamInvalidation();

  return useMutation({
    mutationFn: (id: string) => deleteTeamMember(id),
    onSuccess: invalidate,
  });
}

export function useUploadImage(): UseMutationResult<
  UploadedImage,
  ApiError,
  { file: File; prefix?: "team" | "events" | "blog" }
> {
  return useMutation({
    mutationFn: ({ file, prefix }) => uploadImage(file, prefix ?? "team"),
  });
}

// ── events ──────────────────────────────────────────────────────────────────

export function useEvents(): UseQueryResult<GdgEvent[], ApiError> {
  return useQuery({
    queryKey: queryKeys.events.list(),
    queryFn: () => fetchEvents(),
  });
}

/**
 * Writing an event touches the public /events page and the home page, which
 * the API revalidates for us. Here there is only one list to refresh, but it
 * is invalidated by prefix so a future per-event detail query is covered too.
 */
function useEventInvalidation(): () => void {
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.events.all });
  };
}

export function useCreateEvent(): UseMutationResult<
  GdgEvent,
  ApiError,
  EventInput
> {
  const invalidate = useEventInvalidation();

  return useMutation({
    mutationFn: (input: EventInput) => createEvent(input),
    onSuccess: invalidate,
  });
}

export function useUpdateEvent(): UseMutationResult<
  GdgEvent,
  ApiError,
  { id: string; patch: EventPatch }
> {
  const invalidate = useEventInvalidation();

  return useMutation({
    mutationFn: ({ id, patch }) => updateEvent(id, patch),
    onSuccess: invalidate,
  });
}

export function useDeleteEvent(): UseMutationResult<void, ApiError, string> {
  const invalidate = useEventInvalidation();

  return useMutation({
    mutationFn: (id: string) => deleteEvent(id),
    onSuccess: invalidate,
  });
}

// ── blog posts ──────────────────────────────────────────────────────────────

export function usePosts(): UseQueryResult<PostsResponse, ApiError> {
  return useQuery({
    queryKey: queryKeys.posts.list(true),
    queryFn: () => fetchPosts(true),
  });
}

/**
 * The Markdown behind one post, for the edit form.
 *
 * `enabled` keeps it from firing until a post is actually being edited —
 * otherwise opening the page would fetch the source of every row.
 */
export function usePostSource(
  slug: string | null,
): UseQueryResult<PostSource, ApiError> {
  return useQuery({
    queryKey: queryKeys.posts.source(slug ?? ""),
    queryFn: () => fetchPostSource(slug as string),
    enabled: Boolean(slug),
  });
}

function usePostInvalidation(): () => void {
  const queryClient = useQueryClient();

  return () => {
    // Covers both list variants and every cached source, since `posts.all`
    // is a prefix of all of them.
    void queryClient.invalidateQueries({ queryKey: queryKeys.posts.all });
  };
}

export function useCreatePost(): UseMutationResult<
  PostMeta,
  ApiError,
  PostInput
> {
  const invalidate = usePostInvalidation();

  return useMutation({
    mutationFn: (input: PostInput) => createPost(input),
    onSuccess: invalidate,
  });
}

export function useUpdatePost(): UseMutationResult<
  PostMeta,
  ApiError,
  { slug: string; patch: PostPatch }
> {
  const invalidate = usePostInvalidation();

  return useMutation({
    mutationFn: ({ slug, patch }) => updatePost(slug, patch),
    onSuccess: invalidate,
  });
}

export function useDeletePost(): UseMutationResult<void, ApiError, string> {
  const invalidate = usePostInvalidation();

  return useMutation({
    mutationFn: (slug: string) => deletePost(slug),
    onSuccess: invalidate,
  });
}

// ── tenure ──────────────────────────────────────────────────────────────────

export function useUpdateTenure(): UseMutationResult<
  TenureUpdateResponse,
  ApiError,
  TenurePatch
> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (patch: TenurePatch) => updateTenure(patch),
    onSuccess: (data) => {
      // The response *is* the new overview, so seed it rather than refetch.
      queryClient.setQueryData(queryKeys.tenure.overview(), {
        current: data.current,
        openForSubmissions: data.openForSubmissions,
        tenures: data.tenures,
      } satisfies TenureOverview);

      // Changing `current` changes which members /team answers with.
      void queryClient.invalidateQueries({ queryKey: queryKeys.team.all });
    },
  });
}

// ── blog submission reviews ─────────────────────────────────────────────────

export function usePostSubmissions(
  status: PostSubmissionFilter,
): UseQueryResult<PostSubmission[], ApiError> {
  return useQuery({
    queryKey: queryKeys.postSubmissions.list(status),
    queryFn: () => fetchPostSubmissions(status),
  });
}

export function usePostSubmission(
  id: string,
): UseQueryResult<PostSubmission, ApiError> {
  return useQuery({
    queryKey: queryKeys.postSubmissions.detail(id),
    queryFn: () => fetchPostSubmission(id),
  });
}

/**
 * Both trees, as with team reviews: approving writes a submission *and* a
 * post, so the queue and the blog list must both refetch.
 */
function usePostReviewInvalidation() {
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({
      queryKey: queryKeys.postSubmissions.all,
    });
    void queryClient.invalidateQueries({ queryKey: queryKeys.posts.all });
  };
}

export function useApprovePostSubmission(): UseMutationResult<
  PostMeta,
  ApiError,
  { id: string; overrides?: PostApprovalInput }
> {
  const invalidate = usePostReviewInvalidation();

  return useMutation({
    mutationFn: ({ id, overrides }) =>
      approvePostSubmission(id, overrides ?? {}),
    onSuccess: invalidate,
  });
}

export function useRequestPostChanges(): UseMutationResult<
  void,
  ApiError,
  { id: string; reviewNote: string }
> {
  const invalidate = usePostReviewInvalidation();

  return useMutation({
    mutationFn: ({ id, reviewNote }) => requestPostChanges(id, reviewNote),
    onSuccess: invalidate,
  });
}

export function useRejectPostSubmission(): UseMutationResult<
  void,
  ApiError,
  { id: string; reviewNote?: string }
> {
  const invalidate = usePostReviewInvalidation();

  return useMutation({
    mutationFn: ({ id, reviewNote }) => rejectPostSubmission(id, reviewNote),
    onSuccess: invalidate,
  });
}

export function useDeletePostSubmission(): UseMutationResult<
  void,
  ApiError,
  string
> {
  const invalidate = usePostReviewInvalidation();

  return useMutation({
    mutationFn: (id: string) => deletePostSubmission(id),
    onSuccess: invalidate,
  });
}
