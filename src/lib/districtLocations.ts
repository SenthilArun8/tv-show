import { fetchSettlements } from "./geo";
import { fetchWaypointGraph } from "./agentData";

/**
 * Shared district/location coordinate resolver for M2 fixture
 * renderers (scene bubbles, rumor marks, dissonance shimmer) — all of
 * them anchor to the same `"<district>/<location>"` keys routines
 * already use (e.g. "cradle/harbourfront"). Resolves through the same
 * settlement-derived waypoint graph as agent movement, so there's one
 * source of truth for "where is this place" across the app.
 */

let cache: Map<string, [number, number]> | null = null;

async function buildCache(): Promise<Map<string, [number, number]>> {
  const map = new Map<string, [number, number]>();

  // Add an island's name here once it has a waypoint graph
  // (public/geo/paths_<island>.json) — Round 6 added "saltwatch"
  // alongside "cradle" for the authored spine's D2 (Saltwatch) scenes.
  const districts = ["cradle", "saltwatch"];
  for (const district of districts) {
    try {
      const graph = await fetchWaypointGraph(district);
      for (const [locationKey, waypointId] of Object.entries(graph.locations)) {
        const coords = graph.waypoints[waypointId];
        if (coords) map.set(locationKey, coords);
      }
    } catch (err) {
      console.warn(`[districtLocations] no waypoint graph for "${district}"`, err);
    }
  }

  // Also expose settlements directly by name (lowercase, spaces→underscore,
  // e.g. "The Gate" → "the_gate") as a fallback for fixtures that reference
  // a settlement rather than an invented sub-location.
  const settlements = await fetchSettlements();
  for (const f of settlements.features) {
    if (!f.properties || f.geometry.type !== "Point") continue;
    const key = f.properties.name.trim().toLowerCase().replace(/\s+/g, "_");
    if (!map.has(key)) map.set(key, f.geometry.coordinates as [number, number]);
  }

  return map;
}

export async function resolveDistrictLocation(id: string): Promise<[number, number] | null> {
  if (!cache) cache = await buildCache();
  return cache.get(id) ?? cache.get(id.toLowerCase()) ?? null;
}

export async function preloadDistrictLocations(): Promise<void> {
  if (!cache) cache = await buildCache();
}
