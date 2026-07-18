/** Shared GeoJSON feature-property shapes for the `geo/` data contract (tech brief §3). */

export type Zone = "Crossings" | "Discordant" | "Fraying" | "Imperial" | "Neutral" | "School Seats" | "Terraces";

export interface IslandProps {
  fid: number;
  name: string;
  zone: Zone;
  tether_integrity: number;
}

export interface SettlementProps {
  fid?: number;
  name: string;
  type: "major" | "institutional" | "minor";
  known_for?: string;
}

export interface DistrictProps {
  district: string;
  type: string;
}

export interface DiscoveryEntry {
  title: string;
  body: string;
  /** Which record-fragment dialog treatment to use (Design §4.6). */
  doc_type: "imperial" | "note";
}

export interface DiscoveryProps {
  id: string;
  min_band: "world" | "archipelago" | "island" | "city";
  mark_style: string;
  entry: DiscoveryEntry;
}

export async function fetchGeoJSON<T extends GeoJSON.GeoJsonProperties>(
  url: string
): Promise<GeoJSON.FeatureCollection<GeoJSON.Geometry, T>> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`failed to fetch ${url}: ${res.status}`);
  return res.json();
}

/**
 * Round 3: normalizing loader — the one config spot for QGIS-export
 * quirks (field names/casing that don't match our schema). The build
 * pipeline (`scripts/ingest-geo.ts`) already normalizes
 * public/geo/*.geojson before it ships, but this runs the same
 * mapping again client-side so a hand-dropped raw re-export doesn't
 * silently misrender instead of asking for a fixed file.
 */
const ZONE_VALUES = new Set<string>(["Imperial", "Neutral", "Terraces", "Crossings", "School Seats", "Discordant", "Fraying"]);

const TETHER_WORD_MAP: Record<string, number> = {
  stable: 1.0,
  strong: 1.0,
  degraded: 0.6,
  fragile: 0.35,
  severed: 0.1
};

function hasCoordinates(geometry: GeoJSON.Geometry | null): boolean {
  if (!geometry) return false;
  if (geometry.type === "GeometryCollection") return geometry.geometries.length > 0;
  return Array.isArray((geometry as GeoJSON.Geometry & { coordinates?: unknown[] }).coordinates) && (geometry as unknown as { coordinates: unknown[] }).coordinates.length > 0;
}

export async function fetchIslands(url = "/geo/islands.geojson"): Promise<GeoJSON.FeatureCollection<GeoJSON.Geometry, IslandProps>> {
  const raw = await fetchGeoJSON<GeoJSON.GeoJsonProperties>(url);
  const missing: (number | string)[] = [];
  const features: GeoJSON.Feature<GeoJSON.Geometry, IslandProps>[] = [];

  for (const f of raw.features) {
    if (!hasCoordinates(f.geometry)) continue;
    const p = f.properties ?? {};
    const name = typeof p.name === "string" ? p.name.trim() : "";
    // Prefer `region` (the clean enum in the real QGIS export); fall
    // back to `zone` in case a future re-export renames it back.
    const zoneCandidate = typeof p.region === "string" ? p.region.trim() : typeof p.zone === "string" ? p.zone.trim() : "";
    const zone = ZONE_VALUES.has(zoneCandidate) ? (zoneCandidate as Zone) : undefined;

    if (!name || !zone) {
      missing.push(p.fid ?? name ?? "?");
      if (!name) continue;
    }

    const tetherRaw = typeof p.tether_integrity === "number" ? null : typeof p.tether === "string" ? p.tether.trim().toLowerCase() : null;
    const tether_integrity =
      typeof p.tether_integrity === "number" ? p.tether_integrity : tetherRaw && tetherRaw in TETHER_WORD_MAP ? TETHER_WORD_MAP[tetherRaw] : 1.0;

    features.push({
      type: "Feature",
      properties: { fid: (p.fid as number) ?? -1, name, zone: zone ?? "Neutral", tether_integrity },
      geometry: f.geometry as GeoJSON.Geometry
    });
  }

  if (missing.length > 0) {
    console.warn(`[geo] islands missing name or zone (fid/name): ${missing.join(", ")}`);
  }

  return { type: "FeatureCollection", features };
}

export async function fetchSettlements(url = "/geo/settlements.geojson"): Promise<GeoJSON.FeatureCollection<GeoJSON.Geometry, SettlementProps>> {
  const raw = await fetchGeoJSON<GeoJSON.GeoJsonProperties>(url);
  const missing: (number | string)[] = [];
  const features: GeoJSON.Feature<GeoJSON.Geometry, SettlementProps>[] = [];

  for (const f of raw.features) {
    const p = f.properties ?? {};
    const name = typeof p.name === "string" ? p.name.trim() : "";
    if (!name) {
      missing.push(p.fid ?? "?");
      continue;
    }
    const typeRaw = typeof p.type === "string" ? p.type.trim().toLowerCase() : "";
    const type = typeRaw === "major" || typeRaw === "institutional" || typeRaw === "minor" ? typeRaw : "minor";

    features.push({
      type: "Feature",
      properties: { fid: p.fid as number | undefined, name, type, known_for: p.known_for as string | undefined },
      geometry: f.geometry as GeoJSON.Geometry
    });
  }

  if (missing.length > 0) {
    console.warn(`[geo] settlements missing name (fid): ${missing.join(", ")}`);
  }

  return { type: "FeatureCollection", features };
}
