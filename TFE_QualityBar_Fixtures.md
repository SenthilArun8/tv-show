# TFE Quality-Bar Fixtures — World-Time Anchor, First Scene, Bulletins, Rumors, Overheard

This document is three things at once: (1) the world-time anchor decision, (2) replacement fixture content for the systems Code already built, and (3) **the standing quality bar for the M3 director pass** — every generated scene/bulletin/rumor gets held against these examples. The craft annotations are part of the document; keep them with it.

---

## 1. World-Time Anchor (DECIDED by Senthil)

**The world starts ticking at Episode 1, day one. The two existing episode scripts play out as broadcast events** — they are the pre-refined, authored timeline for the main cast, and they double as the consequence-guide for every other character during those days.

What this means in practice:

- **The site's opening weeks ARE Season 1 airing.** Launch viewers watch Episode 1 (The Cradle, Section Twelve) and Episode 2 (Saltwatch, the nets) happen in broadcast time. This is a premiere, not an archive — strong for launch.
- **The scripts are law for the main cast; ripples are derived for everyone else.** The director's job during episode days: translate each episode beat into consequences for the Tier 2 cast. Ep1 day one examples — Elara crosses Orin's window in the morning (his discretion habit begins AFTER this day); the Monitor witnesses the breach live and files report #1 (their ledger STARTS here); Halden's file gets opened days later. The episode text stays untouched; the world metabolizes it.
- **CAST-STATE REWIND REQUIRED (task):** the seed cast records in `tfe-cast/` were written assuming a post-Episode-2 world (Monitor has eleven filed reports, Orin's habit established, Halden's file four years old — that last one is actually consistent, the file predates; check each). Before launch, every agent record and thought pool gets a "state at day zero" pass so nobody remembers things that haven't happened yet. Thought pools then EVOLVE as episode consequences land — which is itself the product working.
- **The scene fixture below ("Received") is unaffected as a quality bar** — but its slot in the timeline is now "some weeks after Episode 1," when the Monitor's report count has actually accumulated. Fixtures teach format and register; the director re-derives timing from world state.

**Implementation note (Code):** the authored thread's timeline = Episode 1 and 2 scripts converted to scheduled scene/position data on the world clock, with inter-episode sea legs between; the crew's keyframes follow the canonical route (Cradle → Saltwatch → onward). Tier 1 crew records (routines/thoughts for non-episode hours) ship in a follow-up cast file.

---

## 2. The First Scene — "Received" (fixture + quality bar)

**Source collision:** engineered co-presence — the Monitor's weekly report delivery (d2, 10:00) at Veyla's desk, records hall of The Seat. First on-screen step of the storyline connecting the Monitor, Halden, and Veyla through one file (the Monitor wants the Section Twelve incident acknowledged; Halden wants the same file closed; Veyla handles both their paper; none of them know the others are circling the same event).

**Dual-register check (required for every scene):** a child can say — "he brings his reports every week and nobody reads them, but the strict records lady told him to keep bringing them, so she's kind of on his side." An adult additionally reads — two procedural people finding an ally without either admitting anything. Both readings must emerge FROM THE LINES THEMSELVES on first viewing (see the Legibility Rule, annotation 1).

```json
{
  "type": "scene",
  "id": "scn_fixture_received_v2",
  "at": "worldclock: some weeks after Episode 1 — director derives exact slot from world state",
  "district": "the_seat/records_hall",
  "agents": ["t2_monitor", "t2_veyla"],
  "thread_id": null,
  "beats": [
    { "t": 0,  "agent": "t2_monitor", "action": "sets the report on the desk and straightens the paper so it sits square with the desk edge", "line": null },
    { "t": 4,  "agent": "t2_monitor", "line": "Weekly report. Resonance post, Section Twelve." },
    { "t": 9,  "agent": "t2_veyla", "action": "stamps it without reading past the header", "line": "Received." },
    { "t": 14, "agent": "t2_monitor", "line": "That makes twelve. The other eleven were received too. 'Received' is the last I ever hear of any of them." },
    { "t": 21, "agent": "t2_veyla", "line": "That's the last anyone hears of most paper." },
    { "t": 28, "agent": "t2_monitor", "action": "stays standing at the desk instead of leaving", "line": "What actually happens to them after? Do they ever get read?" },
    { "t": 35, "agent": "t2_veyla", "line": "They're kept. On a shelf, in order. Nothing on that shelf gets thrown away." },
    { "t": 42, "agent": "t2_monitor", "line": "Good. Then whoever finally reads them can read them in order." },
    { "t": 49, "agent": "t2_veyla", "action": "files the report on the shelf. Stays at the shelf a moment longer than filing needs", "line": null },
    { "t": 54, "agent": "t2_veyla", "line": "Bring the thirteenth on time." }
  ],
  "consequences": [
    { "agent": "t2_monitor", "thought_spawn": "She told me to bring the next one on time. Nobody has ever mentioned a next one before." },
    { "agent": "t2_veyla", "thought_spawn": "The monitor squares the corners of a page before letting go of it. Checked the shelf after closing. All twelve, squared." },
    { "log": "The Monitor's weekly delivery to the records hall; the registrar asked for the next one. The Monitor–Halden–Veyla file storyline advanced one small step." }
  ]
}
```

