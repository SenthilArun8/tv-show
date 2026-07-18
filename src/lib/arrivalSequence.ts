import type maplibregl from "maplibre-gl";
import * as THREE from "three";
import { persistStoredMode } from "./chrome";
import { getWorldCameraPose } from "./map";
import type { Timeline } from "./timeline";

class ThreeCloudController {
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  renderer: THREE.WebGLRenderer;
  material: THREE.ShaderMaterial;
  mesh: THREE.Mesh;
  canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();

    // Use OrthographicCamera for a full-screen volumetric raymarching quad
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: false,
      alpha: false
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    // Full-screen vertex shader passing texture coordinates
    const vertexShader = `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position, 1.0);
      }
    `;

    // Raymarching fragment shader rendering fluffy volumetric white clouds in GLSL 1.00
    const fragmentShader = `
      uniform vec2 u_resolution;
      uniform float u_time;
      uniform float u_opacity;

      // Hash generator for procedural 3D noise
      float hash(vec3 p) {
        p = fract(p * 0.3183099 + .1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      // Procedural 3D noise
      float noise(in vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
                       mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                       mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }

      // Fractional Brownian Motion for cloud detail
      float fbm(in vec3 p) {
        float v = 0.0;
        float a = 0.5;
        vec3 shift = vec3(100.0);
        for (int i = 0; i < 4; ++i) {
          v += a * noise(p);
          p = p * 2.5 + shift;
          a *= 0.5;
        }
        return v;
      }

      // Density mapping of volumetric clouds
      float map(in vec3 p) {
        // Multi-frequency noise structure for billowy shapes
        float n = fbm(p * 0.28 + vec3(u_time * 0.05, 0.0, u_time * 0.08));
        
        // Z clustering creates separate cloud layers/banks as we move along Z
        float zCluster = sin(p.z * 0.15) * 0.5 + 0.5;
        
        // Horizontal constraint + noise details
        float d = 0.2 - p.y * 0.12 + 0.65 * n;
        
        // Modulate by Z clustering to create wispy variation and distinct cloud passages
        float density = smoothstep(0.2, 0.85, d * zCluster);
        
        return density;
      }

      void main() {
        vec2 uv = gl_FragCoord.xy / u_resolution.xy;
        vec2 p = uv * 2.0 - 1.0;
        p.x *= u_resolution.x / u_resolution.y;

        // Fly-through: ray origin moves along Z path
        vec3 ro = vec3(0.0, 1.3, u_time * 2.5);
        vec3 rd = normalize(vec3(p, 1.5));

        vec4 sum = vec4(0.0);
        float t = 0.0;
        vec3 lightDir = normalize(vec3(0.5, 0.8, 0.3));

        // Raymarching steps
        for (int i = 0; i < 45; i++) {
          if (sum.a > 0.99) break;

          vec3 pos = ro + t * rd;
          float density = map(pos);

          if (density > 0.01) {
            // Self-shadowing
            float shadowDist = 0.3;
            float shadowDensity = map(pos + lightDir * shadowDist);
            float shadow = exp(-shadowDensity * 3.5);

            // Shading in beautiful white/light grey cloud colors with blueish shadows
            vec3 cloudCol = mix(vec3(0.68, 0.74, 0.82), vec3(0.98, 0.98, 1.0), shadow);
            
            float alpha = density * 0.18;
            sum.rgb += cloudCol * alpha * (1.0 - sum.a);
            sum.a += alpha * (1.0 - sum.a);
          }

          t += 0.25;
        }

        // Sky/Background color starts solid light-blueish white, then dissolves to reveal the map
        vec3 skyBg = vec3(0.85, 0.90, 0.95);
        float bgAlpha = (1.0 - smoothstep(1.5, 3.5, u_time));
        
        vec3 col = mix(skyBg, sum.rgb, sum.a);
        float alpha = max(sum.a, bgAlpha) * u_opacity;

        gl_FragColor = vec4(col, alpha);
      }
    `;

    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        u_resolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
        u_time: { value: 0 },
        u_opacity: { value: 1 }
      }
    });

    const geom = new THREE.PlaneGeometry(2, 2);
    this.mesh = new THREE.Mesh(geom, this.material);
    this.scene.add(this.mesh);
  }

  resize() {
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.material.uniforms.u_resolution.value.set(window.innerWidth, window.innerHeight);
  }

  update(sec: number, _maxSec: number, opacity: number) {
    this.material.uniforms.u_time.value = sec;
    this.material.uniforms.u_opacity.value = opacity;
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.renderer.dispose();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}


