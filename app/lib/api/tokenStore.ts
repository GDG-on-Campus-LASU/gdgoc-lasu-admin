/**
 * Where the axios interceptor finds the current token, and how it reports a
 * rejected one.
 *
 * A module-level holder rather than React state, because the thing that needs
 * the token is an interceptor — it runs outside the component tree and cannot
 * call a hook. AuthProvider owns the value and pushes it here; the client only
 * ever reads.
 *
 * Deliberately a variable and not sessionStorage or a cookie: the token is a
 * bearer credential for the whole admin API, and in memory it dies with the
 * tab. The cost is re-issuing it after a reload, which Google does silently
 * for an account that has already consented.
 */

let token: string | null = null;
let onRejected: (() => void) | null = null;

export function setAuthToken(next: string | null): void {
  token = next;
}

export function getAuthToken(): string | null {
  return token;
}

/**
 * Registers what to do when the API refuses the token: AuthProvider uses it to
 * try for a fresh one, and to fall back to the sign-in screen if that fails.
 *
 * One listener, not a list. There is exactly one auth state in this app, and a
 * second subscriber would mean two things disagreeing about whether anyone is
 * signed in.
 */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onRejected = handler;
}

export function reportUnauthorized(): void {
  onRejected?.();
}
