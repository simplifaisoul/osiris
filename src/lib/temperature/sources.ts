import { getTemperaturePayload } from './payload';
import type { Domain, FieldPoint } from './render';

/**
 * OSIRIS — temperature data sources.
 *
 * Only free, keyless providers that fit the field pipeline are wired in:
 *  - `open-meteo`  land 2 m air temperature + ocean sea-surface temperature, a
 *                  multi-agency blend, interpolated from a sparse grid
 *  - `noaa-oisst`  NOAA OISST 0.25° daily SST, rendered by NOAA's ERDDAP at native
 *                  resolution (ocean only; roughly a two-week lag)
 * A single coordinate is read from MET Norway, with Open-Meteo as fallback.
 */

export interface TempSource {
  id: string;
  label: string;
  domains: Domain[];
}

export const SOURCES: TempSource[] = [
  { id: 'open-meteo', label: 'Open-Meteo (multi-agency blend)', domains: ['land', 'ocean'] },
  { id: 'noaa-oisst', label: 'NOAA OISST 0.25° (daily SST)', domains: ['ocean'] },
];

export const DEFAULT_SOURCE = 'open-meteo';

/** Resolve a requested source id to one that exists and covers the domain (else the default). */
export function resolveSource(domain: Domain, requested: string | null): string {
  const s = SOURCES.find((x) => x.id === requested);
  return s && s.domains.includes(domain) ? s.id : DEFAULT_SOURCE;
}

/** Grid points for a domain from the Open-Meteo grid. */
export async function getDomainPoints(domain: Domain, step: number): Promise<FieldPoint[]> {
  const payload = await getTemperaturePayload(step);
  return payload.features
    .filter((f) => f.properties.kind === domain)
    .map((f) => ({ lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], temp: f.properties.temp }));
}

export interface PointTemp {
  tempC: number;
  source: string; // provider label
  time: string;
}

/**
 * Current air temperature at one coordinate. MET Norway (government, no key) is the
 * primary: a proper point-forecast API, used for single points only. Open-Meteo is the
 * fallback.
 */
export async function pointTemperature(lat: number, lon: number): Promise<PointTemp | null> {
  try {
    const res = await fetch(
      `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`,
      { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'OSIRIS/5.0 (github.com/arjyaavisuals-dev/aegismartin)' } },
    );
    if (res.ok) {
      const j = await res.json();
      const t0 = j?.properties?.timeseries?.[0];
      const tempC = t0?.data?.instant?.details?.air_temperature;
      if (typeof tempC === 'number') return { tempC, source: 'MET Norway', time: t0.time };
    }
  } catch {
    /* fall through to Open-Meteo */
  }

  try {
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=temperature_2m`,
      { signal: AbortSignal.timeout(8000) },
    );
    if (res.ok) {
      const j = await res.json();
      const tempC = j?.current?.temperature_2m;
      if (typeof tempC === 'number') return { tempC, source: 'Open-Meteo', time: j.current.time };
    }
  } catch {
    /* give up */
  }
  return null;
}
