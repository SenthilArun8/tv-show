import maplibregl from "maplibre-gl";
import type { CollisionScore, Timeline } from "./timeline";
import { resolveDistrictLocation } from "./districtLocations";
import { worldTime } from "./worldClock";

/**
 * R4 / addendum §4.2: dissonance shimmer — districts with a scheduled
 * high-score collision within the next ~6-12h render a faint
 * rising-dissonance shimmer. Deliberately ambiguous (no countdown, no
 * marker of what/when); below a score threshold, nothing shows. Scores
 * are baked placeholders (scripts/bake-timeline.ts) until the director
 * pass does real scoring. This is a map-canvas-level atmospheric
 * effect — it stays UNDER the paper grain like other map marks (not a
 * "card"), unlike tell/thought/scene cards.
 */

const LOOKAHEAD_MS = 12 * 3_600_000; // upcoming window: up to 12h out
const SCORE_THRESHOLD = 0.2; // below this, invisible
const TICK_MS = 5000;

interface ShimmerRuntime {
  collision: CollisionScore;
  coords: [number, number];
  marker: maplibregl.Marker;
  el: HTMLDivElement;
}

export async function mountShimmer(map: maplibregl.Map, timeline: Timeline): Promise<void> {
  if (timeline.collisions.length === 0) return;

  const runtimes: ShimmerRuntime[] = [];
  for (const collision of timeline.collisions) {
    const coords = await resolveDistrictLocation(collision.district);
    if (!coords) continue;

    const el = document.createElement("div");
    el.className = "dissonance-shimmer";
    el.style.opacity = "0";
    const marker = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat(coords).addTo(map);
    runtimes.push({ collision, coords, marker, el });
  }

  function tick(): void {
    const now = worldTime(new Date()).date.getTime();
    for (const rt of runtimes) {
      const at = new Date(rt.collision.at).getTime();
      const withinWindow = at > now && at - now <= LOOKAHEAD_MS;
      const intensity = withinWindow ? rt.collision.score : 0;
      if (intensity >= SCORE_THRESHOLD) {
        rt.el.style.opacity = String(intensity);
      } else {
        rt.el.style.opacity = "0";
      }
    }
  }

  tick();
  setInterval(tick, TICK_MS);
}
