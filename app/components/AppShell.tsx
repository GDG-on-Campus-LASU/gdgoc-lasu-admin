'use client';

/**
 * The frame every page sits in: navigation, the signed-in account, sign-out.
 *
 * Rendered only when someone is signed in — AuthGate decides that — so this
 * component can assume an account exists and can query the API freely.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CalendarClock, Inbox, LayoutDashboard, LogOut, Users } from 'lucide-react';
import { useAuth } from '../lib/auth/AuthProvider';
import { useSubmissions } from '../lib/api/hooks';
import styles from './AppShell.module.css';

const NAV = [
  { href: '/', label: 'Overview', icon: LayoutDashboard },
  { href: '/submissions', label: 'Submissions', icon: Inbox },
  { href: '/team', label: 'Team', icon: Users },
  { href: '/tenure', label: 'Tenure', icon: CalendarClock },
] as const;

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { account, signOut } = useAuth();

  /**
   * The same query the submissions page uses, so switching to that page is
   * instant and the badge can never disagree with the list it points at.
   */
  const pending = useSubmissions('pending');
  const pendingCount = pending.data?.submissions.length ?? 0;

  return (
    <div className={styles.frame}>
      <header className={styles.topbar}>
        <Link href="/" className={styles.brand}>
          <span className={styles.brandDots} aria-hidden="true">
            <i style={{ backgroundColor: 'var(--google-blue)' }} />
            <i style={{ backgroundColor: 'var(--google-red)' }} />
            <i style={{ backgroundColor: 'var(--google-yellow)' }} />
            <i style={{ backgroundColor: 'var(--google-green)' }} />
          </span>
          <span className={styles.brandText}>
            GDGOC LASU <strong>Admin</strong>
          </span>
        </Link>

        <div className="spacer" />

        {account && (
          <div className={styles.account}>
            <span className={styles.accountName}>{account.name}</span>
            <span className={styles.accountEmail}>{account.email}</span>
          </div>
        )}

        <button type="button" className="btn btn-sm" onClick={signOut}>
          <LogOut size={13} aria-hidden="true" />
          Sign out
        </button>
      </header>

      <div className={styles.main}>
        <nav className={styles.sidebar} aria-label="Sections">
          {NAV.map(({ href, label, icon: Icon }) => {
            // Exact match for the overview, prefix for the rest, so a future
            // /team/:id page keeps Team highlighted.
            const active = href === '/' ? pathname === '/' : pathname.startsWith(href);

            return (
              <Link
                key={href}
                href={href}
                className={active ? `${styles.navItem} ${styles.navItemActive}` : styles.navItem}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{label}</span>
                {href === '/submissions' && pendingCount > 0 && (
                  <span className={styles.navCount}>{pendingCount}</span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className={styles.content}>{children}</div>
      </div>
    </div>
  );
}
