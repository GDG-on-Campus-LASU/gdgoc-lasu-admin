import type { Metadata } from 'next';
import { Figtree } from 'next/font/google';
import './globals.css';
import Providers from './providers';
import AuthGate from './components/AuthGate';
import AppShell from './components/AppShell';

/**
 * Figtree carries the whole dashboard, as it does the public site. Loaded as
 * the variable font with no `weight` list, the same way the site loads it:
 * listing weights asks Turbopack's font loader for several files at once, and
 * that path fails with "next/font/google queries have exactly one entry".
 */
const figtree = Figtree({
  variable: '--font-figtree',
  subsets: ['latin'],
  display: 'swap',
});

/**
 * `noindex` is not decoration. This app renders submitter email addresses, so
 * it should never turn up in a search result even if someone links to it.
 */
export const metadata: Metadata = {
  title: 'GDGOC LASU — Admin',
  description: 'Review team submissions, manage member records and the tenure rollover.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={figtree.variable}
    >
      <body>
        <Providers>
          {/*
            Every page is inside the gate, rather than each page checking for
            itself. There is no public page in this app, so the only way to see
            a route is to be signed in — and a new route added later inherits
            that without anyone remembering to wire it up.
          */}
          <AuthGate>
            <AppShell>{children}</AppShell>
          </AuthGate>
        </Providers>
      </body>
    </html>
  );
}
