/**
 * The agent detail drawer — click target for character marks. Same
 * document-treatment vocabulary as recordDialog.ts (imperial vs. note
 * seal, picked from the agent's faction) but laid out as a sliding
 * side drawer with tabs, since an agent carries more facets (status,
 * background, a same-day log) than a single record fragment. Unlike
 * the modal record dialog, the map stays live behind it — clicking
 * the map elsewhere closes it, same as clicking away.
 */
import type maplibregl from "maplibre-gl";
import { sealMarkup } from "./recordDialog";

export interface AgentDialogStatus {
  location: string;
  objective: string;
  task: string;
}

export interface AgentDialogEvent {
  time: string;
  description: string;
}

export interface AgentDialogEntry {
  name: string;
  occupation: string;
  home: string;
  doc_type: "imperial" | "note";
  status: AgentDialogStatus;
  tells: string[];
  recentEvents: AgentDialogEvent[];
}

export interface AgentDialog {
  open(entry: AgentDialogEntry): void;
}

let singleton: AgentDialog | null = null;

type TabId = "status" | "character" | "events";
const TABS: { id: TabId; label: string }[] = [
  { id: "status", label: "Status" },
  { id: "character", label: "Character" },
  { id: "events", label: "Recent Events" }
];

function fieldBlock(label: string, valueEl: HTMLElement): HTMLDivElement {
  const wrap = document.createElement("div");
  wrap.className = "agent-dialog__field";
  const l = document.createElement("div");
  l.className = "agent-dialog__field-label";
  l.textContent = label;
  wrap.append(l, valueEl);
  return wrap;
}

function textValue(text: string, bold = false): HTMLDivElement {
  const v = document.createElement("div");
  v.className = bold ? "agent-dialog__field-value agent-dialog__field-value--bold" : "agent-dialog__field-value";
  v.textContent = text;
  return v;
}

export function createAgentDialog(map: maplibregl.Map): AgentDialog {
  if (singleton) return singleton;

  const dialog = document.createElement("div");
  dialog.className = "agent-dialog";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-label", "Character record");

  const header = document.createElement("div");
  header.className = "agent-dialog__header";

  const seal = document.createElement("div");
  seal.className = "agent-dialog__seal";

  const heading = document.createElement("div");
  const name = document.createElement("h2");
  name.className = "agent-dialog__name";
  const occupation = document.createElement("div");
  occupation.className = "agent-dialog__occupation";
  heading.append(name, occupation);

  const close = document.createElement("button");
  close.type = "button";
  close.className = "agent-dialog__close";
  close.setAttribute("aria-label", "Close");
  close.textContent = "×";

  header.append(seal, heading, close);

  const tabBar = document.createElement("div");
  tabBar.className = "agent-dialog__tabs";
  const tabButtons = new Map<TabId, HTMLButtonElement>();
  for (const tab of TABS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "agent-dialog__tab";
    btn.textContent = tab.label;
    btn.addEventListener("click", () => setActiveTab(tab.id));
    tabBar.append(btn);
    tabButtons.set(tab.id, btn);
  }

  const content = document.createElement("div");
  content.className = "agent-dialog__content";

  const panes = new Map<TabId, HTMLDivElement>();
  for (const tab of TABS) {
    const pane = document.createElement("div");
    pane.className = "agent-dialog__pane";
    panes.set(tab.id, pane);
    content.append(pane);
  }

  dialog.append(header, tabBar, content);
  document.body.append(dialog);

  function setActiveTab(id: TabId): void {
    for (const [tid, btn] of tabButtons) btn.classList.toggle("active", tid === id);
    for (const [tid, pane] of panes) pane.classList.toggle("active", tid === id);
  }

  const hide = () => dialog.classList.remove("show");
  close.addEventListener("click", (e) => {
    e.stopPropagation();
    hide();
  });
  dialog.addEventListener("click", (e) => e.stopPropagation());
  // The map stays live behind the drawer — clicking it elsewhere (not on
  // another mark, which stops propagation before this fires) closes it.
  map.on("click", hide);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hide();
  });

  singleton = {
    open(entry: AgentDialogEntry) {
      dialog.classList.remove("imperial", "note");
      dialog.classList.add(entry.doc_type);
      seal.innerHTML = sealMarkup(entry.doc_type);
      name.textContent = entry.name;
      occupation.textContent = entry.occupation;

      const statusPane = panes.get("status")!;
      statusPane.replaceChildren(
        fieldBlock("Current Location", textValue(entry.status.location, true)),
        fieldBlock("Active Objective", textValue(entry.status.objective)),
        fieldBlock("Current Task", textValue(entry.status.task))
      );

      const characterPane = panes.get("character")!;
      const tellsWrap = document.createElement("div");
      tellsWrap.className = "agent-dialog__chips";
      for (const tell of entry.tells) {
        const chip = document.createElement("span");
        chip.className = "list-chip";
        chip.textContent = tell;
        tellsWrap.append(chip);
      }
      characterPane.replaceChildren(
        fieldBlock("Occupation", textValue(entry.occupation)),
        fieldBlock("Home", textValue(entry.home)),
        fieldBlock("Known Tells", tellsWrap)
      );

      const eventsPane = panes.get("events")!;
      if (entry.recentEvents.length === 0) {
        eventsPane.replaceChildren(textValue("Nothing recorded yet today."));
      } else {
        const list = document.createElement("div");
        list.className = "agent-dialog__events";
        for (const ev of entry.recentEvents) {
          const card = document.createElement("div");
          card.className = "event-card";
          const time = document.createElement("div");
          time.className = "event-time";
          time.textContent = ev.time;
          const desc = document.createElement("div");
          desc.className = "event-description";
          desc.textContent = ev.description;
          card.append(time, desc);
          list.append(card);
        }
        eventsPane.replaceChildren(list);
      }

      setActiveTab("status");
      dialog.classList.add("show");
    }
  };
  return singleton;
}