const FULL_DURATION_MS = 8500;
const SHORT_DURATION_MS = 2500;
const REDUCED_DURATION_MS = 1200;
const DAY_MS = 24 * 60 * 60 * 1000;
const ARRIVAL_LAST_FULL_KEY = "arrival_last_full_at";
const ARRIVAL_SHORT_SESSION_KEY = "arrival_short_played";
const FORCED_FULL_QUERY = "intro";
const MAIN_THREAD_ID = "thread_main_s1";

type ArrivalVariant = "full" | "short" | "reduced" | "none";
type SwellCue = "swell.in" | "swell.peak" | "swell.settle";

interface FogElements {
  root: HTMLDivElement;
  near: HTMLDivElement;
  mid: HTMLDivElement;
  far: HTMLDivElement;
  title: HTMLDivElement;
  canvas: HTMLCanvasElement;
}



interface ArrivalOptions {
  map: maplibregl.Map;
  timelinePromise: Promise<Timeline | null>;
  onArrivalSwell?: (cue: SwellCue) => void;
}

export function onArrivalSwell(_cue: SwellCue): void {
  // No-op hook slot for future audio integration.
}

function normalize(t: number, start: number, end: number): number {
  if (end <= start) return 1;
  return Math.max(0, Math.min(1, (t - start) / (end - start)));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function cubicBezier(x1: number, y1: number, x2: number, y2: number, t: number): number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (u: number) => ((ax * u + bx) * u + cx) * u;
  const sampleY = (u: number) => ((ay * u + by) * u + cy) * u;
  const sampleDX = (u: number) => (3 * ax * u + 2 * bx) * u + cx;

  let u = t;
  for (let i = 0; i < 8; i++) {
    const x = sampleX(u) - t;
    const dx = sampleDX(u);
    if (Math.abs(x) < 1e-5 || Math.abs(dx) < 1e-5) break;
    u -= x / dx;
  }
  u = Math.max(0, Math.min(1, u));
  return sampleY(u);
}

function chooseVariant(): ArrivalVariant {
  const params = new URLSearchParams(window.location.search);
  if (params.get(FORCED_FULL_QUERY) === "full") return "full";
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return "reduced";

  const now = Date.now();
  const lastFull = Number(localStorage.getItem(ARRIVAL_LAST_FULL_KEY) ?? "0");
  const fullExpired = !lastFull || now - lastFull >= DAY_MS;
  if (fullExpired) return "full";

  const shortPlayed = sessionStorage.getItem(ARRIVAL_SHORT_SESSION_KEY) === "1";
  return shortPlayed ? "none" : "short";
}

function markVariantPlayed(variant: ArrivalVariant): void {
  if (variant === "full") {
    const now = String(Date.now());
    localStorage.setItem(ARRIVAL_LAST_FULL_KEY, now);
    sessionStorage.removeItem(ARRIVAL_SHORT_SESSION_KEY);
    return;
  }
  if (variant === "short") {
    sessionStorage.setItem(ARRIVAL_SHORT_SESSION_KEY, "1");
  }
}

function createFogElements(): FogElements {
  const root = document.createElement("div");
  root.id = "arrival-sequence";

  const canvas = document.createElement("canvas");
  canvas.id = "arrival-canvas";

  const far = document.createElement("div");
  far.className = "arrival-fog-layer arrival-fog-layer--far";
  const mid = document.createElement("div");
  mid.className = "arrival-fog-layer arrival-fog-layer--mid";
  const near = document.createElement("div");
  near.className = "arrival-fog-layer arrival-fog-layer--near";
  const title = document.createElement("div");
  title.id = "arrival-title";
  title.textContent = "THE TETHERED ARCHIPELAGO";

  root.append(canvas, far, mid, near, title);
  document.body.appendChild(root);
  return { root, near, mid, far, title, canvas };
}

