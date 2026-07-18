import maplibregl from "maplibre-gl";

/**
 * A4: chrome reveal behavior. Every `.chrome` element (clock, subtitle,
 * audio bar, thread selector) sits at --chrome-idle by default; any
 * mousemove eases the whole apparatus up to --chrome-hover, receding
 * again after ~2.5s of no movement — "the apparatus withdraws while
 * you watch the world" (Design §4.7).
 */
const IDLE_DELAY_MS = 2500;

export function initChromeReveal(): void {
  // Defensive: the arrival sequence's cleanup removes this class itself;
  // this fallback guarantees chrome can never be stranded hidden if the
  // sequence failed partway (initChromeReveal runs via .finally()).
  document.body.classList.remove("arrival-active");

  let idleTimer: ReturnType<typeof setTimeout> | undefined;

  const reveal = () => {
    document.body.classList.add("chrome-active");
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      document.body.classList.remove("chrome-active");
    }, IDLE_DELAY_MS);
  };

  window.addEventListener("mousemove", reveal, { passive: true });
  window.addEventListener("touchstart", reveal, { passive: true });
}

/**
 * B6 (addendum §4.4): Threads / follow mode. The bottom-right chrome
 * slot is the thread selector (`FOLLOWING › THE CREW` / `ROAMING`).
 * M0/M1 ships ONE hand-authored thread ("The Crew") with camera
 * easing between its agents; any manual map grab exits to Roam.
 * First-ever visit defaults to following the main thread; returning
 * visitors resume their last mode.
 */
export interface ThreadManifest {
  id: string;
  title: string;
  kind: "authored" | "emergent" | "concluded";
  line: string;
  agents: string[];
  beats: string[];
  status: string;
}

export const MODE_STORAGE_KEY = "viewer_mode";
const FOLLOW_STEP_MS = 5000;
const FOLLOW_EASE_MS = 2600;
export const FOLLOW_ZOOM = 8;

export interface StoredMode {
  mode: "follow" | "roam";
  threadId?: string;
}

function readStoredMode(): StoredMode | null {
  try {
    const raw = localStorage.getItem(MODE_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeStoredMode(mode: StoredMode): void {
  try {
    localStorage.setItem(MODE_STORAGE_KEY, JSON.stringify(mode));
  } catch {
    /* session-only fallback if storage is unavailable */
  }
}

export function persistStoredMode(mode: StoredMode): void {
  writeStoredMode(mode);
}

interface ThreadInitOptions {
  deferFollowUntil?: Promise<void>;
}

export async function initThreads(
  map: maplibregl.Map,
  getAgentPosition: (agentId: string) => [number, number] | null,
  options: ThreadInitOptions = {}
): Promise<void> {
  const button = document.getElementById("thread-selector");
  const list = document.getElementById("thread-list");
  if (!button || !list) return;

  // M0/M1: one hand-authored manifest. Real emergent threads (§4.4) are M2.
  let manifest: ThreadManifest | null = null;
  try {
    const res = await fetch("/threads/thread_main_s1.json");
    if (res.ok) manifest = await res.json();
  } catch {
    /* no thread manifest — selector just offers Roam */
  }

  let followTimer: ReturnType<typeof setInterval> | undefined;
  let beatIndex = 0;
  let mode: StoredMode = readStoredMode() ?? { mode: manifest ? "follow" : "roam", threadId: manifest?.id };
  let followReady = !options.deferFollowUntil;

  if (options.deferFollowUntil) {
    void options.deferFollowUntil.then(() => {
      followReady = true;
      if (mode.mode === "follow" && manifest) startFollow();
    });
  }

  const stopFollow = () => {
    if (followTimer) clearInterval(followTimer);
    followTimer = undefined;
  };

  const followStep = () => {
    if (!manifest || manifest.agents.length === 0) return;
    const agentId = manifest.agents[beatIndex % manifest.agents.length];
    beatIndex++;
    const pos = getAgentPosition(agentId);
    if (pos) {
      map.easeTo({ center: pos, zoom: FOLLOW_ZOOM, duration: FOLLOW_EASE_MS, essential: true });
    }
  };

  const startFollow = () => {
    stopFollow();
    followStep();
    followTimer = setInterval(followStep, FOLLOW_STEP_MS);
  };

  const applyMode = (next: StoredMode, persist: boolean) => {
    mode = next;
    if (persist) writeStoredMode(mode);
    button.textContent = mode.mode === "follow" && manifest ? `FOLLOWING › ${manifest.title.toUpperCase()}` : "ROAMING";
    if (mode.mode === "follow" && manifest && followReady) {
      startFollow();
    } else {
      stopFollow();
    }
    render();
  };

  const render = () => {
    list.innerHTML = "";
    const roam = document.createElement("button");
    roam.type = "button";
    roam.className = "thread-option" + (mode.mode === "roam" ? " active" : "");
    roam.textContent = "Roam (no thread)";
    roam.addEventListener("click", () => {
      closeList();
      applyMode({ mode: "roam" }, true);
    });
    list.appendChild(roam);

    if (manifest) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "thread-option" + (mode.mode === "follow" ? " active" : "");
      el.textContent = manifest.title;
      el.addEventListener("click", () => {
        closeList();
        applyMode({ mode: "follow", threadId: manifest!.id }, true);
      });
      list.appendChild(el);
    }
  };

  let open = false;
  const closeList = () => {
    open = false;
    list.classList.remove("show");
    button.setAttribute("aria-expanded", "false");
  };

  button.addEventListener("click", (e) => {
    e.stopPropagation();
    open = !open;
    list.classList.toggle("show", open);
    button.setAttribute("aria-expanded", String(open));
    if (open) render();
  });
  document.addEventListener("click", () => {
    if (open) closeList();
  });

  // Any manual map grab exits Follow — the viewer took the wheel.
  map.on("dragstart", () => {
    if (mode.mode === "follow") applyMode({ mode: "roam" }, true);
  });

  applyMode(mode, false);
}
