'use client';
/**
 * Provenance badges, shape-first so they survive greyscale, glare and CVD
 * (design handoff): OFFICIAL solid seal · COMMUNITY outlined pill, three dots ·
 * DERIVED dashed square, "=" glyph · SEEDED dotted + 45° hatch, weaker on
 * purpose. Tapping any badge opens a bottom sheet explaining the category in
 * BM AND EN (both visible at once). COMMUNITY is never lesser than OFFICIAL.
 */
import { createContext, useContext, useState } from 'react';

export type Provenance = 'OFFICIAL' | 'COMMUNITY' | 'DERIVED' | 'SEEDED';

const EXPLAIN: Record<Provenance, { en: string; bm: string }> = {
  OFFICIAL: {
    en: 'From an operator or government feed, published data, sometimes delayed.',
    bm: 'Daripada suapan pengendali atau kerajaan, data terbitan, kadangkala lewat.',
  },
  COMMUNITY: {
    en: 'From commuter reports, live but unverified. Often the most current signal that exists.',
    bm: 'Daripada laporan komuter, langsung tetapi belum disahkan. Selalunya isyarat paling terkini yang wujud.',
  },
  DERIVED: {
    en: 'Computed by LetMeMove from open data. The arithmetic is always disclosed.',
    bm: 'Dikira oleh LetMeMove daripada data terbuka. Pengiraannya sentiasa didedahkan.',
  },
  SEEDED: {
    en: 'Demo data for this prototype, deliberately not true. Run npm run seed:clear to remove it.',
    bm: 'Data demo untuk prototaip ini, sengaja bukan benar. Jalankan npm run seed:clear untuk membuangnya.',
  },
};

const SheetCtx = createContext<(p: Provenance) => void>(() => {});

export function BadgeSheetProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState<Provenance | null>(null);
  return (
    <SheetCtx.Provider value={setOpen}>
      {children}
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" onClick={() => setOpen(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={open}
            className="w-full max-w-2xl rounded-t-2xl p-5 pb-8"
            style={{ background: 'var(--raised)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <BadgeMark p={open} />
            <p className="mt-3 text-[15px] leading-relaxed" style={{ color: 'var(--ink)' }}>{EXPLAIN[open].en}</p>
            <p className="mt-2 text-[15px] leading-relaxed" style={{ color: 'var(--ink2)' }}>{EXPLAIN[open].bm}</p>
            <button
              type="button"
              onClick={() => setOpen(null)}
              className="mt-4 w-full rounded-lg border text-[15px] font-semibold"
              style={{ minHeight: 52, borderColor: 'var(--rule)', color: 'var(--ink2)' }}
            >
              OK
            </button>
          </div>
        </div>
      )}
    </SheetCtx.Provider>
  );
}

/** The visual mark alone (no tap handler), used inside the sheet itself. */
function BadgeMark({ p }: { p: Provenance }) {
  const base: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    font: '600 10px/1.4 var(--font-ui), sans-serif',
    letterSpacing: '.1em',
    verticalAlign: '1px',
  };
  if (p === 'OFFICIAL')
    return (
      <span style={{ ...base, padding: '3px 8px 3px 6px', background: 'var(--b-off)', color: 'var(--b-off-on)', borderRadius: 2 }}>
        <span style={{ width: 9, height: 9, background: 'var(--b-off-on)', clipPath: 'polygon(50% 0,100% 35%,82% 100%,18% 100%,0 35%)' }} />
        OFFICIAL
      </span>
    );
  if (p === 'COMMUNITY')
    return (
      <span style={{ ...base, padding: '3px 9px', background: 'var(--b-com-t)', color: 'var(--b-com)', border: '1.5px solid var(--b-com-b)', borderRadius: 999 }}>
        <span style={{ display: 'flex', gap: 2 }}>
          {[0, 1, 2].map((i) => (
            <span key={i} style={{ width: 3, height: 3, borderRadius: '50%', background: 'var(--b-com)' }} />
          ))}
        </span>
        COMMUNITY
      </span>
    );
  if (p === 'DERIVED')
    return (
      <span style={{ ...base, padding: '3px 8px', color: 'var(--b-der)', border: '1.5px dashed var(--b-der-b)', borderRadius: 2 }}>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ width: 8, height: 1.5, background: 'var(--b-der)' }} />
          <span style={{ width: 8, height: 1.5, background: 'var(--b-der)' }} />
        </span>
        DERIVED
      </span>
    );
  return (
    <span
      style={{
        ...base,
        padding: '3px 8px',
        color: 'var(--b-sed)',
        border: '1.5px dotted var(--b-sed)',
        borderRadius: 2,
        background: 'repeating-linear-gradient(45deg, var(--rule2) 0 3px, transparent 3px 6px)',
      }}
    >
      SEEDED
    </span>
  );
}

export function Badge({ p }: { p: Provenance }) {
  const openSheet = useContext(SheetCtx);
  // A span with role="button", not a <button>: badges legitimately appear
  // inside other buttons/links (e.g. the stations expander), and nested
  // <button> elements are invalid HTML and break hydration.
  return (
    <span
      role="button"
      tabIndex={0}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openSheet(p);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          openSheet(p);
        }
      }}
      aria-label={`${p}, tap to explain`}
      className="cursor-help align-middle"
    >
      <BadgeMark p={p} />
    </span>
  );
}
