# TFE Spec Addendum v0.2 — Attention & Routine Systems

**Parent:** TFE_World_Simulation_Spec.md · **Status:** approved direction, pre-audio work package
**Sources:** viewer-experience feedback round (external) + Senthil's routine/spotlight concept

This addendum inserts a work package between M1 (Inhabitants) and the audio milestone. It addresses five identified experience gaps: cold-drop disorientation, favorite-tracking, passive helplessness, pre-collision anticipation, and ant-farm overload — plus formalizes the character movement/liveliness engine.

---

## 0. User-Facing Feature Map (the microwave lens)

What the viewer gets vs. what the provider builds. The viewer never needs the right column.

| # | What the user gets | What the provider builds |
|---|---|---|
| 1 | **Hints to stay and watch** — a feeling that something is about to happen here | Dissonance shimmer from scheduled-collision lookahead (§4.2) + caption attention channel (§4.1) |
| 2 | **Their experience has worth** — if the official Record contradicts what they saw, the site remembers what they actually witnessed | Chronicle Discrepancy Highlighting: `witnessed` journal × bulletin `contradicts` metadata, client-side (§4.3) |
| 3 | **Catch up on missed news** — through the world itself, not a recap screen | Rumor Mill: event log → lossy district-anchored whispers (§2) |
| 4 | **Set Paths** — recommended storylines to follow (main cast or emerging arcs) with the camera carried along | Threads / follow mode (§4.4): director-published thread manifests + camera easing between a thread's scheduled beats |
| 5 | **Characters that feel alive on their own** — patterns you can learn, deviations that mean something | Routine + Spotlight engine (§1) on commitment-based movement (§1.3) |
| 6 | **Keep an eye on someone** — focus your gaze on a character you've grown attached to | Witness Pinning: localStorage + halo render + analytics signal (§3) |
| 7 | **Check in on a character and find someone home** — tap a character in their free time and catch what they're actually thinking about | Thought Ledger: deferred open loops processed in idle slots (§1.4) |

---

## 1. The Character Engine: Routine + Spotlight

Two layers. The bottom layer makes everyone *alive*; the top layer makes a rotating few *interesting*. This replaces the vague "agents move along routes" language in the parent spec §2.2 Pass 1.

### 1.1 Routine layer (deterministic, near-zero runtime cost)

Every Tier 1–2 agent (and individually-rendered Tier 3s) gets a **routine document**, generated ONCE per agent by AI from their record (occupation, tells, relationships, home district), then played back deterministically.

```json
{
  "agent": "agent_0347",
  "week": [
    { "day": "*", "t": "05:10", "do": "walks harbourfront quay, checks moorings", "at": "cradle/harbourfront" },
    { "day": "*", "t": "12:00", "do": "eats at the same net-shed, alone", "at": "cradle/harbourfront" },
    { "day": "d3", "t": "18:30", "do": "visits brother", "at": "cradle/the_veil", "with": "agent_0512" },
    { "day": "d6", "t": "evening", "do": "settles accounts with creditor", "at": "cradle/the_veil", "with": "agent_0290", "mood": "tense" }
  ],
  "jitter": { "time": "±20min", "skip_chance": 0.08, "variant_pool": ["takes the long way past the old slip", "stops to watch the ships"] }
}
```

- **Generation bar ("the neighbor test"):** a routine must read as *in-character and normal* — something a neighbor would call typical of them. Not quirky-for-quirky's-sake, not generic. Routines derive from tells: the man who counts crates twice does not have a routine that says "wanders randomly."
- **Jitter** keeps playback from being robotic: small time offsets, occasional skips, cosmetic variants. Deterministic seed per day so all viewers still see the same world.
- Routines are **standing collision surfaces**: the sim intersects routine paths in Pass 1 exactly like goal-driven routes. Two routines that share a location at the same hour = neighbors who know each other = latent story.
- Regenerate an agent's routine only when their life materially changes (event log consequence flips a field: arrested, promoted, bereaved, relocated). *A changed routine is itself storytelling* — attentive viewers notice the man who stopped going to the net-shed.

