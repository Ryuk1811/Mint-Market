import type { DocsGroupId, DocsSectionPage } from '../types/marketplace';

export const DOCS_GROUP_ORDER: readonly DocsGroupId[] = [
  'Platform & Economics',
  'Core Legal Policies',
  'Regulatory & Compliance',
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
      'What Mint Market is, how our 1-of-1 Solana marketplace functions end-to-end, and how creators and collectors interact without intermediaries holding custody.',
    updatedLabel: 'Updated December 2026',
    readTimeLabel: '6 min read',
    markdownSource: `## What Mint Market Is

**Mint Market** is a curated digital art marketplace and creation studio built exclusively for **1-of-1 editions** on the **Solana Mainnet-Beta** network. Every work published or minted through the platform is capped strictly at a single edition (\`1 of 1\`), carries **0% enforced creator royalties**, and remains **unfrozen** inside the collector's own wallet upon settlement.

Mint Market is developed, operated, and maintained as an independent software product by **[Nullminds](https://nullminds.me)**, an independent digital product studio founded by **Gurutva Murdia** in **Udaipur, Rajasthan, India**. Rather than functioning as an order-book exchange, custodial vault, or fractional trading venue, Mint Market serves purely as a non-custodial publication, verification, and atomic settlement interface connecting digital creators directly with collectors.

> **Core Premise:** Every work on Mint Market represents one unique edition with one verifiable on-chain origin. We do not support multi-edition drops, fractional shares, algorithmic bonding curves, auction bidding wars, or custodial asset escrow.

---

## Core Design Principles

1. **Strict 1-of-1 Scarcity:** Each published artwork is locked to a single edition cap (\`supplyCap = 1\`). Automated content fingerprinting prevents identical artwork files from being minted twice through Mint Market.
2. **Non-Custodial From Start to Finish:** Creators never deposit artwork tokens into an escrow contract while waiting for a buyer, and Mint Market never holds private keys, recovery phrases, or user SOL balances.
3. **Single-Signature Atomic Acquisition:** Buying a listed piece executes payment distribution and token minting together in one atomic Solana transaction. Either the creator receives payment and the collector receives the newly minted 1-of-1 artwork in the same instant, or nothing changes on-chain.
4. **Full Collector Sovereignty:** Minted works use immutable metadata paired with an unfrozen transfer state and \`0%\` on-chain royalty lock-in, meaning collectors are never restricted when holding, displaying, or transferring their pieces across external Solana wallets.
5. **Accessible Entry for Creators:** Artists can publish listings to the Mint Market gallery using standard account sign-in with zero upfront SOL gas fees, or connect a Solana wallet directly when choosing to self-mint straight to their own address.

---

## How the Platform Functions

Mint Market is organized into three integrated functional areas that map directly to how works are created, discovered, and stewarded:

### 1. Mint Market (Discovery & Direct Collecting)

The public marketplace displays verified 1-of-1 editions across ten curated creative mediums: **Art**, **Photo**, **Meme**, **Meta**, **Aesthetic**, **Random**, **Generative**, **3D**, **Pixel**, and **Collectible**. Collectors can combine multiple category filters, filter by publication recency (\`24h\`, \`7d\`, \`30d\`), set SOL price bounds above the \`1.00 SOL\` floor, inspect high-resolution previews, and review full provenance metadata before purchasing.

When a collector chooses to acquire an available listing:
- The collector connects a compatible Solana wallet (such as Phantom, Solflare, or another Solana Wallet Adapter client).
- Mint Market acquires a short-lived checkout lock so two buyers cannot attempt to claim the same 1-of-1 work simultaneously.
- The platform prepares the immutable provenance record, verifies pricing and uniqueness checks, and constructs a single Solana transaction splitting **$91.9\\%$** to the creator's designated payout wallet and **$8.1\\%$** to the platform treasury while minting the Metaplex Core 1-of-1 edition directly into the collector's wallet.
- Once confirmed on Solana Mainnet-Beta, the listing transitions permanently from listed to sold, and temporary staging assets are purged.

### 2. Mint Machine (Two Creation Workflows)

Creators enter **Mint Machine** to upload original \`PNG\`, \`JPG/JPEG\`, or sanitized \`SVG\` artwork (up to \`2.00 MB\`, minimum \`720px\` shortest dimension for raster works), provide edition metadata, and choose between two clear publishing paths:

- **List on Mint Market (Account Sign-In · Zero Upfront Cost):** Ideal for artists who want immediate marketplace exposure without paying gas or connecting a signing wallet at creation time. The creator signs in with an account, supplies a valid Solana payout wallet address, sets a fixed listing price of at least \`1.00 SOL\`, and receives a cryptographically signed listing voucher stored alongside compressed staging media. No token is minted until a collector buys the work.
- **Direct Self Mint (Wallet Connection · \`0.025 SOL\`):** Built for creators who want a verified 1-of-1 Metaplex Core token minted straight into their own wallet in one step. The artist connects a Solana wallet, pays an absolute fee of \`0.025 SOL\`, and receives the minted asset immediately without needing an email sign-in.

### 3. Portfolio (Creator Stewardship & Cancellations)

Signed-in creators access **Portfolio** to oversee every marketplace listing tied to their account—monitoring active listings, verified payout wallet addresses, completed sales, transaction confirmations, and cancellation history. Unsold listings can be cancelled cleanly by the creator at any time with zero penalty, immediately voiding the listing voucher and removing staged media files from active storage.

---

## Lifecycle of a Listed 1-of-1 Edition

| Stage | Custody & On-Chain State | Storage & Verification State |
| --- | --- | --- |
| **1. Media Upload** | Zero on-chain transaction; creator holds original source files. | File validated for MIME type, dimension floor (\`>= 720px\`), SVG safety, and SHA-256 uniqueness before compressed staging. |
| **2. Marketplace Listing** | Lazy listing state; no escrow smart contract or token minted yet. | Signed Ed25519 voucher issued (\`30-day\` validity) binding creator payout wallet, price (\`>= 1.00 SOL\`), and unique artwork hash. |
| **3. Atomic Settlement** | Buyer approves one transaction; SOL splits ($91.9\\%$ / $8.1\\%$) and Core NFT mints directly to buyer. | Permanent provenance URI anchored in on-chain attributes and memo; uniqueness markers claimed on Solana Mainnet-Beta. |
| **4. Post-Sale / Cancel** | If sold, buyer holds unfrozen 1-of-1 Core asset. If cancelled, no token is ever minted. | Temporary staging objects are purged (\`purged_sold\` or \`purged_cancelled\`) while immutable provenance history remains intact. |

---

## Parent Venture & Support Contact

Mint Market operates under the direction and governance of **[Nullminds](https://nullminds.me)**, founded by Gurutva Murdia in Udaipur, Rajasthan, India. All support questions, creator onboarding inquiries, takedown notices, and legal communications are handled directly through our official team channel at **[nullminds@outlook.com](mailto:nullminds@outlook.com)**.`,
  },
  {
    id: 'pricing',
    number: '02',
    group: 'Platform & Economics',
    title: 'Pricing & Fee Schedule',
    shortLabel: 'Pricing & Fees',
    subtitle:
      'Complete breakdown of marketplace listing fees, creator proceeds, the 1.00 SOL minimum floor, the 0.025 SOL Direct Self Mint fee, network overhead, and 0% resale royalties.',
    updatedLabel: 'Effective December 2026',
    readTimeLabel: '5 min read',
    markdownSource: `## Transparent Pricing Overview

Mint Market uses a straightforward, deterministic fee model with **no subscription tiers**, **no hidden bid spreads**, **no withdrawal penalties**, and **zero recurring custody charges**. Creators always see the exact percentage split before publishing, and collectors always inspect the itemized transaction total inside their Solana wallet before approving settlement.

| Workflow | Upfront Creator Cost | Listing Floor | Creator Share | Platform Fee | Secondary Royalty |
| --- | --- | --- | --- | --- | --- |
| **List on Mint Market** | \`0.000 SOL\` | \`1.00 SOL\` minimum | **\`91.9%\`** of listing price | **\`8.1%\`** (\`810 bps\`) upon sale | **\`0%\`** |
| **Direct Self Mint** | \`0.025 SOL\` | Not listed on market | Creator holds 1-of-1 token | \`0.025 SOL\` | **\`0%\`** |
| **Cancel Unsold Listing** | \`0.000 SOL\` | — | Listing voided cleanly | \`0.000 SOL\` | — |

---

## Marketplace Listing Fee Split (8.1% / 91.9%)

Every artwork listed for sale on Mint Market must carry a fixed listing price of at least **$P_{\\text{list}} \\ge 1.00\\text{ SOL}$** ($1{,}000{,}000{,}000$ lamports). Mint Market does not permit zero-price listings, below-floor spam drops, or variable reserve auctions.

When a collector purchases a listed 1-of-1 edition, the Solana atomic checkout splits the fixed listing price automatically inside the settlement instruction list:

$$P_{\\text{creator}} = 0.919 \\times P_{\\text{list}}, \\qquad \\Phi_{\\text{market}} = 0.081 \\times P_{\\text{list}}$$

- **Creator Payout (\`91.9%\`):** Transferred directly from the buyer's wallet to the creator's designated beneficiary Solana address in the very same transaction that mints the token. Mint Market never intercepts creator revenue into an intermediate balance that requires manual withdrawal.
- **Marketplace Fee (\`8.1%\` / \`810 bps\`):** Transferred directly to the canonical platform treasury address \`98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa\` solely when a purchase succeeds. If an artwork remains unsold or is cancelled, Mint Market earns nothing.

> **Treasury Verification:** All Mint Market protocol fees route exclusively to \`98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa\`. Our server co-signer audits every settlement payload before signing to block modified destination wallets or tampered fee percentages.

---

## Direct Self Mint Pricing (0.025 SOL)

Creators who choose **Direct Self Mint** in Mint Machine mint an authentic, unfrozen 1-of-1 Metaplex Core edition straight into their connected Solana wallet for an absolute fee of **\`0.025 SOL\`**.

There are no variable surcharges, extra tiers, or hidden deductions. Minting directly to your wallet costs **\`0.025 SOL\`** in a single wallet approval, delivering an authentic 1-of-1 collectible straight to your personal address with permanent provenance and 0% secondary royalty.

---

## Collector Network Overhead at Checkout

When a collector buys a marketplace listing, the creator receives the full **$91.9\\%$** net share of the listed SOL price without deduction for blockchain gas. To make this possible, the buyer covers standard Solana execution costs on top of the sticker price during the single checkout approval:

- **Solana Validator Base Fee:** Determined by the number of required transaction signers.
- **Dynamic Network Priority Fee:** Calculated right before signing to minimize dropped transactions during busy network blocks.
- **Metaplex Core Asset Rent & Protocol Fee:** Permanently funds on-chain storage for the collector's new 1-of-1 token account so it remains rent-exempt on Solana forever.
- **Uniqueness Marker Allocation:** Locks the on-chain proof preventing duplicate re-listing of that same artwork file.

Before approving the wallet prompt, the Mint Market checkout screen displays both the listed artwork price and the itemized network overhead so there are no surprises.

---

## Worked Fee Examples

| Scenario | Listed Price | Creator Receives | Platform Treasury | Collector Network Overhead |
| --- | --- | --- | --- | --- |
| **Floor Listing** | \`1.000 SOL\` | \`0.9190 SOL\` | \`0.0810 SOL\` | Est. Solana rent & priority (~0.007–0.012 SOL) |
| **Mid-Tier Piece** | \`5.000 SOL\` | \`4.5950 SOL\` | \`0.4050 SOL\` | Est. Solana rent & priority (~0.007–0.012 SOL) |
| **Flagship Edition** | \`25.000 SOL\` | \`22.9750 SOL\` | \`2.0250 SOL\` | Est. Solana rent & priority (~0.007–0.012 SOL) |
| **Direct Self Mint** | N/A (Creator keeps NFT) | Receives 1-of-1 NFT | \`0.025 SOL\` | None |

---

## Zero Resale Royalties & Cancellation Terms

- **0% Enforced Secondary Royalties:** Every token minted via Mint Market records \`royaltyBps = 0\`. Once a collector owns a 1-of-1 piece, Mint Market never intercepts, taxes, or freezes downstream wallet-to-wallet transfers or external marketplace resales.
- **No Hidden Cancellation Charges:** Creators can withdraw any unsold listing at any moment inside **Portfolio** with zero fee. Once a buyer transaction confirms on Solana Mainnet-Beta, however, settlement is cryptographically final and cannot be reversed or refunded. See [Royalties & Risk Disclosures](doc:royalties-risk-disclosures) for full details.`,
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

**Mint Market** is an independent software derivative and operated project of **[Nullminds](https://nullminds.me)**, an independent software venture and digital product studio founded and operated by **Gurutva Murdia** in **Udaipur, Rajasthan, India**.

Because Mint Market operates as a constituent project under the Nullminds umbrella, all corporate governance policies, territorial laws, statutory intermediary protections, data fiduciary obligations, and legal jurisdictions governing **[Nullminds](https://nullminds.me)** apply in full to Mint Market, its web interfaces, application APIs, metadata services, and user agreements.

| Corporate & Statutory Attribute | Verified Disclosure |
| --- | --- |
| **Parent Venture / Operator** | **Nullminds** ([https://nullminds.me](https://nullminds.me)) |
| **Founder & Principal Operator** | Gurutva Murdia |
| **Derivative Platform** | Mint Market (mintmarket.org) |
| **Governing Jurisdiction** | **Republic of India** |
| **Exclusive Seat & Courts Venue** | **Udaipur, Rajasthan, India** |
| **Official Legal & Support Contact** | **[nullminds@outlook.com](mailto:nullminds@outlook.com)** |
| **Grievance Officer** | Designated Officer, Nullminds Legal & Trust Desk (\`nullminds@outlook.com\`) |
| **Supported Settlement Rail** | Solana Mainnet-Beta native SOL only (non-custodial; zero fiat rails) |

---

## Governing Law: Republic of India

Access to and use of Mint Market—whether as a creator publishing listings, a creator using Direct Self Mint, a collector executing on-chain purchases, or a visitor browsing documentation—is governed by and construed in accordance with the **laws of the Republic of India**, without giving effect to conflict-of-law principles that would apply the law of another jurisdiction.

Where mandatory local consumer, data-protection, or copyright rules in a user's country of residence (such as the European Union or California) apply by force of law and cannot be waived contractually, those mandatory statutory provisions operate alongside—and never displace—India's foundational governance over Nullminds' operations.

---

## Applicable Indian Statutory Frameworks

Nullminds structures Mint Market's legal and technical operations to align with core Indian digital, commercial, privacy, and intellectual property legislation:

1. **Indian Contract Act, 1872:** Governs electronic contract formation, age of majority (**18 years or older**), capacity to contract, valid electronic acceptance of our [Terms of Service](doc:terms-of-service), and clear allocation of non-custodial responsibilities between independent transacting parties.
2. **Information Technology Act, 2000 & IT (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021:** Nullminds operates Mint Market as a neutral technical intermediary providing publication and atomic transaction assembly tools for user-submitted digital artworks. We maintain clear prohibited-content rules, notice-and-takedown compliance, and a designated Grievance Officer channel to inspect and resolve unlawful content complaints promptly.
3. **Digital Personal Data Protection Act, 2023 (DPDP Act):** Establishes Nullminds as the responsible Data Fiduciary for limited off-chain account identifiers (such as authentication email addresses and user-submitted support correspondence), guaranteeing transparent purpose limitation, notice, consent, security safeguards, and Data Principal access/erasure rights.
4. **Copyright Act, 1957 (India):** Protects original artistic works created by artists using Mint Market, reinforces that token minting does not automatically strip creators of statutory authorship or copyright, and provides clear takedown procedures for unauthorized reproductions.
5. **Arbitration and Conciliation Act, 1996:** Governs binding dispute resolution arising out of or relating to Mint Market or Nullminds, establishing **Udaipur, Rajasthan, India** as the exclusive juridical seat of arbitration.
6. **Income-tax Act, 1961 (Sections 115BBH & 194S Context):** Recognizes Virtual Digital Asset (VDA) taxation frameworks applicable to Indian tax residents. Because Mint Market operates strictly via non-custodial peer-to-wallet SOL transfers without holding customer funds or acting as a custodial exchange, Indian users remain personally responsible for evaluating and fulfilling any income-tax or Tax Deducted at Source (TDS) obligations applicable to their transactions.

---

## Exclusive Seat & Venue: Udaipur, Rajasthan

Subject to applicable mandatory dispute resolution clauses in our [Terms of Service](doc:terms-of-service):

- The **seat and venue of arbitration** for any claim, controversy, or legal dispute involving Mint Market or Nullminds shall be **Udaipur, Rajasthan, India**, conducted in English by a sole arbitrator appointed under the **Arbitration and Conciliation Act, 1996**.
- To the extent any judicial proceeding, injunctive relief application, or statutory appeal is permitted outside arbitration, the **competent courts located in Udaipur, Rajasthan, India** hold exclusive territorial and subject-matter jurisdiction, and every user irrevocably submits to the jurisdiction of those courts.

---

## Grievance Redressal & Official Notices

In accordance with Indian Information Technology intermediary rules and the Digital Personal Data Protection framework, Nullminds maintains a direct single-window Grievance & Compliance Desk:

- **Primary Email:** **[nullminds@outlook.com](mailto:nullminds@outlook.com)**
- **Required Notice Subject Lines:** Use clear headers such as \`[Legal Notice — Mint Market]\`, \`[Grievance / Takedown — Listing ID]\`, or \`[DPDP Data Request]\` so inquiries route cleanly.
- **Response Commitments:** Statutory user grievances and takedown notices received at \`nullminds@outlook.com\` are acknowledged within **24 hours** and adjudicated or acted upon within **15 calendar days** (or within **72 hours** for urgent security, explicit illegality, or court-ordered compliance matters), with reasonable extensions communicated transparently where technical or legal verification requires additional review.

> **Important Attribution:** Mint Market is not affiliated with Solana Labs, the Solana Foundation, Metaplex Foundation, Phantom, Firebase, or Cloudflare. All third-party infrastructure providers operate under their respective independent terms.`,
  },
  {
    id: 'terms-of-service',
    number: '04',
    group: 'Core Legal Policies',
    title: 'Terms of Service',
    shortLabel: 'Terms of Service',
    subtitle:
      'Main binding contract governing access to Mint Market, non-custodial wallet responsibilities, fixed-price 1-of-1 sales, fee splits, intellectual property boundaries, and Udaipur arbitration.',
    updatedLabel: 'Effective December 2026',
    readTimeLabel: '10 min read',
    markdownSource: `## Article 1 · Acceptance & Parent-Entity Scope

These Terms of Service ("**Terms**") form a legally binding contract between you ("**User**," "**Creator**," "**Collector**," or "**you**") and **[Nullminds](https://nullminds.me)**, founded and operated by Gurutva Murdia in Udaipur, Rajasthan, India ("**Nullminds**," "**we**," "**us**," or "**our**"), governing your access to and use of **Mint Market**—including the marketplace storefront, Mint Machine creation suite, Portfolio dashboard, provenance metadata endpoints, and related documentation (collectively, the "**Platform**").

By browsing the Platform, creating or signing in to an account, connecting a Solana wallet, uploading artwork, publishing a listing, executing a Direct Self Mint, or purchasing a 1-of-1 edition, you confirm that you have read, understood, and agreed to be bound by these Terms as well as our [Privacy & Cookie Policy](doc:privacy-cookies), [Content, IP & DMCA Policy](doc:content-ip-policy), and [Royalties & Risk Disclosures](doc:royalties-risk-disclosures). If you do not agree to every provision herein, you must cease using the Platform immediately.

---

## Article 2 · Eligibility & Geographic Restrictions

1. **Age of Majority:** You must be at least **18 years of age** (or the higher age of legal contractual majority in your jurisdiction) and possess full legal capacity under the **Indian Contract Act, 1872** and applicable local law to enter into binding contracts.
2. **Authority for Entities:** If you access Mint Market on behalf of a company, collective, or studio, you represent that you are duly authorized to bind that entity to these Terms.
3. **Restricted & Sanctioned Territories:** You may not access or transact on Mint Market if you are located in, ordinarily resident in, or organized under the laws of any jurisdiction subject to comprehensive trade sanctions or embargoes imposed by India, the United Nations Security Council, the United States (OFAC), the European Union, or the United Kingdom, or if you appear on any governmental sanctions or restricted-party list.
4. **Compliance Responsibility:** You are solely responsible for confirming that holding digital collectibles and transacting in native SOL on Solana Mainnet-Beta is lawful under the laws of your residence.

---

## Article 3 · Non-Custodial Platform Role

> **Non-Custodial Facilitator Notice:** Mint Market is a non-custodial software interface and publication ledger. We never take custody, possession, or control of user private keys, wallet recovery phrases, SOL funds, or minted NFTs.

- **No Escrow or Brokerage:** Mint Market does not operate custodial user balances, escrow vaults holding buyer funds, automated order-matching books, or margin/credit facilities. Every purchase occurs strictly peer-to-wallet via an atomic Solana transaction signed directly by the buyer's external wallet.
- **No Asset Guarantee or Valuation:** We do not endorse, underwrite, appraise, insure, or guarantee the artistic authenticity, market liquidity, floor value, or legal title of any listed artwork beyond enforcing technical checks (media format, dimension thresholds, and SHA-256 duplicate prevention).
- **External Wallet Autonomy:** Compatible wallets (including Phantom, Solflare, and hardware signers) are third-party tools outside Nullminds' control. Safeguarding seed phrases, hardware devices, and transaction approvals is exclusively your responsibility.

---

## Article 4 · Accounts, Wallets & Security Duties

- **Authentication Accounts:** Publishing standard marketplace listings in Mint Machine and managing them in Portfolio requires signing in through our supported account authentication flow (email/password or Google sign-in via Firebase Authentication). You agree to provide accurate account details, keep credentials confidential, and notify **[nullminds@outlook.com](mailto:nullminds@outlook.com)** immediately upon suspecting unauthorized access.
- **Beneficiary Wallet Accuracy:** Creators publishing listings must designate a valid, on-curve **Solana Mainnet-Beta public address** as their beneficiary payout destination. Mint Market cannot recover or reroute SOL sent to a mistyped, lost, or compromised beneficiary wallet after settlement confirms.
- **Single-Account Accountability:** You are responsible for all listings, cancellations, and actions submitted under your authenticated account or wallet signature.

---

## Article 5 · Fixed-Price Listing, Purchasing & Cancellation Rules

Mint Market enforces clear, predictable transaction mechanics tailored strictly to fixed-price 1-of-1 editions:

1. **No Bidding or Auctions:** All Mint Market listings execute at a fixed SOL price set by the creator (\`>= 1.00 SOL\`). Mint Market does not support English auctions, Dutch auctions, timed bids, or off-market escrow offers.
2. **Lazy Listing Vouchers:** Standard marketplace listings use signed off-chain vouchers valid for **30 days** from creation, capped strictly at \`1 of 1\` supply and \`0%\` enforced royalty. No Metaplex Core token exists on-chain until a buyer settles the purchase.
3. **Atomic Checkout & Locking:** When a collector initiates checkout, Mint Market places a temporary concurrency lock on that listing so competing buyers do not submit conflicting transactions simultaneously. Purchases execute only when the collector approves the compiled transaction in their Solana wallet and Solana Mainnet-Beta confirms finality.
4. **Direct Self Mint:** Creators choosing Direct Self Mint in Mint Machine pay an absolute fee of \`0.025 SOL\` to mint an unfrozen 1-of-1 Core edition straight to their own wallet without creating a marketplace listing.
5. **Cancellation of Unsold Listings:** Creators may cancel any unsold listing inside Portfolio at any time before an atomic purchase commits on-chain. Cancellation voids the listing voucher immediately and purges staged pre-mint storage objects.

---

## Article 6 · Fees, Network Costs & Taxes

By listing, minting, or collecting on Mint Market, you irrevocably authorize the programmatic fee allocations executed on-chain:

- **Marketplace Purchases:** The fixed listing price splits atomically inside the single Solana transaction—**\`91.9%\`** directly to the creator's beneficiary address and **\`8.1%\`** (\`810 bps\`) directly to the Mint Market treasury (\`98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa\`). The collector additionally pays Solana validator base fees, dynamic priority fees, Metaplex Core account rent/creation costs, and uniqueness marker rent.
- **Direct Self Mint:** The creator pays an absolute fee of **\`0.025 SOL\`** to mint the 1-of-1 edition directly to their connected wallet.
- **Taxation Responsibility:** All fees are exclusive of any personal income tax, capital gains tax, Virtual Digital Asset (VDA) tax, TDS (including under Sections 115BBH or 194S of the Indian Income-tax Act, 1961), VAT, GST, or sales taxes applicable in your jurisdiction. You are solely responsible for reporting and remitting any taxes owed on your sales or acquisitions.

---

## Article 7 · Intellectual Property & Collector License

- **Ownership of Token vs. Underlying Copyright:** Purchasing a 1-of-1 edition transfers cryptographic ownership and control of that specific Metaplex Core asset on Solana. Unless the creator expressly transfers copyright in a separate written agreement, **all underlying copyrights, trademarks, and moral rights remain strictly with the original creator**.
- **Collector's Permitted Rights:** Upon valid settlement, the rightful token holder receives a worldwide, non-exclusive, non-sublicensable license (transferable only together with lawful transfer of the underlying 1-of-1 token) to hold, view, display the artwork in personal wallets, digital galleries, or non-commercial social profiles, and resell or transfer the token itself.
- **Prohibited Commercial Exploitation:** Collectors may not mint derivative copies of the artwork, register trademarks over it, sell commercial merchandise without the creator's written consent, or claim authorship.
- **License Granted to Nullminds:** Creators grant Nullminds and Mint Market a non-exclusive, worldwide, royalty-free technical license to host, compress, serve, cache, display, and archive submitted artwork metadata solely to operate and showcase the Platform.

---

## Article 8 · Prohibited Conduct & Integrity Rules

You agree strictly NOT to use Mint Market to:

1. Upload, list, or mint works that infringe copyright, trademark, privacy, or publicity rights, or depict unlawful, exploitative, hateful, harassing, or malicious content as detailed in our [Content, IP & DMCA Policy](doc:content-ip-policy).
2. Embed executable scripts, tracking beacons, or malicious payloads inside \`SVG\` uploads or metadata URIs.
3. Engage in **wash trading**, artificial price inflation, deceptive self-dealing between controlled wallets, front-running, or falsified provenance claims.
4. Circumvent Mint Market's \`1.00 SOL\` price floor, \`1-of-1\` uniqueness SHA-256 fingerprint checks, checkout locks, or co-signer instruction integrity validations.
5. Launch denial-of-service floods, scrape private endpoints, probe RPC proxies outside normal wallet flows, or reverse-engineer server signing secrets.

---

## Article 9 · Blockchain Irreversibility & Warranties Disclaimer

**ALL CONFIRMED SOLANA TRANSACTIONS ARE IRREVERSIBLE AND FINAL.** Mint Market cannot reverse completed blockchain transfers, restore lost wallets, recall minted Core tokens, or issue SOL refunds once a transaction achieves confirmation on Solana Mainnet-Beta—even in cases of wallet compromise, user address error, or secondary-market price fluctuation.

THE PLATFORM IS PROVIDED ON AN "**AS IS**" AND "**AS AVAILABLE**" BASIS WITHOUT WARRANTIES OF ANY KIND, WHETHER EXPRESS, IMPLIED, OR STATUTORY, INCLUDING IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, TITLE, NON-INFRINGEMENT, OR CONTINUOUS UPTIME.

---

## Article 10 · Limitation of Liability & Indemnification

- **Liability Exclusion:** To the maximum extent permitted by Indian and applicable mandatory law, neither Nullminds, Gurutva Murdia, nor any contributors or service providers shall be liable for any indirect, incidental, special, consequential, exemplary, or punitive damages—including loss of profits, lost digital assets, wallet compromises, RPC interruptions, or network forks—even if advised of the possibility of such damages.
- **Liability Cap:** In all circumstances where liability cannot lawfully be excluded, Nullminds' aggregate cumulative liability arising out of or relating to Mint Market shall not exceed the **greater of (a) the total platform fees actually received by Nullminds from your transactions during the three (3) months preceding the claim, or (b) INR 5,000 (Five Thousand Indian Rupees)**.
- **Indemnification:** You agree to defend, indemnify, and hold harmless Nullminds and its founder against any third-party claims, damages, statutory penalties, copyright demands, or reasonable legal costs arising from artworks you upload, listings you publish, breaches of these Terms, or violations of law.

---

## Article 11 · Governing Law, Udaipur Arbitration & Class-Action Waiver

1. **Governing Law:** These Terms and any non-contractual obligations arising from them are governed by the laws of the **Republic of India**.
2. **Informal Resolution First:** Before initiating formal proceedings, you agree to email a written dispute notice to **[nullminds@outlook.com](mailto:nullminds@outlook.com)** and permit thirty (30) days for good-faith resolution.
3. **Binding Individual Arbitration in Udaipur, Rajasthan:** Any unresolved dispute, controversy, or claim arising out of or relating to Mint Market or these Terms shall be finally settled by binding arbitration under the **Arbitration and Conciliation Act, 1996** (as amended) by a sole arbitrator. The **juridical seat and venue of arbitration shall be Udaipur, Rajasthan, India**, and proceedings shall be conducted in English.
4. **Exclusive Residual Jurisdiction:** For matters legally exempt from arbitration or interim court applications, the competent courts of **Udaipur, Rajasthan, India** shall hold exclusive jurisdiction.
5. **Class-Action Waiver:** To the fullest extent permitted by applicable law, all claims must be brought solely in an individual capacity and never as a plaintiff or class member in any purported class, consolidated, or representative proceeding.

---

## Article 12 · Suspension, Removal & Amendments

Nullminds reserves the right, at its sole discretion and without prior liability, to delist any artwork, void unminted vouchers, restrict API access, or suspend authenticated accounts that violate these Terms, infringe third-party rights, or pose security/sanctions risks. We may update these Terms periodically by updating the effective date on this page; continued use of Mint Market after publication constitutes acceptance of the revised Terms.`,
  },
  {
    id: 'privacy-cookies',
    number: '05',
    group: 'Core Legal Policies',
    title: 'Privacy & Cookie Policy',
    shortLabel: 'Privacy & Cookies',
    subtitle:
      'How Nullminds collects, processes, protects, and deletes personal data under India’s DPDP Act 2023, EU GDPR, and California CCPA/CPRA, plus browser storage disclosures.',
    updatedLabel: 'Effective December 2026',
    readTimeLabel: '8 min read',
    markdownSource: `## Data Fiduciary Identity & Scope

This Privacy & Cookie Policy explains how **[Nullminds](https://nullminds.me)** (founded by Gurutva Murdia, Udaipur, Rajasthan, India) handles personal and technical data across **Mint Market**. We design Mint Market around strict data minimization: visitors can browse the entire marketplace and inspect artworks without registering an account, and creators using Direct Self Mint only interact via their chosen Solana public wallet key.

For purposes of India's **Digital Personal Data Protection Act, 2023 (DPDP Act)**, the **EU/UK General Data Protection Regulation (GDPR)**, and the **California Consumer Privacy Act / CPRA**, Nullminds acts as the **Data Fiduciary / Data Controller** for off-chain personal records processed by Mint Market, reachable at **[nullminds@outlook.com](mailto:nullminds@outlook.com)**.

---

## Categories of Information Collected

| Data Category | Specific Examples | Collection Trigger | Legal Basis & Purpose |
| --- | --- | --- | --- |
| **Account Identity** | Firebase UID, email address, display name, OAuth profile name | Signing in to list works or manage Portfolio | Contract performance & creator authentication |
| **Wallet & Signatures** | Public Solana wallet address, optional SIWS verification signature, payout address | Connecting wallet, buying, self-minting, or listing | Transaction assembly & ownership attribution |
| **Artwork & Metadata** | Uploaded \`PNG\`/\`JPG\`/\`SVG\` media, title, description, traits, SHA-256 content digest | Creating in Mint Machine | Platform publication & 1-of-1 duplicate prevention |
| **Transaction Logs** | Settlement timestamps, listing IDs, asset addresses, Solana transaction signatures | Listing, checkout locking, sale, or cancellation | Double-spend prevention, Portfolio history & auditability |
| **Technical Security Logs** | IP headers, HTTP method, RPC call whitelist validation, error diagnostics | Automated web & API requests | Security rate-limiting, abuse prevention & uptime |

> **What We Never Collect:** Mint Market never accesses, asks for, transmits, or stores wallet seed phrases, private keys, credit/debit card numbers, bank account numbers, or government identity / KYC documents during standard platform operations.

---

## How We Use & Share Information

We process collected information strictly to deliver Mint Market's core functionality:
- Authenticating creator accounts, attributing Portfolio listings, and honoring creator cancellation requests.
- Validating image files, sanitizing vector SVGs, enforcing the \`1-of-1\` uniqueness lock, and assembling atomic Solana transactions.
- Preventing concurrent checkout race conditions, verifying Mainnet-Beta transaction finality, and purging temporary staging files.
- Responding to creator support requests, copyright/DMCA notices, sanctions compliance screenings, and Indian statutory inquiries.

**We do not sell, rent, or trade your personal data to advertisers, data brokers, or marketing networks.**

### Essential Third-Party Sub-Processors

Mint Market relies on select infrastructure providers strictly necessary to run authentication, media storage, and Solana blockchain connectivity:

1. **Google Firebase (Authentication & Firestore):** Manages email/password and Google OAuth sign-ins alongside off-chain listing status and transaction history ledgers.
2. **Cloudflare (R2 Storage & Edge Routing):** Hosts compressed pre-mint artwork staging objects prior to settlement or cancellation, and serves archived provenance assets.
3. **Solana Mainnet-Beta & Helius RPC Nodes:** Broadcasts user-signed transactions, fetches live account balances, and estimates validator priority fees.

---

## Public & Immutable Blockchain Notice

Users must understand the fundamental boundary between off-chain database records and public blockchains:

- When you purchase an edition or complete a Direct Self Mint, your **Solana wallet public key**, transaction signature, fee split, asset address, and permanent provenance metadata are written permanently to the **Solana Mainnet-Beta** public ledger.
- Public blockchain records are replicated worldwide by independent validator nodes and **cannot be edited, hidden, or erased by Nullminds**. Exercising privacy erasure rights removes off-chain account identifiers stored in our systems, but cannot alter immutable on-chain history.

---

## Retention & Automatic Staging Purge

- **Pre-Mint Staging Assets:** Compressed artwork and metadata staging files held in Cloudflare R2 during an active listing are **automatically purged** once a listing settles on-chain (\`purged_sold\`) or is cancelled by its creator (\`purged_cancelled\`).
- **Creator Account Records:** Retained while your account remains active so Portfolio records, payout histories, and cancellation logs remain available; deleted or anonymized upon verified erasure request unless retention is required by Indian tax, intermediary, or legal preservation mandates.
- **Security & Error Telemetry:** Transient request logs are retained only for short operational windows necessary for abuse prevention and debugging.

---

## Cookies & Browser Storage Policy

Mint Market does **not** use third-party advertising cookies, behavioral tracking pixels, social retargeting beacons, or cross-site ad profiling. Browser storage is restricted strictly to essential functional mechanisms:

- **Authentication Session Persistence:** Firebase Authentication uses browser storage / IndexedDB tokens strictly to keep you signed in across page reloads when managing listings or Portfolio.
- **Wallet Adapter State:** Solana Wallet Adapter saves your most recently selected wallet provider preference locally so you do not have to re-select it manually on every visit.
- **Interface State:** Essential client state enabling smooth navigation without external surveillance.

You can clear cookies or browser storage at any time via your browser settings, though clearing authentication or wallet storage will sign you out of active sessions.

---

## Your Privacy Rights (India DPDP, GDPR & CCPA)

Depending on your jurisdiction, you hold the following statutory rights over off-chain personal data controlled by Nullminds:

- **Right to Access & Confirmation:** Request a summary of personal data held under your account or email address and how it is processed.
- **Right to Correction & Updating:** Correct inaccurate creator profile details or email records.
- **Right to Erasure ("Right to be Forgotten"):** Request deletion of your Firebase authentication profile and off-chain personal identifiers (subject to immutable blockchain ledger limits and mandatory legal retention obligations).
- **Right to Withdraw Consent & Grievance Redressal (India DPDP Act):** Withdraw consent for account-based processing at any time by discontinuing use and requesting account deletion, or escalate unresolved data concerns to our Grievance Officer at **[nullminds@outlook.com](mailto:nullminds@outlook.com)**.
- **EU/UK GDPR Rights:** Right to data portability, processing restriction, objection based on legitimate interests, and lodging a complaint with your local supervisory authority.
- **California (CCPA/CPRA) Confirmation:** Nullminds does not "sell" or "share" personal information for cross-context behavioral advertising and will never discriminate against any user exercising privacy rights.

To submit a verified privacy request, email **[nullminds@outlook.com](mailto:nullminds@outlook.com)** from your registered email address with the subject line \`Privacy Request — Mint Market\`.`,
  },
  {
    id: 'content-ip-policy',
    number: '06',
    group: 'Core Legal Policies',
    title: 'Content, IP & DMCA Policy',
    shortLabel: 'Content & IP',
    subtitle:
      'Acceptable use guidelines, prohibited media & conduct, creator copyright warranties, collector license scope, and India Copyright Act / DMCA takedown procedures.',
    updatedLabel: 'Effective December 2026',
    readTimeLabel: '8 min read',
    markdownSource: `## Community Guidelines & Acceptable Use

Mint Market exists to showcase original, high-craft 1-of-1 digital works across ten artistic mediums. Every user uploading files, crafting edition descriptions, or submitting metadata must comply with these content and integrity rules:

### Strictly Prohibited Content
1. **Illegal & Exploitative Material:** Child sexual abuse material (CSAM) or sexualized depictions of minors, non-consensual intimate imagery, promotion of human trafficking, terrorism, self-harm, or unlawful violence.
2. **Hate Speech & Harassment:** Content attacking, dehumanizing, or inciting hatred or violence against individuals or groups on the basis of race, caste, religion, ethnicity, gender, sexual orientation, disability, or national origin, as well as targeted doxxing or threats.
3. **Copyright, Trademark & Publicity Infringement:** Artworks, photographs, 3D renders, pixel sprites, or metadata copied or scraped from other artists, brands, studios, or games without verifiable license or authorization.
4. **Impersonation & Counterfeit Collections:** Misleading names, symbols, external links, or artist attributions crafted to impersonate another creator, brand, or collection.
5. **Executable Payloads & Unsafe Files:** Embedded JavaScript, \`<script>\` tags, \`foreignObject\` HTML injections, external tracking beacons, or obfuscated payloads hidden inside SVG files.
6. **Financial Promises & Prohibited Schemes:** Listing descriptions promising guaranteed financial appreciation, dividends, passive yield, lottery payouts, or fractional investment returns.

### Media Quality & Technical Baselines
- Accepted formats are strictly verified **\`PNG\`**, **\`JPG/JPEG\`**, and sanitized **\`SVG\`** files not exceeding **\`2.00 MB\`**.
- Raster works (\`PNG\`/\`JPG\`) must measure at least **\`720px\`** along their shortest edge to preserve collector exhibition quality.
- Every uploaded media file is cryptographically hashed (\`SHA-256\`); identical files matching an active listing or an already minted 1-of-1 edition are blocked automatically.

---

## Intellectual Property Boundaries

### What Creators Retain
Uploading or minting a 1-of-1 edition on Mint Market **never transfers your underlying copyright** to Nullminds or to the collector unless you execute a separate, explicit written assignment outside the Platform. Creators retain full copyright, authorship credit, and commercial licensing rights over their underlying artwork, subject only to:
- Warranting that the work is original and free of infringing third-party material; and
- Granting Nullminds a limited, non-exclusive license to store, compress, display, and serve the artwork and metadata to operate Mint Market and preserve provenance links.

### What Collectors Receive
Owning a Mint Market 1-of-1 token grants the verifiable on-chain asset plus a personal, worldwide, non-exclusive display license (which travels automatically with the token upon resale):
- **Permitted:** Holding the token in any Solana wallet, displaying the artwork on personal galleries, portfolio pages, social profiles, and third-party NFT viewers, and transferring or reselling the unfrozen token on secondary markets.
- **Not Included Unless Granted Separately:** Commercial mass reproduction, merchandising, film/game adaptation rights, creating additional competing NFT editions of the same artwork, or modifying the work into commercial brand logos.

---

## Copyright Infringement, India Copyright Act & DMCA Procedure

Nullminds respects the intellectual property rights of artists globally and enforces notice-and-takedown procedures aligned with the **Copyright Act, 1957 (India)**, the **IT (Intermediary Guidelines) Rules, 2021**, and the **U.S. Digital Millennium Copyright Act (17 U.S.C. § 512)**.

### Filing a Takedown Notice
If you believe a listing on Mint Market infringes your copyright, email a written notice to **[nullminds@outlook.com](mailto:nullminds@outlook.com)** with the subject \`IP / DMCA Takedown Notice\` containing all of the following:

1. Your full legal name, postal address, telephone number, and email address (plus organization/authority if acting as an agent).
2. Clear identification of the original copyrighted work claimed to have been infringed (with proof of prior authorship or registration URL).
3. The exact Mint Market listing URL, edition code (e.g., \`MM-001\`), listing UUID, or metadata link identifying the allegedly infringing listing.
4. A signed statement that you hold a good-faith belief that the disputed use is not authorized by the copyright owner, its agent, or the law.
5. A statement under penalty of perjury that the information in your notice is accurate and that you are the copyright owner or authorized to act on the owner's behalf.

### Counter-Notice & Restorations
If your unminted listing was removed due to a takedown notice and you believe the claim rests on mistake or misidentification, you may submit a written counter-notice to **[nullminds@outlook.com](mailto:nullminds@outlook.com)** specifying the removed listing ID, factual basis of your ownership or license, consent to Indian jurisdiction in Udaipur, Rajasthan, and your physical/electronic signature.

### Repeat-Infringer Policy & Blockchain Scope
- **Zero-Tolerance Repeat Infringers:** Accounts associated with repeated valid infringement notices are permanently suspended from Mint Market.
- **Marketplace Visibility vs. On-Chain Immutability:** Upon verifying a takedown request, Mint Market promptly removes active marketplace visibility, voids unminted lazy vouchers, and purges staging objects hosted on our infrastructure. If a token was already minted on Solana Mainnet-Beta prior to the notice, Nullminds can remove Platform display and archival indexing where legally required, but cannot delete immutable asset entries recorded on the decentralized Solana blockchain itself.`,
  },
  {
    id: 'royalties-risk-disclosures',
    number: '07',
    group: 'Core Legal Policies',
    title: 'Royalties & Risk Disclosures',
    shortLabel: 'Royalties & Risk',
    subtitle:
      'Mint Market’s 0% creator royalty architecture, full unfrozen asset freedom, and mandatory financial, technical, custody, and regulatory risk warnings.',
    updatedLabel: 'Effective December 2026',
    readTimeLabel: '7 min read',
    markdownSource: `## Royalty Policy (0% Protocol Royalty)

Mint Market explicitly sets enforced creator royalties to **\`0%\` (\`royaltyBps = 0\`)** across every 1-of-1 Metaplex Core edition minted through the marketplace or via Direct Self Mint.

### How Our 0% Royalty Model Works
- **Creator Revenue Concentrates on Primary Sale:** Creators receive **\`91.9%\`** of the listed SOL price directly upon primary purchase, without ongoing royalty collection friction or transfer restrictions.
- **Unfrozen Asset Freedom:** We intentionally omit \`FreezeDelegate\`, \`TransferDelegate\`, and punitive on-chain royalty lockouts. Collectors can hold, gift, move between hardware and software wallets, or trade their Mint Market 1-of-1 editions across external Solana venues with zero protocol transfer penalty.
- **Immutable Metadata Guarantee:** Because metadata is locked via Metaplex Core \`ImmutableMetadata\`, neither Mint Market nor any creator can silently alter a token's \`0%\` royalty parameter or artwork provenance after settlement confirms.
- **Third-Party Secondary Venues:** Mint Market does not operate a secondary-sale order book for previously minted tokens. Any external marketplace where a collector chooses to resell a Mint Market edition applies its own fee or optional creator-tip interface independently.

---

## Risk Disclosures & Legal Disclaimer

Digital collectibles and blockchain transactions carry substantial technical, financial, and legal risks. Before connecting a wallet, publishing listings, or spending SOL on Mint Market, carefully review and accept every risk disclosed below.

### 1. Extreme Price Volatility & Illiquidity
The market valuation of 1-of-1 digital art is highly subjective, speculative, and volatile. There is no guarantee that any artwork purchased on Mint Market will retain value, appreciate, or find a willing secondary buyer at any price. You should acquire artworks strictly for artistic appreciation and collecting—never as a financial asset.

### 2. Irreversible Transactions & Zero Refunds
Once a Solana wallet signs an atomic purchase or Direct Self Mint and the network confirms the transaction, **all transfers are final and irreversible**. Unlike credit cards or bank wires, blockchain transfers cannot be reversed, cancelled, or charged back due to buyer's remorse, price changes, or sending to an unintended wallet address.

### 3. Self-Custody & Private Key Loss Risk
Because Mint Market is strictly non-custodial, losing your wallet seed phrase, hardware device, or private key results in **permanent, unrecoverable loss** of both your SOL and your 1-of-1 NFTs. Nullminds cannot reset wallet passwords, freeze compromised wallets, or restore stolen assets from phishing or malicious third-party approvals.

### 4. Blockchain, Smart Contract & Network Infrastructure Risks
Mint Market relies on third-party decentralized and cloud protocols including **Solana Mainnet-Beta**, **Metaplex Core**, **Helius/Solana RPC nodes**, **Cloudflare R2**, and **Firebase**. Potential failures include:
- Network congestion, elevated priority fees, stalled blockhashes, or validator halts causing pending transactions to expire.
- Undiscovered software defects or breaking protocol upgrades within Metaplex Core, SPL Memo, Solana runtime, or external wallet extensions.
- Edge cache, DNS, or endpoint outages temporarily interrupting gateway resolution for metadata URIs.

### 5. Regulatory & Tax Uncertainty
Laws governing digital art, Non-Fungible Tokens (NFTs), Virtual Digital Assets (VDAs), and cryptographic settlement continue to evolve across the **Republic of India**, the European Union, the United States, and other jurisdictions. Future legislation, tax rulings, or enforcement actions could restrict wallet usage, impose new reporting burdens, or affect the transferability of digital assets.

### 6. No Investment, Legal, or Tax Advice
Nothing displayed on Mint Market—including artwork prices, curator sorting ("Featured"), documentation formulas, or historical activity—constitutes financial, investment, legal, accounting, or tax advice. Consult qualified independent legal or tax counsel in your jurisdiction before transacting.

### 7. Non-Security Collectibles Position
Artworks listed and minted via Mint Market are singular, finished \`1-of-1\` artistic editions. Nullminds does not market, structure, or offer any listing as a security, fractional interest, derivative contract, debenture, deposit, or collective investment scheme promising passive returns.`,
  },
  {
    id: 'regulatory-compliance',
    number: '08',
    group: 'Regulatory & Compliance',
    title: 'Regulatory & Tax Posture',
    shortLabel: 'Regulatory & Tax',
    subtitle:
      'Why Mint Market’s non-custodial, fixed-price, 1-of-1 SOL architecture avoids custodial VASP/money-transmission triggers, aligns with digital collectible standards, and addresses Indian VDA tax rules.',
    updatedLabel: 'Effective December 2026',
    readTimeLabel: '7 min read',
    markdownSource: `## Architecture-Aligned Regulatory Posture

Regulatory obligations for Web3 platforms depend heavily on custody, asset structure, and payment rails. Mint Market is engineered deliberately to maintain a clean, **non-custodial software facilitator** footprint rather than functioning as a financial custodian, broker-dealer, or fiat payment intermediary.

| Regulatory Dimension | Mint Market Operational Reality | Compliance Consequence |
| --- | --- | --- |
| **Asset Custody** | Zero custodial wallets, zero pooled escrow contracts, zero key access. | Operates as non-custodial software infrastructure rather than a custodial asset depository. |
| **Edition Structure** | Strictly \`1-of-1\` (\`supplyCap = 1\`), zero fractionalization, zero yield/staking. | Aligns with non-fungible digital art collectible treatment rather than pooled securities. |
| **Payment & Fiat Rails** | Strictly native SOL peer-to-wallet settlement; zero INR/USD cards or bank rails. | No fiat money transmission, fiat-to-crypto conversion, or stored-value e-wallet issuance. |
| **Pricing & Execution** | Fixed-price primary listings (\`>= 1.00 SOL\`); zero order books or margin trading. | Eliminates multilateral exchange matching and leveraged derivative mechanics. |

---

## Digital Collectibles & Non-Security Principles

Across global frameworks—including U.S. Howey judicial criteria, updated 2025–2026 digital collectible guidance, and the European Union's **Markets in Crypto-Assets Regulation (MiCA)**—genuinely unique, non-fungible digital artworks stand distinct from financial securities when they lack common-enterprise profit pooling:

1. **Unique Non-Fungibility:** Every Mint Market token represents a single \`1-of-1\` artwork (\`supplyCap = 1\`) verified by unique content hash. Mint Market prohibits fractional NFTs, fungible creator tokens, or identical multi-edition series issued as interchangeable investment units.
2. **No Profit Promises or Treasury Buybacks:** Neither Nullminds nor creators using Mint Market may promote artworks based on platform-driven price floors, shared treasury revenue distributions, or algorithmic buyback promises.
3. **Finished Artistic Utility:** Creators publish finished visual art ready for personal collection and display immediately upon minting, rather than selling pre-sale promises for future platform equity.

---

## Sanctions, AML & Abuse Prevention Controls

Even as a non-custodial software interface, Nullminds enforces strict risk-based safeguards against illicit finance and sanctions evasion:

- **Sanctions & Restricted Jurisdictions:** Users located in sanctioned jurisdictions or listed on UN, India, OFAC, EU, or UK sanctions designations are strictly prohibited from accessing Mint Market. We reserve the right to block wallet addresses, IP ranges, or accounts linked to sanctioned entities or flagged illicit exploits.
- **Anti-Wash-Trading & Integrity:** We prohibit artificial self-transfers designed to fabricate trading volume or launder proceeds and retain full authority to suspend accounts and void unminted vouchers showing manipulative or fraudulent behavior.
- **Zero-Escrow Protection:** Because Mint Market never holds user SOL balances or acts as an anonymous mixer, buyers pay creators transparently on a public ledger where every transaction hash, treasury split, and beneficiary address is auditable.

---

## Indian Virtual Digital Asset (VDA) Tax & TDS Context

Because parent entity **[Nullminds](https://nullminds.me)** operates under the jurisdiction of the **Republic of India**, Indian-resident creators and collectors should understand how Indian tax law interacts with non-custodial Solana transactions:

- **Section 115BBH (Income-tax Act, 1961):** Under Indian tax law, gains arising from the transfer of Virtual Digital Assets (including NFTs and native cryptocurrency assets) are generally subject to specific statutory tax treatment as prescribed by the Finance Act frameworks without standard commercial deductions beyond cost of acquisition where applicable.
- **Section 194S (TDS on VDA Transfers):** Indian law imposes Tax Deducted at Source (TDS) reporting thresholds on specified transfers of VDAs above statutory annual aggregate limits.
- **User Responsibility:** Because Mint Market neither takes custody of INR/SOL consideration nor acts as a financial exchange intermediary settling consideration between resident bank accounts, Nullminds does not withhold TDS or file personal tax returns on your behalf. Creators and collectors subject to Indian or foreign tax laws remain **solely responsible** for calculating, deducting where legally triggered, reporting, and remitting all applicable taxes to their tax authorities.

---

## International Alignment (EU MiCA, DSA & Global Standards)

- **EU MiCA & Unique Artworks:** MiCA generally excludes genuinely unique and non-fungible crypto-assets (such as true \`1-of-1\` digital artworks not issued as large fractionalized series). Mint Market's strict \`supplyCap = 1\` enforcement and anti-duplication markers preserve that single-edition distinction.
- **EU Digital Services Act (DSA) Alignment:** Clear reporting pathways via **[nullminds@outlook.com](mailto:nullminds@outlook.com)** allow any rights-holder or user worldwide to report illegal content or copyright infringement for prompt platform delisting review.`,
  },
  {
    id: 'security-governance',
    number: '09',
    group: 'Security & Operations',
    title: 'Security, Integrity & Governance',
    shortLabel: 'Security & Ops',
    subtitle:
      'Transparent overview of the cryptographic signature audits, duplicate-mint locks, SVG/media sanitization, transactional checkout locking, and incident governance protecting Mint Market.',
    updatedLabel: 'Effective December 2026',
    readTimeLabel: '6 min read',
    markdownSource: `## End-to-End Platform Safeguards

Because digital art marketplaces sit at the intersection of user media uploads, off-chain metadata staging, and irreversible blockchain transactions, Mint Market enforces defense-in-depth verification at every step before a wallet signature is ever requested.

---

## 1. Transaction & Signature Verification

- **Ed25519 Listing Integrity:** Every marketplace listing binds the creator's title, unique \`listingId\`, \`1.00 SOL+\` price in lamports, beneficiary payout address, SHA-256 media digest, \`0%\` royalty setting, and 30-day expiry into a canonical payload verified before checkout assembly.
- **Strict Server Co-Signer Auditing:** Prior to adding required platform marker co-signatures, our server inspects every compiled instruction inside the Solana transaction—confirming exact \`91.9%\` creator transfer, exact \`8.1%\` treasury transfer to \`98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa\`, valid Metaplex Core creation, and authorized metadata URI before the user signs.
- **Single-Wallet Confirmation & Simulation:** Every transaction runs a pre-flight Solana Mainnet-Beta simulation so insufficient SOL balances or invalid instructions fail safely off-chain before prompting your wallet.

---

## 2. Anti-Duplication & Checkout Exclusivity

- **Cryptographic Media Fingerprinting (SHA-256):** Every uploaded artwork generates a deterministic SHA-256 content hash checked against active listings, ledger history, and dedicated **Solana Mainnet-Beta Marker accounts**. Once an artwork is claimed or minted, duplicate attempts using that identical file are rejected automatically.
- **Transactional Checkout Locks:** When a collector initiates settlement on an available 1-of-1 listing, Mint Market places an atomic checkout lock (\`settling\` state) to block concurrent double-purchase attempts while the transaction confirms on-chain. Failed or aborted wallet prompts cleanly release the lock back to listed status.

---

## 3. Media Validation & SVG Sanitization

User-uploaded visual assets undergo strict validation both in the browser and on our server before entering storage:

1. **Binary Signature Verification:** Uploaded raster files are inspected at the binary magic-byte header level rather than trusting filename extensions, verifying genuine \`PNG\` or \`JPEG\` payloads with a minimum \`720px\` shortest dimension and \`2.00 MB\` ceiling.
2. **Strict SVG Sanitization & Sandboxing:** Vector \`SVG\` uploads are stripped of \`<script>\`, \`<foreignObject>\`, \`<iframe>\`, \`<object>\`, \`<embed>\`, and inline DOM event handlers (\`onload\`, \`onerror\`, \`onclick\`), and served with strict sandboxed Content-Security-Policy and \`nosniff\` headers so vectors render safely as static graphics.

---

## 4. Storage Lifecycle & Ephemeral Purge

- **Compressed Pre-Mint Staging:** Unsold listing media and metadata are compressed and stored cleanly while active, keeping bandwidth efficient without sacrificing lossless visual clarity.
- **Immutable Post-Sale Archival & Purge:** Once a purchase or Direct Self Mint settles on-chain, the permanent provenance URI is anchored inside the Metaplex Core asset's immutable metadata and SPL Memo pointer, and temporary staging files are automatically purged—leaving zero stale staging bloat for sold or cancelled listings.

---

## 5. Security Reporting & Operational Governance

Responsible security researchers, creators, and collectors who identify a potential vulnerability, spoofed listing, or infrastructure bug are encouraged to contact **[Nullminds](https://nullminds.me)** directly:

- **Security & Vulnerability Contact:** **[nullminds@outlook.com](mailto:nullminds@outlook.com)** (Subject: \`Security Disclosure — Mint Market\`)
- **Coordinated Disclosure Policy:** We review credible security reports promptly, prioritize fixes before public disclosure, and will not pursue legal action against researchers who conduct good-faith testing strictly on their own test accounts without disrupting live users, accessing others' data, or flooding RPC endpoints.
- **Governance Contact:** All operational, legal, and compliance oversight is administered directly by Nullminds under the laws of the **Republic of India**, seated at **Udaipur, Rajasthan**.`,
  },
];
