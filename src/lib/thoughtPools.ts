/**
 * B7 (addendum §1.4, cheap slice only): Tier 3 fallback — a
 * deterministic-per-day rotation through a small trait-based pool
 * keyed by occupation (falling back to district). This is NOT the
 * Thought Ledger (spawning/pondering/graduation) — that's M2. This
 * just makes the tap-during-idle interaction real.
 */

export interface ThoughtPoolLine {
  text: string;
  kind?: "unfinished_business" | "craft_problem" | "social_read" | "environment_read" | "polishing";
}

interface ThoughtPool {
  key: string;
  lines: ThoughtPoolLine[];
}

const cache = new Map<string, ThoughtPool | null>();

async function fetchPool(key: string): Promise<ThoughtPool | null> {
  if (cache.has(key)) return cache.get(key)!;
  try {
    const res = await fetch(`/thought_pools/${key}.json`);
    if (!res.ok) throw new Error(String(res.status));
    const pool = (await res.json()) as ThoughtPool;
    cache.set(key, pool);
    return pool;
  } catch {
    cache.set(key, null);
    return null;
  }
}

function dayIndex(date: Date): number {
  // Days since a fixed epoch — stable across the app's lifetime.
  return Math.floor(date.getTime() / 86_400_000);
}

function hashStr(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic per (agent, day) — same line all day, rotates the next. */
export async function getThoughtPoolLine(
  agentId: string,
  occupation: string,
  homeDistrict: string,
  now: Date
): Promise<string | null> {
  // Tier 2 seed pools are keyed by agent id (each agent's voice is
  // individually authored); occupation/district pools remain as the
  // fallback chain for tiers that don't have a per-agent pool yet.
  let pool = await fetchPool(agentId);
  if (!pool) {
    const occupationKey = occupation.toLowerCase().replace(/\s+/g, "_");
    pool = await fetchPool(occupationKey);
  }
  if (!pool) {
    const district = homeDistrict.split("/")[0];
    pool = await fetchPool(district);
  }
  if (!pool || pool.lines.length === 0) return null;

  const seed = hashStr(`${agentId}|${dayIndex(now)}`);
  const idx = seed % pool.lines.length;
  return pool.lines[idx].text;
}
