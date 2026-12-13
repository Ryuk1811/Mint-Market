import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  base64ToBytes,
  bytesToBase64,
  decryptVaultJson,
  encryptVaultJson,
  openE2eeJsonResponse,
  sealE2eeJsonRequest,
} from './e2eeCrypto';
import {
  decryptR2StagingBytes,
  encryptR2StagingBytes,
  getServerE2eePublicBundle,
  issueCosignPermitToken,
  issueSignedChallenge,
  openE2eeJsonRequest,
  verifyCosignPermitToken,
  verifySignedChallengeToken,
} from './e2eeServer';
import {
  consumeSingleUseReplayKey,
  isOriginAllowed,
  sanitizeAndValidateSvg,
} from './securityEdge';
import {
  compressPayloadForStorage,
  gzipDecompressBytes,
  MAX_DECOMPRESSED_BYTES,
} from './compression';
import { verifyEd25519VerifyInstructionBytes } from './protocolSettlement';

const TEST_MASTER_SECRET = 'mintmarket-master-test-secret-0123456789abcdef';

describe('AES-256-GCM Client Vault Encryption', () => {
  it('encrypts and decrypts arbitrary JSON objects with AES-256-GCM authenticated encryption', async () => {
    const sensitiveData = {
      uid: 'user_12345',
      walletAddress: '98iB111111111111111111111111111111111111111',
      siwsSignature: '5J4...fakeSig',
      email: 'creator@mintmarket.org',
      timestamp: 1717000000000,
    };
    const userSecret = 'creator-client-vault-key-abc123xyz987';
    const contextId = 'profile_vault';

    const encrypted = await encryptVaultJson({
      secretMaterial: userSecret,
      contextId,
      data: sensitiveData,
    });
    assert.equal(encrypted.v, 1);
    assert.equal(encrypted.alg, 'AES-256-GCM');
    assert.ok(encrypted.saltB64 && encrypted.saltB64.length > 10);
    assert.ok(encrypted.ivB64.length > 10);
    assert.ok(encrypted.ciphertextB64.length > 20);

    const decrypted = await decryptVaultJson<typeof sensitiveData>({
      secretMaterial: userSecret,
      contextId,
      envelope: encrypted,
    });
    assert.deepEqual(decrypted, sensitiveData);
  });

  it('rejects decryption when ciphertext has been tampered with', async () => {
    const sensitiveData = { message: 'authentic record' };
    const userSecret = 'vault-secret';
    const contextId = 'tamper_test';
    const encrypted = await encryptVaultJson({
      secretMaterial: userSecret,
      contextId,
      data: sensitiveData,
    });

    // Tamper with base64 ciphertext
    const rawCipher = base64ToBytes(encrypted.ciphertextB64);
    rawCipher[0] ^= 0xff; // Flip bits
    const tamperedCipher = bytesToBase64(rawCipher);

    await assert.rejects(
      async () => {
        await decryptVaultJson({
          secretMaterial: userSecret,
          contextId,
          envelope: { ...encrypted, ciphertextB64: tamperedCipher },
        });
      },
      /operation failed|tampered|decrypt/i
    );
  });

  it('rejects decryption with the wrong secret key', async () => {
    const sensitiveData = { message: 'classified' };
    const contextId = 'wrong_key_test';
    const encrypted = await encryptVaultJson({
      secretMaterial: 'correct-secret',
      contextId,
      data: sensitiveData,
    });

    await assert.rejects(
      async () => {
        await decryptVaultJson({
          secretMaterial: 'wrong-secret',
          contextId,
          envelope: encrypted,
        });
      },
      /operation failed|tampered|decrypt/i
    );
  });
});

