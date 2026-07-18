/**
 * Named zoom bands — the core M0 rendering concept. Every layer's
 * visibility is expressed in terms of these bands (via the layer
 * registry) rather than raw zoom numbers, so M1 layers register the
 * same way.
 */
export type BandName = "world" | "archipelago" | "island" | "city";

export interface Band {
  name: BandName;
  /** Zoom at which this band is fully in (opacity 1). */
  minzoom: number;
  /** Zoom at which this band starts fading in from the previous band. */
  fadeInStart: number;
  /** Zoom at which this band starts fading out to the next band. */
  fadeOutStart: number;
  /** Zoom at which this band is fully out (opacity 0). */
  maxzoom: number;
}

// Round 3 follow-up: the 36 islands are digitized at planetary scale by
// design (confirmed — not a defect), spanning ~274° lon x ~143° lat.
// World band now needs to open at the actual full-extent fit zoom
// (~2.2-2.6 for a typical viewport) instead of the old zoom-3 start.
// Island/City stay put — they describe zooming into ONE island, which
// is unaffected by how far-flung its neighbors are.
export const BANDS: Record<BandName, Band> = {
  world: { name: "world", minzoom: 2, fadeInStart: 2, fadeOutStart: 3, maxzoom: 3.5 },
  archipelago: { name: "archipelago", minzoom: 3.5, fadeInStart: 3, fadeOutStart: 5, maxzoom: 6 },
  island: { name: "island", minzoom: 6, fadeInStart: 5, fadeOutStart: 8, maxzoom: 8.5 },
  city: { name: "city", minzoom: 8.5, fadeInStart: 8, fadeOutStart: 12, maxzoom: 12 }
};

export const CAMERA_MIN_ZOOM = 2;
export const CAMERA_MAX_ZOOM = 12;

export const BAND_ORDER: BandName[] = ["world", "archipelago", "island", "city"];

/** MapLibre `interpolate` opacity stops that crossfade a band in/out rather than popping. */
export function bandOpacityStops(band: Band): unknown[] {
  return [
    "interpolate",
    ["linear"],
    ["zoom"],
    band.fadeInStart, 0,
    band.minzoom, 1,
    band.fadeOutStart, 1,
    band.maxzoom, 0
  ];
}

export function bandForZoom(zoom: number): BandName {
  for (const name of BAND_ORDER) {
    const b = BANDS[name];
    if (zoom >= b.minzoom && zoom < b.maxzoom) return name;
  }
  return zoom < BANDS.world.minzoom ? "world" : "city";
}
