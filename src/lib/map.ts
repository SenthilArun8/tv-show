import maplibregl from "maplibre-gl";
import { BANDS, bandOpacityStops, CAMERA_MIN_ZOOM, CAMERA_MAX_ZOOM } from "./zoomBands";
import { fetchGeoJSON, fetchIslands, fetchSettlements } from "./geo";
import type { DistrictProps } from "./geo";
import { PALETTE } from "./palette";
import { enableElasticBounds } from "./elasticBounds";

// Round 3 follow-up: confirmed intentional — the 36 islands are
// digitized at planetary scale, and their scattered real-world-like
// coordinates ARE the designed world map (not a defect). Camera bounds
// now cover the full extent of all 36 islands (computed from
// public/geo/islands.geojson, padded), so World band frames the whole
// archipelago rather than anchoring to just the settlements cluster.
const ARCHIPELAGO_BOUNDS: maplibregl.LngLatBoundsLike = [
  [-148, -80],
  [136, 68]
];
const ARCHIPELAGO_CENTER: [number, number] = [-5.6, -6.2];

// Four corners (top-left, top-right, bottom-right, bottom-left) of the
// hillshade image, from the GeoTIFF's own embedded bounding box — see
// scripts/convert-hillshade.ts and docs/export-pipeline.md.
const CRADLE_HILLSHADE_COORDS: [[number, number], [number, number], [number, number], [number, number]] = [
  [-129.511845786, 27.878461268],
  [-99.249800475, 27.878461268],
  [-99.249800475, 5.34162194],
  [-129.511845786, 5.34162194]
];

function zoneMatch(colors: Record<string, string>, fallback: string): maplibregl.ExpressionSpecification {
  return [
    "match",
    ["get", "zone"],
    "Crossings", colors.Crossings,
    "Discordant", colors.Discordant,
    "Fraying", colors.Fraying,
    "Imperial", colors.Imperial,
    "Neutral", colors.Neutral,
    "School Seats", colors["School Seats"],
    "Terraces", colors.Terraces,
    fallback
  ];
}

const ZONE_FILL_MATCH = zoneMatch(PALETTE.zone, PALETTE.silhouette);
const ZONE_EDGE_MATCH = zoneMatch(PALETTE.zoneEdge, PALETTE.inkMid);

export function createMap(container: HTMLElement | string): maplibregl.Map {
  const map = new maplibregl.Map({
    container,
    style: {
      version: 8,
      // No external tiles/basemap — sources are added below. Canvas
      // stays transparent where nothing is drawn, so the parchment/fog
      // CSS layer behind it reads as "ocean".
      sources: {},
      layers: []
    },
    center: ARCHIPELAGO_CENTER,
    zoom: CAMERA_MIN_ZOOM,
    minZoom: CAMERA_MIN_ZOOM,
    maxZoom: CAMERA_MAX_ZOOM,
    // No maxBounds here — it hard-blocks panning outright. Elastic
    // bounds below let a drag pull past the edge with rubber-band
    // resistance, then ease back on release.
    // Islands now span most of the lon range at planetary scale —
    // without this, the world would repeat sideways at low zoom.
    renderWorldCopies: false,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false
  });

  enableElasticBounds(map, { bounds: ARCHIPELAGO_BOUNDS });

  map.on("load", () => {
    void loadStaticLayers(map);
  });

  return map;
}

export function getWorldCameraPose(map: maplibregl.Map): { center: [number, number]; zoom: number } {
  const camera = map.cameraForBounds(ARCHIPELAGO_BOUNDS, {
    padding: 24,
    maxZoom: BANDS.world.minzoom
  });
  if (!camera || camera.center === undefined || camera.zoom === undefined) {
    return { center: ARCHIPELAGO_CENTER, zoom: CAMERA_MIN_ZOOM };
  }
  const center = maplibregl.LngLat.convert(camera.center);
  return {
    center: [center.lng, center.lat],
    zoom: camera.zoom
  };
}

