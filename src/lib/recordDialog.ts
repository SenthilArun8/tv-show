/**
 * A2.5 / R4: the record-fragment dialog — shared by discoveries and
 * rumors (both "using the record-fragment dialog system that already
 * shipped in M0", per addendum §2). Two document-type treatments:
 * handwritten `.note` (torn edge, wax seal) and official `.imperial`
 * (straight edges, violet bar, angular seal).
 */

export interface RecordEntry {
  title: string;
  body: string;
  doc_type: "imperial" | "note";
}

// A2.5: two document-type seals — Imperial records get an angular
// hex seal (canon: hard edges are only meaningful in Imperial
// contexts); handwritten notes get a rounder wax-drip seal.
const SEAL_IMPERIAL = `
  <svg viewBox="0 0 48 48" width="30" height="30" aria-hidden="true">
    <polygon points="24,3 43,13.5 43,34.5 24,45 5,34.5 5,13.5"
      fill="none" stroke="currentColor" stroke-width="1.5"/>
    <polygon points="24,13 34,18.5 34,29.5 24,35 14,29.5 14,18.5"
      fill="currentColor" opacity="0.15"/>
    <circle cx="24" cy="24" r="3" fill="currentColor"/>
  </svg>
`;
const SEAL_NOTE = `
  <svg viewBox="0 0 48 48" width="28" height="28" aria-hidden="true">
    <path d="M24 4c3 4-2 7 2 10s7-2 9 3-4 6-1 10 6 1 4 7-8 4-9 9-1 8-5 8-3-6-6-6-4 6-8 6-2-6-5-9 1-6-1-10 5-4 4-9-4-6-1-10 6 0 8-3 5-9 9-6z"
      fill="currentColor" opacity="0.85"/>
    <circle cx="24" cy="24" r="4" fill="none" stroke="#00000030" stroke-width="1"/>
  </svg>
`;

/** Shared with agentDialog.ts — same two document treatments, one visual vocabulary for "a record about someone/something". */
export function sealMarkup(doc_type: "imperial" | "note"): string {
  return doc_type === "imperial" ? SEAL_IMPERIAL : SEAL_NOTE;
}

export interface RecordDialog {
  open(entry: RecordEntry): void;
}

let singleton: RecordDialog | null = null;

/**
 * Singleton — discoveries, rumors, and anything else that opens a
 * record fragment share ONE dialog instance. Each caller used to build
 * its own overlay+dialog DOM, which left duplicate `.record` elements
 * stacked in the body (harmless individually, but ambiguous to query
 * and wasteful) — this way there's exactly one, whoever calls `.open()`
 * last wins, same as any modal.
 */
export function createRecordDialog(): RecordDialog {
  if (singleton) return singleton;

  const overlay = document.createElement("div");
  overlay.className = "discovery-dialog-overlay";
  overlay.setAttribute("role", "presentation");

  const dialog = document.createElement("div");
  dialog.className = "record";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");

  const seal = document.createElement("div");
  seal.className = "record__seal";

  const title = document.createElement("h2");
  title.className = "record__title";
  const body = document.createElement("p");
  body.className = "record__body";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "record__close";
  close.setAttribute("aria-label", "Close");
  close.textContent = "×";

  dialog.append(close, seal, title, body);
  overlay.append(dialog);
  document.body.append(overlay);

  // Map markers use `will-change: transform` for their own positioning,
  // which can win hit-testing over a later, higher z-indexed sibling in
  // some browsers. Disabling map pointer-events while a dialog is open
  // is the robust fix (and standard modal practice besides).
  const hide = () => {
    overlay.classList.remove("show");
    document.body.classList.remove("dialog-open");
  };
  close.addEventListener("click", hide);
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) hide();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hide();
  });

  singleton = {
    open(entry: RecordEntry) {
      dialog.classList.remove("imperial", "note");
      dialog.classList.add(entry.doc_type);
      seal.innerHTML = entry.doc_type === "imperial" ? SEAL_IMPERIAL : SEAL_NOTE;
      title.textContent = entry.title;
      body.textContent = entry.body;
      overlay.classList.add("show");
      document.body.classList.add("dialog-open");
    }
  };
  return singleton;
}
