/**
 * R4 / addendum §4.3: Chronicle Discrepancy Highlighting. Renders the
 * public world log (bulletins_current.json — fixture for now, director
 * pass generates these for real in M2+). Each bulletin carries a
 * hidden `contradicts: [event_ids]`; client-side, cross-reference
 * against the viewer's own `witnessed` journal (localStorage) — if the
 * viewer personally saw the thing a bulletin contradicts/omits, that
 * line renders with a subtle "wrongness" treatment. Only for what YOU
 * witnessed — two viewers read the same Record differently.
 */

import { worldTime } from "./worldClock";

const WITNESSED_KEY = "witnessed";

interface Bulletin {
  id: string;
  headline: string;
  body: string;
  contradicts: string[];
  /** Round 6: in-world ISO — omit for "always on". A bulletin about a sweep that hasn't happened yet stays out of the Record until it has. */
  activates_at?: string;
}

function getWitnessed(): Set<string> {
  try {
    const raw = localStorage.getItem(WITNESSED_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

let pageEl: HTMLElement | null = null;

function buildPage(): HTMLElement {
  const overlay = document.createElement("div");
  overlay.id = "chronicle-page";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-label", "Chronicle");

  const panel = document.createElement("div");
  panel.className = "chronicle-panel";

  const header = document.createElement("div");
  header.className = "chronicle-header";
  const title = document.createElement("h1");
  title.textContent = "The Chronicle";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "chronicle-close";
  close.setAttribute("aria-label", "Close");
  close.textContent = "×";
  header.append(title, close);

  const list = document.createElement("div");
  list.className = "chronicle-list";

  panel.append(header, list);
  overlay.append(panel);
  document.body.append(overlay);

  const hide = () => overlay.classList.remove("show");
  close.addEventListener("click", hide);
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) hide();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hide();
  });

  return overlay;
}

async function populate(overlay: HTMLElement): Promise<void> {
  const list = overlay.querySelector(".chronicle-list");
  if (!list) return;

  const res = await fetch("/bulletins_current.json");
  if (!res.ok) {
    console.warn(`[chronicle] failed to fetch bulletins_current.json: ${res.status}`);
    return;
  }
  const data = (await res.json()) as { bulletins: Bulletin[] };
  const witnessed = getWitnessed();
  const now = worldTime(new Date()).date.getTime();

  list.innerHTML = "";
  for (const bulletin of data.bulletins) {
    if (bulletin.activates_at && now < new Date(bulletin.activates_at).getTime()) continue;
    const wrong = bulletin.contradicts.some((id) => witnessed.has(id));

    const entry = document.createElement("div");
    entry.className = "bulletin" + (wrong ? " bulletin--wrong" : "");

    const headline = document.createElement("h2");
    headline.className = "bulletin__headline";
    headline.textContent = bulletin.headline;

    const body = document.createElement("p");
    body.className = "bulletin__body";
    body.textContent = bulletin.body;

    entry.append(headline, body);
    list.appendChild(entry);
  }
}

export function initChronicle(): void {
  const trigger = document.getElementById("chronicle-trigger");
  if (!trigger) return;

  trigger.addEventListener("click", () => {
    if (!pageEl) pageEl = buildPage();
    void populate(pageEl);
    pageEl.classList.add("show");
  });
}
