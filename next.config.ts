import type { NextConfig } from 'next';

/**
 * The dashboard renders nothing from the database on the server.
 *
 * Every page is behind a Google sign-in that happens in the browser, so the
 * API is called from the browser with the signed-in lead's ID token. There is
 * no server-side fetch here, which is why there are no rewrites, no secrets
 * and no `images.remotePatterns` for the API host: photos are shown with a
 * plain <img>, since next/image would route Cloudinary URLs through an
 * optimiser this app has no need for.
 */
const nextConfig: NextConfig = {
  /**
   * Admin pages must never be cached by a CDN or an intermediary. The app is
   * client-rendered behind auth, so there is no useful shared cache here, and
   * a cached shell is one more place a reviewer's data could linger.
   */
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Cache-Control', value: 'no-store, max-age=0' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
    ];
  },
};

export default nextConfig;
