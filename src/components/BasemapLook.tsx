'use client';

import { useEffect } from 'react';
import type { Map as MlMap } from 'maplibre-gl';
import { setBasemapLook, type BasemapLook as Look } from '@/lib/basemap/light-mode';

/**
 * AEGIS MARTIN — the white globe. Self-contained, like HazardLayers: it only
 * repaints the base map's own layers (see lib/basemap/light-mode) and puts them
 * back when the look returns to dark. It draws nothing itself.
 */
export default function BasemapLook({ mapRef, look }: {
  mapRef: React.RefObject<MlMap | null>;
  look: Look;
}) {
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      try { setBasemapLook(map, look); } catch { /* the style is not ready; style.load tries again */ }
    };
    if (map.isStyleLoaded()) apply(); else map.once('idle', apply);
    // A new base-map style comes in dark: paint it the way it should look.
    map.on('style.load', apply);
    return () => { map.off('style.load', apply); };
  }, [mapRef, look]);
  return null;
}
