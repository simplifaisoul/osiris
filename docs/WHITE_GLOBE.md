# White globe: wiring

The colour engine (`src/lib/basemap/light-mode.ts`) and the map component
(`src/components/BasemapLook.tsx`) are in. What is left is hooking them to the
three-way map switch. These are small edits in files too big to rewrite
through the GitHub tool, so they are listed here to apply by hand.

## `src/components/OsirisMap.tsx`

1. Import next to `HazardLayers`:
   ```ts
   import BasemapLook from '@/components/BasemapLook';
   ```
2. In the `// Satellite / Dark style switching` effect, `'light'` must not count as satellite:
   ```ts
   if (mapStyle !== 'dark' && mapStyle !== 'light') {
   ```
3. Next to `<HazardLayers ... />`:
   ```tsx
   {mapReady && <BasemapLook mapRef={mapRef} look={mapStyle === 'light' ? 'light' : 'dark'} />}
   ```

## `src/app/page.tsx`

1. Add `Sun` to the `lucide-react` import.
2. `const [mapStyle, setMapStyle] = useState<'dark'|'light'|'satellite'>('dark');`
3. On `<OsirisMap>`, pass `light` through:
   ```tsx
   mapStyle={mapStyle === 'satellite' ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}' : mapStyle}
   ```
4. In the view-controls strip, between MAP and SAT:
   ```tsx
   <ViewSegment layoutId="view-style" active={mapStyle === 'dark'} onClick={() => setMapStyle('dark')} title="Night Mode" icon={Moon} label="DARK" />
   <ViewSegment layoutId="view-style" active={mapStyle === 'light'} onClick={() => setMapStyle('light')} title="Light Mode" icon={Sun} label="LIGHT" />
   <ViewSegment layoutId="view-style" active={mapStyle === 'satellite'} onClick={() => setMapStyle('satellite')} title="Satellite View" icon={Satellite} label="SAT" />
   ```

## `src/lib/oi/assist/tools.ts` (so OI can switch it too)

- `Site.setView`: `style?: 'dark' | 'light' | 'satellite'`
- `map_view` case: accept `'light'` alongside `'satellite'` and `'dark'`, and mention it in the tool's description in `protocol.ts`.
