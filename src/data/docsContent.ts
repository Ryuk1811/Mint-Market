import type { DocsSectionPage } from '../types/marketplace';

export const DOCS_PAGES: DocsSectionPage[] = [
  {
    id: 'protocol-overview',
    number: '01',
    title: '1-of-1 Protocol & Beneficiary Architecture',
    shortLabel: 'Overview',
    subtitle: 'Foundational specification for 1-of-1 Mint Market artifacts, zero-royalty permanence, and atomic Solana settlement.',
    updatedLabel: 'Revision 3.0 · Solana Mainnet-Beta',
    markdownSource: `## Immutable 1-of-1 Provenance

Mint Market issues strictly unique **1-of-1** digital artifacts on **Solana Mainnet-Beta** using **Metaplex Core** with the \`ImmutableMetadata\` plugin and **0% creator royalties**.

> **Core Invariant:** Creators publish signed metadata vouchers into **Mint Market** with zero upfront gas; minting and beneficiary payout execute inside the collector's single atomic transaction.

### Atomic Settlement Guarantees

When a buyer collects any listed 1-of-1 NFT, a single Mainnet transaction validates four coordinated stages:

- **Voucher Verification:** \`Ed25519SigVerify\` confirms the creator signed the exact price, Beneficiary Address, Type, and URI.
- **Beneficiary Payout:** The collector's SOL transfer routes net proceeds directly to the listing's **Beneficiary Address**.
- **Protocol Fee Deduction:** The $2.5\\%$ platform fee settles cleanly to the platform treasury alongside Solana priority fees and account rent.
- **Core Asset Finality:** A permanent **1-of-1** Metaplex Core asset is created directly in the collector wallet.`,
  },
  {
    id: 'pricing-floor',
    number: '02',
    title: 'Minimum SOL Floor & Atomic Fee Split',
    shortLabel: 'SOL Economics',
    subtitle: 'Strict 1.00 SOL listing minimum and exact integer lamport payout splits on Solana Mainnet.',
    updatedLabel: 'Revision 3.0 · Economics',
    markdownSource: `## Strict 1.00 SOL Minimum Floor

Every listing across Mint Machine and Mint Market enforces a strict floor price $P_{\\text{list}} \\ge 1.00\\text{ SOL}$ ($10^9$ lamports) with unbounded upper valuation.

$$P_{\\text{beneficiary}} = P_{\\text{list}} - \\Phi_{\\text{market}}, \\qquad \\Phi_{\\text{market}} = 0.025 \\cdot P_{\\text{list}}$$

### Zero-Royalty Permanence

Mint Market enforces $0\\%$ creator royalties across both **MintMarket Listing** and **Self Mint** paths. On-chain **ImmutableMetadata** locks \`name\` and \`uri\` permanently at creation time.`,
  },
  {
    id: 'media-and-mint-machine',
    number: '03',
    title: 'Mint Machine Media Specs & Dual Execution',
    shortLabel: 'Mint Machine',
    subtitle: 'Accepted image formats, 720p shortest-side baseline, 2 MB upload limit, and MintMarket Listing vs Self Mint modes.',
    updatedLabel: 'Revision 3.0 · Studio Spec',
    markdownSource: `## Verified Media Upload Standard

- **Accepted Formats:** Verified \`PNG\`, \`JPG/JPEG\`, and XSS-sanitized \`SVG\` files checked via binary magic bytes and \`DOMPurify\`.
- **Size & Resolution:** Maximum **2.00 MB** payload; any aspect ratio permitted with a raster minimum baseline of $\\min(w, h) \\ge 720\\text{ px}$.
- **Protocol & Beneficiary:** Creator selects **Solana** and binds any valid on-curve **Beneficiary Address** before publishing.

### Two Independent Execution Paths

- **MintMarket Listing:** Signs an off-chain Ed25519 voucher ($0$ creator gas) and lists directly in Mint Market.
- **Self Mint:** Mints the 1-of-1 Metaplex Core NFT directly into the connected creator wallet immediately.`,
  },
  {
    id: 'discovery-ranking',
    number: '04',
    title: 'NFT Types, Filters & Finest Items First',
    shortLabel: 'Discovery',
    subtitle: 'Curated 10-type taxonomy with palette indicators and multi-signal marketplace ranking math.',
    updatedLabel: 'Revision 3.0 · Ranking Spec',
    markdownSource: `## Multi-Signal Finest Quality Index

By default, Mint Market ranks items by composite quality, provenance completeness, media fidelity, and recency:

$$\\text{FQ}(x) = \\big(0.35\\,Q_{\\text{meta}} + 0.25\\,M_{\\text{media}} + 0.20\\,T_{\\text{prov}} + 0.20\\,E_{\\text{curated}}\\big) \\cdot D(\\Delta t)$$

Collectors can filter by **single or combined NFT Types**, **Publishing Date**, **SOL Price Range ($\\ge 1.00\\text{ SOL}$)**, **Listing Status**, and **Signed Voucher Verification**.`,
  },
];
