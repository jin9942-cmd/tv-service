// v4 — the common watch page, Live, Videos (Highlights / Replays), the schedule, tag pages and the Home season strip
// (all built from the catalog and the one card).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { gateForAccess, useApp, useTick } from '../state/app';
import { PlaybackGate } from '../features/auth/Gates';
import { requiredTier } from '../data/policy';
import { BackButton } from '../components/BackButton';
import { DEMO_NOW } from '../lib/clock';
import { Button, Icon, LiveTag, Page, cx } from '../components/ui';
import { channelById, channels, programAt, programs, upNext, type LinearChannel } from '../data/channels';
import { HERO_DAY_ID, classicEvents, dayById, eventById, events, isClassicEvent, playerById, players, series, seriesById } from '../data/mock';
import type { Day, TourEvent } from '../data/types';
import { VENUE_TZ, fmtDate, fmtTime, tzAbbr } from '../lib/time';
import { isBroadcasting } from '../lib/broadcast';
import { duration, money } from '../lib/format';
import { MyListButton } from '../features/library/listActions';
import { NotFound } from '../pages/NotFound';
import { About, BadgeScope, EYEBROW, TagList, VideoCard, VideoRow, listKind, rowGrid } from './detail';
import { Player } from './Player';
import { suggestedFor, upNextOf } from './nextup';
import { BrowseAll, seasonPhoto, seasonRows, seasonSeries, seriesPlaylist, WsopLegendsRow, type SeasonRow, type SeriesGroup } from './browse';
import { Carousel } from './carousel';
/** This year's season (the live series). */
const CURRENT_SEASON = 2025;
import { CHANNEL_ART, TABLE_ART, VENUE_ART, artStyle, type Art } from '../lib/brand';
import { accessOf, byTag, catalog, channelVideo, highlightClips, isLive, relatedTo, replays, stageOf, videoById, type Video } from './catalog';
import { featuredTheme, themeById } from './themes';
import { HALL_OF_FAME } from './halloffame';
import { ARCHIVE, archiveEvent, broadcastsOf, fmtBuyIn } from './archive';
import { ytGroup } from './youtube';

// ---- watch ------------------------------------------------------------------------------------------

/** Old links: `/live/channels/:id` → the channel in the common player. */
export function ChannelRedirect() {
  const { channelId = '' } = useParams();
  return <Navigate to={`/watch/ch-${channelById(channelId) ? channelId : channels[0].id}`} replace />;
}

export function WatchPage() {
  const { dayId = '' } = useParams();
  const [params] = useSearchParams();
  // Hand cards from v3 pages link to their broadcast with ?clip= — the clip is the video.
  const id = params.get('clip') ?? dayId;
  const now = useTick(15_000);
  const { state } = useApp();
  const v = videoById(id, now);
  if (!v) {
    const ref = dayById(dayId);
    return ref && ref.day.status === 'upcoming' ? <UpcomingView e={ref.event} d={ref.day} /> : <NotFound />;
  }
  const live = isLive(v, state.streamMode);
  // VOD: a pre-play page first; its Play opens the player full screen (?play=1). Live and 24/7 play right away.
  const vod = !live && v.kind !== 'channel';
  if (vod && params.get('play') !== '1') return <TitleView key={v.id} v={v} />;
  // Not signed in or not a WSOP+ member for this video: sign-in / plans in place of the player (soft paywall).
  const gate = gateForAccess(accessOf(v), state, live);
  if (gate !== 'ok') return <GateView v={v} gate={gate} live={live} />;
  if (vod) return <FullPlayer key={v.id} v={v} />;
  const channelId = v.kind === 'channel' ? id.slice(3) : undefined;
  const program = channelId ? programAt(channelId, now) : undefined;
  // Live edge in seconds: a channel counts from the start of what's on; a live broadcast from the day's start.
  const liveEdge = () => {
    if (program) return Math.max(60, (Date.now() - program.start) / 1000);
    const ref = v.dayId ? dayById(v.dayId) : undefined;
    return ref ? Math.max(120, Math.min(v.durationSec, (Date.now() - Date.parse(ref.day.start)) / 1000)) : v.durationSec;
  };
  // Live broadcasts and 24/7 channels play full screen straight away, with what else is on in the side panel.
  if (live) return <FullPlayer key={`${v.id}:${program?.id ?? ''}`} v={v} live liveEdge={liveEdge} />;
  return <WatchView key={`${v.id}:${program?.id ?? ''}`} v={v} live={live} liveEdge={live ? liveEdge : undefined} channelId={channelId} now={now} />;
}

/**
 * VOD pre-play page: the picture with the title, what it is (series, aired, length, game), the description, Play and
 * My List; then suggested videos. Nothing else (no tabs). Play goes full screen.
 */
function GateView({ v, gate, live }: { v: Video; gate: Exclude<ReturnType<typeof gateForAccess>, 'ok'>; live: boolean }) {
  const { state } = useApp();
  const vod = !live && v.kind !== 'channel';
  return (
    <div className="relative overflow-hidden bg-black">
      <img src={v.thumb} style={artStyle({ pos: v.thumbPos, fit: v.thumbFit })} alt="" className="absolute inset-0 size-full object-cover opacity-25" />
      <div className="relative flex min-h-[min(36rem,80vh)] flex-col">
        <Page className="pt-6">
          <BackButton />
        </Page>
        <div className="flex flex-1">
          <PlaybackGate gate={gate} required={requiredTier(accessOf(v), state.includedFrom, live)} returnTo={`/watch/${v.id}${vod ? '?play=1' : ''}`} />
        </div>
      </div>
    </div>
  );
}

function TitleView({ v }: { v: Video }) {
  const nav = useNavigate();
  const { state } = useApp();
  const resume = state.progress[v.id];
  const ref = v.dayId ? dayById(v.dayId) : undefined;
  const open = gateForAccess(accessOf(v), state) === 'ok';
  const play = () => {
    if (open) enterFullScreen();
    nav(`/watch/${v.id}?play=1`);
  };
  const facts = [ref && fmtDate(ref.day.start, state.tz), v.durationSec > 0 && duration(v.durationSec), ref?.event.game, ref?.event.buyIn ? `Buy-in ${money(ref.event.buyIn)}` : undefined].filter(Boolean);
  const suggested = suggestedFor(v, 12);
  return (
    <>
      <div className="relative overflow-hidden bg-black">
        <img src={v.thumb} style={artStyle({ pos: v.thumbPos, fit: v.thumbFit })} alt="" className="absolute inset-0 size-full object-cover opacity-80" />
        <div className="absolute inset-0 bg-gradient-to-r from-black via-black/75 to-black/10" aria-hidden />
        <div className="absolute inset-0 bg-gradient-to-t from-black via-transparent to-transparent" aria-hidden />
        <Page className="relative flex min-h-[min(32rem,70vw)] flex-col justify-end py-8 sm:py-12">
          <button onClick={() => (window.history.length > 1 ? nav(-1) : nav('/'))} aria-label="Back" title="Back" className="mb-auto grid size-10 place-items-center rounded-full bg-white/90 text-black hover:bg-white">
            <Icon name="chevron" size={20} className="rotate-180" />
          </button>
          <div className="mt-10 max-w-2xl">
            <p className="text-xs font-bold tracking-wide text-gold-strong uppercase">{v.tags.find((t) => t.slug.startsWith('series-'))?.label ?? v.subtitle}</p>
            <h1 className="mt-2 font-sans text-3xl leading-tight font-bold normal-case sm:text-5xl">{v.title}</h1>
            <p className="mt-3 flex flex-wrap gap-x-2 gap-y-1 text-sm text-white/80 tnum">
              {facts.map((x, i) => (
                <span key={i} className="inline-flex items-center gap-2">
                  {i > 0 && <span className="text-white/40">·</span>}
                  {x}
                </span>
              ))}
            </p>
            {v.description && <p className="mt-3 line-clamp-3 max-w-xl text-[15px] leading-relaxed text-white/85">{v.description}</p>}
            <div className="mt-6 flex items-center gap-3">
              <button onClick={play} className="inline-flex h-12 min-w-40 items-center justify-center gap-2 rounded-full bg-white px-7 text-base font-bold text-black hover:bg-white/85">
                <Icon name="play" size={18} /> {resume ? 'Resume' : 'Play'}
              </button>
              <MyListButton kind={listKind(v)} id={v.id} size="lg" className="rounded-full" />
            </div>
          </div>
        </Page>
      </div>
      {suggested.length > 0 && (
        <Page className="py-8">
          <h2 className="text-xl sm:text-2xl">Suggested</h2>
          <div className={cx(rowGrid, 'mt-4')}>
            <BadgeScope videos={suggested}>
            {suggested.map((x) => (
              <VideoCard key={x.id} v={x} {...playsFull(x, state.streamMode)} />
            ))}
            </BadgeScope>
          </div>
        </Page>
      )}
    </>
  );
}

/** Enter full screen (must run inside the click). */
const enterFullScreen = () => {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
};
/** Card props that play a video full screen straight away (VOD); live and 24/7 open their player as usual. */
const playsFull = (x: Video, mode: Day['status']) => (isLive(x, mode) || x.kind === 'channel' ? {} : { href: `/watch/${x.id}?play=1`, onOpen: enterFullScreen });

