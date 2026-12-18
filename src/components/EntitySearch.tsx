'use client';

import { Plane, Satellite, Search, X } from 'lucide-react';
import { useId, useMemo, useState, useSyncExternalStore } from 'react';
import { getSearchCounts, heightText, searchEntities, subscribeSearchCounts, type EntityHit } from '@/lib/entity-search';

/**
 * OSIRIS — the search box on the aircraft and satellite cards
 *
 * Finds any aircraft or satellite the map is showing, by callsign,
 * registration, hex, type, name or NORAD number. Picking one opens its card
 * and takes the camera to it, in place of the card this box sits on.
 */

const fmt = (n: number) => n.toLocaleString('en-US');

export default function EntitySearch({ accent, onPick, className }: {
  /** The card's colour, for the focused box and the highlighted result. */
  accent: string;
  onPick: (hit: EntityHit) => void;
  className?: string;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const counts = useSyncExternalStore(subscribeSearchCounts, getSearchCounts, getSearchCounts);
  const results = useMemo(() => searchEntities(query), [query]);
  const listId = useId();

  const what = [counts.aircraft && `${fmt(counts.aircraft)} PLANES`, counts.satellites && `${fmt(counts.satellites)} SATS`].filter(Boolean).join(' · ');
  const placeholder = what ? `SEARCH ${what}` : 'NO PLANES OR SATELLITES ON THE MAP';

  const pick = (hit: EntityHit | undefined) => {
    if (!hit) return;
    setQuery('');
    setOpen(false);
    onPick(hit);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!results.length) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setOpen(true);
      setActive(i => (i + step + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      pick(results[active] ?? results[0]);
    } else if (e.key === 'Escape' && query) {
      // The first Escape clears the box; with it empty, Escape closes the card as usual.
      e.stopPropagation();
      setQuery('');
    }
  };

  const showList = open && query.trim() !== '';

  return (
    <div className={`relative px-2.5 pt-2 ${className ?? ''}`}>
      <div
        className="flex items-center gap-1.5 rounded border bg-black/40 px-2 py-1 transition-colors"
        style={{ borderColor: open ? `${accent}66` : 'var(--border-secondary)' }}
      >
        <Search className="h-3 w-3 flex-shrink-0 text-[var(--text-muted)]" aria-hidden />
        <input
          type="text"
          value={query}
          onChange={e => { setQuery(e.target.value); setActive(0); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          spellCheck={false}
          autoComplete="off"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-activedescendant={showList && results[active] ? `${listId}-${active}` : undefined}
          aria-label="Search the planes and satellites on the map"
          className="min-w-0 flex-1 bg-transparent text-[9px] font-mono tracking-[0.1em] text-[var(--text-heading)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onMouseDown={e => e.preventDefault()}
            onClick={() => setQuery('')}
            className="flex-shrink-0 rounded p-0.5 text-[var(--text-muted)] hover:text-white"
            aria-label="Clear the search"
          >
            <X className="h-2.5 w-2.5" />
          </button>
        )}
      </div>

      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-2.5 right-2.5 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded border border-[var(--border-secondary)] bg-black/95 py-0.5 shadow-[0_6px_20px_rgba(0,0,0,0.6)]"
        >
          {results.length === 0 && (
            <li className="px-2 py-1.5 text-[8px] font-mono tracking-[0.15em] text-[var(--text-muted)]">NOTHING ON THE MAP MATCHES</li>
          )}
          {results.map((hit, i) => {
            const Icon = hit.kind === 'aircraft' ? Plane : Satellite;
            const on = i === active;
            return (
              <li
                key={hit.kind === 'aircraft' ? `a:${hit.record.icao24}` : `s:${hit.record.noradId ?? hit.record.name}`}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={on}
                // Before the input's blur, which would close the list under the pointer.
                onMouseDown={e => { e.preventDefault(); pick(hit); }}
                onMouseEnter={() => setActive(i)}
                className="flex cursor-pointer items-center gap-2 px-2 py-1"
                style={{ background: on ? `${accent}1f` : undefined }}
              >
                <Icon className="h-3 w-3 flex-shrink-0" style={{ color: on ? accent : 'var(--text-muted)' }} aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[10px] font-bold tracking-wide text-[var(--text-heading)]">{hit.label}</div>
                  <div className="truncate text-[8px] font-mono tracking-[0.12em] text-[var(--text-secondary)]">{hit.detail || '—'}</div>
                </div>
                <span className="flex-shrink-0 text-[8px] font-mono tracking-[0.12em] text-[var(--text-muted)]">{heightText(hit)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
