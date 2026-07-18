import type { BandName } from "./zoomBands";

/**
 * Central config mapping band names → which map layers are active.
 * This is the single place that decides "what's on screen at this
 * zoom band." M1 character/scene layers register here the same way
 * static layers do — add an entry, don't special-case the renderer.
 */
export interface LayerRegistration {
  id: string;
  /** Bands this layer is visible in. Opacity crossfade is handled per-layer via zoomBands.bandOpacityStops. */
  bands: BandName[];
  /** Human label, useful for debug UI / future layer toggles. */
  label: string;
}

export const LAYER_REGISTRY: LayerRegistration[] = [
  { id: "islands-fill", bands: ["world", "archipelago", "island", "city"], label: "Island fills" },
  { id: "islands-pooled-edge", bands: ["archipelago", "island", "city"], label: "Pooled ink-wash edge" },
  { id: "islands-fog-edge", bands: ["world", "archipelago", "island", "city"], label: "Fog-feathered island edges" },
  { id: "islands-outline", bands: ["archipelago", "island", "city"], label: "Island outlines" },
  { id: "islands-label-region", bands: ["world"], label: "Region labels" },
  // A3: island names fade in at Archipelago and stay through Island —
  // not City (you're reading a district plan by then, not the island).
  { id: "islands-label-name", bands: ["archipelago", "island"], label: "Island name labels" },
  { id: "hillshade-cradle", bands: ["island", "city"], label: "The Cradle hillshade" },
  { id: "districts-gate-fill", bands: ["city"], label: "The Gate district fills" },
  { id: "districts-gate-outline", bands: ["city"], label: "The Gate district outlines" },
  { id: "districts-gate-label", bands: ["city"], label: "The Gate district labels" },
  { id: "settlements-major", bands: ["archipelago", "island", "city"], label: "Major settlements" },
  { id: "settlements-institutional", bands: ["island", "city"], label: "Institutional settlements" },
  { id: "settlements-minor", bands: ["island", "city"], label: "Minor settlements" },
  // A3: settlement labels wait for Island band+ (marks alone are enough at Archipelago).
  { id: "settlements-label", bands: ["island", "city"], label: "Settlement labels" },
  { id: "discoveries-marks", bands: ["world", "archipelago", "island", "city"], label: "Discovery marks" },
  // B3: character marks — Tier 1 readable from Archipelago (smaller), everyone from Island band+.
  { id: "characters-tier1", bands: ["archipelago", "island", "city"], label: "Tier 1 character marks" },
  { id: "characters-tier2plus", bands: ["island", "city"], label: "Tier 2+ character marks" },
  // R4: rumor marks are district-scale gossip — Island band+, same as settlement detail.
  { id: "rumor-marks", bands: ["island", "city"], label: "Rumor marks" }
];

export function layersForBand(band: BandName): LayerRegistration[] {
  return LAYER_REGISTRY.filter((l) => l.bands.includes(band));
}

export function isLayerActiveAt(layerId: string, band: BandName): boolean {
  const reg = LAYER_REGISTRY.find((l) => l.id === layerId);
  return !!reg && reg.bands.includes(band);
}
