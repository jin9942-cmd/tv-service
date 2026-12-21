// Data model: Series → Event (bracelet event) → Day (1A, 1B, 2, 3, Final Table) → Broadcast (stream).
// Players ↔ hands/events are many-to-many. The demo data reconstructs the real 2025 WSOP (see data/mock.ts).

// late = the broadcast hasn't started at its scheduled time · interrupted = temporarily off air (production side).
export type StreamStatus = 'live' | 'delayed' | 'vod' | 'upcoming' | 'late' | 'interrupted';
/** Who can play a piece of content: anyone, any signed-in GGPASS account, or subscribers only. */
export type Access = 'free' | 'signin' | 'subscriber';
export type DayLabel = 'Day 1A' | 'Day 1B' | 'Day 1C' | 'Day 1D' | 'Day 2' | 'Day 2A' | 'Day 2B' | 'Day 2C' | 'Day 2ABC' | 'Day 2D' | 'Day 3' | 'Day 4' | 'Day 5' | 'Day 6' | 'Day 7' | 'Day 8' | 'Final Table';
export type HandType = 'bluff' | 'herocall' | 'cooler' | 'badbeat' | 'bigpot' | 'winning';

export interface Player {
  id: string;
  name: string;
  country: string;
  /** ISO 3166-1 alpha-2, shown as a text code (no flag images). */
  cc: string;
  /** WSOP bracelets, only where confirmed (real players: unknown counts are left out, not guessed). */
  bracelets?: number;
  /** Career earnings / Player of the Year points: not shown for real players (no verified source in the demo). */
  earnings?: number;
  poyPoints?: number;
  /** Most recent finishes: event id + place. */
  recent: { eventId: string; place: number; prize: number }[];
  hue: number;
  /** Profile photo (only for the few players the demo has photos of); others show initials. */
  photo?: string;
}

export interface Series {
  id: string;
  name: string;
  venue: string;
  city: string;
  /** Local time zone of the venue. */
  tz: string;
  start: string;
  end: string;
}

export interface Day {
  id: string;
  label: DayLabel;
  /** ISO UTC start. */
  start: string;
  durationMin: number;
  status: StreamStatus;
  /** Streams for this day (main feature table + outer tables). */
  tables: TableFeed[];
  /** Defaults to subscribers only. */
  access?: Access;
}

export interface TableFeed {
  id: string;
  name: string;
  /** Main stream carries commentary; outer tables are natural sound. */
  main?: boolean;
  /** Simulated feed failure for the error state demo. */
  failing?: boolean;
  /** Broadcast delay in minutes while the day is delayed (default 30). Each table can run its own delay. */
  delayMin?: number;
  /** Table-level broadcast state while the rest of the day is on air. */
  state?: 'late' | 'interrupted';
  /** Late start: expected start (ISO UTC). */
  expected?: string;
}

export interface TourEvent {
  id: string;
  seriesId: string;
  number: number;
  name: string;
  buyIn: number;
  entrants: number;
  prizePool: number;
  firstPrize: number;
  level: number;
  remaining: number;
  /** Game played (shown with the event). */
  game: 'No-Limit Hold’em' | 'Pot-Limit Omaha' | 'Mixed Games';
  /** Starting stack (chips) — total chips in play = entrants × starting stack. */
  startingStack: number;
  /** Current blinds while the event is running (big-blind ante format). */
  blinds?: { sb: number; bb: number; ante: number };
  /** Chip leader (spoiler). */
  leaderId?: string;
  /** Winner (spoiler) once the event has finished. */
  winnerId?: string;
  featured?: boolean;
  /** Buy-in currency when not dollars (WSOP Europe: €). */
  currency?: '€';
  days: Day[];
}

export interface Hand {
  id: string;
  title: string;
  type: HandType;
  eventId: string;
  dayId: string;
  playerIds: string[];
  pot: number;
  /** Position on the day's timeline, seconds. */
  t: number;
  /** Result text — hidden in spoiler-free mode. */
  result: string;
  winnerId: string;
  views: number;
  durationSec: number;
  /** Replays: shown neutrally (no type, title or result) until watched. */
  masked?: boolean;
  access: Access;
}

export interface ArchiveItem {
  id: string;
  title: string;
  year: number;
  subtitle: string;
  durationSec: number;
  winnerId: string;
  hue: number;
  access: Access;
}

/**
 * Viewer account state. Members are GGPass accounts; paid access comes from the WSOP+ membership tier
 * (free = WSOP+ Free, automatic with every GGPass account). unlinked / deviceLimit / expired / grace keep
 * the paid tier in AppState.paidTier.
 */
export type AccountScenario = 'guest' | 'free' | 'basic' | 'premium' | 'unlinked' | 'restricted' | 'deviceLimit' | 'expired' | 'grace';
export type Platform = 'web' | 'ios' | 'android' | 'ipados' | 'androidtablet' | 'appletv' | 'androidtv' | 'roku' | 'samsung' | 'lg';
export type OverlayLevel = 'off' | 'basic' | 'pro';
export type AudioTrack = 'en' | 'natural' | 'es';