function styleFogLayer(el: HTMLElement, x: number, y: number, scale: number, opacity: number): void {
  el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(3)})`;
  el.style.opacity = String(Math.max(0, Math.min(1, opacity)));
}

function setChromeOpacity(el: HTMLElement | null, opacity: number): void {
  if (!el) return;
  el.style.opacity = String(Math.max(0, Math.min(1, opacity)));
}





function startIdleFogDrift(fog: FogElements): () => void {
  let raf = 0;
  let start = performance.now();
  const tick = (now: number) => {
    const t = (now - start) / 1000;
    styleFogLayer(fog.far, Math.sin(t * 0.06) * 10, Math.cos(t * 0.04) * 8, 1.08, 0.14);
    styleFogLayer(fog.mid, Math.sin(t * 0.1) * 16, Math.cos(t * 0.07) * 12, 1.12, 0.12);
    styleFogLayer(fog.near, 0, 280, 1.16, 0);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}

export async function runArrivalSequence(options: ArrivalOptions): Promise<void> {
  const { map } = options;
  const variant = chooseVariant();
  markVariantPlayed(variant);

  const clockChip = document.getElementById("clock-chip") as HTMLElement | null;
  const audioBar = document.getElementById("audio-bar") as HTMLElement | null;
  const audioText = document.getElementById("audio-text") as HTMLElement | null;
  const modeChip = document.getElementById("thread-selector") as HTMLElement | null;
  const subtitle = document.getElementById("subtitle") as HTMLElement | null;
  const quickActions = document.getElementById("quick-actions") as HTMLElement | null;

  document.body.classList.add("arrival-active");
  const fog = createFogElements();

  let threeController: ThreeCloudController | null = null;
  if (variant === "full" || variant === "short") {
    try {
      threeController = new ThreeCloudController(fog.canvas);
      // Hide the legacy CSS fog layers when Three.js is active
      fog.far.style.display = "none";
      fog.mid.style.display = "none";
      fog.near.style.display = "none";
    } catch (err) {
      console.warn("[arrival] failed to initialize Three.js volumetric clouds, fallback to CSS", err);
    }
  }

  const handleResize = () => {
    if (threeController) threeController.resize();
  };
  window.addEventListener("resize", handleResize);

  const worldPose = getWorldCameraPose(map);
  map.jumpTo({ center: worldPose.center, zoom: worldPose.zoom });



  const disableMapInteractions = () => {
    map.dragPan.disable();
    map.scrollZoom.disable();
    map.doubleClickZoom.disable();
    map.boxZoom.disable();
    map.keyboard.disable();
    map.touchZoomRotate.disable();
  };
  const enableMapInteractions = () => {
    map.dragPan.enable();
    map.scrollZoom.enable();
    map.doubleClickZoom.enable();
    map.boxZoom.enable();
    map.keyboard.enable();
    map.touchZoomRotate.enable();
  };
  disableMapInteractions();

  let skipRequested = false;
  const skipEvents = ["pointerdown", "keydown", "wheel", "touchstart", "mousedown"];
  const onSkipInput = () => {
    skipRequested = true;
  };
  const onMapError = () => {
    skipRequested = true;
  };
  skipEvents.forEach((type) => window.addEventListener(type, onSkipInput, { capture: true, passive: true }));
  map.on("error", onMapError);

  const duration =
    variant === "full" ? FULL_DURATION_MS : variant === "short" ? SHORT_DURATION_MS : variant === "reduced" ? REDUCED_DURATION_MS : 0;

  const captionLine = "rain on wooden docks";
  let emittedIn = false;
  let emittedPeak = false;
  let emittedSettle = false;

  const chromeEls = [clockChip, audioBar, modeChip, subtitle, quickActions];

  const cleanup = () => {
    window.removeEventListener("resize", handleResize);
    skipEvents.forEach((type) => window.removeEventListener(type, onSkipInput, true));
    map.off("error", onMapError);
    enableMapInteractions();
    document.body.classList.remove("arrival-active");
    for (const el of chromeEls) {
      if (el) el.style.opacity = "";
    }
    if (threeController) {
      threeController.dispose();
      threeController = null;
    }
    // Completely remove the fog/sequence elements container from the DOM
    if (fog.root && fog.root.parentNode) {
      fog.root.parentNode.removeChild(fog.root);
    }
  };

  const applyFinalState = async () => {
    if (audioText) audioText.textContent = "low drone";
    if (modeChip) modeChip.textContent = "ROAMING";
    persistStoredMode({ mode: "roam", threadId: MAIN_THREAD_ID });

    map.jumpTo({ center: worldPose.center, zoom: worldPose.zoom });

    styleFogLayer(fog.far, 0, 0, 1.08, 0.14);
    styleFogLayer(fog.mid, 0, 0, 1.12, 0.12);
    styleFogLayer(fog.near, 0, 280, 1.16, 0);
    fog.title.style.opacity = "0";
    fog.title.style.transform = "translate3d(-50%, -50%, 0)";
    fog.canvas.style.opacity = "0";
    map.getContainer().style.filter = ""; 
    setChromeOpacity(clockChip, 0.28);
    setChromeOpacity(audioBar, 0.28);
    setChromeOpacity(modeChip, 0.28);
    setChromeOpacity(subtitle, 0.28);
    setChromeOpacity(quickActions, 0.28);
  };

  if (duration === 0) {
    startIdleFogDrift(fog);
    cleanup();
    return;
  }

  // ---- Curves ------------------------------
  const inkCurve = (p: number) => cubicBezier(0.22, 0.61, 0.36, 1, p); 
  const titleInCurve = (p: number) => cubicBezier(0, 0, 0.58, 1, p); 
  const titleOutCurve = (p: number) => cubicBezier(0.42, 0, 1, 1, p); 
  const cssEase = (p: number) => cubicBezier(0.25, 0.1, 0.25, 1, p); 

  interface ChannelState {
    farX: number; farY: number; farO: number;
    midX: number; midY: number; midO: number;
    nearX: number; nearY: number; nearO: number;
    titleO: number; titleBlur: number; titleY: number;
    mapBlur: number;
    clockO: number; audioO: number; modeO: number; subtitleO: number; quickO: number;
    canvasO: number;
  }

  const mapEl = map.getContainer();

  const endState = (): ChannelState => ({
    farX: 0, farY: 0, farO: 0.14,
    midX: 0, midY: 0, midO: 0.12,
    nearX: 0, nearY: 280, nearO: 0,
    titleO: 0, titleBlur: 8, titleY: 0,
    mapBlur: 0,
    clockO: 0.28, audioO: 0.28, modeO: 0.28, subtitleO: 0.28, quickO: 0.28,
    canvasO: 0
  });

  let lastCam: { lng: number; lat: number; zoom: number } | null = null;
  const render = (s: ChannelState, cam: { lng: number; lat: number; zoom: number }) => {
    styleFogLayer(fog.far, s.farX, s.farY, 1.08, s.farO);
    styleFogLayer(fog.mid, s.midX, s.midY, 1.12, s.midO);
    styleFogLayer(fog.near, s.nearX, s.nearY, 1.16, s.nearO);
    fog.canvas.style.opacity = String(Math.max(0, Math.min(1, s.canvasO)));
    fog.title.style.opacity = String(Math.max(0, Math.min(1, s.titleO)));
    fog.title.style.filter = `blur(${s.titleBlur.toFixed(2)}px)`;
    fog.title.style.transform = `translate3d(-50%, calc(-50% + ${s.titleY.toFixed(2)}px), 0)`;
    mapEl.style.filter = s.mapBlur > 0.05 ? `blur(${s.mapBlur.toFixed(2)}px)` : "";
    setChromeOpacity(clockChip, s.clockO);
    setChromeOpacity(audioBar, s.audioO);
    setChromeOpacity(modeChip, s.modeO);
    setChromeOpacity(subtitle, s.subtitleO);
    setChromeOpacity(quickActions, s.quickO);
    if (!lastCam || Math.abs(cam.lng - lastCam.lng) > 1e-7 || Math.abs(cam.lat - lastCam.lat) > 1e-7 || Math.abs(cam.zoom - lastCam.zoom) > 1e-7) {
      map.jumpTo({ center: [cam.lng, cam.lat], zoom: cam.zoom });
      lastCam = cam;
    }
  };

  const computeFull = (sec: number): { s: ChannelState; cam: { lng: number; lat: number; zoom: number } } => {
    // 0s to 4.5s: Three.js clouds flight sequence
    // 4.0s to 5.2s: emerging from last cloud (canvas opacity fades to 0)
    const canvasO = 1.0 - normalize(sec, 4.0, 5.2);

    // Title fades in and out of the map
    // Fades in 5.2s -> 6.0s, holds until 6.6s, fades out 6.6s -> 8.2s
    const titleIn = titleInCurve(normalize(sec, 5.2, 6.0));
    const titleOut = titleOutCurve(normalize(sec, 6.6, 8.2));
    const titleVisible = sec >= 5.2 && sec < 8.3;

    // Chrome elements fade in from 7.5s -> 8.5s
    const chromeFade = cssEase(normalize(sec, 7.5, 8.5));
    const captionFade = cssEase(normalize(sec, 1.0, 2.4));

    return {
      s: {
        farX: 0, farY: 0, farO: 0.14,
        midX: 0, midY: 0, midO: 0.12,
        nearX: 0, nearY: 280, nearO: 0,
        titleO: titleVisible ? titleIn * (1 - titleOut) : 0,
        titleBlur: lerp(8, 0, titleIn) + lerp(0, 8, titleOut),
        titleY: lerp(4, 0, titleIn),
        mapBlur: sec < 4.0 ? 5 : 5 * (1 - inkCurve(normalize(sec, 4.0, 5.2))),
        clockO: 0.28 * chromeFade,
        audioO: 0.28 * Math.max(chromeFade, captionFade),
        modeO: 0.28 * chromeFade,
        subtitleO: 0.28 * chromeFade,
        quickO: 0.28 * chromeFade,
        canvasO: canvasO
      },
      cam: {
        lng: worldPose.center[0],
        lat: worldPose.center[1],
        zoom: worldPose.zoom
      }
    };
  };

  const computeShort = (sec: number): { s: ChannelState; cam: { lng: number; lat: number; zoom: number } } => {
    // Short variant: Three.js clouds for 1.5s, zoom descent over same period
    const canvasO = 1.0 - normalize(sec, 1.2, 2.0);
    return {
      s: {
        farX: 0, farY: 0, farO: 0.14,
        midX: 0, midY: 0, midO: 0.12,
        nearX: 0, nearY: 280, nearO: 0,
        titleO: 0, titleBlur: 8, titleY: 0,
        mapBlur: sec < 1.0 ? 3 : 3 * (1 - inkCurve(normalize(sec, 1.0, 2.0))),
        clockO: 0.28, audioO: 0.28, modeO: 0.28, subtitleO: 0.28, quickO: 0.28,
        canvasO: canvasO
      },
      cam: {
        lng: worldPose.center[0],
        lat: worldPose.center[1],
        zoom: worldPose.zoom
      }
    };
  };

  const computeReduced = (sec: number): { s: ChannelState; cam: { lng: number; lat: number; zoom: number } } => {
    const p = normalize(sec, 0, 1.2);
    const ink = inkCurve(p);
    return {
      s: {
        farX: 0, farY: 0, farO: lerp(0.85, 0.14, p),
        midX: 0, midY: 0, midO: lerp(0.22, 0.12, p),
        nearX: 0, nearY: 280, nearO: 0,
        titleO: 1 - ink, titleBlur: lerp(3, 8, ink), titleY: 0,
        mapBlur: 4 * (1 - ink),
        clockO: 0.28,
        audioO: 0.28 * cssEase(p), modeO: 0.28 * cssEase(p), subtitleO: 0.28 * cssEase(p), quickO: 0.28 * cssEase(p),
        canvasO: 0
      },
      cam: { lng: worldPose.center[0], lat: worldPose.center[1], zoom: worldPose.zoom }
    };
  };

  const compute = variant === "full" ? computeFull : variant === "short" ? computeShort : computeReduced;

  const blendState = (a: ChannelState, b: ChannelState, k: number): ChannelState => {
    const out = {} as ChannelState;
    for (const key of Object.keys(a) as (keyof ChannelState)[]) {
      out[key] = lerp(a[key], b[key], k);
    }
    return out;
  };

  const SKIP_CROSSFADE_MS = 350;
  let skipping = false;
  let skipStartedAt = 0;
  let frozen: ChannelState | null = null;
  let lastState: ChannelState | null = null;

  let start = 0;
  await new Promise<void>((resolve) => {
    const frame = async (now: number) => {
      if (start === 0) start = now;
      const t = Math.max(0, Math.min(duration, now - start));
      const sec = t / 1000;

      if (skipRequested && !skipping) {
        skipping = true;
        skipStartedAt = now;
        frozen = lastState ?? compute(0).s;
        if (modeChip) modeChip.textContent = "ROAMING"; 
        map.jumpTo({ center: worldPose.center, zoom: worldPose.zoom });
        lastCam = { lng: worldPose.center[0], lat: worldPose.center[1], zoom: worldPose.zoom };
      }

      if (skipping && frozen) {
        const k = cssEase(normalize(now - skipStartedAt, 0, SKIP_CROSSFADE_MS));
        render(blendState(frozen, endState(), k), { lng: worldPose.center[0], lat: worldPose.center[1], zoom: worldPose.zoom });
        if (now - skipStartedAt >= SKIP_CROSSFADE_MS) {
          if (!emittedSettle) {
            emittedSettle = true;
            (options.onArrivalSwell ?? onArrivalSwell)("swell.settle");
          }
          await applyFinalState();
          resolve();
          return;
        }
        requestAnimationFrame((next) => {
          void frame(next);
        });
        return;
      }

      if (variant === "full") {
        if (!emittedIn && sec >= 1) {
          emittedIn = true;
          (options.onArrivalSwell ?? onArrivalSwell)("swell.in");
        }
        if (!emittedPeak && sec >= 4.0) {
          emittedPeak = true;
          (options.onArrivalSwell ?? onArrivalSwell)("swell.peak");
        }
      }
      if (!emittedSettle && sec >= duration / 1000 - 0.6) {
        emittedSettle = true;
        (options.onArrivalSwell ?? onArrivalSwell)("swell.settle");
      }

      const { s, cam } = compute(sec);
      render(s, cam);
      lastState = s;

      // Update Three.js Cloud scene loop
      if (threeController && !skipping) {
        // Full variant does clouds for 4.5s; short variant does clouds for 1.5s
        const maxCloudsSec = variant === "full" ? 4.5 : 1.5;
        threeController.update(sec, maxCloudsSec, s.canvasO);
      }

      if (variant === "full") {
        if (audioText) {
          if (sec < 1) {
            audioText.textContent = "";
          } else if (sec < 2.4) {
            const chars = Math.floor(lerp(0, captionLine.length, normalize(sec, 1, 2.4)));
            audioText.textContent = captionLine.slice(0, chars);
          } else if (sec < 5.6) {
            audioText.textContent = captionLine;
          } else {
            audioText.textContent = "low drone";
          }
        }
        if (modeChip) {
          modeChip.textContent = sec >= 7.5 ? "ROAMING" : "";
        }
      } else {
        if (audioText) audioText.textContent = "low drone";
        if (modeChip) modeChip.textContent = "ROAMING";
      }

      if (t >= duration) {
        await applyFinalState();
        resolve();
        return;
      }
      requestAnimationFrame((next) => {
        void frame(next);
      });
    };

    requestAnimationFrame((now) => {
      void frame(now);
    });
  });

  startIdleFogDrift(fog);
  cleanup();
}
