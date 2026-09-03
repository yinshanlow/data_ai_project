'use client';
/**
 * Line status, glyph + label, distinguishable without colour (handoff):
 * filled circle Normal · hollow ring Reports coming in · triangle Confirmed ·
 * half-filled circle Recovering.
 */
import { useI18n } from '@/lib/i18n';

const COLOR: Record<string, string> = {
  normal: 'var(--ok)',
  'reports-coming-in': 'var(--warn)',
  confirmed: 'var(--bad)',
  recovering: 'var(--info)',
};
const TINT: Record<string, string> = {
  normal: 'var(--ok-t)',
  'reports-coming-in': 'var(--warn-t)',
  confirmed: 'var(--bad-t)',
  recovering: 'var(--info-t)',
};

function Glyph({ status }: { status: string }) {
  const c = COLOR[status] ?? 'var(--ink3)';
  const s: React.CSSProperties = { width: 10, height: 10, flexShrink: 0 };
  if (status === 'normal') return <span style={{ ...s, borderRadius: '50%', background: c }} />;
  if (status === 'reports-coming-in') return <span style={{ ...s, borderRadius: '50%', border: `2.5px solid ${c}`, boxSizing: 'border-box' }} />;
  if (status === 'confirmed') return <span style={{ ...s, background: c, clipPath: 'polygon(50% 0,100% 100%,0 100%)' }} />;
  return (
    <span style={{ ...s, borderRadius: '50%', border: `2px solid ${c}`, boxSizing: 'border-box', background: `linear-gradient(90deg, ${c} 50%, transparent 50%)` }} />
  );
}

export function StatusPill({ status }: { status: string }) {
  const { t } = useI18n();
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-bold"
      style={{ background: TINT[status] ?? 'var(--sunk)', color: COLOR[status] ?? 'var(--ink2)' }}
    >
      <Glyph status={status} />
      {t(`status.${status}`)}
    </span>
  );
}
