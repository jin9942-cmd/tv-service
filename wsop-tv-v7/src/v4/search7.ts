// Search on v7: one index over what Browse shows (players, events, videos) plus the broadcasts still to come on the
// Schedule. Results are grouped Players, Events, Videos and open the same pages as elsewhere in the app:
//   player → the player page (as from Browse) · event → the series page, at that event · video → its detail page
//   (a live broadcast opens the player). Broadcasts carry one status label only: Live, Upcoming or Replay.
import { catalog, isLive, type Video } from './catalog';
import { ALL_PLAYER_NAMES, seasonRows } from './browse';
import { ARCHIVE } from './archive';
import { playerLink } from './loop';
import { photoOf } from './photos';
import { hofPhoto } from './halloffame';
import { isBroadcast } from './nextup';
import { events, players as demoPlayers, seriesById } from '../data/mock';
import { VENUE_ART } from '../lib/brand';
import type { StreamStatus } from '../data/types';

export type Status = 'Live' | 'Upcoming' | 'Replay';
export interface PlayerHit { kind: 'player'; name: string; to: string; photo?: string }
export interface EventHit { kind: 'event'; key: string; title: string; sub: string; to: string; year: number }
export interface VideoHit { kind: 'video'; v: Video; broadcast: boolean; upcoming: boolean; hay: string }
type Hit = PlayerHit | EventHit | VideoHit;

const playerTo = (name: string) => playerLink(name) ?? `/videos/player/${encodeURIComponent(name)}`;
export const playerPhoto = (name: string) => photoOf(name) ?? hofPhoto(name) ?? demoPlayers.find((p) => p.name === name)?.photo;

let INDEX: { players: PlayerHit[]; events: EventHit[]; videos: VideoHit[] } | undefined;
function index() {
  if (INDEX) return INDEX;
  const players: PlayerHit[] = ALL_PLAYER_NAMES.map((name) => ({ kind: 'player', name, to: playerTo(name), photo: playerPhoto(name) }));
  const evs: EventHit[] = [];
  const videos: VideoHit[] = [];
  const seen = new Set<string>();
  const addVideo = (v: Video, extra: string) => {
    if (seen.has(v.id)) return;
    seen.add(v.id);
    videos.push({ kind: 'video', v, broadcast: isBroadcast(v), upcoming: false, hay: `${v.title} ${v.subtitle} ${extra}` });
  };
  for (const y of [...new Set([2026, ...ARCHIVE.map((a) => a.year)])])
    for (const r of seasonRows(y)) {
      evs.push({ kind: 'event', key: r.key, year: r.year, title: r.title, sub: `${r.series} · ${r.videos.length} video${r.videos.length === 1 ? '' : 's'}`, to: `/videos/series/${r.year}/${r.seriesKey}?event=${encodeURIComponent(r.key)}` });
      for (const v of r.videos) addVideo(v, `${r.title} ${r.series}`);
    }
  for (const v of catalog) addVideo(v, v.tags.map((t) => t.label).join(' '));
  // Broadcasts on the Schedule that haven't aired yet (they open their countdown page).
  for (const e of events)
    for (const d of e.days.filter((x) => x.status === 'upcoming')) {
      const s = seriesById(e.seriesId);
      const art = VENUE_ART[0];
      const v: Video = { id: d.id, kind: 'broadcast', title: `${e.name.replace(' World Championship', '')} · ${d.label}`, subtitle: s.name, description: '', thumb: art.src, thumbPos: art.pos ?? '50% 50%', media: { url: '', start: 0 }, durationSec: 0, eventId: e.id, dayId: d.id, status: d.status, tags: [], about: [], views: 0 };
      videos.push({ kind: 'video', v, broadcast: true, upcoming: true, hay: `${v.title} ${s.name}` });
    }
  INDEX = { players, events: evs, videos };
  return INDEX;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 0 = no match; otherwise higher is better: starts with the query, then a word starting with it, then anywhere. */
function score(hay: string, q: string): number {
  const h = hay.toLowerCase();
  const full = q.trim().toLowerCase();
  const tokens = full.split(/\s+/).filter(Boolean);
  if (!tokens.length || !tokens.every((t) => h.includes(t))) return 0;
  // An event number in front ("#82 · Main Event") doesn't count against starting with the query.
  if (h.startsWith(full) || h.replace(/^#\d+\s*·\s*/, '').startsWith(full)) return 3;
  return new RegExp(`\\b${esc(full)}`).test(h) ? 2 : 1;
}
const ranked = <T extends Hit>(list: T[], q: string, hay: (x: T) => string) =>
  list
    .map((x, i) => ({ x, s: score(hay(x), q), i }))
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((r) => r.x);

/** A broadcast's status label (highlights get none). */
export function statusOf(h: VideoHit, mode: StreamStatus): Status | undefined {
  if (!h.broadcast) return undefined;
  if (h.upcoming) return 'Upcoming';
  return isLive(h.v, mode) ? 'Live' : 'Replay';
}

export function searchAll(q: string, mode: StreamStatus) {
  const ix = index();
  const videos = ranked(ix.videos, q, (x) => x.hay);
  // Live broadcasts first, then the rest in match order.
  videos.sort((a, b) => Number(statusOf(b, mode) === 'Live') - Number(statusOf(a, mode) === 'Live'));
  // Events: best match first, then the newest season.
  const evs = ix.events
    .map((x) => ({ x, s: score(`${x.title} ${x.sub}`, q) }))
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s || b.x.year - a.x.year)
    .map((r) => r.x);
  return { players: ranked(ix.players, q, (x) => x.name), events: evs, videos };
}

export interface Suggestion { label: 'Player' | 'Event' | 'Broadcast'; title: string; to: string }
/** Autocomplete: up to 6, best match first; Player and Event before Broadcast on a tie. */
export function suggestions(q: string, mode: StreamStatus): Suggestion[] {
  if (!q.trim()) return [];
  const ix = index();
  const pick = [
    ...ix.players.map((x) => ({ s: score(x.name, q), o: 0, g: { label: 'Player' as const, title: x.name, to: x.to } })),
    ...ix.events.map((x) => ({ s: score(`${x.title} ${x.sub}`, q), o: 1, g: { label: 'Event' as const, title: `${x.title} · ${x.sub.split(' · ')[0]}`, to: x.to } })),
    ...ix.videos
      .filter((x) => x.broadcast)
      .map((x) => ({ s: score(x.hay, q), o: 2, g: { label: 'Broadcast' as const, title: x.v.title, to: x.upcoming || isLive(x.v, mode) ? `/watch/${x.v.id}` : `/watch/${x.v.id}?play=1` } })),
  ];
  const seen = new Set<string>();
  return pick
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.o - b.o)
    .map((x) => x.g)
    .filter((g) => (seen.has(g.title) ? false : (seen.add(g.title), true)))
    .slice(0, 6);
}
