# TFE M0 Tech Brief — "The Stage" (for Claude Code)

**Parent doc:** TFE_World_Simulation_Spec.md (§11, M0)
**Goal:** A static-hosted map viewer for the Tethered Archipelago. Parchment world, deep zoom, discoverable elements. No characters yet — but built against the final timeline data format so M1 slots in without rework.

---

## 1. What already exists (inputs)

### QGIS project ("Archipelago Digitizing", EPSG:4326)
| Layer | Type | Contents |
|---|---|---|
| `M` | Polygon, categorized | ~36 named islands, categorized by zone: Crossings, Discordant, Fraying, Imperial, Neutral, School Seats, Terraces |
| `macro_islands` | Point, rule-based | Settlements, typed: Major / Institutional / Minor (e.g., The Gate, The Seat, North Hold, Farwatch, The Reach, Southmere, Eastfield, Span, Upreach, The Watch) |
| `Cradle HillShade` | Raster (GeoPackage) | IDW-interpolated terrain for The Cradle, hillshade-rendered |
| `gate_districts` | Polygon | City districts for The Gate (Citadel + Harbourfront done; more coming) |
| `islands_attributes.csv` | Table | Full island attributes (names, factions, lore fields) |

Fictional coordinates on a real CRS — **there must be no real-world basemap anywhere**. No OSM tiles, no attribution to real geography.

### Site background (exists, built by Senthil)
Full-viewport parchment/fog texture with UI chrome: clock (top-right), audio-stream caption line (bottom-left), token counter (bottom-center), subtitle line (lower-center). Treat this as the outermost visual layer; the map renders into/over it.

---

## 2. Stack decision

- **MapLibre GL JS** — vector rendering, camera control, zoom-dependent styling, no API keys, fully self-hostable.
- **Static site** — plain Vite + vanilla TS (or minimal framework, builder's choice). No backend for M0. Everything served as static files → CDN-friendly, cheap public launch.
- **Data as GeoJSON sources** (file sizes here are small; no vector-tile pipeline needed yet — revisit if islands exceed ~5MB total).
- GeoJSON in EPSG:4326 is what MapLibre expects (it projects to web mercator internally). **No reprojection work needed.**

---

## 3. Export pipeline (QGIS → web)

Build a small documented script/checklist (can start manual, automate later):

1. **Islands:** Export `M` → `geo/islands.geojson`. Must include per-feature properties: `name`, `zone` (the category), `fid`. Join `islands_attributes.csv` before export so lore attributes ride along.
2. **Settlements:** Export `macro_islands` → `geo/settlements.geojson` with `name`, `type` (major/institutional/minor), `island`.
3. **Districts:** Export `gate_districts` → `geo/districts_gate.geojson` with `district`, `type`. One file per city as more cities come.
4. **Hillshade:** Export `Cradle HillShade` as **georeferenced PNG + bounds** (QGIS: right-click → Export → Save As, rendered image, note extent). Load in MapLibre as an `image` source with `coordinates` = the four corners. One PNG per island as more hillshades are made. Keep each ≤ 2048px wide.
5. Record the export steps in `docs/export-pipeline.md` so Senthil can re-run after each QGIS edit session.

**Contract:** the web app never reads QGIS files directly; `geo/` is the interface between Senthil's manual GIS work and the site.

---

## 4. Rendering requirements

### 4.1 Layer stack (bottom → top)
1. Parchment/fog background (Senthil's asset — CSS layer behind a transparent-background MapLibre canvas, so the fog is visible as "ocean")
2. Island fills (zone-colored per Design's palette tokens)
3. Hillshade image overlays (blend to match QGIS look: soft-light/overlay via `raster-*` paint props; tune with Design)
4. District polygons (visible only at city zoom)
5. Settlement points (symbolized by type)
6. Labels (serif, per Design's type system)
7. Discovery/interaction layer (§5)
8. UI chrome (clock, captions, token counter — DOM, not map)

### 4.2 Scale-dependent rendering (the core M0 feature)
Implement named zoom bands (tune numbers with real data, these are starting points):

| Band | ~MapLibre zoom | Visible |
|---|---|---|
| **World** | 3–4.5 | Island silhouettes only, region labels, no settlements |
| **Archipelago** | 4.5–6 | Island names, zone coloring fully legible, major settlements |
| **Island** | 6–8.5 | Hillshade, all settlements + labels, route hints |
| **City** | 8.5+ | District polygons + labels, discovery elements at full density |

Use MapLibre `minzoom`/`maxzoom` per layer + `interpolate` on opacity so bands **crossfade** rather than pop. Camera constrained to the archipelago extent (maxBounds) and zoom clamped to [3, 12].

### 4.3 The fog boundary
Island edges should feather into the parchment fog rather than hard-clip (Design will spec the treatment; likely a blurred halo layer or a pre-rendered edge glow using a duplicated fill layer with blur/low opacity). Reserve a per-island `tether_integrity` property (default 1.0) that later drives edge softness — plumb the property through now, even if unused.

## 5. Discovery elements

Small, deliberately low-contrast marks that reward attention. M0 ships the **system** plus a handful of hand-authored entries.

- Data: `geo/discoveries.geojson` — point features with `id`, `min_band` (which zoom band they appear at), `mark_style`, and `entry` (title + body text, may include lore).
- Render: subtle symbol layer, opacity ramping in only at/after `min_band`. **No pointer-cursor giveaways at rest** — cursor may change only within a small hit radius.
- Interaction: click → dialog component (Design will style; content = an in-world record fragment). Dialog is DOM overlay, not map popup default styling.
- Track viewed entries in `localStorage` (`witnessed` set) — this becomes the "witnessed fragments" journal in M2, so name the storage key accordingly now.

---

## 6. Built-for-M1 (do now, cheap)

1. **World clock module:** `worldTime(realDate) → inWorldDate` mapping, 1:1 ratio for now, single source of truth, displayed in the existing clock chrome.
2. **Timeline loader stub:** fetch `timeline_current.json`, validate against the scene/keyframe shapes in the parent spec §10, no-op renderer. The format contract exists from day one.
3. **Layer registry:** central config mapping band names → layer visibility, so M1 character layers register the same way.

---

## 7. Deliverables checklist

- [ ] Repo scaffold, static build, deploy target (Senthil has cloud provider skills — coordinate host choice with him; anything static-capable works)
- [ ] `docs/export-pipeline.md` + first full export from the current QGIS project
- [ ] MapLibre viewer: transparent canvas over parchment, custom style, no external tiles
- [ ] Zoom band system with crossfades (World/Archipelago/Island/City)
- [ ] Hillshade image overlay (The Cradle) matching QGIS look
- [ ] District layer (The Gate) at City band
- [ ] Settlement symbology + label system per Design tokens
- [ ] Discovery element system + dialog component + 5–10 seed entries (content from Senthil/TFE skill)
- [ ] World clock + timeline stub + layer registry
- [ ] Mobile: pinch zoom/pan works; chrome scales; not the design priority but must not break

## 8. Out of scope for M0
Characters, scenes, simulation, live AI, accounts, audio (the caption line chrome exists but ambient audio itself can be M0.5), Wraith rendering, Tether-integrity visual dynamics (property plumbed, effect static).