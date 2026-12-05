// Builds everything the local Martin tile server (basemap/compose.yml) serves
// to /api/basemap: a Protomaps world map, the label fonts the style names, the
// one-icon sprite and Martin's config. Everything lands in basemap/data/,
// which is gitignored.
//
//   npm run basemap:setup                      reuse the local world map, or fetch the newest
//   npm run basemap:setup -- --refresh         fetch the newest daily build even if one is here
//   npm run basemap:setup -- --build=20261205  a specific daily build
//   npm run basemap:setup -- --maxzoom=12      more detail; each level roughly doubles the size
//
// Every step skips work whose output already exists, so a rerun after an
// interrupted download or a failed font fetch only redoes what is missing.
// Docker is the only requirement: the pmtiles CLI and fontTools run in
// throwaway containers instead of being installed on the host.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = new URL('../', import.meta.url);
const dataDir = fileURLToPath(new URL('basemap/data/', root));
const fontsDir = `${dataDir}fonts/`;
// Strict, so a typo such as --refesh or "--build 20261205" stops the script instead of being ignored.
const { values: args } = parseArgs({ strict: true, options: {
  build: { type: 'string' }, maxzoom: { type: 'string', default: '10' }, refresh: { type: 'boolean' },
} });
if (!/^\d{1,2}$/.test(args.maxzoom) || Number(args.maxzoom) > 15) throw new Error('--maxzoom must be 0–15');
const maxzoom = Number(args.maxzoom);
if (args.build !== undefined && !/^\d{8}$/.test(args.build)) throw new Error('--build must be YYYYMMDD');

const BUILDS = 'https://build.protomaps.com';
// Run containers as the host user, so the files they write stay ours and readable.
const asUser = typeof process.getuid === 'function' ? ['-u', `${process.getuid()}:${process.getgid()}`] : [];
const log = msg => console.log(`setup-basemap: ${msg}`);

function docker(argv) {
  execFileSync('docker', argv, { stdio: 'inherit' });
}

async function download(url, path) {
  const res = await fetch(url, { headers: { 'User-Agent': 'OSIRIS/5.0 (+https://osirisai.live)' } });
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  // Written under a temporary name first, so a cut-off download never passes for a finished file.
  await writeFile(`${path}.partial`, Buffer.from(await res.arrayBuffer()));
  await rename(`${path}.partial`, path);
}

// ── 1. The world map ─────────────────────────────────────────────────────
await mkdir(dataDir, { recursive: true });

/** The newest daily build that exists. Protomaps keeps only about a week of them, and today's may not be out yet. */
async function newestBuild() {
  for (let back = 0; back <= 10; back++) {
    const day = new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10).replaceAll('-', '');
    const res = await fetch(`${BUILDS}/${day}.pmtiles`, { method: 'HEAD' });
    if (res.ok) return day;
  }
  throw new Error(`no Protomaps build found in the last 10 days at ${BUILDS}`);
}

// The zoom is part of the name, so asking for a deeper map makes a new file
// and a new tileset id (and new tile URLs) instead of reusing a shallower one.
const local = (await readdir(dataDir)).filter(f => new RegExp(`^protomaps-\\d{8}-z${maxzoom}\\.pmtiles$`).test(f)).sort();
let build = args.build ?? null;
if (!build && !args.refresh && local.length) {
  build = local.at(-1).slice('protomaps-'.length, 'protomaps-'.length + 8);
  log(`reusing the local world map from build ${build} (pass --refresh for a newer one)`);
}
build ??= await newestBuild();

const tileset = `protomaps-${build}-z${maxzoom}`;
const pmtiles = `${tileset}.pmtiles`;
if (existsSync(`${dataDir}${pmtiles}`)) {
  log(`${pmtiles} is already here`);
} else {
  const run = extra => docker(['run', '--rm', ...asUser, '-v', `${dataDir}:/data`, 'protomaps/go-pmtiles',
    'extract', `${BUILDS}/${build}.pmtiles`, `/data/${pmtiles}.partial`, `--maxzoom=${maxzoom}`, '--download-threads=8', ...extra]);
  // A .partial left by an interrupted run is not resumable; start it afresh.
  await rm(`${dataDir}${pmtiles}.partial`, { force: true });
  log(`extracting the planet to zoom ${maxzoom} from build ${build}; the dry run below gives the size`);
  run(['--dry-run']);
  run([]);
  await rename(`${dataDir}${pmtiles}.partial`, `${dataDir}${pmtiles}`);
}

// ── 2. Label fonts ───────────────────────────────────────────────────────
// Martin answers 404 for a whole font stack if a single name in it is
// missing, so every font the style names must be here, spelled as the font's
// own name table spells it. The list is read from the style itself, so a
// font added there is fetched here too, or fails loudly below. Martin reads
// the font folder only at startup, so restart it after new fonts land.
const style = JSON.parse(await readFile(new URL('src/lib/basemap/dark-matter.json', root), 'utf8'));
const wanted = new Set(style.layers.flatMap(l => l.layout?.['text-font'] ?? []));
// OSIRIS's own map layers (OsirisMap.tsx, transit-layer.ts) label with Noto
// Sans Regular and Bold through the same glyphs URL, and the style never names Bold.
wanted.add('Noto Sans Bold');

/* Google Fonts publishes Montserrat and Open Sans only as variable fonts,
   which Martin would list under one name per file, so the static faces the
   style asks for are cut from them with fontTools. */
