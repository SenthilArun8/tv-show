/**
 * Round 3: ingest the real QGIS exports from the repo root into
 * public/geo/, normalizing properties and cleaning geometry along the
 * way. Source files (repo root, not touched): "Islands Fixed.geojson",
 * "settlements.geojson".
 *
 * Property normalization (field names/casing come from QGIS and don't
 * necessarily match the app's schema — mapped here in one spot):
 *   - island `region` → our `zone` (the `zone` field in the source is
 *     a messy descriptive column, e.g. "Imperial OrthodoxyImperial
 *     Orthodoxy" — `region` is the clean enum that actually matches
 *     our palette keys: Imperial/Neutral/Terraces/Crossings/
 *     "School Seats"/Discordant/Fraying).
 *   - island `tether` (word: stable/strong/degraded/fragile/severed)
 *     → our `tether_integrity` (float 0..1).
 *   - `name` trimmed (source has leading-space typos, e.g. " Margin").
 *   - settlement `type` lowercased defensively (already lowercase in
 *     this export, but don't assume that holds for the next one).
 *
 * Geometry: features with empty geometry are dropped. Every polygon
 * ring is validated (turf.booleanValid); invalid ones are repaired via
 * a self-union (polygon-clipping) and degenerate slivers (<1 km²) are
 * dropped. Which islands needed cleaning is logged and written to
 * public/geo/geometry-report.json for the record.
 *
 * Round 3 follow-up, confirmed by Senthil: island size is NOT a defect
 * signal — the archipelago is digitized at planetary scale on purpose
 * (islands are country-sized, scattered across real-world-like
 * coordinates; that scatter IS the world map). This script only flags
 * ring *validity*, never area. `Cradle` and `Fold` are the two islands
 * currently needing the self-union repair; both are expected to go
 * clean once Senthil's corrected source geometry lands — re-run this
 * script after that export and confirm the report comes back empty.
 *
 * Run: `npm run ingest-geo`
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as turf from "@turf/turf";
import polygonClipping from "polygon-clipping";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const ZONE_VALUES = new Set(["Imperial", "Neutral", "Terraces", "Crossings", "School Seats", "Discordant", "Fraying"]);

const TETHER_MAP: Record<string, number> = {
  stable: 1.0,
  strong: 1.0,
  degraded: 0.6,
  fragile: 0.35,
  severed: 0.1
};

const MIN_SLIVER_AREA_M2 = 1_000_000; // 1 km² — below this, treat a cleaned fragment as noise.

interface CleanReport {
  island: string;
  fid: number;
  reason: string;
  partsBefore: number;
  partsAfter: number;
}

function normalizeZone(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return ZONE_VALUES.has(trimmed) ? trimmed : undefined;
}

function normalizeTether(raw: unknown): number {
  if (typeof raw !== "string") return 1.0;
  const key = raw.trim().toLowerCase();
  return key in TETHER_MAP ? TETHER_MAP[key] : 1.0;
}

function ringArea(ring: [number, number][]): number {
  try {
    return turf.area(turf.polygon([ring]));
  } catch {
    return 0;
  }
}

/** Repairs a self-intersecting multi/polygon via self-union, dropping degenerate slivers. */
function cleanGeometry(geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon): {
  geometry: GeoJSON.MultiPolygon;
  cleaned: boolean;
  partsBefore: number;
  partsAfter: number;
} {
  const polys: [number, number][][][] = geometry.type === "Polygon" ? [geometry.coordinates as [number, number][][]] : (geometry.coordinates as [number, number][][][]);
  const partsBefore = polys.length;

  let valid: boolean;
  try {
    valid = turf.booleanValid(geometry as GeoJSON.Geometry);
  } catch {
    valid = false;
  }

  if (valid) {
    return { geometry: geometry.type === "Polygon" ? turf.multiPolygon([geometry.coordinates as [number, number][][]]).geometry : (geometry as GeoJSON.MultiPolygon), cleaned: false, partsBefore, partsAfter: partsBefore };
  }

  const unioned = polygonClipping.union(...polys.map((p) => [p] as polygonClipping.Polygon));
  const kept = unioned.filter((poly) => ringArea(poly[0] as [number, number][]) >= MIN_SLIVER_AREA_M2);
  const finalParts = kept.length > 0 ? kept : unioned; // never drop down to nothing

  return {
    geometry: { type: "MultiPolygon", coordinates: finalParts as number[][][][] },
    cleaned: true,
    partsBefore,
    partsAfter: finalParts.length
  };
}

