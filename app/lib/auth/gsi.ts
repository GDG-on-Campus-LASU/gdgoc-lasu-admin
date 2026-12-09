/**
 * The Google Identity Services script, wrapped so the rest of the app never
 * touches `window.google`.
 *
 * Why this library and not an OAuth redirect flow: the only credential the API
 * wants is a Google **ID token** (a JWT it verifies against Google's keys and
 * matches to ADMIN_EMAILS). GIS hands one straight to a callback in the
 * browser. There is no authorisation code to exchange, so there is no client
 * secret, which means this dashboard needs no server of its own.
 *
 * What that costs: an ID token lives about an hour and there is no refresh
 * token in this flow. Staying signed in is re-issuing the token, which is what
 * `promptAutoSelect` is for — see AuthProvider.
 */

/** The slice of the GIS surface this app uses. */
interface GsiIdApi {
  initialize(config: GsiInitConfig): void;
  renderButton(parent: HTMLElement, options: GsiButtonOptions): void;
  prompt(listener?: (moment: GsiPromptMoment) => void): void;
  /** Forgets the "sign me in automatically" consent. Our sign-out. */
  disableAutoSelect(): void;
  cancel(): void;
}

interface GsiInitConfig {
  client_id: string;
  callback: (response: { credential?: string; select_by?: string }) => void;
  auto_select?: boolean;
  cancel_on_tap_outside?: boolean;
  use_fedcm_for_prompt?: boolean;
  itp_support?: boolean;
  context?: 'signin' | 'signup' | 'use';
}

export interface GsiButtonOptions {
  type?: 'standard' | 'icon';
  theme?: 'outline' | 'filled_blue' | 'filled_black';
  size?: 'small' | 'medium' | 'large';
  text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
  shape?: 'rectangular' | 'pill' | 'circle' | 'square';
  logo_alignment?: 'left' | 'center';
  width?: number;
}

/**
 * Only the two predicates that still mean anything under FedCM, and both are
 * optional: the browser decides how much it will say about a prompt it chose
 * not to show, so every call site has to cope with learning nothing.
 */
export interface GsiPromptMoment {
  isNotDisplayed?: () => boolean;
  isSkippedMoment?: () => boolean;
  isDismissedMoment?: () => boolean;
  getNotDisplayedReason?: () => string;
}

declare global {
  interface Window {
    google?: { accounts?: { id?: GsiIdApi } };
  }
}

const SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
const SCRIPT_ID = 'google-identity-services';

export class GsiUnavailableError extends Error {
  constructor() {
    super(
      'Could not load Google sign-in. Check the network connection, and any extension blocking accounts.google.com.',
    );
    this.name = 'GsiUnavailableError';
  }
}

let loader: Promise<GsiIdApi> | null = null;

/**
 * Loads the script once per page and resolves with the `google.accounts.id`
 * object.
 *
 * The promise is cached rather than the result, so two components mounting at
 * the same time share one load instead of racing two script tags. A failed
 * load clears the cache so a retry can actually retry.
 */
export function loadGsi(): Promise<GsiIdApi> {
  if (typeof window === 'undefined') {
    return Promise.reject(new GsiUnavailableError());
  }

  const existing = window.google?.accounts?.id;
  if (existing) return Promise.resolve(existing);

  loader ??= new Promise<GsiIdApi>((resolve, reject) => {
    const fail = () => {
      loader = null;
      reject(new GsiUnavailableError());
    };

    const settle = () => {
      const api = window.google?.accounts?.id;
      if (api) resolve(api);
      else fail();
    };

    const alreadyInDom = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (alreadyInDom) {
      alreadyInDom.addEventListener('load', settle, { once: true });
      alreadyInDom.addEventListener('error', fail, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.addEventListener('load', settle, { once: true });
    script.addEventListener('error', fail, { once: true });
    document.head.appendChild(script);
  });

  return loader;
}

/**
 * Configures GIS. Safe to call more than once; GIS treats a repeat call as a
 * reconfiguration rather than an error.
 *
 * `auto_select` is on deliberately. A reload would otherwise mean clicking the
 * Google button again every time, because the token is kept in memory only —
 * see tokenStore.
 */
export async function initGsi(
  clientId: string,
  onCredential: (credential: string) => void,
): Promise<GsiIdApi> {
  const id = await loadGsi();

  id.initialize({
    client_id: clientId,
    callback: (response) => {
      if (response.credential) onCredential(response.credential);
    },
    auto_select: true,
    cancel_on_tap_outside: false,
    // FedCM is how Chrome intends third-party sign-in to work; the older
    // iframe path is on its way out, so there is nothing to gain by opting out.
    use_fedcm_for_prompt: true,
    itp_support: true,
    context: 'signin',
  });

  return id;
}

/**
 * Asks Google to re-issue a token for the account already chosen.
 *
 * Resolves `true` only when a prompt was actually shown or a credential is on
 * its way; `false` when the browser declined to show anything, which is the
 * signal to fall back to the sign-in button. The credential itself never comes
 * back through here — it arrives at the `callback` given to initGsi.
 */
export function promptAutoSelect(id: GsiIdApi): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (shown: boolean) => {
      if (!settled) {
        settled = true;
        resolve(shown);
      }
    };

    try {
      id.prompt((moment) => {
        try {
          if (moment.isNotDisplayed?.() || moment.isSkippedMoment?.()) {
            done(false);
            return;
          }
        } catch {
          // Under FedCM these predicates may be absent or throw. Treat an
          // unreadable moment as "something is happening" and let the timeout
          // below decide.
        }
        done(true);
      });
    } catch {
      done(false);
      return;
    }

    /**
     * FedCM may never call the listener at all. Without this the promise would
     * hang and the UI would sit on a spinner, so silence past this point counts
     * as "no credential coming".
     */
    setTimeout(() => done(false), 4_000);
  });
}

export function cancelGsi(id: GsiIdApi): void {
  try {
    id.cancel();
  } catch {
    // Nothing to cancel.
  }
}

export function forgetAccount(id: GsiIdApi): void {
  try {
    id.disableAutoSelect();
  } catch {
    // GIS not ready; there is no stored choice to forget either.
  }
}