/** VOD playback after Play: the player fills the screen; closing it (or leaving full screen) goes back to the pre-play page. */
function FullPlayer({ v, live = false, liveEdge }: { v: Video; live?: boolean; liveEdge?: () => number }) {
  const nav = useNavigate();
  // Leaving: VOD goes back to its pre-play page; live goes back to where you came from.
  const leave = () => (live ? (window.history.length > 1 ? nav(-1) : nav('/')) : nav(`/watch/${v.id}`, { replace: true }));
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  useEffect(() => {
    const on = () => {
      if (!document.fullscreenElement) leaveRef.current();
    };
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  const close = () => (document.fullscreenElement ? document.exitFullscreen().catch(leave) : leave());
  const { state } = useApp();
  // VOD: Suggested videos. Live and 24/7: what else is on now (open from the start on a channel) and what's coming up.
  const [panel, setPanel] = useState(false);
  const next = live ? [] : suggestedFor(v, 12);
  // Up Next at the end: the same event's next video, else another event of the series (see ./nextup.ts). None → no
  // countdown, and Suggested opens so the viewer picks what's next.
  const after = live ? undefined : upNextOf(v, state.progress);
  // Picking from Suggested: VOD keeps playing full screen; a live broadcast opens its live player.
  const pick = (x: Video) => {
    setPanel(false);
    nav(isLive(x, state.streamMode) || x.kind === 'channel' ? `/watch/${x.id}` : `/watch/${x.id}?play=1`, { replace: true });
  };
  const round = 'grid size-10 place-items-center rounded-full bg-black/60 text-white ring-1 ring-white/30 hover:bg-black/80';
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black">
      <button onClick={close} aria-label="Close player" title="Close" className={cx(round, 'absolute top-4 left-4 z-10')}>
        <Icon name="close" size={20} />
      </button>
      <div className="w-full" style={{ maxWidth: 'calc(100vh * 16 / 9)' }}>
        <Player v={v} live={live} liveEdge={liveEdge} heading={v.kind === 'channel' ? `${v.subtitle} · ${v.title}` : v.title} upNext={next.length || live ? { open: panel, toggle: () => setPanel((p) => !p) } : undefined} next={after} onNext={after ? () => pick(after) : undefined} onEnded={after ? undefined : () => setPanel(true)} />
      </div>
      {panel && live && <LivePanel current={v} onPick={(id) => nav(`/watch/${id}`, { replace: true })} />}
      {/* Suggested: videos in a side panel over the player. */}
      {panel && !live && (
        <aside aria-label="Suggested" className="absolute top-0 right-0 bottom-16 z-10 flex w-[min(24rem,90vw)] flex-col rounded-bl-panel bg-black/90 pt-6 backdrop-blur">
          <h2 className="px-5 text-lg font-bold">Suggested</h2>
          <ul className="mt-3 flex-1 space-y-1 overflow-y-auto px-3 pb-6">
            {next.map((x) => (
              <li key={x.id}>
                <button onClick={() => pick(x)} className="group flex w-full gap-3 rounded-card p-2 text-left hover:bg-white/10">
                  <span className="relative aspect-video w-36 shrink-0 overflow-hidden rounded-card bg-surface-2">
                    <img src={x.thumb} style={artStyle({ pos: x.thumbPos, fit: x.thumbFit })} alt="" className="absolute inset-0 size-full object-cover" />
                    {isLive(x, state.streamMode) ? null : <span className="absolute right-1.5 bottom-1.5 rounded-[4px] bg-black/80 px-1 text-[10px] font-semibold text-white tnum">{duration(x.durationSec)}</span>}
                  </span>
                  <span className="min-w-0">
                    <span className="line-clamp-2 min-h-[2lh] text-sm leading-snug font-semibold group-hover:text-gold-strong">{x.title}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>
      )}
    </div>
  );
}

/** The live side panel of the full-screen player: events on air, the 24/7 channels, then what's coming up. */
function LivePanel({ current, onPick }: { current: Video; onPick: (id: string) => void }) {
  const { state } = useApp();
  const now = useTick(15_000);
  const events = catalog.filter((x) => isLive(x, state.streamMode));
  const chans = channels.map((c) => channelVideo(c.id, now)).filter((x): x is Video => !!x);
  const upcoming = programs
    .filter((p) => p.start > now && p.start < now + 6 * 3_600_000 && !BREAKS.includes(p.title))
    .sort((a, b) => a.start - b.start)
    .slice(0, 6);
  const item = (x: Video) => {
    const on = x.id === current.id;
    return (
      <li key={x.id}>
        <button onClick={() => onPick(x.id)} aria-current={on || undefined} className={cx('group flex w-full gap-3 rounded-card p-2 text-left', on ? 'bg-white/15' : 'hover:bg-white/10')}>
          <span className="relative aspect-video w-32 shrink-0 overflow-hidden rounded-card bg-surface-2">
            <img src={x.thumb} style={artStyle({ pos: x.thumbPos, fit: x.thumbFit })} alt="" className="absolute inset-0 size-full object-cover" />
            {on && (
              <span className="absolute inset-0 flex items-center justify-center bg-black/45" aria-hidden>
                <Icon name="play" size={18} />
              </span>
            )}
          </span>
          <span className="min-w-0">
            <span className="line-clamp-2 text-sm leading-snug font-semibold group-hover:text-gold-strong">{x.title}</span>
            {x.kind === 'channel' && <span className="mt-0.5 block truncate text-xs text-white/60">{x.subtitle}</span>}
          </span>
        </button>
      </li>
    );
  };
  return (
    <aside aria-label="Live now" className="absolute top-0 right-0 bottom-16 z-10 flex w-[min(24rem,90vw)] flex-col rounded-bl-panel bg-black/90 pt-6 backdrop-blur">
      <div className="flex-1 overflow-y-auto px-3 pb-6">
        <h2 className="px-2 text-lg font-bold">Live now</h2>
        {events.length > 0 && (
          <>
            <h3 className="mt-4 mb-1 px-2 text-xs font-semibold tracking-wide text-white/50 uppercase">Events</h3>
            <ul className="space-y-1">{events.map(item)}</ul>
          </>
        )}
        <h3 className="mt-4 mb-1 px-2 text-xs font-semibold tracking-wide text-white/50 uppercase">24/7 Channels</h3>
        <ul className="space-y-1">{chans.map(item)}</ul>
        <h2 className="mt-6 px-2 text-lg font-bold">Coming up</h2>
        <ol className="mt-2 divide-y divide-white/10 px-2">
          {upcoming.map((p) => (
            <ComingUpRow key={p.id} id={p.id} title={p.title} start={p.start} channel={channelById(p.channelId)?.name ?? ''} />
          ))}
        </ol>
      </div>
    </aside>
  );
}

/** One program coming up on a 24/7 channel: when, what, where, and a reminder. */
function ComingUpRow({ id, title, start, channel }: { id: string; title: string; start: number; channel: string }) {
  const { state } = useApp();
  const [on, toggle] = useReminder(`prog:${id}`, title);
  return (
    <li className="flex items-center gap-3 py-2 text-sm">
      <span className="w-16 shrink-0 text-white/60 tnum">{fmtTime(start, state.tz)}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{title}</span>
        <span className="block truncate text-xs text-white/50">{channel}</span>
      </span>
      <button onClick={toggle} aria-pressed={on} aria-label={on ? `Reminder set for ${title}` : `Remind me about ${title}`} title={on ? 'Reminder set' : 'Remind me'} className={cx('grid size-8 shrink-0 place-items-center rounded-full ring-1', on ? 'bg-gold/20 text-gold-strong ring-gold' : 'text-white/70 ring-white/25 hover:text-white')}>
        <Icon name={on ? 'check' : 'bell'} size={14} />
      </button>
    </li>
  );
}

/** A broadcast day's picture: its own video, else the event's, else a venue photo. */
function dayArt(e: TourEvent, d: Day) {
  const v = catalog.find((x) => x.dayId === d.id) ?? catalog.find((x) => x.eventId === e.id && x.kind === 'broadcast');
  return v ? { src: v.thumb, pos: v.thumbPos, fit: v.thumbFit } : VENUE_ART[0];
}

const pad = (n: number) => String(n).padStart(2, '0');
const untilParts = (at: string) => {
  const ms = Math.max(0, Date.parse(at) - Date.now());
  return { ms, d: Math.floor(ms / 86_400_000), h: Math.floor(ms / 3_600_000) % 24, m: Math.floor(ms / 60_000) % 60, s: Math.floor(ms / 1000) % 60 };
};
const broadcastTitle = (e: TourEvent, d: Day) => `${e.name.replace(' World Championship', '')} · ${d.label}`;

/**
 * An upcoming broadcast: the countdown sits where the player will be, with the start time (yours and Las Vegas) and
 * Remind me; beside it, replays to watch while you wait.
 */
function UpcomingView({ e, d }: { e: TourEvent; d: Day }) {
  const { state } = useApp();
  useTick(1000);
  const title = broadcastTitle(e, d);
  const [on, toggle] = useReminder(`day:${d.id}`, title);
  const t = untilParts(d.start);
  const art = dayArt(e, d);
  const wait = [...catalog.filter((v) => v.eventId === e.id && v.kind === 'broadcast'), ...replays.filter((v) => eventById(v.eventId!)?.seriesId === e.seriesId && v.eventId !== e.id)].slice(0, 6);
  const units: [number, string][] = [
    [t.d, 'Days'],
    [t.h, 'Hours'],
    [t.m, 'Min'],
    [t.s, 'Sec'],
  ];
  return (
    <Page className="py-4 sm:py-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">
          <div className="relative aspect-video overflow-hidden rounded-panel bg-black">
            <img src={art.src} style={artStyle(art)} alt="" className="absolute inset-0 size-full object-cover opacity-35 blur-[2px]" />
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/40 p-4 text-center sm:gap-5">
              <p className="text-xs font-bold tracking-[0.2em] text-gold-strong uppercase sm:text-sm">{t.ms ? 'Live in' : 'Starting any moment'}</p>
              {t.ms > 0 && (
                <div className="flex gap-2 sm:gap-4" role="timer" aria-label={`Starts in ${t.d} days ${t.h} hours ${t.m} minutes`}>
                  {units.map(([n, l]) => (
                    <div key={l} className="w-14 sm:w-24">
                      <div className="rounded-card border border-white/15 bg-black/60 py-2 text-2xl font-bold tnum sm:py-3 sm:text-5xl">{pad(n)}</div>
                      <div className="mt-1 text-[10px] font-bold tracking-wider text-muted uppercase sm:text-xs">{l}</div>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-sm text-muted tnum sm:text-base">
                {fmtDate(d.start, state.tz)} · <b className="text-text">{fmtTime(d.start, state.tz)} {tzAbbr(state.tz, d.start)}</b> · {fmtTime(d.start, VENUE_TZ)} in Las Vegas
              </p>
              <Button variant={on ? 'secondary' : 'primary'} onClick={toggle} aria-pressed={on}>
                <Icon name={on ? 'check' : 'bell'} size={16} /> {on ? 'Reminder set' : 'Remind me'}
              </Button>
            </div>
          </div>
          <div className="mt-4">
            <h1 className="font-sans text-xl leading-snug font-bold normal-case sm:text-2xl">{title}</h1>
            <p className="mt-1 text-sm text-muted">
              {seriesById(e.seriesId).name} · {d.tables.length} table{d.tables.length === 1 ? '' : 's'} · about {Math.round(d.durationMin / 60)} hours
            </p>
            <p className="mt-4 max-w-3xl text-[15px] leading-relaxed text-text/85">
              {d.label} of the {e.name.replace(' World Championship', '')}, live from the feature table. This page turns into the live player when the broadcast starts.
            </p>
          </div>
        </div>
        <aside>
          <section aria-label="While you wait">
            <h2 className="mb-3 font-sans text-base font-bold normal-case">While you wait</h2>
            <ul className="space-y-3">
              {wait.map((x) => (
                <li key={x.id}>
                  <Link to={`/watch/${x.id}`} className="group flex gap-3">
                    <span className="relative aspect-video w-40 shrink-0 overflow-hidden rounded-chip bg-surface-2">
                      <img src={x.thumb} style={artStyle({ pos: x.thumbPos, fit: x.thumbFit })} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
                    </span>
                    <span className="min-w-0">
                      <span className="line-clamp-2 min-h-[2lh] text-sm leading-snug font-semibold group-hover:text-gold-strong">{x.title}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </Page>
  );
}

/** An upcoming broadcast on an event page: its picture dimmed, when it starts, and a link to its waiting screen. */
function UpcomingCard({ e, d }: { e: TourEvent; d: Day }) {
  const { state } = useApp();
  const art = dayArt(e, d);
  return (
    <Link to={`/watch/${d.id}`} className="group block min-w-0">
      <span className="relative block aspect-video overflow-hidden rounded-card bg-surface-2">
        <img src={art.src} style={artStyle(art)} alt="" loading="lazy" className="absolute inset-0 size-full object-cover opacity-40" />
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-center">
          <span className="text-[11px] font-bold tracking-wider text-gold-strong uppercase">Coming up</span>
          <span className="text-lg font-bold tnum">{fmtDate(d.start, state.tz)}</span>
          <span className="text-sm text-muted tnum">{fmtTime(d.start, state.tz)}</span>
        </span>
      </span>
      <span className="mt-2 block truncate text-[15px] font-semibold group-hover:text-gold-strong">{broadcastTitle(e, d)}</span>
      <span className="mt-0.5 block truncate text-xs text-muted">{seriesById(e.seriesId).name}</span>
    </Link>
  );
}

function WatchView({ v, live, liveEdge, channelId, now }: { v: Video; live: boolean; liveEdge?: () => number; channelId?: string; now: number }) {
  // Mini player: scrolling the player out of view docks it bottom-right and it keeps playing.
  const holder = useRef<HTMLDivElement>(null);
  const [mini, setMini] = useState(false);
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const check = () => {
      const r = el.getBoundingClientRect();
      const off = r.top < 0 && r.bottom < r.height * 0.3;
      setMini(off);
      if (!off) setClosed(false);
    };
    check();
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    return () => (window.removeEventListener('scroll', check), window.removeEventListener('resize', check));
  }, []);
  const docked = mini && !closed;
  const backToPlayer = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.setTimeout(() => window.scrollY > 40 && window.scrollTo(0, 0), 500);
    setMini(false);
  };
  const related = relatedTo(v, 10);
  return (
    <Page className="py-4 sm:py-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">
          {/* The holder keeps the player's space while it's docked, so the page doesn't jump. */}
          <div ref={holder} className={cx('overflow-hidden rounded-panel', docked && 'aspect-video border border-dashed border-line')}>
            <div
              className={cx(docked && 'fixed right-3 bottom-20 z-[57] w-[min(16rem,calc(100vw-1.5rem))] overflow-hidden rounded-panel bg-black shadow-2xl ring-1 ring-line-strong sm:w-[24rem] md:right-5 md:bottom-5')}
              role={docked ? 'region' : undefined}
              aria-label={docked ? 'Mini player' : undefined}
            >
              {docked && (
                <div className="flex items-center gap-2 bg-surface px-3 py-1.5">
                  <span className="min-w-0 flex-1 truncate text-xs font-semibold">{v.title}</span>
                  <button onClick={backToPlayer} aria-label="Back to the full player" title="Back to the full player" className="rounded-chip p-1.5 text-muted hover:text-text">
                    <Icon name="full" size={16} />
                  </button>
                  <button onClick={() => setClosed(true)} aria-label="Close mini player" title="Close" className="rounded-chip p-1.5 text-muted hover:text-text">
                    <Icon name="close" size={16} />
                  </button>
                </div>
              )}
              <Player v={v} live={live} liveEdge={liveEdge} mini={docked} />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="font-sans text-xl leading-snug font-bold normal-case sm:text-2xl">{v.title}</h1>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
                {live && <LiveTag />}
                <span>{v.subtitle}</span>
                {!live && v.durationSec > 0 && <span>· {duration(v.durationSec)}</span>}
              </p>
            </div>
            {v.kind !== 'channel' && <MyListButton kind={listKind(v)} id={v.id} size="md" />}
          </div>
          <TagList v={v} className="mt-4" />
          <p className="mt-4 max-w-3xl text-[15px] leading-relaxed text-text/85">{v.description}</p>
          <div className="mt-6">
            <About v={v} />
          </div>
        </div>

        <aside className="space-y-6">
          {channelId && <OnThisChannel channelId={channelId} now={now} />}
          <section aria-label="Related videos">
            <h2 className="mb-3 font-sans text-base font-bold normal-case">Related videos</h2>
            <ul className="space-y-3">
              {related.map((x) => (
                <li key={x.id}>
                  <Link to={`/watch/${x.id}`} className="group flex gap-3">
                    <span className="relative aspect-video w-40 shrink-0 overflow-hidden rounded-chip bg-surface-2">
                      <img src={x.thumb} style={artStyle({ pos: x.thumbPos, fit: x.thumbFit })} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
                    </span>
                    <span className="min-w-0">
                      <span className="line-clamp-2 min-h-[2lh] text-sm leading-snug font-semibold group-hover:text-gold-strong">{x.title}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </Page>
  );
}

/** 24/7 channels: a clear Now playing block (with how far in it is), Up next, and what's on the other channels. */
function OnThisChannel({ channelId, now }: { channelId: string; now: number }) {
  const { state } = useApp();
  const ch = channelById(channelId)!;
  const p = programAt(ch.id, now);
  const next = upNext(ch.id, now, 8)
    .filter((x) => !['Coming Up', 'A continuación'].includes(x.title))
    .slice(0, 3);
  const label = 'text-[11px] font-bold tracking-wider text-subtle uppercase';
  const left = p ? Math.max(1, Math.round((p.end - now) / 60_000)) : 0;
  const done = p ? (now - p.start) / (p.end - p.start) : 0;
  return (
    <section aria-label="On this channel" className="overflow-hidden rounded-panel border border-line bg-surface">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h2 className="font-sans text-lg font-bold normal-case">{ch.name}</h2>
        <span className={label}>24/7 channel</span>
      </div>
      {p && (
        <div className="border-b border-gold/40 bg-gold-dim px-4 py-4">
          <p className="flex items-center gap-2">
            <LiveTag />
            <span className="text-xs font-bold tracking-wider text-gold-strong uppercase">Now playing</span>
          </p>
          <p className="mt-2 text-lg leading-snug font-bold">{p.title}</p>
          <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/15">
            <div className="h-full bg-gold" style={{ width: `${Math.min(100, done * 100)}%` }} />
          </div>
          <p className="mt-1.5 flex justify-between text-xs text-muted tnum">
            <span>
              {fmtTime(p.start, state.tz)} – {fmtTime(p.end, state.tz)}
            </span>
            <span>{left >= 60 ? `${Math.floor(left / 60)}h ${left % 60}m` : `${left} min`} left</span>
          </p>
        </div>
      )}
      <div className="px-4 py-4">
        <p className={label}>Up next</p>
        <ol className="mt-2 space-y-2.5">
          {next.map((x) => (
            <li key={x.id} className="flex gap-3 text-[15px]">
              <span className="w-[4.5rem] shrink-0 font-semibold tnum">{fmtTime(x.start, state.tz)}</span>
              <span className="min-w-0 truncate text-text/85">{x.title}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className="border-t border-line px-4 py-4">
        <p className={label}>Other channels</p>
        <ul className="mt-2 space-y-1">
          {channels
            .filter((c) => c.id !== ch.id)
            .map((c) => (
              <li key={c.id}>
                <Link to={`/watch/ch-${c.id}`} className="group -mx-2 flex items-center gap-3 rounded-chip px-2 py-2 hover:bg-surface-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold group-hover:text-gold-strong">{c.name}</span>
                    <span className="block truncate text-xs text-muted">Now: {programAt(c.id, now)?.title ?? '—'}</span>
                  </span>
                  <Icon name="play" size={14} className="shrink-0 text-subtle group-hover:text-text" />
                </Link>
              </li>
            ))}
        </ul>
      </div>
    </section>
  );
}

// ---- tag pages ---------------------------------------------------------------------------------------

export function TagPage() {
  const { slug = '' } = useParams();
  if (slug === 'channels') return <Navigate to={`/watch/ch-${channels[0].id}`} replace />;
  const { tag, videos } = byTag(slug);
  if (!tag) return <NotFound />;
  return (
    <Page>
      <p className="text-sm text-muted">Tag</p>
      <h1 className="mt-1 text-title">#{tag.label}</h1>
      <p className="mt-1 text-sm text-muted">
        {videos.length} video{videos.length === 1 ? '' : 's'}
      </p>
      <div className={cx(rowGrid, 'mt-6')}>
        <BadgeScope videos={videos}>
        {videos.map((v) => (
          <VideoCard key={v.id} v={v} />
        ))}
        </BadgeScope>
      </div>
    </Page>
  );
}

// ---- Videos ------------------------------------------------------------------------------------------

/** Browse (as v8): Years and Players. Hand clips have no page of their own (Home's hands row and the themes carry them). */
/** Browse: one page, no Years / Players split (the old /videos/players address lands here too). */
export function VideosPage(_: { tab?: 'years' | 'players' }) {
  return (
    <Page>
      <h1 className={PAGE_TITLE}>Browse</h1>
      <BrowseAll />
    </Page>
  );
}


export { catalog };

// ---- Home rows ---------------------------------------------------------------------------------------

/**
 * v7 Home rows, programmed like a sports network (see ./themes.ts):
 * - in season (the series and two weeks after): the featured theme (this series' final tables), Main Event day by
 *   day, Must-See Hands (no chip-count rows: the launch service has no chip feed);
 * - off-season: the week's featured theme, Best Hands of the <year> WSOP, This Day in WSOP History, Poker Hall of Fame;
 * then Seasons, the Collections shelf (six themes), and Continue watching and My List at the bottom.
 */
export function HomeRows() {
  const { state, set, toast, signedIn } = useApp();
  // Remove one video from Continue Watching (with Undo).
  const removeContinue = (v: Video) => {
    const before = state.progress;
    set((s) => {
      const next = { ...s.progress };
      delete next[v.id];
      return { progress: next };
    });
    // Undo puts the list back exactly as it was, so the card returns to its place in the row.
    toast('Removed from Continue Watching', { label: 'Undo', onClick: () => set({ progress: before }) });
  };
  const continuing = signedIn
    ? Object.entries(state.progress)
        .map(([id, sec]) => ({ v: videoById(id), sec }))
        .filter((x): x is { v: Video; sec: number } => !!x.v && x.sec / x.v.durationSec < 0.95)
    : [];
  const mine = signedIn
    ? [...state.myList]
        .sort((a, b) => b.addedAt - a.addedAt)
        .map((x) => videoById(x.kind === 'archive' ? `classic-${x.id}-finaltable` : x.kind === 'event' ? (catalog.find((v) => v.eventId === x.id && v.kind !== 'clip')?.id ?? '') : x.id))
        .filter((v): v is Video => !!v)
    : [];
  // Each row skips what the rows above it already show.
  const shown = new Set(continuing.map((x) => x.v.id));
  const take = (list: Video[], n: number) => {
    const out = list.filter((v) => !shown.has(v.id)).slice(0, n);
    out.forEach((v) => shown.add(v.id));
    return out;
  };
  const myRow = take(mine, 4);
  // Home is programmed in three kinds of rows (what F1 TV, UFC Fight Pass and NBA League Pass have in common):
  //   Season — the last series' results;  Players — one player's story;  Classics — the hands and final tables people
  //   come back for. The Series Playlist sits under the latest series; the personal rows last.
  return (
    <>
      {/* Season */}
      {/* The latest series: the 2026 Super Circuit Canada Main Event, its broadcasts day by day. */}
      <SeriesDayRow />
      {/* A strip banner: the 2026 World Series of Poker (Las Vegas). */}
      <SeriesBanner />
      {/* Series Playlist: right under the latest series, the way back to the others. */}
      <SeriesPlaylist skip={shown} />
      {/* Players */}
      <WsopLegendsRow title="Featured Players" home />
      {/* Continue watching in the middle of Home (signed in, with something to continue). */}
      <ContinueRow items={continuing} onRemove={removeContinue} />
      {/* Classics */}
      <SeasonTiles />
      {/* My List last. */}
      <MyListRow videos={myRow} />
    </>
  );
}

// ---- players on Home ---------------------------------------------------------------------------------


/** A player card: type only (no photos yet), the name large, a line of fact under it. */
function PlayerTile({ to, rank, name, cc, line, out, photo }: { to?: string; rank: string; name: string; cc: string; line: string; out?: boolean; photo?: string }) {
  // With a photo: the face fills the card, the name under it (the Hall of Fame row).
  const body = photo ? (
    <span className="block">
      <span className="relative block aspect-square overflow-hidden rounded-card border border-line bg-surface-2 transition-colors group-hover:border-white/40">
        <img src={photo} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition-transform duration-200 group-hover:scale-[1.04]" />
        <span className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/85 to-transparent px-2.5 pt-8 pb-2">
          <span className="font-display text-xl leading-none tnum">{rank}</span>
          <span className="text-[11px] font-semibold text-white/80">{cc}</span>
        </span>
      </span>
      <span className="mt-2 line-clamp-2 block min-h-[2lh] text-[15px] leading-snug font-bold group-hover:text-gold-strong">{name}</span>
      <span className="mt-0.5 block truncate text-xs text-muted">{line}</span>
    </span>
  ) : (
    <span className={cx('flex h-full flex-col justify-between gap-5 rounded-card border border-line bg-surface p-4 transition-colors', to && 'group-hover:border-white/40 group-hover:bg-surface-2', out && 'opacity-60')}>
      <span className="flex items-start justify-between gap-2">
        <span className="font-display text-3xl leading-none tnum">{rank}</span>
        <span className="text-xs font-semibold text-muted">{cc}</span>
      </span>
      <span className="min-w-0">
        <span className="line-clamp-2 min-h-[2lh] text-[15px] leading-snug font-bold group-hover:text-gold-strong">{name}</span>
        <span className="mt-1 block truncate text-xs text-muted tnum">{line}</span>
      </span>
    </span>
  );
  return to ? (
    <Link to={to} className="group block h-full">
      {body}
    </Link>
  ) : (
    <div className="h-full">{body}</div>
  );
}

/** A top-level page's title (Browse, Schedule): the same size and type on every page. */
export const PAGE_TITLE = 'text-2xl sm:text-3xl';

const playerRowGrid = 'hscroll gap-3 [&>*]:w-[42%] sm:[&>*]:w-[calc((100%-3*0.75rem)/4)] lg:[&>*]:w-[calc((100%-8*0.75rem)/9)]';

/** Poker Hall of Fame (off-season): the latest classes from WSOP.com's list, newest first; legends open their page. */
export function HallOfFameRow() {
  const list = HALL_OF_FAME.slice(0, 12);
  return (
    <Section title="Poker Hall of Fame" action={more('/videos/players', 'All players')}>
      <ul className={playerRowGrid}>
        {list.map((x) => (
          <li key={x.name} className="min-w-0">
            <PlayerTile to={x.to} rank={String(x.year)} name={x.name} cc={x.cc} line={x.country} photo={x.photo} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Continue watching: big pictures with a thick progress bar and the title (no time left); one sideways line. */
function ContinueRow({ items, onRemove }: { items: { v: Video; sec: number }[]; onRemove: (v: Video) => void }) {
  if (!items.length) return null;
  return (
    <Section title="Continue watching">
      <ul className="hscroll gap-5 [&>*]:w-[78%] sm:[&>*]:w-[calc((100%-1.25rem)/2)] lg:[&>*]:w-[calc((100%-2.5rem)/3)]">
        {items.map(({ v, sec }) => {
          const pct = Math.min(100, Math.round((sec / v.durationSec) * 100));
          return (
            <li key={v.id} className="group relative min-w-0">
              <Link to={`/watch/${v.id}`} className="block" aria-label={`Resume ${v.title}`}>
                <span className="relative block aspect-video overflow-hidden rounded-card bg-surface-2">
                  <img src={v.thumb} style={artStyle({ pos: v.thumbPos, fit: v.thumbFit })} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition-transform duration-200 group-hover:scale-[1.03]" />
                  {/* Its length, as on every other card (above the progress bar). */}
                  {v.durationSec > 0 && <span className="pointer-events-none absolute right-2 bottom-3 rounded-[4px] bg-black/80 px-1.5 py-0.5 text-[11px] font-semibold text-white tnum">{duration(v.durationSec)}</span>}
                  <span className="absolute inset-x-0 bottom-0 h-1.5 bg-white/20">
                    <i className="block h-full bg-gold" style={{ width: `${pct}%` }} />
                  </span>
                </span>
                <span className="mt-2 flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate text-[15px] font-semibold group-hover:text-gold-strong">{v.title}</span>
                </span>
              </Link>
              <button
                onClick={() => onRemove(v)}
                aria-label={`Remove ${v.title} from Continue Watching`}
                title="Remove from Continue Watching"
                className="absolute top-2 right-2 flex size-8 items-center justify-center rounded-full bg-black/70 text-white opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
              >
                <Icon name="close" size={16} />
              </button>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}


/**
 * Past videos for the archive row: every broadcast of the events from before the current series (the classics, and the
 * series that came before it), the final day first, with its year and, where it has one, its champion.
 */
type ArchiveEntry = { v: Video; year: number; playerId?: string; player?: string };
const archiveEntries = (): ArchiveEntry[] => {
  const current = seriesById(dayById(HERO_DAY_ID)!.event.seriesId);
  return [...classicEvents, ...events.filter((e) => seriesById(e.seriesId).start < current.start)]
    .flatMap((e) => {
      const year = Number((isClassicEvent(e) ? e.name : seriesById(e.seriesId).name).slice(0, 4));
      const champ = players.find((p) => p.id === e.winnerId);
      const playerId = champ?.id;
      const player = champ?.name;
      return e.days
        .filter((x) => x.status === 'vod')
        .reverse()
        .flatMap((d) => {
          const v = videoById(d.id);
          return v ? [{ v, year, playerId, player }] : [];
        });
    })
    .sort((a, b) => b.year - a.year);
};

/** The archive's groups: one per year (newest first) and one per champion (most videos first). */
type ArchiveGroup = { key: string; label: string; entries: ArchiveEntry[] };
function archiveGroups(by: 'year' | 'player'): ArchiveGroup[] {
  const all = archiveEntries().filter((x) => by === 'year' || x.playerId);
  const map = new Map<string, ArchiveGroup>();
  for (const x of all) {
    const key = by === 'year' ? `year-${x.year}` : `player-${x.playerId}`;
    const g = map.get(key) ?? { key, label: by === 'year' ? String(x.year) : x.player!, entries: [] };
    g.entries.push(x);
    map.set(key, g);
  }
  const list = [...map.values()];
  return by === 'year' ? list : list.sort((a, b) => b.entries.length - a.entries.length || a.label.localeCompare(b.label));
}
const archiveGroup = (key: string) => archiveGroups(key.startsWith('year-') ? 'year' : 'player').find((g) => g.key === key);

/**
 * Seasons: this year and the six before it as type-only season tiles (the same tiles and counts as Browse > Years);
 * each opens the year in Browse, and All years opens Browse.
 */
/**
 * Popular Final Tables From the Archive (F1 TV's "Popular Races From The Archive"): the past Main Event final tables as
 * videos, most watched first, each on its champion's winning moment. Home doesn't repeat Browse's year tiles.
 */
const archiveFinals = (): Video[] =>
  ARCHIVE.filter((y) => !y.classic && y.year < CURRENT_SEASON)
    .map((y) => {
      const ref = archiveEvent(`${y.year}-lv-main`);
      if (!ref) return undefined;
      const days = broadcastsOf(ref);
      const i = ref.event.days.findIndex((d) => /final/i.test(d.label));
      const v = days[i >= 0 ? i : days.length - 1];
      return v ? ({ ...v, title: `${y.year} Main Event Final Table`, subtitle: v.subtitle, thumb: seasonPhoto(y.year), thumbPos: '50% 50%', thumbFit: undefined } as Video) : undefined;
    })
    .filter((v): v is Video => !!v)
    .sort((a, b) => b.views - a.views)
    .slice(0, 10);

function SeasonTiles() {
  // The Main Event final tables of the archive, then the channel's iconic moments.
  const finals = [...archiveFinals(), ...ytGroup('iconic')];
  return (
    <Section title="WSOP Stories : @WSOP @Bracelet" action={more('/videos', 'View all')}>
      <Carousel className="gap-4 [&>*]:w-[70%] sm:[&>*]:w-[calc((100%-2*1rem)/3)] lg:[&>*]:w-[calc((100%-3*1rem)/4)]">
        <BadgeScope videos={finals}>
          {finals.map((v) => (
            <li key={v.id} className="min-w-0">
              <VideoCard v={v} />
            </li>
          ))}
        </BadgeScope>
      </Carousel>
    </Section>
  );
}

/** One year or one champion from the archive: every video in it. */
export function ArchivePage() {
  const { key = '' } = useParams();
  // A year now lives in Browse (old /archive/year-2025 links land there).
  if (key.startsWith('year-')) return <Navigate to={`/videos/year/${key.slice(5)}`} replace />;
  const g = archiveGroup(key);
  if (!g) return <NotFound />;
  const vs = g.entries.map((x) => x.v);
  return (
    <Page>
      <BackButton />
      <p className="mt-3 text-sm text-muted">{key.startsWith('year-') ? 'WSOP Season' : 'Champion'}</p>
      <h1 className="mt-1 text-title">{key.startsWith('year-') ? `${g.label} WSOP` : g.label}</h1>
      <p className="mt-1 text-sm text-muted">{vs.length} video{vs.length === 1 ? '' : 's'}</p>
      <div className={cx(rowGrid, 'mt-6')}>
        <BadgeScope videos={vs}>
          {vs.map((v) => (
            <VideoCard key={v.id} v={v} />
          ))}
        </BadgeScope>
      </div>
    </Page>
  );
}

/** My List: the standard card, four across (same size as the rows around it). */
function MyListRow({ videos }: { videos: Video[] }) {
  return <VideoRow title="My List" videos={videos} action={more('/my-list', 'Go to My List')} />;
}

// ---- curated collections ----------------------------------------------------------------------------

// The themes themselves (rules, rotation, pin) live in ./themes.ts.


/** Curated collections (from the archive): four tiles, each opening its own page. */

// The season's own theme carries no label (its title says it); a pinned or rotating one is marked Featured collection.
const FEATURED_LABEL = { pinned: 'Featured collection', seasonal: '', weekly: 'Featured collection' } as const;

/**
 * The featured theme on Home: one wide card (title, note, how long, Play all) with its first videos beside it. Which
 * theme it is comes from ./themes.ts: the operator's pin, a seasonal theme while it's on, or the weekly rotation.
 */
export function FeaturedTheme({ now, skip, id }: { now: number; skip: string[]; id?: string }) {
  const pinned = id ? themeById(id, now) : undefined;
  const f = pinned ? { ...pinned, why: 'seasonal' as const } : featuredTheme(now, skip);
  if (!f) return null;
  const { theme, videos } = f;
  return (
    <section aria-label={theme.title} className="relative overflow-hidden rounded-card border border-line bg-[radial-gradient(90%_120%_at_0%_0%,rgba(212,175,55,0.16),transparent_60%),linear-gradient(180deg,#141210,#0b0b0b)] p-5 sm:p-7">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-center">
        <div>
          {(theme.eyebrow ?? FEATURED_LABEL[f.why]) && <p className="text-[11px] font-bold tracking-wide text-gold-strong uppercase">{theme.eyebrow ?? FEATURED_LABEL[f.why]}</p>}
          <h2 className="mt-2 text-3xl leading-tight sm:text-4xl">
            <Link to={`/collections/${theme.id}`} className="hover:underline hover:decoration-2 hover:underline-offset-4">
              {theme.title}
            </Link>
          </h2>
          <div className="mt-6">
            {/* No count or running time here: the videos are right beside it. The button opens the full list. */}
            <Link to={`/collections/${theme.id}`} className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-black hover:bg-white/85">
              See more <Icon name="chevron" size={16} />
            </Link>
          </div>
        </div>
        {/* Every video of the theme, three at a time, swiped or stepped with the arrows (the count above is what's here). */}
        <div className="min-w-0">
          <Carousel label={`${theme.title}: videos`} className="gap-4 [&>*]:w-[78%] sm:[&>*]:w-[calc((100%-2rem)/3)]">
            <BadgeScope videos={videos}>
              {videos.map((v) => (
                <li key={v.id} className="min-w-0">
                  <VideoCard v={v} />
                </li>
              ))}
            </BadgeScope>
          </Carousel>
        </div>
      </div>
    </section>
  );
}

/**
 * Series Playlist: every series as a cover, newest first, the way back to past series (like a channel's playlists).
 * A cover shows a picture from the series' own videos, its name, and under it the number of videos and View full
 * playlist; it opens the series page. Filled from the archive, so a new series joins on its own.
 */
function SeriesPlaylist({ skip }: { skip: Set<string> }) {
  // The series Home already features above (the Day by Day row and the strip banner) are left out.
  const list = seriesPlaylist().filter((s) => !HOME_FEATURED.includes(s.key));
  if (!list.length) return null;
  const usedArt = new Set<string>();
  const skipThumbs = new Set([...skip].map((id) => videoById(id)?.thumb ?? ''));
  return (
    <Section title="Series Playlist">
      <Carousel label="Series Playlist" className="gap-4 [&>*]:w-[44%] sm:[&>*]:w-[calc((100%-3*1rem)/3.5)] lg:[&>*]:w-[calc((100%-3*1rem)/4)]">
        {list.map((s) => {
          // A picture from the series' own videos (from its last, usually the final table) that no other cover or card above shows.
          const art = [...s.videos].reverse().map((v) => v.thumb).find((t) => t && !usedArt.has(t) && !skipThumbs.has(t)) ?? s.videos[0].thumb;
          usedArt.add(art);
          const to = `/videos/series/${s.year}/${s.seriesKey}`;
          return (
            <li key={s.key} className="min-w-0">
              <Link to={to} className="group block">
                {/* A stack of cards behind the picture: a set of videos, not one video (as a playlist reads). */}
                <span className="relative block pt-3">
                  <span className="absolute inset-x-6 top-0 h-6 rounded-t-card bg-white/30" aria-hidden />
                  <span className="absolute inset-x-3 top-1.5 h-6 rounded-t-card bg-white/55" aria-hidden />
                  <span className="relative block aspect-video overflow-hidden rounded-card border border-line bg-surface-2 transition-colors group-hover:border-white/40">
                    <img src={art} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition-transform duration-200 group-hover:scale-[1.04]" />
                    <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded bg-black/80 px-1.5 py-0.5 text-xs font-semibold tnum">
                      <svg viewBox="0 0 16 16" className="size-3.5" fill="currentColor" aria-hidden><rect x="1" y="3" width="9" height="1.6" /><rect x="1" y="7" width="9" height="1.6" /><rect x="1" y="11" width="6" height="1.6" /><path d="M11 9.5v5l4-2.5z" /></svg>
                      {s.videos.length} {s.videos.length === 1 ? 'video' : 'videos'}
                    </span>
                  </span>
                </span>
                <span className="mt-2 line-clamp-2 block text-[15px] leading-snug font-bold group-hover:text-gold-strong">{s.name}</span>
              </Link>
            </li>
          );
        })}
      </Carousel>
    </Section>
  );
}

/** The strip banner's series and its look (CMS-set in the live service). The art: a Las Vegas Strip photo (Paris Las Vegas at dusk), 2.4:1. */
const BANNER = {
  key: '2026-lv',
  heading: 'World Series of Poker',
  title: '2026 World Series of Poker',
  place: 'Las Vegas',
  art: `${import.meta.env.BASE_URL}frames/y26/banner-vegas.jpg`,
};

/** Series Home features on their own (Day by Day row, strip banner): not repeated in the Series Playlist. */
const HOME_FEATURED = ['2026-circuit', BANNER.key];

/**
 * Strip banner: one series as a wide band, its key art on the left and its name, facts and an arrow on the right. The
 * whole band opens the series page. Editable (CMS): the series, picture, title, line, link.
 */
function SeriesBanner() {
  const s = seriesPlaylist().find((x) => x.key === BANNER.key);
  if (!s) return null;
  const to = `/videos/series/${s.year}/${s.seriesKey}`;
  const events = seasonRows(s.year).filter((r) => r.seriesKey === s.seriesKey).length;
  return (
    <Section title={BANNER.heading} action={more(to, 'View all')}>
      <Link to={to} className="group relative grid overflow-hidden rounded-card border border-line bg-[#0b1530] transition-colors hover:border-white/40 sm:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <span className="relative block aspect-[16/7] overflow-hidden sm:aspect-auto sm:min-h-64">
          <img src={BANNER.art} alt="" className="absolute inset-0 size-full object-cover object-[50%_20%] transition-transform duration-300 group-hover:scale-[1.03]" />
          <span className="absolute inset-y-0 right-0 hidden w-24 bg-gradient-to-r from-transparent to-[#0b1530] sm:block" aria-hidden />
        </span>
        <span className="flex items-center gap-4 p-5 sm:p-7">
          <span className="min-w-0 flex-1">
            <span className="block font-display text-2xl leading-tight uppercase sm:text-3xl">{BANNER.title}</span>
            <span className="mt-2 block text-sm text-white/75">{BANNER.place} · {events} events · {s.videos.length} videos</span>
          </span>
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-black/60 ring-1 ring-white/25 group-hover:bg-white group-hover:text-black" aria-hidden>
            <Icon name="chevron" size={18} />
          </span>
        </span>
      </Link>
    </Section>
  );
}

/** The most recent series on WSOP TV as a Home row: the 2026 Super Circuit Canada Main Event, day by day. */
function SeriesDayRow() {
  const videos = seasonRows(2026)
    .filter((r) => r.seriesKey === 'circuit')
    .flatMap((r) => r.videos);
  if (!videos.length) return null;
  return (
    <Section title="Super Circuit Canada, Day by Day" action={more('/videos/series/2026/circuit', 'View all')}>
      <ol className="hscroll gap-4 [&>*]:w-[78%] sm:[&>*]:w-[calc((100%-1rem)/2)] lg:[&>*]:w-[calc((100%-3*1rem)/4)]">
        <BadgeScope videos={videos}>
          {videos.map((v) => (
            <li key={v.id} className="min-w-0">
              <VideoCard v={v} />
            </li>
          ))}
        </BadgeScope>
      </ol>
    </Section>
  );
}


/** A theme's page: its note, Play all, and the videos in watching order. */
/** ← Back: the previous screen in history (Home when the page was opened directly). */
function BackLink() {
  const nav = useNavigate();
  return (
    <button onClick={() => (window.history.state?.idx > 0 ? nav(-1) : nav('/'))} className="text-sm text-muted hover:text-text">
      ← Back
    </button>
  );
}

export function CollectionPage() {
  const { id = '' } = useParams();
  const t = themeById(id);
  if (!t || !t.videos.length) return <NotFound />;
  const { theme, videos: vs } = t;
  return (
    <Page>
      {/* Back goes to exactly the screen (and the place on it) you came from. */}
      <BackLink />
      <p className="mt-3 text-[11px] font-bold tracking-wide text-gold-strong uppercase">Collection</p>
      <h1 className="mt-1 text-title">{theme.title}</h1>
      <p className="mt-2 max-w-2xl text-[15px] text-text/85">{theme.blurb}</p>
      <p className="mt-1 text-sm text-muted tnum">
        {vs.length} videos
      </p>
      {/* No Play all: the collection is a set of videos to pick from, not a playlist. */}
      <div className={cx(rowGrid, 'mt-6')}>
        <BadgeScope videos={vs}>
        {vs.map((v) => (
          <VideoCard key={v.id} v={v} />
        ))}
        </BadgeScope>
      </div>
    </Page>
  );
}


const more = (to: string, label = 'More') => (
  <Link to={to} className="text-sm font-semibold whitespace-nowrap text-muted hover:text-text">
    {label} →
  </Link>
);

/** A Home section: the title (editorial ones carry a gold label beside it, as Curated collections does) and a link. */
function Section({ title, eyebrow, label, action, children }: { title: string; eyebrow?: string; label?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <div className="mb-3 flex items-end justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-xl sm:text-2xl">
            {eyebrow && <span className={EYEBROW}>{eyebrow}</span>}
            {title}
          </h2>
          {label && <EditorialLabel>{label}</EditorialLabel>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function EditorialLabel({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.18em] text-gold-strong uppercase">
      <Icon name="star" size={12} /> {children}
    </span>
  );
}

/** My List page: everything saved, newest first, in the same cards. */
export function MyListPage() {
  const { state, signedIn, requireLogin } = useApp();
  const list = [...state.myList]
    .sort((a, b) => b.addedAt - a.addedAt)
    .map((x) => videoById(x.kind === 'archive' ? `classic-${x.id}-finaltable` : x.kind === 'event' ? (catalog.find((v) => v.eventId === x.id && v.kind !== 'clip')?.id ?? '') : x.id))
    .filter((v): v is Video => !!v);
  return (
    <Page>
      <h1 className="text-title">My List</h1>
      {!signedIn ? (
        <button onClick={() => requireLogin({ reason: 'Sign in to see My List.' })} className="mt-4 text-sm font-semibold text-gold-strong">
          Sign in to see My List →
        </button>
      ) : list.length ? (
        <div className={cx(rowGrid, 'mt-6')}>
          <BadgeScope videos={list}>
          {list.map((v) => (
            <VideoCard key={v.id} v={v} />
          ))}
          </BadgeScope>
        </div>
      ) : (
        <p className="mt-4 text-sm text-muted">Nothing saved yet. Use My List on any video to keep it here.</p>
      )}
    </Page>
  );
}

// ---- Live -------------------------------------------------------------------------------------------

/** Live: opens the full-screen player on the asked-for (or first) live event or 24/7 channel. */
export function LivePage() {
  const { state } = useApp();
  const now = useTick(15_000);
  const [params] = useSearchParams();
  // The live page is the full-screen player now: the asked-for (or first) event or channel, with the side panel.
  const sources = [...catalog.filter((x) => isLive(x, state.streamMode)), ...channels.map((c) => channelVideo(c.id, now)).filter((x): x is Video => !!x)];
  const v = sources.find((x) => x.id === params.get('v')) ?? sources[0];
  return v ? <Navigate to={`/watch/${v.id}`} replace /> : <Navigate to="/" replace />;
}

// ---- Schedule ---------------------------------------------------------------------------------------

const BREAKS = ['Coming Up', 'A continuación'];

/** The series running now (none in the between-series preview). */
export const runningSeries = (off: boolean) => (off ? undefined : series.find((s) => Date.parse(s.start) <= Date.now() && Date.now() <= Date.parse(s.end)));

/** A reminder toggle (sign-in required), kept in `state.reminders` under `key`. */
function useReminder(key: string, what: string) {
  const { state, set, toast, signedIn, requireLogin } = useApp();
  const on = state.reminders.includes(key);
  const toggle = () => {
    if (!signedIn) return requireLogin({ reason: 'Sign in to get a reminder.' });
    set((x) => ({ reminders: on ? x.reminders.filter((k) => k !== key) : [...x.reminders, key] }));
    toast(on ? 'Reminder removed' : `We'll remind you before ${what} starts`);
  };
  return [on, toggle] as const;
}

const titleOf = (x: { e: TourEvent; d: Day }) => `${x.e.name.replace(' World Championship', '')} · ${x.d.label}`;

// ---- Events -----------------------------------------------------------------------------------------

const eventVideos = (id: string) => catalog.filter((v) => v.eventId === id && v.kind === 'broadcast');

export function EventCard({ e }: { e: TourEvent }) {
  const { state } = useApp();
  const list = eventVideos(e.id);
  const cover = list.find((v) => stageOf(v) === 'Final Table') ?? list[list.length - 1];
  const art = cover ? { src: cover.thumb, pos: cover.thumbPos, fit: cover.thumbFit } : dayArt(e, e.days[0]);
  const ahead = e.days.filter((d) => d.status === 'upcoming').length;
  // Replays only: a broadcast that is on air now is not counted, and the card carries no LIVE tag.
  const replayCount = list.filter((v) => !isLive(v, state.streamMode)).length;
  return (
    <Link to={`/events/${e.id}`} className="group block min-w-0">
      <span className="relative block aspect-video overflow-hidden rounded-card bg-surface-2">
        <img src={art.src} style={artStyle(art)} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition-transform duration-200 group-hover:scale-[1.03]" />
      </span>
      <span className="mt-2 block truncate text-[15px] font-semibold group-hover:text-gold-strong">{e.name.replace(' World Championship', '')}</span>
      <span className="mt-0.5 block truncate text-xs text-muted">
        {seriesById(e.seriesId).name} · {replayCount ? `${replayCount} replay${replayCount === 1 ? '' : 's'}` : `${ahead} coming up`}
      </span>
    </Link>
  );
}

/**
 * Schedule, as on wsop.com/schedule: the year's series (three or four big ones) as cards under month headings — tag,
 * name, dates, venue; each opens its page with the broadcast schedule. Only a series that is live carries anything to
 * press on the list: the LIVE badge, its live broadcasts and Watch live.
 */
type ScheduleItem = { e: TourEvent; d: Day };
type SeriesStop = { id: string; name: string; venue: string; city: string; tz?: string; start: string; end: string; art: Art };

const DAY_MS = 86_400_000;
/** The season's WSOP series (the 2025 Las Vegas series), from the data. */
/** The Schedule's moment (see SchedulePage). */
const SCHEDULE_AT = Date.parse('2026-07-14T21:00:00Z');
/** A season is one calendar year: the Schedule opens on this year, and the years above go back to 2018. */
const SCHEDULE_YEAR = 2026;
const SCHEDULE_YEARS = Array.from({ length: SCHEDULE_YEAR - 2018 + 1 }, (_, i) => SCHEDULE_YEAR - i);
const SEASON: SeriesStop[] = [
  // The demo series' dates cover all of their broadcasts.
  // The 2026 season (one calendar year): WSOP Europe (Prague), the World Series of Poker, Super Circuit Canada, Paradise.
  // 2025 Paradise (Dec 2025) belongs to the 2025 season.
  ...['eu26', 'lv26', 'ca26'].map((id) => series.find((x) => x.id === id)!).map((s) => {
    const starts = events.filter((e) => e.seriesId === s.id).flatMap((e) => e.days.map((d) => d.start));
    const first = [s.start, ...starts].sort()[0];
    const last = [s.end, ...starts].sort().pop()!;
    return { ...s, start: first, end: last, art: s.id === 'lv26' ? TABLE_ART[0] : s.id === 'eu26' ? VENUE_ART[2] : VENUE_ART[0] };
  }),
  // 2026 WSOP Paradise, Dec 1 – 18, 2026 (the fourth edition): https://pokerfuse.com/latest-news/2025/12/wsop-reveals-2026-dates-revamps-player-year-race/
  // No broadcast schedule yet: the fold says it is announced closer to the series.
  { id: 'pa26', name: '2026 WSOP Paradise', venue: 'Atlantis Paradise Island', city: 'Paradise Island, Bahamas', tz: 'America/Nassau', start: '2026-12-01T15:00:00Z', end: '2026-12-19T04:59:00Z', art: VENUE_ART[3] },
];

const seriesState = (s: SeriesStop, now: number) => (Date.parse(s.start) <= now && now <= Date.parse(s.end) ? 'live' : Date.parse(s.start) > now ? 'upcoming' : 'past');
const shortDate = (iso: string, tz: string) => new Intl.DateTimeFormat('en-US', { month: 'short', day: '2-digit', year: 'numeric', timeZone: tz }).format(new Date(iso));

/**
 * Schedule: the season's series in date order, each a fold (picture, state, name, dates, venue). The running series is
 * open on arrival (else the next one); `/schedule/:seriesId` opens a given one. Open, a series shows its broadcasts
 * still to come (live first), with the ones already shown folded under "Earlier broadcasts".
 */
export function SchedulePage() {
  const { seriesId } = useParams();
  const [params, setParams] = useSearchParams();
  // One season = one calendar year. The page opens on this year; `?year=` picks another (a series link is always this year).
  const asked = Number(params.get('year'));
  const year = !seriesId && SCHEDULE_YEARS.includes(asked) ? asked : SCHEDULE_YEAR;
  const pick = (y: number) => setParams(y === SCHEDULE_YEAR ? {} : { year: String(y) }, { replace: true });
  return (
    <Page>
      {/* The page title, the same as Browse's (Schedule has no sub-menu, so no tabs under it). */}
      <h1 className={PAGE_TITLE}>Schedule</h1>
      {/* No line under the title: the pull-down says the season. The season: one calendar year, picked from a pull-down
          like Browse's year (this year first), as far under the title as Browse's. */}
      <div className="mt-5">
        <label className="relative inline-block">
          <span className="sr-only">Season</span>
          <select
            value={String(year)}
            onChange={(e) => pick(Number(e.target.value))}
            className="h-11 w-56 appearance-none rounded-chip border border-line-strong bg-surface px-4 pr-10 text-[15px] font-bold tnum"
          >
            {SCHEDULE_YEARS.map((y) => (
              <option key={y} value={y}>
                {y} Season
              </option>
            ))}
          </select>
          <Icon name="chevron" size={16} className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 rotate-90 text-muted" />
        </label>
      </div>
      {year === SCHEDULE_YEAR ? <ThisSeason seriesId={seriesId} /> : <PastSeason key={year} year={year} />}
    </Page>
  );
}

/** This year's series in date order: past, live and upcoming, each a fold. */
function ThisSeason({ seriesId }: { seriesId?: string }) {
  // The Schedule shows the season as signed off: Jul 14, 2026 in Las Vegas, the Main Event final table on air (the rest of
  // the demo is set on May 15, 2026). The clock keeps moving from there.
  const now = useTick(60_000) - DEMO_NOW + SCHEDULE_AT;
  const byStart = [...SEASON].sort((a, b) => a.start.localeCompare(b.start));
  const first =
    SEASON.find((x) => x.id === seriesId) ??
    SEASON.find((x) => seriesState(x, now) === 'live') ??
    byStart.find((x) => seriesState(x, now) === 'upcoming') ??
    byStart[byStart.length - 1];
  const [open, setOpen] = useState<Set<string>>(() => new Set([first.id]));
  useEffect(() => setOpen((o) => (o.has(first.id) ? o : new Set([...o, first.id]))), [first.id]);
  const toggle = (id: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  // Order policy for the series: live on top (several → earliest start first), then upcoming (soonest first), then past at the bottom (most recent first).
  const RANK = { live: 0, upcoming: 1, past: 2 } as const;
  const ordered = [...SEASON].sort((a, b) => {
    const ra = RANK[seriesState(a, now)], rb = RANK[seriesState(b, now)];
    return ra - rb || (ra === 2 ? b.start.localeCompare(a.start) : a.start.localeCompare(b.start));
  });
  return (
    <div className="mt-6 flex flex-col gap-3">
      {ordered.map((x) => (
        <SeriesFold key={x.id} s={x} open={open.has(x.id)} onToggle={() => toggle(x.id)} now={now} />
      ))}
    </div>
  );
}

/** Past years' series with known dates and venues (the rest show their city only). */
const PAST_STOPS: Record<string, string> = { '2025-lv': 'lv25', '2025-eu': 'eu25', '2025-pa': 'pa25', '2024-pa': 'pa24' };
const PAST_CITY: Partial<Record<SeriesGroup['seriesKey'], string>> = { lv: 'Las Vegas, NV', pa: 'Paradise Island, Bahamas' };

/**
 * A past year: its series in the order they ran (all Past), each a fold that lists its broadcast events with Watch on
 * WSOP TV. The Las Vegas series opens on arrival.
 */
function PastSeason({ year }: { year: number }) {
  const groups = [...seasonSeries(year)].reverse();
  const [open, setOpen] = useState<Set<string>>(() => new Set([(groups.find((g) => g.seriesKey === 'lv') ?? groups[0])?.key ?? '']));
  const toggle = (k: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  if (!groups.length) return <p className="mt-6 rounded-panel border border-line bg-surface-2 p-5 text-sm text-muted">No series with broadcasts in {year}.</p>;
  return (
    <div className="mt-6 flex flex-col gap-3">
      {groups.map((g) => (
        <PastSeriesFold key={g.key} g={g} open={open.has(g.key)} onToggle={() => toggle(g.key)} />
      ))}
    </div>
  );
}

function PastSeriesFold({ g, open, onToggle }: { g: SeriesGroup; open: boolean; onToggle: () => void }) {
  const { state } = useApp();
  const stop = PAST_STOPS[g.key] ? series.find((x) => x.id === PAST_STOPS[g.key]) : undefined;
  const videos = g.events.flatMap((r) => r.videos);
  const art = [...videos].reverse().find((v) => v.thumb)?.thumb;
  const bodyId = `fold-${g.key}`;
  return (
    <section aria-label={g.name} className="overflow-hidden rounded-panel border border-line bg-surface">
      <button onClick={onToggle} aria-expanded={open} aria-controls={bodyId} className="flex w-full items-center gap-4 p-3 text-left hover:bg-surface-2 sm:p-4">
        {art ? <img src={art} alt="" className="aspect-video w-24 shrink-0 rounded-card object-cover opacity-70 sm:w-32" /> : <span className="aspect-video w-24 shrink-0 rounded-card bg-surface-2 sm:w-32" />}
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="rounded-[4px] border border-line-strong px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-muted uppercase">Past</span>
            <span className="text-xs font-semibold text-muted tnum">
              Replays · {g.events.length} event{g.events.length === 1 ? '' : 's'}
            </span>
          </span>
          <span className={cx('mt-1 block text-lg font-bold sm:text-xl', !open && 'text-text/80')}>{g.name}</span>
          <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted sm:text-sm">
            {stop ? (
              <>
                <span className="tnum">{shortDate(stop.start, stop.tz ?? state.tz)} – {shortDate(stop.end, stop.tz ?? state.tz)}</span>
                <span className="hidden sm:inline">{stop.venue} · {stop.city}</span>
              </>
            ) : (
              PAST_CITY[g.seriesKey] && <span>{PAST_CITY[g.seriesKey]}</span>
            )}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 text-sm font-semibold text-text/85">
          <span className="hidden sm:inline">{open ? 'Hide' : 'Schedule'}</span>
          <span className="grid size-9 place-items-center rounded-full border border-line-strong">
            <Icon name="chevron" size={18} className={cx('transition-transform', open ? '-rotate-90' : 'rotate-90')} />
          </span>
        </span>
      </button>
      {open && (
        <div id={bodyId} className="border-t border-line px-3 pt-4 pb-5 sm:px-5">
          <PastEvents g={g} />
        </div>
      )}
    </section>
  );
}

/**
 * A past series' broadcast events: Main Event first, then the newest events, each with Watch on WSOP TV (its final
 * table, else its first broadcast). Ten rows, then Show all.
 */
function PastEvents({ g }: { g: SeriesGroup }) {
  const [all, setAll] = useState(false);
  const MAX = 10;
  const rows = all ? g.events : g.events.slice(0, MAX);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Every broadcast is on demand.</p>
        <Link to={`/videos/series/${g.year}/${g.seriesKey}`} className="text-sm font-semibold text-muted hover:text-text">
          All videos from this series →
        </Link>
      </div>
      <div className="mt-3 overflow-x-auto rounded-panel border border-line">
        <table className="w-full min-w-[44rem] text-left text-sm">
          <thead className="bg-surface-2 text-xs text-muted">
            <tr>
              <th className="px-4 py-3 font-semibold">Event</th>
              <th className="px-4 py-3 font-semibold">Buy-in</th>
              <th className="px-4 py-3 font-semibold">Game</th>
              <th className="px-4 py-3 font-semibold">Videos</th>
              <th className="px-4 py-3" aria-label="Watch" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <PastEventRow key={r.key} r={r} />
            ))}
          </tbody>
        </table>
      </div>
      {g.events.length > MAX && (
        <div className="mt-3 text-center">
          <Button size="sm" variant="outline" onClick={() => setAll((x) => !x)} aria-expanded={all}>
            {all ? 'Show fewer' : `Show all ${g.events.length} events`}
          </Button>
        </div>
      )}
    </>
  );
}

function PastEventRow({ r }: { r: SeasonRow }) {
  const ev = archiveEvent(r.key)?.event;
  const m = /^#(\d+) · (.*)$/.exec(r.title);
  const name = m ? m[2] : r.title;
  const watch = r.videos.find((v) => /final table|final day/i.test(v.title)) ?? r.videos[0];
  return (
    <tr className="bg-surface text-text/85">
      <td className="px-4 py-3">
        {m && <span className="block text-xs text-gold-strong">Event #{m[1]}</span>}
        <span className="mt-0.5 block text-[15px] font-bold">{name}</span>
      </td>
      {/* Rows without an archive record (this year's uploads): the buy-in from the event's name; a Main Event is No-Limit Hold'em. */}
      <td className="px-4 py-3 tnum">{(ev && fmtBuyIn(ev)) || /^[€$][\d,]+/.exec(name)?.[0] || '—'}</td>
      <td className="px-4 py-3">{ev?.game ?? (/Main Event/.test(name) ? 'No-Limit Hold’em' : '—')}</td>
      <td className="px-4 py-3 tnum">{r.videos.length}</td>
      <td className="px-4 py-3 text-right">
        {watch && (
          <Link to={`/watch/${watch.id}`}>
            <Button size="sm" variant="secondary" tabIndex={-1} className="whitespace-nowrap">
              <Icon name="play" size={14} /> Watch on WSOP TV
            </Button>
          </Link>
        )}
      </td>
    </tr>
  );
}

/**
 * One series as a fold: the bar (picture, state, name, dates, venue, and a Show / Hide button) is always on view;
 * open, it holds the series' broadcast schedule. The running series opens by itself, the past and later ones stay folded.
 */
function SeriesFold({ s, open, onToggle, now }: { s: SeriesStop; open: boolean; onToggle: () => void; now: number }) {
  const { state } = useApp();
  const st = seriesState(s, now);
  const left = Math.ceil((Date.parse(s.start) - now) / DAY_MS);
  const bodyId = `fold-${s.id}`;
  return (
    <section aria-label={s.name} className={cx('overflow-hidden rounded-panel border bg-surface', st === 'live' ? 'border-gold/70' : 'border-line')}>
      <button onClick={onToggle} aria-expanded={open} aria-controls={bodyId} className="flex w-full items-center gap-4 p-3 text-left hover:bg-surface-2 sm:p-4">
        <img src={s.art.src} style={artStyle(s.art)} alt="" className={cx('aspect-video shrink-0 rounded-card object-cover', 'w-24 sm:w-32', st === 'past' && 'opacity-70')} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            {st === 'live' ? (
              <LiveTag />
            ) : (
              <span className="rounded-[4px] border border-line-strong px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-muted uppercase">{st === 'upcoming' ? 'Upcoming' : 'Past'}</span>
            )}
            {/* Live: the LIVE tag says it (no day count). */}
            {st !== 'live' && <span className="text-xs font-semibold text-muted tnum">{st === 'upcoming' ? (left <= 1 ? 'Starts tomorrow' : `Starts in ${left} days`) : 'Replays'}</span>}
          </span>
          <span className={cx('mt-1 block font-bold', 'text-lg sm:text-xl', st === 'past' && !open && 'text-text/80')}>{s.name}</span>
          <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted sm:text-sm">
            <span className="tnum">{shortDate(s.start, s.tz ?? state.tz)} – {shortDate(s.end, s.tz ?? state.tz)}</span>
            <span className="hidden sm:inline">{s.venue} · {s.city}</span>
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 text-sm font-semibold text-text/85">
          <span className="hidden sm:inline">{open ? 'Hide' : 'Schedule'}</span>
          <span className="grid size-9 place-items-center rounded-full border border-line-strong">
            <Icon name="chevron" size={18} className={cx('transition-transform', open ? '-rotate-90' : 'rotate-90')} />
          </span>
        </span>
      </button>
      {open && (
        <div id={bodyId} className="border-t border-line px-3 pt-4 pb-5 sm:px-5">
          <SeriesSchedule s={s} now={now} />
        </div>
      )}
    </section>
  );
}

/**
 * A series' broadcasts: the ones still to come (live included) in date order, then the ones already shown, folded
 * under "Earlier broadcasts (n)", newest first, each with its replay. A series that is over lists its replays only.
 */
function SeriesSchedule({ s, now }: { s: SeriesStop; now: number }) {
  const { state } = useApp();
  const st = seriesState(s, now);
  // Recommended from this series: its latest replays, then its key hands (four in all).
  const ofSeries = catalog.filter((v) => v.eventId && eventById(v.eventId)?.seriesId === s.id && !isLive(v, state.streamMode));
  // The 2026 series: the WSOP channel's real uploads of it (its broadcasts here are schedule entries, not files).
  const seriesVideos = s.id === 'lv26' ? ytGroup('season26').slice(0, 4) : [...ofSeries.filter((v) => v.kind === 'broadcast').reverse().slice(0, 2), ...ofSeries.filter((v) => v.kind === 'clip').slice(0, 2)];
  // All replays: this series' page in Browse (its events and videos), when Browse has one.
  const seriesKey = ({ lv: 'lv', eu: 'eu', ca: 'circuit', pa: 'pa' } as const)[s.id.slice(0, 2) as 'lv' | 'eu' | 'ca' | 'pa'];
  const seriesYear = Number(s.name.slice(0, 4));
  const seriesPage = seriesKey && seasonRows(seriesYear).some((r) => r.seriesKey === seriesKey) ? `/videos/series/${seriesYear}/${seriesKey}` : undefined;
  const status = (d: Day) => (d.id === HERO_DAY_ID ? state.streamMode : d.status);
  const all = events
    .filter((e) => e.seriesId === s.id)
    .flatMap((e) => e.days.map((d) => ({ e, d })))
    .sort((a, b) => a.d.start.localeCompare(b.d.start));
  // At most 10 rows: a series with more broadcast days lists one row per event (live day, else final table, else last day).
  const MAX_ROWS = 10;
  const pool =
    all.length <= MAX_ROWS
      ? all
      : events
          .filter((e) => e.seriesId === s.id)
          .map((e) => {
            const d = e.days.find((x) => isBroadcasting(status(x))) ?? e.days.find((x) => x.label === 'Final Table') ?? e.days[e.days.length - 1];
            return { e, d };
          });
  // Order policy: live on top (several at once → by start time, then event number), then upcoming (soonest first),
  // then aired at the bottom (newest first). The cap keeps every live row and cuts from the bottom.
  const byStart = (a: ScheduleItem, b: ScheduleItem) => a.d.start.localeCompare(b.d.start) || a.e.number - b.e.number;
  const liveRows = pool.filter((x) => isBroadcasting(status(x.d))).sort(byStart);
  const upcomingRows = pool.filter((x) => status(x.d) === 'upcoming').sort(byStart);
  const airedRows = pool.filter((x) => status(x.d) === 'vod').sort((a, b) => b.d.start.localeCompare(a.d.start) || a.e.number - b.e.number);
  const rows = [...liveRows, ...upcomingRows, ...airedRows].slice(0, Math.max(MAX_ROWS, liveRows.length));
  const ahead = rows.filter((x) => status(x.d) !== 'vod');
  const earlier = rows.filter((x) => status(x.d) === 'vod');
  const table = (rows: ScheduleItem[]) => (
    <div className="mt-3 overflow-x-auto rounded-panel border border-line">
      <table className="w-full min-w-[44rem] text-left text-sm">
        <thead className="bg-surface-2 text-xs text-muted">
          <tr>
            <th className="px-4 py-3 font-semibold">Date</th>
            <th className="px-4 py-3 font-semibold">Event</th>
            <th className="px-4 py-3 font-semibold">Buy-in</th>
            <th className="px-4 py-3 font-semibold">Game</th>
            <th className="px-4 py-3" aria-label="Watch" />
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map(({ e, d }) => (
            <BroadcastRow key={d.id} e={e} d={d} st={status(d)} venueTz={s.tz ?? VENUE_TZ} />
          ))}
        </tbody>
      </table>
    </div>
  );
  // A series that is over with no schedule entries lists its broadcast events from Browse (the same rows as a past year).
  const browseGroup = !all.length && st === 'past' ? seasonSeries(Number(s.name.slice(0, 4))).find((g) => g.name === s.name) : undefined;
  if (browseGroup) return <PastEvents g={browseGroup} />;
  if (!all.length)
    return (
      <p className="rounded-panel border border-line bg-surface-2 p-5 text-sm text-muted">
        {st === 'past' ? 'Replays of this series are in Browse.' : 'The broadcast schedule is announced closer to the series.'}
      </p>
    );
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {st === 'past' ? 'Every broadcast is on demand. ' : ''}Times in your time zone ({tzAbbr(state.tz, new Date(now))}), with local time in {s.city.split(',')[0]}.
        </p>
        {/* A series that is over: no extra button here; its Videos row below carries the one All replays → link. */}
      </div>
      {/* One table: a series that is over reads first day to last; a running one puts live and upcoming on top. */}
      {rows.length > 0 && table(ahead.length === 0 ? [...earlier].reverse() : rows)}
      {/* The series' videos: newest replays and key hands, with what they are and how long they run. */}
      {seriesVideos.length > 0 && (
        <div className="mt-6">
          <div className="mb-3 flex items-end justify-between gap-3">
            <h3 className="text-base font-bold">Videos from this series</h3>
            {seriesPage && (
              <Link to={seriesPage} className="text-sm font-semibold text-muted hover:text-text">
                All replays →
              </Link>
            )}
          </div>
          <div className={rowGrid}>
            <BadgeScope videos={seriesVideos}>
            {seriesVideos.map((v) => (
              <VideoCard key={v.id} v={v} />
            ))}
            </BadgeScope>
          </div>
        </div>
      )}
    </>
  );
}

/** One broadcast in the table: date block (with the venue's local time), event and broadcast, buy-in, game, and what you can do. */
function BroadcastRow({ e, d, st, venueTz }: ScheduleItem & { st: Day['status']; venueTz: string }) {
  const { state } = useApp();
  const title = titleOf({ e, d });
  const [on, toggle] = useReminder(`day:${d.id}`, title);
  const date = new Date(d.start);
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { ...o, timeZone: state.tz }).format(date);
  const live = isBroadcasting(st);
  return (
    <tr className={cx(live ? 'bg-live/5' : 'bg-surface', st === 'vod' && 'text-text/80')}>
      <td className="px-4 py-3">
        <span className="flex w-24 flex-col items-center overflow-hidden rounded-card border border-line text-center leading-tight">
          <span className="block w-full bg-surface-3 py-0.5 text-[11px] text-muted">{part({ month: 'short' })}</span>
          <span className="block pt-1 text-lg font-black tnum">{part({ day: '2-digit' })}</span>
          <span className="block text-[10px] font-bold text-muted uppercase">{part({ weekday: 'short' })}</span>
          <span className="block pb-1 text-xs font-semibold tnum">{fmtTime(d.start, state.tz)}</span>
          <span className="block w-full border-t border-line py-0.5 text-[10px] text-muted tnum">{fmtTime(d.start, venueTz)} local</span>
        </span>
      </td>
      <td className="px-4 py-3">
        {e.number > 0 && <span className="block text-xs text-gold-strong">Event #{e.number}</span>}
        <span className="mt-0.5 flex flex-wrap items-center gap-2">
          {live && <LiveTag />}
          <span className="text-[15px] font-bold">{title}</span>
        </span>
      </td>
      <td className="px-4 py-3 tnum">{e.buyIn ? (e.currency === '€' ? `€${e.buyIn.toLocaleString('en-US')}` : money(e.buyIn)) : 'TBA'}</td>
      <td className="px-4 py-3">{e.game}</td>
      <td className="px-4 py-3 text-right">
        {live ? (
          <Link to={`/watch/${d.id}`}>
            <Button size="sm" variant="primary" tabIndex={-1}>
              <Icon name="play" size={14} /> Watch live
            </Button>
          </Link>
        ) : st === 'upcoming' ? (
          <Button size="sm" variant={on ? 'secondary' : 'outline'} onClick={toggle} aria-pressed={on}>
            <Icon name={on ? 'check' : 'bell'} size={14} /> {on ? 'Reminder set' : 'Remind me'}
          </Button>
        ) : (
          // On demand: Watch on WSOP TV (grey, so Watch live stays the one red button in the table).
          <Link to={`/watch/${d.id}`}>
            <Button size="sm" variant="secondary" tabIndex={-1} className="whitespace-nowrap">
              <Icon name="play" size={14} /> Watch on WSOP TV
            </Button>
          </Link>
        )}
      </td>
    </tr>
  );
}

/** One event: its broadcasts in order and its key hands. */
export function EventPage() {
  const { eventId = '' } = useParams();
  const { state } = useApp();
  const e = eventById(eventId);
  const list = e ? eventVideos(e.id) : [];
  const ahead = e ? e.days.filter((d) => d.status === 'upcoming' && d.id !== HERO_DAY_ID) : [];
  if (!e || !(list.length + ahead.length)) return <NotFound />;
  const live = list.some((v) => isLive(v, state.streamMode));
  const clips = highlightClips.filter((v) => v.eventId === e.id);
  return (
    <Page className="space-y-10">
      <div>
        <BackButton fallback={`/videos/year/${seriesById(e.seriesId).name.slice(0, 4)}`} />
        <h1 className="mt-2 text-title">{e.name.replace(' World Championship', '')}</h1>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
          {live && <LiveTag />}
          <span>
            {seriesById(e.seriesId).name} · {e.game} · Buy-in {e.buyIn ? money(e.buyIn) : 'Invitational'} · {e.entrants.toLocaleString('en-US')} entries · Prize pool {money(e.prizePool)}
          </span>
        </p>
        {/* The winner: on to their page (the loop: event → player). */}
        {e.winnerId ? (
          <p className="mt-3 text-[15px]">
            Winner ·{' '}
            <Link to={`/videos/players/${e.winnerId}`} className="font-semibold text-gold-strong hover:underline">
              {playerById(e.winnerId).name}
            </Link>{' '}
            <span className="text-muted tnum">· {money(e.firstPrize)}</span>
          </p>
        ) : (
          live && <p className="mt-3 text-[15px] font-semibold">The final table is on air now</p>
        )}
      </div>
      <section aria-label="Broadcasts">
        <h2 className="mb-3 text-xl sm:text-2xl">Broadcasts</h2>
        <div className={rowGrid}>
          <BadgeScope videos={list}>
          {list.map((v) => (
            <VideoCard key={v.id} v={v} progress={state.progress[v.id] ? state.progress[v.id] / v.durationSec : undefined} />
          ))}
          </BadgeScope>
          {ahead.map((d) => (
            <UpcomingCard key={d.id} e={e} d={d} />
          ))}
        </div>
      </section>
      <VideoRow title="Key Hands" videos={clips} action={<Link to={`/tag/event-${e.id}`} className="text-sm font-semibold text-muted hover:text-text">All videos →</Link>} />
    </Page>
  );
}

// ---- 24/7 channel cards (Home) -------------------------------------------------------------------------

/**
 * One 24/7 channel: its picture, what's on, the channel (no end time) and Watch now. On the Channel guide the card
 * selects the channel (`onSelect`); on Home the whole card opens it on Live.
 */
function ChannelCard({ c, now, selected, onSelect }: { c: LinearChannel; now: number; selected?: boolean; onSelect?: () => void }) {
  const p = programAt(c.id, now);
  const a = CHANNEL_ART[c.id];
  const hit = "block w-full min-w-0 text-left after:absolute after:inset-0 after:content-['']";
  const text = (
    <>
      <span className="block truncate text-base font-bold" title={p?.title}>
        {p?.title}
      </span>
      <span className="mt-0.5 block truncate text-sm text-muted tnum">
        {c.name}
      </span>
    </>
  );
  return (
    <div className={cx('relative flex min-w-0 items-center gap-3.5 rounded-panel border p-3 transition-colors duration-150', selected ? 'border-gold bg-gold-dim' : 'border-line-strong bg-surface hover:border-text/40')}>
      <img src={a.src} style={artStyle(a)} alt="" className="size-16 shrink-0 rounded-card object-cover" />
      <div className="min-w-0 flex-1">
        {/* The whole card is the hit area; the Watch link sits above it. */}
        {onSelect ? (
          <button role="tab" aria-selected={selected} onClick={onSelect} className={hit}>
            {text}
          </button>
        ) : (
          <Link to={`/watch/ch-${c.id}`} className={hit} aria-label={`${c.name}: ${p?.title ?? ''}`}>
            {text}
          </Link>
        )}
        <Link to={`/watch/ch-${c.id}`} className="relative z-10 mt-1.5 inline-flex items-center gap-1.5 text-sm font-semibold text-gold-strong hover:underline">
          <Icon name="play" size={14} /> Watch now
        </Link>
      </div>
    </div>
  );
}

/** Home: the four 24/7 channels right under the banner. */
export function TodayCards({ now }: { now: number }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="24/7 channels">
      {channels.map((c) => (
        <ChannelCard key={c.id} c={c} now={now} />
      ))}
    </div>
  );
}

