interface GDGMarkProps {
  size?: number;
  className?: string;
}

/*
 * The Google Developer Groups bracket mark, drawn as four rounded strokes.
 *
 * Copied verbatim from the public site so the two surfaces carry the same
 * mark. The strokes read from the same `--google-*` tokens this app already
 * defines, so it inherits the palette rather than hard-coding hexes.
 */
export default function GDGMark({ size = 32, className }: GDGMarkProps) {
  const height = size * 0.56;
  return (
    <svg
      width={size}
      height={height}
      viewBox="0 0 100 56"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path d="M18 28L46 46" stroke="var(--google-blue)" strokeWidth="15" strokeLinecap="round" />
      <path d="M18 28L46 10" stroke="var(--google-red)" strokeWidth="15" strokeLinecap="round" />
      <path d="M82 28L54 46" stroke="var(--google-yellow)" strokeWidth="15" strokeLinecap="round" />
      <path d="M82 28L54 10" stroke="var(--google-green)" strokeWidth="15" strokeLinecap="round" />
    </svg>
  );
}
