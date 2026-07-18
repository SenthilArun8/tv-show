import maplibregl from "maplibre-gl";
import { bandForZoom } from "./zoomBands";
import type { BandName } from "./zoomBands";
import { isLayerActiveAt } from "./layerRegistry";
import { fetchGeoJSON, fetchIslands, fetchSettlements } from "./geo";
import type { DistrictProps } from "./geo";
import { PALETTE } from "./palette";

/**
 * Text labels as DOM markers rather than MapLibre symbol layers —
 * avoids needing a self-hosted glyph/SDF font server while keeping the
 * map fully self-hostable with no external tile services. Typography
 * per Design §4.4: Cinzel for island/settlement names, EB Garamond
 * italic for water/region names, Cinzel uppercase small for district
 * plats — the two-voice system (serif world, monospace apparatus).
 */

type Variant = "region" | "island" | "settlement-major" | "settlement-minor" | "district";

interface LabelDef {
  layerId: string;
  coords: [number, number];
  text: string;
  variant: Variant;
  /** Higher wins collision suppression. */
  priority: number;
}

// A3: island > major/institutional settlement > minor settlement > district.
const PRIORITY: Record<Variant, number> = {
  region: 50,
  island: 40,
  "settlement-major": 30,
  "settlement-minor": 20,
  district: 10
};

const LABEL_STYLE = `
  color: ${PALETTE.ink};
  pointer-events: none;
  white-space: nowrap;
  text-shadow: 0 0 4px ${PALETTE.parchment}, 0 0 4px ${PALETTE.parchment};
  transition: opacity 0.35s ease;
  user-select: none;
`;

const VARIANT_STYLE: Record<Variant, string> = {
  region: "font-family: 'EB Garamond', Georgia, serif; font-style: italic; font-size: 16px; letter-spacing: 0.16em; text-transform: uppercase;",
  island: "font-family: 'Cinzel', Georgia, serif; font-size: 13px; letter-spacing: 0.08em;",
  "settlement-major": "font-family: 'Cinzel', Georgia, serif; font-size: 15px; letter-spacing: 0.05em;",
  "settlement-minor": "font-family: 'Cinzel', Georgia, serif; font-size: 13px; letter-spacing: 0.04em;",
  district: "font-family: 'Cinzel', Georgia, serif; font-size: 9px; letter-spacing: 0.12em; text-transform: uppercase;"
};

// Max opacity per variant once its band is active (region text sits
// dimmer than named labels even when "on").
const VARIANT_MAX_OPACITY: Record<Variant, number> = {
  region: 0.75,
  island: 1,
  "settlement-major": 1,
  "settlement-minor": 0.9,
  district: 1
};

