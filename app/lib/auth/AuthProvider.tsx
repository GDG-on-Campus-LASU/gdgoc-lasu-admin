'use client';

/**
 * Who is signed in, and keeping them signed in.
 *
 * The whole authentication story of this dashboard is in this file, so it is
 * worth stating plainly:
 *
 * 1. Google hands the browser an **ID token** for the account a lead picks.
 * 2. The token goes to the API as `Authorization: Bearer <token>`.
 * 3. The API verifies Google's signature, checks the token was issued for our
 *    client id, and matches the email against its own ADMIN_EMAILS list.
 *
 * Step 3 is the one that matters. This component gates the UI, but gating UI
 * stops nobody: the API is on the public internet and anyone can call it with
 * curl. Nothing here is a security boundary — it decides what to render, and
 * the API decides what is allowed. That is why a 403 is shown as the API's own
 * sentence rather than being second-guessed locally.
 *
 * The awkward part of this flow is lifetime. An ID token lasts about an hour
 * and there is no refresh token, so staying signed in means asking Google for
 * a new one. We do that a couple of minutes before expiry, and again if the
 * API ever answers 401. When Google will not re-issue silently — consent
 * revoked, a different account, cookies cleared — there is nothing clever to
 * do, so the sign-in screen comes back and says why.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, GOOGLE_CLIENT_ID, API_BASE_URL, isApiConfigured, isGoogleConfigured } from '../api/client';
import { fetchMe } from '../api/resources';
import { readStoredAuthToken, setAuthToken, setUnauthorizedHandler } from '../api/tokenStore';
import {
  cancelGsi,
  forgetAccount,
  initGsi,
  promptAutoSelect,
  type GsiButtonOptions,
} from './gsi';
import { msUntilExpiry, readIdToken, type IdTokenClaims } from './idToken';

/** Renew this long before the token expires. */
const RENEW_MARGIN_MS = 2 * 60_000;

/** Never schedule a renewal closer than this, so a near-dead token renews now. */
const MIN_RENEW_DELAY_MS = 5_000;

export interface AdminAccount {
  email: string;
  name: string;
  picture?: string;
}

export type AuthStatus =
  /** Loading Google's script and trying to sign in without asking. */
  | 'starting'
  /** Waiting for the API to accept a credential we just received. */
  | 'verifying'
  | 'signedIn'
  /** No credential. The sign-in button is the only thing to show. */
  | 'signedOut'
  /** A real Google account, refused by the API's allowlist. */
  | 'denied'
  /** Nothing will work: misconfigured, or Google's script would not load. */
  | 'unavailable';

interface AuthState {
  status: AuthStatus;
  account: AdminAccount | null;
  /** Why the current status is what it is, when there is something to say. */
  message: string | null;
  /** True when a session ended on its own rather than being signed out of. */
  expired: boolean;
}

/**
 * What became of a credential.
 *
 * `final` is the one that earns its keep: a 403 or a dead API has already put
 * an explanatory state on screen, and start-up must not then prompt for an
 * account over the top of it. A plain boolean could not tell that apart from
 * "nothing was restored, carry on".
 */
type CredentialOutcome = 'accepted' | 'rejected' | 'final';

