/**
 * B2 generation script (addendum §1.3): resolves each agent's routine
 * into a day's worth of keyframed positions — one pathfinding/RNG pass
 * at generation time, so the client only ever interpolates. Run with
 * `npm run bake`. Deterministic: same inputs + same date always
 * produce the same output (seed = hash(agent_id + date + purpose)),
 * so regenerating doesn't shuffle anyone's day.
 *
 * Bakes a rolling window of days (see WINDOW_DAYS_BEFORE/AFTER) into
 * `public/timeline_current.json`'s `agentTimelines` field. Re-run
 * periodically (this stands in for the nightly director-pass job).
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveWaypointGraph } from "../src/lib/waypointGraph.ts";
import type { WaypointGraph, WaypointGraphSource } from "../src/lib/waypointGraph.ts";
import { worldTime } from "../src/lib/worldClock.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "..", "public");

const WINDOW_DAYS_BEFORE = 1;
const WINDOW_DAYS_AFTER = 5;

interface AgentHome {
  island: string;
  settlement: string;
  locale: string;
}

interface Agent {
  id: string;
  name: string | null;
  unnamed: boolean;
  descriptor?: string;
  tier: 1 | 2 | 3;
  occupation: string;
  home: AgentHome;
  tells: string[];
}

interface RoutineEntry {
  day: string;
  t: string;
  do: string;
  at: string;
  copresent?: string[];
  state?: "idle" | "moving";
}

interface RoutineJitter {
  time: string;
  skip_chance: number;
  variant_pool: string[];
}

interface RoutineDocument {
  agent: string;
  week: RoutineEntry[];
  jitter: RoutineJitter;
}

interface MovingSegment {
  state: "moving";
  from_t: string;
  to_t: string;
  from: [number, number];
  to: [number, number];
  path: [number, number][];
  tell?: string;
}

interface IdleSegment {
  state: "idle";
  from_t: string;
  to_t: string;
  at: [number, number];
  location: string;
  tell?: string;
  with?: string[];
}

type AgentSegment = MovingSegment | IdleSegment;

interface AgentTimeline {
  agent_id: string;
  day: string; // YYYY-MM-DD
  segments: AgentSegment[];
}

// ---- deterministic PRNG -----------------------------------------------

function hashStr(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededFloat(seedStr: string): number {
  return mulberry32(hashStr(seedStr))();
}

// ---- time helpers ------------------------------------------------------

const NAMED_TIMES: Record<string, number> = {
  morning: 8 * 60,
  midday: 12 * 60,
  noon: 12 * 60,
  evening: 19 * 60,
  night: 21 * 60
};

function parseTimeToMinutes(t: string): number {
  if (t in NAMED_TIMES) return NAMED_TIMES[t];
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) throw new Error(`unparseable time "${t}"`);
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

function isoWeekdayTag(date: Date): string {
  const jsDay = date.getUTCDay(); // 0=Sun..6=Sat
  const iso = jsDay === 0 ? 7 : jsDay;
  return `d${iso}`;
}

function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function atMinutes(date: Date, minutes: number): Date {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  d.setUTCMinutes(minutes);
  return d;
}

// ---- geometry ------------------------------------------------------------

function dist(a: [number, number], b: [number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function pathLength(coords: [number, number][]): number {
  let total = 0;
  for (let i = 1; i < coords.length; i++) total += dist(coords[i - 1], coords[i]);
  return total;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

// ---- routine resolution ----------------------------------------------------

interface ResolvedStop {
  time: Date;
  locationKey: string;
  waypointId: string;
  do: string;
  withAgent?: string[];
}

function resolveDayStops(
  agent: Agent,
  routine: RoutineDocument,
  graph: WaypointGraph,
  date: Date
): ResolvedStop[] {
  const weekdayTag = isoWeekdayTag(date);
  const dkey = dateKey(date);
  const candidates = routine.week.filter((e) => e.day === "*" || e.day === weekdayTag);
  if (candidates.length === 0) return []; // no scheduled stops today — agent stays home/idle all day.

  const jitterMinutesMatch = /(\d+)/.exec(routine.jitter.time);
  const jitterMinutes = jitterMinutesMatch ? parseInt(jitterMinutesMatch[1], 10) : 0;

  const kept = candidates.filter((entry, i) => {
    const roll = seededFloat(`${agent.id}|${dkey}|skip|${i}|${entry.t}`);
    // Never skip down to zero stops for the day.
    if (candidates.length <= 1) return true;
    return roll >= routine.jitter.skip_chance;
  });

  const withTime = kept.length > 0 ? kept : [candidates[0]];

  const stops: ResolvedStop[] = withTime.map((entry, i) => {
    const baseMinutes = parseTimeToMinutes(entry.t);
    const jitterRoll = seededFloat(`${agent.id}|${dkey}|jitter|${i}|${entry.t}`);
    const offset = Math.round((jitterRoll * 2 - 1) * jitterMinutes);
    const minutes = clamp(baseMinutes + offset, 0, 23 * 60 + 59);
    const waypointId = graph.locations[entry.at];
    if (!waypointId) {
      throw new Error(`routine ${agent.id} references unknown location "${entry.at}"`);
    }
    return {
      time: atMinutes(date, minutes),
      locationKey: entry.at,
      waypointId,
      do: entry.do,
      withAgent: entry.copresent
    };
  });

  stops.sort((a, b) => a.time.getTime() - b.time.getTime());
  return stops;
}

function chooseRoute(graph: WaypointGraph, fromWp: string, toWp: string, seedKey: string): [number, number][] {
  const directKey = `${fromWp}|${toWp}`;
  const reverseKey = `${toWp}|${fromWp}`;
  let variants = graph.routes[directKey];
  let reversed = false;
  if (!variants) {
    variants = graph.routes[reverseKey];
    reversed = true;
  }
  if (!variants || variants.length === 0) {
    // No authored route for this pair — fall back to a direct hop.
    return [graph.waypoints[fromWp], graph.waypoints[toWp]];
  }
  const idx = Math.floor(seededFloat(seedKey) * variants.length) % variants.length;
  const chosen = variants[idx];
  const ids = reversed ? [...chosen].reverse() : chosen;
  return ids.map((id) => graph.waypoints[id]);
}

function bakeAgentDay(agent: Agent, routine: RoutineDocument, graph: WaypointGraph, date: Date): AgentTimeline {
  const stops = resolveDayStops(agent, routine, graph, date);
  const homeDistrict = `${agent.home.settlement}/${agent.home.locale}`;
  const homeWp = graph.locations[homeDistrict] ?? Object.values(graph.locations)[0];
  const homeCoord = graph.waypoints[homeWp];

  type Event = { time: Date; waypointId: string; locationKey: string; do?: string; withAgent?: string[] };

  const dayStart = atMinutes(date, 0);
  const dayEnd = atMinutes(date, 23 * 60 + 59);

  const events: Event[] = [
    { time: dayStart, waypointId: homeWp, locationKey: homeDistrict },
    ...stops.map((s) => ({
      time: s.time,
      waypointId: s.waypointId,
      locationKey: s.locationKey,
      do: s.do,
      withAgent: s.withAgent
    })),
    { time: dayEnd, waypointId: stops.length > 0 ? stops[stops.length - 1].waypointId : homeWp, locationKey: stops.length > 0 ? stops[stops.length - 1].locationKey : homeDistrict }
  ];

  const segments: AgentSegment[] = [];

  for (let i = 0; i < events.length - 1; i++) {
    const a = events[i];
    const b = events[i + 1];
    if (b.time.getTime() <= a.time.getTime()) continue;

    if (a.waypointId === b.waypointId) {
      segments.push({
        state: "idle",
        from_t: a.time.toISOString(),
        to_t: b.time.toISOString(),
        at: graph.waypoints[a.waypointId] ?? homeCoord,
        location: a.locationKey,
        tell: a.do,
        with: a.withAgent
      });
      continue;
    }

    const seedKey = `${agent.id}|${dateKey(date)}|route|${a.waypointId}|${b.waypointId}`;
    const routePath = chooseRoute(graph, a.waypointId, b.waypointId, seedKey);
    const distance = pathLength(routePath);
    const durationMin = clamp(distance * 4000, 8, 35);
    let moveStart = new Date(b.time.getTime() - durationMin * 60_000);
    if (moveStart.getTime() < a.time.getTime()) moveStart = new Date(a.time.getTime());

    if (moveStart.getTime() > a.time.getTime()) {
      segments.push({
        state: "idle",
        from_t: a.time.toISOString(),
        to_t: moveStart.toISOString(),
        at: graph.waypoints[a.waypointId] ?? homeCoord,
        location: a.locationKey,
        tell: a.do
      });
    }

    segments.push({
      state: "moving",
      from_t: moveStart.toISOString(),
      to_t: b.time.toISOString(),
      from: graph.waypoints[a.waypointId],
      to: graph.waypoints[b.waypointId],
      path: routePath,
      tell: b.do ? `→ ${b.do}` : undefined
    });
  }

  return { agent_id: agent.id, day: dateKey(date), segments };
}

// ---- R4: dissonance shimmer collision scores -----------------------------

interface CollisionScore {
  district: string;
  score: number;
  at: string;
}

/**
 * Placeholder scoring (addendum §4.2: "the bake script emits
 * placeholder scores for now" — real scoring is the director pass,
 * M2+). This is a genuine signal, not noise: for each location, count
 * how many DIFFERENT agents have overlapping idle windows there on a
 * given day — that's an actual collision surface our routines create
 * (the brothers at the Veil, etc), just scored with a simple heuristic
 * instead of a real director pass.
 */
