# Export pipeline: QGIS → `geo/`

The web app never reads QGIS files directly. `public/geo/` (and
`public/timeline_current.json`) is the interface between the QGIS
project and the site. Raw exports land in the **repo root** (ignored
by the app); the scripts below turn them into what `public/geo/`
actually ships. Re-run after each QGIS edit session, then commit the
changed files under `public/geo/`.

Source project: **"Archipelago Digitizing"** (EPSG:4326).

## 1. Islands (`M` layer → `public/geo/islands.geojson`)

1. Open the QGIS project, select the `M` layer.
2. Join `islands_attributes.csv` if not already joined: Layer
   Properties → Joins → add join, match on island name/fid, so lore
   attributes ride along in the exported properties.
3. Export → Save Features As… → GeoJSON, EPSG:4326, straight to the
   **repo root** as `Islands Fixed.geojson` (or whatever name — the
   ingest script below doesn't care about the filename, just that
   it's the newest export there).
   - **Don't hand-fix field names or casing before exporting.** QGIS
     field names/casing routinely drift between exports (we've seen
     `region` vs `zone`, `Major`/`major`, leading-space typos in
     `name`). `npm run ingest-geo` normalizes all of that in one spot
     (`scripts/ingest-geo.ts`) — fix the mapping table there, not the
     export.
4. Run `npm run ingest-geo`. This reads the root-level export and
   writes the clean, normalized `public/geo/islands.geojson` +
   `public/geo/settlements.geojson`. It:
   - Maps `region` → our `zone` field (the real export's own `zone`
     column is a messy descriptive string, e.g. `"Imperial
     OrthodoxyImperial Orthodoxy"` — `region` is the clean enum that
     actually matches the palette keys).
   - Maps the word-valued `tether` column (`stable` / `strong` /
     `degraded` / `fragile` / `severed`) to `tether_integrity` (float
     0–1).
   - Trims `name`, drops features with no geometry (blank QGIS rows).
   - **Validates every polygon ring** (`turf.booleanValid`) and
     repairs self-intersecting ones via a self-union
     (`polygon-clipping`), dropping degenerate slivers under 1 km².
   - Logs which islands needed geometry repair, and writes
     `public/geo/geometry-report.json` with the details — check this
     after every run, don't just trust a clean exit code.
5. The client (`src/lib/geo.ts`, `fetchIslands`/`fetchSettlements`)
   re-applies the same normalization defensively on load, in case
   someone drops a raw export straight into `public/geo/` without
   running the ingest script. Don't rely on that path though — always
   run `npm run ingest-geo` for real updates; the client-side pass is
   a safety net, not the primary pipeline.

### ⚠️ Known data issue: island geometry isn't spatially coherent

As of this export, the 36 island polygons are **not clustered into one
archipelago** — their centroids scatter across real-world-like
coordinates spanning virtually the whole globe (Cradle ≈ (-114, 17),
Saltmark ≈ (26, 42), The Deep ≈ (126, -2), etc.), while only
**settlements** (and Cradle's core landmass) cluster together sanely
around (-127, 9) to (-99, 27). This reads like each island's shape was
digitized from an unrelated real-world reference coastline that was
never repositioned into the story's actual archipelago layout.

The app's camera bounds are anchored to the one region that *is*
coherent (where the settlements actually are); the other ~30 islands
still render, they just sit far outside normal camera range. **This
needs a human decision** — either reposition every island polygon
into one compact region, or confirm the "archipelago" is meant to be
this globally-scattered (in which case the M0 zoom-band design and
camera bounds need a rethink, not just a data fix).

Separately: `Cradle`'s ring is self-intersecting even after the
standard repair — the cleaned result is still ~5.5M km² (bigger than
India), because the ring appears to fuse two unrelated coastline
traces via one long bridging edge, not a simple accidental crossing.
`Fold` has the same class of issue at a smaller (but still absurd,
~290,000 km²) scale. Both are shipped anyway (repaired enough to be
topologically valid, so nothing crashes), but **the underlying digitized
shapes need to be redrawn**, not auto-fixed further — see
`public/geo/geometry-report.json`.

## 2. Settlements (`macro_islands` → `public/geo/settlements.geojson`)

1. Select `macro_islands`.
2. Confirm each feature has `name` and `type` (`major` / `institutional`
   / `minor` — any casing, `ingest-geo`/`geo.ts` lowercase it).
3. Export → Save Features As… → GeoJSON, EPSG:4326, to the repo root
   as `settlements.geojson`.
4. Run `npm run ingest-geo` (same command as islands — it does both).
5. Note: the current export has **no `island` field** linking a
   settlement to the island polygon it sits on. Given the island
   geometry issue above, a spatial join wouldn't be reliable right now
   anyway (Cradle's broken polygon would swallow almost every
   settlement). Island↔settlement association is currently inferred
   by hand from each settlement's `known_for` lore text (see
   `public/geo/paths_cradle.json` and `docs/agent-timeline-baking.md`
   for how agent homes derive from settlement names) — add a real
   `island` field once the island geometry is trustworthy enough for a
   spatial join to mean something.

## 3. Districts (`gate_districts` → `public/geo/districts_gate.geojson`)

**Not re-exported this round** — Districts weren't included in the
Round 3 data drop. `public/geo/districts_gate.geojson` still has its
Round 1 placeholder coordinates and stays wired (district layer,
district labels) so nothing breaks when it does land, but it's
sitting in the old placeholder coordinate space and won't visually
line up with the real Cradle content until it's re-exported and
re-fitted the same way the islands/settlements were this round.

1. Select `gate_districts`.
2. Confirm each feature has `district` (name) and `type`.
3. Export → Save Features As… → GeoJSON, EPSG:4326 →
   `public/geo/districts_gate.geojson`.
4. As more cities get digitized, export one file per city following
   the same naming convention: `public/geo/districts_<city-slug>.geojson`,
   and register the new source/layers in `src/lib/map.ts`.

## 4. Hillshade (per-island DEM → `public/geo/<island>_hillshade.png`)

**This is the standing pipeline now, confirmed Round 3 follow-up** —
not a one-off surprise. Senthil exports a **raw, per-island-clipped
elevation DEM** from QGIS (no pre-shading applied there); `npm run
convert-hillshade` (`scripts/convert-hillshade.ts`) computes the
actual hillshade client-side. Requires the `geotiff` and `pngjs`
devDependencies (already in `package.json`).

1. Export the DEM raster from QGIS, clipped to the island in question
   (right-click the layer → Export → Save As… → GeoTIFF, EPSG:4326),
   to the repo root — e.g. `Hillshade.tif` for The Cradle, or
   `<island-slug>.tif` for others.
2. Run `npm run convert-hillshade -- <source.tif> <island-slug>` (omit
   both args to default to `Hillshade.tif` → `cradle`, back-compat).
   It:
   - Reads the GeoTIFF via `geotiff` (pure JS, no GDAL install needed).
   - **⚠️ Found this round:** despite the filename, `Hillshade.tif`
     contains raw single-band elevation values (a DEM: min -9999
     nodata sentinel, max ~2800), not pre-shaded pixels. The script
     computes an actual hillshade from the elevation data (Horn's
     method for slope/aspect, classic NW-315°/45°-altitude lighting —
     the same approach QGIS's own Hillshade tool uses), rather than
     assuming the source pixels are already shaded. If a future export
     really is pre-rendered, this step becomes a no-op resize/crop —
     check `rasters.length` (samples per pixel) in the script first.
   - Nodata pixels are masked fully transparent (not black), so the
     parchment/fog shows through where there's no elevation data.
   - The raw physical hillshade came out nearly flat (~174–184 out of
     0–255) at this DEM's resolution (~11 km/pixel is coarse relative
     to its own relief) — the script exaggerates slope (`Z_FACTOR`)
     and then **contrast-stretches** the real min/max shade values to
     fill 0–255. Both are stylistic choices for "ink-wash relief," not
     attempts at survey accuracy — tune `Z_FACTOR` in the script if
     Design wants it flatter/punchier.
   - Extracts the four corner coordinates from the GeoTIFF's own
     embedded bounding box and prints them — copy into
     `CRADLE_HILLSHADE_COORDS` in `src/lib/map.ts` if they've changed.
   - Downsizes automatically if the source exceeds 2048px wide (current
     source is 303×226, well under — no downsizing needed yet, but the
     script warns instead of silently ignoring the cap if a future
     export is bigger).
3. **A5 ink-wash blend** (unchanged from Round 2): MapLibre's raster
   paint props have no true multiply-blend mode (that's a canvas-level
   compositing mode, and the whole map shares one WebGL canvas), so
   `hillshade-cradle`'s paint approximates it with low `raster-opacity`
   + darkened `raster-brightness-max`/`raster-contrast`/
   `raster-saturation`. If a real hillshade still reads too
   bright/saturated against the Imperial fill, pre-multiply the PNG
   against the Imperial fill tone (`#2b3350`) instead of relying on the
   raster paint approximation.
4. As more islands get hillshade renders, follow the same pattern:
   `<island>.tif` in the repo root → `npm run convert-hillshade`
   (parameterize the script's `SOURCE_TIF`/`OUT_PNG` once there's more
   than one) → a new coordinates constant + `raster` layer in
   `src/lib/map.ts`.

## 5. Agent homes / waypoint graphs — derive from settlements, don't hand-fit coordinates

`public/geo/paths_<district>.json` waypoints should reference real
settlements **by name** (`{ "settlement": "The Gate" }` or
`{ "near_settlement": "The Gate", "offset": [dx, dy] }` for an invented
sub-location near a real place) rather than literal `coords`, wherever
a real settlement exists for that location. `src/lib/waypointGraph.ts`
resolves these against `public/geo/settlements.geojson` at load time
(both client-side and in `scripts/bake-timeline.ts`), so when
settlements move in a future export, waypoints move with them
automatically — no manual coordinate re-fitting. Reserve literal
`coords` for genuinely invented points with no real-world anchor (route
-shaping midpoints, etc). See `docs/agent-timeline-baking.md`.

## 6. Sanity checks before committing

- Open each `.geojson` in a text editor or `jq` — confirm valid JSON.
- Check `public/geo/geometry-report.json` (if present) for islands
  that needed geometry repair, and read the notes on any that are
  still flagged as anomalous after repair.
- Load the site locally (`npm run dev`) and confirm the new features
  render at the expected zoom bands.
- **Size / PMTiles rule:** `public/geo/islands.geojson` is currently
  ~1.8MB raw / ~545KB gzipped (`gzip -c public/geo/islands.geojson |
  wc -c`) — comfortably fine as a plain GeoJSON source. **Standing
  rule:** if any single vector layer under `public/geo/` exceeds
  **~2MB gzipped**, stop shipping it as raw GeoJSON and convert it to
  **PMTiles via `tippecanoe`** as a build step instead (not implemented
  yet — this is a threshold to watch, not a task to do preemptively).
