# White globe

The map has three looks: DARK, LIGHT (the white globe) and SAT, switched from the
view controls at the bottom left.

## How it works

The light look is the dark base map with its colours turned over at run time
(`src/lib/basemap/light-mode.ts`): greys flip, colour is washed out, water is a
pale blue. Nothing is reloaded, so flights, cameras, satellites and the other
layers stay where they are. Only base-map layers (backgrounds and vector-tile
layers) are touched; the dark colours are kept and restored exactly.

(aegis-lite's white globe is CARTO Voyager as its only base map. This map's base
is Dark Matter on our own tiles, and swapping styles would wipe every layer on
top, so the light look recolours instead.)

## Wiring

- `src/app/page.tsx`: `mapStyle` is `'dark' | 'light' | 'satellite'`. The map is
  only ever told `'dark'` or the satellite URL; `'light'` is passed on through
  `src/lib/basemap/look-store.ts`.
- `src/components/HazardLayers.tsx` mounts `BasemapLook`, which reads the store
  and repaints the base map. It sits there because it already has the map and is
  rendered once the map is ready.

## Not done

- OI cannot switch to the white globe yet: `Site.setView` in
  `src/lib/oi/assist/tools.ts` takes `'dark' | 'satellite'`, and the `map_view`
  tool is described in `protocol.ts`.
- Cleaner home for `BasemapLook`: mount it in `OsirisMap.tsx` next to
  `HazardLayers` and pass `mapStyle` through (then `'light'` must not count as
  satellite in the style effect), and drop the store.
- Overlays drawn for a dark map (camera rings, the edge vignette) may need tuning
  on the white map.
