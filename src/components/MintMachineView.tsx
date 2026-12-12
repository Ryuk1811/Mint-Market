import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { TextArea, TextField } from '@adobe/react-spectrum';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Hammer,
  Image as ImageIcon,
  Plus,
  Trash2,
  Upload,
  UploadCloud,
  Wallet,
  X,
} from 'lucide-react';
import bs58 from 'bs58';
import {
  buildCompactMetadataUri,
  buildStandardMetadataPayload,
  executeCreatorSelfMint,
} from '../lib/atomicBuyAndMint';
import { sha256Hex, stripNonEssentialMetadata } from '../lib/compression';
import { bytesToBase64 } from '../lib/e2eeCrypto';
import {
  formatAppError,
  validateListingPriceInput,
} from '../lib/errorCodes';
import {
  checkSha256DuplicateInFirestore,
  commitListingSettlement,
  getFirebaseIdToken,
  persistCreatorSelfMint,
  publishAuthOnlyListingToBackend,
} from '../lib/firestoreLedger';
import { fetchServerSecurityChallenge, secureApiJson } from '../lib/secureApiClient';
import { sanitizeAndValidateSvg } from '../lib/securityEdge';
import { ExplorerButtonGroup } from './ExplorerButtonGroup';
import {
  formatBytesCompact,
  validateMediaFileInBrowser,
} from '../lib/mediaValidation';
import { NFT_TYPES, getNftTypeMeta } from '../lib/nftTypes';
import { getDocPath, getMarketListingPath } from '../lib/routes';
import { getListingSlug } from '../lib/slugs';
import {
  clearPersistedStudioDraft,
  deleteDraftMediaFromIdb,
  loadDraftMediaFromIdb,
  loadPersistedAppState,
  saveDraftMediaToIdb,
  savePersistedAppState,
} from '../lib/statePersistence';
import {
  MIN_LISTING_PRICE_SOL,
  SELF_MINT_TOTAL_SOL,
  computeAllInclusiveBuyerPrice,
  isValidSolanaAddress,
} from '../lib/solanaConfig';
import type {
  AtomicEventEntry,
  AtomicEventStage,
  MarketplaceEdition,
  MintStudioConfig,
  NavTabId,
} from '../types/marketplace';
import {
  formatSol,
  resolveMintMachineActionState,
  truncateAddress,
} from '../utils/marketplaceLogic';
import {
  BrandSignature,
  MINT_MARKET_PLATFORM_NAME,
  MINT_MARKET_PUBLIC_LOGO_URL,
} from './BrandIdentity';
import { useSolanaSession } from './SolanaWalletProvider';
import { NativeArtworkFrame } from './NativeArtworkFrame';

interface MintMachineViewProps {
  config: MintStudioConfig;
  onChangeConfig: Dispatch<SetStateAction<MintStudioConfig>>;
  onLazyListed: (edition: MarketplaceEdition) => void;
  onSelfMinted: (
    edition: MarketplaceEdition,
    result: { txSignature: string; assetAddress: string }
  ) => void;
  nextSequenceNumber: number;
  onNavigate: (tab: NavTabId) => void;
  onNavigateUrl?: (url: string) => void;
  onAtomicEvent: (event: AtomicEventEntry) => void;
  isSignedIn: boolean;
  onRequireSignIn: () => void;
}

