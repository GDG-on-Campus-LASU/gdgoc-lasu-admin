/**
 * Where the axios interceptor finds the current token, and how it reports a
 * rejected one.
 *
 * A module-level holder rather than React state, because the thing that needs
 * the token is an interceptor — it runs outside the component tree and cannot
 * call a hook. AuthProvider owns the value and pushes it here; the client only
 * ever reads.
 *
 * Not a cookie: the token is a bearer credential for the whole admin API, and
 * a cookie would be sent on every request to the origin whether or not the
 * app asked for it. It is mirrored into `sessionStorage`, which has the same
 * lifetime a bare variable had — per tab, gone when the tab closes — but
 * survives a reload, so a refresh no longer depends on Google re-issuing a
 * token silently. That silent re-issue is best-effort: under FedCM it may
 * never answer, which used to drop a signed-in lead back to the sign-in
 * screen on every F5.
 *
 * The mirror is not a trust boundary. A restored token is replayed through
 * /auth/me before anything is rendered for it, exactly like a fresh one, so
 * an edited or stale entry buys nothing.
 */

const STORAGE_KEY = 'gdgoc-admin.idToken';

let token: string | null = null;
let onRejected: (() => void) | null = null;

/**
 * Storage access is wrapped because it throws rather than degrades: a browser
 * set to block site data makes a bare `sessionStorage` read a hard error, and
 * losing the token then is survivable where crashing the provider is not.
 */
function withStorage<T>(action: (store: Storage) => T, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    return action(window.sessionStorage);
  } catch {
    return fallback;
  }
}

export function setAuthToken(next: string | null): void {
  token = next;
  withStorage((store) => {
    if (next) store.setItem(STORAGE_KEY, next);
    else store.removeItem(STORAGE_KEY);
  }, undefined);
}

/**
 * The token left by an earlier page load, if there is one.
 *
 * Only AuthProvider's start-up calls this. It deliberately does not populate
 * the in-memory token: that happens once /auth/me has accepted the value, so
 * the interceptor can never attach a credential the API has not just vouched
 * for.
 */
export function readStoredAuthToken(): string | null {
  return withStorage((store) => store.getItem(STORAGE_KEY), null);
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
