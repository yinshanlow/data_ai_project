'use client';
/**
 * Icon vocabulary. Every icon is a lucide-react glyph rendered at
 * `stroke: currentColor`, so it inherits the surrounding text colour and works
 * unchanged in light and dark themes.
 *
 * Rules that are part of the component, not decoration:
 *  - Decorative icons (one that sits beside its own label) get aria-hidden.
 *  - A standalone icon control MUST pass `label`, which becomes its aria-label.
 *  - An icon NEVER carries status by itself: every status icon in this app is
 *    rendered next to its text label (see StatusPill, provenance badges).
 */
import {
  AlertTriangle, ArrowLeft, ArrowLeftRight, ArrowUpDown, BarChart3, Bus, Camera,
  Car, Check, ChevronDown, ChevronRight, ChevronUp, CircleDot, Download, Ellipsis,
  Footprints, GraduationCap, Headphones, Building2, Home, Info, LifeBuoy, Link2,
  Mail, MapPin, Megaphone, MessageCircle, Navigation, PartyPopper, Phone, Plus,
  Repeat, ScrollText, Siren, Star, Table2, TrainFront, Trophy, Users, VolumeX, X,
  Zap, Accessibility, ShieldCheck, CircleHelp, Map as MapIcon, Pause, Play,
  type LucideIcon,
} from 'lucide-react';

export const Icons = {
  back: ArrowLeft,
  carpool: ArrowLeftRight,
  plan: Navigation,
  now: CircleDot,
  profile: Users,
  more: Ellipsis,
  report: Plus,
  record: Table2,
  why: ScrollText,
  swap: ArrowUpDown,
  chevronRight: ChevronRight,
  chevronDown: ChevronDown,
  chevronUp: ChevronUp,
  close: X,
  check: Check,
  cross: X,
  info: Info,
  alert: AlertTriangle,
  surge: Siren,
  car: Car,
  rail: TrainFront,
  bus: Bus,
  feeder: Bus,
  walk: Footprints,
  map: MapIcon,
  pin: MapPin,
  phone: Phone,
  share: Link2,
  star: Star,
  download: Download,
  analytics: BarChart3,
  official: Megaphone,
  moments: Camera,
  safety: LifeBuoy,
  campus: GraduationCap,
  employer: Building2,
  neighbourhood: Home,
  event: PartyPopper,
  leaderboard: Trophy,
  email: Mail,
  women: ShieldCheck,
  fast: Zap,
  repeat: Repeat,
  crew: Users,
  accessible: Accessibility,
  moving: Play,
  stationary: Pause,
  moodChatty: MessageCircle,
  moodQuiet: VolumeX,
  moodMusic: Headphones,
  moodAny: CircleHelp,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof Icons;

export function Icon({
  name,
  size = 16,
  label,
  className,
  strokeWidth = 2,
}: {
  name: IconName;
  size?: number;
  /** Required for a standalone control; omit only when a text label sits beside it. */
  label?: string;
  className?: string;
  strokeWidth?: number;
}) {
  const Glyph = Icons[name];
  return (
    <Glyph
      size={size}
      strokeWidth={strokeWidth}
      className={className}
      color="currentColor"
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
      style={{ flexShrink: 0, display: 'inline-block', verticalAlign: 'text-bottom' }}
    />
  );
}

/**
 * Avatar: initials on a neutral fill. Replaces the emoji avatars entirely —
 * initials scale, translate, and never render as a foreign glyph box.
 */
export function Avatar({ name, size = 30 }: { name: string; size?: number }) {
  const initials = name
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold"
      style={{
        width: size,
        height: size,
        background: 'var(--sunk)',
        color: 'var(--ink2)',
        fontSize: Math.round(size * 0.36),
        border: '1px solid var(--rule)',
      }}
    >
      {initials || '?'}
    </span>
  );
}
