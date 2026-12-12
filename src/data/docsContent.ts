import type { DocsGroupId, DocsSectionPage } from '../types/marketplace';

export const DOCS_GROUP_ORDER: readonly DocsGroupId[] = [
  'Platform & Economics',
  'Guides & Comparisons',
  'Core Legal Policies',
  'Regulatory & Compliance',
  'Trust & Verification',
  'Security & Operations',
];

export const DOCS_PAGES: DocsSectionPage[] = [
  {
    id: 'about',
    number: '01',
    group: 'Platform & Economics',
    title: 'About Mint Market',
    shortLabel: 'About Mint Market',
    subtitle:
      'What Mint Market is, how our 1-of-1 Solana marketplace works from creation to collecting, and how artists and buyers connect directly without anyone holding custody.',
    updatedLabel: 'Updated December 2026',
    readTimeLabel: '6 min read',
    markdownSource: `## What Mint Market Is

**Mint Market** is a curated digital art marketplace and creation studio built exclusively for **1-of-1 editions** on **Solana**. Every work published or created through the platform is strictly a single original edition (\`1 of 1\`), carries **0% creator resale royalties**, and arrives **unfrozen** inside the collector's own wallet upon purchase.

Mint Market is designed, operated, and maintained as an independent software product by **[Nullminds](https://nullminds.me)**, an independent digital product studio founded by **Gurutva Murdia** in **Udaipur, Rajasthan, India**. Rather than acting as a trading exchange, custodial vault, or fractional marketplace, Mint Market serves as a direct publishing, verification, and settlement space connecting digital artists directly with collectors.

> **Core Premise:** Every work on Mint Market represents one unique edition with one verifiable origin on Solana. We do not support multi-copy drops, fractional shares, auction bidding wars, or asset lockups.

---

## Core Design Principles

1. **Strict 1-of-1 Scarcity:** Each published artwork is permanently capped at a single edition (\`1 of 1\`). Automated image checks prevent identical artwork files from being published or minted twice through Mint Market.
2. **Direct Wallet Ownership:** Creators never lock their artwork into a holding contract while waiting for a buyer, and Mint Market never holds private keys, recovery phrases, or user SOL balances.
3. **Single-Approval Checkout:** Buying a listed piece completes payment distribution and creation of the 1-of-1 collectible together in one single wallet confirmation. Either the creator receives payment and the collector receives the newly minted 1-of-1 artwork at the exact same moment, or nothing changes.
4. **Full Collector Freedom:** Collected works carry permanent artwork details paired with an unfrozen transfer state and \`0%\` resale royalty restrictions, meaning collectors are never blocked when holding, displaying, or moving their pieces across external Solana wallets.
5. **Accessible Entry for Creators:** Artists can publish listings to the Mint Market gallery using email or Google sign-in with zero upfront SOL cost, or connect a Solana wallet directly when choosing to self-mint straight to their own address.

---

## How the Platform Functions

Mint Market is organized into three integrated areas that match how works are created, discovered, and managed:

### 1. Mint Market (Discovery & Direct Collecting)

The public marketplace displays verified 1-of-1 editions across ten curated creative mediums: **Art**, **Photo**, **Meme**, **Meta**, **Aesthetic**, **Random**, **Generative**, **3D**, **Pixel**, and **Collectible**. Collectors can combine multiple category filters, filter by how recently works were published (\`24h\`, \`7d\`, \`30d\`), set SOL price bounds above the \`1.00 SOL\` floor, inspect high-resolution artwork, and review creator details before buying.

When a collector chooses to buy an available work:
- The collector connects a compatible Solana wallet (such as Phantom, Solflare, or another Solana wallet app).
- Mint Market briefly holds checkout availability so two buyers cannot attempt to claim the same 1-of-1 work at the exact same instant.
- The platform prepares the permanent artwork record, verifies pricing and uniqueness checks, and builds one Solana transaction sending **$91.9\\%$** to the creator's designated payout wallet and **$8.1\\%$** to the platform treasury while delivering the 1-of-1 artwork directly into the collector's wallet.
- Once confirmed on Solana, the listing updates permanently from available to sold, and temporary pre-sale files are cleaned up automatically.

### 2. Mint Machine (Two Creation Workflows)

Creators enter **Mint Machine** to upload original \`PNG\`, \`JPG/JPEG\`, or safe \`SVG\` artwork (up to \`5.00 MB\`, minimum \`720px\` shortest side for image files), enter edition details, and choose between two clear creation paths:

- **List on Mint Market (Account Sign-In · Zero Upfront Cost):** Designed for artists who want immediate gallery exposure without paying Solana network fees or connecting a wallet up front. The creator signs in with an account, enters a valid Solana payout wallet address, sets a fixed listing price of at least \`1.00 SOL\`, and publishes a signed listing record. No collectible is created on Solana until a collector buys the work.
- **Direct Self Mint (Wallet Connection · \`0.025 SOL\`):** Built for creators who want a verified 1-of-1 collectible sent straight into their own wallet in one step. The artist connects a Solana wallet, pays a flat fee of \`0.025 SOL\`, and receives the minted artwork immediately without needing an email sign-in.

### 3. Portfolio & Public Creator Showcases (\`/portfolio\` & \`/creator/:slug\`)

Signed-in creators use **Portfolio** to manage every listing tied to their account—reviewing active listings, verified payout addresses, completed sales, transaction links, and cancelled works—alongside live 1-of-1 works in their connected wallet and Direct Self Mint history. Creators can also claim a custom sharable portfolio link (\`/creator/your-name\`) with a public bio and social links to showcase all Buy Now pieces, sold works, and Direct Self Mints in one dedicated gallery page. Unsold listings can be cancelled cleanly by the creator at any time with zero penalty.

---

## Lifecycle of a Listed 1-of-1 Edition

| Stage | Custody & Ownership | Storage & Verification |
| --- | --- | --- |
| **1. Artwork Upload** | Zero blockchain transaction; creator holds original source files. | File checked for valid format (\`PNG\`, \`JPG\`, \`SVG\`), size baseline (\`>= 720px\`), vector safety, and duplicate protection. |
| **2. Marketplace Listing** | Available on Mint Market; no holding contract or token created yet. | Signed listing record (\`30-day\` validity) locks creator payout wallet, price (\`>= 1.00 SOL\`), and unique artwork fingerprint. |
| **3. Single-Approval Purchase** | Buyer approves one wallet prompt; SOL splits ($91.9\\%$ / $8.1\\%$) and artwork delivers directly to buyer. | Permanent artwork link anchored on Solana alongside a uniqueness record preventing duplicate re-mints. |
| **4. Post-Sale / Cancel** | If sold, buyer holds unfrozen 1-of-1 collectible. If cancelled, no token is ever created. | Temporary listing files are cleaned up automatically while permanent provenance records remain intact for collected pieces. |

---

## Parent Venture, Brand Identity & Further Reading

Mint Market operates under the direction and governance of **[Nullminds](https://nullminds.me)**, founded by Gurutva Murdia in Udaipur, Rajasthan, India. Mint Market (\`https://mintmarket.org\`) is dedicated strictly to **1-of-1 digital art on Solana** and is not affiliated with vintage clothing markets, consumer retail stores, or similarly named offline entities—read our full identity and verification brief on [About Mint Market](route:/about).

For deep-dive creator tutorials, collector security playbooks, and side-by-side platform benchmarks, explore **[Mint Market Insights](route:/insights)**, including [How to Mint & Sell True 1/1 Art on Solana](insight:how-to-mint-and-sell-1-of-1-art-on-solana), [Metaplex Core Architecture Guide](insight:metaplex-core-architecture-guide), and [Inside Mint Market & Nullminds](insight:inside-mint-market-nullminds-architecture). All support questions, creator inquiries, takedown notices, and legal communications are handled directly through our official team channel at **[nullminds@outlook.com](mailto:nullminds@outlook.com)**.`,
  },
  {
    id: 'pricing',
    number: '02',
    group: 'Platform & Economics',
    title: 'Pricing & Fee Schedule',
    shortLabel: 'Pricing & Fees',
    subtitle:
      'Complete overview of marketplace listing costs, creator proceeds, the 1.00 SOL minimum floor, the 0.025 SOL Direct Self Mint fee, network costs, and 0% resale royalties.',
    updatedLabel: 'Effective December 2026',
    readTimeLabel: '5 min read',
    markdownSource: `## Transparent Pricing Overview

Mint Market uses a clear, predictable pricing model with **no subscription plans**, **no hidden spreads**, **no withdrawal fees**, and **zero recurring holding charges**. Creators know their exact percentage share before publishing, and collectors always see one clear total before approving a purchase in their Solana wallet.

| Workflow | Upfront Creator Cost | Listing Floor | Creator Share | Platform Fee | Secondary Royalty |
| --- | --- | --- | --- | --- | --- |
| **List on Mint Market** | \`0.000 SOL\` | \`1.00 SOL\` minimum | **\`91.9%\`** of set price | **\`8.1%\`** upon sale | **\`0%\`** |
| **Direct Self Mint** | \`0.025 SOL\` | Not listed on market | Creator keeps 1-of-1 artwork | \`0.025 SOL\` | **\`0%\`** |
| **Cancel Unsold Listing** | \`0.000 SOL\` | — | Listing removed cleanly | \`0.000 SOL\` | — |

---

## Marketplace Listing Fee Split (8.1% / 91.9%)

Every artwork listed for sale on Mint Market must have a fixed listing price of at least **$P_{\\text{list}} \\ge 1.00\\text{ SOL}$**. Mint Market does not permit free listings, low-price spam drops, or variable reserve auctions.

When a collector purchases a listed 1-of-1 edition, the Solana transaction distributes the creator's set listing price automatically in one step:

$$P_{\\text{creator}} = 0.919 \\times P_{\\text{list}}, \\qquad \\Phi_{\\text{market}} = 0.081 \\times P_{\\text{list}}$$

- **Creator Payout (\`91.9%\`):** Sent straight from the buyer's wallet to the creator's chosen Solana payout address in the exact same transaction that creates the artwork. Mint Market never holds creator revenue in an intermediate balance waiting for withdrawal.
- **Platform Fee (\`8.1%\`):** Sent directly to the official platform treasury address \`98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa\` only when a sale completes. If an artwork remains unsold or is cancelled, Mint Market charges nothing.

> **Treasury Verification:** All Mint Market platform fees route exclusively to \`98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa\`. Automated checkout checks confirm the exact payout addresses and percentages before every transaction is approved.

---

## Direct Self Mint Pricing (0.025 SOL)

Creators who choose **Direct Self Mint** in Mint Machine receive an authentic, unfrozen 1-of-1 collectible straight in their connected Solana wallet for a flat fee of **\`0.025 SOL\`**.

There are no variable tiers, extra add-ons, or hidden charges. Minting directly to your wallet costs **\`0.025 SOL\`** in one single wallet confirmation, giving you an authentic 1-of-1 digital artwork with permanent provenance and 0% resale royalty.

---

## Network Overhead at Checkout

When a collector buys a marketplace listing, the creator receives the full **$91.9\\%$** share of their listed SOL price without losing money to Solana network charges. To keep creator payouts exact, the buyer's single all-inclusive price includes standard Solana network creation costs:

- **Solana Network Processing Fee:** Standard fee required by Solana validators to process the transaction.
- **Priority Confirmation Buffer:** Keeps purchases fast and reliable even during busy network periods.
- **Permanent Digital Art Storage Rent:** Permanently funds on-chain storage for the collector's new 1-of-1 collectible so it stays in their wallet forever.
- **Duplicate Protection Record:** Locks the uniqueness proof on Solana so no identical copy of that artwork file can ever be listed or minted again.

### Single All-Inclusive Collector Price Display

To keep collecting simple and transparent, every Mint Market listing card, artwork detail page (\`/market/:slug\`), and checkout dialog displays **one single, all-inclusive Buy Now price** equal to the creator's set listing price plus required Solana creation overhead ($P_{\\text{buyer}} = P_{\\text{list}} + \\text{overhead}$). Crucially, the **8.1%** platform fee is always calculated strictly on the creator's set listing price ($P_{\\text{list}}$) alone—never applied to Solana network or storage fees. For example, when a creator sets a price of \`1.00 SOL\`, the buyer sees one clear price in the gallery (\`~1.0062 SOL\`), while the artist's \`91.9%\` (\`0.919 SOL\`) and Mint Market's \`8.1%\` (\`0.081 SOL\`) are calculated strictly on \`1.00 SOL\`.

---

## Worked Fee Examples

| Scenario | Creator Set Price | Creator Receives | Platform Treasury | Collector Network Overhead |
| --- | --- | --- | --- | --- |
| **Floor Listing** | \`1.000 SOL\` | \`0.9190 SOL\` | \`0.0810 SOL\` | Est. Solana creation & network fees (~0.007–0.012 SOL) |
| **Mid-Tier Piece** | \`5.000 SOL\` | \`4.5950 SOL\` | \`0.4050 SOL\` | Est. Solana creation & network fees (~0.007–0.012 SOL) |
| **Flagship Edition** | \`25.000 SOL\` | \`22.9750 SOL\` | \`2.0250 SOL\` | Est. Solana creation & network fees (~0.007–0.012 SOL) |
| **Direct Self Mint** | N/A (Creator keeps artwork) | Receives 1-of-1 artwork | \`0.025 SOL\` | None |

---

## Zero Resale Royalties & Cancellation Terms

- **0% Enforced Resale Royalties:** Every collectible created via Mint Market carries **0% resale royalties**. Once a collector owns a 1-of-1 piece, Mint Market never charges, intercepts, or restricts wallet-to-wallet transfers or external marketplace resales. Read [Why 0% Royalties Matter for Collectors](insight:why-0-percent-royalties-matter-for-collectors) and [All-Inclusive Solana NFT Pricing Math](insight:all-inclusive-solana-nft-pricing-math) for detailed worked economics.
- **Free Cancellation:** Creators can cancel any unsold listing at any moment inside **Portfolio** with zero fee. Once a collector's purchase confirms on Solana, however, the transfer is permanent and cannot be reversed or refunded. See [Royalties & Risk Disclosures](doc:royalties-risk-disclosures) for full details.`,
  },
  {
    id: 'nullminds-jurisdiction',
    number: '03',
    group: 'Platform & Economics',
    title: 'Nullminds & Indian Jurisdiction',
    shortLabel: 'Nullminds & Law',
    subtitle:
      'Parent-entity disclosure for Nullminds (nullminds.me), applicable Republic of India statutory frameworks, Grievance Officer details, and exclusive venue in Udaipur, Rajasthan.',
    updatedLabel: 'Effective December 2026',
    readTimeLabel: '6 min read',
    markdownSource: `## Parent Entity Disclosure

**Mint Market** is an independent software project built and operated by **[Nullminds](https://nullminds.me)**, an independent software venture and digital product studio founded and run by **Gurutva Murdia** in **Udaipur, Rajasthan, India**.

Because Mint Market operates under the Nullminds umbrella, all governance policies, applicable laws, intermediary rules, privacy obligations, and legal venues governing **[Nullminds](https://nullminds.me)** apply in full to Mint Market, its website, its services, and user agreements.

| Corporate & Statutory Attribute | Verified Disclosure |
| --- | --- |
| **Parent Venture / Operator** | **Nullminds** ([https://nullminds.me](https://nullminds.me)) |
| **Founder & Principal Operator** | Gurutva Murdia |
| **Platform** | Mint Market (mintmarket.org) |
| **Governing Jurisdiction** | **Republic of India** |
| **Exclusive Seat & Courts Venue** | **Udaipur, Rajasthan, India** |
| **Official Legal & Support Contact** | **[nullminds@outlook.com](mailto:nullminds@outlook.com)** |
| **Grievance Officer** | Designated Officer, Nullminds Legal & Trust Desk (\`nullminds@outlook.com\`) |
| **Supported Payment Method** | Solana (SOL) wallet-to-wallet settlement only (non-custodial; no card or bank rails) |

---

## Governing Law: Republic of India

Access to and use of Mint Market—whether as a creator publishing listings, a creator using Direct Self Mint, a collector completing purchases, or a visitor reading documentation—is governed by and interpreted in accordance with the **laws of the Republic of India**, without applying conflict-of-law rules from other jurisdictions.

Where mandatory local consumer, data-protection, or copyright rules in a user's country of residence apply by law and cannot be waived by agreement, those mandatory local protections operate alongside India's foundational governance over Nullminds' operations.

---

## Applicable Indian Statutory Frameworks

Nullminds structures Mint Market's legal and operational policies to align with core Indian digital, commercial, privacy, and intellectual property laws:

1. **Indian Contract Act, 1872:** Governs electronic contract formation, minimum age of majority (**18 years or older**), capacity to enter binding agreements, acceptance of our [Terms of Service](doc:terms-of-service), and clear non-custodial responsibilities between independent buyers and sellers.
2. **Information Technology Act, 2000 & IT (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021:** Nullminds operates Mint Market as a neutral technical intermediary providing gallery publishing and transaction preparation tools for user-submitted digital artworks. We maintain clear prohibited-content standards, notice-and-takedown compliance, and a designated Grievance Officer channel to review complaints promptly.
3. **Digital Personal Data Protection Act, 2023 (DPDP Act):** Establishes Nullminds as the Data Fiduciary for limited account information (such as sign-in email addresses and support messages), guaranteeing clear purpose limitation, consent, security safeguards, and user access or deletion rights.
4. **Copyright Act, 1957 (India):** Protects original artistic works created by artists using Mint Market, confirms that minting an edition does not strip creators of statutory copyright, and establishes takedown procedures for unauthorized copies.
5. **Arbitration and Conciliation Act, 1996:** Governs binding dispute resolution arising out of Mint Market or Nullminds, establishing **Udaipur, Rajasthan, India** as the exclusive seat of arbitration.
6. **Income-tax Act, 1961 (Sections 115BBH & 194S Context):** Recognizes Virtual Digital Asset (VDA) tax rules applicable to Indian tax residents. Because Mint Market works strictly through peer-to-wallet SOL transfers without holding customer funds or acting as a custodial exchange, users remain personally responsible for reviewing and fulfilling any tax reporting or withholding duties that apply to them.

---

## Exclusive Seat & Venue: Udaipur, Rajasthan

Subject to the dispute resolution terms in our [Terms of Service](doc:terms-of-service):

- The **seat and venue of arbitration** for any claim or legal dispute involving Mint Market or Nullminds shall be **Udaipur, Rajasthan, India**, conducted in English by a sole arbitrator appointed under the **Arbitration and Conciliation Act, 1996**.
- To the extent any court proceeding is permitted outside arbitration, the **competent courts in Udaipur, Rajasthan, India** hold exclusive jurisdiction, and every user consents to the jurisdiction of those courts.

---

## Grievance Redressal & Official Notices

In accordance with Indian Information Technology intermediary rules and the Digital Personal Data Protection framework, Nullminds maintains a direct Grievance & Compliance Desk:

- **Primary Email:** **[nullminds@outlook.com](mailto:nullminds@outlook.com)**
- **Recommended Subject Lines:** Use clear headers such as \`[Legal Notice — Mint Market]\`, \`[Grievance / Takedown — Artwork Name]\`, or \`[Privacy Data Request]\` so inquiries are routed quickly.
- **Response Commitments:** Statutory user grievances and takedown notices received at \`nullminds@outlook.com\` are acknowledged within **24 hours** and acted upon within **15 calendar days** (or within **72 hours** for urgent safety or court-ordered matters), with clear updates whenever verification requires extra review.

> **Independence & Identity Verification:** Mint Market ([mintmarket.org](route:/about)) is an independent 1-of-1 Solana digital art marketplace built by Nullminds and is not affiliated with Solana Labs, the Solana Foundation, Metaplex Foundation, Phantom, Google Firebase, Cloudflare, or unrelated retail businesses using "Mint Market" in other industries. Read [Inside Mint Market & Nullminds](insight:inside-mint-market-nullminds-architecture) for complete operator provenance. Third-party wallet and infrastructure providers operate under their own separate terms.`,
  },
  {
    id: 'buyer-guide',
    number: '04',
    group: 'Guides & Comparisons',
    title: 'Guide to 1-of-1 Collecting & Pricing',
    shortLabel: 'Collector Guide',
    subtitle:
      'Step-by-step guide to evaluating 1-of-1 digital art on Solana, understanding all-inclusive Buy Now prices, verifying creator pages, and collecting in one wallet approval.',
    updatedLabel: 'Updated December 2026',
    readTimeLabel: '6 min read',
    markdownSource: `## Answer First: How Collecting Works on Mint Market

Collecting an original **1-of-1 digital artwork** on **Mint Market** takes a funded Solana wallet (such as Phantom or Solflare), one visit to the artwork's dedicated page (\`/market/:slug\`), and a **single wallet approval**. Every Buy Now price shown across the marketplace is already **all-inclusive**—combining the artwork purchase plus Solana creation and network costs into one clear number with zero surprise fees at checkout.

---

## What Makes a Mint Market 1-of-1 Edition Distinct

Unlike open-edition drops, profile-picture collections, or multi-copy prints, every piece on Mint Market carries strict guarantees:

1. **Strict Single-Edition Cap (\`1 of 1\`):** No second copy can ever be created from the same listing.
2. **Automatic Duplicate Protection:** Before any artwork goes live, Mint Market checks the image file's unique digital fingerprint against active listings and permanent Solana uniqueness records so the same file cannot be minted twice.
3. **Permanent Provenance in Your Wallet:** Every purchased work arrives straight in your wallet as an unfrozen **1-of-1 Solana collectible** with locked artwork details, creator attribution, permanent media links, and \`0%\` resale royalty restrictions.
4. **True Native Proportions:** Every artwork renders in its original dimensions—tall portrait, square, landscape, or wide panorama—without being forced into cropped uniform boxes.

---

## Understanding All-Inclusive Buy Now Pricing

Mint Market keeps checkout simple by displaying **one single all-inclusive price** everywhere an artwork appears:

- **What You See Is What You Pay:** When you see \`1.0062 SOL\` on a listing card or artwork page, that single figure covers the creator's \`1.00 SOL\` price plus Solana collectible storage rent and network confirmation fees.
- **How Creators Get Paid Inside That Same Approval:** Inside that single Solana transaction, Mint Market routes **\`91.9%\`** of the creator's set price directly to the creator's payout wallet and **\`8.1%\`** to the platform treasury—never taking \`8.1%\` on top of network fees.
- **Zero Pre-Deposits Required:** You never deposit SOL into a marketplace balance before buying. Funds stay in your wallet until the moment your 1-of-1 collectible arrives.

| Step | Action Required | Custody | Finality |
| --- | --- | --- | --- |
| **1. Explore** | Open \`/market/:slug\` or a creator page \`/creator/:slug\` | Free public browsing; no sign-in needed | Reversible browsing |
| **2. Connect** | Connect Phantom, Solflare, or another Solana wallet | You keep 100% control of your wallet | Session only |
| **3. Buy Now** | Click **Buy Now** and approve one single total in your wallet | Brief single-buyer checkout lock active | Confirms in seconds |
| **4. Own & Move** | Receive your unfrozen 1-of-1 collectible in your wallet | Full personal ownership (\`0%\` resale fee) | Permanent on Solana |

---

## Pre-Purchase Verification Checklist for Collectors

Before clicking **Buy Now** on any 1-of-1 work:

- **Inspect Full Artwork Details:** Open the piece's \`/market/:slug\` page to inspect the artwork at full clarity, check its category and dimensions, and read the creator's edition notes.
- **Visit the Creator's Public Portfolio:** Click through to \`/creator/:slug\` when available to see the creator's bio, website, X profile, and previously sold or self-minted 1-of-1 pieces.
- **Explore Medium Playbooks:** Deepen your collecting strategy by browsing curated categories—[Art](route:/market/art), [Photo](route:/market/photo), [Generative](route:/market/generative), [3D](route:/market/3d), and [Pixel](route:/market/pixel)—alongside our long-form guides: [Solana Wallet Safety & Fixed-Price Collecting](insight:solana-wallet-safety-and-fixed-price-collecting) and [SHA-256 Uniqueness & IPFS Archiving](insight:sha256-artwork-uniqueness-and-ipfs-archiving).
- **Review Creator Payout Address:** Every listing displays the creator's verified Solana payout address alongside category tags and origin verification.
- **Confirm Wallet Balance:** Make sure your connected wallet holds slightly more than the displayed all-inclusive SOL price for a smooth confirmation. For full program and treasury verification addresses, read [Trust & On-Chain Verification](doc:trust-and-contracts).`,
  },
  {
    id: 'mint-market-vs-alternatives',
    number: '05',
    group: 'Guides & Comparisons',
    title: 'Mint Market vs. Other NFT Marketplaces',
    shortLabel: 'Platform Comparison',
    subtitle:
      'Side-by-side comparison showing how Mint Market differs from multi-chain aggregators, floor-trading order books, and contract-escrow marketplaces.',
    updatedLabel: 'Updated December 2026',
    readTimeLabel: '7 min read',
    markdownSource: `## Answer First: How Mint Market Compares

**Mint Market** is purpose-built exclusively for **non-custodial, fixed-price 1-of-1 digital art on Solana**, whereas **Magic Eden**, **Tensor**, **Exchange.art**, and **OpenSea** operate mostly as broad multi-collection marketplaces, active trading order books, or auction venues that require creators to mint upfront or lock assets into escrow. Artists on Mint Market pay **\`0 SOL\`** to publish listings, pay **\`0.025 SOL\`** for Direct Self Mints, settle sales in one wallet approval with a **\`91.9%\` / \`8.1%\`** split on creator set price, and give collectors **\`0%\` resale royalty freedom**.

---

## Direct Marketplace Comparison Matrix (2026)

| Feature | Mint Market | Exchange.art | Magic Eden | Tensor | OpenSea |
| --- | --- | --- | --- | --- | --- |
| **Primary Focus** | Strictly \`1-of-1\` fine digital art | Solana 1-of-1 & editions | Multi-chain collections & drops | Pro floor trading | Multi-chain collectibles |
| **Network & Standard** | Solana (**Metaplex Core**) | Solana legacy / Core | Solana, BTC, EVM, etc. | Solana trading pools | Ethereum, Base, Solana, etc. |
| **Listing Cost for Artists** | **\`0.000 SOL\`** (buyer covers creation rent at sale) | Gas + minting/listing fees | Creator mint + collection setup | Pool setup fees | Gas or contract deployment |
| **Direct Self Mint Fee** | **\`0.025 SOL\`** flat fee | Custom mint flow | Launchpad application / gas | N/A | Contract deployment gas |
| **Primary Fee Split** | **\`91.9%\`** creator / **\`8.1%\`** platform | Variable platform fee | Marketplace + launchpad fees | Trading fee / taker rebates | Variable marketplace cut |
| **Buyer Price Display** | **Single all-inclusive SOL price** (no surprise extras) | Sticker + separate fees | Sticker + gas/protocol fees | Spread + protocol fees | Sticker + gas fees |
| **Custody During Listing** | **100% escrowless — mints directly to buyer at sale** | Escrow / auction contract | Escrow / liquidity pools | Shared liquidity pools | Smart contract approvals |
| **Duplicate Artwork Guard** | **Automatic file fingerprint check** on Solana | Manual review | None on individual files | Collection-level only | Basic heuristics |
| **Secondary Resale Royalty** | **\`0%\` unfrozen** forever | Creator-configured | Collection dependent | Royalty toggle rules | Optional / variable |

---

## Key Differences That Matter

### 1. Zero Upfront Cost vs. Paying Before You Sell
On many traditional NFT marketplaces, independent artists have to pay fees to deploy collections and mint works **before** knowing if a collector will buy. On Mint Market, signed-in creators publish verified \`1-of-1\` listings for **\`0.000 SOL\`**, with strict image quality checks (\`>= 720px\`), vector safety, and duplicate protection built in at no cost.

### 2. No Escrow Vaults vs. Locked Inventory
Auction and order-book platforms often lock pre-minted tokens inside marketplace holding contracts until a trade completes. Mint Market **never holds artworks or buyer SOL**. Nothing is created until a collector approves one single transaction that sends **\`91.9%\`** to the creator and **\`8.1%\`** to Mint Market while delivering the 1-of-1 piece straight into the buyer's wallet.

### 3. One Honest Price vs. Stacked Checkout Fees
Many platforms display a clean headline price on category cards and then add extra service fees and network costs during multi-step checkout screens. Mint Market includes Solana creation overhead upfront in every displayed **Buy Now** price from browsing all the way to wallet approval.

### 4. Built for Original Art Instead of Speculative Floor Trading
Tensor and Magic Eden are built around fast collection floor trading, bidding pools, and points campaigns. Mint Market removes bidding bots, wash-trading rewards, and floor-sweeping clutter so artists and collectors can experience original 1-of-1 works in true native aspect ratios under clear rules governed by [Nullminds & Indian Law](doc:nullminds-jurisdiction). For deeper comparisons, read [Best 1-of-1 Solana NFT Marketplaces in 2026](insight:best-1-of-1-solana-marketplaces-2026) and [Non-Custodial vs. Escrow NFT Marketplaces](insight:non-custodial-vs-escrow-nft-marketplaces).`,
  },
  {
    id: 'escrowless-and-zero-royalties',
    number: '06',
    group: 'Guides & Comparisons',
    title: 'Direct Delivery & 0% Resale Royalties',
    shortLabel: 'Escrowless & 0% Royalty',
    subtitle:
      'Why Mint Market uses single-approval direct delivery instead of marketplace holding contracts, and why 0% resale royalties protect full collector ownership.',
    updatedLabel: 'Updated December 2026',
    readTimeLabel: '6 min read',
    markdownSource: `## Answer First: Why Direct Delivery & 0% Royalties Matter

**Direct single-approval settlement** means neither artworks nor buyer funds ever sit inside an intermediary holding vault waiting to be released: in one Solana transaction, payment splits between creator and platform at the exact moment the **1-of-1 collectible** is created directly inside the buyer's wallet. Combined with **0% enforced resale royalties**, collectors receive an unfrozen digital artwork they truly control and can freely hold, transfer, or sell anywhere without extra transfer fees or lockouts.

---

## How Direct Delivery Eliminates Middleman Risk

Traditional digital art venues typically rely on one of two middleman models:
- **Platform Balances:** Users deposit funds into an internal marketplace account, creating withdrawal delays or platform solvency risks.
- **Smart-Contract Holding Vaults:** Creators transfer pre-minted artworks into shared marketplace escrow contracts while waiting for a buyer.

Mint Market avoids both risks completely through **one-step direct execution**:

1. **Pre-Sale Listing State:** When an artist publishes on Mint Market, their signed listing locks the payout wallet, fixed price (\`>= 1.00 SOL\`), \`1 of 1\` edition cap, and unique image fingerprint—no collectible is sitting in any holding vault.
2. **Brief Checkout Availability Lock:** Clicking **Buy Now** briefly reserves the listing so two buyers cannot pay for the same 1-of-1 artwork at once.
3. **Verified Single-Approval Transaction:** Mint Market verifies the \`91.9%\` creator transfer, \`8.1%\` treasury transfer, collectible creation, and duplicate-prevention lock, then hands one complete transaction to your Solana wallet.
4. **All-or-Nothing Completion:** Either Solana completes every transfer and delivers the artwork in one step, or nothing is spent and the listing remains available.

---

## Why Mint Market Sets 0% Secondary Royalties

Disagreements over enforced resale royalties across marketplaces led to frozen transfers, conflicting blocklists, and tokens trapped inside specific venues. Mint Market chooses a clear **creator-first primary model**:

- **Creators Keep More Upfront (\`91.9%\`):** Instead of waiting years hoping for unpredictable resale royalties, artists keep **\`91.9%\`** of their full primary sale immediately upon purchase.
- **Collectors Receive Unfrozen Property:** Every Mint Market 1-of-1 edition has locked metadata, zero freeze delegates, zero transfer blockers, and **\`0%\` resale royalty enforcement**.
- **Works Everywhere on Solana:** Once collected, your 1-of-1 piece moves smoothly across cold-storage wallets (Ledger via Phantom/Solflare), personal collections, gallery frames, and external Solana marketplaces with zero transfer interference.

| Property | Traditional Escrow Marketplace | Mint Market Direct Architecture |
| --- | --- | --- |
| **Artwork Custody While Listed** | Locked in marketplace vault | **Zero escrow** — created straight into buyer wallet at sale |
| **Cancelling an Unsold Work** | Requires a paid blockchain unlisting transaction | **Instant free cancellation** from Portfolio |
| **Buyer Confidence** | Depends on platform escrow release | **One transaction** guarantees simultaneous payment & delivery |
| **Portability After Purchase** | Often limited by transfer rules | **100% unfrozen**, \`0%\` enforced resale lock |

Verify our public treasury and Solana program addresses in [Trust & On-Chain Verification](doc:trust-and-contracts), review full license terms in [Royalties & Risk Disclosures](doc:royalties-risk-disclosures), and explore our extended essays: [Non-Custodial vs. Escrow NFT Marketplaces](insight:non-custodial-vs-escrow-nft-marketplaces) and [Why 0% Royalties Matter for Collectors](insight:why-0-percent-royalties-matter-for-collectors).`,
  },
  {
    id: 'terms-of-service',
    number: '07',
    group: 'Core Legal Policies',
    title: 'Terms of Service',
    shortLabel: 'Terms of Service',
    subtitle:
      'Main binding contract governing access to Mint Market, personal wallet responsibilities, fixed-price 1-of-1 sales, fee splits, intellectual property boundaries, and Udaipur arbitration.',
    updatedLabel: 'Effective December 2026',
    readTimeLabel: '10 min read',
    markdownSource: `## Article 1 · Acceptance & Parent-Entity Scope

These Terms of Service ("**Terms**") form a legally binding contract between you ("**User**," "**Creator**," "**Collector**," or "**you**") and **[Nullminds](https://nullminds.me)**, founded and operated by Gurutva Murdia in Udaipur, Rajasthan, India ("**Nullminds**," "**we**," "**us**," or "**our**"), governing your access to and use of **Mint Market**—including the marketplace gallery, Mint Machine creation studio, Portfolio dashboard, public creator pages, and documentation (collectively, the "**Platform**").

By browsing the Platform, signing in to an account, connecting a Solana wallet, uploading artwork, publishing a listing, executing a Direct Self Mint, or buying a 1-of-1 edition, you confirm that you have read, understood, and agreed to be bound by these Terms as well as our [Privacy & Cookie Policy](doc:privacy-cookies), [Content, IP & DMCA Policy](doc:content-ip-policy), and [Royalties & Risk Disclosures](doc:royalties-risk-disclosures). If you do not agree to every provision herein, please stop using the Platform immediately.

---

## Article 2 · Eligibility & Geographic Restrictions

1. **Age of Majority:** You must be at least **18 years old** (or the legal age of majority in your country or state) and have full legal capacity under the **Indian Contract Act, 1872** and applicable local law to enter binding agreements.
2. **Authority for Studios & Entities:** If you use Mint Market on behalf of a company, studio, or collective, you confirm that you are authorized to bind that organization to these Terms.
3. **Restricted & Sanctioned Territories:** You may not use or transact on Mint Market if you are located in, ordinarily resident in, or organized under any jurisdiction subject to comprehensive trade sanctions or embargoes imposed by India, the United Nations Security Council, the United States (OFAC), the European Union, or the United Kingdom, or if you appear on any government restricted-party list.
4. **Local Legal Compliance:** You are responsible for confirming that holding digital collectibles and transacting with SOL on Solana is permitted under the laws where you live.

---

## Article 3 · Non-Custodial Platform Role

> **Non-Custodial Notice:** Mint Market is a self-custody software interface. We never hold, access, or control your private keys, recovery phrases, SOL funds, or collected artworks.

- **No Holding Accounts or Escrow:** Mint Market does not keep stored money balances, holding vaults for buyer funds, order books, or lending features. Every sale moves funds directly from the buyer's wallet to the creator and treasury in one transaction signed by the buyer.
- **No Asset Guarantee or Valuation:** We do not appraise, insure, or guarantee the artistic authenticity, future resale demand, or legal title of any listed artwork beyond running automated file format, size, and duplicate checks.
- **Wallet Security Is Yours:** Third-party wallets (including Phantom, Solflare, and hardware devices) operate outside Nullminds' control. Safeguarding recovery phrases, hardware devices, and wallet approvals is solely your responsibility.

---

## Article 4 · Accounts, Wallets & Security Duties

- **Sign-In Accounts:** Publishing standard marketplace listings in Mint Machine and managing them in Portfolio requires signing in with email or Google. You agree to keep your login details confidential and notify **[nullminds@outlook.com](mailto:nullminds@outlook.com)** immediately if you suspect unauthorized activity.
- **Payout Wallet Accuracy:** Creators publishing listings must provide a valid **Solana wallet address** to receive payouts. Mint Market cannot recover or redirect SOL sent to an incorrect or lost payout wallet once a sale finishes.
- **Account Responsibility:** You are responsible for all listings, cancellations, and actions performed under your signed-in account or connected wallet.

---

## Article 5 · Fixed-Price Listing, Purchasing & Cancellation Rules

Mint Market uses simple, fixed-price transaction rules built strictly for 1-of-1 editions:

1. **No Bidding or Auctions:** Every Mint Market listing sells at a fixed price set by the creator (\`>= 1.00 SOL\`). Mint Market does not support timed auctions, bidding wars, or off-platform offers.
2. **Signed Listing Records:** Standard marketplace listings create a signed listing record valid for **30 days**, capped strictly at \`1 of 1\` edition with \`0%\` resale royalties. No collectible is created on Solana until a buyer completes checkout.
3. **Single-Buyer Checkout Lock:** When a collector clicks **Buy Now**, Mint Market briefly reserves checkout availability so two buyers cannot pay for the same 1-of-1 piece simultaneously. Purchases complete only when the collector approves the single transaction in their wallet and Solana confirms it.
4. **Direct Self Mint:** Creators choosing Direct Self Mint in Mint Machine pay a flat \`0.025 SOL\` fee to mint an unfrozen 1-of-1 collectible straight into their own wallet without listing it for sale.
5. **Cancelling Unsold Listings:** Creators can cancel any unsold listing inside Portfolio at any time before a buyer completes checkout. Cancelling immediately voids the listing and removes pre-sale preview files.

---

## Article 6 · Fees, Network Costs & Taxes

By listing, minting, or collecting on Mint Market, you agree to the automatic fee split completed in each transaction:

- **Marketplace Purchases:** The creator's set listing price splits directly inside the single Solana transaction—**\`91.9%\`** directly to the creator's payout address and **\`8.1%\`** directly to the Mint Market treasury (\`98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa\`). The buyer's single all-inclusive display price also includes standard Solana network creation and confirmation costs.
- **Direct Self Mint:** The creator pays a flat fee of **\`0.025 SOL\`** to mint a 1-of-1 edition straight to their connected wallet.
- **Taxes:** All prices and fees exclude any personal income tax, capital gains tax, Virtual Digital Asset (VDA) tax, TDS (including under Sections 115BBH or 194S of the Indian Income-tax Act, 1961), VAT, GST, or sales taxes that may apply to you. Reporting and paying taxes on your activity is solely your responsibility.

---

## Article 7 · Intellectual Property & Collector License

- **Collectible Ownership vs. Underlying Copyright:** Buying a 1-of-1 edition transfers ownership and control of that specific digital collectible on Solana. Unless the creator transfers copyright separately in writing, **all underlying copyrights, trademarks, and authorship rights stay with the original creator**.
- **Collector Display Rights:** The rightful owner receives a worldwide, non-exclusive license (which transfers together with the collectible if resold) to hold, view, and display the artwork in personal wallets, galleries, and non-commercial profiles, and to transfer or resell the collectible itself.
- **Restricted Uses:** Collectors may not produce competing editions of the same artwork, register trademarks over it, sell commercial merchandise without the creator's written consent, or claim to be the artist.
- **Hosting Permission for Mint Market:** Creators grant Nullminds and Mint Market a limited, non-exclusive, royalty-free permission to store, optimize, display, and serve submitted artworks and details strictly to run and showcase Mint Market.

---

## Article 8 · Prohibited Conduct & Integrity Rules

You agree NOT to use Mint Market to:

1. Upload, list, or mint works that infringe copyright, trademark, or privacy rights, or depict unlawful, exploitative, hateful, harassing, or abusive material as outlined in our [Content, IP & DMCA Policy](doc:content-ip-policy).
2. Embed hidden scripts, tracking code, or harmful elements inside \`SVG\` uploads or artwork links.
3. Engage in **wash trading**, artificial price inflation, deceptive self-purchases between related wallets, or misleading creator claims.
4. Bypass Mint Market's \`1.00 SOL\` minimum listing price, \`1-of-1\` duplicate-artwork protections, checkout locks, or payout verification checks.
5. Attempt to disrupt website availability, bypass security controls, or automate abusive traffic against platform services.

---

## Article 9 · Blockchain Finality & Disclaimers

**ALL CONFIRMED SOLANA TRANSACTIONS ARE PERMANENT AND FINAL.** Mint Market cannot reverse completed blockchain transfers, restore lost wallets, recall minted collectibles, or refund SOL once a transaction is confirmed on Solana—even in cases of wallet loss, mistyped addresses, or market price changes.

THE PLATFORM IS PROVIDED ON AN "**AS IS**" AND "**AS AVAILABLE**" BASIS WITHOUT WARRANTIES OF ANY KIND, WHETHER EXPRESS OR IMPLIED, INCLUDING IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, NON-INFRINGEMENT, OR UNINTERRUPTED AVAILABILITY.

---

## Article 10 · Limitation of Liability & Indemnification

- **Liability Exclusion:** To the fullest extent permitted by Indian and applicable mandatory law, neither Nullminds, Gurutva Murdia, nor any contributors or service providers shall be liable for indirect, incidental, special, consequential, or punitive damages—including lost profits, lost digital assets, wallet compromises, or Solana network interruptions.
- **Liability Cap:** Where liability cannot lawfully be excluded, Nullminds' total combined liability related to Mint Market shall not exceed the **greater of (a) the platform fees actually received by Nullminds from your transactions in the three (3) months prior to the claim, or (b) INR 5,000 (Five Thousand Indian Rupees)**.
- **Indemnification:** You agree to defend and hold harmless Nullminds and its founder against third-party claims, damages, copyright demands, or legal costs resulting from artworks you upload, listings you publish, or breaches of these Terms.

---

## Article 11 · Governing Law, Udaipur Arbitration & Individual Claims

1. **Governing Law:** These Terms are governed by the laws of the **Republic of India**.
2. **Informal Resolution First:** Before starting formal legal action, please email a written notice to **[nullminds@outlook.com](mailto:nullminds@outlook.com)** and allow thirty (30) days to work toward an amicable resolution.
3. **Binding Individual Arbitration in Udaipur, Rajasthan:** Any unresolved dispute relating to Mint Market or these Terms shall be settled by binding arbitration under the **Arbitration and Conciliation Act, 1996** before a sole arbitrator. The **seat and venue of arbitration shall be Udaipur, Rajasthan, India**, conducted in English.
4. **Exclusive Courts Venue:** For matters not subject to arbitration or urgent court relief, the competent courts of **Udaipur, Rajasthan, India** hold exclusive jurisdiction.
5. **Individual Claims Only:** To the extent permitted by law, all claims must be brought individually and not as part of any class or group action.

---

## Article 12 · Removal, Suspension & Updates

Nullminds may remove listings, suspend accounts, or restrict access where needed to address policy violations, copyright complaints, security threats, or legal requirements. We may update these Terms from time to time by updating the effective date on this page; continuing to use Mint Market indicates acceptance of the updated Terms.`,
  },
  {
    id: 'privacy-cookies',
    number: '08',
    group: 'Core Legal Policies',
    title: 'Privacy & Cookie Policy',
    shortLabel: 'Privacy & Cookies',
    subtitle:
      'How Nullminds collects, uses, protects, and deletes personal data under India’s DPDP Act 2023, EU GDPR, and California privacy rules, plus browser storage disclosures.',
    updatedLabel: 'Effective December 2026',
    readTimeLabel: '8 min read',
    markdownSource: `## Data Fiduciary Identity & Scope

This Privacy & Cookie Policy explains how **[Nullminds](https://nullminds.me)** (founded by Gurutva Murdia, Udaipur, Rajasthan, India) handles personal and technical data across **Mint Market**. We built Mint Market around minimal data collection: anyone can browse the gallery and inspect artworks without signing up, and creators using Direct Self Mint only interact through their Solana wallet address.

Under India's **Digital Personal Data Protection Act, 2023 (DPDP Act)**, the **EU/UK General Data Protection Regulation (GDPR)**, and the **California Consumer Privacy Act / CPRA**, Nullminds serves as the **Data Fiduciary / Data Controller** for off-chain account and support information handled by Mint Market, reachable at **[nullminds@outlook.com](mailto:nullminds@outlook.com)**.

---

## Categories of Information Collected

| Data Category | Specific Examples | When It Is Collected | Purpose |
| --- | --- | --- | --- |
| **Account Identity** | Account ID, email address, display name, Google profile name | Signing in to list works or manage Portfolio | Account login and creator attribution |
| **Wallet Addresses** | Public Solana wallet address, payout address, verification signature | Connecting a wallet, buying, self-minting, or listing | Processing purchases and payouts |
| **Artwork & Details** | Uploaded \`PNG\`/\`JPG\`/\`SVG\` media, title, description, tags, duplicate-check fingerprint | Publishing or minting in Mint Machine | Displaying works and preventing duplicate copies |
| **Order & History Logs** | Timestamps, listing IDs, artwork addresses, Solana confirmation links | Listing, checkout reservation, sale, or cancellation | Double-purchase prevention and Portfolio history |
| **Safety & Connection Logs** | Request headers, connection checks, rate-limiting counters, error records | Website and gallery requests | Abuse prevention, security, and uptime |

> **What We Never Collect:** Mint Market never asks for, views, transmits, or stores wallet recovery phrases, private keys, credit/debit card numbers, bank details, or government ID numbers.

---

## How We Use & Share Information

We use collected information strictly to run Mint Market safely and reliably:
- Signing creators into their accounts, attributing Portfolio works and public \`/creator/:slug\` profiles, and handling listing cancellations.
- Checking uploaded artwork formats and dimensions, keeping vector graphics safe, blocking duplicate files, and preparing Solana transactions.
- Preventing two buyers from paying for the same 1-of-1 artwork at once, confirming Solana settlement, and cleaning up temporary pre-sale files.
- Responding to user support questions, copyright notices, safety reviews, and legal requests.

**We never sell, rent, or trade your personal data to advertisers, brokers, or marketing companies.**

### Essential Service Providers

Mint Market relies on trusted cloud and blockchain providers solely to deliver sign-in, media delivery, and Solana connectivity:

1. **Google Firebase:** Provides email and Google sign-in along with live listing status, creator profile handles, and order history.
2. **Cloud Media & Edge Storage (Cloudflare R2):** Temporarily holds encrypted pre-sale listing images prior to sale or cancellation, and serves archived provenance images for collected 1-of-1 pieces.
3. **Solana Network Nodes & Helius RPC Infrastructure:** Broadcasts user-approved transactions, verifies transaction finality and balances, and calculates live network priority fees.

---

## Public Blockchain Record Notice

Please keep in mind the boundary between account records and public blockchains:

- When you buy a listing or complete a Direct Self Mint, your **Solana wallet address**, transaction confirmation, fee split, collectible address, and artwork link are recorded permanently on the public **Solana** ledger.
- Public blockchain records are maintained independently across global Solana nodes and **cannot be edited, hidden, or deleted by Nullminds**. Privacy deletion requests remove off-chain account records stored by us, but cannot change permanent public blockchain entries.

---

## Retention & Automatic Pre-Sale File Removal

- **Unsold Listing Files:** Pre-sale image and detail files for active listings are **removed automatically** as soon as a listing sells or is cancelled by its creator, while permanent archival links remain available for collected 1-of-1 works.
- **Creator Account Records:** Retained while your account stays active so your Portfolio history and public creator handle remain accessible; deleted or anonymized upon verified request unless legal preservation rules require retention.
- **Security Logs:** Operational logs are kept only briefly to prevent abuse and maintain service reliability.

---

## Cookies & Browser Storage Policy

Mint Market does **not** use advertising cookies, behavioral ad trackers, social retargeting tags, or cross-site ad profiling. Browser storage is used solely for essential features:

- **Sign-In Session Storage:** Keeps you logged in safely across page refreshes when managing listings or your Portfolio.
- **Wallet Preference:** Remembers your chosen Solana wallet app locally so you do not have to pick it manually on every visit.
- **Interface Preferences:** Keeps navigation and display state smooth without external tracking.

You can clear cookies or browser storage anytime through your browser settings; doing so will simply sign you out of active sessions.

---

## Your Privacy Rights (India DPDP, GDPR & CCPA)

Depending on where you live, you hold the following statutory rights regarding personal data held by Nullminds:

- **Right to Access & Confirmation:** Request a summary of personal data tied to your account or email and how it is used.
- **Right to Correction:** Update inaccurate creator profile details or email records.
- **Right to Deletion ("Right to be Forgotten"):** Request deletion of your sign-in profile and personal records (subject to permanent public blockchain limits and mandatory legal retention duties).
- **Right to Withdraw Consent & Grievance Redressal (India DPDP Act):** Withdraw consent by closing your account, or contact our Grievance Officer at **[nullminds@outlook.com](mailto:nullminds@outlook.com)**.
- **EU/UK GDPR Rights:** Right to data portability, processing restriction, objection, and contacting your local data protection authority.
- **California (CCPA/CPRA) Confirmation:** Nullminds does not sell or share personal information for behavioral advertising and will never treat any user differently for exercising privacy rights.

To submit a privacy request, email **[nullminds@outlook.com](mailto:nullminds@outlook.com)** from your registered email address with the subject \`Privacy Request — Mint Market\`.`,
  },
  {
    id: 'content-ip-policy',
    number: '09',
    group: 'Core Legal Policies',
    title: 'Content, IP & DMCA Policy',
    shortLabel: 'Content & IP',
    subtitle:
      'Community standards, prohibited content rules, creator copyright ownership, collector display rights, and India Copyright Act / DMCA takedown procedures.',
    updatedLabel: 'Effective December 2026',
    readTimeLabel: '8 min read',
    markdownSource: `## Community Guidelines & Acceptable Use

Mint Market exists to showcase original, crafted 1-of-1 digital art across ten creative mediums. Everyone uploading artwork, writing edition notes, or publishing creator profiles must follow these safety and integrity standards:

### Strictly Prohibited Content
1. **Illegal & Exploitative Material:** Child sexual abuse material or sexualized depictions of minors, non-consensual intimate imagery, promotion of human trafficking, terrorism, self-harm, or unlawful violence.
2. **Hate Speech & Harassment:** Content attacking, dehumanizing, or inciting violence against people based on race, caste, religion, ethnicity, gender, sexual orientation, disability, or nationality, as well as targeted threats or sharing private personal details.
3. **Copyright, Trademark & Impersonation:** Artworks, photographs, 3D renders, pixel art, or titles copied from other artists, brands, studios, or games without authorization.
4. **Misleading Attribution:** False names, links, or handles intended to impersonate another artist or brand.
5. **Unsafe Code or Hidden Tracking:** Executable scripts, external HTML embeds, or hidden tracking links placed inside vector \`SVG\` files.
6. **Financial Promises:** Artwork notes promising guaranteed investment profits, passive yield, lottery prizes, or fractional returns.

### Artwork Quality & File Standards
- Supported formats are **\`PNG\`**, **\`JPG/JPEG\`**, and safe **\`SVG\`** files up to **\`5.00 MB\`**.
- Image files (\`PNG\`/\`JPG\`) must be at least **\`720px\`** along their shortest side so every edition displays crisply.
- Every uploaded file is checked automatically against active listings and previously minted 1-of-1 editions so identical artworks cannot be duplicated.

---

## Intellectual Property Boundaries

### What Creators Keep
Uploading or minting a 1-of-1 edition on Mint Market **never transfers your copyright** to Nullminds or to the collector unless you sign a separate written copyright agreement outside the Platform. Creators keep full copyright and authorship credit over their original artwork, subject only to:
- Confirming the work is original or properly licensed; and
- Granting Nullminds limited permission to store, optimize, and display the artwork and provenance details to run Mint Market.

### What Collectors Receive
Owning a Mint Market 1-of-1 collectible gives you the verified Solana edition plus a personal, worldwide, non-exclusive display license (which moves automatically with the collectible when resold):
- **Permitted:** Holding the collectible in any Solana wallet, displaying it in galleries, portfolios, social profiles, and NFT viewers, and transferring or reselling the unfrozen piece on external venues.
- **Not Included Unless Agreed Separately:** Commercial mass printing, merchandise production, movie or game adaptation rights, issuing competing NFT copies of the same work, or turning the work into a commercial brand logo.

---

## Copyright Infringement, India Copyright Act & DMCA Procedure

Nullminds respects the intellectual property rights of creators worldwide and enforces takedown procedures aligned with the **Copyright Act, 1957 (India)**, the **IT (Intermediary Guidelines) Rules, 2021**, and the **U.S. Digital Millennium Copyright Act (17 U.S.C. § 512)**.

### Designated DMCA & IP Grievance Agent · Filing a Takedown Notice
- **Designated DMCA & Copyright Agent:** Trust & Legal Desk, Nullminds — **[nullminds@outlook.com](mailto:nullminds@outlook.com)** (Udaipur, Rajasthan, India).

If you believe a listing on Mint Market infringes your copyright, send a written notice to **[nullminds@outlook.com](mailto:nullminds@outlook.com)** with the subject \`IP / DMCA Takedown Notice\` including:

1. Your full name, mailing address, phone number, and email address (plus organization or authority if acting on behalf of a rights-holder).
2. Clear identification of the original copyrighted work (with prior publication or registration links).
3. The exact Mint Market listing URL (for example \`/market/artwork-slug\`), edition code, or artwork title identifying the disputed listing.
4. A signed statement that you believe in good faith that the disputed use is not authorized by the copyright owner, its agent, or the law.
5. A statement under penalty of perjury that the notice is accurate and that you are the copyright owner or authorized representative.

### Counter-Notice & Restorations
If your unminted listing was removed after a takedown notice and you believe the removal resulted from mistake or misidentification, you may email a written counter-notice to **[nullminds@outlook.com](mailto:nullminds@outlook.com)** listing the removed artwork details, proof of your ownership or license, consent to Indian jurisdiction in Udaipur, Rajasthan, and your signature.

### Repeat Infringers & Blockchain Scope
- **Repeat Infringer Ban:** Accounts receiving repeated valid copyright complaints are permanently suspended from Mint Market.
- **Gallery Visibility vs. Blockchain Permanence:** After verifying a valid takedown notice, Mint Market promptly removes gallery visibility and deletes active listing files. If a collectible was already minted on Solana prior to the notice, Nullminds can remove platform display where required by law, though permanent blockchain records on the public Solana ledger cannot be erased.`,
  },
  {
    id: 'royalties-risk-disclosures',
    number: '10',
    group: 'Core Legal Policies',
    title: 'Royalties & Risk Disclosures',
    shortLabel: 'Royalties & Risk',
    subtitle:
      'Mint Market’s 0% creator resale royalty model, full unfrozen collector freedom, and important financial, custody, technology, and regulatory risk notices.',
    updatedLabel: 'Effective December 2026',
    readTimeLabel: '7 min read',
    markdownSource: `## Royalty Policy (0% Resale Royalty)

Mint Market sets enforced creator resale royalties to **\`0%\`** across every 1-of-1 edition sold on the marketplace or minted via Direct Self Mint.

### How Our 0% Royalty Model Works
- **Creator Earnings Focused on Primary Sales:** Creators receive **\`91.9%\`** of their listed SOL price directly upon primary purchase, without transfer taxes or marketplace lock-ins.
- **Full Collector Portability:** We never add freeze controls, transfer restrictions, or hidden royalty blocks to minted pieces. Collectors can hold, gift, move between software and hardware wallets, or trade their Mint Market 1-of-1 editions on external Solana marketplaces freely.
- **Locked Provenance Details:** Once minted on Solana, artwork details and the \`0%\` royalty setting are permanently locked so neither Mint Market nor any creator can alter terms later.
- **Third-Party Resale Venues:** Mint Market focuses on primary 1-of-1 releases and does not run a secondary bidding order book. If a collector resells a Mint Market piece on an external marketplace, that venue's own fee rules apply independently.

---

## Risk Disclosures & Legal Disclaimer

Digital art and blockchain transactions involve real technical, financial, and regulatory risks. Before connecting a wallet, publishing listings, or spending SOL on Mint Market, carefully review these disclosures.

### 1. Price Volatility & Illiquidity
The value of 1-of-1 digital art is subjective and can fluctuate sharply. There is no guarantee that any artwork collected on Mint Market will hold value, increase in value, or attract a resale buyer. Collect artworks for artistic appreciation—never as a guaranteed financial investment.

### 2. Permanent Transactions & Zero Refunds
Once your Solana wallet approves a **Buy Now** purchase or **Direct Self Mint** and Solana confirms it, **all transfers are final and permanent**. Blockchain payments cannot be reversed, cancelled, or charged back due to changing your mind, price movements, or sending to a wrong address.

### 3. Self-Custody & Recovery Phrase Risk
Because Mint Market never holds user funds or keys, losing your wallet recovery phrase, hardware device, or private key means **permanent loss** of your SOL and collected 1-of-1 pieces. Nullminds cannot reset wallet passwords, unlock lost wallets, or undo malicious approvals signed elsewhere.

### 4. Blockchain & Cloud Service Availability
Mint Market relies on independent decentralized and cloud systems including **Solana**, **Metaplex Core**, network connectivity providers, cloud storage, and authentication services. Potential disruptions include:
- Network congestion, higher transaction fees, or temporary validator pauses that cause pending confirmations to expire.
- Software issues or upgrades within external wallet extensions, Metaplex Core, or Solana itself.
- Temporary network or hosting outages affecting artwork previews.

### 5. Changing Laws & Taxation
Rules covering digital art, NFTs, Virtual Digital Assets (VDAs), and cryptocurrency settlement continue to change across the **Republic of India**, the European Union, the United States, and other regions. Future laws or tax rules may affect wallet use, reporting duties, or transfers.

### 6. Not Financial, Legal, or Tax Advice
Nothing on Mint Market—including prices, gallery sorting, guides, or activity history—is investment, legal, accounting, or tax advice. Speak with a qualified professional in your jurisdiction before transacting.

### 7. Art Collectibles Only
Artworks published on Mint Market are finished \`1-of-1\` visual pieces. Nullminds does not structure, market, or offer any listing as a security, fractional share, derivative, deposit, or pooled investment promising returns.`,
  },
  {
    id: 'regulatory-compliance',
    number: '11',
    group: 'Regulatory & Compliance',
    title: 'Regulatory & Tax Posture',
    shortLabel: 'Regulatory & Tax',
    subtitle:
      'How Mint Market’s non-custodial, fixed-price, 1-of-1 SOL structure avoids custodial holding risks, aligns with unique digital art standards, and addresses Indian VDA tax rules.',
    updatedLabel: 'Effective December 2026',
    readTimeLabel: '7 min read',
    markdownSource: `## Architecture-Aligned Regulatory Posture

Platform obligations vary widely based on asset custody, token structure, and payment handling. Mint Market is purposefully built as a **non-custodial software gallery** rather than a financial custodian, broker, or fiat payment processor.

| Regulatory Dimension | How Mint Market Operates | Practical Effect |
| --- | --- | --- |
| **Asset Custody** | Zero custodial wallets, zero pooled holding contracts, zero access to user keys. | Functions strictly as non-custodial software rather than a financial depository. |
| **Edition Structure** | Strictly \`1-of-1\` unique works, no fractionalization, no staking or yield. | Aligns with unique digital artwork collecting rather than pooled financial assets. |
| **Payment Rails** | Wallet-to-wallet SOL transfers only; no bank transfers, cards, or stored cash balances. | No fiat money transmission or stored-value account balances. |
| **Pricing & Execution** | Fixed-price primary listings (\`>= 1.00 SOL\`); no bidding order books or leverage. | Avoids exchange order-matching and margin trading mechanics. |

---

## Unique Digital Collectibles & Non-Security Principles

Across international regulatory perspectives—including U.S. securities law principles, digital collectible guidance, and the European Union's **Markets in Crypto-Assets Regulation (MiCA)**—truly unique, non-fungible digital artworks stand apart from financial securities when they involve no common profit-sharing enterprise:

1. **Genuine 1-of-1 Uniqueness:** Every Mint Market edition represents one single \`1-of-1\` artwork (\`1 of 1\`) verified by a unique file fingerprint. Mint Market forbids fractional tokens, interchangeable creator coins, or multi-copy editions pitched as investment units.
2. **No Return Guarantees or Buybacks:** Neither Nullminds nor creators may advertise artworks with promises of price appreciation, shared platform revenue, or buyback programs.
3. **Finished Artistic Purpose:** Creators release completed visual artworks ready for personal collecting and display upon creation, rather than selling future fundraising promises.

---

## Sanctions, Integrity & Abuse Controls

Even without holding user funds, Nullminds maintains clear safeguards against illicit activity and abuse:

- **Sanctions & Restricted Jurisdictions:** Users located in sanctioned territories or listed on UN, India, OFAC, EU, or UK restricted lists may not use Mint Market. We may block wallet addresses, accounts, or traffic linked to sanctioned actors or known exploits.
- **Wash-Trading Prevention:** We forbid fake self-sales meant to manipulate perceived demand and reserve the right to suspend violating accounts and remove active listings.
- **Transparent Ledger Settlement:** Because Mint Market never pools user SOL into hidden internal balances, every purchase settles transparently on the public Solana ledger with verifiable payout addresses.

---

## Indian Virtual Digital Asset (VDA) Tax & TDS Context

Because parent studio **[Nullminds](https://nullminds.me)** operates under the laws of the **Republic of India**, Indian-resident creators and collectors should keep Indian VDA tax rules in mind:

- **Section 115BBH (Income-tax Act, 1961):** Gains from transferring Virtual Digital Assets (including NFTs and cryptocurrencies) are subject to dedicated statutory tax rules in India, with limited cost-of-acquisition deductions.
- **Section 194S (TDS on VDA Transfers):** Indian tax law sets Tax Deducted at Source (TDS) reporting obligations on covered VDA transfers above annual statutory thresholds.
- **Individual Responsibility:** Because Mint Market never holds INR or SOL custody and does not act as a custodial exchange settling bank-linked funds, Nullminds does not withhold TDS or file personal tax returns on your behalf. Creators and collectors remain **personally responsible** for calculating, reporting, and paying all taxes required under their local laws.

---

## International Alignment (EU MiCA, DSA & Global Standards)

- **EU MiCA & Unique Artworks:** MiCA generally excludes genuinely unique and non-fungible crypto-assets such as true \`1-of-1\` artworks not issued in large fractional series. Mint Market's strict \`1-of-1\` limit and duplicate checks preserve that single-edition distinction.
- **EU Digital Services Act (DSA) Alignment:** Direct notice channels at **[nullminds@outlook.com](mailto:nullminds@outlook.com)** allow rights-holders and users globally to report unlawful content or copyright infringement for prompt review.`,
  },
  {
    id: 'trust-and-contracts',
    number: '12',
    group: 'Trust & Verification',
    title: 'Trust & On-Chain Verification',
    shortLabel: 'Trust & Contracts',
    subtitle:
      'Public verification reference for Mint Market’s official Solana treasury address, Metaplex Core program IDs, single-approval guarantees, and storage safeguards.',
    updatedLabel: 'Updated December 2026',
    readTimeLabel: '6 min read',
    markdownSource: `## Answer First: How Collectors & Artists Independently Verify Mint Market

Mint Market executes all marketplace purchases and Direct Self Mints directly on **Solana** using standard, widely audited Solana programs—never hidden custom custody contracts. Every collector can inspect exact payout addresses, platform fee share (**\`8.1%\`**), and **Metaplex Core** creation steps right inside their wallet confirmation preview before signing, and verify any completed sale permanently on public Solana explorers.

---

## Official Solana Addresses & Programs

Every authentic Mint Market transaction interacts solely with these verified public Solana addresses:

| Role | Official Solana Address | Purpose | Public Explorer |
| --- | --- | --- | --- |
| **Platform Treasury** | \`98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa\` | Receives \`8.1%\` marketplace fee & \`0.025 SOL\` Self Mint fee | [Inspect on Solscan](https://solscan.io/account/98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa) |
| **Metaplex Core Program** | \`CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d\` | Creates unfrozen \`1-of-1\` collectibles with locked metadata | [Inspect on Solscan](https://solscan.io/account/CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d) |
| **SPL Memo Program** | \`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr\` | Records permanent artwork link and unique edition origin | [Inspect on Solscan](https://solscan.io/account/MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr) |
| **Ed25519 Verify Program** | \`Ed25519SigVerify111111111111111111111111111\` | Verifies authentic creator listing signature on Solana | [Inspect on Solscan](https://solscan.io/account/Ed25519SigVerify111111111111111111111111111) |
| **Solana System Program** | \`11111111111111111111111111111111\` | Completes SOL transfers (\`91.9%\` creator + \`8.1%\` treasury) | [Inspect on Solscan](https://solscan.io/account/11111111111111111111111111111111) |

> **Phishing Protection Tip:** Never approve a Mint Market transaction if your wallet preview sends platform fees to any address other than \`98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa\`, or if multiple separate approval popups appear for one purchase.

---

## Single-Approval Transaction Guarantees

Whenever Mint Market prepares a purchase or Direct Self Mint, automated verification checks enforce strict rules before your wallet signs:

1. **Exact Creator / Platform Split on Creator Set Price:** The creator receives **\`91.9%\`** of their listed SOL price and the Mint Market treasury receives the exact **\`8.1%\`** remainder down to the smallest SOL unit.
2. **No Platform Fee on Network Overhead:** Solana network rent and confirmation costs stay completely outside the \`8.1%\` calculation and are rolled neatly into the single all-inclusive buyer display price.
3. **Permanent 1-of-1 Edition Details:** Minted Metaplex Core collectibles permanently lock \`1 of 1\` edition limits, \`0%\` resale royalties, and verified provenance links so details cannot be altered after purchase.
4. **Duplicate-Artwork Lock on Solana:** Every unique artwork fingerprint claims a dedicated uniqueness marker on Solana inside the single transaction, guaranteeing that exact image file can never be minted twice through Mint Market.

---

## Permanent Artwork Hosting & Security Contact

- **Permanent Artwork Links (\`/ipfs/{cid}\`):** Once collected or self-minted, final artwork media and edition records remain permanently accessible via \`https://mintmarket.org/ipfs/{cid}\`. Read our deep technical breakdown in [SHA-256 Uniqueness & IPFS Archiving](insight:sha256-artwork-uniqueness-and-ipfs-archiving) and [Metaplex Core Architecture Guide](insight:metaplex-core-architecture-guide).
- **Upload & Privacy Hardening:** Encrypted upload checks protect pre-sale records, binary image headers are verified before publishing, and vector \`SVG\` files are cleaned of unsafe code.
- **Security & Brand Verification Contact:** Confirm our official operator identity on [About Mint Market](route:/about), view our security policy anytime at [/.well-known/security.txt](/.well-known/security.txt), or email **[nullminds@outlook.com](mailto:nullminds@outlook.com)** (operated by **[Nullminds](https://nullminds.me)**, Udaipur, Rajasthan, India).`,
  },
  {
    id: 'facts',
    number: '13',
    group: 'Trust & Verification',
    title: 'Facts & Specifications',
    shortLabel: 'Facts & Specs',
    subtitle:
      'Clear, structured fact sheet summarizing Mint Market’s ownership, pricing rules, Solana standards, artwork requirements, and official page links.',
    updatedLabel: 'Updated December 2026',
    readTimeLabel: '4 min read',
    markdownSource: `## Canonical Entity Identity

**Mint Market** is an independent, non-custodial **1-of-1 digital art marketplace and creation studio** operating on **Solana**, built and operated by **[Nullminds](https://nullminds.me)** in Udaipur, Rajasthan, India.

| Fact Field | Verified Specification |
| --- | --- |
| **Platform Name** | Mint Market |
| **Official Website** | \`https://mintmarket.org\` |
| **Parent Studio / Operator** | Nullminds (\`https://nullminds.me\`) |
| **Founder** | Gurutva Murdia |
| **Jurisdiction & Seat** | Republic of India · Udaipur, Rajasthan, India |
| **Official Support & Legal Email** | \`nullminds@outlook.com\` |
| **Supported Network** | Solana (native SOL settlement only) |
| **Collectible Standard** | Metaplex Core (\`CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d\`) |

---

## Verified Economics & Pricing Facts

- **Edition Model:** Strictly **1-of-1** (\`1 of 1\`). Zero multi-copy series, zero auctions, zero fractional tokens, and zero marketplace escrow.
- **Creator Listing Cost:** **\`0.000 SOL\`** upfront (sign in with email or Google).
- **Minimum Creator Listing Price:** **\`1.00 SOL\`**.
- **Primary Revenue Split (on Creator Set Price):** **\`91.9%\`** directly to creator payout wallet / **\`8.1%\`** directly to treasury \`98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa\`.
- **Buyer Display Price Model:** Every listing card, artwork detail page, and checkout prompt displays a **single all-inclusive price** (creator price plus Solana creation overhead) — for example \`1.0062 SOL\` for a \`1.00 SOL\` listing — while the \`8.1%\` fee is calculated strictly on the creator's set price only.
- **Direct Self Mint Fee:** **\`0.025 SOL\`** flat fee to mint a 1-of-1 edition directly into the creator's connected wallet.
- **Secondary Resale Royalties:** **\`0%\`** with permanently unfrozen transfer freedom.

---

## Artwork, File & Category Specifications

- **Supported Formats:** \`PNG\`, \`JPG/JPEG\`, and safe vector \`SVG\`.
- **File Size Limit:** Maximum \`5.00 MB\`.
- **Minimum Dimensions:** \`720px\` shortest side for image files.
- **Duplicate Protection:** Automated unique artwork fingerprinting plus permanent Solana uniqueness lock.
- **Ten Supported Art Categories:** \`Art\`, \`Photo\`, \`Meme\`, \`Meta\`, \`Aesthetic\`, \`Random\`, \`Generative\`, \`3D\`, \`Pixel\`, and \`Collectible\`.

---

## Official Mint Market Pages & Directory

| Page Address | Purpose |
| --- | --- |
| \`/\` | Mint Market Home overview and platform commitments |
| \`/about\` | Official brand identity, Nullminds attribution, and entity disambiguation |
| \`/market\` | Live 1-of-1 Buy Now marketplace (filterable by category and creator) |
| \`/market/:slug\` | Dedicated page per 1-of-1 artwork with Buy Now checkout and provenance |
| \`/mint\` | Mint Machine creation studio (free marketplace listing & \`0.025 SOL\` Direct Self Mint) |
| \`/portfolio\` | Signed-in creator Portfolio hub, custom public link claimer, and connected wallet artworks |
| \`/creator/:slug\` | Sharable public creator gallery showing active Buy Now works, sold works, and Direct Self Mints |
| \`/insights\` & \`/insights/:slug\` | In-depth guides, 2026 platform comparisons, Solana tutorials, and medium playbooks |
| \`/docs\` & \`/docs/:slug\` | Dedicated documentation chapters, legal policies, Trust, and Facts |
| \`/sitemap.xml\`, \`/llms.txt\`, \`/llms-full.txt\` | Public site directory and plain-text platform summaries |`,
  },
  {
    id: 'security-governance',
    number: '14',
    group: 'Security & Operations',
    title: 'Security, Integrity & Governance',
    shortLabel: 'Security & Ops',
    subtitle:
      'Clear overview of the transaction checks, duplicate-artwork protections, file safety filtering, checkout locks, and security reporting policies protecting Mint Market.',
    updatedLabel: 'Effective December 2026',
    readTimeLabel: '6 min read',
    markdownSource: `## End-to-End Platform Safeguards

Because digital art marketplaces bring together uploaded image files, listing records, and permanent Solana transactions, Mint Market runs strict verification checks at every step before your wallet is ever asked to approve a transaction.

---

## 1. Transaction & Payout Verification

- **Tamper-Resistant Listing Records:** Every marketplace listing binds the artwork title, unique listing reference, \`1.00 SOL+\` fixed price, creator payout wallet address, file fingerprint, \`0%\` resale royalty setting, and 30-day validity window before checkout begins.
- **Automated Checkout Audits:** Before completing transaction preparation, Mint Market verifies every step inside the Solana transaction—confirming the exact \`91.9%\` creator transfer, exact \`8.1%\` treasury transfer to \`98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa\`, 1-of-1 collectible creation, and permanent provenance link before prompting your wallet.
- **Single-Approval Pre-Check:** Every purchase checks wallet readiness and balance beforehand so insufficient SOL or outdated states stop cleanly before asking you to approve.

---

## 2. Duplicate Prevention & Checkout Exclusivity

- **Artwork Fingerprinting:** Every uploaded artwork produces a unique digital fingerprint checked against active listings, historical sales, and permanent **Solana uniqueness records**. Once an artwork is listed or minted, trying to upload or mint the exact same image file again is blocked automatically.
- **Checkout Reservation Locks:** When a collector starts checkout on an available 1-of-1 piece, Mint Market places a short availability lock so two buyers cannot submit conflicting transactions at the same time. If a buyer closes or cancels the wallet prompt, the listing opens back up cleanly.

---

## 3. Artwork File & Vector Safety Checks

Uploaded artworks pass strict automated checks in your browser and on our servers before going live:

1. **Genuine Image Format Checks:** Uploaded raster files are checked at the raw file header level—never trusting file extensions alone—confirming genuine \`PNG\` or \`JPG/JPEG\` artwork measuring at least \`720px\` on the shortest edge and under \`5.00 MB\`.
2. **Vector SVG Sanitization:** Uploaded \`SVG\` artwork is automatically stripped of scripts, external frames, embedded plugins, and interactive event handlers so every vector renders safely as pure static visual art.

---

## 4. Storage Lifecycle & Clean Removal

- **Clean Pre-Sale Hosting:** Unsold listing artwork and details are stored efficiently while listed so previews load rapidly without losing visual detail.
- **Permanent Archival & Automatic Cleanup:** Once a marketplace purchase or Direct Self Mint confirms on Solana, the artwork's permanent link is anchored to the collectible forever, while temporary pre-sale files are automatically cleaned up once a listing sells or is cancelled.

---

## 5. Security Reporting & Operational Governance

Security researchers, artists, and collectors who spot a bug, impersonated listing, or safety issue are encouraged to report it directly to **[Nullminds](https://nullminds.me)**:

- **Security Contact:** **[nullminds@outlook.com](mailto:nullminds@outlook.com)** (Subject: \`Security Disclosure — Mint Market\`)
- **Responsible Disclosure Policy:** We investigate genuine security reports quickly, prioritize fixes before public disclosure, and will not pursue legal action against researchers who test responsibly strictly using their own personal accounts without disrupting live users, accessing others' data, or overloading services.
- **Governance Contact:** All operational, safety, and legal oversight is managed directly by Nullminds under the laws of the **Republic of India**, seated at **Udaipur, Rajasthan**.`,
  },
];
