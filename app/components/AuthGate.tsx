'use client';

/**
 * The sign-in screen, and the gate in front of every page.
 *
 * It renders one of five things, and which one is almost always the answer to
 * "why can't I get in?" — so each state says what happened in words a lead can
 * act on, rather than a generic failure.
 */
import { useEffect, useRef } from 'react';
import { AlertTriangle, Loader2, ShieldX } from 'lucide-react';
import { API_BASE_URL, useAuth } from '../lib/auth/AuthProvider';
import styles from './AuthGate.module.css';

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();

  if (status === 'signedIn') return <>{children}</>;

  return (
    <main className={styles.screen}>
      <div className={styles.panel}>
        <div className={styles.stripe} aria-hidden="true">
          <span style={{ backgroundColor: 'var(--google-blue)' }} />
          <span style={{ backgroundColor: 'var(--google-red)' }} />
          <span style={{ backgroundColor: 'var(--google-yellow)' }} />
          <span style={{ backgroundColor: 'var(--google-green)' }} />
        </div>

        <div className={styles.panelBody}>
          <p className="eyebrow">GDGOC LASU</p>
          <h1 className={styles.title}>Admin dashboard</h1>
          <GateBody />
        </div>
      </div>

      <p className={styles.footnote}>
        Access is decided by the API&rsquo;s admin list, not by this page. Ask a lead to add your
        address if you are refused.
      </p>
    </main>
  );
}

function GateBody() {
  const { status, message, expired } = useAuth();

  if (status === 'starting') {
    return <Working label="Checking your Google session" />;
  }

  if (status === 'verifying') {
    return <Working label="Asking the API whether you are on the admin list" />;
  }

  if (status === 'unavailable') {
    return (
      <div className="stack">
        <div className="notice notice-error">
          <AlertTriangle size={16} className="notice-icon" />
          <span>{message ?? 'Sign-in is unavailable.'}</span>
        </div>
        <p className="hint">
          API base URL: <code>{API_BASE_URL || '(unset)'}</code>
        </p>
        <p className="hint">
          If this is a fresh deployment, the API also has to allow this origin in its{' '}
          <code>CORS_ORIGINS</code>, and share the same <code>GOOGLE_CLIENT_ID</code>.
        </p>
      </div>
    );
  }

  if (status === 'denied') {
    return <Denied message={message} />;
  }

  return <SignedOut expired={expired} message={message} />;
}

function Working({ label }: { label: string }) {
  return (
    <p className={styles.working}>
      <Loader2 size={16} className={styles.spin} aria-hidden="true" />
      {label}…
    </p>
  );
}

function SignedOut({ expired, message }: { expired: boolean; message: string | null }) {
  return (
    <div className="stack">
      <p className={styles.lede}>
        Sign in with the Google account that is on the committee&rsquo;s admin list.
      </p>

      {message && (
        <div className={expired ? 'notice notice-warn' : 'notice notice-error'}>
          <AlertTriangle size={16} className="notice-icon" />
          <span>{message}</span>
        </div>
      )}

      <GoogleButton />
    </div>
  );
}

function Denied({ message }: { message: string | null }) {
  const { retry } = useAuth();

  return (
    <div className="stack">
      <div className="notice notice-error">
        <ShieldX size={16} className="notice-icon" />
        <span>{message ?? 'That account is not on the admin list.'}</span>
      </div>

      <p className="hint">
        The sign-in itself worked — the API simply does not recognise that address. A lead can add
        it to <code>ADMIN_EMAILS</code> on the API, or you can try a different account.
      </p>

      <button type="button" className="btn btn-dark" onClick={retry}>
        Use another account
      </button>
    </div>
  );
}

/**
 * Google's own button, drawn by their script into this div.
 *
 * It has to be their markup: a hand-rolled button cannot start the FedCM flow,
 * and their branding rules require the real thing. All we own is where it goes.
 */
function GoogleButton() {
  const holder = useRef<HTMLDivElement>(null);
  const { canPrompt, renderButton } = useAuth();

  useEffect(() => {
    if (!canPrompt || !holder.current) return;
    holder.current.replaceChildren();
    renderButton(holder.current, { width: 280 });
  }, [canPrompt, renderButton]);

  return (
    <div className={styles.googleSlot}>
      <div ref={holder} />
      {!canPrompt && <Working label="Loading Google sign-in" />}
    </div>
  );
}
