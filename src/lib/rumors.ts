import maplibregl from "maplibre-gl";
import { isLayerActiveAt } from "./layerRegistry";
import { bandForZoom } from "./zoomBands";
import { resolveDistrictLocation } from "./districtLocations";
import { createRecordDialog } from "./recordDialog";
import { worldTime } from "./worldClock";

/**
 * R4 / addendum §2 (Rumor Mill client side): district-anchored marks,
 * slightly more visible than discovery marks (these are gossip meant
 * to be found, not secrets), opening the same record-fragment dialog
 * system as a handwritten `.note`. Fixture-driven (rumors_current.json)
 * — the director pass generates these for real in M2+.
 *
 * Round 6: `activates_at` (in-world ISO, omit for "always on") is how a
 * ripple's rumor swaps in on schedule — e.g. the Saltwatch story
 * reaching Farwatch on D3 and The Gate a couple of days later. A
 * rumor with a future activation is fetched (so the marker exists and
 * catches up correctly for a late-joining viewer once the time
 * passes) but stays invisible/inert until then.
 */
const UNREAD_STORAGE_KEY = "rumors_unread_seen"; // same localStorage family as `witnessed`.

interface RumorFixture {
  id: string;
  district: string;
  title: string;
  body: string;
  activates_at?: string;
}

function getSeen(): Set<string> {
  try {
    const raw = localStorage.getItem(UNREAD_STORAGE_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

function markSeen(id: string): void {
  const set = getSeen();
  set.add(id);
  localStorage.setItem(UNREAD_STORAGE_KEY, JSON.stringify([...set]));
}

export async function mountRumors(map: maplibregl.Map): Promise<void> {
  const res = await fetch("/rumors_current.json");
  if (!res.ok) {
    console.warn(`[rumors] failed to fetch rumors_current.json: ${res.status}`);
    return;
  }
  const data = (await res.json()) as { rumors: RumorFixture[] };
  const seen = getSeen();
  const dialog = createRecordDialog();

  const marks: { el: HTMLButtonElement; activatesAt: number }[] = [];

  for (const rumor of data.rumors) {
    const coords = await resolveDistrictLocation(rumor.district);
    if (!coords) {
      console.warn(`[rumors] could not resolve district "${rumor.district}" for rumor "${rumor.id}"`);
      continue;
    }

    const root = document.createElement("div");
    const el = document.createElement("button");
    el.type = "button";
    el.className = "rumor-mark";
    el.setAttribute("aria-label", rumor.title);
    el.dataset.id = rumor.id;
    el.dataset.unread = seen.has(rumor.id) ? "false" : "true";
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      markSeen(rumor.id);
      el.dataset.unread = "false";
      dialog.open({ title: rumor.title, body: rumor.body, doc_type: "note" });
    });
    root.appendChild(el);

    new maplibregl.Marker({ element: root, anchor: "center" }).setLngLat(coords).addTo(map);
    marks.push({ el, activatesAt: rumor.activates_at ? new Date(rumor.activates_at).getTime() : -Infinity });
  }

  const applyVisibility = () => {
    const band = bandForZoom(map.getZoom());
    const bandActive = isLayerActiveAt("rumor-marks", band);
    const now = worldTime(new Date()).date.getTime();
    for (const { el, activatesAt } of marks) {
      const active = bandActive && now >= activatesAt;
      el.style.opacity = active ? "" : "0";
      el.style.pointerEvents = active ? "auto" : "none";
    }
  };

  map.on("zoom", applyVisibility);
  applyVisibility();
  setInterval(applyVisibility, 30_000); // catches a scheduled rumor's own activation moment, not just zoom changes.
}
