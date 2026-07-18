import maplibregl from "maplibre-gl";
import { bandForZoom } from "./zoomBands";
import type { BandName } from "./zoomBands";
import { fetchGeoJSON } from "./geo";
import type { DiscoveryProps } from "./geo";
import { createRecordDialog } from "./recordDialog";

/**
 * Discovery elements (tech brief §5): subtle marks that opacity-ramp in
 * at/after their min_band, with no pointer-cursor giveaway at rest —
 * the cursor only changes within the mark's own small hit radius,
 * which falls out naturally since these are small DOM elements with
 * no ambient hover styling on the map/body.
 */

const WITNESSED_STORAGE_KEY = "witnessed"; // becomes the M2 "witnessed fragments" journal — keep this name.

const BAND_RANK: Record<BandName, number> = { world: 0, archipelago: 1, island: 2, city: 3 };

function getWitnessed(): Set<string> {
  try {
    const raw = localStorage.getItem(WITNESSED_STORAGE_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

function markWitnessed(id: string): void {
  const set = getWitnessed();
  set.add(id);
  localStorage.setItem(WITNESSED_STORAGE_KEY, JSON.stringify([...set]));
}

export async function mountDiscoveries(map: maplibregl.Map): Promise<void> {
  const data = await fetchGeoJSON<DiscoveryProps>("/geo/discoveries.geojson");
  const witnessed = getWitnessed();
  const dialog = createRecordDialog();

  const marks = data.features
    .filter((f) => f.geometry.type === "Point" && f.properties)
    .map((f) => {
      const props = f.properties as DiscoveryProps;
      const coords = (f.geometry as GeoJSON.Point).coordinates as [number, number];

      // The Marker root element's opacity is managed by MapLibre itself
      // (occlusion fading) and gets overwritten every render tick, so
      // band visibility is toggled on an inner child button instead.
      const root = document.createElement("div");
      const el = document.createElement("button");
      el.type = "button";
      el.className = "discovery-mark";
      el.setAttribute("aria-label", props.entry.title);
      el.dataset.id = props.id;
      el.dataset.witnessed = witnessed.has(props.id) ? "true" : "false";
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        markWitnessed(props.id);
        el.dataset.witnessed = "true";
        dialog.open(props.entry);
      });
      root.appendChild(el);

      const marker = new maplibregl.Marker({ element: root, anchor: "center" }).setLngLat(coords).addTo(map);
      return { minRank: BAND_RANK[props.min_band], el, marker };
    });

  const applyVisibility = () => {
    const currentRank = BAND_RANK[bandForZoom(map.getZoom())];
    for (const { minRank, el } of marks) {
      el.style.opacity = currentRank >= minRank ? "" : "0";
      el.style.pointerEvents = currentRank >= minRank ? "auto" : "none";
    }
  };

  map.on("zoom", applyVisibility);
  applyVisibility();
}