export function MintMachineView({
  config,
  onChangeConfig,
  onLazyListed,
  onSelfMinted,
  nextSequenceNumber,
  onNavigate,
  onNavigateUrl,
  onAtomicEvent,
  isSignedIn,
  onRequireSignIn,
}: MintMachineViewProps) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { connected, publicKey, signMessage } = wallet;
  const {
    openWalletModal,
    solBalance,
    refreshWalletData,
  } = useSolanaSession();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [optionalOpen, setOptionalOpen] = useState<boolean>(
    () => loadPersistedAppState().uiPrefs.studioOptionalOpen
  );
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [mediaError, setMediaError] = useState('');
  const [priceInput, setPriceInput] = useState<string>(() =>
    Number.isFinite(config.priceSol) && config.priceSol >= MIN_LISTING_PRICE_SOL
      ? config.priceSol.toFixed(2)
      : MIN_LISTING_PRICE_SOL.toFixed(2)
  );
  const [fieldErrors, setFieldErrors] = useState<{
    media?: string;
    name?: string;
    craftedBy?: string;
    sidenote?: string;
    beneficiaryAddress?: string;
    priceSol?: string;
  }>({});
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [liveStageMsg, setLiveStageMsg] = useState('');
  const [mintConfirmation, setMintConfirmation] = useState<{
    message: string;
    mode: 'mintmarket-listing' | 'self-mint';
    listingPath?: string;
    txSignature?: string;
    assetAddress?: string;
  } | null>(null);

  const configRef = useRef(config);
  configRef.current = config;

  useEffect(() => {
    savePersistedAppState({
      uiPrefs: { studioOptionalOpen: optionalOpen },
    });
  }, [optionalOpen]);

  useEffect(() => {
    if (Number.isFinite(config.priceSol) && config.priceSol >= MIN_LISTING_PRICE_SOL) {
      const formatted = config.priceSol.toFixed(2);
      setPriceInput((current) => {
        const num = Number(current);
        return Number.isFinite(num) && Math.abs(num - config.priceSol) < 0.0001 ? current : formatted;
      });
    }
  }, [config.priceSol]);
  const autoFilledBeneficiaryRef = useRef<string | null>(null);
  useEffect(() => {
    const pubkeyStr = publicKey ? publicKey.toBase58() : null;
    if (!pubkeyStr) {
      autoFilledBeneficiaryRef.current = null;
      return;
    }
    if (autoFilledBeneficiaryRef.current !== pubkeyStr) {
      autoFilledBeneficiaryRef.current = pubkeyStr;
      onChangeConfig((prev) =>
        prev.beneficiaryAddress.trim()
          ? prev
          : { ...prev, beneficiaryAddress: pubkeyStr }
      );
    }
  }, [publicKey, onChangeConfig]);

  const activeTypeMeta = useMemo(() => getNftTypeMeta(config.nftType), [config.nftType]);
  const fallbackPreviewUri = useMemo(() => {
    const media = config.uploadedMedia;
    if (!media?.dataBase64) return undefined;
    return `data:${media.mimeType};base64,${media.dataBase64}`;
  }, [config.uploadedMedia]);

  const previewImageUrl = useMemo(() => {
    const media = config.uploadedMedia;
    if (!media) return '';
    if (media.localBlobUrl) return media.localBlobUrl;
    if (media.url && !media.url.startsWith('blob:')) return media.url;
    if (media.dataBase64) return `data:${media.mimeType};base64,${media.dataBase64}`;
    return '';
  }, [config.uploadedMedia]);

  const priceValidation = useMemo(
    () => validateListingPriceInput(priceInput, MIN_LISTING_PRICE_SOL),
    [priceInput]
  );

  const beneficiaryTrimmed = config.beneficiaryAddress.trim();
  const beneficiaryValid = useMemo(
    () => beneficiaryTrimmed.length > 0 && isValidSolanaAddress(beneficiaryTrimmed),
    [beneficiaryTrimmed]
  );

  const machineActionState = useMemo(
    () =>
      resolveMintMachineActionState({
        publishMode: config.publishMode,
        isSignedIn,
        walletConnected: connected,
        solBalance,
        selfMintTotalSol: SELF_MINT_TOTAL_SOL,
        submitting,
        uploadingMedia,
      }),
    [
      config.publishMode,
      isSignedIn,
      connected,
      solBalance,
      submitting,
      uploadingMedia,
    ]
  );

  const handlePriceInputChange = (nextRaw: string) => {
    setPriceInput(nextRaw);
    setActionError('');
    const check = validateListingPriceInput(nextRaw, MIN_LISTING_PRICE_SOL);
    if (!check.valid) {
      setFieldErrors((prev) => ({
        ...prev,
        priceSol: check.errorMessage ?? 'Enter a valid listing price.',
      }));
      return;
    }

    setFieldErrors((prev) => ({ ...prev, priceSol: undefined }));
    if (typeof check.numericValue === 'number') {
      const numericPrice = check.numericValue;
      onChangeConfig((prev) => ({
        ...prev,
        priceSol: numericPrice,
      }));
    }
  };

  const handleRemoveSelectedMedia = () => {
    setMediaError('');
    setFieldErrors((prev) => ({ ...prev, media: undefined }));
    const currentMedia = configRef.current.uploadedMedia;
    if (currentMedia?.localBlobUrl?.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(currentMedia.localBlobUrl);
      } catch {
        // Ignore
      }
    }
    if (currentMedia?.draftMediaId) {
      void deleteDraftMediaFromIdb(currentMedia.draftMediaId);
    }
    onChangeConfig((prev) => ({
      ...prev,
      uploadedMedia: null,
    }));
  };

  const handleSelectedFile = async (file: File) => {
    setMediaError('');
    setFieldErrors((prev) => ({ ...prev, media: undefined }));
    setMintConfirmation(null);

    const clientCheck = await validateMediaFileInBrowser(file);
    if (!clientCheck.valid || !clientCheck.mimeType) {
      setMediaError(
        formatAppError(
          clientCheck.reason ?? 'Artwork file is invalid.',
          'MM-MED-400',
          'Artwork file could not be verified.'
        ).display
      );
      return;
    }

    try {
      const mimeType = clientCheck.mimeType;
      let normalizedBytes: Uint8Array;

      if (mimeType === 'image/svg+xml') {
        const rawText = await file.text();
        const svgResult = sanitizeAndValidateSvg(rawText);
        if (!svgResult.valid) {
          setMediaError(svgResult.reason);
          return;
        }
        let cleanSvg = svgResult.svg;
        // Guarantee xmlns so <img> tags render SVGs reliably in Safari and Firefox
        if (!/\sxmlns\s*=/i.test(cleanSvg)) {
          cleanSvg = cleanSvg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
        }
        normalizedBytes = new TextEncoder().encode(cleanSvg);
      } else {
        const arrayBuffer = await file.arrayBuffer();
        normalizedBytes = new Uint8Array(arrayBuffer);
      }

      // Compute canonical SHA-256 matching server/edge compression normalization
      const canonicalBytes = stripNonEssentialMetadata(normalizedBytes, mimeType);
      const sha256 = await sha256Hex(canonicalBytes);

      const dataBase64 = bytesToBase64(normalizedBytes);
      const dataUri = `data:${mimeType};base64,${dataBase64}`;

      // Construct typed Blob so browsers never misclassify MIME type on drag-drop/Safari
      const previewBlob = new Blob([normalizedBytes.slice().buffer], { type: mimeType });
      let localBlobUrl = '';
      try {
        localBlobUrl = URL.createObjectURL(previewBlob);
      } catch {
        localBlobUrl = '';
      }

      // Revoke any prior draft blob URL & clean prior IDB draft entry
      const previousMedia = configRef.current.uploadedMedia;
      if (previousMedia?.localBlobUrl?.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(previousMedia.localBlobUrl);
        } catch {
          // Ignore
        }
      }
      if (previousMedia?.draftMediaId) {
        void deleteDraftMediaFromIdb(previousMedia.draftMediaId);
      }

      // Verify preview URL actually decodes in browser (fallback seamlessly to dataUri if blob fails)
      let verifiedPreviewUrl = localBlobUrl || dataUri;
      if (localBlobUrl && typeof Image !== 'undefined') {
        const blobDecodes = await new Promise<boolean>((resolve) => {
          const probe = new Image();
          probe.onload = () => resolve(probe.naturalWidth > 0 || mimeType === 'image/svg+xml');
          probe.onerror = () => resolve(false);
          probe.src = localBlobUrl;
        });
        if (!blobDecodes) {
          try {
            URL.revokeObjectURL(localBlobUrl);
          } catch {
            // Ignore
          }
          localBlobUrl = dataUri;
          verifiedPreviewUrl = dataUri;
        }
      }

      // Persist raw binary artwork strictly inside browser IndexedDB vault (ZERO remote storage write)
      const draftMediaId = crypto.randomUUID();
      await saveDraftMediaToIdb({
        draftMediaId,
        bytes: normalizedBytes,
        mimeType,
        fileName: file.name,
        sha256,
        width: clientCheck.width ?? 0,
        height: clientCheck.height ?? 0,
        updatedAtMs: Date.now(),
      });

      // Update studio draft strictly in browser state immediately
      onChangeConfig((prev) => ({
        ...prev,
        uploadedMedia: {
          url: verifiedPreviewUrl,
          localBlobUrl: localBlobUrl || dataUri,
          dataBase64,
          draftMediaId,
          mimeType,
          byteSize: normalizedBytes.byteLength,
          rawBytes: normalizedBytes.byteLength,
          storedBytes: normalizedBytes.byteLength,
          compressionCodec: 'none',
          savingsPercent: 0,
          sha256,
          width: clientCheck.width ?? 0,
          height: clientCheck.height ?? 0,
          aspectRatioLabel: clientCheck.aspectRatioLabel ?? '1:1',
          aspectHint: clientCheck.aspectHint ?? '1:1',
          fileName: file.name,
        },
      }));

      // Read-only duplicate verification against Firestore (never writes any data)
      const dupCheck = await checkSha256DuplicateInFirestore(sha256);
      if (dupCheck.duplicate) {
        setMediaError(
          dupCheck.status === 'minted'
            ? 'This 1-of-1 artwork has already been minted.'
            : 'An active Mint Market listing already exists for this artwork.'
        );
      }
    } catch (err) {
      setMediaError(
        formatAppError(err, 'MM-MED-400', 'Unable to inspect artwork file in browser.').display
      );
    }
  };

  const handlePublishSubmit = async () => {
    setActionError('');

    // Opposite strict access gates by mode — prompt immediately if the user clicks
    // "Sign In to Publish" or "Connect Wallet to Mint" so actions are never dead ends.
    if (config.publishMode === 'mintmarket-listing') {
      if (!isSignedIn) {
        setActionError('Sign in to publish your listing with zero upfront fees.');
        onRequireSignIn();
        return;
      }
    } else {
      if (!connected || !publicKey) {
        openWalletModal({
          title: 'Connect Solana Wallet',
        });
        return;
      }
      if (machineActionState.isLowBalance && machineActionState.gateNotice) {
        setActionError(machineActionState.gateNotice);
        return;
      }
    }

    const errors: typeof fieldErrors = {};
    const cleanName = config.name.trim();
    const cleanCraftedBy = config.craftedBy.trim();
    const cleanSidenote = config.sidenote.trim();
    const cleanBeneficiary = config.beneficiaryAddress.trim();

    if (!config.uploadedMedia) {
      errors.media =
        'Upload a PNG, JPG, or SVG artwork (max 5 MB, at least 720px) before publishing.';
    }
    if (!cleanName) {
      errors.name = 'Enter an artwork title (1–32 characters).';
    }
    if (!cleanCraftedBy) {
      errors.craftedBy = 'Enter the creator name.';
    }
    if (!cleanSidenote) {
      errors.sidenote = 'Add a description for this artwork.';
    }
    if (!cleanBeneficiary || !isValidSolanaAddress(cleanBeneficiary)) {
      errors.beneficiaryAddress = 'Enter a valid Solana wallet address.';
    }
    if (config.publishMode === 'mintmarket-listing') {
      const check = validateListingPriceInput(priceInput, MIN_LISTING_PRICE_SOL);
      if (!check.valid) {
        errors.priceSol =
          check.errorMessage ?? `Minimum listing price is ${MIN_LISTING_PRICE_SOL.toFixed(2)} SOL.`;
      }
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    const media = config.uploadedMedia!;
    const dupFs = await checkSha256DuplicateInFirestore(media.sha256);
    if (dupFs.duplicate) {
      setActionError(
        dupFs.status === 'minted'
          ? 'This 1-of-1 artwork has already been minted.'
          : 'An active Mint Market listing already exists for this artwork.'
      );
      return;
    }

    const authToken =
      config.publishMode === 'mintmarket-listing' ? await getFirebaseIdToken() : undefined;
    const actorAddress =
      config.publishMode === 'mintmarket-listing'
        ? cleanBeneficiary
        : publicKey!.toBase58();
    const listingId = crypto.randomUUID();
    const code = `MM-${String(nextSequenceNumber).padStart(3, '0')}`;
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://mintmarket.org';
    const validatedPrice =
      config.publishMode === 'mintmarket-listing'
        ? priceValidation.numericValue ?? MIN_LISTING_PRICE_SOL
        : SELF_MINT_TOTAL_SOL;
    const listingPriceSol = Math.max(MIN_LISTING_PRICE_SOL, Number(validatedPrice.toFixed(4)));
    const publishedAtIso = new Date().toISOString();

    const eventId = `ev-studio-${Date.now()}`;
    const kind = config.publishMode === 'mintmarket-listing' ? 'LAZY_LIST' : 'SELF_MINT';

    const pushStageEvent = (
      stage: AtomicEventStage,
      detail: string,
      extra?: { txSignature?: string; assetAddress?: string }
    ) => {
      setLiveStageMsg(detail);
      onAtomicEvent({
        id: eventId,
        kind,
        stage,
        platformName: MINT_MARKET_PLATFORM_NAME,
        platformLogoUrl: MINT_MARKET_PUBLIC_LOGO_URL,
        editionTitle: cleanName,
        editionCode: code,
        amountSol: config.publishMode === 'mintmarket-listing' ? listingPriceSol : SELF_MINT_TOTAL_SOL,
        lamports:
          config.publishMode === 'mintmarket-listing'
            ? Math.round(listingPriceSol * 1_000_000_000)
            : 25_000_000,
        walletAddress: actorAddress,
        detail,
        txSignature: extra?.txSignature,
        assetAddress: extra?.assetAddress,
        timestampIso: publishedAtIso,
        timestampLabel: 'Just now',
      });
    };

    setSubmitting(true);
    setMintConfirmation(null);

    try {
      let activeMedia = media;

      // Ensure raw bytes are hydrated for both listing upload & post-finality self-mint archive
      if (!activeMedia.dataBase64 && activeMedia.draftMediaId) {
        const vaulted = await loadDraftMediaFromIdb(activeMedia.draftMediaId);
        if (vaulted && vaulted.bytes.byteLength > 0) {
          activeMedia = {
            ...activeMedia,
            dataBase64: bytesToBase64(vaulted.bytes),
          };
        }
      }

      if (config.publishMode === 'mintmarket-listing') {
        let uploadedFreshMediaKey: string | undefined;

        if (!activeMedia.objectKey) {
          if (!activeMedia.dataBase64) {
            throw new Error('Please re-select your artwork file before publishing.');
          }

          setUploadingMedia(true);
          pushStageEvent('preparing', 'Securing artwork media to storage...');

          try {
            let challengeToken: string | undefined;
            let authMessage: string | undefined;
            let authSignatureBase58: string | undefined;

            if (!authToken && connected && publicKey && signMessage) {
              try {
                const ch = await fetchServerSecurityChallenge('upload');
                if (ch) {
                  challengeToken = ch.challengeToken;
                  authMessage = `Mint Market security challenge authorization\nPurpose: upload\nNonce: ${ch.nonce}\nPubkey: ${publicKey.toBase58()}\nTimestamp: ${Date.now()}`;
                  const sig = await signMessage(new TextEncoder().encode(authMessage));
                  authSignatureBase58 = bs58.encode(sig);
                }
              } catch {
                setActionError(
                  'Security authorization declined in wallet. Approve the verification prompt to publish.'
                );
                return;
              }
            }

            const uploadResp = await secureApiJson<{
              ok?: boolean;
              error?: string;
              url?: string;
              objectKey?: string;
              storageBucket?: string;
              mimeType?: 'image/png' | 'image/jpeg' | 'image/svg+xml';
              byteSize?: number;
              rawBytes?: number;
              storedBytes?: number;
              compressionCodec?: 'gzip' | 'none';
              savingsPercent?: number;
              sha256?: string;
              width?: number;
              height?: number;
              aspectRatioLabel?: string;
              aspectHint?: '4:3' | '3:4' | '1:1';
            }>('/api/upload', {
              method: 'POST',
              headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
              body: {
                fileName: activeMedia.fileName,
                mimeType: activeMedia.mimeType,
                dataBase64: activeMedia.dataBase64,
                creatorPubkey: actorAddress,
                challengeToken,
                authMessage,
                authSignatureBase58,
              },
            });

            const uploadPayload = uploadResp.data;
            if (!uploadResp.ok || !uploadPayload.ok || !uploadPayload.objectKey || !uploadPayload.url) {
              throw new Error(uploadPayload.error || 'Failed to upload artwork to storage.');
            }

            uploadedFreshMediaKey = uploadPayload.objectKey;
            activeMedia = {
              ...activeMedia,
              url: uploadPayload.url,
              objectKey: uploadPayload.objectKey,
              storageBucket: uploadPayload.storageBucket || 'mintmarket',
              rawBytes: uploadPayload.rawBytes ?? activeMedia.rawBytes,
              storedBytes: uploadPayload.storedBytes ?? activeMedia.storedBytes,
              compressionCodec: uploadPayload.compressionCodec ?? activeMedia.compressionCodec,
              savingsPercent: uploadPayload.savingsPercent ?? activeMedia.savingsPercent,
              sha256: uploadPayload.sha256 || activeMedia.sha256,
            };

            onChangeConfig((prev) => ({
              ...prev,
              uploadedMedia: activeMedia,
            }));
          } finally {
            setUploadingMedia(false);
          }
        }

        pushStageEvent('preparing', 'Publishing your 1-of-1 listing...');

        const metadata = buildStandardMetadataPayload({
          origin,
          listingId,
          name: cleanName,
          symbol: config.symbol,
          sidenote: cleanSidenote,
          craftedBy: cleanCraftedBy,
          nftType: config.nftType,
          beneficiaryAddress: cleanBeneficiary,
          imageUrl: activeMedia.url,
          imageMimeType: activeMedia.mimeType,
          externalUrl: config.externalUrl,
          customTraits: config.customTraits,
          sha256: activeMedia.sha256,
        });
        const metadataUri = buildCompactMetadataUri(origin, listingId);

        const draftEdition: MarketplaceEdition = {
          id: listingId,
          code,
          title: cleanName,
          nftType: config.nftType,
          craftedBy: cleanCraftedBy,
          sidenote: cleanSidenote,
          protocol: 'solana',
          beneficiaryAddress: cleanBeneficiary,
          priceSol: listingPriceSol,
          supplyCap: 1,
          royaltyBps: 0,
          publishedAtIso,
          publishedAtLabel: 'Just now',
          imageUrl: activeMedia.url,
          imageMimeType: activeMedia.mimeType,
          imageWidth: activeMedia.width,
          imageHeight: activeMedia.height,
          aspect: activeMedia.aspectHint,
          optionalSymbol: config.symbol.trim() || 'MM1',
          externalUrl: config.externalUrl.trim() || undefined,
          attributes: metadata.attributes.map((a) => ({
            trait_type: a.trait_type,
            value: String(a.value),
          })),
          listingMode: 'lazy-voucher',
          status: 'listed',
          metadataUri,
          metadataPayload: metadata,
          storageBucket: activeMedia.storageBucket ?? 'mintmarket',
          mediaObjectKey: activeMedia.objectKey,
          metadataObjectKey: `metadata/${listingId}.json`,
          storageState: 'active_r2',
          rawBytes: activeMedia.rawBytes,
          storedBytes: activeMedia.storedBytes,
          compressionCodec: activeMedia.compressionCodec,
          savingsPercent: activeMedia.savingsPercent,
          sha256: activeMedia.sha256,
        };

        let persistedEdition: MarketplaceEdition;
        try {
          persistedEdition = await publishAuthOnlyListingToBackend(draftEdition);
        } catch (publishErr) {
          if (uploadedFreshMediaKey) {
            await secureApiJson('/api/listings', {
              method: 'PATCH',
              headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
              body: {
                listingId,
                status: 'cancelled',
                mediaObjectKey: uploadedFreshMediaKey,
              },
            }).catch(() => undefined);
          }
          throw publishErr;
        }
        pushStageEvent('committed', `Published ${persistedEdition.title} (${code}) to Mint Market.`);
        clearPersistedStudioDraft(activeMedia.draftMediaId);
        onLazyListed(persistedEdition);
        const displaySol = computeAllInclusiveBuyerPrice(listingPriceSol, {
          hasArtworkSha256: Boolean(activeMedia.sha256),
        }).finalBuyerSol;
        setMintConfirmation({
          mode: 'mintmarket-listing',
          listingPath: getMarketListingPath(persistedEdition),
          message: `Published ${persistedEdition.title} (${code}) on Mint Market (${formatSol(
            displaySol,
            4
          )}).`,
        });
      } else {
        // Strict Self-Mint Mode: ZERO remote storage writes prior to confirmed Solana transaction finality!
        if (!activeMedia.dataBase64 && !activeMedia.objectKey) {
          throw new Error('Please re-select your artwork file before minting.');
        }

        const safePreviewUri =
          activeMedia.url.startsWith('https://') || activeMedia.url.startsWith('http://')
            ? activeMedia.url
            : `${origin.replace(/\/$/, '')}/draft-preview`;

        const minted = await executeCreatorSelfMint({
          connection,
          wallet,
          listingId,
          name: cleanName,
          craftedBy: cleanCraftedBy,
          nftType: config.nftType,
          sidenote: cleanSidenote,
          beneficiaryAddress: cleanBeneficiary,
          imageUrl: safePreviewUri,
          imageMimeType: activeMedia.mimeType,
          imageDataBase64: activeMedia.dataBase64,
          mediaObjectKey: activeMedia.objectKey,
          symbol: config.symbol,
          externalUrl: config.externalUrl,
          customTraits: config.customTraits,
          sha256: activeMedia.sha256,
          authToken,
          origin,
          onStage: (stage, detail) => pushStageEvent(stage, detail),
        });

        const purgeInfo = await commitListingSettlement(listingId, {
          buyerPubkey: actorAddress,
          mintedAssetAddress: minted.assetAddress,
          mintTxSignature: minted.txSignature,
          originSite: origin,
          mediaObjectKey: activeMedia.objectKey,
          imageDataBase64: activeMedia.dataBase64,
          imageMimeType: activeMedia.mimeType,
          metadata: minted.metadata,
          originPointerMemo: minted.originPointerMemo,
          permanentMetadataUri: minted.permanentMetadataUri,
          permanentImageUri: minted.permanentImageUri,
          sha256: activeMedia.sha256,
        });

        pushStageEvent(
          'committed',
          `Minted ${cleanName} (${code}) directly to wallet.`,
          {
            txSignature: minted.txSignature,
            assetAddress: minted.assetAddress,
          }
        );

        const permanentImg =
          purgeInfo.permanentImageUri ?? minted.permanentImageUri ?? activeMedia.url;
        const newEdition: MarketplaceEdition = {
          id: listingId,
          slug: getListingSlug({ id: listingId, title: cleanName }),
          code,
          title: cleanName,
          nftType: config.nftType,
          craftedBy: cleanCraftedBy,
          sidenote: cleanSidenote,
          protocol: 'solana',
          beneficiaryAddress: cleanBeneficiary,
          priceSol: SELF_MINT_TOTAL_SOL,
          supplyCap: 1,
          royaltyBps: 0,
          publishedAtIso,
          publishedAtLabel: 'Just now',
          imageUrl: permanentImg,
          imageMimeType: activeMedia.mimeType,
          imageWidth: activeMedia.width,
          imageHeight: activeMedia.height,
          aspect: activeMedia.aspectHint,
          optionalSymbol: config.symbol.trim() || 'MM1',
          externalUrl: config.externalUrl.trim() || undefined,
          attributes: minted.metadata.attributes.map((a) => ({
            trait_type: a.trait_type,
            value: String(a.value),
          })),
          listingMode: 'on-chain',
          status: 'minted',
          creatorPubkey: actorAddress,
          buyerPubkey: actorAddress,
          metadataUri: minted.metadataUri,
          metadataPayload: minted.metadata,
          mintedAssetAddress: minted.assetAddress,
          mintTxSignature: minted.txSignature,
          storageBucket: activeMedia.storageBucket ?? 'mintmarket',
          mediaObjectKey: activeMedia.objectKey,
          metadataObjectKey: `metadata/${listingId}.json`,
          storageState: 'purged_sold',
          purgedAtIso: purgeInfo.purgedAtIso ?? new Date().toISOString(),
          originPointerMemo: minted.originPointerMemo,
          permanentMetadataUri: purgeInfo.permanentMetadataUri ?? minted.permanentMetadataUri,
          permanentImageUri: permanentImg,
          artworkMarkerPubkey: minted.artworkMarkerPubkey,
          listingMarkerPubkey: minted.listingMarkerPubkey,
          netPlatformFeeLamports: minted.marketplaceFeeLamports,
          selfMintOverheadLamports: minted.selfMintOverheadLamports,
          sha256: activeMedia.sha256,
        };

        if (isSignedIn) {
          void persistCreatorSelfMint(newEdition);
        }

        clearPersistedStudioDraft(activeMedia.draftMediaId);
        onSelfMinted(newEdition, {
          txSignature: minted.txSignature,
          assetAddress: minted.assetAddress,
        });
        void refreshWalletData();
        setMintConfirmation({
          mode: 'self-mint',
          message: `Minted ${newEdition.title} (${code}) to your wallet.`,
          txSignature: minted.txSignature,
          assetAddress: minted.assetAddress,
        });
      }
    } catch (err) {
      const formatted = formatAppError(
        err,
        'MM-MNT-500',
        'Mint Machine request could not be completed.'
      );
      setActionError(formatted.display);
      pushStageEvent('rolled_back', formatted.display);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mm-page-shell pt-2 pb-[clamp(2.5rem,6vw,4rem)] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-heading text-2xl sm:text-3xl font-bold text-[#1F1916]">
            Mint Machine
          </h1>
          <p className="font-body text-xs sm:text-sm text-[#4B4039]">
            Publish a 1-of-1 edition or mint directly to your wallet. PNG, JPG, or SVG up to 5 MB (minimum 720px).
          </p>
        </div>

        <nav aria-label="Studio Resources" className="flex flex-wrap items-center gap-3 font-heading text-xs font-semibold">
          <a
            href={getDocPath('creator-guide')}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              if (onNavigateUrl) {
                e.preventDefault();
                onNavigateUrl(getDocPath('creator-guide'));
              }
            }}
            className="text-[#D81B80] hover:underline no-underline"
          >
            Artist Guide
          </a>
          <span aria-hidden="true" className="text-[#1F1916]/25">&middot;</span>
          <a
            href={getDocPath('pricing')}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              if (onNavigateUrl) {
                e.preventDefault();
                onNavigateUrl(getDocPath('pricing'));
              }
            }}
            className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
          >
            Pricing &amp; Fees
          </a>
          <span aria-hidden="true" className="text-[#1F1916]/25">&middot;</span>
          <a
            href={getDocPath('content-ip-policy')}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              if (onNavigateUrl) {
                e.preventDefault();
                onNavigateUrl(getDocPath('content-ip-policy'));
              }
            }}
            className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
          >
            Content &amp; IP Rules
          </a>
          <span aria-hidden="true" className="text-[#1F1916]/25">&middot;</span>
          <a
            href="/portfolio"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              if (onNavigateUrl) onNavigateUrl('/portfolio');
              else onNavigate('portfolio');
            }}
            className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline"
          >
            Manage Portfolio
          </a>
        </nav>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-[clamp(1.25rem,2.4vw,1.75rem)] items-start">
        {/* Left Stage: Artwork Upload & Live Canvas Preview (tidally locked on desktop scroll) */}
        <div
          data-testid="mint-machine-artwork-stage"
          style={{ top: 'var(--mm-nav-clearance, 4.5rem)' }}
          className="lg:col-span-7 lg:sticky lg:self-start flex flex-col gap-5"
        >
          <div className="mm-glass-card rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="px-2.5 py-1 rounded-lg bg-[#1F1916] text-[#FFF9FB] font-heading text-xs font-bold">
                  MM-{String(nextSequenceNumber).padStart(3, '0')}
                </span>
                <span className="font-heading text-sm font-bold text-[#1F1916]">
                  {config.name.trim() || 'Untitled Artwork'}
                </span>
              </div>
              <div className="flex items-center gap-2 font-heading text-xs font-semibold text-[#1F1916]">
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                  style={{
                    backgroundColor: activeTypeMeta.indicatorHex,
                    border: activeTypeMeta.borderHex ? `1px solid ${activeTypeMeta.borderHex}` : undefined,
                  }}
                />
                <span>{activeTypeMeta.label}</span>
              </div>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) {
                  void handleSelectedFile(dropped);
                }
              }}
              className={`mm-glass-well relative rounded-2xl p-4 sm:p-6 flex flex-col items-center justify-center gap-4 min-h-[clamp(16rem,36dvh,24rem)] border-2 border-dashed transition-colors ${
                dragActive ? 'border-[#D81B80] bg-[#98E2C6]/25' : 'border-[#1F1916]/15'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
                className="sr-only"
                aria-label="Upload NFT Artwork"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  if (chosen) {
                    void handleSelectedFile(chosen);
                  }
                  e.currentTarget.value = '';
                }}
              />

              {config.uploadedMedia ? (
                <NativeArtworkFrame
                  src={previewImageUrl}
                  fallbackSrc={fallbackPreviewUri}
                  alt={config.name.trim() || config.uploadedMedia.fileName || 'Uploaded artwork preview'}
                  initialWidth={config.uploadedMedia.width}
                  initialHeight={config.uploadedMedia.height}
                  maxHeightPx={280}
                  maxViewportHeightRatio={0.3}
                  isVectorSvg={config.uploadedMedia.mimeType === 'image/svg+xml'}
                  fallbackTitle={config.name.trim() || config.uploadedMedia.fileName || 'Artwork preview'}
                  frameClassName="opacity-100 shadow-md"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  data-testid="mint-machine-empty-stage"
                  className="w-full max-w-sm rounded-2xl border border-[#1F1916]/15 bg-[#FFF8EE]/55 hover:bg-[#FFF8EE]/80 px-6 py-10 flex flex-col items-center justify-center gap-3 text-center cursor-pointer transition-colors"
                >
                  <div className="w-12 h-12 rounded-xl bg-[#98E2C6]/45 border border-[#FFF8EE]/80 flex items-center justify-center text-[#1F1916]">
                    <ImageIcon size={22} />
                  </div>
                  <div className="space-y-1">
                    <p className="font-heading text-xs font-bold text-[#1F1916]">
                      Select or drop your 1-of-1 artwork
                    </p>
                    <p className="font-body text-[11px] text-[#4B4039]">
                      Stays locally in your browser until you publish or mint
                    </p>
                  </div>
                </button>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  disabled={uploadingMedia || submitting}
                  onClick={() => fileInputRef.current?.click()}
                  data-testid="mint-machine-upload-btn"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1F1916] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer hover:brightness-110 transition-all disabled:opacity-60"
                >
                  <Upload size={14} />
                  <span>
                    {uploadingMedia
                      ? 'Preparing Upload...'
                      : config.uploadedMedia
                        ? 'Replace Artwork'
                        : 'Choose PNG / JPG / SVG'}
                  </span>
                </button>
                {config.uploadedMedia && (
                  <button
                    type="button"
                    disabled={submitting || uploadingMedia}
                    onClick={handleRemoveSelectedMedia}
                    data-testid="mint-machine-remove-media-btn"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#FFF8EE]/75 hover:bg-[#D81B80]/12 border border-[#1F1916]/15 text-[#1F1916] hover:text-[#D81B80] font-heading text-xs font-semibold cursor-pointer transition-colors disabled:opacity-60"
                  >
                    <X size={13} />
                    <span>Remove</span>
                  </button>
                )}
                <span className="font-heading text-[11px] text-[#4B4039]">
                  Max 5 MB &middot; &ge; 720px
                </span>
              </div>

              {config.uploadedMedia && (
                <div
                  data-testid="uploaded-media-stats"
                  className="font-heading text-[11px] text-[#1F1916] bg-[#98E2C6]/45 border border-[#FFF8EE]/75 rounded-lg px-3 py-1.5 tabular-nums text-center"
                >
                  {config.uploadedMedia.fileName} &middot; {config.uploadedMedia.width}&times;
                  {config.uploadedMedia.height} ({config.uploadedMedia.aspectRatioLabel}) &middot;{' '}
                  {formatBytesCompact(config.uploadedMedia.byteSize)}
                </div>
              )}

              {(mediaError || fieldErrors.media) && (
                <p role="alert" className="font-body text-xs text-[#D81B80] font-medium text-center">
                  {mediaError || fieldErrors.media}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Right Parameter Stack */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {/* Artwork Details */}
          <div className="mm-glass-card rounded-2xl p-5 space-y-4">
            <h2 className="font-heading text-sm font-bold text-[#1F1916]">
              Artwork Details
            </h2>

            <div>
              <TextField
                label="Title"
                maxLength={32}
                value={config.name}
                onChange={(val) => {
                  setFieldErrors((prev) => ({ ...prev, name: undefined }));
                  onChangeConfig((prev) => ({ ...prev, name: val }));
                }}
                width="100%"
              />
              {fieldErrors.name && (
                <p className="mt-1 font-body text-xs text-[#D81B80]" role="alert">
                  {fieldErrors.name}
                </p>
              )}
            </div>

            <div>
              <TextField
                label="Creator"
                maxLength={64}
                value={config.craftedBy}
                onChange={(val) => {
                  setFieldErrors((prev) => ({ ...prev, craftedBy: undefined }));
                  onChangeConfig((prev) => ({ ...prev, craftedBy: val }));
                }}
                width="100%"
              />
              {fieldErrors.craftedBy && (
                <p className="mt-1 font-body text-xs text-[#D81B80]" role="alert">
                  {fieldErrors.craftedBy}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <span className="block font-heading text-xs font-semibold text-[#1F1916]">
                Category
              </span>
              <div
                role="radiogroup"
                aria-label="Category"
                className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,7.25rem),1fr))] gap-2"
              >
                {NFT_TYPES.map((typeItem) => {
                  const selected = config.nftType === typeItem.id;
                  return (
                    <button
                      key={typeItem.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() =>
                        onChangeConfig((prev) => ({ ...prev, nftType: typeItem.id }))
                      }
                      className={`px-3 py-2 rounded-xl border text-left font-heading text-xs flex items-center gap-2 cursor-pointer transition-all ${
                        selected
                          ? 'bg-[#1F1916] text-[#FFF9FB] border-[#1F1916] shadow-xs font-semibold'
                          : 'bg-[#E8D8C3]/55 text-[#1F1916] border-[#FFF8EE]/65 hover:bg-[#98E2C6]/35'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                        style={{
                          backgroundColor: typeItem.indicatorHex,
                          border: typeItem.borderHex
                            ? `1px solid ${selected ? '#FFF9FB' : typeItem.borderHex}`
                            : selected
                              ? '1px solid rgba(255,249,251,0.4)'
                              : undefined,
                        }}
                      />
                      <span className="truncate">{typeItem.label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="font-body text-[11px] text-[#4B4039]">{activeTypeMeta.tagline}</p>
            </div>

            <div>
              <TextArea
                label="Description"
                maxLength={1000}
                value={config.sidenote}
                onChange={(val) => {
                  setFieldErrors((prev) => ({ ...prev, sidenote: undefined }));
                  onChangeConfig((prev) => ({ ...prev, sidenote: val }));
                }}
                width="100%"
              />
              {fieldErrors.sidenote && (
                <p className="mt-1 font-body text-xs text-[#D81B80]" role="alert">
                  {fieldErrors.sidenote}
                </p>
              )}
            </div>

            <div className="pt-2 border-t border-[#1F1916]/10">
              <button
                type="button"
                onClick={() => setOptionalOpen((prev) => !prev)}
                aria-expanded={optionalOpen}
                className="w-full flex items-center justify-between font-heading text-xs font-semibold text-[#4B4039] hover:text-[#1F1916] cursor-pointer py-1"
              >
                <span>Additional Details (Symbol, Link, Traits)</span>
                {optionalOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>

              {optionalOpen && (
                <div className="mt-3 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <TextField
                      label="Symbol (Optional)"
                      maxLength={10}
                      value={config.symbol}
                      onChange={(val) => onChangeConfig((prev) => ({ ...prev, symbol: val }))}
                      width="100%"
                    />
                    <TextField
                      label="Website (Optional)"
                      value={config.externalUrl}
                      onChange={(val) =>
                        onChangeConfig((prev) => ({ ...prev, externalUrl: val }))
                      }
                      width="100%"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-heading text-[11px] font-semibold text-[#4B4039]">
                        Traits
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeConfig((prev) => ({
                            ...prev,
                            customTraits: [
                              ...prev.customTraits,
                              { trait_type: '', value: '' },
                            ].slice(0, 8),
                          }))
                        }
                        className="inline-flex items-center gap-1 font-heading text-[11px] font-semibold text-[#D81B80] cursor-pointer hover:underline"
                      >
                        <Plus size={12} />
                        <span>Add Trait</span>
                      </button>
                    </div>

                    {config.customTraits.map((trait, index) => (
                      <div key={index} className="flex items-center gap-2">
                        <input
                          type="text"
                          placeholder="Trait name"
                          value={trait.trait_type}
                          onChange={(e) => {
                            const val = e.target.value;
                            onChangeConfig((prev) => {
                              const next = [...prev.customTraits];
                              next[index] = { ...next[index], trait_type: val };
                              return { ...prev, customTraits: next };
                            });
                          }}
                          className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-[#FFF8EE]/70 border border-[#1F1916]/15 font-body text-xs text-[#1F1916]"
                        />
                        <input
                          type="text"
                          placeholder="Value"
                          value={trait.value}
                          onChange={(e) => {
                            const val = e.target.value;
                            onChangeConfig((prev) => {
                              const next = [...prev.customTraits];
                              next[index] = { ...next[index], value: val };
                              return { ...prev, customTraits: next };
                            });
                          }}
                          className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-[#FFF8EE]/70 border border-[#1F1916]/15 font-body text-xs text-[#1F1916]"
                        />
                        <button
                          type="button"
                          aria-label="Remove trait"
                          onClick={() =>
                            onChangeConfig((prev) => ({
                              ...prev,
                              customTraits: prev.customTraits.filter((_, idx) => idx !== index),
                            }))
                          }
                          className="p-1.5 rounded-lg text-[#6C5E54] hover:text-[#D81B80] cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Network, Payout & Listing Price */}
          <div className="mm-glass-card rounded-2xl p-5 space-y-4">
            <h2 className="font-heading text-sm font-bold text-[#1F1916]">
              Payout &amp; Pricing
            </h2>

            <div className="space-y-1.5">
              <span className="block font-heading text-xs font-semibold text-[#1F1916]">
                Network
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed="true"
                  data-testid="protocol-solana-btn"
                  onClick={() => onChangeConfig((prev) => ({ ...prev, protocol: 'solana' }))}
                  className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-[#1F1916] text-[#FFF9FB] border border-[#FFF8EE]/35 font-heading text-xs font-semibold cursor-pointer shadow-sm"
                >
                  <svg
                    width="16"
                    height="14"
                    viewBox="0 0 397.7 311.7"
                    fill="none"
                    aria-hidden="true"
                  >
                    <linearGradient id="mm-sol-grad" x1="0%" y1="100%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#98E2C6" />
                      <stop offset="50%" stopColor="#5EEAD4" />
                      <stop offset="100%" stopColor="#D81B80" />
                    </linearGradient>
                    <path
                      d="M64.6 237.9c2.4-2.4 5.7-3.8 9.2-3.8h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1l62.7-62.7z"
                      fill="url(#mm-sol-grad)"
                    />
                    <path
                      d="M64.6 3.8C67.1 1.4 70.4 0 73.8 0h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1L64.6 3.8z"
                      fill="url(#mm-sol-grad)"
                    />
                    <path
                      d="M333.1 120.1c-2.4-2.4-5.7-3.8-9.2-3.8H6.5c-5.8 0-8.7 7-4.6 11.1l62.7 62.7c2.4 2.4 5.7 3.8 9.2 3.8h317.4c5.8 0 8.7-7 4.6-11.1l-62.7-62.7z"
                      fill="url(#mm-sol-grad)"
                    />
                  </svg>
                  <span>Solana</span>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="beneficiary-address-input"
                  className="font-heading text-xs font-semibold text-[#1F1916]"
                >
                  Payout Wallet Address
                </label>
                {publicKey && (
                  <button
                    type="button"
                    onClick={() => {
                      const addr = publicKey.toBase58();
                      setFieldErrors((prev) => ({ ...prev, beneficiaryAddress: undefined }));
                      onChangeConfig((prev) => ({
                        ...prev,
                        beneficiaryAddress: addr,
                      }));
                    }}
                    className="font-heading text-[11px] font-semibold text-[#D81B80] hover:underline cursor-pointer"
                  >
                    Use Connected ({truncateAddress(publicKey.toBase58(), 4, 4)})
                  </button>
                )}
              </div>
              <input
                id="beneficiary-address-input"
                type="text"
                placeholder="Enter Solana wallet address"
                value={config.beneficiaryAddress}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  onChangeConfig((prev) => ({ ...prev, beneficiaryAddress: nextVal }));
                  const clean = nextVal.trim();
                  if (clean && !isValidSolanaAddress(clean)) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      beneficiaryAddress: 'Enter a valid Solana wallet address.',
                    }));
                  } else {
                    setFieldErrors((prev) => ({ ...prev, beneficiaryAddress: undefined }));
                  }
                }}
                aria-invalid={Boolean(fieldErrors.beneficiaryAddress) || (Boolean(beneficiaryTrimmed) && !beneficiaryValid)}
                className={`w-full px-3.5 py-2.5 rounded-xl bg-[#FFF8EE]/80 border font-heading text-xs text-[#1F1916] focus:outline-none ${
                  fieldErrors.beneficiaryAddress
                    ? 'border-[#D81B80]'
                    : 'border-[#1F1916]/18 focus:border-[#D81B80]'
                }`}
              />
              {fieldErrors.beneficiaryAddress && (
                <p className="font-body text-xs text-[#D81B80]" role="alert">
                  {fieldErrors.beneficiaryAddress}
                </p>
              )}
            </div>

            {config.publishMode === 'mintmarket-listing' ? (
              <div className="space-y-1.5">
                <label
                  htmlFor="listing-price-input"
                  className="block font-heading text-xs font-semibold text-[#1F1916]"
                >
                  Listing Price (SOL)
                </label>
                <div
                  className={`flex items-center rounded-xl bg-[#FFF8EE]/80 border transition-colors ${
                    fieldErrors.priceSol
                      ? 'border-[#D81B80]'
                      : 'border-[#1F1916]/18 focus-within:border-[#D81B80]'
                  }`}
                >
                  <input
                    id="listing-price-input"
                    data-testid="listing-price-input"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="1.00"
                    value={priceInput}
                    onChange={(e) => handlePriceInputChange(e.target.value)}
                    aria-invalid={Boolean(fieldErrors.priceSol)}
                    className="w-full px-3.5 py-2.5 bg-transparent border-0 font-heading text-sm text-[#1F1916] tabular-nums focus:outline-none"
                  />
                  <span className="pr-3.5 font-heading text-xs font-semibold text-[#6C5E54] select-none shrink-0">
                    SOL
                  </span>
                </div>
                {fieldErrors.priceSol && (
                  <p className="font-body text-xs text-[#D81B80]" role="alert">
                    {fieldErrors.priceSol}
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-xl bg-[#98E2C6]/30 border border-[#FFF8EE]/70 px-3.5 py-2.5 flex items-center justify-between gap-2 font-heading text-xs">
                <span className="text-[#4B4039]">Minting Fee</span>
                <span className="font-bold text-[#1F1916] tabular-nums">
                  {SELF_MINT_TOTAL_SOL.toFixed(3)} SOL
                </span>
              </div>
            )}
          </div>

          {/* Publishing Mode */}
          <div className="mm-glass-mint rounded-2xl p-5 space-y-4">
            <div className="space-y-2">
              <span className="block font-heading text-xs font-bold text-[#1F1916]">
                Publishing Mode
              </span>
              <div
                role="tablist"
                aria-label="Publishing Mode"
                className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#E8D8C3]/65 border border-[#FFF8EE]/60"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={config.publishMode === 'mintmarket-listing'}
                  onClick={() => {
                    setActionError('');
                    onChangeConfig((prev) => ({
                      ...prev,
                      publishMode: 'mintmarket-listing',
                    }));
                  }}
                  className={`py-2 px-3 rounded-lg font-heading text-xs font-semibold cursor-pointer transition-all ${
                    config.publishMode === 'mintmarket-listing'
                      ? 'bg-[#1F1916] text-[#FFF9FB] shadow-xs'
                      : 'text-[#4B4039] hover:text-[#1F1916]'
                  }`}
                >
                  Mint Market Listing
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={config.publishMode === 'self-mint'}
                  onClick={() => {
                    setActionError('');
                    onChangeConfig((prev) => ({ ...prev, publishMode: 'self-mint' }));
                  }}
                  className={`py-2 px-3 rounded-lg font-heading text-xs font-semibold cursor-pointer transition-all ${
                    config.publishMode === 'self-mint'
                      ? 'bg-[#1F1916] text-[#FFF9FB] shadow-xs'
                      : 'text-[#4B4039] hover:text-[#1F1916]'
                  }`}
                >
                  Self Mint
                </button>
              </div>

              <p className="font-body text-xs text-[#2A221D] leading-relaxed">
                {config.publishMode === 'mintmarket-listing'
                  ? 'List your 1-of-1 artwork with your account — no wallet connection or upfront fees required. An 8.1% marketplace fee applies when sold.'
                  : 'Create your 1-of-1 artwork directly inside your connected Solana wallet for a fixed 0.025 SOL fee.'}
              </p>
            </div>

            {config.publishMode === 'mintmarket-listing' && !isSignedIn && (
              <div className="rounded-xl px-3.5 py-2.5 bg-[#FFF8EE]/75 border border-[#1F1916]/15 flex items-center justify-between gap-3">
                <span className="font-body text-xs text-[#4B4039]">
                  Sign in to publish and manage your listing.
                </span>
                <button
                  type="button"
                  onClick={onRequireSignIn}
                  className="px-3 py-1.5 rounded-lg bg-[#1F1916] text-[#FFF9FB] font-heading text-[11px] font-semibold cursor-pointer shrink-0"
                >
                  Sign In
                </button>
              </div>
            )}

            {config.publishMode === 'self-mint' && !connected && (
              <div className="rounded-xl px-3.5 py-2.5 bg-[#FFF8EE]/75 border border-[#1F1916]/15 flex items-center justify-between gap-3">
                <span className="font-body text-xs text-[#4B4039]">
                  Connect your Solana wallet to mint directly.
                </span>
                <button
                  type="button"
                  onClick={() =>
                    openWalletModal({
                      title: 'Connect Solana Wallet',
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-[#1F1916] text-[#FFF9FB] font-heading text-[11px] font-semibold cursor-pointer shrink-0"
                >
                  Connect Wallet
                </button>
              </div>
            )}

            {config.publishMode === 'self-mint' && connected && (
              <div className="rounded-xl px-3.5 py-2.5 bg-[#FFF8EE]/75 border border-[#1F1916]/15 flex flex-wrap items-center justify-between gap-2">
                <span className="font-heading text-xs font-semibold text-[#1F1916]">
                  {wallet.wallet?.adapter.name ?? 'Solana Wallet'}: {truncateAddress(publicKey?.toBase58() ?? '', 4, 4)}
                </span>
                <button
                  type="button"
                  onClick={() => openWalletModal()}
                  className="font-heading text-[11px] font-semibold text-[#D81B80] hover:underline cursor-pointer"
                >
                  Switch Wallet
                </button>
              </div>
            )}

            {config.publishMode === 'self-mint' &&
              machineActionState.isLowBalance &&
              machineActionState.gateNotice && (
                <div className="rounded-xl px-3.5 py-2.5 bg-[#D81B80]/10 border border-[#D81B80]/30 flex items-center gap-2 font-heading text-xs text-[#D81B80]">
                  <AlertCircle size={14} className="shrink-0" />
                  <span>{machineActionState.gateNotice}</span>
                </div>
              )}

            <button
              type="button"
              disabled={machineActionState.disabled}
              onClick={() => void handlePublishSubmit()}
              data-testid="mint-machine-submit"
              className={`relative overflow-hidden w-full py-3 px-5 rounded-xl font-heading text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg hover:brightness-105 transition-all disabled:opacity-60 ${
                (config.publishMode === 'mintmarket-listing' && !isSignedIn) ||
                (config.publishMode === 'self-mint' && !connected)
                  ? 'bg-[#1F1916] text-[#FFF9FB]'
                  : 'bg-[#D81B80] text-[#FFF9FB]'
              }`}
            >
              {config.publishMode === 'mintmarket-listing' ? (
                <UploadCloud size={15} />
              ) : !connected ? (
                <Wallet size={15} />
              ) : (
                <Hammer size={15} />
              )}
              <span>{machineActionState.buttonLabel}</span>
            </button>

            {liveStageMsg && submitting && (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-[#FFF8EE]/75 border border-[#1F1916]/12 px-3.5 py-2">
                <p className="font-body text-xs text-[#1F1916]">{liveStageMsg}</p>
                <BrandSignature logoSizeClassName="w-5 h-5" wordmarkSizeClassName="text-[11px]" />
              </div>
            )}

            {actionError && (
              <div
                role="alert"
                className="rounded-xl px-4 py-3 border border-[#D81B80]/40 bg-[#D81B80]/10 font-body text-xs text-[#D81B80] font-medium"
              >
                {actionError}
              </div>
            )}

            {mintConfirmation && (
              <div
                role="status"
                className="rounded-xl mm-glass-card px-4 py-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-heading text-xs font-semibold text-[#1F1916]">
                    <span className="text-[#D81B80]">
                      <Check size={14} />
                    </span>
                    <span>{mintConfirmation.message}</span>
                  </div>
                  <BrandSignature logoSizeClassName="w-5 h-5" wordmarkSizeClassName="text-[11px]" />
                </div>
                <div className="flex flex-wrap items-center gap-3 font-heading text-xs">
                  {mintConfirmation.txSignature && (
                    <div className="inline-flex items-center gap-1.5">
                      <span className="text-[#4B4039] font-medium">Transaction:</span>
                      <ExplorerButtonGroup
                        type="tx"
                        target={mintConfirmation.txSignature}
                        variant="compact"
                        titlePrefix="View transaction on"
                      />
                    </div>
                  )}
                  {mintConfirmation.assetAddress && (
                    <div className="inline-flex items-center gap-1.5">
                      <span className="text-[#4B4039] font-medium">Collectible:</span>
                      <ExplorerButtonGroup
                        type="address"
                        target={mintConfirmation.assetAddress}
                        variant="compact"
                        titlePrefix="View collectible on"
                      />
                    </div>
                  )}
                  {mintConfirmation.listingPath && (
                    <a
                      href={mintConfirmation.listingPath}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                        if (onNavigateUrl) {
                          e.preventDefault();
                          onNavigateUrl(mintConfirmation.listingPath!);
                        }
                      }}
                      className="text-[#D81B80] font-semibold hover:underline"
                    >
                      Open Listing Page &rarr;
                    </a>
                  )}
                  <a
                    href="/market"
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      if (onNavigateUrl) onNavigateUrl('/market');
                      else onNavigate('mint-market');
                    }}
                    className="text-[#D81B80] font-semibold hover:underline cursor-pointer"
                  >
                    View in Mint Market &rarr;
                  </a>
                  <a
                    href="/portfolio"
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      if (onNavigateUrl) onNavigateUrl('/portfolio');
                      else onNavigate('portfolio');
                    }}
                    className="text-[#1F1916] font-semibold hover:underline cursor-pointer"
                  >
                    Open Portfolio &rarr;
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      const prevDraftId = configRef.current.uploadedMedia?.draftMediaId;
                      if (configRef.current.uploadedMedia?.localBlobUrl?.startsWith('blob:')) {
                        try {
                          URL.revokeObjectURL(configRef.current.uploadedMedia.localBlobUrl);
                        } catch {
                          // Ignore
                        }
                      }
                      clearPersistedStudioDraft(prevDraftId);
                      setMintConfirmation(null);
                      setActionError('');
                      setFieldErrors({});
                      onChangeConfig((prev) => ({
                        ...prev,
                        name: '',
                        sidenote: '',
                        uploadedMedia: null,
                      }));
                    }}
                    className="inline-flex items-center gap-1 text-[#1F1916] font-semibold hover:text-[#D81B80] cursor-pointer"
                  >
                    <span>Start New Artwork &rarr;</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Cross-Navigation Directory */}
      <nav
        aria-label="Explore Mint Market Destinations"
        className="mm-glass-card rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 font-heading text-xs"
      >
        <span className="font-bold text-[#1F1916]">Explore Mint Market Pages</span>
        <div className="flex flex-wrap items-center gap-3 font-semibold">
          <a href="/" onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return; e.preventDefault(); if (onNavigateUrl) onNavigateUrl('/'); else onNavigate('home'); }} className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline">
            Home Overview
          </a>
          <span aria-hidden="true" className="text-[#1F1916]/25">&middot;</span>
          <a href="/market" onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return; e.preventDefault(); if (onNavigateUrl) onNavigateUrl('/market'); else onNavigate('mint-market'); }} className="text-[#D81B80] hover:underline no-underline">
            Browse Marketplace
          </a>
          <span aria-hidden="true" className="text-[#1F1916]/25">&middot;</span>
          <a href="/portfolio" onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return; e.preventDefault(); if (onNavigateUrl) onNavigateUrl('/portfolio'); else onNavigate('portfolio'); }} className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline">
            Artist Portfolio
          </a>
          <span aria-hidden="true" className="text-[#1F1916]/25">&middot;</span>
          <a href="/trust" onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return; if (onNavigateUrl) { e.preventDefault(); onNavigateUrl('/trust'); } }} className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline">
            Trust &amp; Safety
          </a>
          <span aria-hidden="true" className="text-[#1F1916]/25">&middot;</span>
          <a href="/facts" onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return; if (onNavigateUrl) { e.preventDefault(); onNavigateUrl('/facts'); } }} className="text-[#4B4039] hover:text-[#D81B80] no-underline hover:underline">
            Key Facts
          </a>
        </div>
      </nav>
    </div>
  );
}
