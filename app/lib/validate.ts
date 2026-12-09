/**
 * The API's own rules, restated for the browser.
 *
 * This is duplication, and it is on purpose: the point is to tell someone that
 * "2025/2027" is not a session *before* they press Approve, rather than after
 * a round trip. The API validates everything again regardless — these checks
 * are a courtesy, never the enforcement.
 *
 * Keep them in step with the API's zod schemas. Where they disagree, the API
 * wins and its message is what gets shown.
 */

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TENURE_PATTERN = /^\d{4}\/\d{4}$/;

export const MAX_SORT_ORDER = 100_000;

/** A session string, second year following the first. */
export function isTenure(value: string): boolean {
  if (!TENURE_PATTERN.test(value)) return false;
  const [first, second] = value.split('/').map(Number);
  return first !== undefined && second !== undefined && second === first + 1;
}

/** "2025/2026" → "2026/2027". For suggesting the next session to open. */
export function nextTenure(value: string): string {
  const first = Number(value.split('/')[0]);
  if (!Number.isFinite(first)) return value;
  return `${first + 1}/${first + 2}`;
}

export function tenureError(value: string): string | null {
  if (!value) return 'Give a session, e.g. 2026/2027.';
  if (!TENURE_PATTERN.test(value)) return 'Expected the form 2026/2027.';
  if (!isTenure(value)) return 'The second year must follow the first.';
  return null;
}

export function slugError(value: string): string | null {
  if (!value) return 'A slug is required.';
  if (value.length > 100) return 'Too long: 100 characters at most.';
  if (!SLUG_PATTERN.test(value)) {
    return 'Lowercase words joined by single hyphens, e.g. ada-lovelace.';
  }
  return null;
}

export function sortOrderError(value: string): string | null {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) return 'Whole numbers only.';
  if (parsed < 0 || parsed > MAX_SORT_ORDER) return `Between 0 and ${MAX_SORT_ORDER}.`;
  return null;
}

/**
 * A URL that is safe to put in an href.
 *
 * http(s) only, and the reason is not pedantry: `javascript:` in a stored
 * social link becomes script execution on the public site the moment someone
 * clicks it. The API refuses these too.
 */
export function urlError(value: string): string | null {
  if (!value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (!/^https?:$/.test(url.protocol)) return 'Must start with http:// or https://';
    if (value.trim().length > 500) return 'Too long: 500 characters at most.';
    return null;
  } catch {
    return 'Not a valid URL.';
  }
}

/** The same slug the API derives from a name, so the suggestion matches. */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}
