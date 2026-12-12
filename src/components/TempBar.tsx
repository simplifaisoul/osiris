'use client';

import { useEffect, useState } from 'react';
import { Thermometer } from 'lucide-react';
import type { ErrorEvent, Map as MlMap } from 'maplibre-gl';
import { BoxShell, Legend, Tune } from '@/components/TimeBox';
import { colorAt } from '@/lib/temperature-field';

/**
 * OSIRIS — the Temperature layer: current 2 m air temperature as a smooth
 * colour field, painted from NOAA GFS data by /api/temperature/tile.
 *
 * One raster source and layer, put under the place names (or under the
 * day/night shade on satellite) and put back when the base map changes.
 */

const SOURCE = 'temperature-field';
const LAYER = 'temperature-field-layer';
const STORE = 'osiris.temperature';
const DEFAULT_OPACITY = 0.6;
const ATTRIBUTION = 'Temperature: <a href="https://nomads.ncep.noaa.gov/" target="_blank" rel="noopener">NOAA GFS</a>';

const css = (t: number) => `rgb(${colorAt(t).join(',')})`;
const SCALE = [
  { value: '−40', t: -40, name: 'Extreme cold' },
  { value: '−20', t: -20, name: 'Very cold' },
  { value: '0', t: 0, name: 'Freezing' },
  { value: '10', t: 10, name: 'Cool' },
  { value: '20', t: 20, name: 'Mild' },
  { value: '30', t: 30, name: 'Hot' },
  { value: '40', t: 40, name: 'Extreme heat' },
].map(s => ({ value: s.value, name: s.name, color: css(s.t) }));

function readOpacity(): number {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? 'null');
    if (typeof saved?.opacity === 'number') return Math.min(1, Math.max(0.2, saved.opacity));
  } catch { /* storage blocked or corrupt */ }
  return DEFAULT_OPACITY;
}

/** Under the place names, or under the day/night shade on satellite. */
function beneath(map: MlMap): string | undefined {
  const satellite = map.getLayer('satellite-layer') && map.getLayoutProperty('satellite-layer', 'visibility') !== 'none';
  const firstLabel = map.getStyle().layers.find(layer => layer.type === 'symbol' && /^places?$/.test(layer['source-layer'] ?? ''))?.id;
  const before = satellite || !firstLabel ? 'day-night-fill' : firstLabel;
  return map.getLayer(before) ? before : undefined;
}

export default function TempBar({ mapRef, mapStyle, controls = true, onOff }: {
  mapRef: React.RefObject<MlMap | null>;
  /** The base map; the field is placed again when it changes. */
  mapStyle?: string;
  /** Show the box; off, the field is still drawn. */
  controls?: boolean;
  onOff?: () => void;
}) {
  const [opacity, setOpacity] = useState(readOpacity);
  const [open, setOpen] = useState(false);
  const [tuning, setTuning] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    try { localStorage.setItem(STORE, JSON.stringify({ opacity })); } catch { /* storage blocked */ }
  }, [opacity]);

  // The source and layer, added now, again if a new style wipes them, and removed when the layer goes off.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const ensure = () => {
      try {
        if (!map.getStyle()) return;
        if (!map.getSource(SOURCE)) {
          map.addSource(SOURCE, {
            type: 'raster', tileSize: 256, maxzoom: 5, attribution: ATTRIBUTION,
            tiles: [`${window.location.origin}/api/temperature/tile?z={z}&x={x}&y={y}`],
          });
        }
        if (!map.getLayer(LAYER)) {
          map.addLayer({
            id: LAYER, type: 'raster', source: SOURCE,
            paint: { 'raster-opacity': opacity, 'raster-fade-duration': 200 },
          }, beneath(map));
        }
      } catch { /* style not ready; style.load tries again */ }
    };
    const onError = (e: ErrorEvent & { sourceId?: string }) => {
      if (e.sourceId !== SOURCE) { console.error(e.error); return; }
      setFailed(true);
    };
    const onData = (e: { sourceId?: string }) => { if (e.sourceId === SOURCE) setFailed(false); };
    ensure();
    map.on('style.load', ensure);
    map.on('error', onError);
    map.on('sourcedata', onData);
    return () => {
      map.off('style.load', ensure);
      map.off('error', onError);
      map.off('sourcedata', onData);
      try {
        if (map.getLayer(LAYER)) map.removeLayer(LAYER);
        if (map.getSource(SOURCE)) map.removeSource(SOURCE);
      } catch { /* map already gone */ }
    };
    // `opacity` is applied by the effect below; it only seeds a layer that is being added.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapRef]);

  useEffect(() => {
    const map = mapRef.current;
    if (map?.getLayer(LAYER)) map.setPaintProperty(LAYER, 'raster-opacity', opacity);
  }, [mapRef, opacity]);

  // Satellite or map underneath: put the field back in its place.
  useEffect(() => {
    const map = mapRef.current;
    if (map?.getLayer(LAYER)) map.moveLayer(LAYER, beneath(map));
  }, [mapRef, mapStyle]);

  if (!controls) return null;

  return (
    <BoxShell
      icon={Thermometer} title="Temperature" source="NOAA GFS"
      open={open} playing={false} tuning={tuning} tuneLabel="Tune the temperature field"
      onOpen={() => setOpen(true)}
      onFold={() => { setTuning(false); setOpen(false); }}
      onTune={() => setTuning(o => !o)}
      onOff={onOff}
      chip={<span className="text-[10.5px] font-semibold tracking-wider text-[var(--gold-light)]">°C</span>}
      tune={(
        <>
          <Tune label="OPACITY" value={opacity} min={0.2} max={1} step={0.05}
            format={v => `${Math.round(v * 100)}%`} onChange={setOpacity} />
          <Legend title="AIR TEMPERATURE · °C · 2 M" steps={SCALE} />
        </>
      )}
    >
      <div className="min-h-[34px] pt-1 text-[10px] tracking-[0.18em] text-white/40">
        {failed ? 'TEMPERATURE UNAVAILABLE — RETRYING' : 'AIR TEMPERATURE · NOW · 1° GRID'}
      </div>
    </BoxShell>
  );
}
