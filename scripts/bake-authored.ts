/**
 * Round 6: bakes the authored S1 spine ("authored timeline s1.json")
 * into public/timeline_current.json — scenes, caption cues, the
 * Ghost-Narrative overlay events, the Saltwatch survey-vessel marker,
 * and explicit position keyframes for the Tier 1 crew across D1 and
 * D2. Tier 3 walk-ons (the elder, Sael, the dockhand, the survey
 * clerk) are scene-only per their own instruction — they never get a
 * roster entry, routine, or position; sceneBubble.ts resolves their
 * display names from a small local map (see WALK_ON_NAMES there).
 *
 * Unlike bake-timeline.ts (routine + jitter + RNG), this is authored
 * content: every time and location is exact from the script, so this
 * script places explicit segments rather than resolving a routine.
 * Fully deterministic — no RNG, no wall-clock-dependent branching — so
 * re-running it twice on the same source files always produces
 * byte-identical scenes/cues/overlays/vessel/crew output.
 *
 * Run with `npm run bake:authored` AFTER `npm run bake` (this merges
 * into the file the routine bake already wrote).
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveWaypointGraph } from "../src/lib/waypointGraph.ts";
import type { WaypointGraph, WaypointGraphSource } from "../src/lib/waypointGraph.ts";
import { inWorldTimeFor } from "../src/lib/worldClock.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT_DIR, "public");

interface ScriptBeat {
  t?: number;
  agent?: string;
  action?: string;
  line?: string;
}

interface MicroScene {
  id: string;
  beats: ScriptBeat[];
}

interface ScriptBlock {
  t: string;
  type: "cue" | "positions" | "overlay" | "scene";
  caption?: string;
  cue?: string;
  district?: string;
  move?: string;
  effect?: string;
  note?: string;
  id?: string;
  agents?: string[];
  beats?: ScriptBeat[];
  overlay?: string; // scn_d2_corner_weave: a subtle ghost-warmth effect co-timed with the scene, not a separate "overlay" block.
  micro_scene?: MicroScene;
  event?: string; // e.g. the survey vessel's harbor entry, on a "cue" block.
}

/** Beats without an explicit `t` (the D2 dockhand micro-scene) get evenly spaced synthetic times. */
function withBeatTimes(beats: ScriptBeat[]): Required<Pick<ScriptBeat, "t">>[] & ScriptBeat[] {
  if (beats.every((b) => typeof b.t === "number")) return beats as (Required<Pick<ScriptBeat, "t">>) & ScriptBeat[];
  return beats.map((b, i) => ({ ...b, t: b.t ?? i * 6 })) as (Required<Pick<ScriptBeat, "t">>) & ScriptBeat[];
}

function beatTell(b: ScriptBeat): string {
  if (b.action && b.line) return `${b.action} — "${b.line}"`;
  if (b.line) return `"${b.line}"`;
  return b.action ?? "";
}