function computeCollisionScores(agentTimelines: AgentTimeline[], date: Date): CollisionScore[] {
  const dkey = dateKey(date);
  const byLocation = new Map<string, { agent: string; from: number; to: number }[]>();

  for (const at of agentTimelines) {
    if (at.day !== dkey) continue;
    for (const seg of at.segments) {
      if (seg.state !== "idle") continue;
      const arr = byLocation.get(seg.location) ?? [];
      arr.push({ agent: at.agent_id, from: new Date(seg.from_t).getTime(), to: new Date(seg.to_t).getTime() });
      byLocation.set(seg.location, arr);
    }
  }

  const scores: CollisionScore[] = [];
  for (const [location, segs] of byLocation) {
    let overlapCount = 0;
    let earliestStart: number | null = null;
    for (let i = 0; i < segs.length; i++) {
      for (let j = i + 1; j < segs.length; j++) {
        if (segs[i].agent === segs[j].agent) continue;
        const overlapStart = Math.max(segs[i].from, segs[j].from);
        const overlapEnd = Math.min(segs[i].to, segs[j].to);
        if (overlapEnd > overlapStart) {
          overlapCount++;
          if (earliestStart === null || overlapStart < earliestStart) earliestStart = overlapStart;
        }
      }
    }
    if (overlapCount > 0 && earliestStart !== null) {
      scores.push({ district: location, score: clamp(overlapCount / 3, 0, 1), at: new Date(earliestStart).toISOString() });
    }
  }
  return scores;
}