async function loadStaticLayers(map: maplibregl.Map): Promise<void> {
  const [islands, settlements, districts] = await Promise.all([
    fetchIslands(),
    fetchSettlements(),
    fetchGeoJSON<DistrictProps>("/geo/districts_gate.geojson")
  ]);

  map.addSource("islands", { type: "geojson", data: islands });
  map.addSource("settlements", { type: "geojson", data: settlements });
  map.addSource("districts-gate", { type: "geojson", data: districts });
  map.addSource("cradle-hillshade", {
    type: "image",
    url: "/geo/cradle_hillshade.png",
    coordinates: CRADLE_HILLSHADE_COORDS
  });

  const archipelagoBand = BANDS.archipelago;
  const islandBand = BANDS.island;
  const cityBand = BANDS.city;

  // Island fills: silhouette-only below the archipelago band (World —
  // "a chart... maximum Static"), zone colors once it becomes a
  // political map (Archipelago+, per Design §4.3).
  map.addLayer({
    id: "islands-fill",
    type: "fill",
    source: "islands",
    paint: {
      "fill-color": ["step", ["zoom"], PALETTE.silhouette, archipelagoBand.fadeInStart, ZONE_FILL_MATCH],
      "fill-opacity": ["step", ["zoom"], 0.45, archipelagoBand.fadeInStart, 0.82]
    }
  });

  // A2.2 pooled-edge treatment: an inner ink-wash shadow tracing the
  // same boundary, offset inward, blurred — approximates a watercolor
  // edge-darkening without a real turbulence fill (canvas layers can't
  // consume Design's SVG filters directly; see docs/export-pipeline.md
  // note under "visual system translation").
  map.addLayer({
    id: "islands-pooled-edge",
    type: "line",
    source: "islands",
    minzoom: archipelagoBand.fadeInStart,
    paint: {
      "line-color": ZONE_EDGE_MATCH,
      "line-width": 10,
      "line-blur": 10,
      "line-offset": -5,
      "line-opacity": ["interpolate", ["linear"], ["zoom"], archipelagoBand.fadeInStart, 0, archipelagoBand.minzoom, 0.35]
    }
  });

  // Feathered fog edge (tether halo): island dissolving INTO the fog
  // color, not glowing — per Design §4.1. Blur/width scale with
  // (1 - tether_integrity); still static defaults (tether dynamics are
  // M3), but the property is live and plumbed.
  map.addLayer({
    id: "islands-fog-edge",
    type: "line",
    source: "islands",
    paint: {
      "line-color": PALETTE.parchment,
      "line-opacity": ["interpolate", ["linear"], ["-", 1, ["get", "tether_integrity"]], 0, 0.45, 0.8, 0.7],
      "line-width": ["interpolate", ["linear"], ["-", 1, ["get", "tether_integrity"]], 0, 6, 0.8, 26],
      "line-blur": ["interpolate", ["linear"], ["-", 1, ["get", "tether_integrity"]], 0, 4, 0.8, 20]
    }
  });

  // Crisp ink rim — the "hand-drawn linework" edge. Real QGIS coastline
  // geometry will read as organic; placeholder squares stay square
  // until real data lands (per Design §4.1, no synthetic rim-roughening).
  map.addLayer({
    id: "islands-outline",
    type: "line",
    source: "islands",
    minzoom: archipelagoBand.fadeInStart,
    paint: {
      "line-color": PALETTE.ink,
      "line-width": 0.8,
      "line-opacity": bandOpacityStops(archipelagoBand) as unknown as maplibregl.ExpressionSpecification
    }
  });

  // Hillshade (The Cradle) — ink-wash relief, not a bright DEM block.
  // MapLibre raster paint has no true multiply-blend prop (that's a
  // canvas-level compositing mode, and the whole map shares one canvas),
  // so this approximates multiply via low opacity + darkened tone.
  // If a real QGIS export still reads too bright/saturated, pre-multiply
  // the exported PNG against the Imperial fill tone at export time
  // instead — see docs/export-pipeline.md.
  map.addLayer({
    id: "hillshade-cradle",
    type: "raster",
    source: "cradle-hillshade",
    minzoom: islandBand.fadeInStart,
    paint: {
      // Fades in across the Island band and stays fully in through City
      // (unlike other Island-band layers, hillshade shouldn't fade back out).
      "raster-opacity": ["interpolate", ["linear"], ["zoom"], islandBand.fadeInStart, 0, islandBand.minzoom, 0.35],
      "raster-contrast": 0.35,
      "raster-saturation": -0.6,
      "raster-brightness-max": 0.72,
      "raster-brightness-min": 0.05,
      "raster-fade-duration": 300
    }
  });

  // Districts (The Gate) — city band only.
  map.addLayer({
    id: "districts-gate-fill",
    type: "fill",
    source: "districts-gate",
    minzoom: cityBand.fadeInStart,
    paint: {
      "fill-color": PALETTE.ember,
      "fill-opacity": ["interpolate", ["linear"], ["zoom"], cityBand.fadeInStart, 0, cityBand.minzoom, 0.18]
    }
  });
  map.addLayer({
    id: "districts-gate-outline",
    type: "line",
    source: "districts-gate",
    minzoom: cityBand.fadeInStart,
    paint: {
      "line-color": PALETTE.ember,
      "line-width": 1,
      "line-opacity": ["interpolate", ["linear"], ["zoom"], cityBand.fadeInStart, 0, cityBand.minzoom, 0.9]
    }
  });

  // Settlements, by type — majors readable from Archipelago band, the
  // rest from Island band onward.
  map.addLayer({
    id: "settlements-major",
    type: "circle",
    source: "settlements",
    filter: ["==", ["get", "type"], "major"],
    minzoom: archipelagoBand.fadeInStart,
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 3, 10, 6],
      "circle-color": PALETTE.ink,
      "circle-stroke-color": PALETTE.parchment,
      "circle-stroke-width": 1,
      "circle-opacity": bandOpacityStops(archipelagoBand) as unknown as maplibregl.ExpressionSpecification
    }
  });
  map.addLayer({
    id: "settlements-institutional",
    type: "circle",
    source: "settlements",
    filter: ["==", ["get", "type"], "institutional"],
    minzoom: islandBand.fadeInStart,
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 2.5, 12, 5],
      "circle-color": PALETTE.inkMid,
      "circle-stroke-color": PALETTE.parchment,
      "circle-stroke-width": 1,
      "circle-opacity": bandOpacityStops(islandBand) as unknown as maplibregl.ExpressionSpecification
    }
  });
  map.addLayer({
    id: "settlements-minor",
    type: "circle",
    source: "settlements",
    filter: ["==", ["get", "type"], "minor"],
    minzoom: islandBand.fadeInStart,
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 2, 12, 4],
      "circle-color": PALETTE.inkFaint,
      "circle-stroke-color": PALETTE.parchment,
      "circle-stroke-width": 0.6,
      "circle-opacity": bandOpacityStops(islandBand) as unknown as maplibregl.ExpressionSpecification
    }
  });
}
