import maplibregl from "maplibre-gl";
import type { AudioCue, Timeline } from "./timeline";
import { resolveDistrictLocation } from "./districtLocations";

/**
 * R4: ambient audio — wires timeline.audio[] to actual HTMLAudioElement
 * playback. Two elements crossfade between loops as the active
 * district changes (nearest audio-cue district to the camera center,
 * within range). Autoplay-policy-safe: nothing plays until the first
 * user gesture. Mute toggle lives in chrome (#audio-mute-toggle),
 * persisted in localStorage.
 */

const CROSSFADE_MS = 1500;
const ACTIVE_RADIUS_DEG = 3; // how close the camera center must be to a cue's district to trigger it
const MUTE_STORAGE_KEY = "audio_muted";
const BASE_VOLUME = 0.35;

interface ResolvedCue extends AudioCue {
  coords: [number, number];
}

function isMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function setMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_STORAGE_KEY, String(muted));
  } catch {
    /* session-only if storage unavailable */
  }
}

export async function initAmbientAudio(map: maplibregl.Map, timeline: Timeline): Promise<void> {
  if (timeline.audio.length === 0) return;

  const cues: ResolvedCue[] = [];
  for (const cue of timeline.audio) {
    const coords = await resolveDistrictLocation(cue.district);
    if (!coords) {
      console.warn(`[audio] could not resolve district "${cue.district}" for loop "${cue.loop_id}"`);
      continue;
    }
    cues.push({ ...cue, coords });
  }
  if (cues.length === 0) return;

  const playerA = new Audio();
  const playerB = new Audio();
  for (const p of [playerA, playerB]) {
    p.loop = true;
    p.volume = 0;
    p.preload = "auto";
  }
  let active = playerA;
  let inactive = playerB;
  let currentLoopId: string | null = null;
  let unlocked = false;
  let muted = isMuted();

  function applyMuteToVolumeTargets(): void {
    active.volume = muted ? 0 : BASE_VOLUME;
  }

  function crossfadeTo(loopId: string | null): void {
    if (loopId === currentLoopId) return;
    currentLoopId = loopId;

    const fadeStart = performance.now();
    const startActiveVol = active.volume;

    if (loopId) {
      inactive.src = `/audio/${loopId}.mp3`;
      inactive.currentTime = 0;
      inactive.volume = 0;
      if (unlocked && !muted) void inactive.play().catch(() => {});
    }

    function step(now: number): void {
      const t = Math.min(1, (now - fadeStart) / CROSSFADE_MS);
      active.volume = startActiveVol * (1 - t);
      if (loopId) inactive.volume = muted ? 0 : BASE_VOLUME * t;
      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        active.pause();
        if (loopId) {
          [active, inactive] = [inactive, active];
        }
      }
    }
    requestAnimationFrame(step);
  }

  function nearestCue(): ResolvedCue | null {
    const center = map.getCenter();
    const now = new Date();
    let best: ResolvedCue | null = null;
    let bestDist = Infinity;
    for (const cue of cues) {
      if (now < new Date(cue.from) || now >= new Date(cue.until)) continue;
      const d = Math.hypot(center.lng - cue.coords[0], center.lat - cue.coords[1]);
      if (d < bestDist) {
        bestDist = d;
        best = cue;
      }
    }
    return best && bestDist <= ACTIVE_RADIUS_DEG ? best : null;
  }

  function reevaluate(): void {
    const cue = nearestCue();
    crossfadeTo(cue ? cue.loop_id : null);
  }

  map.on("moveend", reevaluate);

  const unlock = () => {
    if (unlocked) return;
    unlocked = true;
    applyMuteToVolumeTargets();
    reevaluate();
    window.removeEventListener("click", unlock);
    window.removeEventListener("keydown", unlock);
    window.removeEventListener("touchstart", unlock);
  };
  window.addEventListener("click", unlock, { passive: true });
  window.addEventListener("keydown", unlock);
  window.addEventListener("touchstart", unlock, { passive: true });

  const muteBtn = document.getElementById("audio-mute-toggle");
  if (muteBtn) {
    muteBtn.textContent = muted ? "🔇" : "🔊";
    muteBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      muted = !muted;
      setMuted(muted);
      muteBtn.textContent = muted ? "🔇" : "🔊";
      active.volume = muted ? 0 : BASE_VOLUME;
      if (!muted && unlocked && currentLoopId) void active.play().catch(() => {});
    });
  }
}
