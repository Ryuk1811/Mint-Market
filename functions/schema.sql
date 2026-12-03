-- Mint Market Off-Chain Lazy-Mint Ledger (Cloudflare D1)
-- Stores creator-signed off-chain metadata listings prior to atomic on-demand minting.

CREATE TABLE IF NOT EXISTS lazy_listings (
  listing_id TEXT PRIMARY KEY,
  creator_pubkey TEXT NOT NULL,
  name TEXT NOT NULL,
  metadata_uri TEXT NOT NULL,
  metadata_json TEXT NOT NULL,
  price_lamports INTEGER NOT NULL CHECK (price_lamports > 0),
  royalty_bps INTEGER NOT NULL CHECK (royalty_bps >= 0 AND royalty_bps <= 2500),
  collection_address TEXT,
  nonce TEXT NOT NULL,
  expires_at_unix INTEGER NOT NULL,
  creator_signature TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'listed' CHECK (status IN ('listed', 'minted', 'cancelled')),
  minted_asset_address TEXT,
  mint_tx_signature TEXT,
  buyer_pubkey TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  minted_at TEXT,
  UNIQUE (creator_pubkey, nonce)
);

CREATE INDEX IF NOT EXISTS idx_lazy_listings_status_created
  ON lazy_listings (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lazy_listings_creator
  ON lazy_listings (creator_pubkey, status);
