'use client';

/**
 * The frame every page sits in: navigation, the signed-in account, sign-out.
 *
 * Rendered only when someone is signed in — AuthGate decides that — so this
 * component can assume an account exists and can query the API freely.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  CalendarClock,
  CalendarDays,
  Inbox,
  LayoutDashboard,
  LogOut,
  Newspaper,
  Users,
} from 'lucide-react';
import GDGMark from './GDGMark';
import { useAuth } from '../lib/auth/AuthProvider';
import { useSubmissions } from '../lib/api/hooks';
import styles from './AppShell.module.css';

const NAV = [
  { href: '/', label: 'Overview', icon: LayoutDashboard },
  { href: '/submissions', label: 'Submissions', icon: Inbox },
  { href: '/team', label: 'Team', icon: Users },
  { href: '/events', label: 'Events', icon: CalendarDays },
  { href: '/blog', label: 'Blog', icon: Newspaper },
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

  const initial = (account?.name || account?.email || '?').trim().charAt(0).toUpperCase();

  return (
    <div className={styles.frame}>
      <aside className={styles.sidebar}>
        <Link href="/" className={styles.brand}>
          <GDGMark size={34} />
          <span className={styles.brandText}>
            <strong>GDGOC LASU</strong>
            <span>Admin</span>
          </span>
        </Link>

        <nav className={styles.nav} aria-label="Sections">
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
                <Icon size={18} aria-hidden="true" />
                <span>{label}</span>
                {href === '/submissions' && pendingCount > 0 && (
                  <span className={styles.navCount}>{pendingCount}</span>
                )}
              </Link>
            );
          })}
        </nav>

        {account && (
          <div className={styles.account}>
            <span className={styles.avatar} aria-hidden="true">
              {initial}
            </span>
            <div className={styles.accountText}>
              <span className={styles.accountName}>{account.name}</span>
              <span className={styles.accountEmail}>{account.email}</span>
            </div>
            <button
              type="button"
              className={styles.signOut}
              onClick={signOut}
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </aside>

      <main className={styles.content}>{children}</main>
    </div>
  );
}
