'use client';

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
} from '@tanstack/react-query';
import { queryKeys } from './queryKeys';
import {
  approveSubmission,
  createTeamMember,
  deleteSubmission,
  deleteTeamMember,
  fetchSubmissions,
  fetchTeam,
  fetchTenure,
  fetchUploadLimits,
  rejectSubmission,
  updateTeamMember,
  updateTenure,
  uploadImage,
} from './resources';
import type { ApiError } from './client';
import type {
  ApprovalInput,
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
} from './types';

// ── reads ───────────────────────────────────────────────────────────────────

export function useSubmissions(
  status: SubmissionFilter,
  tenure = 'all',
  enabled = true,
): UseQueryResult<SubmissionListResponse, ApiError> {
  return useQuery({
    queryKey: queryKeys.submissions.list(status, tenure),
    queryFn: () => fetchSubmissions({ status, tenure }),
    enabled,
  });
}

export function useTeam(
  tenure = 'current',
  enabled = true,
): UseQueryResult<TeamListResponse, ApiError> {
  return useQuery({
    queryKey: queryKeys.team.list(tenure),
    queryFn: () => fetchTeam(tenure),
    enabled,
  });
}

export function useTenure(enabled = true): UseQueryResult<TenureOverview, ApiError> {
  return useQuery({
    queryKey: queryKeys.tenure.overview(),
    queryFn: fetchTenure,
    // Changes once a year, when somebody on this dashboard flips it.
    staleTime: 5 * 60_000,
    enabled,
  });
}

export function useUploadLimits(enabled = true): UseQueryResult<UploadLimits, ApiError> {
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

export function useDeleteSubmission(): UseMutationResult<void, ApiError, string> {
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

export function useCreateTeamMember(): UseMutationResult<TeamMember, ApiError, TeamMemberInput> {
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

export function useDeleteTeamMember(): UseMutationResult<void, ApiError, string> {
  const invalidate = useTeamInvalidation();

  return useMutation({
    mutationFn: (id: string) => deleteTeamMember(id),
    onSuccess: invalidate,
  });
}

export function useUploadImage(): UseMutationResult<
  UploadedImage,
  ApiError,
  { file: File; prefix?: 'team' | 'events' | 'blog' }
> {
  return useMutation({
    mutationFn: ({ file, prefix }) => uploadImage(file, prefix ?? 'team'),
  });
}

// ── tenure ──────────────────────────────────────────────────────────────────

export function useUpdateTenure(): UseMutationResult<TenureUpdateResponse, ApiError, TenurePatch> {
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
