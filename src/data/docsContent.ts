import type { DocsSectionPage } from '../types/marketplace';

export const DOCS_PAGES: DocsSectionPage[] = [
  {
    id: 'protocol-overview',
    number: '01',
    title: 'Protocol Overview & Edition Architecture',
    shortLabel: 'Overview',
    subtitle: 'Foundational specification for Mint Market editions, provenance, and light-surface optics.',
    updatedLabel: 'Revision 1.4 · Mint Market Spec',
    markdownSource: `## Surface & Edition Philosophy

Mint Market organizes physical-digital collector editions inside a calibrated **Silky Beige** and **Mint Green** glass architecture. Every edition on the marketplace carries a deterministic provenance tuple $\\mathcal{E} = (c, s, f, R)$ where $c$ denotes the catalog identifier, $s$ the supply cap, $f$ the surface finish, and $R$ the optical resonance index.

> **Core Invariant:** Every collectible listed on Mint Market maintains verifiable scarcity and an unbroken provenance chain back to the Mint Machine studio bench.

### Layered Depth Model

To keep large discovery grids airy without flattening visual hierarchy, interfaces are partitioned into four distinct elevation planes:

- **Base Canvas ($z_0$):** Warm Silky Beige textured backdrop with subtle diffused Mint Green ambient pockets.
- **Sculpted Glass Shell ($z_1$):** Translucent frosted surfaces using multi-layered backdrop dispersion and crisp top-rim specular borders.
- **Recessed Media Well ($z_2$):** Inset Mint-tinted preview wells framing edition photography without competing chrome.
- **Active Callout Layer ($z_3$):** High-contrast **Radiant Magenta** controls, price tags, and live status indicators.`,
  },
  {
    id: 'bonding-pricing',
    number: '02',
    title: 'Bonding Curve & Mint Valuation',
    shortLabel: 'Pricing Math',
    subtitle: 'Exact mathematical model governing Mint Machine unit pricing, scarcity multipliers, and studio fees.',
    updatedLabel: 'Revision 2.1 · Economics',
    markdownSource: `## Deterministic Mint Pricing Equation

When a creator configures a new edition inside the **Mint Machine**, the estimated unit mint valuation $P_{\\text{mint}}$ is derived directly from base rate $B_0$, material finish weight $w_f$, optical refraction depth $D \\in [10, 100]$, and total edition supply cap $S$:

$$P_{\\text{mint}} = B_0 \\cdot w_f \\cdot \\left(1 + 0.45 \\cdot \\frac{D}{100}\\right) \\cdot \\left(\\frac{100}{S}\\right)^{0.35}$$

Notice how lowering the supply cap $S$ smoothly increases the scarcity multiplier $\\kappa(S) = (100/S)^{0.35}$ without discontinuous price cliffs.

### Finish Weights & Fee Schedule

Each surface finish maps to a calibrated material coefficient $w_f$:

- **Silky Travertine:** $w_f = 1.00$ baseline mineral calibration.
- **Frosted Mint:** $w_f = 1.15$ layered optical dispersion glass.
- **Magenta Anodized:** $w_f = 1.32$ precision anodized collar & edge trim.

The protocol settlement fee $\\Phi_{\\text{studio}}$ is fixed at $4.5\\%$ of the unit mint valuation:

$$\\Phi_{\\text{studio}} = 0.045 \\cdot P_{\\text{mint}}$$

> **Live Parity:** Every adjustment to Supply Cap or Refraction Depth in the Mint Machine tab evaluates this exact equation in real time.`,
  },
  {
    id: 'mint-mechanics',
    number: '03',
    title: 'Mint Machine & Rarity Calibration',
    shortLabel: 'Mint Machine',
    subtitle: 'How studio parameters convert into rarity indices, edition serialization, and vault settlement.',
    updatedLabel: 'Revision 1.8 · Studio Spec',
    markdownSource: `## Rarity & Resonance Index

Each studio creation computes a bounded optical rarity score $R \\in [42, 99]$ combining supply scarcity and surface refraction depth:

$$R(S, D) = \\min\\left(99,\\ \\operatorname{round}\\left(42 + 34\\left(1 - \\frac{S}{500}\\right) + 20\\left(\\frac{D}{100}\\right)\\right)\\right)$$

### Serialization Lifecycle

- **Draft Calibration:** Adjust finish, supply cap $S$, and refraction depth $D$ on the 60/40 Bento studio bench.
- **Edition Commit:** Minting locks serial \`#01 / S\` and appends the record simultaneously to **Mint Market** and **Dashboard**.
- **Provenance Hash:** Each edition receives a sequential catalog code \`MM-XXX\` and deterministic metadata snapshot.

### Reserve Coverage

Initial studio reserve coverage over the first tranche $\\min(S, 10)$ editions is expressed as:

$$V_{\\text{reserve}} = P_{\\text{mint}} \\cdot \\min(S, 10)$$`,
  },
  {
    id: 'glass-architecture',
    number: '04',
    title: 'Frosted Glass & Palette Constitution',
    shortLabel: 'Glass Optics',
    subtitle: 'Color discipline, light-mode contrast rules, and cross-system component layering.',
    updatedLabel: 'Revision 1.2 · Visual Spec',
    markdownSource: `## Three-Hue Optical System

Mint Market enforces a strict light-mode-only aesthetic anchored by three complementary colors and high-legibility dark ink for effortless reading:

- **Silky Beige (\`#E8D8C3\`):** Textured frosted canvas providing warm paper-like visual calm.
- **Mint Green (\`#98E2C6\`):** Ambient depth washes, recessed inner wells, and active navigation focus halos.
- **Radiant Magenta (\`#D81B80\`):** Primary interactive triggers, key metrics, and focal contrast points.

### Readability & Contrast Constraint

For text legibility across translucent panels, body copy uses deep espresso ink with contrast ratio $CR \\ge 7.0:1$ against frosted surfaces:

$$CR = \\frac{L_{\\text{surface}} + 0.05}{L_{\\text{ink}} + 0.05} \\ge 7.0$$

> **Typography Pairing:** All headings, serials, and tabular figures render in \`Menlo\`; long-form documentation and descriptions render in \`Poppins\`.`,
  },
  {
    id: 'collector-api',
    number: '05',
    title: 'Collector Discovery & Quick Look Spec',
    shortLabel: 'Discovery API',
    subtitle: 'Keyboard shortcuts, multi-facet filtering invariants, and portfolio synchronization.',
    updatedLabel: 'Revision 1.5 · Client Spec',
    markdownSource: `## Faceted Discovery Pipeline

The **Mint Market** discovery deck evaluates user queries across title, series, material finish, creator, and catalog code as a pure intersection predicate:

$$\\mathcal{M}(x) = \\mathbb{I}_{\\text{series}}(x) \\land \\mathbb{I}_{\\text{finish}}(x) \\land \\mathbb{I}_{p \\le P_{\\max}}(x) \\land \\mathbb{I}_{\\text{query}}(x)$$

### Keyboard & Inspection Flow

- **Quick Look Trigger:** Focus or hover any edition card and press \`Space\` (or click the card) to open the sculpted inspection drawer.
- **Instant Studio Clone:** From Quick Look, collectors can clone any edition's material and supply curve directly into **Mint Machine**.
- **Portfolio Sync:** Acquiring an edition updates Dashboard valuation $V_{\\text{total}} = \\sum_{i \\in H} P_i$ and appends a timestamped ledger entry.`,
  },
];
