import maplibregl from "maplibre-gl";

export interface ElasticBoundsOptions {
  bounds: maplibregl.LngLatBoundsLike;
  /** Max overscroll as a fraction of the smaller viewport dimension. */
  overscrollFraction?: number;
  /** Snap-back animation duration, ms. */
  snapDuration?: number;
}

/**
 * Lets the user drag past the camera's soft bounds into open fog, with
 * iOS-style rubber-band resistance, then eases back within bounds the
 * moment the drag is released. Used instead of MapLibre's own
 * `maxBounds` (which hard-blocks panning outright) so the archipelago
 * edge feels like a soft limit rather than a wall.
 */
export function enableElasticBounds(map: maplibregl.Map, options: ElasticBoundsOptions): void {
  const bounds = maplibregl.LngLatBounds.convert(options.bounds);
  const overscrollFraction = options.overscrollFraction ?? 0.35;
  const snapDuration = options.snapDuration ?? 550;

  let maxOverLng = 0;
  let maxOverLat = 0;

  map.on("dragstart", () => {
    const max = computeMaxOverscroll(map, overscrollFraction);
    maxOverLng = max.lng;
    maxOverLat = max.lat;
  });

  map.on("drag", () => {
    const center = map.getCenter();
    const clamped = elasticClamp(center.lng, center.lat, bounds, maxOverLng, maxOverLat);
    if (clamped.lng !== center.lng || clamped.lat !== center.lat) {
      map.setCenter(clamped);
    }
  });

  map.on("dragend", () => {
    const center = map.getCenter();
    const clamped = hardClamp(center.lng, center.lat, bounds);
    if (clamped.lng !== center.lng || clamped.lat !== center.lat) {
      map.easeTo({ center: clamped, duration: snapDuration, easing: easeOutCubic });
    }
  });
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function computeMaxOverscroll(map: maplibregl.Map, fraction: number): { lng: number; lat: number } {
  const center = map.getCenter();
  const centerPx = map.project(center);
  const container = map.getContainer();
  const px = Math.min(container.clientWidth, container.clientHeight) * fraction;
  const lngAt = map.unproject([centerPx.x + px, centerPx.y]);
  const latAt = map.unproject([centerPx.x, centerPx.y + px]);
  return {
    lng: Math.abs(lngAt.lng - center.lng),
    lat: Math.abs(latAt.lat - center.lat)
  };
}

/** iOS-style rubber-band: asymptotically approaches `dim`, never exceeds it. */
function rubberBand(overshoot: number, dim: number): number {
  if (dim <= 0) return 0;
  return dim * (1 - 1 / (overshoot / dim + 1));
}

function elasticClamp(
  lng: number,
  lat: number,
  bounds: maplibregl.LngLatBounds,
  maxOverLng: number,
  maxOverLat: number
): { lng: number; lat: number } {
  let clampedLng = lng;
  let clampedLat = lat;

  if (lng > bounds.getEast()) {
    clampedLng = bounds.getEast() + rubberBand(lng - bounds.getEast(), maxOverLng);
  } else if (lng < bounds.getWest()) {
    clampedLng = bounds.getWest() - rubberBand(bounds.getWest() - lng, maxOverLng);
  }

  if (lat > bounds.getNorth()) {
    clampedLat = bounds.getNorth() + rubberBand(lat - bounds.getNorth(), maxOverLat);
  } else if (lat < bounds.getSouth()) {
    clampedLat = bounds.getSouth() - rubberBand(bounds.getSouth() - lat, maxOverLat);
  }

  return { lng: clampedLng, lat: clampedLat };
}

function hardClamp(lng: number, lat: number, bounds: maplibregl.LngLatBounds): { lng: number; lat: number } {
  return {
    lng: Math.min(Math.max(lng, bounds.getWest()), bounds.getEast()),
    lat: Math.min(Math.max(lat, bounds.getSouth()), bounds.getNorth())
  };
}
