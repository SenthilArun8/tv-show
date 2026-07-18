# TFE M0 Visual Brief — "The Stage" (for Claude Design)

**Parent doc:** TFE_World_Simulation_Spec.md (§11, M0) · **Companion:** TFE_M0_Tech_Brief_ClaudeCode.md
**Goal:** Art-direct the map viewer so the Tethered Archipelago reads as a living silkpunk world, not a GIS export. You own the style tokens, treatments, and component designs; Claude Code implements them in MapLibre + DOM.

---

## 1. The governing idea: the fog is The Static

In TFE canon, matter without narrative maintenance dissolves into **The Static** — a white, formless baseline of unrealized potential. Senthil's existing parchment/fog background is therefore not decoration: **it is the ocean of the undefined, and the islands are stories holding themselves together against it.**

Every visual decision should serve this reading:
- The world doesn't sit ON parchment; it **emerges FROM it**.
- Definition = existence. Crisp, saturated ink = strongly held narrative. Faded, feathered, desaturating = a place being forgotten.
- Zooming in is an act of *witnessing* — detail resolving under attention is the product's core feeling and it is canon-true (the Law of Active Observation).

## 2. What exists

1. **Background asset (done, by Senthil):** parchment fog texture, warm off-white with cloudy sepia variation. UI chrome already sketched: clock top-right, `AUDIO STREAM ›` caption line bottom-left, token counter bottom-center, subtitle line lower-center. Monospaced, near-invisible low contrast — this restraint is correct; preserve it.
2. **QGIS world (WIP, by Senthil):** ~36 islands zone-colored (currently: navy Imperial, red Discordant, tan School Seats, green Terraces, mauve Neutral, gold Crossings, off-white Fraying), settlement points (Major/Institutional/Minor), hillshade terrain on The Cradle, district polygons for The Gate.

The current QGIS colors are **working values, not the palette** — they need your treatment pass.

---

## 3. Palette

Ground everything in the established series palette (from the episode storyboard format):

```
--ink:              #1a1208
--parchment:        #f0e6c8
--parchment-dark:   #ddd0a8
--parchment-deeper: #c8b880
--gold:             #c8962a
--gold-light:       #f0c84a
--violet:           #6b3fa0
--teal:             #2a7068
--ember:            #c84820
```

**Zone color mapping to design** (derive tints that sit harmoniously on parchment — ink-wash, not flat vector fill):

| Zone | Direction |
|---|---|
| Imperial | Deep indigo/navy toward `--ink` — heavy, administered, uniform. The most "solid" fill in the world (constant maintenance). |
| Discordant | `--ember` family — but wash it; resistance is alive, not alarming |
| Neutral | Muted mauve/grey-violet — communities predating Imperial categories |
| School Seats | Warm tan/`--parchment-deeper` — scholarly, old |
| Crossings | `--gold` family — junctions, traffic, trade |
| Terraces | Desaturated green — agricultural |
| Fraying | Barely-there — these islands are LOSING definition; their fill should sit closest to the Static's whiteness. The zone name is the design instruction. |

**Ink-wash mandate:** fills should read as pigment washes — subtle internal variation, slightly darker pooled edges (a watercolor edge-darkening effect), never flat hex fills. Explore: SVG turbulence/canvas noise texture overlay, or a pre-baked paper-grain multiply layer over island fills.

## 4. Treatments to design

### 4.1 Island edge treatment (highest priority)
The boundary between island and Static. Spec a **feathered ink edge**: a crisp linework rim (organic, hand-drawn quality — no geometric stroke) with a soft outward halo dissolving into fog. Parameterize by `tether_integrity` (1.0 → crisp + saturated; lower → wider feather, desaturation, edge shimmer). M0 ships the static default; the parameter is the M3 payoff (viewers watch islands fade as erasure campaigns advance).