const GF = 'https://raw.githubusercontent.com/google/fonts/main/ofl';
const VARIABLE = {
  'Montserrat Medium': ['montserrat/Montserrat[wght].ttf', 'wght=500'],
  'Montserrat SemiBold': ['montserrat/Montserrat[wght].ttf', 'wght=600'],
  'Montserrat Italic': ['montserrat/Montserrat-Italic[wght].ttf', 'wght=400'],
  'Montserrat SemiBold Italic': ['montserrat/Montserrat-Italic[wght].ttf', 'wght=600'],
  'Open Sans Regular': ['opensans/OpenSans[wdth,wght].ttf', 'wght=400 wdth=100'],
  'Open Sans Bold': ['opensans/OpenSans[wdth,wght].ttf', 'wght=700 wdth=100'],
  'Open Sans Italic': ['opensans/OpenSans-Italic[wdth,wght].ttf', 'wght=400 wdth=100'],
};
/* Noto ships static faces. Noto Sans Tibetan was dropped from the current
   repository in favour of Noto Serif Tibetan, so it comes from the archive. */
const NOTO = 'https://raw.githubusercontent.com/notofonts/notofonts.github.io/main/fonts';
const notoUrl = (family, file) => family === 'NotoSansTibetan'
  ? `https://raw.githubusercontent.com/notofonts/noto-fonts/main/archive/hinted/${family}/${file}`
  : `${NOTO}/${family}/hinted/ttf/${file}`;

/** "Montserrat SemiBold Italic" → "Montserrat-SemiBoldItalic.ttf"; "Noto Sans Thai Regular" → "NotoSansThai-Regular.ttf". */
const fileFor = name => {
  const [, family, face] = /^(.+?) (Regular|Medium|Bold|Italic|SemiBold(?: Italic)?)$/.exec(name) ?? [];
  if (!family) throw new Error(`cannot tell family from face in font name "${name}"`);
  return `${family.replaceAll(' ', '')}-${face.replaceAll(' ', '')}.ttf`;
};

await mkdir(fontsDir, { recursive: true });
const missing = [...wanted].filter(name => !existsSync(`${fontsDir}${fileFor(name)}`));
const instances = missing.filter(name => VARIABLE[name]);
for (const name of missing.filter(name => !VARIABLE[name])) {
  if (!name.startsWith('Noto ')) throw new Error(`the style names "${name}", and this script has no source for it`);
  const file = fileFor(name);
  log(`downloading ${name}`);
  await download(notoUrl(file.split('-')[0], file), `${fontsDir}${file}`);
}
if (instances.length) {
  const srcDir = `${dataDir}.font-sources/`;
  await mkdir(srcDir, { recursive: true });
  for (const src of new Set(instances.map(name => VARIABLE[name][0]))) {
    const file = src.split('/')[1];
    if (!existsSync(`${srcDir}${file}`)) {
      log(`downloading the variable font ${file}`);
      await download(`${GF}/${src.split('/')[0]}/${encodeURIComponent(file)}`, `${srcDir}${file}`);
    }
  }
  const commands = instances.map(name => {
    const [src, axes] = VARIABLE[name];
    return `fonttools varLib.instancer "${src.split('/')[1]}" ${axes} --update-name-table -o "/out/${fileFor(name)}.partial" && mv "/out/${fileFor(name)}.partial" "/out/${fileFor(name)}"`;
  });
  log(`cutting ${instances.length} static faces from the variable fonts`);
  docker(['run', '--rm', ...asUser, '-e', 'HOME=/tmp', '-e', 'PIP_ROOT_USER_ACTION=ignore',
    '-v', `${srcDir}:/src:ro`, '-v', `${fontsDir}:/out`, '-w', '/src', 'python:3-slim', 'sh', '-ec',
    ['pip install -q --user fonttools', 'export PATH="$PATH:/tmp/.local/bin"', ...commands].join('\n')]);
  await rm(srcDir, { recursive: true, force: true });
}
log(`${wanted.size} fonts ready`);

// ── 3. Sprite ────────────────────────────────────────────────────────────
// The style draws one icon, circle-11, a small dot for places without labels.
// Martin builds the sheet and its @2x copy from the SVGs in this folder.
const spriteDir = `${dataDir}sprites/osiris/`;
await mkdir(spriteDir, { recursive: true });
await writeFile(`${spriteDir}circle-11.svg`,
  '<svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 11 11"><circle cx="5.5" cy="5.5" r="4.5" fill="#000"/></svg>\n');

// ── 4. Martin's config ───────────────────────────────────────────────────
// The tileset id carries the build date, so a new world map gets new tile
// URLs and /api/basemap can keep caching each tile for a year.
await writeFile(`${dataDir}martin.yaml`, `# Written by tools/setup-basemap.mjs; rerun it rather than editing this file.
listen_addresses: 0.0.0.0:3000
web_ui: disable
pmtiles:
  sources:
    ${tileset}: /data/${pmtiles}
fonts:
  - /data/fonts
sprites:
  sources:
    osiris: /data/sprites/osiris
`);

log('done. Start the server with `npm run basemap:up`, put these in .env and restart `npm run dev`:');
console.log(`\nBASEMAP_URL=http://localhost:3001\nBASEMAP_TILESET=${tileset}\n`);