// ---- main ----------------------------------------------------------------

async function main() {
  const agentsRaw = JSON.parse(await readFile(path.join(PUBLIC_DIR, "agents.json"), "utf8")) as { agents: Agent[] };
  const agents = agentsRaw.agents;

  const settlementsRaw = JSON.parse(
    await readFile(path.join(PUBLIC_DIR, "geo", "settlements.geojson"), "utf8")
  ) as GeoJSON.FeatureCollection<GeoJSON.Point, { name: string }>;
  const settlementPoints = settlementsRaw.features.map((f) => ({
    name: f.properties.name,
    coords: f.geometry.coordinates as [number, number]
  }));

  const graphCache = new Map<string, WaypointGraph>();
  const routineCache = new Map<string, RoutineDocument>();

  for (const agent of agents) {
    const district = agent.home.island;
    if (!graphCache.has(district)) {
      const source = JSON.parse(
        await readFile(path.join(PUBLIC_DIR, "geo", `paths_${district}.json`), "utf8")
      ) as WaypointGraphSource;
      graphCache.set(district, resolveWaypointGraph(source, settlementPoints));
    }
    try {
      const routine = JSON.parse(
        await readFile(path.join(PUBLIC_DIR, "routines", `${agent.id}.json`), "utf8")
      ) as RoutineDocument;
      routineCache.set(agent.id, routine);
    } catch {
      // Tier 1 crew use context routines (at_sea/in_port) or the authored
      // spine, not weekly routines — nothing to bake for them here.
      console.log(`[bake-timeline] no weekly routine for ${agent.id} — skipping (context/authored agent)`);
    }
  }

  // In-world "now" (Round 6): agentTimelines are keyed by in-world calendar
  // date, same as the authored spine and sceneBubble.ts/shimmer.ts's clocks —
  // baking off raw real time would desync the routine-baked cast from D1/D2.
  const now = worldTime(new Date()).date;
  const agentTimelines: AgentTimeline[] = [];
  const collisions: CollisionScore[] = [];

  for (let offset = -WINDOW_DAYS_BEFORE; offset <= WINDOW_DAYS_AFTER; offset++) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset));
    const dayTimelines: AgentTimeline[] = [];
    for (const agent of agents) {
      const routine = routineCache.get(agent.id);
      if (!routine) continue;
      const district = agent.home.island;
      const graph = graphCache.get(district)!;
      dayTimelines.push(bakeAgentDay(agent, routine, graph, date));
    }
    agentTimelines.push(...dayTimelines);
    collisions.push(...computeCollisionScores(dayTimelines, date));
  }

  const timelinePath = path.join(PUBLIC_DIR, "timeline_current.json");
  const existing = JSON.parse(await readFile(timelinePath, "utf8"));
  const updated = {
    ...existing,
    generatedAt: new Date().toISOString(),
    agentTimelines,
    collisions
  };
  await writeFile(timelinePath, JSON.stringify(updated, null, 2) + "\n", "utf8");

  console.log(
    `[bake-timeline] baked ${agentTimelines.length} agent-days (${routineCache.size} routine-driven agents × ${
      WINDOW_DAYS_BEFORE + WINDOW_DAYS_AFTER + 1
    } days), ${collisions.length} collision score(s) into ${path.relative(process.cwd(), timelinePath)}`
  );
}

main().catch((err) => {
  console.error("[bake-timeline] failed:", err);
  process.exitCode = 1;
});