### 1.2 Spotlight layer (AI, rotating, budgeted)

On each generation run, the director scans the cast and elevates a small set (e.g., 3–6 agents per window) into **spotlight arcs**: 2–5 beat personal mini-stories that play out over days — a side quest, a feud, a windfall, a small trouble. Sitcom cadence: in any district viewers frequent, *something* is happening a couple of times a week.

**Spotlight score** (per agent, computed from data both sim- and viewer-side):

```
spotlight = w1·attention        (views, pins, dialog opens — see §5 analytics)
          + w2·friction         (collision involvement, last 7d)
          + w3·urgency          (max goal urgency in stack)
          + w4·freshness        (days since last spotlight — rises over time)
          - w5·fatigue          (recently spotlit — cooldown)
```

- **Freshness guarantees rotation** — every named agent eventually gets a life on screen; the ant farm rotates its protagonists.
- **Attention makes viewers co-directors without knowing it** — the smuggler people keep pinning starts getting beats. This is the promotion pipeline (§3.1 parent spec) made continuous.
- Spotlight beats are written by the director against the agent's voice/tells and validated with the **neighbor test**: "would someone who knows them say *that's typical of them*?" Beats that require the agent to act out of established character are rejected (out-of-character behavior is allowed only as a *deliberate signal* the director flags in the log — because in this world, acting unlike yourself is what being narratively attacked looks like).

### 1.3 Movement model: commitment-based movement

The formal rule for how agents physically move — designed so movement is 100% AI-free at runtime while never feeling hardcoded. The governing analogy: an adult driving to pick up their child from practice. The arrival is set in stone; the only freedom is the route and what they think about on the way; only an event of real scale breaks the commitment.

**Three levels:**

| Level | Nature | Source of variation |
|---|---|---|
| **Intent** | LOCKED. The routine/goal says A→B at time T. The agent WILL arrive unless interrupted. | None — deterministic |
| **Expression** | Varied, cheap, no AI. Each agent knows **2–4 habitual routes** between their regular places (people are creatures of habit, not pathfinders). Plus pace, pauses, cosmetic detours from the jitter pool. | Seeded RNG per agent per day — deterministic, identical for all viewers |
| **Interruption** | Rare, **sim-authorized only**. A commitment breaks only via the event system: a scheduled collision, a route blocked by a sweep, a low-probability "forgot something, turns back" beat. | Pass 1 events — never movement-level randomness |

**Rules:**
- Variation lives in the *how*, never the *whether*. This is why agents feel alive without feeling chaotic.
- Because patterns are stable, **viewers can learn them** — and deviation becomes a free story beat (the regular who takes a different route today *means something*; the director may schedule exactly this as a signal).
- Route variants are paths in a per-district **waypoint graph** (abstract waypoints now; real street networks when city-level geography exists — the graph interface stays the same, so QGIS street work drops in later without engine changes).
- Implementation: one pathfinding pass at generation time bakes each day's chosen routes into timeline keyframes. The client only ever interpolates — zero runtime pathfinding.

### 1.4 Inner life: the Thought Ledger

Characters have deferred thoughts the way humans do — something happens, there's no time to chew on it, it gets put off and pondered later. Free time (quiet evenings, travel legs, waiting at moorings — slots already present in routines) is when the ledger gets processed.

**Quality bar (the Bakugo standard).** A valid thought is specific, in-voice, grounded in a real recent event or relationship, and usually points somewhere. *"This extra weight on my wrist braces is throwing off my recoil — need to tell Hatsume to shave off two grams"* (unfinished business, names a person, spawns a future action). *"Dorm is too quiet. Someone is going to do something stupid soon"* (environmental read, foreshadowing, pure voice). Never: "X is feeling anxious today."

**Spawning.** Thoughts are byproducts of the world, not idle-time inventions. During the director pass, scenes, collisions, rumors overheard on a routine path, and consequence-log entries each may spawn open loops for involved/witnessing agents (one line + metadata, cheap, generated in bulk):