function titleFromSceneId(id: string): string {
  return id
    .replace(/^scn_d\d+_/, "")
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function isoAt(dayLabel: string, hhmm: string, offsetSec = 0): string {
  return new Date(inWorldTimeFor(dayLabel, hhmm).getTime() + offsetSec * 1000).toISOString();
}

function dayDateKey(dayLabel: string): string {
  return inWorldTimeFor(dayLabel, "00:00").toISOString().slice(0, 10);
}

interface BakedScene {
  id: string;
  title: string;
  district: string;
  startWorldTime: string;
  endWorldTime: string;
  keyframes: never[];
  beats: { t: number; agent_id?: string; tell: string }[];
  event_id: string;
}

function bakeScene(day: string, b: ScriptBlock, idOverride?: string, districtOverride?: string): BakedScene {
  const beats = withBeatTimes(b.beats!);
  const lastT = beats.length > 0 ? beats[beats.length - 1].t : 0;
  const id = idOverride ?? b.id!;
  return {
    id,
    title: titleFromSceneId(id),
    district: districtOverride ?? b.district!,
    startWorldTime: isoAt(day, b.t),
    endWorldTime: isoAt(day, b.t, lastT + 8),
    keyframes: [],
    beats: beats.map((beat) => ({
      t: beat.t,
      agent_id: beat.agent,
      tell: beatTell(beat)
    })),
    event_id: id
  };
}

// ---- Tier 1 crew position bake (hand-authored, matches the script's blocking) ----

interface HandSegment {
  agent_id: string;
  state: "idle" | "moving";
  fromT: string;
  toT: string;
  atLocation?: string; // idle: location key
  fromLocation?: string; // moving: from location key
  toLocation?: string; // moving: to location key
  tell?: string;
  with?: string[];
}

function buildDay1Segments(): HandSegment[] {
  const day = "D1";
  return [
    // t1_elara + t1_owl: home wall -> section_seven (ghost flicker catches her there) -> back to the wall (Orin scene) -> section_twelve (flood + zen_cover scene) -> community_district -> outer_docks.
    { agent_id: "t1_elara", state: "idle", fromT: isoAt(day, "00:00"), toT: isoAt(day, "06:10"), atLocation: "the_gate/outer_district_wall", tell: "asleep before the route" },
    { agent_id: "t1_elara", state: "moving", fromT: isoAt(day, "06:10"), toT: isoAt(day, "06:45"), fromLocation: "the_gate/outer_district_wall", toLocation: "the_gate/section_seven", tell: "on her maintenance route, wall-touch pauses every few hundred meters" },
    { agent_id: "t1_elara", state: "moving", fromT: isoAt(day, "06:45"), toT: isoAt(day, "06:52"), fromLocation: "the_gate/section_seven", toLocation: "the_gate/outer_district_wall", tell: "→ back toward the wall" },
    { agent_id: "t1_elara", state: "idle", fromT: isoAt(day, "06:52"), toT: isoAt(day, "07:01", 30), atLocation: "the_gate/outer_district_wall", tell: "with Orin, at the wall", with: ["t2_orin_wall"] },
    { agent_id: "t1_elara", state: "moving", fromT: isoAt(day, "07:01", 30), toT: isoAt(day, "07:04"), fromLocation: "the_gate/outer_district_wall", toLocation: "the_gate/section_twelve", tell: "→ Section Twelve" },
    { agent_id: "t1_elara", state: "idle", fromT: isoAt(day, "07:04"), toT: isoAt(day, "07:30"), atLocation: "the_gate/section_twelve", tell: "with Zen, at Section Twelve", with: ["t1_zen"] },
    { agent_id: "t1_elara", state: "moving", fromT: isoAt(day, "07:30"), toT: isoAt(day, "07:40"), fromLocation: "the_gate/section_twelve", toLocation: "the_gate/community_district", tell: "walking the edge of the community district" },
    { agent_id: "t1_elara", state: "idle", fromT: isoAt(day, "07:40"), toT: isoAt(day, "07:40", 31), atLocation: "the_gate/community_district", tell: "with Zen, watching the morning singers", with: ["t1_zen"] },
    { agent_id: "t1_elara", state: "moving", fromT: isoAt(day, "07:40", 31), toT: isoAt(day, "08:10"), fromLocation: "the_gate/community_district", toLocation: "the_gate/outer_docks", tell: "→ the outer docks" },
    { agent_id: "t1_elara", state: "idle", fromT: isoAt(day, "08:10"), toT: isoAt(day, "23:59"), atLocation: "the_gate/outer_docks", tell: "gone by skiff, south-east, out of the harbor", with: ["t1_zen", "t1_kaelen"] },

    { agent_id: "t1_owl", state: "idle", fromT: isoAt(day, "00:00"), toT: isoAt(day, "06:10"), atLocation: "the_gate/outer_district_wall", tell: "on Elara's wrist" },
    { agent_id: "t1_owl", state: "moving", fromT: isoAt(day, "06:10"), toT: isoAt(day, "06:45"), fromLocation: "the_gate/outer_district_wall", toLocation: "the_gate/section_seven", tell: "on her wrist, along the route" },
    { agent_id: "t1_owl", state: "moving", fromT: isoAt(day, "06:45"), toT: isoAt(day, "06:52"), fromLocation: "the_gate/section_seven", toLocation: "the_gate/outer_district_wall", tell: "→ back toward the wall" },
    { agent_id: "t1_owl", state: "idle", fromT: isoAt(day, "06:52"), toT: isoAt(day, "07:00"), atLocation: "the_gate/outer_district_wall", tell: "on her wrist" },
    { agent_id: "t1_owl", state: "idle", fromT: isoAt(day, "07:00"), toT: isoAt(day, "07:01", 30), atLocation: "the_gate/outer_district_wall", tell: "lifts and circles overhead, silent" },
    { agent_id: "t1_owl", state: "moving", fromT: isoAt(day, "07:01", 30), toT: isoAt(day, "07:04"), fromLocation: "the_gate/outer_district_wall", toLocation: "the_gate/section_twelve", tell: "→ Section Twelve" },
    { agent_id: "t1_owl", state: "idle", fromT: isoAt(day, "07:04"), toT: isoAt(day, "07:30"), atLocation: "the_gate/section_twelve", tell: "back on her wrist" },
    { agent_id: "t1_owl", state: "moving", fromT: isoAt(day, "07:30"), toT: isoAt(day, "07:40"), fromLocation: "the_gate/section_twelve", toLocation: "the_gate/community_district", tell: "on her wrist, along the edge of the community district" },
    { agent_id: "t1_owl", state: "idle", fromT: isoAt(day, "07:40"), toT: isoAt(day, "07:40", 31), atLocation: "the_gate/community_district", tell: "on her wrist" },
    { agent_id: "t1_owl", state: "moving", fromT: isoAt(day, "07:40", 31), toT: isoAt(day, "08:10"), fromLocation: "the_gate/community_district", toLocation: "the_gate/outer_docks", tell: "→ the outer docks" },
    { agent_id: "t1_owl", state: "idle", fromT: isoAt(day, "08:10"), toT: isoAt(day, "08:55"), atLocation: "the_gate/outer_docks", tell: "watching the rigging" },
    { agent_id: "t1_owl", state: "idle", fromT: isoAt(day, "08:55"), toT: isoAt(day, "23:59"), atLocation: "the_gate/outer_docks", tell: "lifts from her wrist, glides ahead of the skiff toward the horizon" },

    // t1_zen: at Section Twelve from the start of the day (introduced there).
    { agent_id: "t1_zen", state: "idle", fromT: isoAt(day, "00:00"), toT: isoAt(day, "07:04"), atLocation: "the_gate/section_twelve", tell: "at Section Twelve" },
    { agent_id: "t1_zen", state: "idle", fromT: isoAt(day, "07:04"), toT: isoAt(day, "07:30"), atLocation: "the_gate/section_twelve", tell: "covering for a stranger, talking at the street", with: ["t1_elara"] },
    { agent_id: "t1_zen", state: "moving", fromT: isoAt(day, "07:30"), toT: isoAt(day, "07:40"), fromLocation: "the_gate/section_twelve", toLocation: "the_gate/community_district", tell: "walking the edge of the community district" },
    { agent_id: "t1_zen", state: "idle", fromT: isoAt(day, "07:40"), toT: isoAt(day, "07:40", 31), atLocation: "the_gate/community_district", tell: "watching the morning singers", with: ["t1_elara"] },
    { agent_id: "t1_zen", state: "moving", fromT: isoAt(day, "07:40", 31), toT: isoAt(day, "08:10"), fromLocation: "the_gate/community_district", toLocation: "the_gate/outer_docks", tell: "→ the outer docks" },
    { agent_id: "t1_zen", state: "idle", fromT: isoAt(day, "08:10"), toT: isoAt(day, "23:59"), atLocation: "the_gate/outer_docks", tell: "gone by skiff, south-east, out of the harbor", with: ["t1_elara", "t1_kaelen"] },

    // t1_kaelen: docked at the outer docks all morning.
    { agent_id: "t1_kaelen", state: "idle", fromT: isoAt(day, "00:00"), toT: isoAt(day, "08:10"), atLocation: "the_gate/outer_docks", tell: "finishing a dock negotiation" },
    { agent_id: "t1_kaelen", state: "idle", fromT: isoAt(day, "08:10"), toT: isoAt(day, "23:59"), atLocation: "the_gate/outer_docks", tell: "gone by skiff, south-east, out of the harbor", with: ["t1_elara", "t1_zen"] }
  ];
}

function buildDay2Segments(): HandSegment[] {
  const day = "D2";
  // Scene-bubble districts don't depend on agent marker position (sceneBubble.ts
  // anchors to scene.district independently) — so this sketch is a faithful but
  // coarser pass than D1's minute-by-minute blocking: dock (arrival) -> the
  // village interior (elder, nets, corner weave) -> dock (afternoon business,
  // the survey vessel, the Daughter signing on) -> open water (departure).
  return [
    { agent_id: "t1_elara", state: "idle", fromT: isoAt(day, "00:00"), toT: isoAt(day, "09:20"), atLocation: "open_water/off_saltwatch", tell: "asleep on deck, Saltwatch ahead" },
    { agent_id: "t1_elara", state: "moving", fromT: isoAt(day, "09:20"), toT: isoAt(day, "09:35"), fromLocation: "open_water/off_saltwatch", toLocation: "saltwatch/dock", tell: "→ Saltwatch, docking" },
    { agent_id: "t1_elara", state: "moving", fromT: isoAt(day, "09:35"), toT: isoAt(day, "10:00"), fromLocation: "saltwatch/dock", toLocation: "saltwatch/central_platform", tell: "walking up from the dock" },
    { agent_id: "t1_elara", state: "idle", fromT: isoAt(day, "10:00"), toT: isoAt(day, "11:00"), atLocation: "saltwatch/central_platform", tell: "talking with the elder about the permits" },
    { agent_id: "t1_elara", state: "moving", fromT: isoAt(day, "11:00"), toT: isoAt(day, "11:05"), fromLocation: "saltwatch/central_platform", toLocation: "saltwatch/storage_platform", tell: "→ the storage platform" },
    { agent_id: "t1_elara", state: "idle", fromT: isoAt(day, "11:05"), toT: isoAt(day, "12:10"), atLocation: "saltwatch/storage_platform", tell: "with the Daughter, at the nets" },
    { agent_id: "t1_elara", state: "moving", fromT: isoAt(day, "12:10"), toT: isoAt(day, "12:15"), fromLocation: "saltwatch/storage_platform", toLocation: "saltwatch/dock", tell: "→ the dock" },
    { agent_id: "t1_elara", state: "idle", fromT: isoAt(day, "12:15"), toT: isoAt(day, "14:25"), atLocation: "saltwatch/dock", tell: "around the boat, the survey vessel in the harbor now" },
    { agent_id: "t1_elara", state: "moving", fromT: isoAt(day, "14:25"), toT: isoAt(day, "14:40"), fromLocation: "saltwatch/dock", toLocation: "saltwatch/central_platform", tell: "→ the central platform" },
    { agent_id: "t1_elara", state: "idle", fromT: isoAt(day, "14:40"), toT: isoAt(day, "16:25"), atLocation: "saltwatch/central_platform", tell: "at the net array, the corner weave" },
    { agent_id: "t1_elara", state: "moving", fromT: isoAt(day, "16:25"), toT: isoAt(day, "16:40"), fromLocation: "saltwatch/central_platform", toLocation: "saltwatch/dock", tell: "→ the dock" },
    { agent_id: "t1_elara", state: "idle", fromT: isoAt(day, "16:40"), toT: isoAt(day, "17:55"), atLocation: "saltwatch/dock", tell: "the Daughter signing on" },
    { agent_id: "t1_elara", state: "moving", fromT: isoAt(day, "17:55"), toT: isoAt(day, "18:00"), fromLocation: "saltwatch/dock", toLocation: "open_water/off_saltwatch", tell: "→ open water" },
    { agent_id: "t1_elara", state: "idle", fromT: isoAt(day, "18:00"), toT: isoAt(day, "23:59"), atLocation: "open_water/off_saltwatch", tell: "gone, toward Stillwater", with: ["t1_zen", "t1_kaelen", "t1_daughter"] },

    { agent_id: "t1_owl", state: "idle", fromT: isoAt(day, "00:00"), toT: isoAt(day, "09:20"), atLocation: "open_water/off_saltwatch", tell: "on her wrist" },
    { agent_id: "t1_owl", state: "moving", fromT: isoAt(day, "09:20"), toT: isoAt(day, "09:35"), fromLocation: "open_water/off_saltwatch", toLocation: "saltwatch/dock", tell: "→ Saltwatch" },
    { agent_id: "t1_owl", state: "idle", fromT: isoAt(day, "09:35"), toT: isoAt(day, "17:55"), atLocation: "saltwatch/dock", tell: "watches the harbor, mostly" },
    { agent_id: "t1_owl", state: "moving", fromT: isoAt(day, "17:55"), toT: isoAt(day, "18:00"), fromLocation: "saltwatch/dock", toLocation: "open_water/off_saltwatch", tell: "→ open water" },
    { agent_id: "t1_owl", state: "idle", fromT: isoAt(day, "18:00"), toT: isoAt(day, "23:59"), atLocation: "open_water/off_saltwatch", tell: "aloft, silent, ahead of the skiff" },

    { agent_id: "t1_zen", state: "idle", fromT: isoAt(day, "00:00"), toT: isoAt(day, "09:20"), atLocation: "open_water/off_saltwatch", tell: "journal, weather permitting" },
    { agent_id: "t1_zen", state: "moving", fromT: isoAt(day, "09:20"), toT: isoAt(day, "09:35"), fromLocation: "open_water/off_saltwatch", toLocation: "saltwatch/dock", tell: "→ Saltwatch, docking" },
    { agent_id: "t1_zen", state: "idle", fromT: isoAt(day, "09:35"), toT: isoAt(day, "12:10"), atLocation: "saltwatch/dock", tell: "re-stowing the hold" },
    { agent_id: "t1_zen", state: "idle", fromT: isoAt(day, "12:10"), toT: isoAt(day, "15:05"), atLocation: "saltwatch/dock", tell: "closes the journal, listening" },
    { agent_id: "t1_zen", state: "moving", fromT: isoAt(day, "15:05"), toT: isoAt(day, "15:20"), fromLocation: "saltwatch/dock", toLocation: "saltwatch/central_platform", tell: "→ the central platform" },
    { agent_id: "t1_zen", state: "idle", fromT: isoAt(day, "15:20"), toT: isoAt(day, "16:25"), atLocation: "saltwatch/central_platform", tell: "with the Daughter, watching the gathering", with: ["t1_daughter"] },
    { agent_id: "t1_zen", state: "moving", fromT: isoAt(day, "16:25"), toT: isoAt(day, "16:40"), fromLocation: "saltwatch/central_platform", toLocation: "saltwatch/dock", tell: "→ the dock" },
    { agent_id: "t1_zen", state: "idle", fromT: isoAt(day, "16:40"), toT: isoAt(day, "17:55"), atLocation: "saltwatch/dock", tell: "the Daughter signing on" },
    { agent_id: "t1_zen", state: "moving", fromT: isoAt(day, "17:55"), toT: isoAt(day, "18:00"), fromLocation: "saltwatch/dock", toLocation: "open_water/off_saltwatch", tell: "→ open water" },
    { agent_id: "t1_zen", state: "idle", fromT: isoAt(day, "18:00"), toT: isoAt(day, "23:59"), atLocation: "open_water/off_saltwatch", tell: "gone, toward Stillwater", with: ["t1_elara", "t1_kaelen", "t1_daughter"] },

    { agent_id: "t1_kaelen", state: "idle", fromT: isoAt(day, "00:00"), toT: isoAt(day, "09:20"), atLocation: "open_water/off_saltwatch", tell: "night watch, most of it" },
    { agent_id: "t1_kaelen", state: "moving", fromT: isoAt(day, "09:20"), toT: isoAt(day, "09:35"), fromLocation: "open_water/off_saltwatch", toLocation: "saltwatch/dock", tell: "→ Saltwatch, docking" },
    { agent_id: "t1_kaelen", state: "idle", fromT: isoAt(day, "09:35"), toT: isoAt(day, "17:55"), atLocation: "saltwatch/dock", tell: "cargo, resupply, half a day" },
    { agent_id: "t1_kaelen", state: "moving", fromT: isoAt(day, "17:55"), toT: isoAt(day, "18:00"), fromLocation: "saltwatch/dock", toLocation: "open_water/off_saltwatch", tell: "→ open water, ahead of the survey vessel" },
    { agent_id: "t1_kaelen", state: "idle", fromT: isoAt(day, "18:00"), toT: isoAt(day, "23:59"), atLocation: "open_water/off_saltwatch", tell: "gone, toward Stillwater", with: ["t1_elara", "t1_zen", "t1_daughter"] },

    // The Daughter: no position before ep2_end (D2 18:00) at all — the
    // activation gate in agents.ts hides her regardless, but she also
    // simply has nothing baked before the moment she boards.
    { agent_id: "t1_daughter", state: "idle", fromT: isoAt(day, "18:00"), toT: isoAt(day, "23:59"), atLocation: "open_water/off_saltwatch", tell: "at the bow, facing Saltwatch, the only one looking back", with: ["t1_elara", "t1_zen", "t1_kaelen"] }
  ];
}

function resolveWaypoint(graph: WaypointGraph, locationKey: string): { waypointId: string; coord: [number, number] } {
  const waypointId = graph.locations[locationKey];
  if (!waypointId) throw new Error(`bake-authored: unresolvable location "${locationKey}" — extend the waypoint graph first`);
  const coord = graph.waypoints[waypointId];
  if (!coord) throw new Error(`bake-authored: waypoint "${waypointId}" has no coordinates`);
  return { waypointId, coord };
}

function chooseRoutePath(graph: WaypointGraph, fromWp: string, toWp: string, fromCoord: [number, number], toCoord: [number, number]): [number, number][] {
  const variants = graph.routes[`${fromWp}|${toWp}`];
  if (variants && variants.length > 0) {
    return variants[0].map((id) => graph.waypoints[id]);
  }
  const reversed = graph.routes[`${toWp}|${fromWp}`];
  if (reversed && reversed.length > 0) {
    return [...reversed[0]].reverse().map((id) => graph.waypoints[id]);
  }
  return [fromCoord, toCoord]; // direct-hop fallback, same as bake-timeline.ts.
}

function mergeGraphs(a: WaypointGraph, b: WaypointGraph): WaypointGraph {
  return {
    district: `${a.district}+${b.district}`,
    waypoints: { ...a.waypoints, ...b.waypoints },
    locations: { ...a.locations, ...b.locations },
    routes: { ...a.routes, ...b.routes }
  };
}

function bakeAgentTimelines(day: string, segs: HandSegment[], graph: WaypointGraph) {
  const byAgent = new Map<string, HandSegment[]>();
  for (const s of segs) {
    const arr = byAgent.get(s.agent_id) ?? [];
    arr.push(s);
    byAgent.set(s.agent_id, arr);
  }
  return [...byAgent.entries()].map(([agent_id, agentSegs]) => ({
    agent_id,
    day: dayDateKey(day),
    segments: agentSegs.map((s) => {
      if (s.state === "idle") {
        const { coord } = resolveWaypoint(graph, s.atLocation!);
        return {
          state: "idle" as const,
          from_t: s.fromT,
          to_t: s.toT,
          at: coord,
          location: s.atLocation!,
          tell: s.tell,
          with: s.with
        };
      }
      const from = resolveWaypoint(graph, s.fromLocation!);
      const to = resolveWaypoint(graph, s.toLocation!);
      return {
        state: "moving" as const,
        from_t: s.fromT,
        to_t: s.toT,
        from: from.coord,
        to: to.coord,
        path: chooseRoutePath(graph, from.waypointId, to.waypointId, from.coord, to.coord),
        tell: s.tell
      };
    })
  }));
}

async function main() {
  const scriptRaw = JSON.parse(await readFile(path.join(ROOT_DIR, "authored timeline s1.json"), "utf8")) as {
    day_1: { blocks: ScriptBlock[] };
    day_2: { blocks: ScriptBlock[] };
  };

  const settlementsRaw = JSON.parse(
    await readFile(path.join(PUBLIC_DIR, "geo", "settlements.geojson"), "utf8")
  ) as GeoJSON.FeatureCollection<GeoJSON.Point, { name: string }>;
  const settlementPoints = settlementsRaw.features.map((f) => ({
    name: f.properties.name,
    coords: f.geometry.coordinates as [number, number]
  }));

  const cradleSource = JSON.parse(
    await readFile(path.join(PUBLIC_DIR, "geo", "paths_cradle.json"), "utf8")
  ) as WaypointGraphSource;
  const saltwatchSource = JSON.parse(
    await readFile(path.join(PUBLIC_DIR, "geo", "paths_saltwatch.json"), "utf8")
  ) as WaypointGraphSource;
  const graph = mergeGraphs(
    resolveWaypointGraph(cradleSource, settlementPoints),
    resolveWaypointGraph(saltwatchSource, settlementPoints)
  );

  const day1 = scriptRaw.day_1.blocks;
  const day2 = scriptRaw.day_2.blocks;

  // ---- scenes: D1 ----
  const scenes: BakedScene[] = day1
    .filter((b) => b.type === "scene" && b.id && b.district && b.beats)
    .map((b) => bakeScene("D1", b));

  // ---- scenes: D2 (12 "scene" blocks + the dockhand micro-scene nested in the 09:20 "positions" block) ----
  for (const b of day2) {
    if (b.type === "scene" && b.id && b.district && b.beats) {
      scenes.push(bakeScene("D2", b));
    }
    if (b.type === "positions" && b.micro_scene) {
      scenes.push(bakeScene("D2", { ...b, beats: b.micro_scene.beats }, b.micro_scene.id, "saltwatch/dock"));
    }
  }

  // ---- caption cues ----
  const cueDistrictFallback: Record<string, string> = {
    "05:40": "the_gate/harbourfront", // D1 cold open, canonically "unmappable" per the script's own note — nearest public anchor.
    "06:10": "the_gate/outer_district_wall",
    "07:30": "the_gate/community_district",
    "09:20": "saltwatch/dock",
    "13:40": "saltwatch/dock"
  };
  const cues: { at: string; district: string; line: string }[] = [];
  for (const [day, blocks] of [["D1", day1], ["D2", day2]] as const) {
    for (const b of blocks) {
      if ((b.type === "cue" || b.type === "positions") && (b.caption || b.cue)) {
        cues.push({
          at: isoAt(day, b.t),
          district: b.district ?? cueDistrictFallback[b.t] ?? "the_gate/harbourfront",
          line: (b.caption ?? b.cue)!
        });
      }
    }
  }

  // ---- ghost overlays (D1's two flicker/flood events + D2's subtle corner-weave warmth) ----
  const overlayDurationSec: Record<string, number> = { "06:45": 2, "07:00": 90 };
  const overlayIntensity: Record<string, number> = { "06:45": 0.35, "07:00": 0.95 };
  const ghostOverlays = day1
    .filter((b) => b.type === "overlay" && b.district)
    .map((b) => ({
      id: `evt_d1_ghost_${b.t.replace(":", "")}`,
      district: b.district!,
      from: isoAt("D1", b.t),
      until: isoAt("D1", b.t, overlayDurationSec[b.t] ?? 5),
      intensity: overlayIntensity[b.t] ?? 0.5
    }));
  const cornerWeave = day2.find((b) => b.id === "scn_d2_corner_weave" && b.overlay);
  if (cornerWeave) {
    const beats = withBeatTimes(cornerWeave.beats!);
    const lastT = beats.length > 0 ? beats[beats.length - 1].t : 0;
    ghostOverlays.push({
      id: "evt_d2_ghost_corner_weave",
      district: cornerWeave.district!,
      from: isoAt("D2", cornerWeave.t),
      until: isoAt("D2", cornerWeave.t, lastT + 8),
      intensity: 0.3 // "subtle ghost-warmth" per the script, well under the D1 flood's 0.95.
    });
  }

  // ---- survey vessel marker: scheduled entry/exit, not a person — its own small system (vesselMarkers) ----
  const vesselBlock = day2.find((b) => b.type === "cue" && b.event);
  const vesselMarkers = vesselBlock
    ? [
        {
          id: "evt_d2_survey_vessel",
          district: "saltwatch/dock",
          from: isoAt("D2", vesselBlock.t),
          // The script doesn't give the vessel's own departure time, only that the
          // crew leaves "ahead of" it at 18:00 — 45min is an inferred buffer, not scripted.
          until: isoAt("D2", "18:45")
        }
      ]
    : [];

  // ---- Tier 1 crew position keyframes, D1 + D2 ----
  const agentTimelines = [...bakeAgentTimelines("D1", buildDay1Segments(), graph), ...bakeAgentTimelines("D2", buildDay2Segments(), graph)];

  // ---- merge into the existing baked timeline (written by bake-timeline.ts) ----
  const timelinePath = path.join(PUBLIC_DIR, "timeline_current.json");
  const existing = JSON.parse(await readFile(timelinePath, "utf8"));

  const mergedScenes = [...(existing.scenes ?? []).filter((s: { id: string }) => !scenes.some((n) => n.id === s.id)), ...scenes];

  const dayFor = new Map(agentTimelines.map((t) => [`${t.agent_id}|${t.day}`, true]));
  const mergedAgentTimelines = [
    ...(existing.agentTimelines ?? []).filter((t: { agent_id: string; day: string }) => !dayFor.has(`${t.agent_id}|${t.day}`)),
    ...agentTimelines
  ];

  const updated = {
    ...existing,
    generatedAt: new Date().toISOString(),
    scenes: mergedScenes,
    cues: [...(existing.cues ?? []).filter((c: { line: string }) => !cues.some((n) => n.line === c.line)), ...cues],
    ghostOverlays: [...(existing.ghostOverlays ?? []).filter((g: { id: string }) => !ghostOverlays.some((n) => n.id === g.id)), ...ghostOverlays],
    vesselMarkers: [...(existing.vesselMarkers ?? []).filter((v: { id: string }) => !vesselMarkers.some((n) => n.id === v.id)), ...vesselMarkers],
    agentTimelines: mergedAgentTimelines
  };

  await writeFile(timelinePath, JSON.stringify(updated, null, 2) + "\n", "utf8");

  console.log(
    `[bake-authored] baked D1+D2: ${scenes.length} scenes, ${cues.length} cues, ${ghostOverlays.length} ghost overlays, ${vesselMarkers.length} vessel marker(s), ${agentTimelines.length} crew agent-days into ${path.relative(process.cwd(), timelinePath)}`
  );
}

main().catch((err) => {
  console.error("[bake-authored] failed:", err);
  process.exitCode = 1;
});
