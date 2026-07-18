/**
 * World clock — single source of truth for real-time → in-world-time
 * mapping. M0 uses a 1:1 ratio (in-world time just *is* real time,
 * offset from an epoch); M1 can change RATIO/EPOCH without touching
 * any caller, since everything reads through worldTime().
 *
 * Round 6: D1 00:00 (in-world) = the premiere launch timestamp. Every
 * baked schedule (Tier 2 weekly routines, the authored S1 spine) is
 * keyed to in-world calendar dates, so agents.ts, sceneBubble.ts, and
 * shimmer.ts must all read "now" through worldTime() — never a raw
 * `new Date()` — or the authored spine and the routine-baked cast
 * drift out of sync with each other.
 */

// LAUNCH_TIMESTAMP: the real-world moment D1 00:00 airs. Senthil sets
// the actual premiere date here before launch. MUST be a fixed literal,
// not derived from `new Date()` — this same module is imported by both
// the bake scripts (Node, at bake time) and the client bundle (browser,
// at view time, possibly days later); if the constant moved with "now"
// the two would disagree about which calendar date is D1.
const LAUNCH_TIMESTAMP = new Date("2026-07-18T00:00:00Z");

const WORLD_EPOCH_REAL = LAUNCH_TIMESTAMP;
const WORLD_EPOCH_IN_WORLD = new Date("2026-01-01T00:00:00Z"); // D1 00:00, in-world calendar.
const RATIO = 1; // in-world seconds per real second

/** D1 00:00, D2 00:00, ... as in-world Date objects — what authored-timeline bakes anchor to. */
export function inWorldDayStart(dayNumber: number): Date {
  return new Date(WORLD_EPOCH_IN_WORLD.getTime() + (dayNumber - 1) * 86_400_000);
}

/** "D1" + "06:10" -> the in-world Date that slot occurs at. */
export function inWorldTimeFor(dayLabel: string, hhmm: string): Date {
  const dayNumber = parseInt(dayLabel.replace(/\D/g, ""), 10);
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(inWorldDayStart(dayNumber).getTime() + (h * 60 + m) * 60_000);
}

/**
 * Round 6: symbolic activation points referenced by agent records
 * (e.g. the Daughter's `active_from: "ep2_end"`) — she is a Saltwatch
 * local rendered only inside D2's scenes until this instant, then
 * joins the crew thread for real. Resolve once here so agents.ts and
 * the bake scripts agree on exactly when that is.
 */
const ACTIVATION_POINTS: Record<string, Date> = {
  ep2_end: inWorldTimeFor("D2", "18:00")
};

/** True once "now" (in-world) has passed a symbolic activation label. Unknown labels fail open (never active) — better a missing agent than a leaked one. */
export function isActiveFrom(label: string | undefined, nowInWorld: Date): boolean {
  if (!label) return true;
  const at = ACTIVATION_POINTS[label];
  if (!at) {
    console.warn(`[worldClock] unknown activation label "${label}" — treating as not-yet-active`);
    return false;
  }
  return nowInWorld.getTime() >= at.getTime();
}

export interface InWorldDate {
  date: Date;
  /** Formatted for the clock chip, e.g. "04:12 PM". */
  display: string;
}

export function worldTime(realDate: Date): InWorldDate {
  const realElapsedMs = realDate.getTime() - WORLD_EPOCH_REAL.getTime();
  const inWorldMs = WORLD_EPOCH_IN_WORLD.getTime() + realElapsedMs * RATIO;
  const date = new Date(inWorldMs);

  let h = date.getHours();
  const m = String(date.getMinutes()).padStart(2, "0");
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  const display = `${String(h).padStart(2, "0")}:${m} ${ampm}`;

  return { date, display };
}
