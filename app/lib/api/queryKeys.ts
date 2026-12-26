/**
 * Query keys in one place.
 *
 * The nesting is load-bearing: `queryKeys.submissions.all` is a prefix of
 * every submission list, so invalidating it after an approval clears the
 * pending list and the approved one together. Approving changes both, and a
 * stale "approved" tab is the kind of thing that gets a submission reviewed
 * twice.
 */

import type { SubmissionFilter } from "./types";

export const queryKeys = {
  auth: {
    me: () => ["auth", "me"] as const,
  },
  submissions: {
    all: ["submissions"] as const,
    list: (status: SubmissionFilter, tenure: string) =>
      ["submissions", "list", status, tenure] as const,
    detail: (id: string) => ["submissions", "detail", id] as const,
  },
  team: {
    all: ["team"] as const,
    list: (tenure: string) => ["team", "list", tenure] as const,
  },
  tenure: {
    all: ["tenure"] as const,
    overview: () => ["tenure", "overview"] as const,
  },
  events: {
    all: ["events"] as const,
    list: () => ["events", "list"] as const,
  },
  posts: {
    all: ["posts"] as const,
    list: (includeDrafts: boolean) => ["posts", "list", includeDrafts] as const,
    source: (slug: string) => ["posts", "source", slug] as const,
  },
  postSubmissions: {
    all: ["postSubmissions"] as const,
    list: (status: string) => ["postSubmissions", "list", status] as const,
    detail: (id: string) => ["postSubmissions", "detail", id] as const,
  },
  uploads: {
    limits: () => ["uploads", "limits"] as const,
  },
} as const;
