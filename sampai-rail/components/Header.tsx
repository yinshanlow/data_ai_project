'use client';
/**
 * Header, wordmark, tagline, EN/BM toggle, and the ••• More menu (top-right,
 * per user direction): Report / Record / Why live here so the bottom tab bar
 * carries exactly four tabs.
 */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useI18n } from '@/lib/i18n';
import type { Lang } from '@/lib/i18n/strings';
import { Icon } from '@/components/icons';

const MORE = [
  { href: '/report', key: 'nav.report', icon: 'report' as const },
  { href: '/record', key: 'nav.record', icon: 'record' as const },
  { href: '/why', key: 'nav.why', icon: 'why' as const },
];

export function Header() {
  const { t, lang, setLang } = useI18n();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpen(false); // close on navigation
  }, [path]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const moreActive = MORE.some((m) => path.startsWith(m.href));

  return (
    <header className="border-b" style={{ background: 'var(--raised)', borderColor: 'var(--rule)' }}>
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-4 py-3">
        <div className="min-w-0">
          <h1 className="text-lg font-bold tracking-tight" style={{ color: 'var(--ink)' }}>
            {t('app.name')}
            <span
              className="ml-1.5 rounded px-1.5 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wider"
              style={{ background: 'var(--emph)', color: 'var(--emph-ink)' }}
            >
              rail
            </span>
          </h1>
          <p className="text-[11px]" style={{ color: 'var(--ink3)' }}>{t('app.tagline')}</p>
        </div>

        <div className="flex items-center gap-2">
          <div role="group" aria-label="Language" className="flex overflow-hidden rounded-lg border" style={{ borderColor: 'var(--rule)' }}>
            {(['en', 'ms'] as Lang[]).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLang(l)}
                aria-pressed={lang === l}
                className="px-2.5 text-xs font-semibold"
                style={{
                  minHeight: 36,
                  background: lang === l ? 'var(--emph)' : 'var(--raised)',
                  color: lang === l ? 'var(--emph-ink)' : 'var(--ink2)',
                }}
              >
                {l === 'en' ? 'EN' : 'BM'}
              </button>
            ))}
          </div>

          {/* ••• More, top-right, menu drops under it */}
          <div ref={boxRef} className="relative">
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              aria-haspopup="menu"
              aria-label={t('nav.more')}
              className="flex items-center justify-center rounded-lg border text-base font-bold"
              style={{
                minHeight: 36,
                minWidth: 44,
                borderColor: 'var(--rule)',
                background: open || moreActive ? 'var(--sunk)' : 'var(--raised)',
                color: moreActive ? 'var(--ink)' : 'var(--ink2)',
              }}
            >
              <Icon name="more" size={18} label={t('nav.more')} />
            </button>
            {open && (
              <div
                role="menu"
                className="absolute right-0 top-full z-50 mt-1 w-44 overflow-hidden rounded-lg border shadow-lg"
                style={{ background: 'var(--raised)', borderColor: 'var(--rule)' }}
              >
                {MORE.map((m) => (
                  <Link
                    key={m.href}
                    role="menuitem"
                    href={m.href}
                    className="flex items-center gap-2.5 px-3 text-sm font-semibold"
                    style={{
                      minHeight: 48,
                      color: path.startsWith(m.href) ? 'var(--ink)' : 'var(--ink2)',
                      background: path.startsWith(m.href) ? 'var(--sunk)' : 'transparent',
                    }}
                  >
                    <Icon name={m.icon} size={18} />
                    {t(m.key)}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
