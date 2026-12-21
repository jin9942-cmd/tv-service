// What plays next and what is suggested, from one rule set (draft, to be confirmed with WSOP).
//
// The unit is the event (TSD: Series → Event → Day → Flight, ordered by daySequence / flightSequence). Each event's
// videos split into full broadcasts (Day 1A … Final Table) and highlights, each in broadcast order.
//
// Up Next (end of a VOD, 10 s countdown):
//   1. the same event: a broadcast → its next broadcast (Day 1A → 1B → … → Final Table); a highlight → its next highlight;
//   2. the event is over → another event of the same series, from its first video: the events after this one in
//      Browse's order (older), then the ones before it;
//   3. nothing left in the series → no countdown; the player opens Suggested so the viewer picks.
//   Videos already watched to the end (COMPLETE_THRESHOLD) are skipped at every step.
//
// Suggested (pre-play page and the player's Suggested panel), at most 12, no repeats:
//   1. the same event: the broadcasts after this one, then the ones before, then its highlights (6 at most);
//   2. the same series: its other events, newest first, one video each (its final table, else its first broadcast);
//   3. the same players (where the data names them);
//   4. the same year's other series, newest first.
import { catalog, relatedTo, type Video } from './catalog';
import { seasonRows } from './browse';
import { ARCHIVE } from './archive';
import { classicEvents, events, seriesById } from '../data/mock';
import { COMPLETE_THRESHOLD } from '../data/policy';

interface EventGroup {
  key: string;
  /** Series identity (label + year); live-service events and archive rows are kept apart. */
  series: string;
  year: number;
  broadcasts: Video[];
  highlights: Video[];
}

/** A full broadcast (a day or flight), not a highlight or a short. */
export const isBroadcast = (x: Video) => x.kind !== 'clip' || (x.durationSec >= 3600 && !/highlight/i.test(x.title));

/** Where a title sits in the event: Day 1A = 101, Day 2 = 200, Final Table = 1000 (+ session / part). */
function stageRank(t: string): number | undefined {
  const ft = /final (?:table|day)(?:\s*\(?(?:session|pt\.?|part)\s*(\d+))?/i.exec(t);
  if (ft) return 1000 + (ft[1] ? Number(ft[1]) : /finale/i.test(t) ? 9 : 0);
  const day = /\bday\s*(\d+)\s*([a-z]*)/i.exec(t);
  if (day) return Number(day[1]) * 100 + (day[2] ? day[2].toLowerCase().charCodeAt(0) - 96 : 0);
  return undefined;
}
/** Broadcast order; titles without a stage keep their place after the ones with one. */
const inOrder = (list: Video[]) =>
  list
    .map((x, i) => ({ x, k: stageRank(x.title) ?? 5000 + i, i }))
    .sort((a, b) => a.k - b.k || a.i - b.i)
    .map((r) => r.x);

let GROUPS: EventGroup[] | undefined;
let BY_VIDEO: Map<string, EventGroup> | undefined;

function build() {
  const groups: EventGroup[] = [];
  // The live service's own events (2025 Las Vegas, the classics): their days, then their hand clips.
  const own = [...events, ...classicEvents]
    .map((e) => {
      const vs = catalog.filter((x) => x.eventId === e.id);
      const name = seriesById(e.seriesId).name;
      return { e, g: { key: e.id, series: `own:${e.seriesId}`, year: Number(name.match(/\d{4}/)?.[0] ?? 0), broadcasts: vs.filter((x) => x.kind !== 'clip'), highlights: vs.filter((x) => x.kind === 'clip') } };
    })
    .filter(({ g }) => g.broadcasts.length + g.highlights.length > 0)
    // Newest first within a series (by the last broadcast day).
    .sort((a, b) => Date.parse(b.e.days.at(-1)?.start ?? '') - Date.parse(a.e.days.at(-1)?.start ?? ''));
  groups.push(...own.map((x) => x.g));
  // Browse's events (2026, the archive years): the order Browse shows them in, newest first within a series.
  const years = [...new Set([2026, ...ARCHIVE.map((y) => y.year)])];
  for (const y of years)
    for (const r of seasonRows(y)) groups.push({ key: r.key, series: `${r.year}:${r.series}`, year: r.year, broadcasts: inOrder(r.videos.filter(isBroadcast)), highlights: inOrder(r.videos.filter((x) => !isBroadcast(x))) });
  const by = new Map<string, EventGroup>();
  for (const g of groups) for (const v of [...g.broadcasts, ...g.highlights]) if (!by.has(v.id)) by.set(v.id, g);
  GROUPS = groups;
  BY_VIDEO = by;
}
const groupOf = (v: Video) => {
  if (!BY_VIDEO) build();
  return BY_VIDEO!.get(v.id);
};

const watched = (x: Video, progress: Record<string, number>) => x.durationSec > 0 && (progress[x.id] ?? 0) / x.durationSec >= COMPLETE_THRESHOLD;

/** The video to offer when this one ends, or undefined (then there is no countdown). */
export function upNextOf(v: Video, progress: Record<string, number> = {}): Video | undefined {
  const g = groupOf(v);
  if (!g) return undefined;
  const broadcast = isBroadcast(v);
  const list = broadcast ? g.broadcasts : g.highlights;
  const i = list.findIndex((x) => x.id === v.id);
  if (i < 0) return undefined;
  // 1. The same event.
  const inEvent = list.slice(i + 1).find((x) => !watched(x, progress));
  if (inEvent) return inEvent;
  // 2. The same series: the events after this one, then the ones before; each from its first video not yet watched.
  const series = GROUPS!.filter((o) => o.series === g.series);
  const k = series.indexOf(g);
  for (const o of [...series.slice(k + 1), ...series.slice(0, k)]) {
    const first = (broadcast ? o.broadcasts : o.highlights).find((x) => !watched(x, progress));
    if (first) return first;
  }
  // 3. Nothing left in the series.
  return undefined;
}

/** Suggested videos for a VOD (see the rule at the top). Channels and anything outside an event keep the old list. */
export function suggestedFor(v: Video, n = 12): Video[] {
  const g = groupOf(v);
  if (!g) return relatedTo(v, n);
  const out: Video[] = [];
  const add = (list: (Video | undefined)[], cap = n) => {
    let k = 0;
    for (const x of list) {
      if (out.length >= n || k >= cap) break;
      if (x && x.id !== v.id && !out.some((y) => y.id === x.id)) (out.push(x), k++);
    }
  };
  // 1. The same event.
  const mine = isBroadcast(v) ? g.broadcasts : g.highlights;
  const i = mine.findIndex((x) => x.id === v.id);
  const rest = i < 0 ? mine : [...mine.slice(i + 1), ...mine.slice(0, i)];
  const other = isBroadcast(v) ? g.highlights : g.broadcasts;
  add([...rest, ...other], 6);
  // 2. The same series: one video per other event, newest event first (its final table, else its first broadcast).
  const rep = (o: EventGroup) => o.broadcasts.find((x) => (stageRank(x.title) ?? 0) >= 1000) ?? o.broadcasts[0] ?? o.highlights[0];
  add(GROUPS!.filter((o) => o.series === g.series && o !== g).map(rep));
  // 3. The same players (player tags exist on the live service's videos).
  const people = new Set(v.tags.filter((t) => t.slug.startsWith('player-')).map((t) => t.slug));
  if (people.size) add(catalog.filter((x) => x.tags.some((t) => people.has(t.slug))).sort((a, b) => b.views - a.views));
  // 4. The same year's other series.
  add(GROUPS!.filter((o) => o.year === g.year && o.series !== g.series).map(rep));
  return out;
}
