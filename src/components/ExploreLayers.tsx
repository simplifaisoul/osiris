'use client';

import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { AddLayerObject, Map as MlMap, MapMouseEvent } from 'maplibre-gl';
import { mount, popupOn } from '@/components/HazardLayers';

/** AEGIS MARTIN — rocket launches, satellite passes and world radio. */

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const PANEL = 'absolute z-[45] rounded-xl border border-white/10 bg-black/80 p-3 font-mono text-[11px] text-white/80 pointer-events-auto';

/** Points from one of our routes on the map. Returns the status of the fetch. */
function usePoints(mapRef: React.RefObject<MlMap | null>, on: boolean, id: string, url: string, color: unknown, radius: number): string {
  const [status, setStatus] = useState('loading…');
  useEffect(() => {
    const map = mapRef.current;
    if (!on || !map) return;
    let data = EMPTY;
    let stopped = false;
    const spec = {
      sources: { [id]: { type: 'geojson' as const, data: EMPTY } },
      layers: [{
        id, type: 'circle', source: id,
        paint: { 'circle-radius': radius, 'circle-color': color, 'circle-stroke-width': 1, 'circle-stroke-color': '#06060c' },
      } as AddLayerObject],
    };
    const unmount = mount(map, spec);
    const push = () => (map.getSource(id) as maplibregl.GeoJSONSource | undefined)?.setData(data);
    map.on('style.load', push);
    const load = async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(String(res.status));
        const body = await res.json();
        if (stopped) return;
        data = body;
        push();
        setStatus(`${body.features.length}`);
      } catch {
        if (!stopped) setStatus('unavailable, retrying');
      }
    };
    setStatus('loading…');
    void load();
    const timer = setInterval(load, 30 * 60_000);
    return () => { stopped = true; clearInterval(timer); map.off('style.load', push); unmount(); };
    // Everything but the switch is fixed for the life of the component.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapRef, on]);
  return status;
}

type Station = { id: string; name: string; url: string; country: string; tags: string };

