import type { Metadata, Viewport } from 'next';
import { Archivo, Newsreader, Space_Grotesk } from 'next/font/google';
import './globals.css';

// Design handoff type system: UI / editorial voice / every number (README §Type)
const archivo = Archivo({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-ui' });
const newsreader = Newsreader({ subsets: ['latin'], weight: ['400', '600'], style: ['normal', 'italic'], variable: '--font-editorial' });
const spaceGrotesk = Space_Grotesk({ subsets: ['latin'], weight: ['500', '700'], variable: '--font-num' });
import { I18nProvider } from '@/lib/i18n';
import { BadgeSheetProvider } from '@/components/Badge';
import { Header } from '@/components/Header';
import { Nav } from '@/components/Nav';
import { PushPollBanner } from '@/components/PushPollBanner';
import { NotificationBanner } from '@/components/NotificationBanner';

export const metadata: Metadata = {
  title: 'LetMeMove, get to the office on time',
  description:
    'Klang Valley transit + carpool: live buses, train status, journey planner, and shared rides.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${archivo.variable} ${newsreader.variable} ${spaceGrotesk.variable}`}>
      <body className="antialiased">
        <I18nProvider>
          <BadgeSheetProvider>
          <Header />
          <PushPollBanner />
          <NotificationBanner />
          <main className="mx-auto max-w-2xl px-4 pb-24 pt-4">{children}</main>
          <Nav />
          </BadgeSheetProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
