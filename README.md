# TFE Seed Cast — The Cradle (Tier 2, Batches 1+2)

Locked by Senthil, 2026-07-17. 17 characters: 15 named, 2 deliberately unnamed (the Monitor, the Ferryman — never assign names; canon rule, same as the Daughter).

## Files

| File | Contents | Target in repo |
|---|---|---|
| `agents.json` | 17 Tier 2 agent records (spec §3 schema + `voice`/`canon_notes` fields for the director) | `public/agents.json` (replace placeholders) |
| `routines.json` | Weekly routines keyed by agent id | split into `public/routines/<id>.json` per loader, or adapt loader to the bundle |
| `thoughts.json` | Seed thought pools per agent (idle-tap content until the M2 Thought Ledger; fallback pool after) | `public/thought_pools/` — keyed by agent id, NOT occupation; adapt loader |

## Integration notes for Claude Code

1. **Replace, don't merge** — the 7 scaffold agents (and any Gemini-generated panel characters, e.g. "Kaelen Voss") are retired. Canon names only from these files.
2. **Locations** use `settlement/locale` strings (e.g. `the_gate/harbourfront`, `the_seat/records_hall`). Locales are sub-points within a settlement — extend the waypoint graph with a node per locale (approximate positions near the settlement point; Senthil can refine in QGIS later). New settlements referenced: `the_seat`, `the_watch`, `farwatch`, `eastfield`, `north_hold`, `span` — all exist in settlements.geojson.
3. **`copresent` fields are documentation, not instructions** — the overlaps are already engineered into the times/places; the sim's collision detection should FIND them. Use the fields to verify Pass 1 works (every listed co-presence should produce a detected collision candidate).
4. **`state: "idle"` segments** are thought-surfacing windows (peephole Panel 1 pulls from `thoughts.json` there).
5. **Degradation flag**: `t2_dovan` has `scheduled_degradation` — his tells/thoughts should subtly worsen over in-world weeks. Client needs nothing special; this is director-pass behavior later. Do not implement now.
6. **`canon_notes` are for the director pass and Senthil** — never render them to viewers. Same for `voice`.
7. **Unnamed agents**: render `descriptor` ("the Monitor", "the Ferryman") wherever a name would appear. No name field exists to leak.

## Engineered collision surfaces (verify Pass 1 detects these)

- **Net-shed midday** (daily): Sela + Dovan + Brannic + Pell + Nissa — the harbourfront's social heart.
- **Market d6**: Sela + Tess + Quenna + Fenn (+ Nissa) — the island's rumor exchange.
- **Records hall d2**: the Monitor delivers reports; Halden requests files — same desk (Veyla), same class of event, don't know each other. THE PAPER TRIANGLE.
- **Fenn's shop, nightly cup**: Fenn + Tess — the set-piece-in-waiting (her smuggling ask). Flagged `set_piece_pending`: director must not trigger without Senthil.
- **The Watch d7**: Ilsa + Nissa — fifty years apart, same person. Slow warmth arc, no dialogue needed for weeks.
- **Farwatch quay, nightly tavern**: Junn's fee agitation — the wiretap anchor for Farwatch and the island's SLOW FUSE (flagged `episode_seed`).
- **Corvane's d3 rotation**: approaches Eastfield over successive weeks — Quenna's countdown. The shimmer system's first natural showcase.
- **Citadel works daily**: Brannic counts Dovan's crew; Halden's office upstairs; Pell's d4 circular delivery — the Empire's machinery sharing one building.

## Standing constraints (from the locked batch reviews)

- CANON CORRECTION (per Episode 1 script review): the harbor scribe is **Pell** (no Elara connection — the 'departure papers' scene in older reference docs does not exist in the script and is void). **Orin** is canonically the Un-Named man at the outer district wall whose name Elara asked and spoke back (Ep1 Scene 3, planted as a Season 3 bookend) — he exists as agent `t2_orin_wall` with the strictest handling flags in the cast. The sail-mender is **Tess** (renamed; "Maren" is canonically Elara's brother, Ep1 SB-06 — the brother is a Tier 1 forbidden zone, never generated about).
- The Monitor: plain-terms character (surveillance clerk who was right); the duplicate ledger is a slow fuse — director escalates only with Senthil.
- Sela: personal story (lost supper room, unreconstructable chowder) surfaces ONLY through accumulation — never stated.
- Tess: viewer-facing simplicity ("grandmother smuggling music") — Weaver jargon stays in data.
- Halden: average-man depth, no origin story. There is no mask.
- Elara ties (Cale, Essa): vague forever unless Senthil says otherwise. The director never confirms.
- The Ferryman: not a mystery to solve — an exhibit. Handle gently.