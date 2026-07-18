import maplibregl from "maplibre-gl";
import type { GhostOverlayEvent, Timeline } from "./timeline";
import { resolveDistrictLocation } from "./districtLocations";
import { worldTime } from "./worldClock";

/**
 * Round 6: Ghost-Narrative overlay — canon: Ghost content renders
 * WARMER, never colder, which is what visually distinguishes it from
 * the cold-toned dissonance shimmer (shimmer.ts). Unlike the shimmer's
 * lookahead pulse, a ghost overlay is a literal one-time event: it
 * shows only for the [from, until) window baked from the authored
 * timeline's "overlay" blocks (the Section Seven flicker, the Section
 * Twelve flood), at the event's own baked intensity.
 */

const TICK_MS = 1000;

interface GhostRuntime {
  event: GhostOverlayEvent;
  coords: [number, number];
  marker: maplibregl.Marker;
  el: HTMLDivElement;
}

export async function mountGhostOverlays(map: maplibregl.Map, timeline: Timeline): Promise<void> {
  if (timeline.ghostOverlays.length === 0) return;

  const runtimes: GhostRuntime[] = [];
  for (const event of timeline.ghostOverlays) {
    const coords = await resolveDistrictLocation(event.district);
    if (!coords) {
      console.warn(`[ghostOverlay] could not resolve district "${event.district}" for event "${event.id}"`);
      continue;
    }
    // MapLibre overwrites the Marker element's own opacity every render
    // tick (occlusion fading) — same fix as agents.ts/shimmer.ts's
    // wrapper pattern: toggle an inner element instead of the one the
    // Marker manages.
    const wrapper = document.createElement("div");
    const el = document.createElement("div");
    el.className = "ghost-overlay";
    el.style.opacity = "0";
    wrapper.appendChild(el);
    const marker = new maplibregl.Marker({ element: wrapper, anchor: "center" }).setLngLat(coords).addTo(map);
    runtimes.push({ event, coords, marker, el });
  }

  function tick(): void {
    const now = worldTime(new Date()).date.getTime();
    for (const rt of runtimes) {
      const from = new Date(rt.event.from).getTime();
      const until = new Date(rt.event.until).getTime();
      const active = now >= from && now < until;
      rt.el.style.opacity = active ? String(rt.event.intensity) : "0";
    }
  }

  tick();
  setInterval(tick, TICK_MS);
}
