'use client';
/**
 * Inline citation, rule §0.1: every figure in the UI is either cited via this
 * component (or an adjacent tooltip) or computed from a real downloaded file.
 */
import { useState } from 'react';
import { useI18n } from '@/lib/i18n';

export interface SourceInfo {
  name: string;
  detail?: string;
  url?: string;
  date?: string;
}

export function Source({ source }: { source: SourceInfo }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-block align-super">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        aria-expanded={open}
        aria-label={`${t('common.source')}: ${source.name}`}
        className="text-[10px] leading-none text-zinc-400 hover:text-zinc-700 focus:text-zinc-700 focus:outline-2 focus:outline-offset-2 focus:outline-sky-600 px-1 py-1 -m-1 cursor-pointer"
      >
        i
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute left-1/2 -translate-x-1/2 bottom-full mb-1 z-50 w-64 rounded-lg border border-zinc-300 bg-white p-2 text-left text-xs font-normal normal-case tracking-normal text-zinc-800 shadow-lg"
        >
          <span className="font-semibold block">{source.name}</span>
          {source.detail && <span className="block mt-0.5 text-zinc-600">{source.detail}</span>}
          {source.date && <span className="block mt-0.5 text-zinc-500">{source.date}</span>}
          {source.url && (
            <a
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="block mt-0.5 break-all text-sky-700 underline"
            >
              {source.url}
            </a>
          )}
        </span>
      )}
    </span>
  );
}
