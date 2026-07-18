import maplibregl from "maplibre-gl";
import { track } from "./analytics";

/**
 * B4 (addendum §3): Witness Pinning. A deliberate hold gesture pins an
 * agent — max 5 (attention is finite, canon-consistent), oldest
 * unpinned with a caption notice when the cap is hit. Client-only
 * (localStorage), alongside the `witnessed` journal.
 */

const PINS_STORAGE_KEY = "pinned_agents"; // sits next to the `witnessed` journal key.
const MAX_PINS = 5;

export interface PinnedRecord {
  id: string;
  name: string;
}

function readPins(): PinnedRecord[] {
  try {
    const raw = localStorage.getItem(PINS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writePins(pins: PinnedRecord[]): void {
  try {
    localStorage.setItem(PINS_STORAGE_KEY, JSON.stringify(pins));
  } catch {
    /* ignore quota/availability errors — pinning degrades to session-only */
  }
}

export function getPinnedIds(): string[] {
  return readPins().map((p) => p.id);
}

export function isPinned(agentId: string): boolean {
  return readPins().some((p) => p.id === agentId);
}

export interface ToggleResult {
  pinned: boolean;
  evicted?: PinnedRecord;
}

/** Toggles a pin, evicting the oldest if this pin would exceed MAX_PINS. */
export function togglePin(agentId: string, agentName: string): ToggleResult {
  const pins = readPins();
  const existingIdx = pins.findIndex((p) => p.id === agentId);

  if (existingIdx >= 0) {
    pins.splice(existingIdx, 1);
    writePins(pins);
    track(agentId, "unpin");
    return { pinned: false };
  }

  let evicted: PinnedRecord | undefined;
  if (pins.length >= MAX_PINS) {
    evicted = pins.shift();
    if (evicted) track(evicted.id, "unpin");
  }
  pins.push({ id: agentId, name: agentName });
  writePins(pins);
  track(agentId, "pin");
  return { pinned: true, evicted };
}

// ---- off-screen edge glyphs ------------------------------------------------

const EDGE_MARGIN = 18;

export interface AgentScreenInfo {
  id: string;
  name: string;
  lngLat: [number, number];
}

export class PinEdgeGlyphs {
  private container: HTMLDivElement;
  private glyphs = new Map<string, HTMLDivElement>();

  constructor(private map: maplibregl.Map) {
    this.container = document.createElement("div");
    this.container.id = "pin-edge-glyphs";
    this.container.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:5;";
    document.body.appendChild(this.container);
  }

  update(pinned: AgentScreenInfo[]): void {
    const seen = new Set<string>();
    const { clientWidth: w, clientHeight: h } = this.map.getContainer();

    for (const agent of pinned) {
      seen.add(agent.id);
      const point = this.map.project(agent.lngLat);
      const onScreen = point.x >= 0 && point.x <= w && point.y >= 0 && point.y <= h;

      let el = this.glyphs.get(agent.id);
      if (onScreen) {
        if (el) el.style.opacity = "0";
        continue;
      }

      if (!el) {
        el = document.createElement("div");
        el.className = "pin-edge-glyph";
        el.title = agent.name;
        this.container.appendChild(el);
        this.glyphs.set(agent.id, el);
      }

      const cx = w / 2;
      const cy = h / 2;
      const angle = Math.atan2(point.y - cy, point.x - cx);
      const ex = cx + Math.cos(angle) * (w / 2 - EDGE_MARGIN);
      const ey = cy + Math.sin(angle) * (h / 2 - EDGE_MARGIN);
      const deg = (angle * 180) / Math.PI;

      el.style.opacity = "1";
      el.style.transform = `translate(${ex}px, ${ey}px) rotate(${deg}deg)`;
    }

    for (const [id, el] of this.glyphs) {
      if (!seen.has(id)) {
        el.remove();
        this.glyphs.delete(id);
      }
    }
  }
}