interface AuthContextValue extends AuthState {
  /** True once Google's script is configured and a button can be drawn. */
  canPrompt: boolean;
  renderButton: (element: HTMLElement, options?: GsiButtonOptions) => void;
  /** Ask Google for an account again, after a denial or an expiry. */
  retry: () => void;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * The starting state, including the two ways this app can be dead on arrival.
 *
 * Computed at first render rather than in an effect, because it is not a
 * discovery: both values are build-time constants, so a missing one is already
 * knowable before anything mounts. Setting it from an effect would render a
 * "checking your session" state that was never true.
 */
function initialState(): AuthState {
  if (!isApiConfigured()) {
    return {
      status: 'unavailable',
      account: null,
      message: 'NEXT_PUBLIC_API_BASE_URL is not set, so there is no API to sign in to.',
      expired: false,
    };
  }

  if (!isGoogleConfigured()) {
    return {
      status: 'unavailable',
      account: null,
      message: 'NEXT_PUBLIC_GOOGLE_CLIENT_ID is not set, so Google sign-in cannot start.',
      expired: false,
    };
  }

  return { status: 'starting', account: null, message: null, expired: false };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>(initialState);

  /** The configured `google.accounts.id`, once the script has loaded. */
  const gsiRef = useRef<Awaited<ReturnType<typeof initGsi>> | null>(null);
  const [gsiReady, setGsiReady] = useState(false);

  const renewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Guards against two renewals in flight — a 401 storm would start several. */
  const renewing = useRef(false);
  /**
   * Which credential is the newest. Every `handleCredential` takes a number
   * and, once its /auth/me answer is back, only acts if it is still the
   * latest. Without this a slow answer about an *older* token lands after a
   * newer one was accepted and wipes it: a stored token from the last visit
   * is checked at start-up while Google's auto-select hands over a fresh one,
   * and when the stored one is refused the late "no" clears the store and
   * signs the person straight back out.
   */
  const credentialSeq = useRef(0);
  const startedRef = useRef(false);

  const clearRenewTimer = useCallback(() => {
    if (renewTimer.current) {
      clearTimeout(renewTimer.current);
      renewTimer.current = null;
    }
  }, []);

  /**
   * Drops the credential and shows the sign-in screen.
   *
   * The query cache goes too. It holds submitter email addresses and IPs, and
   * leaving it in memory for whoever signs in next — on a shared committee
   * laptop, say — is exactly the kind of quiet data leak nobody notices.
   */
  const reset = useCallback(
    (next: { status: AuthStatus; message?: string | null; expired?: boolean }) => {
      clearRenewTimer();
      setAuthToken(null);
      queryClient.clear();
      setState({
        status: next.status,
        account: null,
        message: next.message ?? null,
        expired: next.expired ?? false,
      });
    },
    [clearRenewTimer, queryClient],
  );

  /** Asks Google, silently, for a fresh token for the same account. */
  const renew = useCallback(async (): Promise<void> => {
    const id = gsiRef.current;
    if (renewing.current) return;

    /**
     * No GSI to renew through. Reachable now that a session can be restored
     * from storage without Google's script having loaded: the restored token
     * works until its hour is up, and then there is no way to ask for another.
     * Saying so beats failing requests silently behind a working-looking page.
     */
    if (!id) {
      reset({
        status: 'signedOut',
        expired: true,
        message: 'Your sign-in expired and Google sign-in could not be reached to renew it.',
      });
      return;
    }

    renewing.current = true;
    try {
      const shown = await promptAutoSelect(id);
      /**
       * `shown: false` means the browser displayed nothing, so no credential is
       * coming. If one *is* coming, the callback handles it and this does
       * nothing — which is why there is no success branch here.
       */
      if (!shown) {
        // TEMPORARY DIAGNOSTIC — remove once the sign-in bounce is understood.
        if (process.env.NODE_ENV !== 'production') {
          console.warn('[auth-debug] renew: Google returned no credential, signing out');
        }
        reset({
          status: 'signedOut',
          expired: true,
          message: 'Your Google sign-in expired. Sign in again to carry on.',
        });
      }
    } finally {
      renewing.current = false;
    }
  }, [reset]);

  const scheduleRenewal = useCallback(
    (claims: IdTokenClaims) => {
      clearRenewTimer();
      const delay = Math.max(MIN_RENEW_DELAY_MS, msUntilExpiry(claims) - RENEW_MARGIN_MS);
      // TEMPORARY DIAGNOSTIC — remove once the sign-in bounce is understood.
      if (process.env.NODE_ENV !== 'production') {
        console.warn(
          `[auth-debug] token expires in ${Math.round(msUntilExpiry(claims) / 1000)}s, renewal scheduled in ${Math.round(delay / 1000)}s`,
        );
      }
      renewTimer.current = setTimeout(() => void renew(), delay);
    },
    [clearRenewTimer, renew],
  );

  /**
   * A credential arrived from Google. Decide whether the API accepts it.
   *
   * The token is only put in the store after /auth/me says yes, so a refused
   * credential is never attached to another request.
   */
  const handleCredential = useCallback(
    async (credential: string, options: { quiet?: boolean } = {}): Promise<CredentialOutcome> => {
      /**
       * `quiet` is for a credential restored from storage rather than handed
       * over by Google just now. A stale one is an ordinary event — the tab
       * sat open past the hour — so it must not surface as a failed sign-in.
       * It returns the status to `starting` instead, which lets start-up carry
       * on to Google's silent path and decide from there.
       */
      const ticket = ++credentialSeq.current;
      const superseded = () => ticket !== credentialSeq.current;

      const claims = readIdToken(credential);
      if (!claims) {
        if (options.quiet) {
          setAuthToken(null);
          setState({ status: 'starting', account: null, message: null, expired: false });
          return 'rejected';
        }
        reset({ status: 'signedOut', message: 'Google returned a token we could not read.' });
        return 'rejected';
      }

      /**
       * A stored token whose hour is already up is dropped here rather than
       * being sent: the API would refuse it, and the answer is knowable from
       * the claims. Only the restore path can hit this — a credential Google
       * just issued has an hour on it.
       */
      if (options.quiet && msUntilExpiry(claims) <= MIN_RENEW_DELAY_MS) {
        setAuthToken(null);
        setState({ status: 'starting', account: null, message: null, expired: false });
        return 'rejected';
      }

      setState({
        status: 'verifying',
        account: null,
        message: null,
        expired: false,
      });

      try {
        const admin = await fetchMe(credential);
        // A newer credential took over while this one was being checked.
        if (superseded()) return 'final';
        setAuthToken(credential);
        clearRenewTimer();

        setState({
          status: 'signedIn',
          account: {
            email: admin.kind === 'person' ? admin.email : claims.email,
            name: admin.kind === 'person' ? admin.name : claims.name,
            ...(claims.picture ? { picture: claims.picture } : {}),
          },
          message: null,
          expired: false,
        });

        scheduleRenewal(claims);
        return 'accepted';
      } catch (error) {
        // Same: the answer is about a token nobody is using any more.
        if (superseded()) return 'final';
        const apiError = error instanceof ApiError ? error : null;

        // 403: a genuine account that is not on the list. Say whose, and stop
        // — retrying with the same account will be refused identically.
        if (apiError?.isForbidden) {
          clearRenewTimer();
          setAuthToken(null);
          queryClient.clear();
          setState({
            status: 'denied',
            account: null,
            message: apiError.message,
            expired: false,
          });
          return 'final';
        }

        // The API being unreachable is worth saying plainly even on a restore:
        // no credential, fresh or stored, can get past a dead API.
        if (apiError?.isNetworkError) {
          reset({ status: 'unavailable', message: apiError.message });
          return 'final';
        }

        if (options.quiet) {
          setAuthToken(null);
          setState({ status: 'starting', account: null, message: null, expired: false });
          return 'rejected';
        }

        reset({
          status: 'signedOut',
          message: apiError?.message ?? 'Sign-in failed. Try again.',
        });
        return 'rejected';
      }
    },
    [clearRenewTimer, queryClient, reset, scheduleRenewal],
  );

  // ── start-up ──────────────────────────────────────────────────────────────

  useEffect(() => {
    // React runs effects twice in development; one start-up is plenty.
    if (startedRef.current) return;
    startedRef.current = true;

    // Already reported as unavailable by initialState; there is nothing to start.
    if (!isApiConfigured() || !isGoogleConfigured()) return;

    let cancelled = false;

    (async () => {
      /**
       * Restore first, and start it before Google's script rather than after:
       * the two are independent, so a reload should not sit through a CDN
       * fetch and an /auth/me round trip in series.
       */
      const stored = readStoredAuthToken();
      const restoring: Promise<CredentialOutcome> = stored
        ? handleCredential(stored, { quiet: true })
        : Promise.resolve('rejected');

      /**
       * A failure to load GSI is held rather than thrown, because the restore
       * is still in flight and its answer outranks this one: a lead with a
       * valid stored token is signed in whether or not Google's script
       * arrived, and reporting "unavailable" over a working session — purely
       * because the script lost the race — would sign them out for nothing.
       */
      let id: Awaited<ReturnType<typeof initGsi>> | null = null;
      let gsiError: unknown = null;
      try {
        id = await initGsi(GOOGLE_CLIENT_ID, (credential) => {
          void handleCredential(credential);
        });
      } catch (error) {
        gsiError = error;
      }

      if (cancelled) return;

      if (id) {
        gsiRef.current = id;
        setGsiReady(true);
      }

      const outcome = await restoring;
      if (cancelled) return;

      /**
       * `accepted` is already signed in; `final` is a denial or a dead API,
       * which has said so on screen. Either way there is nothing to ask
       * Google for, and prompting would drop an account chooser over a page
       * that needs no sign-in.
       */
      if (outcome !== 'rejected') return;

      if (!id) {
        setState({
          status: 'unavailable',
          account: null,
          message:
            gsiError instanceof Error ? gsiError.message : 'Google sign-in is unavailable.',
          expired: false,
        });
        return;
      }

      /**
       * Nothing to restore, so fall back to signing in without asking. This
       * succeeds for a lead who has signed in before and still has Google
       * cookies — best-effort, since under FedCM it may never answer, which
       * is exactly why the token is now kept across a reload.
       */
      const shown = await promptAutoSelect(id);
      if (!cancelled && !shown) {
        setState((current) =>
          current.status === 'starting'
            ? { status: 'signedOut', account: null, message: null, expired: false }
            : current,
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [handleCredential]);

  // A 401 from any request means the token was refused: try for a new one.
  useEffect(() => {
    setUnauthorizedHandler(() => void renew());
    return () => setUnauthorizedHandler(null);
  }, [renew]);

  useEffect(() => clearRenewTimer, [clearRenewTimer]);

  // ── actions ───────────────────────────────────────────────────────────────

  const renderButton = useCallback((element: HTMLElement, options?: GsiButtonOptions) => {
    const id = gsiRef.current;
    if (!id) return;

    id.renderButton(element, {
      type: 'standard',
      theme: 'filled_black',
      size: 'large',
      text: 'continue_with',
      shape: 'rectangular',
      logo_alignment: 'left',
      ...options,
    });
  }, []);

  const retry = useCallback(() => {
    const id = gsiRef.current;
    if (!id) return;

    /**
     * Forget the remembered account first. After a denial, auto-select would
     * hand back the same refused address forever; clearing it means Google
     * asks which account to use.
     */
    forgetAccount(id);
    cancelGsi(id);
    reset({ status: 'signedOut' });
    void promptAutoSelect(id);
  }, [reset]);

  const signOut = useCallback(() => {
    const id = gsiRef.current;
    if (id) {
      forgetAccount(id);
      cancelGsi(id);
    }
    reset({ status: 'signedOut' });
  }, [reset]);

  const value = useMemo<AuthContextValue>(
    () => ({
      ...state,
      canPrompt: gsiReady,
      renderButton,
      retry,
      signOut,
    }),
    [state, gsiReady, renderButton, retry, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>.');
  return value;
}

/** Where the API lives, for the sign-in screen's diagnostics. */
export { API_BASE_URL };
