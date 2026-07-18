/**
 * Timeline loader. Fetches timeline_current.json and validates it
 * against the scene/keyframe shape from the parent spec (§10), plus
 * the M1 additions: `audio`/`cues` (Round 2 §A6) and `agentTimelines`
 * (§B2) — baked by scripts/bake-timeline.ts and consumed by
 * src/lib/agents.ts. M2 additions: `scenes[].beats`/`district`/
 * `event_id` (consumed by src/lib/sceneBubble.ts) and `collisions`
 * (src/lib/shimmer.ts). All M2 content here is fixture data — real
 * generation lands with the director pass.
 */

export interface Keyframe {
  /** Seconds from the scene's start. */
  t: number;
  camera: {
    center: [number, number];
    zoom: number;
  };
  /** Entity/feature id the camera or UI should focus on, if any. */
  focus: string | null;
}

/** R4: one beat in a scene's real-time playback — an in-voice line,
 *  optionally attributed to an agent, revealed at `t` seconds after
 *  the scene's startWorldTime. */
export interface SceneBeat {
  t: number;
  agent_id?: string;
  tell: string;
}

export interface Scene {
  id: string;
  title: string;
  /** Location key the scene bubble anchors to, e.g. "cradle/the_veil". */
  district: string;
  startWorldTime: string;
  endWorldTime: string;
  /** Camera choreography (parent spec §10) — not consumed by the R4 scene bubble yet. */
  keyframes: Keyframe[];
  beats: SceneBeat[];
  /** Viewing this scene adds this id to the `witnessed` set (Chronicle discrepancy hook). */
  event_id?: string;
}

/** R4 / addendum §4.2: scheduled-collision lookahead, baked as
 *  placeholder scores for now (real scoring is director-pass, M2+). */
export interface CollisionScore {
  district: string;
  score: number;
  at: string;
}

/** Round 6: a Ghost-Narrative overlay event — canon: Ghost content
 *  renders WARMER, never colder, distinguishing it from the cold-toned
 *  dissonance shimmer. Baked from the authored timeline's "overlay"
 *  blocks (Section Seven flicker, Section Twelve flood). */
export interface GhostOverlayEvent {
  id: string;
  district: string;
  from: string;
  until: string;
  /** 0..1 — how strong the warm pulse renders; the flicker is faint, the flood is full. */
  intensity: number;
}

/** Round 6: a scheduled, non-agent map marker — the Saltwatch survey
 *  vessel entering/leaving harbor. Not a person: no dialog, no
 *  initials badge, just a presence on the map for the window it's
 *  actually there. */
export interface VesselMarkerEvent {
  id: string;
  district: string;
  from: string;
  until: string;
}

/** A6 / addendum §7: ambient loop scheduling. No playback implementation yet —
 *  the `AUDIO STREAM ›` caption already displays loop names from this field
 *  when present. */
export interface AudioCue {
  district: string;
  band: string;
  loop_id: string;
  from: string;
  until: string;
}

/** Addendum §4.1: the caption attention channel. Clicking the active cue
 *  eases the camera to `district` — the only permitted map-navigation
 *  affordance in chrome. */
export interface CaptionCue {
  at: string;
  district: string;
  line: string;
  camera_hint?: { center: [number, number]; zoom: number };
}

/** B2: commitment-based movement, baked by scripts/bake-timeline.ts.
 *  The client only ever interpolates between these — no runtime
 *  pathfinding, no per-viewer divergence (addendum §1.3). */
export interface MovingSegment {
  state: "moving";
  from_t: string;
  to_t: string;
  from: [number, number];
  to: [number, number];
  path: [number, number][];
  tell?: string;
}

export interface IdleSegment {
  state: "idle";
  from_t: string;
  to_t: string;
  at: [number, number];
  location: string;
  tell?: string;
  with?: string[];
  mood?: string;
}

export type AgentSegment = MovingSegment | IdleSegment;

export interface AgentTimeline {
  agent_id: string;
  day: string;
  segments: AgentSegment[];
}

export interface Timeline {
  schemaVersion: number;
  generatedAt: string;
  scenes: Scene[];
  audio: AudioCue[];
  cues: CaptionCue[];
  agentTimelines: AgentTimeline[];
  collisions: CollisionScore[];
  ghostOverlays: GhostOverlayEvent[];
  vesselMarkers: VesselMarkerEvent[];
}

export class TimelineValidationError extends Error {}

function isKeyframe(v: unknown): v is Keyframe {
  if (typeof v !== "object" || v === null) return false;
  const k = v as Record<string, unknown>;
  if (typeof k.t !== "number") return false;
  if (typeof k.camera !== "object" || k.camera === null) return false;
  const cam = k.camera as Record<string, unknown>;
  if (!Array.isArray(cam.center) || cam.center.length !== 2) return false;
  if (typeof cam.zoom !== "number") return false;
  if (k.focus !== null && typeof k.focus !== "string") return false;
  return true;
}

function isSceneBeat(v: unknown): v is SceneBeat {
  if (typeof v !== "object" || v === null) return false;
  const b = v as Record<string, unknown>;
  if (typeof b.t !== "number" || typeof b.tell !== "string") return false;
  if (b.agent_id !== undefined && typeof b.agent_id !== "string") return false;
  return true;
}

function isScene(v: unknown): v is Scene {
  if (typeof v !== "object" || v === null) return false;
  const s = v as Record<string, unknown>;
  if (
    typeof s.id !== "string" ||
    typeof s.title !== "string" ||
    typeof s.startWorldTime !== "string" ||
    typeof s.endWorldTime !== "string" ||
    !Array.isArray(s.keyframes) ||
    !s.keyframes.every(isKeyframe)
  ) {
    return false;
  }
  if (typeof s.district !== "string") return false;
  if (!Array.isArray(s.beats) || !s.beats.every(isSceneBeat)) return false;
  if (s.event_id !== undefined && typeof s.event_id !== "string") return false;
  return true;
}

