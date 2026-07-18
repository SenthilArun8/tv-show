import maplibregl from "maplibre-gl";
import type { Timeline, VesselMarkerEvent } from "./timeline";
import { resolveDistrictLocation } from "./districtLocations";
import { worldTime } from "./worldClock";

/**
 * Round 6: scheduled non-agent map markers — the Saltwatch survey
 * vessel entering/leaving harbor. Not a person: no roster entry, no
 * dialog, no initials badge. Shows for exactly its [from, until)
 * window, same on/off mechanism as ghostOverlay.ts.
 */

const TICK_MS = 2000;

interface VesselRuntime {
  event: VesselMarkerEvent;
  coords: [number, number];
  marker: maplibregl.Marker;
  el: HTMLDivElement;
}

export async function mountVesselMarkers(map: maplibregl.Map, timeline: Timeline): Promise<void> {
  if (timeline.vesselMarkers.length === 0) return;

  const runtimes: VesselRuntime[] = [];
  for (const event of timeline.vesselMarkers) {
    const coords = await resolveDistrictLocation(event.district);
    if (!coords) {
      console.warn(`[vesselMarker] could not resolve district "${event.district}" for event "${event.id}"`);
      continue;
    }
    // MapLibre overwrites a Marker element's own opacity every render
    // tick — wrap so tick() controls an inner element instead (same
    // fix as agents.ts/ghostOverlay.ts).
    const wrapper = document.createElement("div");
    const el = document.createElement("div");
    el.className = "vessel-mark";
    el.title = "A survey vessel";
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
      rt.el.style.opacity = active ? "1" : "0";
      rt.el.style.pointerEvents = active ? "auto" : "none";
    }
  }

  tick();
  setInterval(tick, TICK_MS);
}