```json
{
  "id": "th_0347_112",
  "agent": "agent_0347",
  "spawned_by": "scn_20260716_04",
  "premise": "the wraith said 'last week is not on record' — but he filed that manifest himself",
  "kind": "unfinished_business",        // | craft_problem | social_read | environment_read | polishing
  "urgency": 0.7,
  "mood_tags": ["unease"],
  "status": "open",                      // open → pondered → resolved | recurring | graduated
  "expiry": "d+14"
}
```

**Pondering (idle-slot processing, deterministic).** In each free-time slot, the sim selects from the agent's open ledger weighted by **necessity** (urgency) and **disposition** (the day's seeded mood) — mirroring how people choose between what they must think about and what they feel like thinking about. Outcomes:
- **resolved** — chewed on, done; pure characterization.
- **recurring** — comes back, escalating urgency; a worry that won't leave is visible characterization over days.
- **graduated** — the thought becomes a goal in `goal_stack` (the braces thought → visit the workshop tomorrow). **This is the seed source for spotlight arcs**: thought → intention → routine deviation → collision surface → possible directed scene. Emergent stories begin as inner life, not as top-down invention.

**Thought taxonomy** (drives generation prompts):
1. `unfinished_business` — deferred from an event; the forward-pointing kind.
2. `craft_problem` — occupation-derived (nets, ledgers, hulls, tides).
3. `social_read` — about a relationship (the brother, the creditor, the new face on the quay).
4. `environment_read` — atmosphere/premonition. **May be seeded by scheduled-collision lookahead** — a character thinking *"too quiet for a market day"* is the dissonance shimmer delivered in voice (second channel for user feature #1).
5. `polishing` — canon: the daily narrative-maintenance ritual on owned objects/identity. A quiet-evening thought that is literally the world's metaphysics. **Dark mirror:** Anchor-Draft conscripts' and drift-affected agents' thoughts run vaguer and more generic over weeks — Drift Syndrome shown, never told.

**Viewer surfacing.** Tap a character in an idle slot → their current thought, one line, rendered in the world's voice (EB Garamond italic, small, near the character — Dispatch-minimal). During active/scene time, tapping gives the observable tell instead (§M1 behavior unchanged). Thought views count in analytics (§5) at the `dialog_opens` weight.

**Tiering & cost.** Tier 1–2: generated ledgers as above. Tier 3: fallback to small **trait-based thought pools** keyed to occupation/district (the cheap version — rotated, seeded), upgraded to a real ledger on promotion. Bulk one-liner generation rides the existing nightly pass; ledger playback is free.

---

## 2. Cold-Drop Repair: The Rumor Mill

**Problem:** returning after days, viewers can't parse the socio-political temperature without random clicking.
**Solve (diegetic):** the event log already exists (parent §10). Add a **rumor renderer** to the director pass: recent significant events are re-expressed as district-anchored whispers — tavern notes, dock talk, a folded scrap in a market stall — using the record-fragment dialog system that already shipped in M0.

- Rumor marks live in taverns/markets/docks (natural gathering points, one or two per district). Slightly more visible than discovery marks; refreshed each generation window.
- **Rumors are lossy on purpose**: paraphrased, partial, occasionally wrong in the direction the teller would be wrong. (A dock rumor about a Censor-Wraith sweep underestimates it; an Imperial-district rumor calls it "routine registration.") Catch-up through rumors gives you the *shape* of what you missed, not a transcript — which respects viewers who were present for the real thing.
- Unread rumors in a district the viewer visits get a marginally stronger ink presence (localStorage-tracked, same `witnessed` machinery).

## 3. Witness Pinning ("Focusing the Gaze")

**Problem:** viewers attach to Tier 2/3 characters and lose them in the crowd.
**Solve:** click-and-hold (or similar deliberate gesture) on any agent = the viewer *focuses their gaze*. Pinned agents get a subtle personal highlight — a faint warm halo in that viewer's client only (Ghost-Narrative warmth: attention makes things more saturated — canon-consistent).

- Max ~5 pins (attention is finite — also canon).
- Pinned agents' districts get a small edge glyph when the agent is off-screen; the stream caption may reference them ("‹pinned› left the harbourfront an hour ago").
- Purely client-side (localStorage) for the experience; pin events also emit an analytics signal (§5).
- **This is not M4 witness mechanics** — pinning affects only the viewer's own rendering and the analytics that feed spotlight/promotion. The world does not (yet) know it is being watched.

## 4. Legibility Without Menus

### 4.1 The apparatus directs; the world never does (two-voice rule, extended)
The map must not grow HUD elements. But the **stream chrome** (monospace voice) is the machine watching the world — directing attention is its diegetic job. Extend the existing caption line into an attention channel:

```
AUDIO STREAM › raised voices, Greyhaven — third bell
AUDIO STREAM › the docks are quiet. too quiet for a market day
```

Caption cues are generated in the director pass alongside scenes (one line per upcoming/active point of interest, scheduled in the timeline). Clicking the caption line eases the camera toward the referenced district — the single permitted navigation affordance, and it belongs to the apparatus, not the world.

### 4.2 Predictive friction: dissonance shimmer (adopted, modified)
The timeline is pregenerated — the client knows the future. Districts with a scheduled high-score collision within the next ~6–12h render a faint **rising-dissonance shimmer** at the edges (the same visual family as Ghost Narrative presence — canon: conflict raises dissonance *before* it breaks).
- Deliberately ambiguous: no countdown, no marker, no "event at 8 PM." Viewers learn to read weather, not appointments.
- Intensity scales with collision score; below a threshold, nothing shows (most collisions stay invisible until they happen).

### 4.3 Chronicle Discrepancy Highlighting (adopted)
The public world log renders the Concordant Record's official bulletins. Client-side, cross-reference each bulletin against the viewer's `witnessed` journal:
- If the viewer personally witnessed the underlying event and the bulletin contradicts/omits it, the offending lines render with a subtle wrongness — ink sitting slightly off the paper, a hairline strike-shadow.
- **Only for what YOU witnessed.** Two viewers read the same Record differently. This is the series' thesis as a rendering rule, and it makes presence at scenes retroactively valuable.
- Implementation: bulletins carry hidden `contradicts: [event_ids]` metadata from the director pass; the client does a set intersection with localStorage. No backend.

### 4.4 Threads — Set Paths / follow mode

**Problem:** the map is a free-roam experience; some viewers (and all new viewers) want to be *carried* — the Dispatch lean-back mode.
**Solve:** the experience gets two viewing modes:

- **Roam** — the free map. Everything specced so far.
- **Follow** — the viewer picks up a **thread** and the camera follows it: easing between the thread's scheduled beats, holding on its scenes, drifting with its characters between events. Leave any time by grabbing the map.

**Threads are published by the director** in each generation window as small manifests:

```json
{
  "id": "thread_main_s1",
  "title": "The Crew",
  "kind": "authored",
  "line": "Four travelers and an owl, moving east.",
  "agents": ["elara", "zen", "kaelen", "daughter"],
  "beats": ["scn_...", "scn_..."],
  "status": "active"
}
```

- Thread kinds: `authored` (the main cast — always available), `emergent` (spotlight arcs the director deems followable — typically 2–4 alive at once), `concluded` (recently ended, viewable as rumor trail).
- **Diegetic frame:** the apparatus offers threads the way a stream offers channels; following one is sustained gaze. Presentation belongs to the monospace chrome (e.g., the episode-subtitle slot becomes the thread selector: `FOLLOWING › THE CREW` — click to change), never to map UI.
- Emergent threads are the payoff of the whole attention pipeline: sim friction → director triage → spotlight arc → *followable thread with a title*. A viewer's pinned smuggler graduating into a named thread other people follow is the product's flywheel moment.
- New-viewer default: first visit opens **following the main cast** — the cold-drop lands on a story, not an empty map. Returning viewers resume their last mode.

**Explicitly deferred (unchanged from parent spec):** any active viewer assertion into the world ("that's a lie!"-style participation). Moderation, canon-pollution, and abuse surface — M4, designed deliberately or not at all.

---

## 5. Attention Analytics (promotion telemetry)

Track per-agent, per-window: `views` (icon clicked), `pins` / `unpins`, `dialog_opens`, `scene_attendance` (viewer client active in district during a scene). 

- Feeds spotlight score (§1.2) and tier promotion/demotion (parent §3.1) — replacing gut-feel with observed audience attachment.
- **Weighting:** pins ≫ scene_attendance > dialog_opens > views. Pins are commitment; views are noise.
- Infrastructure: this is the site's **first backend component** — keep it a single dumb ingest endpoint (or a managed analytics pipe) writing counters; the generation job reads aggregates nightly. Batched, anonymous, no accounts. Ship with M1 so data exists before the spotlight system needs it.
- Dashboard for Senthil: a simple table (agent × window × metrics) is enough to start — the interesting decisions (promote? spotlight? retire?) stay human+director.

---

## 6. Sequencing (pre-audio work package)

| Order | Work | Owner | Depends on |
|---|---|---|---|
| 1 | Routine document format + generator prompt + neighbor-test validation | Claude Code + TFE skill | agents.json seed cast |
| 2 | Routine playback in client (paths from routines, jitter, deterministic seed) | Claude Code | M1 icon rendering |
| 3 | Pinning + localStorage + halo rendering | Claude Code + Design (halo/glyph spec) | M1 |
| 4 | Analytics ingest + per-agent counters | Claude Code | pins/clicks existing |
| 5 | Caption attention channel (timeline `cues` array + camera ease) | Claude Code | timeline format |
| 6 | Rumor renderer in director pass + rumor marks in client | TFE skill + Claude Code | event log, M0 dialog system |
| 7 | Dissonance shimmer (scheduled-collision lookahead) | Claude Code + Design (shimmer treatment) | sim collisions scheduled |
| 8 | Chronicle log page + discrepancy highlighting | Claude Code + Design (record page + wrongness treatment) | bulletins with `contradicts` metadata |
| 9 | Spotlight scoring + arc generation in director pass | TFE skill + Claude Code | analytics aggregates, routines live |
| 10 | Threads / follow mode (manifests + camera easing + chrome selector; main-cast thread first) | Claude Code + Design (selector + follow-cam feel) | timeline scenes; emergent threads need item 9 |
| 11 | Thought Ledger: spawn rules in director pass, idle-slot pondering, tap-to-view rendering, graduation → goal_stack | TFE skill + Claude Code + Design (thought rendering) | routines live (idle slots), director pass; Tier 3 trait pools can ship with M1 |

Items 1–5 ride with M1. Items 6–10 ride with M2 (they need the director pass) — though the **main-cast thread** of item 10 can ship early with hand-authored beats, and probably should: it fixes the new-viewer cold drop before anything else does. **Audio (ElevenLabs ambient loops + timeline `audio` field) slots after item 5** — it only needs districts and the caption line, both of which exist.

## 7. New/changed data contracts

- `routines/agent_XXXX.json` — routine documents (§1.1)
- `timeline.cues[]` — `{ at, district, line, camera_hint }` for the caption attention channel
- `timeline.audio[]` — `{ district, band, loop_id, from, until }` (audio-ready, even before audio ships)
- Bulletins gain `contradicts: [event_ids]`
- Analytics ingest: `{ agent_id, metric, ts }` batched
- Agent records gain `spotlight_history: [window_ids]` and `routine_version`
- `threads/thread_XXXX.json` — thread manifests (§4.4); timeline scenes gain optional `thread_id`
- Per-district waypoint graph files `geo/paths_<district>.json` (§1.3) — abstract waypoints now, street networks later, same interface
- `thoughts/agent_XXXX.jsonl` — thought ledgers (§1.4); timeline idle slots gain `thought_id` refs; goal_stack entries gain optional `from_thought`
- `thought_pools/<occupation|district>.json` — Tier 3 trait-based fallback pools
