/**
 * Design tokens, adopted verbatim from TFE_M0_Visual_Brief_ClaudeDesign.md
 * §3 (base palette) and the Round 2 tech brief §A1 (resolved zone fill
 * hex values). Every color reference in the app routes through this
 * file; the CSS :root block in index.html mirrors these same values
 * for chrome/dialog styling.
 */
export const PALETTE = {
  ink: "#1a1208",
  parchment: "#f0e6c8",
  parchmentDark: "#ddd0a8",
  parchmentDeeper: "#c8b880",
  gold: "#c8962a",
  goldLight: "#f0c84a",
  violet: "#6b3fa0",
  teal: "#2a7068",
  ember: "#c84820",

  // Derived working tones (not in the token sheet verbatim, but needed
  // for map paint props — kept close to the named tokens above).
  inkMid: "#4a3f2e",
  inkFaint: "#8a7560",
  silhouette: "#a89972",

  zone: {
    Imperial: "#2b3350",
    Discordant: "#b1543a",
    Neutral: "#7d6f8c",
    "School Seats": "#c8b880",
    Crossings: "#c8962a",
    Terraces: "#7e8a5c",
    Fraying: "#e6dcc0"
  } as Record<string, string>,

  // Pooled-edge (ink-wash watercolor darkening) tint per zone — A2.2.
  zoneEdge: {
    Imperial: "#171b2c",
    Discordant: "#7a3624",
    Neutral: "#544a5c",
    "School Seats": "#8c7f52",
    Crossings: "#8c6a1c",
    Terraces: "#545c3a",
    Fraying: "#c8b880"
  } as Record<string, string>
} as const;
