/**
 * Accents, and how to get the stored name back out of a member record.
 *
 * The API stores an accent *name* and returns `color`/`glowColor` as CSS
 * custom-property references — it never sends the name. That is right for the
 * website, which only paints, but an edit form has to pre-select the accent
 * the record actually has, so this reverses the mapping.
 *
 * The strings below are the API's own (src/lib/accents.ts). If they ever
 * change there, `accentFromColor` quietly falls back to blue rather than
 * crashing a form — a wrong default in a <select> is a far better failure than
 * a page that will not render.
 */
import type { Accent } from './api/types';
import { ACCENTS } from './api/types';

/** Exactly what the API puts in `color`. */
const COLOR_VAR: Record<Accent, string> = {
  blue: 'var(--google-blue)',
  green: 'var(--google-green)',
  red: 'var(--google-red)',
  yellow: 'var(--google-yellow)',
};

/** Literal values, for swatches — a CSS var is not usable in a canvas or SVG fill. */
export const ACCENT_HEX: Record<Accent, string> = {
  blue: '#4285F4',
  green: '#34A853',
  red: '#EA4335',
  yellow: '#FBBC05',
};

export function accentFromColor(color: string): Accent {
  const found = ACCENTS.find((name) => COLOR_VAR[name] === color.trim());
  return found ?? 'blue';
}

export function accentColor(accent: Accent): string {
  return COLOR_VAR[accent];
}