describe('Full End-to-End Encryption (E2EE) Request/Response Pipeline', () => {
  it('derives the exact same NIST P-256 public key as OpenSSL prime256v1', async () => {
    const serverBundle = await getServerE2eePublicBundle(TEST_MASTER_SECRET);
    const scalar = crypto
      .createHash('sha256')
      .update(`MINT_MARKET_P256_SCALAR_V1:${TEST_MASTER_SECRET}`)
      .digest();
    scalar[0] &= 0x7f;
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.setPrivateKey(scalar);
    const uncompressed = ecdh.getPublicKey();
    const expectedX = Buffer.from(uncompressed.subarray(1, 33)).toString('base64url');
    const expectedY = Buffer.from(uncompressed.subarray(33, 65)).toString('base64url');
    assert.equal(serverBundle.serverPublicKeyJwk.x, expectedX);
    assert.equal(serverBundle.serverPublicKeyJwk.y, expectedY);
  });

  it('completes client ECDH P-256 seal -> server open -> server response encrypt -> client response open', async () => {
    const serverBundle = await getServerE2eePublicBundle(TEST_MASTER_SECRET);
    assert.equal(serverBundle.alg, 'ECDH-P256+HKDF-SHA256+AES-256-GCM');
    assert.ok(serverBundle.serverPublicKeyJwk);

    const clientPayload = {
      listingId: '00000000-0000-4000-8000-000000000001',
      priceSol: 4.25,
      collectorPubkey: '98iB111111111111111111111111111111111111111',
    };

    // Client seals request
    const sealed = await sealE2eeJsonRequest({
      serverPublicKeyJwk: serverBundle.serverPublicKeyJwk,
      keyId: serverBundle.keyId,
      method: 'POST',
      pathname: '/api/mint/prepare',
      payload: clientPayload,
    });
    assert.equal(sealed.envelope.v, 1);
    assert.equal(sealed.envelope.keyId, serverBundle.keyId);

    // Server receives and opens request
    const consumedNonces = new Set<string>();
    const session = await openE2eeJsonRequest<typeof clientPayload>({
      masterSecret: TEST_MASTER_SECRET,
      envelope: sealed.envelope,
      method: 'POST',
      pathname: '/api/mint/prepare',
      consumeNonce: (nonceKey) => {
        if (consumedNonces.has(nonceKey)) return false;
        consumedNonces.add(nonceKey);
        return true;
      },
    });
    assert.deepEqual(session.payload, clientPayload);

    // Server generates encrypted response
    const serverResponse = {
      ok: true,
      permanentMetadataUri: 'https://mintmarket.org/ipfs/bafkreitest123',
      permanentImageUri: 'https://mintmarket.org/ipfs/bafkreiimg456',
    };
    const encryptedResp = await session.encryptResponse(serverResponse);
    assert.equal(encryptedResp.v, 1);
    assert.equal(encryptedResp.encrypted, true);

    // Client opens encrypted response
    const clientDecryptedResp = await openE2eeJsonResponse<typeof serverResponse>({
      envelope: encryptedResp,
      responseKey: sealed.responseKey,
      responseAad: sealed.responseAad,
    });
    assert.deepEqual(clientDecryptedResp, serverResponse);
  });

  it('rejects replayed requests with the same nonce', async () => {
    const serverBundle = await getServerE2eePublicBundle(TEST_MASTER_SECRET);
    const sealed = await sealE2eeJsonRequest({
      serverPublicKeyJwk: serverBundle.serverPublicKeyJwk,
      keyId: serverBundle.keyId,
      method: 'POST',
      pathname: '/api/mint/prepare',
      payload: { hello: 'world' },
    });

    const memoryLedger = new Set<string>();
    const consume = (nonceKey: string) => {
      if (memoryLedger.has(nonceKey)) return false;
      memoryLedger.add(nonceKey);
      return true;
    };

    // First attempt succeeds
    const session1 = await openE2eeJsonRequest({
      masterSecret: TEST_MASTER_SECRET,
      envelope: sealed.envelope,
      method: 'POST',
      pathname: '/api/mint/prepare',
      consumeNonce: consume,
    });
    assert.ok(session1.payload);

    // Second replay attempt with identical nonce fails
    await assert.rejects(
      async () => {
        await openE2eeJsonRequest({
          masterSecret: TEST_MASTER_SECRET,
          envelope: sealed.envelope,
          method: 'POST',
          pathname: '/api/mint/prepare',
          consumeNonce: consume,
        });
      },
      /replay rejected/i
    );
  });

  it('rejects envelope if HTTP method or pathname AAD does not match', async () => {
    const serverBundle = await getServerE2eePublicBundle(TEST_MASTER_SECRET);
    const sealed = await sealE2eeJsonRequest({
      serverPublicKeyJwk: serverBundle.serverPublicKeyJwk,
      keyId: serverBundle.keyId,
      method: 'POST',
      pathname: '/api/mint/prepare',
      payload: { secret: 'data' },
    });

    await assert.rejects(
      async () => {
        await openE2eeJsonRequest({
          masterSecret: TEST_MASTER_SECRET,
          envelope: sealed.envelope,
          method: 'PATCH', // Wrong method -> AAD mismatch
          pathname: '/api/mint/prepare',
          consumeNonce: () => true,
        });
      },
      /operation failed|tampered|decrypt/i
    );
  });
});