### Why this passes (annotations = the generation rules)

1. **THE LEGIBILITY RULE (added after Senthil's v1 review — binding):** every line's surface meaning must land on first read for a first-time viewer. Subtext is optional depth, never required decoding. If a line needs an annotation to be understood, the line is wrong. (v1 failures this rule now prevents: "Kept. Shelf, not drawer. Shelves keep order longer." / "Thirteen reads better than twelve." — compressed to the point of riddle. The bible's minimal register was built for VISUAL panels where art carries meaning; text-only scene bubbles must let the words carry it.)
2. **Nobody wins the scene.** No punchline. The warmth is "Bring the thirteenth on time" — plainly an instruction to keep coming, deniable as procedure, and understandable both ways on first read.
3. **Every action is observable AND plainly worded.** "Straightens the paper so it sits square with the desk edge," "stays standing at the desk instead of leaving." A watcher could see it; a reader shouldn't have to re-read it.
4. **Voices are load-tested against the records.** The Monitor: complete, formal, earnest. Veyla: answers the question asked — but coherently; terse must never mean cryptic.
5. **Storylines move in small steps.** This scene moves the file-storyline one step (an ally, maybe) without resolving anything or mentioning Halden. Don't spend a storyline's payoff in one scene — TV logic: the season arc doesn't resolve in episode three.
6. **Consequences are small and true.** Two thought-spawns in the thoughts-v2 flat register, one log line.
7. **Length:** 10 beats, ~54 seconds. Directed scenes live in the 6–12 beat range; longer is an episode's job.

---

## 3. Bulletin Fixtures — the Concordant Record

Voice rules: passive constructions, procedure as benevolence, nothing false — everything *almost* true (canon: almost-true is the Empire's weapon). Each carries hidden `contradicts` event ids; the client renders the wrongness only for viewers who witnessed those events.

```json
[
  {
    "id": "bltn_fixture_01",
    "title": "Records Assistance Visits, Lower Veil",
    "body": "Residents of the lower Veil rows received scheduled records assistance on fifth-day. Householders are reminded that current registration is a courtesy to themselves and their neighbours. Two residences deferred assistance; follow-up has been arranged as a convenience.",
    "contradicts": ["evt_veil_sweep_w1"],
    "annotation": "Viewer who watched the sweep saw: the detail moving door to door, two doors not answering, chalk marks left. 'As a convenience' is the line that should curdle for them."
  },
  {
    "id": "bltn_fixture_02",
    "title": "Harbour Improvements Programme, Farwatch",
    "body": "A seasonal contribution schedule for mooring maintenance takes effect at Farwatch with the winter tide. The programme reflects the Registry's continued investment in working harbours. Early remittance is encouraged and appreciated.",
    "contradicts": ["evt_farwatch_fee_notice_w1"],
    "annotation": "Viewer who caught Junn's tavern arguments knows the 'programme' is a fee of forty per mooring per month and that no maintenance has occurred in living memory."
  },
  {
    "id": "bltn_fixture_03",
    "title": "Granary Accounting Season Opens",
    "body": "Definition assessors will attend the eastern settlements in the coming weeks to certify stores ahead of winter. Keepers are advised that accurate tallies protect the community's allocation. Certification is swift for well-kept books.",
    "contradicts": [],
    "annotation": "Deliberately uncontradicted — for now. It reads as neutral until the viewer has watched Quenna's countdown; then it reads as a clock. Bulletins may be true and still be threats."
  }
]
```

**Bulletin rule:** never lie outright. Reframe, omit, proceduralize. The gap between the bulletin and what was witnessed is the product's thesis rendered as UI — the bulletins must be written *as if by someone who believes filing is kindness* (Halden's voice is the reference).

---

## 4. Rumor Fixtures — district-anchored, lossy on purpose

Rules: paraphrased, partial, wrong in the direction the *teller* would be wrong. Rumors give the shape of what was missed, never the transcript. Each notes its drift from truth.

```json
[
  {
    "id": "rmr_fixture_01",
    "district": "the_gate/market",
    "kind": "dock_talk",
    "text": "Sixty per mooring they're asking at Farwatch now, and double if you argue. My cousin heard it off a crewman.",
    "truth_drift": "Fee is forty, not sixty; the 'double if you argue' is invented. Inflation-by-retelling — market rumors always round up outrage."
  },
  {
    "id": "rmr_fixture_02",
    "district": "the_gate/harbourfront",
    "kind": "quay_note",
    "text": "The detail was down the lower Veil rows fifth-day. Asking about paper. Marta's man says two houses didn't open and nothing's happened since. Yet.",
    "truth_drift": "Accurate but incomplete — the 'yet' is the teller's, not information. Harbourfront rumors run cautious and close to true; fishermen fact-check each other."
  },
  {
    "id": "rmr_fixture_03",
    "district": "eastfield/granary",
    "kind": "field_talk",
    "text": "Assessor's been asking after granaries in the east, someone said. Could be Southmere first. Could be nothing.",
    "truth_drift": "Schedule says Eastfield, not Southmere — farm rumors soften bad news toward the neighbour's field. Quenna, hearing this, would know better than the rumor does."
  },
  {
    "id": "rmr_fixture_04",
    "district": "farwatch/quay",
    "kind": "tavern_scrap",
    "text": "That scribe girl who sorted out Saltwatch's nets — someone's cousin swears she was Cradle-born. Off the north lanes. Imagine that.",
    "truth_drift": "True (canon), but it arrives as unverifiable gossip — which is exactly how the Empire's counter-narrative would want it, and exactly how her legend would actually travel. Rumors about the main cast are allowed but must stay street-level: what a dockworker would plausibly have heard, never narration."
  }
]
```

## 5. Overheard Fixtures — the Wiretap register

Two lines to three lines, petty, out of context, between people who are actually co-present per the routines. The reader needs zero lore; the sim needs every word to be true to the records.

```json
[
  {
    "id": "ovh_fixture_01",
    "district": "the_gate/harbourfront",
    "node": "net_shed",
    "window": "midday",
    "agents": ["t2_sela", "t2_nissa"],
    "lines": [
      { "agent": "t2_nissa", "line": "The soup's better than yesterday." },
      { "agent": "t2_sela", "line": "The soup is the same as yesterday. You were hungrier yesterday." },
      { "agent": "t2_nissa", "line": "Then today's soup has it easy." }
    ]
  },
  {
    "id": "ovh_fixture_02",
    "district": "farwatch/quay",
    "node": "tavern",
    "window": "evening",
    "agents": ["t2_junn", "unnamed_t3_peth"],
    "lines": [
      { "agent": "unnamed_t3_peth", "line": "I'm not signing anything." },
      { "agent": "t2_junn", "line": "I haven't asked you to sign anything." },
      { "agent": "unnamed_t3_peth", "line": "You were about to. You get a look." }
    ]
  }
]
```

---

## 6. The Standing Quality Checklist (director pass holds every output against this)

- [ ] **THE LEGIBILITY RULE (first, because it gates everything):** every line's surface meaning lands on first read for a first-time viewer. Restraint must never become riddle. If understanding a line requires the annotation, rewrite the line.
- [ ] Dual-register: a child could say what happened; an adult finds the second layer in the same beats — and both readings emerge from the lines themselves, not from generous interpretation.
- [ ] Observable-only stage directions, plainly worded. No internal states, ever.
- [ ] Voices check against agent `voice` + `tells` fields; terse characters stay coherent (terse ≠ cryptic); deviation from voice is only permitted as a flagged story event.
- [ ] No punchlines-too-clean; warmth is sideways; nobody wins scenes.
- [ ] Storylines move in small steps per scene; payoffs are never spent early. Moments flagged `set_piece_pending` / `slow_fuse` / `episode_seed` in agents.json are the reserved big steps — the director may build pressure toward them but NEVER triggers them without Senthil's explicit approval.
- [ ] Thoughts follow the v2 mix ratio (3-4 mundane / 2 situational / 1-2 carrying, all flat-phrased).
- [ ] Bulletins never lie outright — reframe, omit, proceduralize. Written in the voice of someone who sincerely believes the bureaucracy is kindness (Halden is the exemplar of that sincerity; a bulletin should read like he'd sign it approvingly).
- [ ] Rumors drift in the teller's direction; each stores its `truth_drift`.
- [ ] **Hooks trace to records:** an overheard line or rumor may hint at a character's hidden life ONLY if that hidden life already exists in their record (goal_stack/relationships) — the data first, then the wink. No hints backed by nothing.
- [ ] Canon hard rules: silkpunk only, no electronics, no new matter, Censor-Wraiths are barely noticed (petty content targets the human liaison, never the wraith), the Monitor and the Ferryman and the Daughter stay unnamed, Ghost content renders warmer not colder.
- [ ] Main-cast content in the emergent layer defaults to street-level (rumors, sightings). Above street level is permitted **only via escalation**: the director proposes, Senthil approves before publish — same mechanism as set-pieces. During episode days, the episode scripts are law for the main cast; the director derives Tier 2 ripples from them.
