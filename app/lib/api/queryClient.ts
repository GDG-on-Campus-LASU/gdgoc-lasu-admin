/**
 * How the QueryClient is built.
 *
 * Simpler than the website's: every page here is client-rendered behind a
 * sign-in, so there is no server prefetch to hydrate and no risk of one
 * request's cache leaking into another's. One client for the tab.
 *
 * The defaults lean the other way from the website's, too. A review queue is
 * shared — two leads may be working it at once — so refetching on focus is
 * what you want: coming back to the tab should not show a submission someone
 * else approved five minutes ago.
 */
import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "./client";

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        refetchOnWindowFocus: true,
        retry: (failureCount, error) => {
          /**
           * Never retry a 4xx. A 401 is handled by the auth layer asking for a
           * fresh token, and retrying a 403 or a 400 just repeats the same
           * refusal — three times, against a rate limiter.
           */
          if (
            error instanceof ApiError &&
            error.status >= 400 &&
            error.status < 500
          ) {
            return false;
          }
          return failureCount < 2;
        },
      },
      mutations: {
        // A failed write must not be replayed on its own. Approving twice
        // would be an expensive accident.
        retry: false,
      },
    },
  });
}

let browserQueryClient: QueryClient | undefined;

export function getQueryClient(): QueryClient {
  browserQueryClient ??= makeQueryClient();
  return browserQueryClient;
}
