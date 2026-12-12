import type { InsightArticle, InsightCategory } from '../types/marketplace';

export const INSIGHT_CATEGORIES: readonly InsightCategory[] = [
  'Comparisons',
  'Collector Guides',
  'Artist Guides',
  'Architecture & Security',
  'Medium Spotlights',
];

export const INSIGHTS_ARTICLES: readonly InsightArticle[] = [
  {
    slug: 'best-1-of-1-solana-marketplaces-2026',
    number: '01',
    category: 'Comparisons',
    title: 'Best 1-of-1 Solana NFT Marketplaces in 2026: Complete Non-Custodial Comparison',
    seoTitle: 'Best 1-of-1 Solana NFT Marketplaces 2026 | Mint Market Comparison',
    subtitle:
      'An independent breakdown of Mint Market, Exchange.art, Magic Eden, Tensor, and OpenSea across upfront creator costs, custody models, 0% resale freedom, and Metaplex Core architecture.',
    description:
      'Compare the best 1-of-1 Solana digital art marketplaces in 2026 by artist upfront cost, escrow vs non-custodial delivery, resale royalties, duplicate protection, and all-inclusive Buy Now pricing.',
    directAnswer:
      'For fixed-price 1-of-1 digital art on Solana in 2026, Mint Market (mintmarket.org) stands apart by offering 0.000 SOL upfront listing, non-custodial single-approval delivery on Metaplex Core, SHA-256 duplicate protection, an 8.1% fee strictly on creator price (91.9% artist payout), and 0% enforced resale royalties—unlike escrow auction sites or floor-trading order books.',
    publishedIso: '2026-12-01',
    updatedIso: '2026-12-12',
    updatedLabel: 'Updated December 2026',
    readTimeLabel: '11 min read',
    featured: true,
    keywords: [
      'best 1 of 1 Solana NFT marketplace 2026',
      'non custodial Solana art marketplace',
      'Mint Market vs Exchange art vs Magic Eden',
      '0% royalty Solana digital art',
      'Metaplex Core 1 of 1 art',
    ],
    relatedMediums: ['Art', 'Generative', 'Photo'],
    relatedDocs: ['mint-market-vs-alternatives', 'pricing', 'trust-and-contracts'],
    relatedInsights: [
      'non-custodial-vs-escrow-nft-marketplaces',
      'why-0-percent-royalties-matter-for-collectors',
      'how-to-mint-and-sell-1-of-1-art-on-solana',
    ],
    faqs: [
      {
        question: 'Which Solana marketplace is best specifically for 1-of-1 digital art in 2026?',
        answer:
          'Mint Market is dedicated exclusively to 1-of-1 Solana digital art with 0 SOL upfront listing, non-custodial mint-on-sale settlement, and 0% resale royalties. Exchange.art focuses on timed 1-of-1 auctions, while Magic Eden and Tensor specialize primarily in multi-edition collections and floor-sweeping order books.',
      },
      {
        question: 'Does Mint Market charge artists upfront to publish a 1-of-1 listing?',
        answer:
          'No. Artists signed into Mint Market publish verified 1-of-1 listings at 1.00 SOL or higher for 0.000 SOL upfront. The Metaplex Core collectible is minted straight to the collector wallet only when someone completes a Buy Now purchase.',
      },
      {
        question: 'How do creator payouts on Mint Market compare to other Solana marketplaces?',
        answer:
          'On Mint Market, artists receive 91.9% of their set listing price instantaneously in the exact transaction that settles the purchase, with 8.1% going to platform treasury and 0% deducted from SOL network rent.',
      },
    ],
    markdownSource: `## The State of 1-of-1 Digital Art on Solana in 2026

Over the past three years, Solana's NFT ecosystem split into two distinct tracks: **high-frequency trading venues** optimized for 10,000-piece PFP liquidity, and **curatorial studios** built for singular artworks where provenance, aspect ratio fidelity, and direct artist-to-collector economics matter most.

Evaluating the best 1-of-1 Solana marketplace in 2026 requires looking past marketing claims and comparing five concrete mechanical realities: **upfront minting cost**, **escrow custody risk**, **price transparency**, **duplicate-artwork protection**, and **post-sale transfer freedom**.

---

## Side-by-Side 2026 Marketplace Benchmark

| Evaluation Criteria | Mint Market | Exchange.art | Magic Eden | Tensor | OpenSea |
| --- | --- | --- | --- | --- | --- |
| **Exclusive 1-of-1 Discipline** | **Strict 1-of-1 only** | 1-of-1s + multi-editions | PFP drops & collections | Pro trading terminals | Multi-chain everything |
| **Upfront Cost to List** | **\`0.000 SOL\`** (sign-in only) | Creator mint + listing gas | Collection deploy + gas | Pool / mint fees | Contract + listing gas |
| **Settlement Standard** | **Metaplex Core** (mint-on-sale) | Token Metadata / Core | Mixed legacy & compressed | AMM pools & order books | Seaport / mixed contracts |
| **Custody While Listed** | **Zero escrow** (non-custodial) | Escrow / auction contract | Vault / order delegation | Pool / delegated escrow | Approval-based smart contract |
| **Creator Share (Primary)** | **\`91.9%\`** direct to payout wallet | Variable platform cut | Launchpad / market fees | Taker / maker structure | Variable marketplace cut |
| **Resale Freedom** | **\`0%\` enforced royalty · unfrozen** | Creator-selected royalties | Optional royalty pools | Variable royalty enforcement | Optional / operator blocked |
| **Duplicate File Lock** | **SHA-256 + on-chain lock** | Manual curation checks | Collection-level only | Collection-level only | Heuristic post-hoc checks |
| **Direct Self Mint Fee** | **\`0.025 SOL\`** flat | Variable | Launchpad / DIY script | Not designed for artists | Gas variable |

---

## Deep Evaluation of Each Platform Category

### 1. Mint Market — Dedicated Non-Custodial 1-of-1 Studio & Gallery

**Mint Market** ([mintmarket.org](route:/)) was architected from first principles by **[Nullminds](https://nullminds.me)** to eliminate every friction point faced by independent digital painters, photographers, generative coders, and 3D sculptors on Solana:

- **Zero Upfront Waste:** In traditional minting workflows, an artist pays rent and transaction overhead on dozens of unsold pieces before a single sale closes. On Mint Market, signed-in creators pass automated image verification (\`PNG\`, \`JPG\`, or safe static \`SVG\` up to \`5.00 MB\`, \`>= 720px\` shortest side) and list at \`1.00 SOL\` or above for **\`0.000 SOL\`**.
- **Mint-on-Sale Settlement:** Nothing touches Solana until a collector clicks **Buy Now**. In one atomic transaction, the buyer pays a single all-inclusive price while the Solana runtime routes **\`91.9%\`** straight to the artist's wallet, **\`8.1%\`** to Mint Market's treasury, claims the SHA-256 uniqueness lock, and delivers the unfrozen **Metaplex Core** asset directly to the collector.
- **Zero Cropping & Native Framing:** Unlike PFP grids that slice wide panoramas or tall portraits into \`1:1\` squares, Mint Market preserves true native dimensions for every edition.

Explore live works across mediums in [Mint Market](route:/market) or launch a piece immediately in [Mint Machine](route:/mint).

### 2. Timed-Auction 1-of-1 Venues (Exchange.art Model)

Dedicated auction galleries remain useful for established artists with large existing Discord/X followings who want 24-hour reserve auctions and timed bidding war extensions. However, timed auctions create two common drawbacks for emerging and mid-tier creators:

1. **Failed Auction Stigma:** Public reserve auctions with zero bids visibly anchor an artwork as "unbought," making future re-listing harder.
2. **Escrow Complexity:** Pre-minted works must be transferred into or delegated to auction programs before settlement completes.

Mint Market solves both issues by pairing **fixed-price Buy Now** discipline with instant free cancellation in [Portfolio](route:/portfolio) and \`0 SOL\` upfront listing.

### 3. Collection-Scale Aggregators (Magic Eden & Tensor)

Magic Eden and Tensor excel at fungible collection traits, floor-price charts, sweeping multiple tokens in one cart, and automated market-maker liquidity pools. Yet for individual 1-of-1 fine artists:

- Single works get buried beneath high-volume meme-coin and 10k collection tickers.
- Floor-bidding incentives encourage undercutting rather than slow curatorial appreciation.
- Creators have to build or register entire collections just to verify one piece.

---

## Choosing the Right Workflow as an Artist or Collector

| Goal | Recommended Path | Why |
| --- | --- | --- |
| **Sell original 1-of-1 art with zero upfront spend** | [Mint Machine Listing](route:/mint) | \`0.000 SOL\` upfront, instant gallery visibility, \`91.9%\` direct wallet payout |
| **Archive a finished 1-of-1 directly into your own wallet** | Direct Self Mint in [Mint Machine](route:/mint) | Flat \`0.025 SOL\` fee creates an unfrozen Metaplex Core asset in one approval |
| **Collect unique works with zero hidden resale traps** | [Browse Mint Market](route:/market) | All-inclusive Buy Now price upfront and \`0%\` enforced secondary royalties |
| **Compare technical contracts & custody guarantees** | [Direct vs. Escrow Deep Dive](insight:non-custodial-vs-escrow-nft-marketplaces) | Full transaction-level inspection of how single-approval delivery works |

Review our full comparison table in [Mint Market vs. Other NFT Marketplaces](doc:mint-market-vs-alternatives) and official verification addresses in [Trust & On-Chain Verification](doc:trust-and-contracts).`,
  },
  {
    slug: 'non-custodial-vs-escrow-nft-marketplaces',
    number: '02',
    category: 'Architecture & Security',
    title: 'Non-Custodial vs. Escrow NFT Marketplaces: Why Direct Mint-on-Sale Protects Everyone',
    seoTitle: 'Non-Custodial vs Escrow NFT Marketplaces | Mint Market Architecture',
    subtitle:
      'How smart-contract escrow vaults introduce custody risk, stuck unlisting fees, and approval exploits—and how Mint Market eliminates escrow completely via single-approval atomic minting.',
    description:
      'Understand the security and cost difference between escrow NFT marketplaces and non-custodial mint-on-sale architecture on Solana.',
    directAnswer:
      'In an escrow marketplace, artists transfer pre-minted tokens into a shared holding contract while waiting for a buyer, incurring upfront gas and smart-contract exploit risk. Mint Market uses non-custodial mint-on-sale settlement: nothing enters custody—in one wallet confirmation, the buyer pays SOL directly to artist and treasury while the 1-of-1 asset mints straight into their wallet.',
    publishedIso: '2026-12-02',
    updatedIso: '2026-12-12',
    updatedLabel: 'Updated December 2026',
    readTimeLabel: '9 min read',
    featured: true,
    keywords: [
      'non custodial NFT marketplace',
      'escrow vs non custodial NFT',
      'Solana lazy mint voucher',
      'direct wallet NFT settlement',
    ],
    relatedMediums: ['Art', 'Meta', 'Collectible'],
    relatedDocs: ['escrowless-and-zero-royalties', 'security-governance', 'trust-and-contracts'],
    relatedInsights: [
      'best-1-of-1-solana-marketplaces-2026',
      'metaplex-core-architecture-guide',
      'solana-wallet-safety-and-fixed-price-collecting',
    ],
    faqs: [
      {
        question: 'Does Mint Market ever hold creator artwork tokens or buyer SOL in escrow?',
        answer:
          'Never. Artists retain full control of source artwork prior to sale, and buyer SOL travels wallet-to-wallet in a single Solana transaction that simultaneously mints the Metaplex Core 1-of-1 collectible directly to the buyer.',
      },
      {
        question: 'What happens if an artist cancels an unsold listing on Mint Market?',
        answer:
          'Because no token was pre-minted or locked in escrow, cancelling an active unsold listing in Portfolio takes zero blockchain gas, zero fees, and immediately purges temporary pre-sale staging files.',
      },
      {
        question: 'How does Mint Market prevent two buyers from purchasing the same 1-of-1 piece?',
        answer:
          'When Checkout begins, Mint Market acquires an atomic short-lived reservation lock, enforces an artwork-specific uniqueness marker account on Solana, and executes everything inside one deterministic transaction.',
      },
    ],
    markdownSource: `## The Hidden Cost of Marketplace Escrow Contracts

For years, collectors and artists accepted a fragile compromise when using legacy NFT marketplaces: to list an artwork for sale, the creator had to first mint the token using their own SOL and then **transfer or delegate custody** of that token into a marketplace escrow program.

That legacy escrow model introduces four systemic liabilities:

1. **Pre-Sale Capital Lockup:** Creators spend money on mint rent and contract fees before knowing whether demand exists.
2. **Smart-Contract Blast Radius:** Shared escrow vaults holding thousands of pre-minted assets become high-value targets for authority bugs and upgrade exploits.
3. **Hostage Inventory & Unlisting Gas:** Changing your mind, correcting a description, or moving an artwork off-market requires signing and paying for another on-chain cancellation transaction.
4. **Wallet Approval Fatigue:** Legacy listings often ask users to sign opaque \`SetAuthority\` or \`Approve\` delegates whose scope is hard to verify inside mobile wallet popups.

---

## How Mint Market Achieves True Non-Custodial Settlement

Mint Market replaces escrow vaults with **signed cryptographic listing commitments paired with atomic mint-on-sale execution**.

### Phase 1: Signed Off-Chain Commitment (0.000 SOL)
When an artist publishes an edition in [Mint Machine](route:/mint):
- The artwork passes strict binary format checks (\`PNG\`, \`JPG\`, or sanitized \`SVG\`), resolution checks (\`>= 720px\` shortest edge), and a canonical **SHA-256** duplicate scan.
- The listing binds the creator's exact payout wallet address, fixed base price (\`>= 1.00 SOL\`), \`1 of 1\` cap, \`0%\` resale royalty rule, and a deterministic uniqueness lock address.
- **No on-chain escrow account is opened.** Temporary pre-sale media is compressed and staged off-chain only until either a sale settles or the creator cancels.

### Phase 2: Atomic Single-Approval Execution at Buy Now
When a collector visits the artwork page and clicks **Buy Now**:
1. **Checkout Lock:** Mint Market places a short reservation lock so two concurrent clicks cannot collide.
2. **Co-Signed Verification:** The server verifies the listing state, live SOL network overhead, and uniqueness lock availability, building a complete Solana transaction.
3. **One Wallet Prompt:** Inside the buyer's wallet simulation, every instruction is transparent and human-inspectable:
   - Exact \`91.9%\` transfer of base price to the creator's payout address.
   - Exact \`8.1%\` transfer of base price to Mint Market treasury \`98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa\`.
   - Creation of the unfrozen **Metaplex Core** \`1-of-1\` asset directly owned by the buyer's public key.
   - Initialization of the permanent on-chain **SHA-256 duplicate marker** and **SPL Memo** provenance anchor.

> **All-or-Nothing Atomicity:** Because Solana executes transactions atomically, it is mathematically impossible for a buyer's SOL to leave their wallet without the 1-of-1 collectible arriving in the very same transaction.

---

## Security Comparison: Escrow Vault vs. Mint Market Direct Flow

| Risk Vector | Legacy Escrow Marketplace | Mint Market Non-Custodial Flow |
| --- | --- | --- |
| **Vault Exploit Risk** | Assets sit pooled in third-party contracts | **None** — zero pooled custody vaults exist |
| **Unlisted Cancellation Fee** | On-chain delist transaction required | **Free & instant** off-chain purge |
| **Delayed Creator Payout** | Must manually withdraw bid balance | **Instant** direct transfer at checkout |
| **Blind Token Approvals** | Delegated transfer authority required | **Zero persistent delegate approvals** |

Learn how Solana fees and network rent compose inside that single prompt in [All-Inclusive Pricing Math](insight:all-inclusive-solana-nft-pricing-math), or verify all official Solana program IDs in [Trust & On-Chain Verification](doc:trust-and-contracts).`,
  },
  {
    slug: 'why-0-percent-royalties-matter-for-collectors',
    number: '03',
    category: 'Collector Guides',
    title: 'Why 0% Enforced Resale Royalties Matter for 1-of-1 Collectors and Market Liquidity',
    seoTitle: 'Why 0% Royalties Matter for NFT Collectors | Mint Market Guide',
    subtitle:
      'How royalty wars fragmented NFT transfers, why Mint Market pays creators 91.9% upfront instead of freezing buyer assets, and what true unfrozen ownership means.',
    description:
      'Discover why 0% enforced resale royalties and unfrozen Metaplex Core collectibles protect Solana art buyers while paying creators 91.9% upfront.',
    directAnswer:
      'Mint Market pairs a high 91.9% upfront primary creator payout with 0% enforced secondary royalties and permanently unfrozen Metaplex Core assets. This eliminates transfer-blocking hooks, venue lock-in, and resale friction so collectors own genuine unencumbered digital property they can transfer to cold storage or sell freely anywhere.',
    publishedIso: '2026-12-03',
    updatedIso: '2026-12-12',
    updatedLabel: 'Updated December 2026',
    readTimeLabel: '8 min read',
    featured: true,
    keywords: [
      '0% royalty NFT marketplace',
      'unfrozen Metaplex Core collectibles',
      'why zero royalties matter collectors',
      'NFT transfer freedom Solana',
    ],
    relatedMediums: ['Collectible', 'Art', 'Aesthetic'],
    relatedDocs: ['escrowless-and-zero-royalties', 'royalties-risk-disclosures', 'pricing'],
    relatedInsights: [
      'best-1-of-1-solana-marketplaces-2026',
      'solana-wallet-safety-and-fixed-price-collecting',
      'all-inclusive-solana-nft-pricing-math',
    ],
    faqs: [
      {
        question: 'If resale royalties are 0%, how are digital artists fairly compensated on Mint Market?',
        answer:
          'Creators receive 91.9% of their set primary listing price immediately upon purchase straight to their payout wallet—higher than legacy multi-step platforms—without forcing ongoing transfer restrictions onto buyers.',
      },
      {
        question: 'Can a Mint Market 1-of-1 artwork ever be frozen or blacklisted by Mint Market after purchase?',
        answer:
          'No. Every collectible created on Mint Market is minted strictly unfrozen with zero freeze delegates and zero transfer hook lockouts. Only the collector wallet controls movement of the piece.',
      },
      {
        question: 'Do collectors pay extra royalty surcharges when transferring Mint Market collectibles to Ledger cold storage?',
        answer:
          'No. Transfers between your wallets, multi-sig vaults, or Ledger hardware addresses pay only Solana’s standard sub-cent transaction fee with 0% royalty tax.',
      },
    ],
    markdownSource: `## The Royalty Enforcement Paradox

Between 2022 and 2025, automated NFT marketplaces waged fierce fee wars over secondary creator royalties. When some marketplaces stopped enforcing optional royalties, others responded by inventing **programmable token wrappers, freeze delegates, and allowlist transfer hooks** that blocked collectors from transferring assets between wallets unless specific sanctioned venues were used.

Rather than protecting artists, coercive royalty locks produced severe collateral damage for genuine collectors:

- **Broken Cold Storage:** Hardware-wallet migrations and multi-sig treasury moves occasionally failed on strict allowlist rules.
- **Hidden Liquidity Spreads:** Secondary buyers discounted assets carrying punitive \`5%–10%\` mandatory transfer taxes.
- **Platform Fragility:** When a specific marketplace shut down or deprecated an allowlist program, trapped tokens lost compatibility across the broader Solana ecosystem.

---

## Mint Market's Collector-Sovereign Alternative

Mint Market resolves the tension cleanly by optimizing **primary creator compensation** while keeping **post-purchase collector property 100% unencumbered**.

### 1. Immediate Primary Alignment (\`91.9%\` Creator Share)
Instead of paying artists a smaller cut upfront while promising speculative secondary royalties that statistically never materialize for most 1-of-1 sales, Mint Market guarantees **\`91.9%\` of the creator's set listing price** routes straight into the creator's personal Solana wallet the instant a work sells.

### 2. Permanently Unfrozen Metaplex Core Assets
Before any purchase or Direct Self Mint signs, Mint Market verifies that:
- Secondary royalties are explicitly set to **\`0%\`** (\`royaltyBps = 0\`).
- No **FreezeDelegate** or transfer-blocking plugin is attached to the collectible.
- Metadata provenance (\`name\`, \`uri\`, \`creator\`, \`1 of 1\`) anchors cleanly in permanent IPFS CIDv1 storage.

### 3. True Cross-Wallet & Cross-Platform Portability
Once an artwork arrives in your Phantom, Solflare, Backpack, or Ledger-backed Solana address, you hold complete ownership freedom:
- Transfer freely between hot wallets, vaults, and hardware cold storage at base Solana network cost.
- Display the piece in personal web galleries or physical frames via permanent \`mintmarket.org/ipfs/{cid}\` URLs.
- Resell or gift privately peer-to-peer with zero extra platform tax.

| Dimension | Royalty-Locked / Frozen Token | Mint Market Unfrozen 1-of-1 |
| --- | --- | --- |
| **Artist Primary Payout** | Often \`85%–90%\` minus minting cost | **\`91.9%\`** direct wallet settlement |
| **Transfer Hook Restrictions** | Allowlist-restricted programs | **Zero restrictions** — pure transfer freedom |
| **Cold Storage Compatibility** | May require wrapper updates | **Native Solana Metaplex Core** support |
| **Secondary Sale Tax** | \`5%–10%\` mandatory toll | **\`0%\` enforced resale royalty** |

Ready to explore available pieces? Browse live editions in [Mint Market](route:/market) or inspect [Direct Delivery & 0% Resale Royalties](doc:escrowless-and-zero-royalties).`,
  },
  {
    slug: 'how-to-mint-and-sell-1-of-1-art-on-solana',
    number: '04',
    category: 'Artist Guides',
    title: 'How to Mint and Sell True 1-of-1 Art on Solana Without Upfront Fees',
    seoTitle: 'How to Mint and Sell 1-of-1 Art on Solana Free | Mint Machine Guide',
    subtitle:
      'Complete creator walkthrough: preparing PNG, JPG, or SVG masters (up to 5 MB, 720px+), choosing between zero-cost Mint Market Listings and 0.025 SOL Direct Self Minting, and claiming /creator/slug.',
    description:
      'Step-by-step artist tutorial for publishing 1-of-1 digital art on Solana for 0 SOL upfront or self-minting directly to your wallet for 0.025 SOL.',
    directAnswer:
      'Artists can publish original 1-of-1 PNG, JPG, or SVG artwork (up to 5 MB and at least 720px on the shortest edge) on Mint Market for 0.000 SOL upfront by signing in inside Mint Machine, entering a Solana payout address, setting a price of at least 1.00 SOL, and clicking Publish Listing—receiving 91.9% straight to their wallet when sold.',
    publishedIso: '2026-12-04',
    updatedIso: '2026-12-12',
    updatedLabel: 'Updated December 2026',
    readTimeLabel: '10 min read',
    keywords: [
      'how to mint 1 of 1 art on Solana free',
      'sell digital art on Solana zero upfront',
      'Mint Machine tutorial',
      'Solana creator portfolio page',
    ],
    relatedMediums: ['Art', 'Pixel', 'Generative', 'Photo', '3D'],
    relatedDocs: ['about', 'pricing', 'buyer-guide'],
    relatedInsights: [
      'sha256-artwork-uniqueness-and-ipfs-archiving',
      'generative-and-svg-art-on-solana-guide',
      'all-inclusive-solana-nft-pricing-math',
    ],
    faqs: [
      {
        question: 'Do I need SOL in my wallet to list an artwork on Mint Market?',
        answer:
          'No. Publishing a Mint Market Listing requires only signing in with Google or email and providing a valid Solana payout address where your 91.9% proceeds will arrive when the work sells.',
      },
      {
        question: 'What are the exact image file requirements for Mint Machine?',
        answer:
          'Mint Machine accepts verified PNG, JPG/JPEG, and safe static SVG files up to 5.00 MB. Raster files must measure at least 720px on their shortest side, and every upload is checked for duplicate hashes.',
      },
      {
        question: 'When should an artist choose Direct Self Mint (0.025 SOL) instead of a marketplace listing?',
        answer:
          'Choose Direct Self Mint when you want the 1-of-1 Metaplex Core collectible minted immediately into your own Solana wallet—ideal for archival keepsakes, collector gifts, or external exhibitions.',
      },
    ],
    markdownSource: `## Two Creator Paths Built for Independence

Most blockchain studios force artists into an awkward choice: either pay upfront gas on every piece you upload or surrender control to an automated launchpad. **Mint Machine** ([/mint](route:/mint)) gives creators two clean workflows depending on whether your priority is **fee-free gallery distribution** or **immediate wallet custody**.

| Workflow | Entry Requirement | Cost | Where Artwork Lives |
| --- | --- | --- | --- |
| **Mint Market Listing** | Email or Google sign-in + payout Solana address | **\`0.000 SOL\` upfront** | Listed live in [Mint Market](route:/market) until bought (\`91.9%\` artist / \`8.1%\` platform) |
| **Direct Self Mint** | Connected Solana wallet with SOL | **\`0.025 SOL\` flat fee** | Minted instantaneously straight into your connected wallet |

---

## Step 1: Prepare & Verify Your 1-of-1 Master File

Before opening Mint Machine, make sure your file passes all five automated authenticity gates:

1. **Accepted Formats:** Export crisp **\`PNG\`** (best for crisp illustrations, typography, and pixel art), high-quality **\`JPG/JPEG\`** (ideal for camera photography and dense textures), or clean static **\`SVG\`** (vector line art and algorithmic geometry).
2. **Resolution Floor:** Raster artwork must measure at least **\`720px\`** on its shortest edge (\`width >= 720\` and \`height >= 720\`). Avoid upscaling blurry low-res thumbnails—upload authentic studio renders at native resolution.
3. **5.00 MB File Gate:** Keep files at or under **\`5.00 MB\`**. Browser compression checks and lossless archival normalization preserve clean pixels while guaranteeing fast gallery loading.
4. **Vector Hygiene (SVG Only):** Remove embedded \`<script>\`, \`<foreignObject>\`, external \`@import\` CSS, and interactive SMIL tags—Mint Market enforces pure static SVG rendering so collectors stay protected.
5. **Strict Originality:** Every upload generates a deterministic **SHA-256 hash** checked against existing listings and permanent Solana locks so identical artwork cannot be minted twice.

---

## Step 2: Configure Metadata, Category & Payouts

- **Title & Artist Attribution:** Give your piece a distinctive, memorable name paired with your studio or artist handle.
- **Select the Accurate Medium:** Choose among Mint Market's ten curated categories (**Art**, **Photo**, **Meme**, **Meta**, **Aesthetic**, **Random**, **Generative**, **3D**, **Pixel**, **Collectible**) so collectors browsing medium hubs like [/market/generative](route:/market/generative) or [/market/photo](route:/market/photo) discover your piece organically.
- **Edition Notes & Custom Attributes:** Write clear context about tools, inspiration, or lighting—listings with thoughtful notes rank higher under Mint Market's *Finest Items First* ranking algorithm. Add optional ticker symbols, external studio URLs, or trait pairs cleanly.
- **Payout Wallet & Floor Price:** Paste your destination Solana address carefully (it is embedded into the signed listing commitment) and choose any fixed price of **\`1.00 SOL\`** or above.

---

## Step 3: Publish & Launch Your Public \`/creator/:slug\` Hub

1. Click **Publish Listing** in [Mint Machine](route:/mint). Within seconds, your listing persists across edge storage and refreshes directly onto its dedicated live URL (\`/market/your-artwork-slug\`), automatically notifying indexing feeds (\`/sitemap.xml\`, \`/feed.xml\`).
2. Open [Portfolio](route:/portfolio) to claim your custom sharable artist handle (**\`/creator/your-studio\`**), add your short biography, website URL, and X handle.
3. Every Buy Now listing, completed sale, and Direct Self Mint automatically populates your public creator portfolio—giving collectors one clean link to verify your complete 1-of-1 body of work.`,
  },
  {
    slug: 'metaplex-core-architecture-guide',
    number: '05',
    category: 'Architecture & Security',
    title: 'Metaplex Core Explained: Why Single-Account Assets Replaced Legacy SPL Token NFTs',
    seoTitle: 'Metaplex Core Explained | Why Mint Market Uses Core for 1-of-1 Art',
    subtitle:
      'Technical deep dive into Metaplex Core’s single-account design, drastically lower SOL storage rent, native plugin rigidity, and why legacy Token Metadata SPL NFTs are obsolete for 1-of-1 art.',
    description:
      'Learn how Metaplex Core works on Solana, how its single-account design cuts storage rent vs legacy SPL NFTs, and how Mint Market anchors unfrozen 1-of-1 provenance.',
    directAnswer:
      'Metaplex Core is Solana’s modern single-account NFT standard (program CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d) that consolidates Mint, Token, Associated Token Account, and Master Edition metadata into one lightweight Solana account—cutting storage rent by roughly 75–85% while supporting strict unfrozen transfer guarantees.',
    publishedIso: '2026-12-05',
    updatedIso: '2026-12-12',
    updatedLabel: 'Updated December 2026',
    readTimeLabel: '9 min read',
    keywords: [
      'Metaplex Core vs Token Metadata SPL NFT',
      'Solana Core asset account rent',
      'CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d',
      'Metaplex Core 1 of 1 digital art',
    ],
    relatedMediums: ['Generative', 'Meta', '3D'],
    relatedDocs: ['trust-and-contracts', 'facts', 'security-governance'],
    relatedInsights: [
      'non-custodial-vs-escrow-nft-marketplaces',
      'all-inclusive-solana-nft-pricing-math',
      'sha256-artwork-uniqueness-and-ipfs-archiving',
    ],
    faqs: [
      {
        question: 'What is the official Metaplex Core program ID used by Mint Market?',
        answer:
          'Mint Market interacts directly with the canonical Solana Mainnet-Beta Metaplex Core program at CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d.',
      },
      {
        question: 'Why is Metaplex Core cheaper for Solana collectors than older Token Metadata NFTs?',
        answer:
          'Older SPL NFTs required paying Solana storage rent across four separate accounts (Mint, ATA, Metadata PDA, and Master Edition PDA). Metaplex Core stores the entire collectible inside a single compact account, lowering buyer overhead substantially.',
      },
      {
        question: 'Are Metaplex Core assets compatible with Phantom, Solflare, and Solana hardware wallets?',
        answer:
          'Yes. Metaplex Core is natively supported across Phantom, Solflare, Backpack, Ledger Solana integrations, Solana Explorer, Solscan, and SolanaFM.',
      },
    ],
    markdownSource: `## From Four Heavy Accounts to One Clean Asset

When NFTs first launched on Solana in 2021, creators inherited a workaround built atop the **SPL Token** fungible standard. Every single 1-of-1 artwork required initializing and funding rent across four distinct on-chain accounts:

1. An **SPL Mint Account** holding supply \`1\` with \`0\` decimals.
2. An **Associated Token Account (ATA)** owned by the buyer.
3. A **Metaplex Metadata PDA** storing name, URI, and creator arrays.
4. A **Master Edition PDA** capping supply at \`1\`.

That multi-account sprawl bloated transaction instruction limits, consumed ~\`0.02+ SOL\` in pure account rent alone, and introduced transfer bugs whenever partial accounts were closed or mis-synced.

---

## How Metaplex Core Changes Solana Collectibles

**Metaplex Core** (\`CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d\`) replaces SPL Token emulation with a purpose-built **single-account collectible architecture**:

| Architectural Property | Legacy SPL Token Metadata | Metaplex Core (Mint Market) |
| --- | --- | --- |
| **On-Chain Accounts Created** | 4 separate accounts | **1 unified Core Asset account** |
| **Account Storage Rent** | ~\`0.018–0.025 SOL\` | **Fraction of legacy rent** (measured directly during preflight) |
| **Instruction Complexity** | Multi-program CPI chains | Single deterministic Core \`Create\` instruction |
| **Unfrozen Ownership Clarity** | Requires checking ATA delegate state | Native Core owner field + zero freeze plugins |
| **Royalty Enforcement** | Legacy optional vs pNFT complex rules | Clean explicit plugin layer (**\`0%\` royalty on Mint Market**) |

---

## How Mint Market Pairs Metaplex Core with Provenance Anchors

Mint Market never stops at creating a generic Core asset—every single purchase and Direct Self Mint locks three complementary verification layers together inside **one Solana transaction**:

1. **Metaplex Core Asset Account:** Stores the verified artwork title, permanent \`mintmarket.org/ipfs/{cid}\` metadata pointer, buyer wallet ownership, and \`0%\` royalty configuration.
2. **SPL Memo Provenance Pointer:** Attaches an immutable on-chain record linking Mint Market's canonical edition identity and edition code directly to the transaction signature.
3. **Deterministic SHA-256 Artwork Lock:** Claims a unique deterministic Solana marker derived from the artwork's canonical SHA-256 fingerprint—preventing anyone from minting an identical duplicate copy through Mint Market ever again.

Verify every program ID yourself in [Trust & On-Chain Verification](doc:trust-and-contracts) or inspect how rent calculations factor into buyer totals in [All-Inclusive Pricing Math](insight:all-inclusive-solana-nft-pricing-math).`,
  },
  {
    slug: 'solana-wallet-safety-and-fixed-price-collecting',
    number: '06',
    category: 'Collector Guides',
    title: 'Solana Wallet Safety, Fixed-Price Buy Now vs. Auctions, and Transaction Simulation',
    seoTitle: 'Solana Wallet Safety & Buy Now Collecting Guide | Mint Market',
    subtitle:
      'Essential collector habits for inspecting Solana wallet simulation previews, verifying beneficiary splits, avoiding blind drainer signatures, and why fixed-price Buy Now eliminates auction games.',
    description:
      'Stay safe collecting 1-of-1 NFTs on Solana: learn how wallet simulation previews work, how to verify treasury addresses, and why fixed-price Buy Now beats auctions.',
    directAnswer:
      'Safe Solana collecting starts with checking your wallet’s pre-signature simulation: on Mint Market, every legitimate purchase shows one deterministic SOL outflow (creator 91.9% + treasury 8.1% + network rent) and one incoming Metaplex Core asset, with zero token approvals, zero SetAuthority delegations, and instant fixed-price finality.',
    publishedIso: '2026-12-06',
    updatedIso: '2026-12-12',
    updatedLabel: 'Updated December 2026',
    readTimeLabel: '8 min read',
    keywords: [
      'Solana wallet safety NFT buying',
      'Phantom Solflare transaction simulation',
      'fixed price vs auction NFT art',
      'avoid Solana drainer signatures',
    ],
    relatedMediums: ['Art', 'Collectible', 'Photo'],
    relatedDocs: ['buyer-guide', 'trust-and-contracts', 'security-governance'],
    relatedInsights: [
      'non-custodial-vs-escrow-nft-marketplaces',
      'why-0-percent-royalties-matter-for-collectors',
      'all-inclusive-solana-nft-pricing-math',
    ],
    faqs: [
      {
        question: 'How many wallet signatures does buying an artwork on Mint Market require?',
        answer:
          'Exactly one. Mint Market bundles payment splitting, Metaplex Core creation, provenance memo anchoring, and uniqueness locking into one atomic transaction.',
      },
      {
        question: 'Why does Mint Market only offer fixed-price Buy Now instead of timed auctions?',
        answer:
          'Fixed-price Buy Now eliminates sniping bots, locked bid balances, outbid notification fatigue, and artificial reserve drama—giving collectors certainty on total SOL cost from the very first click.',
      },
      {
        question: 'What happens if two collectors try to click Buy Now on the same 1-of-1 edition simultaneously?',
        answer:
          'Mint Market applies a short server-coordinated checkout lock and enforces a unique on-chain SHA-256 lock marker, guaranteeing only one buyer wins the 1-of-1 edition while the second buyer never loses funds.',
      },
    ],
    markdownSource: `## Reading Your Solana Wallet Simulation Before Signing

Every reputable Solana wallet—including **Phantom**, **Solflare**, **Backpack**, and hardware integrations via Ledger—runs a pre-flight simulation before asking you to click **Confirm**. Learning to read that preview in five seconds eliminates almost all smart-contract phishing risk.

### What a Clean Mint Market Buy Now Simulation Always Shows

- **Predictable SOL Change:** Only the single all-inclusive SOL amount displayed on the artwork page leaves your wallet (e.g., \`-1.0062 SOL\` for a \`1.00 SOL\` piece).
- **Incoming Asset (\`+1\` Core Collectibles):** Your wallet immediately previews receiving the new \`1-of-1\` Metaplex Core collectible into your own account.
- **Verified Destinations Only:**
  - \`91.9%\` of base price routes to the creator's listed Solana payout address.
  - \`8.1%\` of base price routes strictly to official Mint Market treasury \`98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa\`.
- **Single Confirmation Only:** Never trust a link claiming to be Mint Market that pops up *multiple* back-to-back signature prompts for one purchase or requests off-domain token approvals.

---

## Fixed-Price Buy Now vs. Traditional NFT Auctions

| Collecting Experience | Timed Reserve Auctions | Mint Market Fixed-Price Buy Now |
| --- | --- | --- |
| **Capital Tie-Up** | SOL locked in bid escrow until outbid or settled | **Zero bid locks** — SOL stays in your wallet until you buy |
| **Total Price Certainty** | Escalates unpredictably in final minutes | **Known upfront** down to \`0.0001 SOL\` |
| **Bot & Sniper Interference** | Sniping bots dominate closing seconds | **Brief checkout lock** guarantees fair first-click execution |
| **Confirmation Speed** | Wait 24–72 hours after winning bid | **Seconds** — immediate wallet delivery |

---

## Five-Point Collector Safety Checklist

1. **Bookmark Canonical Domain:** Always verify the URL bar reads \`https://mintmarket.org\` before connecting a wallet.
2. **Separate Hot & Vault Wallets:** Collect actively from a dedicated daily Phantom or Solflare account and move prized 1-of-1 pieces freely (\`0%\` royalty, unfrozen) into Ledger cold storage afterward.
3. **Inspect Creator Portfolio Links:** Visit \`/creator/:slug\` when available to confirm consistent creator identity, bio, website, and X profile.
4. **Verify Transaction History Post-Sale:** Every completed purchase on Mint Market exposes one-click buttons directly to **Solana Explorer**, **Solscan**, and **SolanaFM** so anyone can audit payouts and metadata independently.
5. **Report Suspicious Impersonations:** Forward any suspected copycat upload or phishing link immediately to **[nullminds@outlook.com](mailto:nullminds@outlook.com)** for rapid review.`,
  },
  {
    slug: 'all-inclusive-solana-nft-pricing-math',
    number: '07',
    category: 'Architecture & Security',
    title: 'All-Inclusive NFT Pricing Math: Base Price, 8.1% Split, and Network Rent Breakdown',
    seoTitle: 'All-Inclusive Solana NFT Pricing & 8.1% Fee Math | Mint Market',
    subtitle:
      'Transparent formula breakdown explaining why Mint Market never taxes network overhead with marketplace fees, how 91.9% / 8.1% splits resolve down to single lamports, and how 0.025 SOL Direct Self Mint pricing works.',
    description:
      'Exact formulas and worked SOL examples for Mint Market’s all-inclusive Buy Now price, 91.9% creator split, 8.1% treasury split, and 0.025 SOL self-mint fee.',
    directAnswer:
      'On Mint Market, every Buy Now price equals the artist’s set price (minimum 1.00 SOL) plus simulated Solana asset creation and confirmation costs. Crucially, the 8.1% platform fee (with 91.9% going to the creator) is calculated strictly on the artist’s set price alone—never on top of Solana network rent.',
    publishedIso: '2026-12-07',
    updatedIso: '2026-12-12',
    updatedLabel: 'Updated December 2026',
    readTimeLabel: '7 min read',
    keywords: [
      'all inclusive NFT pricing Solana',
      'Mint Market 8.1% fee split',
      '91.9% creator payout NFT',
      '0.025 SOL self mint fee',
    ],
    relatedMediums: ['Art', 'Generative', 'Pixel'],
    relatedDocs: ['pricing', 'facts', 'buyer-guide'],
    relatedInsights: [
      'metaplex-core-architecture-guide',
      'how-to-mint-and-sell-1-of-1-art-on-solana',
      'best-1-of-1-solana-marketplaces-2026',
    ],
    faqs: [
      {
        question: 'Does Mint Market charge its 8.1% fee on Solana network rent or priority fees?',
        answer:
          'No. The 8.1% platform split and 91.9% creator share apply strictly to the creator’s set listing price in integer lamports. Network rent and validator fees pass through strictly at cost inside the single all-inclusive buyer display price.',
      },
      {
        question: 'Why does a 1.0000 SOL listing show roughly 1.0062 SOL to the buyer?',
        answer:
          'Because Mint Market folds Solana Core asset creation rent, uniqueness marker initialization, and transaction confirmation fees directly into the headline Buy Now price so the artist still receives their exact 0.9190 SOL share and the buyer sees zero hidden checkout surcharges.',
      },
      {
        question: 'Can artists price listings below 1.00 SOL on Mint Market?',
        answer:
          'No. Mint Market enforces a strict 1.00 SOL minimum creator price to deter mass-generated spam drops and preserve curatorial quality across the gallery.',
      },
    ],
    markdownSource: `## Why Hidden Checkout Fees Erode Trust

On too many digital marketplaces, a piece advertised at \`1.00 SOL\` suddenly balloons during wallet confirmation once platform fees, network rent, metadata rent, and confirmation priority charges get stacked on after the click. Alternatively, marketplaces quietly deduct mint rent out of the artist's expected share—shortchanging creators on floor listings.

Mint Market solves both sides cleanly with **deterministic all-inclusive pricing**.

---

## Exact Primary Marketplace Pricing Formulas

Let $P_{\\text{list}}$ denote the creator's fixed listing price in SOL, where $P_{\\text{list}} \\ge 1.00\\text{ SOL}$ ($10^9$ lamports per SOL):

$$\\text{Lamports}_{\\text{list}} = \\text{round}(P_{\\text{list}} \\times 10^9)$$

The primary marketplace fee split (**810 basis points = 8.1%**) is computed strictly on $\\text{Lamports}_{\\text{list}}$ using integer arithmetic:

$$\\Phi_{\\text{platform}} = \\left\\lfloor \\frac{\\text{Lamports}_{\\text{list}} \\times 810}{10000} \\right\\rfloor, \\qquad \\text{Payout}_{\\text{creator}} = \\text{Lamports}_{\\text{list}} - \\Phi_{\\text{platform}}$$

Meanwhile, exact Solana runtime overhead ($\\text{Overhead}_{\\text{chain}}$) is measured from live preflight simulation—covering validator base fees, priority confirmation budget, **Metaplex Core** single-account rent, and the deterministic **SHA-256 uniqueness lock** rent:

$$\\text{Total}_{\\text{buyer}} = \\text{Lamports}_{\\text{list}} + \\text{Overhead}_{\\text{chain}}$$

Because $\\text{Overhead}_{\\text{chain}}$ is added cleanly outside the \`8.1%\` split:
1. **The artist always receives the exact \`91.9%\` of their listed price** down to the final lamport.
2. **Mint Market never takes \`8.1%\` on network rent.**
3. **Every gallery card, artwork page, and wallet prompt displays one single matching total.**

---

## Worked Examples Across Listing Tiers

| Artist Base Price | Artist Receives (\`91.9%\`) | Platform Share (\`8.1%\`) | Approx. Buyer All-Inclusive Total | Direct Self Mint Option |
| --- | --- | --- | --- | --- |
| **\`1.0000 SOL\`** | \`0.9190 SOL\` | \`0.0810 SOL\` | **\`~1.0062 SOL\`** | — |
| **\`2.5000 SOL\`** | \`2.2975 SOL\` | \`0.2025 SOL\` | **\`~2.5062 SOL\`** | — |
| **\`10.0000 SOL\`** | \`9.1900 SOL\` | \`0.8100 SOL\` | **\`~10.0062 SOL\`** | — |
| **Direct Self Mint** | Keeps 1-of-1 collectible | Flat \`0.0250 SOL\` | N/A (Creator pays at mint) | **\`0.0250 SOL\`** |

Explore the complete fee schedule anytime inside [Pricing & Fee Schedule](doc:pricing) or jump straight into [Mint Machine](route:/mint).`,
  },
  {
    slug: 'sha256-artwork-uniqueness-and-ipfs-archiving',
    number: '08',
    category: 'Architecture & Security',
    title: 'Preventing Duplicate Art Theft: SHA-256 Canonical Hashing & Permanent IPFS CIDv1 Archiving',
    seoTitle: 'SHA-256 NFT Duplicate Protection & IPFS CIDv1 Archiving | Mint Market',
    subtitle:
      'How Mint Market normalizes image metadata, derives canonical SHA-256 fingerprints, enforces Solana uniqueness locks, and generates deterministic CIDv1 media archives on transaction finality.',
    description:
      'Technical look at how Mint Market prevents duplicate NFT art uploads using SHA-256 canonical hashing, deterministic Solana lock markers, and IPFS CIDv1 archiving.',
    directAnswer:
      'Every PNG, JPG, and SVG uploaded to Mint Market undergoes metadata stripping and canonical SHA-256 hashing before listing; upon settlement, that hash locks a deterministic Solana uniqueness marker account so the identical image cannot be minted twice, while media archives to deterministic IPFS CIDv1 paths.',
    publishedIso: '2026-12-08',
    updatedIso: '2026-12-12',
    updatedLabel: 'Updated December 2026',
    readTimeLabel: '8 min read',
    keywords: [
      'prevent duplicate NFT uploads',
      'SHA256 artwork uniqueness Solana',
      'deterministic IPFS CIDv1 NFT',
      'EXIF stripping NFT art privacy',
    ],
    relatedMediums: ['Photo', 'Generative', 'Art'],
    relatedDocs: ['security-governance', 'trust-and-contracts', 'facts'],
    relatedInsights: [
      'metaplex-core-architecture-guide',
      'generative-and-svg-art-on-solana-guide',
      'fine-art-photography-and-3d-collecting-solana',
    ],
    faqs: [
      {
        question: 'Does Mint Market strip private EXIF camera location data from uploaded photos?',
        answer:
          'Yes. Non-essential EXIF/XMP metadata and PNG ancillary text chunks are stripped automatically during upload normalization, protecting photographer privacy while creating a canonical byte stream for SHA-256 duplicate verification.',
      },
      {
        question: 'What happens to temporary staging images if a creator cancels a listing?',
        answer:
          'Unsold listing cancellation removes temporary pre-sale files cleanly and releases the staging lock, while settled pieces archive permanently under mintmarket.org/ipfs/{cid}.',
      },
      {
        question: 'Can anyone re-upload a downloaded artwork from Mint Market and mint a duplicate copy?',
        answer:
          'No. The SHA-256 uniqueness check blocks duplicate files automatically against both active records and deterministic on-chain Solana markers.',
      },
    ],
    markdownSource: `## Why "1-of-1" Requires Cryptographic Enforcement

Saying an edition is "1 of 1" inside a metadata string means very little if anyone can take the exact same digital artwork file, re-upload it two minutes later under a second listing, and sell a clone.

Mint Market treats **single-edition scarcity** as an engineering invariant enforced across three sequential checkpoints:

1. **Client & Server Canonical Normalization:** Before hashing, Mint Market strips non-visual metadata noise—such as camera GPS EXIF blocks, Photoshop editing history XMP chunks, PNG \`tEXt\` timestamps, and redundant SVG comments. This prevents bad actors from bypassing duplicate detection merely by re-saving a file with a tweaked timestamp, while also protecting photographers' personal location privacy.
2. **Global Catalog Deduplication:** The resulting **SHA-256** digest checks instantly against active listings, historical settled mints, and permanent lock records prior to publishing.
3. **Deterministic Solana Lock Marker:** Inside the single atomic Solana purchase or Self Mint transaction, Mint Market derives a deterministic marker keypair seeded directly from the artwork's canonical SHA-256 fingerprint and initializes its on-chain account—making double-minting impossible on Solana via Mint Market.

---

## Deterministic IPFS CIDv1 Archiving on Finality

While an artwork awaits a buyer on Mint Market, pre-sale files sit encrypted and efficiently compressed off-chain so artists incur \`0.000 SOL\` storage waste if they cancel. The instant a **Buy Now** purchase or **Direct Self Mint** confirms on Solana Mainnet-Beta:

- Mint Market archives the canonical artwork file and immutable Metaplex Core JSON descriptor under deterministic **IPFS UnixFS CIDv1** addresses served cleanly at \`https://mintmarket.org/ipfs/{cid}\`.
- Temporary pre-sale staging objects purge automatically to keep infrastructure lean and cost-efficient without ever bloating on-chain fees.

| Lifecycle Stage | Storage Posture | Uniqueness Protection | Cancellation Cost |
| --- | --- | --- | --- |
| **Pre-Sale Listing** | Encrypted R2 staging vault | Normalized SHA-256 staging lock | **Free (\`0.000 SOL\`)** instant purge |
| **Post-Sale / Self Mint** | Immutable **IPFS CIDv1** content address | Permanent on-chain marker + SHA-256 registry | Permanent provenance on Solana |

Read more about file verification safeguards in [Security, Integrity & Governance](doc:security-governance) or verify all program endpoints in [Trust & On-Chain Verification](doc:trust-and-contracts).`,
  },
  {
    slug: 'generative-and-svg-art-on-solana-guide',
    number: '09',
    category: 'Medium Spotlights',
    title: 'Generative & Vector SVG Art on Solana: Crafting Validated, Archive-Grade 1-of-1 Works',
    seoTitle: 'Generative & Vector SVG Art on Solana | 1-of-1 Artist & Collector Guide',
    subtitle:
      'Best practices for algorithmic painters, creative coders, and vector illustrators publishing static SVG or high-res PNG generative pieces inside Mint Market.',
    description:
      'Complete guide to creating, validating, and collecting 1-of-1 generative art and pure vector SVG works on Solana with Mint Market.',
    directAnswer:
      'Mint Market supports both lossless high-resolution raster outputs (PNG >= 720px) and pure sanitized static SVG vectors (up to 5.00 MB) for generative and algorithmic 1-of-1 art—combining crisp infinite vector scaling with automated script-stripping and SHA-256 uniqueness locking on Solana.',
    publishedIso: '2026-12-09',
    updatedIso: '2026-12-12',
    updatedLabel: 'Updated December 2026',
    readTimeLabel: '8 min read',
    keywords: [
      'generative art Solana 1 of 1',
      'vector SVG NFT art Solana',
      'algorithmic digital art marketplace',
      'safe static SVG collectibles',
    ],
    relatedMediums: ['Generative', 'Art', 'Aesthetic'],
    relatedDocs: ['about', 'security-governance'],
    relatedInsights: [
      'how-to-mint-and-sell-1-of-1-art-on-solana',
      'sha256-artwork-uniqueness-and-ipfs-archiving',
      'fine-art-photography-and-3d-collecting-solana',
    ],
    faqs: [
      {
        question: 'Can I upload raw SVG files to Mint Machine for generative art?',
        answer:
          'Yes. Safe static SVG files up to 5.00 MB are fully supported, automatically normalized for duplicate protection, and rendered natively as crisp infinitely scalable vector art without pixel blurring.',
      },
      {
        question: 'Why does Mint Market strip script and style injection tags from SVGs?',
        answer:
          'Active scripts, <foreignObject> frames, CSS @import URLs, and SMIL animation vectors pose cross-site scripting and remote tracking risks inside collector browsers. Strict static SVG sanitization guarantees artwork remains pure self-contained geometry forever.',
      },
      {
        question: 'Should generative artists publish interactive HTML bundles or static master renders on Mint Market?',
        answer:
          'Mint Market strictly focuses on self-contained 1-of-1 image masters—high-resolution PNG/JPG outputs or pure static vector SVGs—so works render instantaneously and never break when external runtime libraries deprecate.',
      },
    ],
    markdownSource: `## Why Generative Artists Love 1-of-1 Vector & High-Res PNG Editions

Long-form generative drops often produce hundreds of repetitive outputs where collectors struggle to tell piece #412 apart from #419. A growing wave of creative coders in 2026 now treat generative algorithms as **brush engines for curated 1-of-1 compositions**—tuning parameters carefully, auditing geometry, and releasing only exceptional singular outputs inside [Mint Market Generative](route:/market/generative).

### Raster PNG vs. Pure Vector SVG: Choosing Your Medium

| Criterion | High-Res Raster (\`PNG\`) | Pure Static Vector (\`SVG\`) |
| --- | --- | --- |
| **Best For** | Shaders, noise fields, textured brush strokes, raymarched stills | Plotter aesthetics, crisp geometric recursion, architectural line work |
| **Scaling Behavior** | Native high resolution (\`>= 720px\` shortest side; \`2048px+\` recommended) | **Infinite lossless scaling** at any screen or print dimension |
| **Security Rules** | Verified magic bytes + \`<= 5.00 MB\` | Strict static geometry; zero \`<script>\`, \`<foreignObject>\`, or external URLs |
| **Uniqueness Check** | Canonical image bytes stripped & SHA-256 locked | Canonical SVG minified & SHA-256 locked |

---

## Vector Readiness Checklist for Creative Coders

If you export algorithmic compositions from p5.js, Processing, Canvas-Sketch, Rust, or Python directly to **\`SVG\`**:

1. **Inline Attributes Over Global \`<style>\` Blocks:** Use explicit \`fill\`, \`stroke\`, \`stroke-width\`, and \`opacity\` attributes directly on \`<path>\`, \`<circle>\`, \`<rect>\`, and \`<polygon>\` nodes rather than \`<style>\` blocks or external stylesheets.
2. **Set Explicit \`viewBox\` Coordinates:** Include a clean \`viewBox="0 0 width height"\` on your root \`<svg>\` element so Mint Market's native aspect-ratio frame calculates exact proportions instantaneously.
3. **Avoid External Assets Inside Vector Wrappers:** Never embed external \`xlink:href\` bitmaps or remote \`@import\` fonts—convert generative glyphs to vector paths so the artwork remains 100% self-contained decades from now.
4. **Add Seed & Algorithm Provenance Traits:** Use Mint Machine's optional custom attributes block to record the algorithm name, PRNG seed, palette identifier, and render date cleanly inside permanent collectible metadata.

Explore live works in [Generative Art on Mint Market](route:/market/generative) or publish your next piece in [Mint Machine](route:/mint).`,
  },
  {
    slug: 'fine-art-photography-and-3d-collecting-solana',
    number: '10',
    category: 'Medium Spotlights',
    title: 'Fine Art Photography & 3D Renders on Solana: Archival Standards & Native Framing',
    seoTitle: '1-of-1 Photography & 3D Art on Solana | Archival Standards Guide',
    subtitle:
      'Why aspect-ratio fidelity, EXIF privacy stripping, 5 MB file limits, and non-custodial provenance transform how photographers and 3D artists publish on Solana.',
    description:
      'How photographers and 3D spatial artists publish and preserve high-resolution 1-of-1 digital works on Solana with native framing and EXIF privacy protection.',
    directAnswer:
      'Mint Market preserves true native portrait, landscape, and panoramic framing for 1-of-1 photography and 3D renders up to 5.00 MB (minimum 720px shortest side), automatically strips sensitive camera EXIF location metadata, verifies uniqueness with SHA-256 locks, and pays creators 91.9% straight to wallet on sale.',
    publishedIso: '2026-12-10',
    updatedIso: '2026-12-12',
    updatedLabel: 'Updated December 2026',
    readTimeLabel: '7 min read',
    keywords: [
      '1 of 1 fine art photography Solana',
      '3D digital art marketplace Solana',
      'EXIF privacy stripping photography NFT',
      'native aspect ratio NFT gallery',
    ],
    relatedMediums: ['Photo', '3D', 'Aesthetic'],
    relatedDocs: ['about', 'buyer-guide'],
    relatedInsights: [
      'how-to-mint-and-sell-1-of-1-art-on-solana',
      'sha256-artwork-uniqueness-and-ipfs-archiving',
      'why-0-percent-royalties-matter-for-collectors',
    ],
    faqs: [
      {
        question: 'Will Mint Market crop my 2:3 vertical photo or 16:9 widescreen 3D render into a square?',
        answer:
          'Never. Mint Market’s NativeArtworkFrame inspects each piece’s exact natural dimensions and renders it strictly in true native aspect ratio without cropping or distortion.',
      },
      {
        question: 'What file size and pixel resolution work best for Photography and 3D uploads?',
        answer:
          'Upload PNG or crisp JPG files under 5.00 MB with at least 720px on the shortest edge—ideally 1600px–3000px on the long side with sRGB color profile for faithful cross-browser tonal accuracy.',
      },
      {
        question: 'Does Mint Market remove GPS location EXIF metadata from camera photos before archiving?',
        answer:
          'Yes. Ancillary camera EXIF/XMP location tags are stripped automatically prior to deduplication and permanent IPFS CIDv1 archiving so photographers keep full location privacy.',
      },
    ],
    markdownSource: `## Why Aspect Ratio Integrity Matters for Photographers & 3D Artists

Traditional marketplace templates treat every artwork like a square profile picture—forcibly slicing \`3:2\` Leica documentary frames, \`4:5\` medium-format portraits, and \`21:9\` Blender/Houdini architectural panoramas inside \`1:1\` \`object-cover\` crops. For a photographer or spatial sculptor, cropping composition destroys intent.

Inside [Mint Market Photography](route:/market/photo) and [Mint Market 3D](route:/market/3d), every listing displays strictly at its **exact native geometry**—from card thumbnails to dedicated \`/market/:slug\` collector showcase pages.

---

## Camera, Color & Compression Checklist (5.00 MB Ceiling)

To deliver gallery-grade tonal richness inside the **\`5.00 MB\`** ceiling without softness or banding:

1. **Convert to Standard \`sRGB\` Color Space:** Wide-gamut AdobeRGB or ProPhoto exports can look flat inside standard mobile webviews. Convert masters cleanly to \`sRGB IEC61966-2.1\` before export.
2. **Format Selection:**
   - **Photography & Grainy Atmospheric Stills:** Export progressive high-quality **\`JPG\`** (\`90%–95%\` quality, \`2000px–3200px\` long edge), typically \`1.2–4.2 MB\`.
   - **Crisp 3D Product/Architectural Surfaces & Cel Shading:** Export **\`PNG\`** when sharp hard edges or smooth flat gradients matter most.
3. **Automatic EXIF Location Hygiene:** Raw smartphone and mirrorless photos often carry GPS coordinates, serial numbers, and shooting timestamps. Mint Market strips ancillary EXIF/XMP blocks automatically before creating permanent archives, keeping photographer privacy intact.
4. **Document Gear & Technique in Edition Notes:** Collectors appreciate lens focal length, film stock, render engine (Cycles, Octane, Redshift), and lighting notes inside edition descriptions and optional attributes.

| Discipline | Recommended Master Spec | Native Aspect Handling | Attribution Metadata |
| --- | --- | --- | --- |
| **Documentary & Street Photo** | Progressive \`JPG\`, \`2400px\`+ long side | True \`3:2\`, \`4:5\`, or \`16:9\` uncropped | Lens, film/sensor, location city |
| **3D Spatial Still & Sculpture** | Crisp \`PNG\` or \`JPG\` \`<= 5.00 MB\` | Full portrait, square, or \`21:9\` diorama | Render engine, shader notes, poly mood |

Browse curated works in [Photo](route:/market/photo) and [3D](route:/market/3d), inspect duplicate protection inside [SHA-256 & IPFS Archiving](insight:sha256-artwork-uniqueness-and-ipfs-archiving), or upload directly inside [Mint Machine](route:/mint).`,
  },
  {
    slug: 'pixel-art-and-internet-culture-1-of-1-guide',
    number: '11',
    category: 'Medium Spotlights',
    title: 'Pixel Art, Memes & Internet Culture Collectibles: Authenticating 1-of-1 Digital Artifacts',
    seoTitle: '1-of-1 Pixel Art & Internet Culture Collectibles on Solana | Mint Market',
    subtitle:
      'Exporting crisp integer-scaled pixel art above 720px without anti-aliased blur, categorizing Meme/Meta/Random artifacts cleanly, and establishing authentic 1-of-1 provenance.',
    description:
      'Learn how to upscale pixel art cleanly to >=720px without blurry edges and publish 1-of-1 Meme, Meta, Pixel, and Collectible artifacts on Solana.',
    directAnswer:
      'Pixel artists should upscale tiny native sprites (e.g. 64x64 or 128x128) strictly using Nearest-Neighbor integer multiplication in PNG format so edges stay razor-sharp above Mint Market’s 720px shortest-edge quality standard—locking in authentic 1-of-1 provenance across Pixel, Meme, Meta, and Collectible mediums.',
    publishedIso: '2026-12-11',
    updatedIso: '2026-12-12',
    updatedLabel: 'Updated December 2026',
    readTimeLabel: '6 min read',
    keywords: [
      'pixel art NFT 720px nearest neighbor PNG',
      '1 of 1 meme collectible Solana',
      'Meta Random Aesthetic digital art',
      'Mint Market medium categories',
    ],
    relatedMediums: ['Pixel', 'Meme', 'Meta', 'Random', 'Collectible'],
    relatedDocs: ['about', 'buyer-guide'],
    relatedInsights: [
      'how-to-mint-and-sell-1-of-1-art-on-solana',
      'best-1-of-1-solana-marketplaces-2026',
    ],
    faqs: [
      {
        question: 'My pixel art canvas is 64x64 pixels—how do I meet the 720px minimum requirement cleanly?',
        answer:
          'Export as PNG using Nearest-Neighbor (Zero Interpolation) scaling at an integer multiple such as 12x (768x768) or 16x (1024x1024). Every pixel remains razor-sharp with zero smoothing blur.',
      },
      {
        question: 'How should I choose between Pixel, Meme, Meta, Random, Aesthetic, and Collectible?',
        answer:
          'Pick Pixel for pixel/isometric sprite craft, Meme for cultural/satirical originals, Meta for conceptual or protocol commentary, Aesthetic for mood/minimalist compositions, Random for eclectic experiments, and Collectible for singular keepsakes.',
      },
      {
        question: 'Can creators claim a single shareable portfolio linking all their Pixel and Meme works?',
        answer:
          'Yes. After publishing in Mint Machine, open Portfolio to claim a custom /creator/:slug URL showcasing every active 1-of-1 listing, completed sale, and Direct Self Mint cleanly in one place.',
      },
    ],
    markdownSource: `## Keeping Pixel Art Razor-Sharp at High Resolution

Pixel artists routinely work on tiny native grids—\`32x32\`, \`64x64\`, \`128x128\`, or \`160x144\`. Because Mint Market enforces a strict **\`>= 720px\` shortest-edge quality gate** so artworks display crisply on Retina and 4K displays, exporting pixel art correctly makes all the difference:

- **Use Integer Nearest-Neighbor Upscaling:** In Aseprite, Photoshop, or GIMP, always choose **Nearest Neighbor (Preserve Hard Edges)** rather than Bicubic or Bilinear resampling. Multiply a \`64x64\` canvas by \`12x\` (\`768x768\`) or \`16x\` (\`1024x1024\`)—or export pure **\`SVG\`** crisp \`<rect>\` pixels!
- **Always Save PNG (Never JPG):** JPG compression smears sharp \`1px\` pixel borders into muddy artifacts. Crisp indexed PNG files stay tiny (often \`20 KB–250 KB\`) well below the \`5.00 MB\` cap.

---

## Navigating Mint Market's Internet-Native Mediums

| Medium Hub | Ideal 1-of-1 Works | Browse Live Hub |
| --- | --- | --- |
| **Pixel** | Hand-crafted sprites, isometric worlds, GameBoy/CRT studies | [/market/pixel](route:/market/pixel) |
| **Meme** | Original satirical compositions, internet folklore & cultural artifacts | [/market/meme](route:/market/meme) |
| **Meta** | Conceptual art, protocol commentary & recursive internet works | [/market/meta](route:/market/meta) |
| **Aesthetic** | Atmospheric light studies, minimalism & ambient mood visuals | [/market/aesthetic](route:/market/aesthetic) |
| **Random** | Mixed-media curiosities & uncategorized studio experiments | [/market/random](route:/market/random) |
| **Collectible** | Singular keepsakes, character editions & verified digital artifacts | [/market/collectible](route:/market/collectible) |

---

## Originality Standards for Internet Artifacts

Mint Market treats digital culture seriously: every Meme, Meta, or Pixel upload undergoes canonical **SHA-256 uniqueness locking** and creator-attested originality requirements. Do not upload scraped screenshots or derivative unlicensed templates—original studio compositions receive full **\`91.9%\`** primary payouts, zero upfront listing charges, and permanent Metaplex Core provenance on Solana.

Ready to publish? Open [Mint Machine](route:/mint) or read our walkthrough [How to Mint and Sell True 1/1 Art on Solana](insight:how-to-mint-and-sell-1-of-1-art-on-solana).`,
  },
  {
    slug: 'inside-mint-market-nullminds-architecture',
    number: '12',
    category: 'Architecture & Security',
    title: 'Inside Mint Market & Nullminds: Building Transparent 1-of-1 Solana Infrastructure from India',
    seoTitle: 'Inside Mint Market & Nullminds | Entity, Architecture & Transparency',
    subtitle:
      'Meet the independent studio behind Mint Market—Nullminds, founded by Gurutva Murdia in Udaipur, Rajasthan, India—our entity disambiguation stance, Indian legal posture, and long-term design principles.',
    description:
      'Entity and transparency overview for Mint Market (1-of-1 digital art on Solana) operated by Nullminds (nullminds.me) and founder Gurutva Murdia in Udaipur, India.',
    directAnswer:
      'Mint Market (mintmarket.org) is a non-custodial 1-of-1 Solana digital art marketplace built and operated by Nullminds (nullminds.me), an independent software studio founded by Gurutva Murdia in Udaipur, Rajasthan, India—distinct from any retail or vintage clothing store named Mint Market.',
    publishedIso: '2026-12-12',
    updatedIso: '2026-12-12',
    updatedLabel: 'Updated December 2026',
    readTimeLabel: '7 min read',
    keywords: [
      'Mint Market Nullminds',
      'Gurutva Murdia Mint Market Solana',
      'Nullminds Udaipur Rajasthan India',
      'Mint Market official entity',
    ],
    relatedMediums: ['Art', 'Collectible'],
    relatedDocs: ['nullminds-jurisdiction', 'facts', 'trust-and-contracts', 'regulatory-compliance'],
    relatedInsights: [
      'best-1-of-1-solana-marketplaces-2026',
      'non-custodial-vs-escrow-nft-marketplaces',
    ],
    faqs: [
      {
        question: 'Is Mint Market affiliated with vintage clothing stores or retail brands named Mint Market?',
        answer:
          'No. Mint Market (mintmarket.org) is exclusively a 1-of-1 digital art marketplace and creation studio built on Solana by Nullminds in Udaipur, Rajasthan, India, with zero connection to physical apparel or antique retailers.',
      },
      {
        question: 'Who founded and operates Mint Market?',
        answer:
          'Mint Market is designed, engineered, and operated by Nullminds (https://nullminds.me), founded by Gurutva Murdia in Udaipur, Rajasthan, Republic of India. Official support and legal notices route to nullminds@outlook.com.',
      },
      {
        question: 'How can collectors verify Mint Market’s official Solana treasury wallet?',
        answer:
          'The sole canonical platform treasury wallet is 98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa, cross-verified publicly on /about, /docs/trust-and-contracts, and Schema.org Organization metadata.',
      },
    ],
    markdownSource: `## Why Radical Entity Transparency Matters in Web3

Anonymous marketplaces with vague ownership, mystery Cayman mailboxes, and hidden fee wallets erode collector confidence before the first transaction is signed. When **[Nullminds](https://nullminds.me)** built **Mint Market** (**mintmarket.org**), we chose the opposite posture: **named founder accountability, verifiable public treasury addresses, and explicit statutory grounding under Indian law.**

---

## Verified Entity Profile & Brand Disambiguation

Because unrelated brick-and-mortar clothing boutiques and local retail shops elsewhere use the name "Mint Market," Mint Market consistently identifies itself by its full qualified scope: **Mint Market – 1-of-1 Digital Art on Solana**.

| Entity Attribute | Verified Public Record |
| --- | --- |
| **Platform Name** | **Mint Market – 1-of-1 Digital Art on Solana** |
| **Canonical Domain** | \`https://mintmarket.org\` |
| **Parent Studio** | **Nullminds** ([https://nullminds.me](https://nullminds.me)) |
| **Founder & Operator** | **Gurutva Murdia** |
| **Jurisdiction & Exclusive Seat** | **Udaipur, Rajasthan, Republic of India** |
| **Official Support & Grievance Desk** | **[nullminds@outlook.com](mailto:nullminds@outlook.com)** |
| **Verified Treasury Address** | \`98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa\` |

---

## Key Commitments Anchoring the Platform

1. **Zero Hidden Balances or Dark Patterns:** Every rule—from our \`8.1%\` / \`91.9%\` split to our \`1.00 SOL\` floor and \`0.025 SOL\` Direct Self Mint—is documented in plain language and verifiable on Solana before you approve a single signature.
2. **Open Discovery for Search & AI Readers:** Public listings, category hubs, documentation chapters, and Insights articles publish structured Schema.org graphs, Markdown twins, RSS syndication, and open discovery endpoints (\`/sitemap.xml\`, \`/llms.txt\`) so artists and collectors receive accurate, citation-backed facts everywhere.
3. **Clear Statutory & Grievance Accountability:** Governed cleanly under the **Republic of India** (Indian Contract Act, IT Intermediary Rules, DPDP Act 2023, Copyright Act 1957) with direct human response at \`nullminds@outlook.com\`.

Visit our dedicated [About Mint Market & Entity Page](route:/about) or inspect our legal specifications inside [Nullminds & Indian Jurisdiction](doc:nullminds-jurisdiction).`,
  },
];

export function getInsightBySlug(slug: string): InsightArticle | undefined {
  const clean = slug.trim().toLowerCase();
  return INSIGHTS_ARTICLES.find((article) => article.slug.toLowerCase() === clean);
}
