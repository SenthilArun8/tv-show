/**
 * Round 3: waypoint graphs derive their coordinates from
 * settlements.geojson by name wherever possible, so a future geography
 * update (settlements move, get re-exported) doesn't require manually
 * re-fitting every waypoint's lon/lat by hand — only truly invented
 * sub-locations (a district with no real settlement point yet, a
 * route-shaping midpoint) carry a literal `coords` value.
 *
 * Pure logic, no fetch — importable from both the browser bundle
 * (src/lib/agentData.ts) and the Node bake script (scripts/bake-timeline.ts).
 */

export interface WaypointDef {
  /** Resolve directly to this settlement's point (exact name match). */
  settlement?: string;
  /** Resolve to this settlement's point plus `offset` — for invented sub-locations near a real place. */
  near_settlement?: string;
  offset?: [number, number];
  /** Fully hand-authored point (route-shaping midpoints, etc), or the fallback when settlement/near_settlement isn't in settlements.geojson yet. */
  coords?: [number, number];
  /** Round 6: this waypoint's `coords` are a hand-eyeballed stand-in (e.g. derived from the island polygon, no real settlement point yet) — Senthil refines in QGIS later. Documentation only: resolution already prefers settlement/near_settlement over `coords` whenever the name resolves, so adding the real settlement point later requires no code change here. */
  approximated?: boolean;
}

export interface WaypointGraphSource {
  district: string;
  waypoints: Record<string, WaypointDef>;
  locations: Record<string, string>;
  routes: Record<string, string[][]>;
}

export interface WaypointGraph {
  district: string;
  waypoints: Record<string, [number, number]>;
  locations: Record<string, string>;
  routes: Record<string, string[][]>;
}

export interface SettlementPoint {
  name: string;
  coords: [number, number];
}

export function resolveWaypointGraph(source: WaypointGraphSource, settlements: SettlementPoint[]): WaypointGraph {
  const byName = new Map(settlements.map((s) => [s.name.trim().toLowerCase(), s.coords]));
  const waypoints: Record<string, [number, number]> = {};

  for (const [id, def] of Object.entries(source.waypoints)) {
    // Settlement lookup wins whenever it resolves — this is what makes
    // `approximated: true` self-healing: the day Senthil's QGIS export
    // adds the real settlement point, this waypoint picks it up with
    // no code change, and only falls back to the hand-eyeballed
    // `coords` until then.
    const targetName = def.settlement ?? def.near_settlement;
    if (targetName) {
      const base = byName.get(targetName.trim().toLowerCase());
      if (base) {
        const [dx, dy] = def.offset ?? [0, 0];
        waypoints[id] = [base[0] + dx, base[1] + dy];
        continue;
      }
      if (!def.coords) {
        console.warn(`[waypointGraph] waypoint "${id}" references unknown settlement "${targetName}" and has no coords fallback`);
        continue;
      }
      // Fall through to the coords fallback below.
    }
    if (def.coords) {
      waypoints[id] = def.coords;
      continue;
    }
    console.warn(`[waypointGraph] waypoint "${id}" has neither a resolvable settlement nor coords — skipping`);
  }

  return { district: source.district, waypoints, locations: source.locations, routes: source.routes };
}
