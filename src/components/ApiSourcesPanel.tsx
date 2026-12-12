'use client';

import { useCallback, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Eye,
  EyeOff,
  Globe2,
  Loader2,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { API_SOURCE_LIMIT, SOURCE_PRESETS } from '@/lib/source-catalog';

/**
 * Any public API as a map layer.
 *
 * The list above the form is a starting point: a few keyless feeds from
 * different places. The form takes any other JSON or GeoJSON address, and the
 * server finds the points, so a reader is not limited to this list.
 */

export interface ApiSourceLayer {
  id: string;
  title: string;
  url: string;
  geojson: any;
  color: string;
  visible: boolean;
  opacity: number;
}

export interface ApiSourcesPanelProps {
  importedLayers: ApiSourceLayer[];
  onImportLayer: (layer: { id: string; title: string; url: string; geojson: any; color?: string; opacity?: number }) => void;
  onRemoveLayer: (id: string) => void;
  onUpdateLayer: (id: string, updates: Partial<{ color: string; visible: boolean; opacity: number }>) => void;
}

const COLORS = ['#00E5FF', '#D4AF37', '#FF6B6B', '#00E676', '#FF9800', '#AB47BC', '#29B6F6', '#FFEE58'];

/** A short, stable id for a URL the reader typed. */
function hashOf(text: string): string {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36);
}

const featureCount = (geojson: any): number =>
  Array.isArray(geojson?.features) ? geojson.features.length : 0;