function Radio({ mapRef, status }: { mapRef: React.RefObject<MlMap | null>; status: string }) {
  const [near, setNear] = useState<Station[]>([]);
  const [station, setStation] = useState<Station | null>(null);
  const [failed, setFailed] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const onClick = (e: MapMouseEvent) => {
      if (!map.getLayer('am-radio')) return;
      // A finger-sized box, so small dots can be tapped.
      const hits = map.queryRenderedFeatures([[e.point.x - 10, e.point.y - 10], [e.point.x + 10, e.point.y + 10]], { layers: ['am-radio'] });
      if (!hits.length) return;
      const found = new Map(hits.map(h => [h.properties.id as string, h.properties as unknown as Station]));
      setNear([...found.values()].slice(0, 30));
    };
    map.on('click', onClick);
    return () => { map.off('click', onClick); };
  }, [mapRef]);

  const play = (next: Station) => {
    setFailed(false);
    setStation(next);
    const player = audio.current;
    if (!player) return;
    player.src = next.url;
    player.play().catch(() => setFailed(true));
  };

  return (
    <div className={`${PANEL} left-1/2 -translate-x-1/2 bottom-[150px] w-[280px] max-w-[88vw]`}>
      <div className="tracking-[0.16em] uppercase text-white/50">World radio · {status}{/^\d+$/.test(status) && ' stations'}</div>
      {station && <div className="mt-1 truncate text-white">{failed ? 'Cannot play: ' : '♪ '}{station.name}</div>}
      <audio ref={audio} controls onError={() => setFailed(true)} className={station ? 'mt-2 w-full h-8' : 'hidden'} />
      {near.length ? (
        <ul className="mt-2 max-h-[140px] overflow-y-auto styled-scrollbar">
          {near.map(s => (
            <li key={s.id}>
              <button onClick={() => play(s)} className="w-full truncate rounded px-1 py-1.5 text-left hover:bg-white/10">
                {s.name} <span className="text-white/40">{[s.country, s.tags].filter(Boolean).join(' · ')}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <div className="mt-1 text-white/40">Tap a purple dot to hear stations there.</div>}
    </div>
  );
}

type Row = { name: string; start: string; end: string; maxElevation: number; from: string; visible: boolean };

function Passes({ mapRef }: { mapRef: React.RefObject<MlMap | null> }) {
  const [place, setPlace] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);

  // One decimal place (about 10 km) is plenty for pass times, and is all that is sent.
  const at = (lat: number, lng: number, label: string) => setPlace({ lat: Math.round(lat * 10) / 10, lng: Math.round(lng * 10) / 10, label });
  const fromCentre = () => {
    const c = mapRef.current?.getCenter();
    if (c) at(c.lat, ((c.lng + 540) % 360) - 180, 'Map centre');
  };
  const fromDevice = () => navigator.geolocation?.getCurrentPosition(
    p => at(p.coords.latitude, p.coords.longitude, 'My location'),
    () => setPlace(current => current && { ...current, label: 'Location not allowed, using map centre' }),
  );

  useEffect(() => {
    fromCentre();
    // Read once, when the list opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lat = place?.lat, lng = place?.lng;
  useEffect(() => {
    if (lat === undefined || lng === undefined) return;
    let stopped = false;
    setRows(null);
    setFailed(false);
    fetch(`/api/explore/passes?lat=${lat}&lng=${lng}`)
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then(body => { if (!stopped) setRows(body.passes); })
      .catch(() => { if (!stopped) setFailed(true); });
    return () => { stopped = true; };
  }, [lat, lng]);

  const time = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <div className={`${PANEL} right-16 top-24 w-[250px] max-w-[70vw] max-h-[calc(100%-260px)] overflow-y-auto styled-scrollbar`}>
      <div className="tracking-[0.16em] uppercase text-white/50">Satellite passes · 48 h</div>
      {place && <div className="mt-1 text-white/40">{place.label} ({place.lat.toFixed(1)}, {place.lng.toFixed(1)})</div>}
      <div className="mt-2 flex gap-1">
        <button onClick={fromDevice} className="rounded border border-white/15 px-2 py-1 hover:bg-white/10">My location</button>
        <button onClick={fromCentre} className="rounded border border-white/15 px-2 py-1 hover:bg-white/10">Map centre</button>
      </div>
      {failed ? <div className="mt-2">Orbit data unavailable.</div>
        : !rows ? <div className="mt-2">Loading…</div>
        : !rows.length ? <div className="mt-2">No passes above 10° here.</div>
        : rows.map(r => (
          <div key={`${r.name}-${r.start}`} className="mt-2 border-t border-white/10 pt-1.5">
            <div className="text-white">{r.name}</div>
            <div>{time(r.start)} · {Math.max(1, Math.round((Date.parse(r.end) - Date.parse(r.start)) / 60_000))} min</div>
            <div className="text-white/50">From {r.from} · up to {r.maxElevation}°</div>
            {r.visible && <div className="text-[#4dd98a]">Visible to the eye, if clear</div>}
          </div>
        ))}
    </div>
  );
}

const when = (iso: string) => (iso ? new Date(iso).toLocaleString() : 'Time to be decided');

export default function ExploreLayers({ mapRef, active }: {
  mapRef: React.RefObject<MlMap | null>;
  active: { launches?: boolean; sat_passes?: boolean; radio?: boolean };
}) {
  const launches = !!active.launches, passes = !!active.sat_passes, radio = !!active.radio;
  const launchStatus = usePoints(mapRef, launches, 'am-launches', '/api/explore/launches',
    ['match', ['get', 'when'], 'upcoming', '#00d4ff', '#9aa0a6'], 6);
  const radioStatus = usePoints(mapRef, radio, 'am-radio', '/api/explore/radio', '#b388ff', 4);

  useEffect(() => {
    const map = mapRef.current;
    if (!launches || !map) return;
    return popupOn(map, 'am-launches', p => [
      p.name, p.provider, p.pad, `${p.when === 'upcoming' ? 'Planned' : 'Launched'}: ${when(p.time)}`, p.status, 'Source: Launch Library 2',
    ]);
  }, [mapRef, launches]);

  return (
    <>
      {launches && (
        <span className="absolute z-[45] bottom-[120px] right-1/4 pointer-events-none rounded bg-black/60 px-2 py-0.5 font-mono text-[10px] tracking-[0.16em] uppercase text-white/70">
          Launches · {launchStatus}
        </span>
      )}
      {passes && <Passes mapRef={mapRef} />}
      {radio && <Radio mapRef={mapRef} status={radioStatus} />}
    </>
  );
}
