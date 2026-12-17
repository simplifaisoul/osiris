'use client';

import { useEffect } from 'react';
import type { Map as MlMap } from 'maplibre-gl';
import type { Vision } from '@/lib/cockpit-vision';

/**
 * OSIRIS — night-vision and thermal looks for the 3D and cockpit views.
 * A colour filter on the map canvas plus a tube overlay. They restyle the
 * picture only: "thermal" colours by brightness, not by real temperature.
 * Palettes follow God's Eye View (MIT).
 */

const LUMA = '0.299 0.587 0.114 0 0';
const GREY = `${LUMA} ${LUMA} ${LUMA} 0 0 0 1 0`;

/** Brightness → colour, one table per channel. */
const LOOKS = {
  night_vision: { r: '0 0.24 0.72', g: '0.02 1 1', b: '0.01 0.3 0.62' },
  thermal: { r: '0 0.13 0.49 0.86 1 1 1', g: '0 0 0 0.1 0.55 0.91 1', b: '0 0.3 0.45 0.18 0 0.32 1' },
} as const;

type Look = keyof typeof LOOKS;

export default function CockpitVision({ mapRef, vision }: { mapRef: React.RefObject<MlMap | null>; vision: Vision }) {
  const look: Look | null = vision === 'none' ? null : vision;

  useEffect(() => {
    const canvas = mapRef.current?.getCanvas();
    if (!canvas || !look) return;
    const before = canvas.style.filter;
    canvas.style.filter = `url(#osiris-look-${look})`;
    return () => { canvas.style.filter = before; };
  }, [mapRef, look]);

  if (!look) return null;
  return (
    <>
      <svg width="0" height="0" aria-hidden="true" className="absolute">
        {(Object.keys(LOOKS) as Look[]).map(id => (
          <filter key={id} id={`osiris-look-${id}`} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={GREY} />
            {/* Lift the shadows: the dark map would otherwise stay black. */}
            <feComponentTransfer>
              {(['R', 'G', 'B'] as const).map(c => {
                const Fn = `feFunc${c}` as 'feFuncR';
                return <Fn key={c} type="gamma" exponent={0.75} amplitude={1} />;
              })}
            </feComponentTransfer>
            <feComponentTransfer>
              <feFuncR type="table" tableValues={LOOKS[id].r} />
              <feFuncG type="table" tableValues={LOOKS[id].g} />
              <feFuncB type="table" tableValues={LOOKS[id].b} />
            </feComponentTransfer>
          </filter>
        ))}
      </svg>
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background: [
            'repeating-linear-gradient(0deg, rgba(0,0,0,0.16) 0 1px, transparent 1px 3px)',
            `radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,${look === 'night_vision' ? 0.75 : 0.45}) 100%)`,
          ].join(', '),
        }}
      />
    </>
  );
}