export default function ApiSourcesPanel({
  importedLayers,
  onImportLayer,
  onRemoveLayer,
  onUpdateLayer,
}: ApiSourcesPanelProps) {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const apiLayers = useMemo(
    () => importedLayers.filter(layer => layer.id.startsWith('api-')),
    [importedLayers],
  );
  const added = useMemo(() => new Set(apiLayers.map(layer => layer.id)), [apiLayers]);

  const groups = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const shown = q
      ? SOURCE_PRESETS.filter(p => `${p.group} ${p.name} ${p.where}`.toLowerCase().includes(q))
      : SOURCE_PRESETS;
    const out: Array<{ group: string; presets: typeof SOURCE_PRESETS }> = [];
    for (const preset of shown) {
      const last = out[out.length - 1];
      if (last && last.group === preset.group) last.presets.push(preset);
      else out.push({ group: preset.group, presets: [preset] });
    }
    return out;
  }, [filter]);

  const add = useCallback(
    async (source: { url: string; name: string; id?: string; color?: string }) => {
      try {
        new URL(source.url);
      } catch {
        setError('Enter a full http or https address.');
        return;
      }

      const id = source.id ? `api-${source.id}` : `api-${hashOf(source.url)}`;
      if (!apiLayers.some(layer => layer.id === id) && apiLayers.length >= API_SOURCE_LIMIT) {
        setError(`The map saves up to ${API_SOURCE_LIMIT} feeds. Remove one to add another.`);
        return;
      }

      setBusy(source.id ?? 'custom');
      setError('');
      try {
        const res = await fetch(`/api/sources?url=${encodeURIComponent(source.url)}`);
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.error || `The source answered ${res.status}.`);
        if (!featureCount(body?.geojson)) throw new Error('The source returned no points.');

        onImportLayer({
          id,
          title: source.name.trim() || new URL(source.url).hostname,
          url: source.url,
          geojson: body.geojson,
          color: source.color || COLORS[apiLayers.length % COLORS.length],
          opacity: 0.8,
        });
        setUrl('');
        setName('');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'The source could not be added.');
      } finally {
        setBusy(null);
      }
    },
    [apiLayers.length, onImportLayer],
  );

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (url.trim() && !busy) void add({ url: url.trim(), name });
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between rounded-lg border border-[#D4AF37]/30 bg-[#D4AF37]/10 p-2.5">
        <div className="flex items-center gap-2">
          <Globe2 className="h-4 w-4 text-[#D4AF37]" />
          <span className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#D4AF37]">
            Any API
          </span>
        </div>
        <span className="text-[9px] font-mono uppercase tracking-wider text-[#D4AF37]/80">
          {apiLayers.length} added
        </span>
      </div>

      <p className="px-1 text-[9px] font-mono leading-relaxed text-[var(--text-muted)]">
        Any public JSON or GeoJSON address. OSIRIS finds the points from lat/lng,
        latitude/longitude, location.* or a latlng pair.
      </p>

      <form onSubmit={submit} className="flex flex-col gap-1.5">
        <input
          value={url}
          onChange={event => setUrl(event.target.value)}
          placeholder="https://api.example.com/data.json"
          aria-label="API address"
          spellCheck={false}
          className="w-full rounded border border-white/10 bg-black/40 px-2 py-1.5 font-mono text-[10px] text-white outline-none placeholder:text-white/30 focus:border-[#D4AF37]/60"
        />
        <div className="flex gap-1.5">
          <input
            value={name}
            onChange={event => setName(event.target.value)}
            placeholder="Name (optional)"
            aria-label="Source name"
            className="min-w-0 flex-1 rounded border border-white/10 bg-black/40 px-2 py-1.5 font-mono text-[10px] text-white outline-none placeholder:text-white/30 focus:border-[#D4AF37]/60"
          />
          <button
            type="submit"
            disabled={!!busy || !url.trim()}
            className="flex shrink-0 items-center gap-1 rounded border border-[#D4AF37]/40 bg-[#D4AF37]/15 px-2.5 py-1.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#D4AF37] transition-colors hover:bg-[#D4AF37]/25 disabled:opacity-40"
          >
            {busy === 'custom' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
            Add
          </button>
        </div>
      </form>

      {error && (
        <p role="alert" className="flex items-start gap-1.5 rounded border border-red-400/30 bg-red-400/10 px-2 py-1.5 font-mono text-[9px] leading-relaxed text-red-300">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
          {error}
        </p>
      )}

      <div className="flex items-center gap-1.5">
        <Search className="h-3 w-3 shrink-0 text-white/40" />
        <input
          value={filter}
          onChange={event => setFilter(event.target.value)}
          placeholder="Filter sources"
          aria-label="Filter sources"
          className="min-w-0 flex-1 border-b border-white/10 bg-transparent px-1 py-1 font-mono text-[9px] text-white outline-none placeholder:text-white/30 focus:border-[#D4AF37]/50"
        />
      </div>

      <div className="flex max-h-[260px] flex-col gap-1 overflow-y-auto styled-scrollbar">
        {groups.map(({ group, presets }) => (
          <div key={group} className="flex flex-col gap-1">
            <div className="flex items-center gap-1.5 px-1 pt-1">
              <span className="font-mono text-[8px] font-bold uppercase tracking-[0.2em] text-[#D4AF37]/70">
                {group}
              </span>
              <span className="h-px flex-1 bg-white/10" />
              <span className="font-mono text-[8px] tabular-nums text-white/25">{presets.length}</span>
            </div>
            {presets.map(preset => {
              const isAdded = added.has(`api-${preset.id}`);
              const isBusy = busy === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => void add({
                    url: preset.url,
                    name: preset.name,
                    id: preset.id,
                    color: preset.color,
                  })}
                  disabled={isAdded || !!busy}
                  className="flex items-center gap-2 rounded border border-white/10 bg-white/[0.02] px-2 py-1.5 text-left transition-colors hover:border-[#D4AF37]/40 hover:bg-white/[0.05] disabled:cursor-default disabled:opacity-60"
                >
                  <span className="h-2 w-2 shrink-0 rounded-full ring-1 ring-black/30" style={{ background: preset.color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-[10px] font-medium text-white">{preset.name}</span>
                    <span className="block truncate font-mono text-[8px] uppercase tracking-wider text-white/40">{preset.where}</span>
                  </span>
                  {isBusy ? (
                    <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[#D4AF37]" />
                  ) : isAdded ? (
                    <Check className="h-3 w-3 shrink-0 text-[#00E676]" />
                  ) : (
                    <Plus className="h-3 w-3 shrink-0 text-white/40" />
                  )}
                </button>
              );
            })}
          </div>
        ))}
        {!groups.length && (
          <span className="px-1 py-2 font-mono text-[9px] text-[var(--text-muted)]">No source matches that filter.</span>
        )}
      </div>

      {apiLayers.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="px-1 font-mono text-[9px] uppercase tracking-[0.2em] text-[var(--text-muted)]">
            Added sources
          </span>
          {apiLayers.map(layer => (
            <div key={layer.id} className="flex items-center gap-1.5 rounded border border-white/10 bg-white/[0.02] px-2 py-1.5">
              <span className="h-2 w-2 shrink-0 rounded-full ring-1 ring-black/30" style={{ background: layer.color }} />
              <button
                type="button"
                onClick={() => onUpdateLayer(layer.id, { visible: !layer.visible })}
                title={layer.visible ? 'Hide layer' : 'Show layer'}
                className="shrink-0 rounded p-0.5 transition-colors hover:bg-white/10"
              >
                {layer.visible ? <Eye className="h-3 w-3 text-white/70" /> : <EyeOff className="h-3 w-3 text-white/30" />}
              </button>
              <span className={`min-w-0 flex-1 truncate font-mono text-[10px] ${layer.visible ? 'text-white' : 'text-white/40'}`} title={layer.title}>
                {layer.title}
              </span>
              <span className="shrink-0 font-mono text-[9px] tabular-nums text-white/40">
                {featureCount(layer.geojson).toLocaleString()}
              </span>
              <button
                type="button"
                onClick={() => onRemoveLayer(layer.id)}
                title="Remove source"
                className="shrink-0 rounded p-0.5 text-white/40 transition-colors hover:bg-red-400/10 hover:text-red-300"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