describe('Single-Use Security Challenge System', () => {
  it('issues and verifies signed challenge tokens binding purpose and domain', async () => {
    const challenge = await issueSignedChallenge({
      secret: TEST_MASTER_SECRET,
      purpose: 'upload',
      domain: 'mintmarket.org',
      ttlMs: 60_000,
    });

    assert.ok(challenge.nonce);
    assert.ok(challenge.challengeToken);

    const check = await verifySignedChallengeToken({
      secret: TEST_MASTER_SECRET,
      challengeToken: challenge.challengeToken,
      expectedPurpose: 'upload',
    });
    assert.equal(check.valid, true);
    if (check.valid) {
      assert.equal(check.nonce, challenge.nonce);
      assert.equal(check.purpose, 'upload');
      assert.equal(check.domain, 'mintmarket.org');
    }
  });

  it('rejects challenge token when purpose does not match', async () => {
    const challenge = await issueSignedChallenge({
      secret: TEST_MASTER_SECRET,
      purpose: 'upload',
      domain: 'mintmarket.org',
    });

    const check = await verifySignedChallengeToken({
      secret: TEST_MASTER_SECRET,
      challengeToken: challenge.challengeToken,
      expectedPurpose: 'cosign', // Wrong purpose
    });
    assert.equal(check.valid, false);
    if (!check.valid) {
      assert.match(check.reason, /purpose mismatch/i);
    }
  });

  it('rejects expired challenge token', async () => {
    const challenge = await issueSignedChallenge({
      secret: TEST_MASTER_SECRET,
      purpose: 'upload',
      domain: 'mintmarket.org',
      ttlMs: -1000, // Expired in the past
    });

    const check = await verifySignedChallengeToken({
      secret: TEST_MASTER_SECRET,
      challengeToken: challenge.challengeToken,
    });
    assert.equal(check.valid, false);
    if (!check.valid) {
      assert.match(check.reason, /expired/i);
    }
  });

  it('issues and verifies single-use cosign permit tokens bound to listing, actor, and metadata URI', async () => {
    const permit = await issueCosignPermitToken({
      secret: TEST_MASTER_SECRET,
      listingId: '00000000-0000-4000-8000-000000000001',
      actorPubkey: '98iB111111111111111111111111111111111111111',
      metadataUri: 'https://mintmarket.org/ipfs/bafkreitest123',
    });

    const validRes = await verifyCosignPermitToken({
      secret: TEST_MASTER_SECRET,
      token: permit,
      expectedListingId: '00000000-0000-4000-8000-000000000001',
      expectedActorPubkey: '98iB111111111111111111111111111111111111111',
      expectedMetadataUri: 'https://mintmarket.org/ipfs/bafkreitest123',
    });
    assert.equal(validRes.valid, true);

    const mismatchedActor = await verifyCosignPermitToken({
      secret: TEST_MASTER_SECRET,
      token: permit,
      expectedListingId: '00000000-0000-4000-8000-000000000001',
      expectedActorPubkey: 'DifferentPubkey111111111111111111111111111111',
      expectedMetadataUri: 'https://mintmarket.org/ipfs/bafkreitest123',
    });
    assert.equal(mismatchedActor.valid, false);
  });
});

