import type { DocsSectionPage } from '../types/marketplace';

export const DOCS_PAGES: DocsSectionPage[] = [
  {
    id: 'protocol-overview',
    number: '01',
    title: '1-of-1 Ownership & Permanence',
    shortLabel: 'Overview',
    subtitle: 'How Mint Market guarantees authentic 1-of-1 digital editions with full transferability on Solana.',
    updatedLabel: 'Solana',
    markdownSource: `## Authentic 1-of-1 Editions

Every artwork published or minted through Mint Market is issued as a unique **1-of-1** digital edition on **Solana** with permanent metadata and **0% creator royalties**. Collector assets carry no transfer locks, so you own them freely and can hold or transfer them in any Solana wallet.

> **Platform Treasury:** Platform fees from marketplace purchases ($8.1\\%$) and direct self-mints ($0.025\\text{ SOL}$ total) route directly on-chain to \`98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa\`.

### Single-Signature Purchase

When you collect a listed 1-of-1 edition on Mint Market, one wallet approval settles the entire transaction together:

- **Creator Proceeds ($91.9\\%$):** Transfers directly to the creator's payout wallet address.
- **Platform Fee ($8.1\\%$):** Transfers directly to the Mint Market treasury.
- **Network & Minting Fees:** Covered on top at checkout so the creator receives the full $91.9\\%$ share.
- **Immediate Delivery:** Your 1-of-1 edition is delivered straight to your connected wallet with a permanent **\`https://mintmarket.org/ipfs/<cid>\`** record.`,
  },
  {
    id: 'pricing-floor',
    number: '02',
    title: 'Pricing & Fee Structure',
    shortLabel: 'Pricing & Fees',
    subtitle: 'Transparent SOL pricing rules for Mint Market listings and direct wallet minting.',
    updatedLabel: 'Pricing',
    markdownSource: `## Marketplace Listing Fees (8.1%)

All Mint Market listings start at a minimum price of $P_{\\text{list}} \\ge 1.00\\text{ SOL}$. When an edition is collected, the buyer pays standard Solana network and minting fees on top of the listing price:

$$P_{\\text{creator}} = 0.919 \\cdot P_{\\text{list}}, \\qquad \\Phi_{\\text{platform}} = 0.081 \\cdot P_{\\text{list}}$$

## Direct Self Mint (0.025 SOL Total)

Creators who mint a 1-of-1 directly to their own connected wallet pay a single flat **$0.025\\text{ SOL}$** fee. Solana network and minting costs are covered within that amount, and the remainder settles the platform fee in the same signature.`,
  },
  {
    id: 'media-and-mint-machine',
    number: '03',
    title: 'Using Mint Machine',
    shortLabel: 'Mint Machine',
    subtitle: 'Two dedicated creation flows for listing on the marketplace or minting directly to your wallet.',
    updatedLabel: 'Studio Guide',
    markdownSource: `## Two Ways to Create

- **MintMarket Listing (Account Sign-In Required):** Sign in with your account to list a 1-of-1 edition with **$0$ upfront gas** and no wallet connection required. When a collector purchases the edition, it is removed from active marketplace listings while its permanent **\`mintmarket.org\`** record remains preserved. Cancelled listings are removed completely.
- **Self Mint (Wallet Connection Required):** Connect a Solana wallet to mint an edition directly to your address for **$0.025\\text{ SOL}$** with no account sign-in required. Duplicate protection prevents the same artwork from being minted more than once.

### Artwork Requirements

- **Supported Formats:** Clean \`PNG\`, \`JPG/JPEG\`, and \`SVG\` files up to **2.00 MB**.
- **Resolution:** Raster images must measure at least **720px** on their shortest side.`,
  },
  {
    id: 'discovery-ranking',
    number: '04',
    title: 'Categories & Discovery',
    shortLabel: 'Discovery',
    subtitle: 'Browse Mint Market using categories, date windows, and SOL price filters.',
    updatedLabel: 'Discovery',
    markdownSource: `## Browsing & Filtering

By default, Mint Market highlights **Featured** artworks based on presentation quality, artwork resolution, and listing freshness.

Collectors can combine multiple **Categories**, filter by **Published** date window, set a **SOL Price Range ($\\ge 1.00\\text{ SOL}$)**, or narrow results to **Available** and **Verified Listings**.`,
  },
];
