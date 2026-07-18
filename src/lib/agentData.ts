/**
 * B1 data contracts (addendum §1.1, §7): agent registry + per-agent
 * routine documents + the per-district waypoint graph routines resolve
 * against. Validated on load — a routine that references a district or
 * co-agent that doesn't exist is a generation bug, not a runtime one,
 * so we log loudly rather than silently dropping it.
 */
import { fetchSettlements } from "./geo";
import { resolveWaypointGraph } from "./waypointGraph";
import type { WaypointGraph, WaypointGraphSource } from "./waypointGraph";

export type { WaypointGraph };

export interface AgentHome {
  island: string;
  settlement: string;
  locale: string;
}

export interface AgentGoal {
  goal: string;
  urgency: number;
}

export interface Agent {
  id: string;
  name: string | null;
  unnamed: boolean;
  descriptor?: string;
  tier: 1 | 2 | 3;
  faction: string;
  occupation: string;
  home: AgentHome;
  /** `${home.settlement}/${home.locale}` — the opaque key routines and the waypoint graph resolve against. */
  home_district: string;
  goal_stack: AgentGoal[];
  tells: string[];
  /** Round 6: symbolic activation gate (e.g. "ep2_end") — the agent has no map presence at all before this, however early a baked timeline entry might otherwise place them. See worldClock.isActiveFrom. */
  active_from?: string;
}

/** Name if the agent has one, otherwise the canon descriptor ("the Monitor"). Never leaks a fabricated name. */
export function displayName(agent: Pick<Agent, "name" | "unnamed" | "descriptor">): string {
  return agent.unnamed ? agent.descriptor ?? "unknown" : agent.name ?? "unknown";
}

/** 1-2 letter mark badge — for unnamed agents, initials come from the descriptor's real word ("the Monitor" -> "M"), never a fabricated name. A leading "the " is stripped either way (also matters for names that are just genuinely "the Owl"). */
export function initials(agent: Pick<Agent, "name" | "unnamed" | "descriptor">): string {
  const raw = agent.unnamed ? agent.descriptor ?? "" : agent.name ?? "";
  const source = raw.replace(/^the\s+/i, "");
  const words = source.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export interface RoutineEntry {
  day: string; // "*" or "d1".."d7"
  t: string; // "HH:MM" or a named time-of-day ("evening", "morning", "midday")
  do: string;
  at: string;
  copresent?: string[];
  state?: "idle" | "moving";
}

export interface RoutineJitter {
  time: string; // e.g. "±20min"
  skip_chance: number;
  variant_pool: string[];
}

export interface RoutineDocument {
  agent: string;
  week: RoutineEntry[];
  jitter: RoutineJitter;
}

interface AgentRecord {
  id: string;
  name: string | null;
  unnamed: boolean;
  descriptor?: string;
  tier: 1 | 2 | 3;
  faction: string;
  occupation: string;
  home: AgentHome;
  goal_stack: AgentGoal[];
  tells: string[];
  active_from?: string;
}

export async function fetchAgents(): Promise<Agent[]> {
  const res = await fetch("/agents.json");
  if (!res.ok) throw new Error(`failed to fetch agents.json: ${res.status}`);
  const data = (await res.json()) as { agents: AgentRecord[] };
  return data.agents.map((a) => ({ ...a, home_district: `${a.home.settlement}/${a.home.locale}` }));
}

export async function fetchRoutine(agentId: string): Promise<RoutineDocument> {
  const res = await fetch(`/routines/${agentId}.json`);
  if (!res.ok) throw new Error(`failed to fetch routine for ${agentId}: ${res.status}`);
  return res.json();
}

export async function fetchWaypointGraph(district: string): Promise<WaypointGraph> {
  const res = await fetch(`/geo/paths_${district}.json`);
  if (!res.ok) throw new Error(`failed to fetch waypoint graph for ${district}: ${res.status}`);
  const source = (await res.json()) as WaypointGraphSource;
  const settlements = await fetchSettlements();
  const points = settlements.features
    .filter((f) => f.properties && f.geometry.type === "Point")
    .map((f) => ({ name: f.properties!.name, coords: (f.geometry as GeoJSON.Point).coordinates as [number, number] }));
  return resolveWaypointGraph(source, points);
}

/**
 * Validation per B1: times parse, referenced districts exist in the
 * waypoint graph (or match a known settlement/location key), and `with`
 * agents exist in the roster. Logs warnings rather than throwing —
 * a bad routine shouldn't take down the whole map.
 */
export function validateRoutine(routine: RoutineDocument, agentIds: Set<string>, knownLocations: Set<string>): string[] {
  const problems: string[] = [];
  const dayPattern = /^(\*|d[1-7])$/;
  const timePattern = /^([01]?\d|2[0-3]):[0-5]\d$/;
  const namedTimes = new Set(["morning", "midday", "noon", "evening", "night"]);

  for (const [i, entry] of routine.week.entries()) {
    const tag = `${routine.agent}.week[${i}]`;
    if (!dayPattern.test(entry.day)) {
      problems.push(`${tag}: invalid day "${entry.day}"`);
    }
    if (!timePattern.test(entry.t) && !namedTimes.has(entry.t)) {
      problems.push(`${tag}: unparseable time "${entry.t}"`);
    }
    if (!knownLocations.has(entry.at)) {
      problems.push(`${tag}: unknown location "${entry.at}"`);
    }
    for (const other of entry.copresent ?? []) {
      if (!agentIds.has(other)) {
        problems.push(`${tag}: "copresent" references unknown agent "${other}"`);
      }
    }
  }
  return problems;
}

export async function loadAgentRoster(): Promise<{ agents: Agent[]; routines: Map<string, RoutineDocument> }> {
  const agents = await fetchAgents();
  const routines = new Map<string, RoutineDocument>();
  const agentIds = new Set(agents.map((a) => a.id));

  const graphs = new Map<string, WaypointGraph>();
  for (const a of agents) {
    const district = a.home.island;
    if (!graphs.has(district)) {
      try {
        graphs.set(district, await fetchWaypointGraph(district));
      } catch (err) {
        console.warn(`[agents] no waypoint graph for district "${district}"`, err);
      }
    }
  }
  const knownLocations = new Set<string>();
  for (const g of graphs.values()) {
    for (const loc of Object.keys(g.locations)) knownLocations.add(loc);
  }

  await Promise.all(
    agents.map(async (a) => {
      try {
        const routine = await fetchRoutine(a.id);
        const problems = validateRoutine(routine, agentIds, knownLocations);
        if (problems.length > 0) {
          console.warn(`[agents] routine validation issues for ${a.id}:`, problems);
        }
        routines.set(a.id, routine);
      } catch (err) {
        console.warn(`[agents] failed to load routine for ${a.id}`, err);
      }
    })
  );

  return { agents, routines };
}