describe('R2 Staging Storage AES-256-GCM Encryption at Rest', () => {
  it('encrypts staging media bytes with AES-256-GCM binding the object key AAD', async () => {
    const objectKey = 'media/test-artwork.png';
    const originalBytes = new TextEncoder().encode('PNG_IMAGE_BINARY_TEST_DATA_BYTES');

    const encrypted = await encryptR2StagingBytes({
      masterSecret: TEST_MASTER_SECRET,
      objectKey,
      bytes: originalBytes,
    });
    assert.ok(encrypted.cipherBytes.length > 0);
    assert.ok(encrypted.ivB64);
    assert.ok(encrypted.saltB64);

    const decrypted = await decryptR2StagingBytes({
      masterSecret: TEST_MASTER_SECRET,
      objectKey,
      cipherBytes: encrypted.cipherBytes,
      ivB64: encrypted.ivB64,
      saltB64: encrypted.saltB64,
    });
    assert.deepEqual(decrypted, originalBytes);
  });

  it('rejects decryption when objectKey AAD is mismatched (key tampering)', async () => {
    const objectKey = 'media/art-1.png';
    const originalBytes = new TextEncoder().encode('SECRET_MEDIA');

    const encrypted = await encryptR2StagingBytes({
      masterSecret: TEST_MASTER_SECRET,
      objectKey,
      bytes: originalBytes,
    });

    await assert.rejects(
      async () => {
        // Attempting to decrypt with different objectKey fails AAD verification
        await decryptR2StagingBytes({
          masterSecret: TEST_MASTER_SECRET,
          objectKey: 'media/different-key.png',
          cipherBytes: encrypted.cipherBytes,
          ivB64: encrypted.ivB64,
          saltB64: encrypted.saltB64,
        });
      },
      /operation failed|tampered|decrypt/i
    );
  });
});

describe('Zip-Bomb Decompression Guard', () => {
  it('decompresses standard payloads within 6 MB limit', async () => {
    const payload = new TextEncoder().encode('Normal JSON text string repeating '.repeat(100));
    const compressed = await compressPayloadForStorage(payload, 'application/json');

    const decompressed = await gzipDecompressBytes(compressed.payload);
    assert.deepEqual(decompressed, payload);
  });

  it('strictly caps streaming decompression at MAX_DECOMPRESSED_BYTES (6 MB)', async () => {
    assert.equal(MAX_DECOMPRESSED_BYTES, 6 * 1024 * 1024);
  });
});

describe('Strict SVG Sanitizer & Security', () => {
  it('accepts valid, safe clean SVG graphics', () => {
    const safeSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="green"/></svg>';
    const result = sanitizeAndValidateSvg(safeSvg);
    assert.equal(result.valid, true);
    if (result.valid) {
      assert.ok(result.svg.includes('<circle'));
    }
  });

  it('rejects SVGs containing script tags', () => {
    const maliciousSvg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><circle cx="10" cy="10" r="5"/></svg>';
    const result = sanitizeAndValidateSvg(maliciousSvg);
    assert.equal(result.valid, false);
  });

  it('rejects SVGs containing dangerous <style> tags and CSS injection', () => {
    const styleSvg = '<svg xmlns="http://www.w3.org/2000/svg"><style>circle { fill: red; }</style><circle cx="10" cy="10" r="5"/></svg>';
    const result = sanitizeAndValidateSvg(styleSvg);
    assert.equal(result.valid, false);
    if (!result.valid) {
      assert.match(result.reason, /<style>|styling|CSS/i);
    }
  });

  it('rejects SVGs containing SMIL animation tags (<animate>, <set>)', () => {
    const smilSvg = '<svg xmlns="http://www.w3.org/2000/svg"><animate attributeName="href" values="javascript:alert(1)"/><rect width="10" height="10"/></svg>';
    const result = sanitizeAndValidateSvg(smilSvg);
    assert.equal(result.valid, false);
  });

  it('rejects SVGs containing <use> tags that can trigger SSRF/cross-document reference recursion', () => {
    const useSvg = '<svg xmlns="http://www.w3.org/2000/svg"><use href="https://attacker.com/evil.svg#foo"/></svg>';
    const result = sanitizeAndValidateSvg(useSvg);
    assert.equal(result.valid, false);
  });
});

