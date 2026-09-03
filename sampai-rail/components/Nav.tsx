'use client';
/**
 * Bottom navigation, exactly FOUR tabs (Carpool · Plan · Now · Profile).
 * Report/Record/Why live in the ••• menu at the top-right of the header.
 * Each tab owns a colour on its active state (design handoff).
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useI18n } from '@/lib/i18n';
import { Icon } from '@/components/icons';

const TABS = [
  { href: '/carpool', key: 'nav.carpool', icon: 'carpool' as const, active: 'var(--ok)' },
  { href: '/plan', key: 'nav.plan', icon: 'plan' as const, active: 'var(--clay)' },
  { href: '/', key: 'nav.now', icon: 'now' as const, active: 'var(--info)' },
  { href: '/profile', key: 'nav.profile', icon: 'profile' as const, active: 'var(--ink)' },
];

export function Nav() {
  const path = usePathname();
  const { t } = useI18n();
  const isActive = (href: string) =>
    href === '/' ? path === '/' || path.startsWith('/line') || path.startsWith('/station') : path.startsWith(href);

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 border-t"
      style={{ background: 'var(--raised)', borderColor: 'var(--rule)' }}
      aria-label="Main"
    >
      <div className="mx-auto flex max-w-2xl">
        {TABS.map((tab) => {
          const on = isActive(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={on ? 'page' : undefined}
              className="flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 pb-2 pt-1.5"
              style={{ minHeight: 56, color: on ? tab.active : 'var(--ink3)', boxShadow: on ? `inset 0 3px 0 ${tab.active}` : 'none' }}
            >
              <Icon name={tab.icon} size={20} />
              <span className="text-[11px] font-semibold">{t(tab.key)}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
