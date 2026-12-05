# Self-Hosting OSIRIS with Docker

OSIRIS ships as a self-contained Next.js standalone build. This guide covers
running it with Docker / Docker Compose, deploying it as a [CasaOS](https://casaos.io)
app, and configuring the optional API keys.

> **TL;DR:** OSIRIS runs fully **without any API keys**. All core feeds
> (aviation, satellites, fires, earthquakes, weather, news, CVEs) use public
> keyless sources. Keys only matter for the optional RECON scanner backend and
> for raising rate limits on a few feeds.

---

## 1. Docker Compose (recommended)

```bash
git clone https://github.com/simplifaisoul/osiris.git
cd osiris

# optional: configure keys / scanner backend
cp .env.template .env        # then edit .env

docker compose up -d
```

Open <http://localhost:3000>.

What the compose file does:

- **`build:`** — compose builds the image locally from the `Dockerfile`, so
  you always run the code you just cloned. To run the prebuilt registry image
  instead, add `image: ghcr.io/simplifaisoul/osiris:latest` to the `osiris`
  service and drop the `build:` block.
- **`env_file: .env` (`required: false`)** — if a `.env` file exists its
  values are injected into the container; if it's missing, OSIRIS still starts
  with the keyless feeds.
- **`ports: ${OSIRIS_PORT:-3000}:3000`** — the web UI. The container always
  listens on 3000; the published **host** port is `OSIRIS_PORT` (default
  `3000`). Set `OSIRIS_PORT` in `.env` to remap it, e.g. `OSIRIS_PORT=3005`
  when 3000 is already in use — no need to edit the compose file.
- **`restart: unless-stopped`** — survives reboots.

Common commands:

```bash
docker compose logs -f          # follow logs
docker compose up -d --build    # rebuild locally after pulling new code
docker compose down             # stop & remove
```

### Pull the prebuilt image from GHCR

A prebuilt image for `linux/amd64` and `linux/arm64` is published to the GitHub
Container Registry on every push to `master` and every `v*.*.*` tag, so you can
run OSIRIS without building anything:

```bash
docker pull ghcr.io/simplifaisoul/osiris:latest   # or a pinned tag, e.g. :0.1.0
docker run -d --name osiris \
  -p 3005:3000 --env-file .env --restart unless-stopped \
  ghcr.io/simplifaisoul/osiris:latest
```

The package is public — no `docker login` is required to pull it.

### Plain `docker run`

```bash
docker build -t osiris:latest .
docker run -d --name osiris -p 3000:3000 --env-file .env --restart unless-stopped osiris:latest
```

### Image details

Multi-stage build on `node:22-alpine`, runs as a non-root user (`nextjs`,
uid 1001), serves Next.js standalone via `node server.js` on port 3000.
Final image is ~220 MB. Build excludes `node_modules`, `.next`, `.git` and the
repo's large `*.diff` artifacts via `.dockerignore`.

---

## 2. CasaOS

The compose file includes an `x-casaos:` metadata block (title, description,
icon, port map, env descriptions) that plain Docker Compose ignores but CasaOS
reads.

**Install:**

1. On the CasaOS host, clone the repo somewhere persistent (e.g.
   `/DATA/AppData/osiris`).
2. CasaOS dashboard → **`+`** → **Install a customized app** → paste the
   contents of `docker-compose.yml`.
   *(or simply run `docker compose up -d` from the cloned directory).*
3. OSIRIS appears on the dashboard with its icon, reachable on host port
   `3000` (or whatever `OSIRIS_PORT` you set in `.env`).

The app icon is the gold Eye-of-Horus mark in
`public/casaos-icon.png` (512×512 PNG), referenced by the `icon:` URL in the
metadata.

> CasaOS stores imported compose files under `/var/lib/casaos/apps/`, so a
> relative `build:` context may not resolve there. If importing the YAML
> directly, either build/tag `osiris:latest` first
> (`docker build -t osiris:latest /path/to/osiris`) or replace the `build:`
> block with `image: ghcr.io/simplifaisoul/osiris:latest`.

---

## 3. API keys & data sources

Copy `.env.template` to `.env` and fill in only what you need.

### What the code actually reads today

| Variable | Purpose | Required for |
|----------|---------|--------------|
| `SCANNER_URL` | RECON scanner backend base URL (e.g. `http://scanner:7700`) | RECON toolkit (quick/ssl/headers/rdns/subdomains/tech/whois/geoloc/vuln) |
| `SCANNER_KEY` | Shared secret; **must equal the backend's `OSIRIS_KEY`** | RECON toolkit |

Without `SCANNER_URL`/`SCANNER_KEY` the RECON endpoints return `503` and the
rest of OSIRIS works normally. Generate a key with `openssl rand -hex 32`.

### Optional keys (reserved / for higher rate limits)

These are documented for completeness and forward-compatibility. The current
data routes use **keyless** public feeds, so these are not consumed yet — set
them only if you extend the relevant route or hit rate limits.

| Variable | Service | How to get it (all free) |
|----------|---------|--------------------------|
| `FIRMS_API_KEY` | NASA FIRMS active fires | Enter an email at <https://firms.modaps.eosdis.nasa.gov/api/map_key/> — the `MAP_KEY` is emailed instantly. Limit 5000 req / 10 min. |
| `OPENSKY_CLIENT_ID` / `OPENSKY_CLIENT_SECRET` | OpenSky aviation | Create an account at <https://opensky-network.org/>, open **Account → API client**, create a client and copy id/secret. **OAuth2 only since March 2025** (username/password auth removed). |
| `N2YO_API_KEY` | N2YO satellites | Register at <https://www.n2yo.com/login/register/>, then **Profile → generate API key**. Limit 1000 req / hour; key can't be regenerated. |
| `AIS_API_KEY` | aisstream.io maritime | Sign up at <https://aisstream.io/>, create a key on the **API Keys** page. Used over `wss://stream.aisstream.io/v0/stream`. |

### Optional keys for Live Transit

The **Live Buses & Transit** layer needs no key: it reads 185 operators' own
GTFS-Realtime feeds, including all of Great Britain and New York City. Each
variable below adds an operator that publishes only behind a free sign-up. The
key stays on the server; without it that operator is simply not shown.

| Variable | Adds | Get a key |
|----------|------|-----------|
| `TRANSIT_WMATA_KEY` | Washington DC Metrobus and Metrorail | <https://developer.wmata.com/> |
| `TRANSIT_511_KEY` | San Francisco Bay Area, every operator | <https://511.org/open-data/token> |
| `TRANSIT_TRIMET_KEY` | Portland TriMet | <https://developer.trimet.org/appid/registration/> |
| `TRANSIT_TRANSLINK_KEY` | Metro Vancouver TransLink buses (a key allows 1,000 requests a day, so it is read every 90 s) | <https://developer.translink.ca/Account/Register> |
| `TRANSIT_STM_KEY` | Montréal STM | <https://portail.developpeurs.stm.info/> |
| `TRANSIT_NTA_KEY` | All of Ireland | <https://developer.nationaltransport.ie/> |
| `TRANSIT_TRAFIKLAB_KEY` | Stockholm SL | <https://developer.trafiklab.se/> |
| `TRANSIT_TFNSW_KEY` | Sydney buses, trains, metro, ferries and light rail | <https://opendata.transport.nsw.gov.au/> |
| `TRANSIT_METLINK_KEY` | Wellington Metlink | <https://opendata.metlink.org.nz/> |
| `TRANSIT_AT_KEY` | Auckland Transport | <https://dev-portal.at.govt.nz/> |

A refused key shows as "key refused" on that operator in `/api/transit`.

> Keep `.env` out of version control — it is already in `.gitignore`. Only
> `.env.template` (no secrets) is committed.

### Optional runtime overrides

| Variable | Purpose | Default |
|----------|---------|---------|
| `OSIRIS_TELEGRAM_CHANNELS` | Comma-separated list of public Telegram channel usernames (no `@`) to scrape for the **Telegram OSINT** map layer. Overrides the curated default set. | `osintdefender,insiderpaper,aljazeeraenglish,nexta_live,war_monitor` |
| `OSIRIS_PORT` | Host port the compose file publishes (container itself always listens on 3000). | `3000` |

### Keyless sources (no configuration needed)

Aviation → `adsb.lol` · Satellites → `celestrak.org` (TLE) · Fires →
NASA FIRMS open-data CSV · Earthquakes → USGS · Weather → NASA EONET · Space
weather → NOAA SWPC · CVEs → NVD · News → public RSS / HLS streams · CCTV →
public traffic-authority feeds · Crypto (BTC) → `blockstream.info` · Crypto
(ETH) → `eth.blockscout.com` ([Blockscout](https://github.com/blockscout/blockscout)
open-source explorer) · OFAC SDN sanctions → [OpenSanctions](https://www.opensanctions.org)
mirror (CC-BY 4.0) · Telegram OSINT → public `t.me/s/<channel>` web preview.

---

## 4. Basemap tile server (local development)

The map draws its basemap from a tile server you run yourself. `/api/basemap`
proxies a [Martin](https://martin.maplibre.org) server that serves a Protomaps
world map (`.pmtiles`), the label fonts and an icon sheet. Until `BASEMAP_URL`
and `BASEMAP_TILESET` are set, it answers `503`, and there is no fallback map,
so the globe has no streets, labels or borders.

For local development, three scripts cover the whole setup:

```bash
npm run basemap:setup    # build the data, fonts and icon sheet; write basemap/data/martin.yaml
npm run basemap:up       # run Martin on http://127.0.0.1:3001
npm run basemap:down     # stop Martin
```

Setup needs Docker and about 3.8 GB of free disk. The first time, it finds the
newest Protomaps daily build; after that it reuses the world map already in
`basemap/data/` unless asked for another. It uses the `pmtiles` CLI, run in Docker, to extract the planet to
zoom 10. It skips any step whose output already exists, so running it again is
cheap. When it finishes, it prints two lines to paste into `.env`:

```bash
BASEMAP_URL=http://localhost:3001
BASEMAP_TILESET=protomaps-YYYYMMDD-z10
```

Restart `npm run dev` after editing `.env`.

Three flags change what setup builds. Pass them after `--`:

```bash
npm run basemap:setup -- --maxzoom=12       # extract deeper for more detail
npm run basemap:setup -- --build=20261125   # use a specific build
npm run basemap:setup -- --refresh          # fetch the newest build even if one is already here
```

Past the deepest extracted zoom, the map enlarges the last tiles, so streets look
soft when zoomed far in. The zoom is part of the tileset name
(`protomaps-YYYYMMDD-z12`), so a deeper extract is a new file and needs the new
`BASEMAP_TILESET` in `.env`. Each extra zoom level roughly doubles the size on disk;
the full planet at zoom 15 is about 140 GB.

Requirements: Docker. The Martin 2.0 image needs an x86-64-v3 (AVX2) CPU; on an
older CPU, switch the image in `basemap/compose.yml` to its `-legacycpu` tag.

### Refreshing the world map

Run setup again with a newer build, then point `.env` at the new tileset. The
tileset name is part of every tile URL, so the new name gives the browser new
URLs and long-lived tile caching stays correct.

```bash
npm run basemap:setup -- --refresh
# set BASEMAP_TILESET to the name setup prints, e.g. protomaps-20261201-z10, then:
npm run basemap:down && npm run basemap:up
```

Restart `npm run dev` as well. Once the new tileset works, the old `.pmtiles`
file can be deleted.

### Using the tile server from the Docker Compose app

Inside the `osiris` container, `127.0.0.1` is the container itself, so it cannot
reach Martin on the host. To use the local tile server from the compose app,
publish Martin on a reachable interface and set this in `.env`:

```bash
BASEMAP_URL=http://host.docker.internal:3001
```

The `osiris` service already maps `host.docker.internal`. This is not wired up in
the repository yet: `basemap:up` publishes Martin on `127.0.0.1` only, and the
compose file has no basemap service.