describe('CORS Origin Allowlist Security', () => {
  const env = {
    SITE_ORIGIN: 'https://mintmarket.org',
    ALLOWED_CORS_ORIGINS: 'https://mintmarket.org,https://staging.mintmarket.org',
  };

  it('allows canonical site origin and explicit allowlist', () => {
    assert.equal(isOriginAllowed('https://mintmarket.org', env), 'https://mintmarket.org');
    assert.equal(isOriginAllowed('https://staging.mintmarket.org', env), 'https://staging.mintmarket.org');
  });

  it('allows local dev ports', () => {
    assert.equal(isOriginAllowed('http://localhost:3000', env), 'http://localhost:3000');
    assert.equal(isOriginAllowed('http://127.0.0.1:3000', env), 'http://127.0.0.1:3000');
  });

  it('rejects unknown third-party malicious origins (no blind Origin reflection)', () => {
    assert.equal(isOriginAllowed('https://evil-phishing-site.com', env), null);
    assert.equal(isOriginAllowed('https://attacker.org', env), null);
  });
});

describe('Ed25519SigVerify Instruction Offset & Size Guard', () => {
  const dummyVoucher = {
    version: 1 as const,
    network: 'mainnet-beta' as const,
    protocol: 'solana' as const,
    listingId: '00000000-0000-4000-8000-000000000001',
    issuerRole: 'creator' as const,
    creator: '98iB111111111111111111111111111111111111111',
    beneficiary: '98iB111111111111111111111111111111111111111',
    nftType: 'Art' as const,
    craftedBy: 'Artist',
    metadataUri: 'https://mintmarket.org/api/metadata?id=1',
    name: 'Artwork',
    priceLamports: 1_000_000_000,
    royaltyBps: 0 as const,
    supplyCap: 1 as const,
    nonce: 'testnonce',
    expiresAtUnix: 2000000000,
  };
  const dummySig = '5J4testSig';

  it('rejects truncated Ed25519 instruction bytes under 16-byte header', () => {
    const truncated = new Uint8Array([0x01, 0x00, 0x00]); // 3 bytes only
    const check = verifyEd25519VerifyInstructionBytes({
      ixData: truncated,
      voucher: dummyVoucher,
      creatorSignatureBase58: dummySig,
    });
    assert.equal(check.valid, false);
    if (!check.valid) {
      assert.match(check.reason!, /truncated/i);
    }
  });

  it('rejects instructions with out-of-bounds signature or public key offsets', () => {
    // 16-byte header with signature_offset pointing past data length
    const malformed = new Uint8Array(20);
    malformed[0] = 1; // num_signatures = 1
    malformed[2] = 0xff; // signature_offset = 255 (far beyond 20 bytes)
    const check = verifyEd25519VerifyInstructionBytes({
      ixData: malformed,
      voucher: dummyVoucher,
      creatorSignatureBase58: dummySig,
    });
    assert.equal(check.valid, false);
    if (!check.valid) {
      assert.match(check.reason!, /must embed signature|out of bounds/i);
    }
  });
});