function isCollisionScore(v: unknown): v is CollisionScore {
  if (typeof v !== "object" || v === null) return false;
  const c = v as Record<string, unknown>;
  return typeof c.district === "string" && typeof c.score === "number" && typeof c.at === "string";
}

function isGhostOverlayEvent(v: unknown): v is GhostOverlayEvent {
  if (typeof v !== "object" || v === null) return false;
  const g = v as Record<string, unknown>;
  return (
    typeof g.id === "string" &&
    typeof g.district === "string" &&
    typeof g.from === "string" &&
    typeof g.until === "string" &&
    typeof g.intensity === "number"
  );
}

function isVesselMarkerEvent(v: unknown): v is VesselMarkerEvent {
  if (typeof v !== "object" || v === null) return false;
  const m = v as Record<string, unknown>;
  return typeof m.id === "string" && typeof m.district === "string" && typeof m.from === "string" && typeof m.until === "string";
}

function isAudioCue(v: unknown): v is AudioCue {
  if (typeof v !== "object" || v === null) return false;
  const a = v as Record<string, unknown>;
  return (
    typeof a.district === "string" &&
    typeof a.band === "string" &&
    typeof a.loop_id === "string" &&
    typeof a.from === "string" &&
    typeof a.until === "string"
  );
}

function isCaptionCue(v: unknown): v is CaptionCue {
  if (typeof v !== "object" || v === null) return false;
  const c = v as Record<string, unknown>;
  if (typeof c.at !== "string" || typeof c.district !== "string" || typeof c.line !== "string") return false;
  if (c.camera_hint !== undefined) {
    if (typeof c.camera_hint !== "object" || c.camera_hint === null) return false;
    const hint = c.camera_hint as Record<string, unknown>;
    if (!Array.isArray(hint.center) || hint.center.length !== 2) return false;
    if (typeof hint.zoom !== "number") return false;
  }
  return true;
}

function isSegment(v: unknown): v is AgentSegment {
  if (typeof v !== "object" || v === null) return false;
  const s = v as Record<string, unknown>;
  if (typeof s.from_t !== "string" || typeof s.to_t !== "string") return false;
  if (s.state === "moving") {
    return (
      Array.isArray(s.from) &&
      s.from.length === 2 &&
      Array.isArray(s.to) &&
      s.to.length === 2 &&
      Array.isArray(s.path) &&
      s.path.every((p) => Array.isArray(p) && p.length === 2)
    );
  }
  if (s.state === "idle") {
    return Array.isArray(s.at) && s.at.length === 2 && typeof s.location === "string";
  }
  return false;
}

function isAgentTimeline(v: unknown): v is AgentTimeline {
  if (typeof v !== "object" || v === null) return false;
  const a = v as Record<string, unknown>;
  return (
    typeof a.agent_id === "string" &&
    typeof a.day === "string" &&
    Array.isArray(a.segments) &&
    a.segments.every(isSegment)
  );
}

export function validateTimeline(data: unknown): Timeline {
  if (typeof data !== "object" || data === null) {
    throw new TimelineValidationError("timeline root must be an object");
  }
  const t = data as Record<string, unknown>;
  if (typeof t.schemaVersion !== "number") {
    throw new TimelineValidationError("timeline.schemaVersion must be a number");
  }
  if (typeof t.generatedAt !== "string") {
    throw new TimelineValidationError("timeline.generatedAt must be a string");
  }
  if (!Array.isArray(t.scenes) || !t.scenes.every(isScene)) {
    throw new TimelineValidationError("timeline.scenes must be an array of valid scenes");
  }
  const audio = t.audio ?? [];
  if (!Array.isArray(audio) || !audio.every(isAudioCue)) {
    throw new TimelineValidationError("timeline.audio must be an array of valid audio cues");
  }
  const cues = t.cues ?? [];
  if (!Array.isArray(cues) || !cues.every(isCaptionCue)) {
    throw new TimelineValidationError("timeline.cues must be an array of valid caption cues");
  }
  const agentTimelines = t.agentTimelines ?? [];
  if (!Array.isArray(agentTimelines) || !agentTimelines.every(isAgentTimeline)) {
    throw new TimelineValidationError("timeline.agentTimelines must be an array of valid agent timelines");
  }
  const collisions = t.collisions ?? [];
  if (!Array.isArray(collisions) || !collisions.every(isCollisionScore)) {
    throw new TimelineValidationError("timeline.collisions must be an array of valid collision scores");
  }
  const ghostOverlays = t.ghostOverlays ?? [];
  if (!Array.isArray(ghostOverlays) || !ghostOverlays.every(isGhostOverlayEvent)) {
    throw new TimelineValidationError("timeline.ghostOverlays must be an array of valid ghost overlay events");
  }
  const vesselMarkers = t.vesselMarkers ?? [];
  if (!Array.isArray(vesselMarkers) || !vesselMarkers.every(isVesselMarkerEvent)) {
    throw new TimelineValidationError("timeline.vesselMarkers must be an array of valid vessel marker events");
  }
  return { ...t, audio, cues, agentTimelines, collisions, ghostOverlays, vesselMarkers } as unknown as Timeline;
}

export async function loadTimeline(url = "/timeline_current.json"): Promise<Timeline | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`fetch failed: ${res.status}`);
    const data = await res.json();
    const timeline = validateTimeline(data);
    return timeline;
  } catch (err) {
    console.warn("[timeline] failed to load/validate timeline_current.json", err);
    return null;
  }
}