### 4.2 Hillshade integration
The Cradle's terrain currently renders as QGIS soft-light hillshade on navy. Direct the blend so terrain reads as **ink-wash relief** — like brush-shaded mountains on a hand-drawn map — not photorealistic DEM. You set the blend mode/opacity targets; Code tunes `raster-*` props to match.

### 4.3 Zoom band art direction
Each band is a different *document* the viewer is reading:

- **World** — a chart. Silhouettes, minimal labels, maximum Static. Loneliness of the archipelago.
- **Archipelago** — a political map. Zone color fully legible; this is where the war of narratives is visible at a glance.
- **Island** — a terrain map. Hillshade, settlements, the geography of one story.
- **City** — a district plan. The Gate's districts as inked plats; labels shrink and multiply; discovery density peaks.

Design the **crossfade feel**: transitions should feel like leaning closer to a document, not like Google Maps LOD swaps.

### 4.4 Typography
Established series fonts: **Cinzel Decorative** (display), **Cinzel** (labels/headers), **EB Garamond** (body/lore text). Map labels: Cinzel for island/settlement names (letterspaced small caps energy), EB Garamond italic for water/region names. The existing chrome's monospace stays for the "stream apparatus" layer only — the machine watching the world speaks monospace; the world itself speaks serif. That two-voice type system is a feature; formalize it.

### 4.5 Settlement icon language
Three tiers exist (Major / Institutional / Minor). Design marks that are **cartographic, not gamey** — think inked map symbols: filled circle, diamond/seal, small dot are already close; refine weight, add subtle ink texture. Institutional marks may carry a faint Imperial seal quality (angular — Imperial contexts are the only place hard edges are allowed, per canon).

### 4.6 Discovery elements + dialog component
The heart of pillar #1 (*never show a menu where you could show the world*):
- **Marks at rest:** barely-there — a slightly darker ink fleck, a small anomaly in the wash. NOT glowing hotspots. A viewer scanning casually misses them; that's correct.
- **Dialog:** styled as an **in-world record fragment** — a torn piece of Scribe paperwork, a Weaver's note, a ship manifest. Parchment card, EB Garamond, an ink header, maybe a seal. Never a generic modal. Each entry's *document type* can vary (Imperial record vs. handwritten note — the visual difference itself is lore: official history vs. preserved truth).
- Design open/close as ink appearing/settling rather than fade/scale.

### 4.7 UI chrome polish
Keep Senthil's restraint. Deliver: final type sizes/opacities for clock, caption line, token counter, subtitle; a hover/reveal behavior if chrome should sharpen on mouse-move and recede when idle (recommended — the apparatus withdraws while you watch the world).

---

## 5. Deliverables checklist

- [ ] Design token sheet (CSS variables): full palette incl. zone fills, type scale, spacing, opacity levels for chrome
- [ ] Island fill + edge treatment spec (with `tether_integrity` parameterization) + a mock at 2–3 integrity values
- [ ] Mockups at all four zoom bands (The Cradle region is the reference island — it has the most data)
- [ ] Hillshade blend direction (target look reference)
- [ ] Label/type system for map (island, settlement, water, district)
- [ ] Settlement + discovery mark set (SVG)
- [ ] Record-fragment dialog component (2 document-type variants minimum) with open/close motion spec
- [ ] Chrome polish spec

## 6. Constraints (canon, non-negotiable)

- **Silkpunk only.** Organic linework, textile/woven motifs, ink-wash. No hard metal edges *except* Imperial contexts (their angularity is meaningful). No electronic/sci-fi UI idioms — no glows, scanlines, HUD brackets. The one machine-flavored element is the monospace stream chrome, already established.
- **Ghost Narrative rule (future-proofing):** anything depicting erased history is *warmer and more saturated* than the present. If you design any overlay/flashback treatment, that's the direction — not the usual "cold desaturated past."
- **Censor-Wraith principle (M3, but know it now):** the design system must be able to render something *deliberately unnoticeable* (low contrast, attention-sliding). Don't design M0 elements so quiet that the Wraith tier has nowhere quieter to go.