function ingestIslands(): CleanReport[] {
  const raw = JSON.parse(readFileSync(path.join(ROOT, "Islands Fixed.geojson"), "utf8")) as GeoJSON.FeatureCollection;
  const reports: CleanReport[] = [];
  const missing: number[] = [];
  const outFeatures: GeoJSON.Feature[] = [];

  for (const f of raw.features) {
    const props = f.properties ?? {};
    const fid = (props.fid as number) ?? -1;

    const hasGeometry = f.geometry && "coordinates" in f.geometry && (f.geometry.coordinates as unknown[]).length > 0;
    if (!hasGeometry) {
      continue; // blank QGIS rows (fid 37-40 in this export) — no geometry, nothing to render.
    }

    const name = typeof props.name === "string" ? props.name.trim() : "";
    const zone = normalizeZone(props.region);
    if (!name || !zone) missing.push(fid);
    if (!name) continue; // can't render/label an unnamed island — skip it.

    const tether_integrity = normalizeTether(props.tether);

    let geometry = f.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon;
    const cleanResult = cleanGeometry(geometry);
    geometry = cleanResult.geometry;

    if (cleanResult.cleaned) {
      // Round 3 follow-up: islands are country-sized by design at this
      // planetary scale — area is not a signal of anything wrong, so
      // this only reports ring-validity repairs, not size outliers.
      reports.push({
        island: name,
        fid,
        reason: "self-intersecting ring (turf.booleanValid === false)",
        partsBefore: cleanResult.partsBefore,
        partsAfter: cleanResult.partsAfter
      });
    }

    outFeatures.push({
      type: "Feature",
      properties: { fid, name, zone, tether_integrity },
      geometry
    });
  }

  if (missing.length > 0) {
    console.warn(`[ingest-geo] islands missing name or zone (fid): ${missing.join(", ")}`);
  }

  const out: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: outFeatures };
  writeFileSync(path.join(ROOT, "public", "geo", "islands.geojson"), JSON.stringify(out));
  console.log(`[ingest-geo] wrote public/geo/islands.geojson (${outFeatures.length} islands, ${reports.length} needed geometry cleaning)`);

  return reports;
}

function ingestSettlements(): void {
  const raw = JSON.parse(readFileSync(path.join(ROOT, "settlements.geojson"), "utf8")) as GeoJSON.FeatureCollection;
  const missing: number[] = [];
  const outFeatures: GeoJSON.Feature[] = [];

  for (const f of raw.features) {
    const props = f.properties ?? {};
    const fid = (props.fid as number) ?? -1;
    const name = typeof props.name === "string" ? props.name.trim() : "";
    const rawType = typeof props.type === "string" ? props.type.trim().toLowerCase() : "";
    const type = ["major", "institutional", "minor"].includes(rawType) ? rawType : "minor";

    if (!name) {
      missing.push(fid);
      continue;
    }

    outFeatures.push({
      type: "Feature",
      properties: { fid, name, type, known_for: props.known_for ?? "" },
      geometry: f.geometry
    });
  }

  if (missing.length > 0) {
    console.warn(`[ingest-geo] settlements missing name (fid): ${missing.join(", ")}`);
  }

  const out: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: outFeatures };
  writeFileSync(path.join(ROOT, "public", "geo", "settlements.geojson"), JSON.stringify(out));
  console.log(`[ingest-geo] wrote public/geo/settlements.geojson (${outFeatures.length} settlements)`);
}

function main() {
  const reports = ingestIslands();
  ingestSettlements();

  if (reports.length > 0) {
    writeFileSync(path.join(ROOT, "public", "geo", "geometry-report.json"), JSON.stringify(reports, null, 2));
    console.log(`[ingest-geo] geometry cleaning report → public/geo/geometry-report.json`);
    for (const r of reports) {
      console.log(`  - ${r.island} (fid ${r.fid}): ${r.partsBefore} part(s) → ${r.partsAfter}`);
    }
  }
}

main();
