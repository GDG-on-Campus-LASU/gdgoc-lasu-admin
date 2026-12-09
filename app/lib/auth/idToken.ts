/**
 * Reading the claims out of a Google ID token, for display and for timing.
 *
 * NOT verification. Nothing here checks the signature, and nothing here may
 * ever be treated as proof of anything: a JWT's payload is base64, not a
 * secret, so a reader could put any address they liked in it. The dashboard
 * uses these claims to print a name and to know when to re-issue the token.
 * The question "is this person an admin?" is answered by the API, which does
 * verify the signature — see /auth/me and the API's requireAdmin.
 */

export interface IdTokenClaims {
  email: string;
  name: string;
  picture?: string;
  /** Expiry, as epoch milliseconds. */
  expiresAt: number;
  /** Who the token was issued for. Handy when debugging a client id mismatch. */
  audience?: string;
}

function decodeSegment(segment: string): unknown {
  // base64url → base64, then pad. atob rejects the URL alphabet.
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');

  // The claims can hold non-ASCII (a name with an accent), so the bytes have
  // to go through a UTF-8 decode rather than being read as Latin-1.
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** The claims, or null if the string is not a readable JWT. */
export function readIdToken(token: string): IdTokenClaims | null {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;

  try {
    const payload = decodeSegment(parts[1]) as Record<string, unknown>;
    const email = typeof payload.email === 'string' ? payload.email : null;
    const exp = typeof payload.exp === 'number' ? payload.exp : null;
    if (!email || !exp) return null;

    return {
      email,
      name: typeof payload.name === 'string' && payload.name ? payload.name : email,
      ...(typeof payload.picture === 'string' ? { picture: payload.picture } : {}),
      expiresAt: exp * 1_000,
      ...(typeof payload.aud === 'string' ? { audience: payload.aud } : {}),
    };
  } catch {
    return null;
  }
}

/** Milliseconds until expiry, floored at zero. */
export function msUntilExpiry(claims: IdTokenClaims, now = Date.now()): number {
  return Math.max(0, claims.expiresAt - now);
}
