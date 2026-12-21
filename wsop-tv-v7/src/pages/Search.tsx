// Search (as agreed in the Functional Clarification Document):
// - Empty box: Recent Searches (up to 5, newest first, no duplicates, × to remove), then Recommended Searches (up to 5,
//   CMS-picked). No recent searches → Recommended Searches only.
// - Typing: suggestions only (from the first character, up to 6, best match first), each labelled Event, Broadcast or
//   Player, the typed text highlighted. Enter without picking a suggestion opens the full results.
// - Results: one page, the same layout for every search, grouped Players, Events, Videos. No filters, no tabs.
//   Broadcast labels: Live, Upcoming, Replay. Player → player page, Event → the series page at that event, Video → detail.
// - No results: the message, then Recommended Videos and Recommended Players (CMS-picked, five each).
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../state/app';
import { EmptyState, Icon, Page, cx } from '../components/ui';
import { searchAll, statusOf, suggestions, playerPhoto, type EventHit, type PlayerHit, type VideoHit } from '../v4/search7';
import { VideoCard, BadgeScope, rowGrid } from '../v4/detail';
import { recommended } from '../v4/catalog';
import { WSOP_LEGENDS } from '../v4/browse';

/** Recommended Searches (CMS in the live service): up to five keywords. */
const RECOMMENDED_SEARCHES = ['Main Event', 'Final Table', 'Michael Mizrachi', 'High Roller', 'Super Circuit Canada'];
const RECENT_MAX = 5;

/** The typed text highlighted in a suggestion. */
function Marked({ text, q }: { text: string; q: string }) {
  const i = text.toLowerCase().indexOf(q.trim().toLowerCase());
  if (!q.trim() || i < 0) return <>{text}</>;
  const n = q.trim().length;
  return (
    <>
      {text.slice(0, i)}
      <mark className="bg-transparent font-bold text-gold-strong">{text.slice(i, i + n)}</mark>
      {text.slice(i + n)}
    </>
  );
}

