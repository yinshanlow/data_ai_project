'use client';
/**
 * Code-first line chip (handoff): a fixed-width box holds the CODE in the
 * official line colour with the per-line computed ink; the line NAME always
 * sits in --ink on the surface. No label ever lands on the line colour,
 * Putrajaya #FFCD00 and Ampang #E57200 cannot win that contrast test, and
 * KJ/SP are too close in hue at chip size; the code does the work.
 */

/** Per-line chip ink, computed in THEME.md §1 (feed's white-for-all is wrong for 4 lines). */
const DARK_INK_LINES = new Set(['E57200', 'FFCD00', '84BD00', '00A9E0']);

export function LineChip({
  code,
  color,
  name,
  size = 'md',
}: {
  code: string;
  color: string | null; // hex without '#', from GTFS
  name?: string;
  size?: 'sm' | 'md';
}) {
  const hex = (color ?? '888888').toUpperCase();
  const ink = DARK_INK_LINES.has(hex) ? '#18181B' : '#FFFFFF';
  return (
    <span className="inline-flex items-center gap-2 align-middle">
      <span
        className="num inline-flex items-center justify-center font-bold"
        style={{
          background: `#${hex}`,
          color: ink,
          borderRadius: 4,
          minWidth: size === 'sm' ? 44 : 56,
          height: size === 'sm' ? 22 : 28,
          fontSize: size === 'sm' ? 11 : 13,
          letterSpacing: '.04em',
          padding: '0 6px',
        }}
      >
        {code}
      </span>
      {name && <span className="truncate text-sm font-bold" style={{ color: 'var(--ink)' }}>{name}</span>}
    </span>
  );
}
