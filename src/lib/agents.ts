import maplibregl from "maplibre-gl";
import { loadAgentRoster, displayName, initials } from "./agentData";
import type { Agent } from "./agentData";
import type { AgentSegment, AgentTimeline, Timeline } from "./timeline";
import { bandForZoom } from "./zoomBands";
import { isLayerActiveAt } from "./layerRegistry";
import { getThoughtPoolLine } from "./thoughtPools";
import { track } from "./analytics";
import { isPinned, togglePin, PinEdgeGlyphs } from "./pins";
import { showCaptionNotice } from "./captionChannel";
import { createTrackedCard } from "./mapOverlayLayer";
import type { TrackedCard } from "./mapOverlayLayer";
import { createAgentDialog } from "./agentDialog";
import { worldTime, isActiveFrom } from "./worldClock";

const LONG_PRESS_MS = 600;
const MOVE_CANCEL_PX = 10;

function formatPlace(token: string): string {
  return token
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** "the_gate/harbourfront" -> "Harbourfront, The Gate" */
function formatLocationKey(key: string): string {
  const [settlement, locale] = key.split("/");
  return locale ? `${formatPlace(locale)}, ${formatPlace(settlement)}` : formatPlace(settlement);
}

function formatGoal(goal: string): string {
  const words = goal.split("_").join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

interface AgentRuntime {
  agent: Agent;
  timelinesByDay: Map<string, AgentTimeline>;
  root: HTMLDivElement;
  mark: HTMLButtonElement;
  callout: TrackedCard;
  marker: maplibregl.Marker;
  currentLngLat: [number, number];
}

function dateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function pathPointAtFraction(path: [number, number][], fraction: number): [number, number] {
  if (path.length === 1) return path[0];
  const segLengths: number[] = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const d = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    segLengths.push(d);
    total += d;
  }
  if (total === 0) return path[0];
  let target = fraction * total;
  for (let i = 0; i < segLengths.length; i++) {
    if (target <= segLengths[i] || i === segLengths.length - 1) {
      const t = segLengths[i] === 0 ? 0 : target / segLengths[i];
      return [lerp(path[i][0], path[i + 1][0], t), lerp(path[i][1], path[i + 1][1], t)];
    }
    target -= segLengths[i];
  }
  return path[path.length - 1];
}

function positionForSegment(seg: AgentSegment, now: Date): [number, number] {
  if (seg.state === "idle") return seg.at;
  const start = new Date(seg.from_t).getTime();
  const end = new Date(seg.to_t).getTime();
  const frac = end > start ? Math.min(1, Math.max(0, (now.getTime() - start) / (end - start))) : 1;
  return pathPointAtFraction(seg.path, frac);
}

function findSegment(timeline: AgentTimeline | undefined, now: Date): AgentSegment | undefined {
  if (!timeline) return undefined;
  const t = now.getTime();
  return timeline.segments.find((s) => t >= new Date(s.from_t).getTime() && t < new Date(s.to_t).getTime());
}

export interface AgentsController {
  getScreenInfoForPinned(): { id: string; name: string; lngLat: [number, number] }[];
  getAgentPosition(agentId: string): [number, number] | null;
}

export async function mountAgents(map: maplibregl.Map, timeline: Timeline): Promise<AgentsController> {
  const { agents, routines } = await loadAgentRoster();
  void routines; // validated on load (agentData.ts); movement itself is fully baked, not re-derived client-side.

  const runtimes: AgentRuntime[] = [];
  const edgeGlyphs = new PinEdgeGlyphs(map);
  const agentDialog = createAgentDialog(map);

  for (const agent of agents) {
    const timelinesByDay = new Map<string, AgentTimeline>();
    for (const t of timeline.agentTimelines) {
      if (t.agent_id === agent.id) timelinesByDay.set(t.day, t);
    }
    if (timelinesByDay.size === 0) {
      console.warn(`[agents] no baked timeline for ${agent.id} — run \`npm run bake\`?`);
      continue;
    }

    // The Marker root element's opacity is managed by MapLibre itself
    // (occlusion fading) and gets overwritten every render tick, so
    // band visibility is toggled on an inner wrapper instead (same fix
    // as labels.ts / discoveries.ts).
    const markerEl = document.createElement("div");
    const root = document.createElement("div");
    root.style.position = "relative";
    markerEl.appendChild(root);

    const mark = document.createElement("button");
    mark.type = "button";
    mark.className = `agent-mark agent-mark--tier-${agent.tier}`;
    mark.setAttribute("aria-label", displayName(agent));

    const initialsEl = document.createElement("span");
    initialsEl.className = "agent-mark__initials";
    initialsEl.textContent = initials(agent);
    mark.append(initialsEl);

    root.append(mark);

    const anyStop = timelinesByDay.values().next().value as AgentTimeline;
    const initial: [number, number] = anyStop.segments[0] ? positionForSegment(anyStop.segments[0], worldTime(new Date()).date) : [20, 10];
    const marker = new maplibregl.Marker({ element: markerEl, anchor: "center" }).setLngLat(initial).addTo(map);

    // R4 grain fix: the tell/thought callout is a "card" — it must stay
    // crisp above the paper grain, which a Marker-nested element can
    // never do (see mapOverlayLayer.ts). Tracked independently instead.
    const callout = createTrackedCard(map, initial, { className: "agent-callout", anchor: "bottom" });

    const runtime: AgentRuntime = { agent, timelinesByDay, root, mark, callout, marker, currentLngLat: initial as [number, number] };
    runtimes.push(runtime);
    wireInteraction(runtime);
  }

  function wireInteraction(runtime: AgentRuntime): void {
    let pressTimer: ReturnType<typeof setTimeout> | undefined;
    let longPressFired = false;
    let startX = 0;
    let startY = 0;

    const cancelPress = () => {
      if (pressTimer) clearTimeout(pressTimer);
      pressTimer = undefined;
    };

    runtime.mark.addEventListener("pointerdown", (e) => {
      longPressFired = false;
      startX = e.clientX;
      startY = e.clientY;
      pressTimer = setTimeout(() => {
        longPressFired = true;
        handleLongPress(runtime);
      }, LONG_PRESS_MS);
    });

    runtime.mark.addEventListener("pointermove", (e) => {
      if (!pressTimer) return;
      if (Math.hypot(e.clientX - startX, e.clientY - startY) > MOVE_CANCEL_PX) cancelPress();
    });

    runtime.mark.addEventListener("pointerup", () => {
      cancelPress();
    });
    runtime.mark.addEventListener("pointerleave", () => {
      cancelPress();
      hideCallout(runtime);
    });

    runtime.mark.addEventListener("pointerenter", () => {
      void handleHover(runtime);
    });

    runtime.mark.addEventListener("click", (e) => {
      e.stopPropagation();
      if (longPressFired) {
        longPressFired = false;
        return; // the long-press already handled this interaction as a pin toggle.
      }
      void handleTap(runtime);
    });
  }

  function handleLongPress(runtime: AgentRuntime): void {
    const result = togglePin(runtime.agent.id, displayName(runtime.agent));
    runtime.mark.classList.toggle("agent-mark--pinned", result.pinned);
    if (result.evicted) {
      showCaptionNotice(`‹${result.evicted.name}› — gaze released, attention limit reached`);
    }
  }

  /** Current tell/thought line for an agent — idle segments prefer the thought pool, falling back to the tell. */
  async function resolveCurrentLine(runtime: AgentRuntime): Promise<{ line: string; isThought: boolean }> {
    const now = worldTime(new Date()).date;
    const today = timelineForToday(runtime, now);
    const segment = findSegment(today, now);

    let line: string | undefined;
    let isThought = false;

    if (segment?.state === "idle") {
      const thought = await getThoughtPoolLine(runtime.agent.id, runtime.agent.occupation, runtime.agent.home_district, now);
      if (thought) {
        line = thought;
        isThought = true;
      } else {
        line = segment.tell;
      }
    } else if (segment?.state === "moving") {
      line = segment.tell;
    }

    if (!line) {
      const pool = runtime.agent.tells;
      line = pool[Math.floor(Math.random() * pool.length)];
    }

    return { line, isThought };
  }

  function hideCallout(runtime: AgentRuntime): void {
    runtime.callout.el.classList.remove("show");
  }

  /** Hover: a quick, ephemeral peek at what they're thinking — gone the moment the pointer leaves. */
  async function handleHover(runtime: AgentRuntime): Promise<void> {
    const { line, isThought } = await resolveCurrentLine(runtime);
    if (isThought) track(runtime.agent.id, "thought_view");
    runtime.callout.el.textContent = line;
    runtime.callout.el.classList.add("show");
  }

  /** Click: the full record — status, background, and today's log so far, in the character drawer. */
  async function handleTap(runtime: AgentRuntime): Promise<void> {
    track(runtime.agent.id, "view");
    const now = worldTime(new Date()).date;
    const { line } = await resolveCurrentLine(runtime);
    const today = timelineForToday(runtime, now);
    const segment = findSegment(today, now);
    const topGoal = runtime.agent.goal_stack[0];

    const recentEvents = (today?.segments ?? [])
      .filter((s) => !!s.tell && new Date(s.from_t).getTime() <= now.getTime())
      .slice()
      .reverse()
      .map((s) => ({
        time: new Date(s.from_t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
        description: s.tell!
      }));

    agentDialog.open({
      name: displayName(runtime.agent),
      occupation: runtime.agent.occupation,
      home: formatLocationKey(runtime.agent.home_district),
      doc_type: runtime.agent.faction === "orthodoxy_employed" ? "imperial" : "note",
      status: {
        location: segment?.state === "idle" ? formatLocationKey(segment.location) : segment?.state === "moving" ? "En route" : formatLocationKey(runtime.agent.home_district),
        objective: topGoal ? formatGoal(topGoal.goal) : "Nothing pressing",
        task: line
      },
      tells: runtime.agent.tells,
      recentEvents
    });
  }

  function timelineForToday(runtime: AgentRuntime, now: Date): AgentTimeline | undefined {
    return runtime.timelinesByDay.get(dateKey(now));
  }

  function tick(): void {
    const now = worldTime(new Date()).date;
    const band = bandForZoom(map.getZoom());

    for (const runtime of runtimes) {
      const today = timelineForToday(runtime, now);
      const segment = findSegment(today, now);
      if (segment) {
        const pos = positionForSegment(segment, now);
        runtime.currentLngLat = pos;
        runtime.marker.setLngLat(pos);
        runtime.callout.setLngLat(pos);
      }

      const layerId = runtime.agent.tier === 1 ? "characters-tier1" : "characters-tier2plus";
      // Round 6: an activation-gated agent (the Daughter, active_from:
      // "ep2_end") has no map presence at all before that instant, no
      // matter what a baked timeline entry would otherwise place them
      // at — this is stricter than band visibility, not a substitute
      // for it.
      const active = isLayerActiveAt(layerId, band) && isActiveFrom(runtime.agent.active_from, now);
      runtime.root.style.opacity = active ? "1" : "0";
      runtime.root.style.pointerEvents = active ? "auto" : "none";
      // An invisible agent shouldn't leave an orphaned callout bubble floating.
      if (!active) runtime.callout.el.classList.remove("show");

      runtime.mark.classList.toggle("agent-mark--pinned", isPinned(runtime.agent.id));
    }

    edgeGlyphs.update(
      runtimes.filter((r) => isPinned(r.agent.id)).map((r) => ({ id: r.agent.id, name: displayName(r.agent), lngLat: r.currentLngLat }))
    );
  }

  tick();
  setInterval(tick, 2000);
  map.on("move", () => edgeGlyphs.update(runtimes.filter((r) => isPinned(r.agent.id)).map((r) => ({ id: r.agent.id, name: displayName(r.agent), lngLat: r.currentLngLat }))));

  return {
    getScreenInfoForPinned() {
      return runtimes.filter((r) => isPinned(r.agent.id)).map((r) => ({ id: r.agent.id, name: displayName(r.agent), lngLat: r.currentLngLat }));
    },
    getAgentPosition(agentId: string) {
      const found = runtimes.find((r) => r.agent.id === agentId);
      return found ? found.currentLngLat : null;
    }
  };
}
