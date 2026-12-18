'use client';

import { useEffect, useState } from 'react';
import type { Municipality } from '@/lib/mexico-municipality';

export default function MunicipalityDetails({ lat, lng }: { lat: number; lng: number }) {
  const [place, setPlace] = useState<Municipality | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/region-dossier?municipality=1&lat=${lat}&lng=${lng}`, { signal: controller.signal })
      .then(res => res.ok ? res.json() : null)
      .then(data => { if (!controller.signal.aborted) setPlace(data?.municipality ?? null); })
      .catch(() => { /* The dossier remains usable without this section. */ });
    return () => controller.abort();
  }, [lat, lng]);

  if (!place) return null;
  return (
    <div>
      <div className="hud-label mb-1">MUNICIPALITY · {place.code}</div>
      <div className="text-xs text-[var(--text-primary)]">
        {place.name}
        {place.population != null && <> · {place.population.toLocaleString()} residents</>}
      </div>
      <a className="text-[10px] text-[var(--cyan-primary)]" href="https://www.inegi.org.mx/servicios/catalogounico/" target="_blank" rel="noopener noreferrer">
        {place.census || 'INEGI'} ↗
      </a>
      <p className="text-[9px] text-[var(--text-muted)]">{place.boundaries}</p>
    </div>
  );
}
