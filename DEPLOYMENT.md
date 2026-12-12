# Mint Market Commercial Production Deployment Runbook

## 1. Local & Node.js Runtime Credentials (`.env` / `.dev.vars`)
All runtime secrets are stored outside version control in `.env` (loaded automatically by `server.ts` via `dotenv/config`) and `.dev.vars` (loaded by Cloudflare `wrangler pages dev`), both gitignored in `.gitignore`.

Required environment variables:
- `HELIUS_API_KEY`: Server-side Helius Mainnet RPC & DAS API key. Never expose inside `VITE_*` variables; browser traffic routes through `/api/rpc`.
- `SOLANA_RPC_URL`: Primary Solana Mainnet-Beta RPC endpoint (`https://mainnet.helius-rpc.com/?api-key=<HELIUS_API_KEY>`).
- `SOLANA_RPC_FALLBACK_URL`: Secondary failover RPC (`https://solana-mainnet.rpc.extrnode.com`), followed automatically by `https://api.mainnet-beta.solana.com`.
- `HELIUS_WEBHOOK_ID`: Registered Helius Enhanced Webhook ID (`0a5b1bb0-6a78-41a4-9a36-f0346d819801`, non-secret, mirrored in `wrangler.toml`).
- `HELIUS_WEBHOOK_SECRET`: Exact authentication header value configured on the Helius Enhanced Webhook (`Authorization: <HELIUS_WEBHOOK_SECRET>` or `Bearer <HELIUS_WEBHOOK_SECRET>`).
- `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_S3_ENDPOINT`, `CLOUDFLARE_ACCOUNT_ID`, `R2_BUCKET_NAME`: Cloudflare R2 S3-compatible credentials (`mintmarket` bucket).
- `MARKETPLACE_COSIGNER_SECRET`: 32-byte (64-hex-character) CSPRNG seed used to derive deterministic Ed25519 co-signer and native uniqueness marker keypairs. Generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and keep isolated per environment.
- `E2EE_MASTER_SECRET`: Separate 32-byte (64-hex-character) CSPRNG seed for API transport encryption.

---

## 2. Cloudflare Pages Secrets (Production)
Public non-secret bindings (`SITE_ORIGIN`, `CLOUDFLARE_ACCOUNT_ID`, `R2_S3_ENDPOINT`, `R2_BUCKET_NAME`, `SOLANA_RPC_FALLBACK_URL`, `HELIUS_WEBHOOK_ID`, `MINT_MARKET_R2`) live in `wrangler.toml`. Push every private secret before deploying:

```bash
npx wrangler pages secret put HELIUS_API_KEY --project-name=mintmarket
npx wrangler pages secret put SOLANA_RPC_URL --project-name=mintmarket
npx wrangler pages secret put HELIUS_WEBHOOK_SECRET --project-name=mintmarket
npx wrangler pages secret put R2_ACCESS_KEY_ID --project-name=mintmarket
npx wrangler pages secret put R2_SECRET_ACCESS_KEY --project-name=mintmarket
npx wrangler pages secret put MARKETPLACE_COSIGNER_SECRET --project-name=mintmarket
npx wrangler pages secret put E2EE_MASTER_SECRET --project-name=mintmarket
```

Deploy production build:
```bash
npm run pages:deploy
```

---

## 3. Helius Webhook Configuration (`mintmarket.org`)
Enhanced Webhook registered in the Helius Dashboard (`Mainnet`):
- **Webhook ID**: `0a5b1bb0-6a78-41a4-9a36-f0346d819801`
- **Webhook URL**: `https://mintmarket.org/api/webhook/solana` (alias: `https://mintmarket.org/api/webhook`)
- **Readiness / Verification Check (`GET`)**: `https://mintmarket.org/api/webhook/solana`
- **Authentication Header**: `<HELIUS_WEBHOOK_SECRET>` (must match the secret in Cloudflare Pages / `.env`; both raw `Authorization: <secret>` and `Authorization: Bearer <secret>` are accepted using constant-time verification)
- **Account Addresses to Monitor**:
  - Platform Treasury: `98iB5m7uiZgjnSaLSovHS4qyNpzrZdzgCdFLegTNZqWa`
  - Metaplex Core Program: `CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d`
- **Transaction Types**: `ANY` (or `TRANSFER` + `CREATE` / `NFT_MINT`)

---

## 4. Optional Cloudflare D1 SQL Index Provisioning
To enable low-latency SQL catalog indexing in edge functions alongside Firestore & R2:
1. Create the D1 database:
   ```bash
   npx wrangler d1 create mintmarket-db
   ```
2. Apply the schema:
   ```bash
   npx wrangler d1 execute mintmarket-db --remote --file=functions/schema.sql
   ```
3. Uncomment `[[d1_databases]]` in `wrangler.toml` and insert the generated `database_id`.
