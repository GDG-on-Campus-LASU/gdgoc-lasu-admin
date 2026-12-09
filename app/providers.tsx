'use client';

/**
 * Client providers, mounted once in the root layout.
 *
 * Order matters: AuthProvider calls useQueryClient — it clears the cache on
 * sign-out so one lead's queue is not left in memory for the next — so it has
 * to sit inside QueryClientProvider.
 */
import { QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { getQueryClient } from './lib/api/queryClient';
import { AuthProvider } from './lib/auth/AuthProvider';

export default function Providers({ children }: { children: React.ReactNode }) {
  const queryClient = getQueryClient();

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{children}</AuthProvider>
      {process.env.NODE_ENV !== 'production' && <ReactQueryDevtools initialIsOpen={false} />}
    </QueryClientProvider>
  );
}