export function Search() {
  const { state, set } = useApp();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const [draft, setDraft] = useState(q);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  useEffect(() => setDraft(q), [q]);
  useEffect(() => input.current?.focus(), []);

  const suggest = useMemo(() => suggestions(draft, state.streamMode), [draft, state.streamMode]);
  const results = useMemo(() => (q ? searchAll(q, state.streamMode) : undefined), [q, state.streamMode]);
  const recent = state.recentSearches.slice(0, RECENT_MAX);

  const commit = (text: string) => {
    const v = text.trim();
    setOpen(false);
    setActive(-1);
    if (!v) return setParams({}, { replace: true });
    setParams({ q: v }, { replace: true });
    set((s) => ({ recentSearches: [v, ...s.recentSearches.filter((x) => x.toLowerCase() !== v.toLowerCase())].slice(0, RECENT_MAX) }));
  };
  const removeRecent = (v: string) => set((s) => ({ recentSearches: s.recentSearches.filter((x) => x !== v) }));

  // Suggestions only while typing (never the recent or recommended lists).
  const showSuggest = open && !!draft.trim() && draft.trim() !== q && suggest.length > 0;
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' && showSuggest) (e.preventDefault(), setActive((a) => (a + 1) % suggest.length));
    else if (e.key === 'ArrowUp' && showSuggest) (e.preventDefault(), setActive((a) => (a <= 0 ? suggest.length - 1 : a - 1)));
    else if (e.key === 'Escape') setOpen(false);
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (showSuggest && active >= 0) {
        commit(draft);
        return nav(suggest[active].to);
      }
      commit(draft);
    }
  };

  return (
    <Page className="max-w-5xl">
      <h1 className="sr-only">Search</h1>
      <form role="search" onSubmit={(e) => (e.preventDefault(), commit(draft))} className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOpen(false)}>
        <label htmlFor="search-input" className="sr-only">
          Search players, events and videos
        </label>
        <Icon name="search" size={20} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-subtle" />
        <input
          id="search-input"
          ref={input}
          value={draft}
          onChange={(e) => (setDraft(e.target.value), setOpen(true), setActive(-1))}
          onFocus={() => setOpen(true)}
          onKeyDown={onKey}
          role="combobox"
          aria-expanded={showSuggest}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          placeholder="Search players, events and videos"
          className="h-14 w-full rounded-panel border border-line-strong bg-surface pr-12 pl-12 text-base placeholder:text-subtle focus:border-gold focus:outline-none"
        />
        {draft && (
          <button type="button" onClick={() => (setDraft(''), commit(''), input.current?.focus())} aria-label="Clear search" className="absolute top-1/2 right-3 -translate-y-1/2 rounded-chip p-2 text-muted hover:text-text">
            <Icon name="close" size={18} />
          </button>
        )}
        {showSuggest && (
          <div className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-panel border border-line-strong bg-surface py-2 shadow-2xl">
            <ul id={listId} role="listbox" aria-label="Suggestions">
              {suggest.map((s, i) => (
                <li key={s.label + s.title} id={`${listId}-${i}`} role="option" aria-selected={active === i}>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => (commit(draft), nav(s.to))} className={cx('flex w-full items-center gap-3 px-4 py-2 text-left text-sm', active === i ? 'bg-surface-2' : 'hover:bg-surface-2')}>
                    <Icon name="search" size={15} className="text-subtle" />
                    <span className="min-w-0 flex-1 truncate">
                      <Marked text={s.title} q={draft} />
                    </span>
                    <span className="label text-[10px] text-subtle">{s.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </form>

      {!q ? (
        <StartState recent={recent} onPick={(v) => (setDraft(v), commit(v))} onRemove={removeRecent} />
      ) : results && results.players.length + results.events.length + results.videos.length > 0 ? (
        <Results players={results.players} events={results.events} videos={results.videos} />
      ) : (
        <NoResults q={q} />
      )}
    </Page>
  );
}

/** Empty box: Recent Searches (if any), then Recommended Searches. */
function StartState({ recent, onPick, onRemove }: { recent: string[]; onPick: (v: string) => void; onRemove: (v: string) => void }) {
  const chip = 'rounded-full border border-line-strong py-1.5 text-[13px] font-semibold hover:text-gold-strong';
  return (
    <div className="mt-8 space-y-8">
      {recent.length > 0 && (
        <section aria-label="Recent Searches">
          <h2 className="label mb-3 text-subtle">Recent Searches</h2>
          <ul className="flex flex-wrap gap-2">
            {recent.map((r) => (
              <li key={r} className="flex items-center rounded-full border border-line-strong">
                <button onClick={() => onPick(r)} className="py-1.5 pr-1 pl-3.5 text-[13px] font-semibold hover:text-gold-strong">
                  {r}
                </button>
                <button onClick={() => onRemove(r)} aria-label={`Remove “${r}” from recent searches`} className="mr-1 rounded-full p-1.5 text-subtle hover:text-text">
                  <Icon name="close" size={12} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-label="Recommended Searches">
        <h2 className="label mb-3 text-subtle">Recommended Searches</h2>
        <ul className="flex flex-wrap gap-2">
          {RECOMMENDED_SEARCHES.map((r) => (
            <li key={r}>
              <button onClick={() => onPick(r)} className={cx(chip, 'px-3.5')}>
                {r}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** A results group: its title with the count, the items, and See more when there are more (the list grows in place). */
function Group({ title, count, shown, onMore, children }: { title: string; count: number; shown: number; onMore: () => void; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="mb-3 text-lg font-bold">
        {title} <span className="text-sm font-semibold text-muted tnum">{count}</span>
      </h2>
      {children}
      {count > shown && (
        <div className="mt-4 text-center">
          <button type="button" onClick={onMore} className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong px-5 text-sm font-bold hover:border-white/60">
            See more <Icon name="chevron" size={16} className="rotate-90" />
          </button>
        </div>
      )}
    </section>
  );
}

function PlayerTiles({ list }: { list: { name: string; to: string; photo?: string }[] }) {
  return (
    <ul className="grid grid-cols-3 gap-4 sm:grid-cols-5">
      {list.map((p) => (
        <li key={p.name} className="min-w-0">
          <Link to={p.to} className="group flex flex-col items-center text-center">
            <span className="relative block size-20 overflow-hidden rounded-full border border-line bg-surface-2 sm:size-24">
              {p.photo ? <img src={p.photo} alt="" loading="lazy" className="size-full object-cover" /> : <span className="grid size-full place-items-center font-display text-2xl text-white/80">{p.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>}
            </span>
            <span className="mt-2 line-clamp-2 text-sm font-semibold group-hover:text-gold-strong">{p.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Results({ players, events, videos }: { players: PlayerHit[]; events: EventHit[]; videos: VideoHit[] }) {
  const { state } = useApp();
  const [nP, setNP] = useState(10);
  const [nE, setNE] = useState(6);
  const [nV, setNV] = useState(12);
  const shownVideos = videos.slice(0, nV);
  return (
    <div className="mt-8 space-y-10">
      <p className="sr-only" aria-live="polite">
        {players.length + events.length + videos.length} results
      </p>
      {players.length > 0 && (
        <Group title="Players" count={players.length} shown={nP} onMore={() => setNP((n) => n + 10)}>
          <PlayerTiles list={players.slice(0, nP)} />
        </Group>
      )}
      {events.length > 0 && (
        <Group title="Events" count={events.length} shown={nE} onMore={() => setNE((n) => n + 6)}>
          <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
            {events.slice(0, nE).map((e) => (
              <li key={e.key}>
                <Link to={e.to} className="flex items-center gap-4 px-4 py-3 hover:bg-surface-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">{e.title}</span>
                    <span className="block truncate text-xs text-muted">{e.sub}</span>
                  </span>
                  <Icon name="chevron" size={16} className="text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </Group>
      )}
      {videos.length > 0 && (
        <Group title="Videos" count={videos.length} shown={nV} onMore={() => setNV((n) => n + 12)}>
          <div className={rowGrid}>
            <BadgeScope videos={[]}>
              {shownVideos.map((h) => (
                <VideoCard key={h.v.id} v={h.v} status={statusOf(h, state.streamMode)} href={h.upcoming ? `/watch/${h.v.id}` : undefined} />
              ))}
            </BadgeScope>
          </div>
        </Group>
      )}
    </div>
  );
}

/** No results: the message (the term stays in the box to edit), then Recommended Videos and Recommended Players. */
function NoResults({ q }: { q: string }) {
  const videos = recommended.slice(0, 5);
  const people = WSOP_LEGENDS.slice(0, 5).map((p) => ({ name: p.name, to: p.to ?? `/videos/player/${encodeURIComponent(p.name)}`, photo: playerPhoto(p.name) }));
  return (
    <div className="mt-6 space-y-10">
      <EmptyState title={`No results for “${q}”`} body="Check the spelling or try a different keyword." />
      {videos.length > 0 && (
        <section aria-label="Recommended Videos">
          <h2 className="mb-3 text-lg font-bold">Recommended Videos</h2>
          <div className="grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-5">
            <BadgeScope videos={videos}>
              {videos.map((v) => (
                <VideoCard key={v.id} v={v} />
              ))}
            </BadgeScope>
          </div>
        </section>
      )}
      {people.length > 0 && (
        <section aria-label="Recommended Players">
          <h2 className="mb-3 text-lg font-bold">Recommended Players</h2>
          <PlayerTiles list={people} />
        </section>
      )}
    </div>
  );
}
