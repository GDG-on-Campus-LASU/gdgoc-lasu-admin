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
import { setAuthToken, setUnauthorizedHandler } from '../api/tokenStore';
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
    if (!id || renewing.current) return;

    renewing.current = true;
    try {
      const shown = await promptAutoSelect(id);
      /**
       * `shown: false` means the browser displayed nothing, so no credential is
       * coming. If one *is* coming, the callback handles it and this does
       * nothing — which is why there is no success branch here.
       */
      if (!shown) {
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
    async (credential: string) => {
      const claims = readIdToken(credential);
      if (!claims) {
        reset({ status: 'signedOut', message: 'Google returned a token we could not read.' });
        return;
      }

      setState({
        status: 'verifying',
        account: null,
        message: null,
        expired: false,
      });

      try {
        const admin = await fetchMe(credential);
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
      } catch (error) {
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
          return;
        }

        if (apiError?.isNetworkError) {
          reset({ status: 'unavailable', message: apiError.message });
          return;
        }

        reset({
          status: 'signedOut',
          message: apiError?.message ?? 'Sign-in failed. Try again.',
        });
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
      try {
        const id = await initGsi(GOOGLE_CLIENT_ID, (credential) => {
          void handleCredential(credential);
        });
        if (cancelled) return;

        gsiRef.current = id;
        setGsiReady(true);

        /**
         * Try to sign in without asking. This succeeds for a lead who has
         * signed in before and still has Google cookies, which is what makes a
         * page reload cheap despite the token living only in memory.
         */
        const shown = await promptAutoSelect(id);
        if (!cancelled && !shown) {
          setState((current) =>
            current.status === 'starting'
              ? { status: 'signedOut', account: null, message: null, expired: false }
              : current,
          );
        }
      } catch (error) {
        if (cancelled) return;
        setState({
          status: 'unavailable',
          account: null,
          message: error instanceof Error ? error.message : 'Google sign-in is unavailable.',
          expired: false,
        });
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
