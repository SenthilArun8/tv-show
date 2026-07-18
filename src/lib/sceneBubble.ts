import maplibregl from "maplibre-gl";
import type { Scene, Timeline } from "./timeline";
import { resolveDistrictLocation } from "./districtLocations";
import { createTrackedCard } from "./mapOverlayLayer";
import type { TrackedCard } from "./mapOverlayLayer";
import { worldTime } from "./worldClock";
import { fetchAgents, displayName } from "./agentData";

/**
 * Round 6: Tier 3 walk-ons appear only inside scene beats — no
 * routine, no roster entry, no map marker (per the round's own
 * "scene-only, no routines" instruction). They still need a
 * human-readable label in the scene bubble, so that lookup lives here
 * rather than in agents.json.
 */
const WALK_ON_NAMES: Record<string, string> = {
  t3_saltwatch_elder: "the Elder",
  t3_sael: "Sael",
  t3_saltwatch_dockhand: "the dockhand",
  t3_survey_clerk: "the clerk"
};

/**
 * R4: scene bubble — a scene's beats play out in real time against the
 * world clock, in a minimal Dispatch-style popup anchored to the
 * scene's district. Missed scenes (ended, no longer active) leave a
 * fading trace mark for a few in-world hours instead of vanishing
 * outright. Fixture-driven (timeline.scenes) — the director pass
 * generates these for real in M2+; this is the client renderer only.
 */

const TRACE_HOURS = 3;
const TICK_MS = 1000;
const WITNESSED_KEY = "witnessed"; // same journal discoveries.ts uses.

interface SceneRuntime {
  scene: Scene;
  coords: [number, number] | null;
  card?: TrackedCard;
  traceCard?: TrackedCard;
  revealedCount: number;
  witnessed: boolean;
}

function markWitnessed(id: string): void {
  try {
    const raw = localStorage.getItem(WITNESSED_KEY);
    const set: string[] = raw ? JSON.parse(raw) : [];
    if (!set.includes(id)) {
      set.push(id);
      localStorage.setItem(WITNESSED_KEY, JSON.stringify(set));
    }
  } catch {
    /* localStorage unavailable — witnessing just won't persist this session */
  }
}

function escapeHtml(s: string): string {
  const div = document.createElement("div");
  div.textContent = s;
  return div.innerHTML;
}

export async function mountScenes(map: maplibregl.Map, timeline: Timeline): Promise<void> {
  if (timeline.scenes.length === 0) return;

  const agents = await fetchAgents();
  const agentNames = new Map(agents.map((a) => [a.id, displayName(a)]));

  const runtimes: SceneRuntime[] = [];
  for (const scene of timeline.scenes) {
    const coords = await resolveDistrictLocation(scene.district);
    if (!coords) {
      console.warn(`[scenes] could not resolve district "${scene.district}" for scene "${scene.id}"`);
    }
    runtimes.push({ scene, coords, revealedCount: 0, witnessed: false });
  }

  function renderBeats(rt: SceneRuntime, elapsedSec: number): void {
    if (!rt.card) return;
    const due = rt.scene.beats.filter((b) => b.t <= elapsedSec);
    if (due.length === rt.revealedCount) return;
    rt.revealedCount = due.length;
    const linesEl = rt.card.el.querySelector(".scene-bubble__lines");
    if (!linesEl) return;
    linesEl.innerHTML = due
      .map((b) => {
        const who = b.agent_id ? agentNames.get(b.agent_id) ?? WALK_ON_NAMES[b.agent_id] ?? b.agent_id : null;
        return `<div class="scene-bubble__line">${who ? `<span class="scene-bubble__agent">${escapeHtml(who)}</span> ` : ""}${escapeHtml(b.tell)}</div>`;
      })
      .join("");
  }

  function tick(): void {
    const now = worldTime(new Date()).date.getTime();

    for (const rt of runtimes) {
      if (!rt.coords) continue;
      const start = new Date(rt.scene.startWorldTime).getTime();
      const end = new Date(rt.scene.endWorldTime).getTime();
      const traceEnd = end + TRACE_HOURS * 3_600_000;

      if (now >= start && now < end) {
        if (rt.traceCard) {
          rt.traceCard.destroy();
          rt.traceCard = undefined;
        }
        if (!rt.card) {
          rt.card = createTrackedCard(map, rt.coords, { className: "scene-bubble", anchor: "bottom" });
          rt.card.el.innerHTML = `<div class="scene-bubble__title">${escapeHtml(rt.scene.title)}</div><div class="scene-bubble__lines"></div>`;
          rt.card.el.classList.add("show");
        }
        if (!rt.witnessed) {
          rt.witnessed = true;
          if (rt.scene.event_id) markWitnessed(rt.scene.event_id);
        }
        renderBeats(rt, (now - start) / 1000);
      } else if (now >= end && now < traceEnd) {
        if (rt.card) {
          rt.card.destroy();
          rt.card = undefined;
          rt.revealedCount = 0;
        }
        if (!rt.traceCard) {
          rt.traceCard = createTrackedCard(map, rt.coords, { className: "scene-trace", anchor: "center" });
        }
        const frac = (now - end) / (traceEnd - end);
        rt.traceCard.el.style.opacity = String(Math.max(0, 1 - frac) * 0.55);
      } else {
        if (rt.card) {
          rt.card.destroy();
          rt.card = undefined;
          rt.revealedCount = 0;
        }
        if (rt.traceCard) {
          rt.traceCard.destroy();
          rt.traceCard = undefined;
        }
      }
    }
  }

  tick();
  setInterval(tick, TICK_MS);
}
