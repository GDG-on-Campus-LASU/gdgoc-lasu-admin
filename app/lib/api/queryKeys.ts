/**
 * Query keys in one place.
 *
 * The nesting is load-bearing: `queryKeys.submissions.all` is a prefix of
 * every submission list, so invalidating it after an approval clears the
 * pending list and the approved one together. Approving changes both, and a
 * stale "approved" tab is the kind of thing that gets a submission reviewed
 * twice.
 */

import type { SubmissionFilter } from './types';

export const queryKeys = {
  auth: {
    me: () => ['auth', 'me'] as const,
  },
  submissions: {
    all: ['submissions'] as const,
    list: (status: SubmissionFilter, tenure: string) =>
      ['submissions', 'list', status, tenure] as const,
    detail: (id: string) => ['submissions', 'detail', id] as const,
  },
  team: {
    all: ['team'] as const,
    /**
     * The tenure is always part of the key, 'all' and 'current' included.
     * "Current" is whatever the API says it is today, so caching it under a
     * resolved year would serve the wrong committee the moment that setting
     * changes.
     */
    list: (tenure: string) => ['team', 'list', tenure] as const,
  },
  tenure: {
    all: ['tenure'] as const,
    overview: () => ['tenure', 'overview'] as const,
  },
  uploads: {
    limits: () => ['uploads', 'limits'] as const,
  },
} as const;
