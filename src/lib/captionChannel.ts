import maplibregl from "maplibre-gl";
import type { CaptionCue } from "./timeline";

/**
 * B6 (addendum §4.1): the caption line extended into an attention
 * channel. Owns `#audio-text` so notices (B4 pin eviction), cues, and
 * the pre-existing ambient rotation never race each other. Clicking an
 * active cue eases the camera to its district — the only permitted
 * map-navigation affordance in chrome.
 */

const FALLBACK_LINES = [
  "Low tension drone / Rain hitting wooden docks",
  "Distant foghorn / Creaking hull timber",
  "Silence — then a single drip echoes",
  "Strings swell — key change detected",
  "Ambient crowd — marketplace, covered"
];

let audioTextEl: HTMLElement | null = null;
let fallbackIdx = 0;
let activeCue: CaptionCue | null = null;
let noticeUntil = 0;
let map: maplibregl.Map | null = null;

function setText(text: string): void {
  if (!audioTextEl) return;
  audioTextEl.style.opacity = "0";
  setTimeout(() => {
    if (!audioTextEl) return;
    audioTextEl.textContent = text;
    audioTextEl.style.opacity = "1";
  }, 400);
}

function render(): void {
  if (!audioTextEl) return;
  if (Date.now() < noticeUntil) return; // a notice is currently showing — let its own timeout hand back control.

  if (activeCue) {
    setText(activeCue.line);
    audioTextEl.style.cursor = "pointer";
  } else {
    fallbackIdx = (fallbackIdx + 1) % FALLBACK_LINES.length;
    setText(FALLBACK_LINES[fallbackIdx]);
    audioTextEl.style.cursor = "";
  }
}

export function initCaptionChannel(mapInstance: maplibregl.Map): void {
  map = mapInstance;
  audioTextEl = document.getElementById("audio-text");
  if (!audioTextEl) return;

  audioTextEl.addEventListener("click", () => {
    if (!activeCue?.camera_hint || !map) return;
    map.easeTo({ center: activeCue.camera_hint.center, zoom: activeCue.camera_hint.zoom, duration: 1400 });
  });

  render();
  setInterval(render, 9000);
}

/** B6: pick the cue nearest to "now" so there's always something to look at in this placeholder demo. */
export function setCues(cues: CaptionCue[], now: Date): void {
  if (cues.length === 0) {
    activeCue = null;
    return;
  }
  const nowMs = now.getTime();
  let best = cues[0];
  let bestDelta = Math.abs(new Date(cues[0].at).getTime() - nowMs);
  for (const cue of cues.slice(1)) {
    const delta = Math.abs(new Date(cue.at).getTime() - nowMs);
    if (delta < bestDelta) {
      best = cue;
      bestDelta = delta;
    }
  }
  activeCue = best;
  render();
}

/** B4: a transient override — e.g. "‹pinned› left the harbourfront an hour ago" on pin eviction. */
export function showCaptionNotice(text: string, durationMs = 4000): void {
  noticeUntil = Date.now() + durationMs;
  setText(text);
  setTimeout(() => {
    noticeUntil = 0;
    render();
  }, durationMs);
}
