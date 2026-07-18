# Agent movement: baking the timeline (B2)

Character movement is **commitment-based** (addendum §1.3): each
agent's routine (`public/routines/agent_XXXX.json`) is resolved once,
at generation time, into explicit keyframed positions written into
`public/timeline_current.json`'s `agentTimelines` field. The client
(`src/lib/agents.ts`) only ever interpolates between two keyframes —
there is no runtime pathfinding and no per-viewer divergence, since
every viewer fetches the same static, pre-baked JSON.

## Running it

```
npm run bake
```

This runs `scripts/bake-timeline.ts` (via `tsx`), which:

1. Reads `public/agents.json`, each agent's `public/routines/<id>.json`,
   and the waypoint graph for their home district
   (`public/geo/paths_<district>.json`).
2. For a rolling window of days (today − 1 to today + 5), resolves each
   day's routine entries into a chronological list of stops, applying
   the routine's `jitter` (time offset, skip chance) with a
   **deterministic seed** (`hash(agent_id + date + purpose)`) — same
   inputs always produce the same output, so re-baking doesn't shuffle
   anyone's day.
3. Between consecutive stops at different locations, picks one of the
   waypoint graph's habitual route variants (also seeded) and computes
   a `moving` segment; time spent at one location becomes an `idle`
   segment. The whole day is covered edge-to-edge (idle segments fill
   the gaps, including before the first stop and after the last).
4. Writes the result into `timeline_current.json`, preserving whatever
   else is already in that file (`scenes`, `audio`, `cues`).

## Re-running

There's no server-side nightly job yet (that's the real "director
pass," M2+) — this stands in for it. Re-run `npm run bake` every few
days to keep the window current, or whenever a routine changes. It's
safe to run anytime; it only touches `agentTimelines` and
`generatedAt`.

## Adding a new agent

1. Add an entry to `public/agents.json` (`id`, `name`, `tier`,
   `occupation`, `home_district`, `tells`).
2. Write `public/routines/<id>.json` (see existing files for the
   shape — `week` entries + `jitter`).
3. Make sure `home_district` and every routine `at` value exists in
   that district's `public/geo/paths_<district>.json` `locations` map.
   Client-side validation (`src/lib/agentData.ts`) logs a warning to
   the console on load if something doesn't resolve.
4. Run `npm run bake`.

## Adding a new district (waypoint graph)

Copy the shape of `public/geo/paths_cradle.json`: a `waypoints` map
(id → `[lng, lat]`), a `locations` map (routine `at` string → waypoint
id), and a `routes` map keyed `"<fromWaypoint>|<toWaypoint>"` with 2+
habitual route variants (each a list of waypoint ids). These are
abstract waypoints for now — real street networks slot in later
without changing the client (per addendum §1.3), just the graph file.