export async function mountLabels(map: maplibregl.Map): Promise<void> {
  const [islands, settlements, districts] = await Promise.all([
    fetchIslands(),
    fetchSettlements(),
    fetchGeoJSON<DistrictProps>("/geo/districts_gate.geojson")
  ]);

  const defs: LabelDef[] = [];

  defs.push({
    layerId: "islands-label-region",
    coords: [-114, 16.5],
    text: "The Tethered Archipelago",
    variant: "region",
    priority: PRIORITY.region
  });

  for (const f of islands.features) {
    if (!f.properties) continue;
    const center = largestRingCentroid(f.geometry);
    if (!center) continue;
    defs.push({
      layerId: "islands-label-name",
      coords: center,
      text: f.properties.name,
      variant: "island",
      priority: PRIORITY.island
    });
  }

  for (const f of settlements.features) {
    if (!f.properties || f.geometry.type !== "Point") continue;
    // A3: major/institutional settlements outrank minor ones in collision priority.
    const variant: Variant = f.properties.type === "minor" ? "settlement-minor" : "settlement-major";
    defs.push({
      layerId: "settlements-label",
      coords: f.geometry.coordinates as [number, number],
      text: f.properties.name,
      variant,
      priority: PRIORITY[variant]
    });
  }

  for (const f of districts.features) {
    if (!f.properties || f.geometry.type !== "Polygon") continue;
    const center = polygonCentroid(f.geometry.coordinates[0] as [number, number][]);
    defs.push({
      layerId: "districts-gate-label",
      coords: center,
      text: f.properties.district,
      variant: "district",
      priority: PRIORITY.district
    });
  }

  // Sort once, highest priority first — collision pass below relies on this order.
  defs.sort((a, b) => b.priority - a.priority);

  const markers = defs.map((def) => {
    // The Marker root element's opacity is managed by MapLibre itself
    // (occlusion fading) and gets overwritten every render tick, so
    // band visibility/collision are toggled on an inner child instead.
    const root = document.createElement("div");
    // Labels are never interactive — without this, an invisible
    // (opacity: 0, band-inactive) label can still sit on top of a
    // discovery mark or dialog control and steal its clicks, since
    // `pointer-events` defaults to `auto` regardless of opacity.
    root.style.pointerEvents = "none";
    const el = document.createElement("div");
    el.className = `map-label map-label--${def.variant}`;
    el.style.cssText = LABEL_STYLE + VARIANT_STYLE[def.variant];
    el.textContent = def.text;
    el.style.opacity = "0";
    root.appendChild(el);
    // A3: settlement/district labels anchor below their mark; island
    // name anchors at the polygon centroid itself (no mark to clear).
    const marker = new maplibregl.Marker({ element: root, anchor: "top" }).setLngLat(def.coords).addTo(map);
    return { def, marker, el };
  });

  let rafHandle: number | undefined;

  const applyVisibilityAndCollision = () => {
    const band: BandName = bandForZoom(map.getZoom());
    const kept: DOMRect[] = [];

    for (const { def, el } of markers) {
      const bandActive = isLayerActiveAt(def.layerId, band);
      if (!bandActive) {
        el.style.opacity = "0";
        continue;
      }

      // markers is already priority-sorted (highest first), so `kept`
      // only ever contains equal-or-higher-priority rects by the time
      // we reach this label.
      const rect = el.getBoundingClientRect();
      const collides = kept.some((k) => rectsIntersect(rect, k));
      if (collides) {
        el.style.opacity = "0";
      } else {
        el.style.opacity = String(VARIANT_MAX_OPACITY[def.variant]);
        kept.push(rect);
      }
    }
  };

  const scheduleUpdate = () => {
    if (rafHandle !== undefined) return;
    rafHandle = requestAnimationFrame(() => {
      rafHandle = undefined;
      applyVisibilityAndCollision();
    });
  };

  map.on("zoom", scheduleUpdate);
  map.on("move", scheduleUpdate);
  applyVisibilityAndCollision();
}

function rectsIntersect(a: DOMRect, b: DOMRect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function polygonCentroid(ring: [number, number][]): [number, number] {
  let x = 0;
  let y = 0;
  const n = ring.length - 1; // last point repeats the first
  for (let i = 0; i < n; i++) {
    x += ring[i][0];
    y += ring[i][1];
  }
  return [x / n, y / n];
}

function ringArea(ring: [number, number][]): number {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return Math.abs(sum / 2);
}

/**
 * Label placement for Polygon/MultiPolygon features: picks the
 * largest ring by area (real islands can be MultiPolygon — a main
 * landmass plus small offshore fragments — and a label belongs on the
 * main body, not averaged across every fragment).
 */
function largestRingCentroid(geometry: GeoJSON.Geometry): [number, number] | null {
  const polygons: [number, number][][][] =
    geometry.type === "Polygon"
      ? [geometry.coordinates as [number, number][][]]
      : geometry.type === "MultiPolygon"
        ? (geometry.coordinates as [number, number][][][])
        : [];

  let best: [number, number][] | null = null;
  let bestArea = -1;
  for (const poly of polygons) {
    const outer = poly[0];
    if (!outer || outer.length < 4) continue;
    const area = ringArea(outer);
    if (area > bestArea) {
      bestArea = area;
      best = outer;
    }
  }
  return best ? polygonCentroid(best) : null;
}
