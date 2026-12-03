import type { DocsSectionPage } from '../types/marketplace';

export const DOCS_PAGES: DocsSectionPage[] = [
  {
    id: 'protocol-overview',
    number: '01',
    title: 'Protocol Overview & Lazy-Mint Architecture',
    shortLabel: 'Overview',
    subtitle: 'Foundational specification for Mint Market editions, off-chain vouchers, and atomic Mainnet-Beta settlement.',
    updatedLabel: 'Revision 2.0 · Solana Mainnet-Beta',
    markdownSource: `## Surface & Edition Philosophy

Mint Market organizes physical-digital collector editions inside a calibrated **Silky Beige** and **Mint Green** glass architecture on **Solana Mainnet-Beta**. Every edition on the marketplace carries a deterministic provenance tuple $\\mathcal{E} = (c, s, f, R)$ where $c$ denotes the catalog identifier, $s$ the supply cap, $f$ the surface finish, and $R$ the optical resonance index.

> **Core Invariant:** Creators publish signed metadata vouchers into **Mint Market** with zero upfront gas; minting into a Metaplex Core asset executes only inside a buyer's single atomic transaction.

### Layered Depth Model

To keep large discovery grids airy without flattening visual hierarchy, interfaces are partitioned into four distinct elevation planes:

- **Base Canvas ($z_0$):** Warm Silky Beige textured backdrop with subtle diffused Mint Green ambient pockets.
- **Sculpted Glass Shell ($z_1$):** Translucent frosted surfaces using multi-layered backdrop dispersion and crisp top-rim specular borders.
- **Recessed Media Well ($z_2$):** Inset Mint-tinted preview wells framing edition photography without competing chrome.
- **Active Callout Layer ($z_3$):** High-contrast **Radiant Magenta** triggers, SOL price tags, and live atomic event state.`,
  },
  {
    id: 'bonding-pricing',
    number: '02',
    title: 'Bonding Curve & SOL Valuation',
    shortLabel: 'Pricing Math',
    subtitle: 'Exact mathematical model governing Mint Machine SOL pricing, scarcity multipliers, and marketplace fee splits.',
    updatedLabel: 'Revision 2.2 · Economics',
    markdownSource: `## Deterministic SOL Mint Pricing Equation

When a creator configures a new edition inside the **Mint Machine**, the estimated unit mint valuation $P_{\\text{mint}}$ (in SOL) is derived directly from base rate $B_0$, material finish weight $w_f$, optical refraction depth $D \\in [10, 100]$, and total edition supply cap $S$:

$$P_{\\text{mint}} = B_0 \\cdot w_f \\cdot \\left(1 + 0.45 \\cdot \\frac{D}{100}\\right) \\cdot \\left(\\frac{100}{S}\\right)^{0.35}$$

Notice how lowering the supply cap $S$ smoothly increases the scarcity multiplier $\\kappa(S) = (100/S)^{0.35}$ without discontinuous price cliffs.

### Finish Weights & Atomic Fee Split

Each surface finish maps to a calibrated material coefficient $w_f$:

- **Silky Travertine:** $w_f = 1.00$ baseline mineral calibration.
- **Frosted Mint:** $w_f = 1.15$ layered optical dispersion glass.
- **Magenta Anodized:** $w_f = 1.32$ precision anodized collar & edge trim.

The marketplace protocol settlement fee $\\Phi_{\\text{market}}$ is $2.5\\%$ ($250$ bps) of the SOL purchase price, settled in exact integer lamports alongside the creator payout inside the same atomic transaction:

$$\\Phi_{\\text{market}} = 0.025 \\cdot P_{\\text{mint}}$$

> **Live Parity:** Every adjustment to Supply Cap or Refraction Depth in the Mint Machine evaluates this exact SOL equation in real time.`,
  },
  {
    id: 'mint-mechanics',
    number: '03',
    title: 'Mint Machine & Dual Publishing Modes',
    shortLabel: 'Mint Machine',
    subtitle: 'How creators choose between zero-gas off-chain lazy-mint vouchers and direct on-chain self-minting.',
    updatedLabel: 'Revision 2.0 · Studio Spec',
    markdownSource: `## Rarity & Resonance Index

Each studio creation computes a bounded optical rarity score $R \\in [42, 99]$ combining supply scarcity and surface refraction depth:

$$R(S, D) = \\min\\left(99,\\ \\operatorname{round}\\left(42 + 34\\left(1 - \\frac{S}{500}\\right) + 20\\left(\\frac{D}{100}\\right)\\right)\\right)$$

### Two Studio Publishing Paths

- **Path 1 — List to Market (0 Gas):** Signs a canonical \`MINT_MARKET_LAZY_MINT_V1\` voucher with the creator's wallet and persists immutable metadata off-chain until a buyer acquires and mints it atomically.
- **Path 2 — Self Mint to Wallet (Pays Gas):** Compiles a Metaplex Core \`createV2\` transaction with Helius dynamic priority fees and mints directly into the creator's own Mainnet-Beta wallet.
- **Atomic Settlement Guarantee:** On buyer checkout, \`Ed25519SigVerify\`, creator SOL payout, and Metaplex Core asset creation succeed together or roll back completely.

### Reserve Valuation

Initial studio reserve coverage over the first tranche $\\min(S, 10)$ editions is expressed in SOL as:

$$V_{\\text{reserve}} = P_{\\text{mint}} \\cdot \\min(S, 10)$$`,
  },
  {
    id: 'glass-architecture',
    number: '04',
    title: 'Frosted Glass & Palette Constitution',
    shortLabel: 'Glass Optics',
    subtitle: 'Color discipline, light-mode contrast rules, and rounded-rectangular component geometry.',
    updatedLabel: 'Revision 1.3 · Visual Spec',
    markdownSource: `## Three-Hue Optical System

Mint Market enforces a strict light-mode-only aesthetic anchored by three complementary colors and high-legibility dark ink for effortless reading:

- **Silky Beige (\`#E8D8C3\`):** Textured frosted canvas providing warm paper-like visual calm.
- **Mint Green (\`#98E2C6\`):** Ambient depth washes, recessed inner wells, and active navigation focus halos.
- **Radiant Magenta (\`#D81B80\`):** Primary interactive triggers, key metrics, and focal contrast points.

### Readability & Contrast Constraint

For text legibility across translucent panels, body copy uses deep espresso ink with contrast ratio $CR \\ge 7.0:1$ against frosted surfaces:

$$CR = \\frac{L_{\\text{surface}} + 0.05}{L_{\\text{ink}} + 0.05} \\ge 7.0$$

> **Typography Pairing:** All headings, wallet addresses, serials, and SOL figures render in \`Menlo\` with \`tabular-nums\`; prose renders in \`Poppins\`.`,
  },
  {
    id: 'collector-api',
    number: '05',
    title: 'Collector Discovery & Helius DAS Sync',
    shortLabel: 'Discovery API',
    subtitle: 'Keyboard shortcuts, multi-facet SOL filtering, and on-chain wallet synchronization.',
    updatedLabel: 'Revision 2.0 · Client Spec',
    markdownSource: `## Faceted Discovery Pipeline

The **Mint Market** discovery deck evaluates user queries across title, series, material finish, creator, and catalog code as a pure intersection predicate:

$$\\mathcal{M}(x) = \\mathbb{I}_{\\text{series}}(x) \\land \\mathbb{I}_{\\text{finish}}(x) \\land \\mathbb{I}_{p \\le P_{\\max}}(x) \\land \\mathbb{I}_{\\text{query}}(x)$$

### Wallet & Atomic Event Lifecycle

- **Quick Look Trigger:** Focus or hover any edition card and press \`Space\` (or click the card) to inspect specs or launch atomic checkout.
- **Helius DAS Portfolio Sync:** Inside **Dashboard**, connecting a Solana Mainnet wallet queries live Metaplex Core assets via Helius \`getAssetsByOwner\`.
- **Atomic Event Ledger:** Every voucher signature, simulation, Mainnet broadcast, confirmation, and rollback is recorded in chronological order with Explorer links.`,
  },
];
