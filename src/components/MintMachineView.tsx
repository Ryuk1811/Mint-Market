import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { TextArea, TextField } from '@adobe/react-spectrum';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Hammer,
  Image as ImageIcon,
  LogIn,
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
  persistAtomicEvent,
  persistCreatorSelfMint,
  publishAuthOnlyListingToBackend,
  reconcileSettlementStorage,
  recordOnChainSettlementReceipt,
} from '../lib/firestoreLedger';
import { fetchServerSecurityChallenge, secureApiJson } from '../lib/secureApiClient';
import { sanitizeAndValidateSvg } from '../lib/securityEdge';
import { ExplorerButtonGroup } from './ExplorerButtonGroup';
import {
  formatBytesCompact,
  validateMediaFileInBrowser,
} from '../lib/mediaValidation';
import { NFT_TYPES, getNftTypeMeta } from '../lib/nftTypes';
import { getMarketListingPath } from '../lib/routes';
import { getListingSlug } from '../lib/slugs';
import {
  DEFAULT_STUDIO_CONFIG,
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
  atomicEvents?: readonly AtomicEventEntry[];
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
  atomicEvents = [],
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
  const artworkStageRef = useRef<HTMLDivElement | null>(null);
  const titleWrapRef = useRef<HTMLDivElement | null>(null);
  const craftedByWrapRef = useRef<HTMLDivElement | null>(null);
  const sidenoteWrapRef = useRef<HTMLDivElement | null>(null);
  const beneficiaryInputRef = useRef<HTMLInputElement | null>(null);
  const priceInputRef = useRef<HTMLInputElement | null>(null);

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

  const activeListingPriceSol =
    priceValidation.valid && typeof priceValidation.numericValue === 'number'
      ? priceValidation.numericValue
      : config.priceSol;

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
        listingPriceSol: activeListingPriceSol,
        submitting,
        uploadingMedia,
      }),
    [
      config.publishMode,
      isSignedIn,
      connected,
      solBalance,
      activeListingPriceSol,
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

    const isListingMode = config.publishMode === 'mintmarket-listing';
    const cleanName = config.name.trim();
    const cleanCraftedBy = config.craftedBy.trim();
    const cleanSidenote = config.sidenote.trim();
    const cleanBeneficiary = config.beneficiaryAddress.trim();
    const code = `MM-${String(nextSequenceNumber).padStart(3, '0')}`;
    const eventId = `ev-studio-${Date.now()}`;
    const kind: AtomicEventEntry['kind'] = isListingMode ? 'LAZY_LIST' : 'SELF_MINT';
    const publishedAtIso = new Date().toISOString();
    const validatedPrice = isListingMode
      ? priceValidation.numericValue ?? MIN_LISTING_PRICE_SOL
      : SELF_MINT_TOTAL_SOL;
    const listingPriceSol = Math.max(MIN_LISTING_PRICE_SOL, Number(validatedPrice.toFixed(4)));
    const initialWalletAddress = isListingMode
      ? cleanBeneficiary || publicKey?.toBase58() || 'pending'
      : publicKey?.toBase58() || 'pending';

    const buildStudioEvent = (
      stage: AtomicEventStage,
      detail: string,
      extra?: {
        walletAddress?: string;
        txSignature?: string;
        assetAddress?: string;
      }
    ): AtomicEventEntry => ({
      id: eventId,
      kind,
      stage,
      platformName: MINT_MARKET_PLATFORM_NAME,
      platformLogoUrl: MINT_MARKET_PUBLIC_LOGO_URL,
      editionTitle: cleanName || 'Untitled Artwork',
      editionCode: code,
      amountSol: isListingMode ? listingPriceSol : SELF_MINT_TOTAL_SOL,
      lamports: isListingMode ? Math.round(listingPriceSol * 1_000_000_000) : 25_000_000,
      walletAddress: extra?.walletAddress ?? initialWalletAddress,
      detail,
      txSignature: extra?.txSignature,
      assetAddress: extra?.assetAddress,
      timestampIso: publishedAtIso,
      timestampLabel: 'Just now',
    });

    const pushStageEvent = (
      stage: AtomicEventStage,
      detail: string,
      extra?: {
        walletAddress?: string;
        txSignature?: string;
        assetAddress?: string;
      }
    ): AtomicEventEntry => {
      setLiveStageMsg(stage === 'committed' || stage === 'rolled_back' ? '' : detail);
      const ev = buildStudioEvent(stage, detail, extra);
      onAtomicEvent(ev);
      return ev;
    };

    pushStageEvent(
      'preparing',
      isListingMode ? 'Validating Mint Market listing request...' : 'Validating Self Mint request...'
    );

    if (isListingMode) {
      if (!isSignedIn) {
        const msg = 'Sign in to publish your listing with zero upfront fees.';
        setActionError(msg);
        pushStageEvent('rolled_back', msg);
        onRequireSignIn();
        return;
      }
    } else {
      if (!connected || !publicKey) {
        const msg = 'Connect a Solana wallet to mint directly to your wallet.';
        setActionError(msg);
        pushStageEvent('rolled_back', msg);
        openWalletModal({
          title: 'Connect Solana Wallet',
        });
        return;
      }
      if (machineActionState.isLowBalance && machineActionState.gateNotice) {
        setActionError(machineActionState.gateNotice);
        pushStageEvent('rolled_back', machineActionState.gateNotice);
        return;
      }
    }

    const errors: typeof fieldErrors = {};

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
    if (isListingMode) {
      if (!cleanBeneficiary || !isValidSolanaAddress(cleanBeneficiary)) {
        errors.beneficiaryAddress = 'Enter a valid Solana wallet address.';
      }
      const check = validateListingPriceInput(priceInput, MIN_LISTING_PRICE_SOL);
      if (!check.valid) {
        errors.priceSol =
          check.errorMessage ?? `Minimum listing price is ${MIN_LISTING_PRICE_SOL.toFixed(2)} SOL.`;
      }
    }

    setFieldErrors(errors);
    const orderedErrorKeys: Array<keyof typeof errors> = [
      'media',
      'name',
      'craftedBy',
      'sidenote',
      ...(isListingMode ? (['beneficiaryAddress', 'priceSol'] as const) : []),
    ];
    const firstInvalidKey = orderedErrorKeys.find((k) => Boolean(errors[k]));
    if (firstInvalidKey) {
      const errorCount = orderedErrorKeys.filter((k) => Boolean(errors[k])).length;
      const firstMessage = errors[firstInvalidKey]!;
      const summaryMessage =
        errorCount > 1
          ? `${firstMessage} (${errorCount - 1} other field${errorCount > 2 ? 's' : ''} also need attention.)`
          : firstMessage;
      setActionError(summaryMessage);
      pushStageEvent('rolled_back', summaryMessage);

      if (firstInvalidKey === 'media') {
        artworkStageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (firstInvalidKey === 'beneficiaryAddress') {
        beneficiaryInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        beneficiaryInputRef.current?.focus();
      } else if (firstInvalidKey === 'priceSol') {
        priceInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        priceInputRef.current?.focus();
      } else {
        const wrapEl =
          firstInvalidKey === 'name'
            ? titleWrapRef.current
            : firstInvalidKey === 'craftedBy'
              ? craftedByWrapRef.current
              : sidenoteWrapRef.current;
        wrapEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        wrapEl?.querySelector<HTMLElement>('input, textarea')?.focus();
      }
      return;
    }

    const media = config.uploadedMedia!;
    // In Self Mint mode, recipient is strictly the connected wallet itself (no manual beneficiary field).
    const actorAddress = isListingMode ? cleanBeneficiary : publicKey!.toBase58();
    const listingId = crypto.randomUUID();
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://mintmarket.org';

    setSubmitting(true);
    setMintConfirmation(null);

    try {
      const dupFs = await checkSha256DuplicateInFirestore(media.sha256);
      if (dupFs.duplicate) {
        const dupMsg =
          dupFs.status === 'minted'
            ? 'This 1-of-1 artwork has already been minted.'
            : 'An active Mint Market listing already exists for this artwork.';
        setActionError(dupMsg);
        pushStageEvent('rolled_back', dupMsg, { walletAddress: actorAddress });
        return;
      }

      const authToken = isListingMode ? await getFirebaseIdToken() : undefined;
      if (isListingMode && !authToken) {
        const msg = 'Sign in to publish your listing with zero upfront fees.';
        setActionError(msg);
        pushStageEvent('rolled_back', msg, { walletAddress: actorAddress });
        onRequireSignIn();
        return;
      }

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

      if (isListingMode) {
        let uploadedFreshMediaKey: string | undefined;

        if (!activeMedia.objectKey) {
          if (!activeMedia.dataBase64) {
            throw new Error('Please re-select your artwork file before publishing.');
          }

          setUploadingMedia(true);
          pushStageEvent('preparing', 'Securing artwork media to storage...', {
            walletAddress: actorAddress,
          });

          try {
            let challengeToken: string | undefined;
            let authMessage: string | undefined;
            let authSignatureBase58: string | undefined;

            if (!authToken && connected && publicKey && signMessage) {
              const ch = await fetchServerSecurityChallenge('upload');
              if (ch) {
                challengeToken = ch.challengeToken;
                authMessage = `Mint Market security challenge authorization\nPurpose: upload\nNonce: ${ch.nonce}\nPubkey: ${publicKey.toBase58()}\nTimestamp: ${Date.now()}`;
                const sig = await signMessage(new TextEncoder().encode(authMessage));
                authSignatureBase58 = bs58.encode(sig);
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

        pushStageEvent('signing', 'Verifying and sealing 1-of-1 listing on Mint Market...', {
          walletAddress: actorAddress,
        });

        const metadata = buildStandardMetadataPayload({
          origin,
          listingId,
          name: cleanName,
          symbol: config.symbol,
          sidenote: cleanSidenote,
          craftedBy: cleanCraftedBy,
          nftType: config.nftType,
          beneficiaryAddress: actorAddress,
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
          beneficiaryAddress: actorAddress,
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

        const committedEvent = pushStageEvent(
          'committed',
          `Published ${persistedEdition.title} (${code}) to Mint Market.`,
          { walletAddress: actorAddress }
        );
        await deleteDraftMediaFromIdb(activeMedia.draftMediaId);
        clearPersistedStudioDraft(activeMedia.draftMediaId);
        const currentPersisted = loadPersistedAppState();
        const nextCachedEvents = [
          committedEvent,
          ...currentPersisted.cachedAtomicEvents.filter((e) => e.id !== committedEvent.id),
        ].slice(0, 60);
        savePersistedAppState({
          cachedEditions: [
            persistedEdition,
            ...currentPersisted.cachedEditions.filter((e) => e.id !== persistedEdition.id),
          ],
          cachedAtomicEvents: nextCachedEvents,
          studioConfig: DEFAULT_STUDIO_CONFIG,
        });
        await Promise.race([
          persistAtomicEvent(committedEvent),
          new Promise<void>((resolve) => setTimeout(resolve, 1400)),
        ]);

        onChangeConfig(DEFAULT_STUDIO_CONFIG);
        onLazyListed(persistedEdition);
        const listingPath = getMarketListingPath(persistedEdition);
        const displaySol = computeAllInclusiveBuyerPrice(listingPriceSol, {
          hasArtworkSha256: Boolean(activeMedia.sha256),
        }).finalBuyerSol;
        setMintConfirmation({
          mode: 'mintmarket-listing',
          listingPath,
          message: `Published ${persistedEdition.title} (${code}) on Mint Market (${formatSol(
            displaySol,
            4
          )}).`,
        });
        // Purge all local storage data and states, then reload to render the live listing
        if (typeof window !== 'undefined') {
          try {
            localStorage.clear();
            sessionStorage.clear();
          } catch {
            // Ignore storage access errors
          }
          window.location.assign(listingPath);
        }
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
          beneficiaryAddress: actorAddress,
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
          onStage: (stage, detail) =>
            pushStageEvent(stage, detail, { walletAddress: actorAddress }),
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
        }).catch(async (settleErr) => {
          // The mint ALREADY LANDED on Solana — it cannot be undone. Record the
          // on-chain receipt directly so the ledger never shows this artwork as
          // still mintable, then retry the storage settlement in the background.
          await recordOnChainSettlementReceipt(listingId, {
            buyerPubkey: actorAddress,
            mintedAssetAddress: minted.assetAddress,
            mintTxSignature: minted.txSignature,
            originSite: origin,
            permanentMetadataUri: minted.permanentMetadataUri,
            permanentImageUri: minted.permanentImageUri,
            originPointerMemo: minted.originPointerMemo,
            sha256: activeMedia.sha256,
            kind: 'SELF_MINT',
          }).catch(() => false);

          void reconcileSettlementStorage(listingId, {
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
          }).catch(() => undefined);

          throw settleErr;
        });

        pushStageEvent(
          'committed',
          `Minted ${cleanName} (${code}) directly to wallet.`,
          {
            walletAddress: actorAddress,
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
          beneficiaryAddress: actorAddress,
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
      pushStageEvent('rolled_back', formatted.display, { walletAddress: actorAddress });
    } finally {
      setSubmitting(false);
    }
  };

  const renderPrimaryActionIcon = () => {
    if (config.publishMode === 'mintmarket-listing') {
      return isSignedIn ? <UploadCloud size={15} /> : <LogIn size={15} />;
    }
    return connected ? <Hammer size={15} /> : <Wallet size={15} />;
  };

  const recentStudioEvents = useMemo(() => atomicEvents.slice(0, 6), [atomicEvents]);

  return (
    <div className="mm-page-shell pt-2 pb-[clamp(2.5rem,6vw,4rem)] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-heading text-2xl sm:text-3xl font-bold text-[#1F1916]">
            Mint Machine
          </h1>
          <p className="font-body text-xs sm:text-sm text-[#4B4039]">
            Publish a 1-of-1 edition or mint directly to your wallet. PNG, JPG, WEBP, GIF, SVG or GLB up to 25 MB (minimum 720px).
          </p>
        </div>
      </div>

      {/* 2-Window Tidally Locked Studio Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-[clamp(1.25rem,2.4vw,1.75rem)] items-start">
        {/* Section 1: Artwork Window (tidally locked alongside Details Panel on desktop) */}
        <section
          ref={artworkStageRef}
          aria-label="Artwork Window"
          data-testid="mint-machine-artwork-stage"
          style={{ top: 'var(--mm-nav-clearance, 4.5rem)' }}
          className="lg:col-span-7 lg:sticky lg:self-start lg:h-[calc(100dvh-var(--mm-nav-clearance,4.5rem)-1.75rem)] lg:min-h-[34rem] lg:max-h-[46rem]"
        >
          <div className="mm-glass-card rounded-2xl p-5 sm:p-6 h-full flex flex-col justify-between gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="px-2.5 py-1 rounded-lg bg-[#1F1916] text-[#FFF9FB] font-heading text-xs font-bold shrink-0">
                  MM-{String(nextSequenceNumber).padStart(3, '0')}
                </span>
                <span className="font-heading text-sm font-bold text-[#1F1916] truncate">
                  {config.name.trim() || 'Untitled Artwork'}
                </span>
              </div>
              <div className="flex items-center gap-2 font-heading text-xs font-semibold text-[#1F1916] shrink-0">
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
              className={`mm-glass-well relative flex-1 min-h-[clamp(16rem,38dvh,26rem)] rounded-2xl p-4 sm:p-6 flex flex-col items-center justify-center gap-4 border-2 border-dashed transition-colors ${
                dragActive ? 'border-[#D81B80] bg-[#98E2C6]/25' : 'border-[#1F1916]/15'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,.gif,.svg,.glb,image/png,image/jpeg,image/webp,image/gif,image/svg+xml,model/gltf-binary"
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
                  maxHeightPx={320}
                  maxViewportHeightRatio={0.36}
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
                        : 'Choose PNG / JPG / WEBP / GIF / SVG / GLB'}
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
                  Max 25 MB &middot; &ge; 720px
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
        </section>

        {/* Section 2: Details Panel (tidally locked height, selector on top, internal scroll view, single dynamic CTA at bottom) */}
        <section
          aria-label="Details Panel"
          data-testid="mint-machine-details-panel"
          style={{ top: 'var(--mm-nav-clearance, 4.5rem)' }}
          className="lg:col-span-5 lg:sticky lg:self-start lg:h-[calc(100dvh-var(--mm-nav-clearance,4.5rem)-1.75rem)] lg:min-h-[34rem] lg:max-h-[46rem]"
        >
          <div className="mm-glass-card rounded-2xl h-full flex flex-col overflow-hidden">
            {/* Top Bar: Mode Selector & Auth/Wallet Gate */}
            <div className="shrink-0 p-4 sm:p-5 border-b border-[#1F1916]/12 bg-[#98E2C6]/22 space-y-3">
              <div
                role="tablist"
                aria-label="Publishing Mode"
                className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#E8D8C3]/75 border border-[#FFF8EE]/70"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={config.publishMode === 'mintmarket-listing'}
                  data-testid="mint-mode-listing-tab"
                  onClick={() => {
                    setActionError('');
                    setFieldErrors((prev) => ({
                      ...prev,
                      beneficiaryAddress: undefined,
                      priceSol: undefined,
                    }));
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
                  data-testid="mint-mode-self-mint-tab"
                  onClick={() => {
                    setActionError('');
                    setFieldErrors((prev) => ({
                      ...prev,
                      beneficiaryAddress: undefined,
                      priceSol: undefined,
                    }));
                    onChangeConfig((prev) => ({
                      ...prev,
                      publishMode: 'self-mint',
                    }));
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

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-body text-[11px] text-[#2A221D] leading-snug flex-1 min-w-0">
                  {config.publishMode === 'mintmarket-listing'
                    ? 'No upfront fees — list with your account (8.1% fee only when sold).'
                    : 'Mint directly into your connected wallet for 0.025 SOL.'}
                </p>

                {config.publishMode === 'mintmarket-listing' ? (
                  !isSignedIn ? (
                    <button
                      type="button"
                      onClick={onRequireSignIn}
                      className="px-2.5 py-1 rounded-lg bg-[#1F1916] text-[#FFF9FB] font-heading text-[11px] font-semibold cursor-pointer shrink-0"
                    >
                      Sign In
                    </button>
                  ) : (
                    <span className="font-heading text-[11px] font-semibold text-[#16794F] shrink-0">
                      Signed In
                    </span>
                  )
                ) : !connected ? (
                  <button
                    type="button"
                    onClick={() =>
                      openWalletModal({
                        title: 'Connect Solana Wallet',
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-[#1F1916] text-[#FFF9FB] font-heading text-[11px] font-semibold cursor-pointer shrink-0"
                  >
                    Connect Wallet
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => openWalletModal()}
                    className="font-heading text-[11px] font-semibold text-[#D81B80] hover:underline cursor-pointer shrink-0"
                  >
                    {truncateAddress(publicKey?.toBase58() ?? '', 4, 4)} &middot; Switch
                  </button>
                )}
              </div>
            </div>

            {/* Internal Scroll View for All Artwork & Pricing Controls */}
            <div
              data-testid="mint-machine-details-scroll"
              className="flex-1 min-h-0 lg:overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5"
            >
              {/* Artwork Details */}
              <div className="space-y-4">
                <h2 className="font-heading text-sm font-bold text-[#1F1916]">
                  Artwork Details
                </h2>

                <div ref={titleWrapRef}>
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

                <div ref={craftedByWrapRef}>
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

                <div ref={sidenoteWrapRef}>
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

              {/* Network, Payout & Pricing */}
              <div className="pt-4 border-t border-[#1F1916]/12 space-y-4">
                <h2 className="font-heading text-sm font-bold text-[#1F1916]">
                  {config.publishMode === 'mintmarket-listing'
                    ? 'Network, Payout & Pricing'
                    : 'Network & Minting Fee'}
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
                      className="inline-flex items-center gap-2.5 px-4 py-2 rounded-xl bg-[#1F1916] text-[#FFF9FB] border border-[#FFF8EE]/35 font-heading text-xs font-semibold cursor-pointer shadow-sm"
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

                {config.publishMode === 'mintmarket-listing' ? (
                  <>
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
                        ref={beneficiaryInputRef}
                        id="beneficiary-address-input"
                        data-testid="beneficiary-address-input"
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
                        aria-invalid={
                          Boolean(fieldErrors.beneficiaryAddress) ||
                          (Boolean(beneficiaryTrimmed) && !beneficiaryValid)
                        }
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
                          ref={priceInputRef}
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
                  </>
                ) : (
                  <div className="space-y-2.5" data-testid="self-mint-summary-card">
                    <div className="rounded-xl bg-[#98E2C6]/30 border border-[#FFF8EE]/70 px-3.5 py-2.5 flex items-center justify-between gap-2 font-heading text-xs">
                      <span className="text-[#4B4039]">Mints To</span>
                      <span className="font-bold text-[#1F1916] tabular-nums">
                        {connected && publicKey
                          ? truncateAddress(publicKey.toBase58(), 6, 4)
                          : 'Connected Solana Wallet'}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#98E2C6]/30 border border-[#FFF8EE]/70 px-3.5 py-2.5 flex items-center justify-between gap-2 font-heading text-xs">
                      <span className="text-[#4B4039]">Fixed Minting Fee</span>
                      <span className="font-bold text-[#1F1916] tabular-nums">
                        {SELF_MINT_TOTAL_SOL.toFixed(3)} SOL
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Confirmation Card */}
              {mintConfirmation && (
                <div
                  role="status"
                  className="rounded-xl mm-glass-mint px-4 py-3 space-y-2 border border-[#FFF8EE]/75"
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
                        <span className="text-[#4B4039] font-medium">Receipt:</span>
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

              {/* Live Atomic Events Feed inside Details Scroll View */}
              {recentStudioEvents.length > 0 && (
                <div
                  data-testid="mint-machine-atomic-events"
                  className="pt-4 border-t border-[#1F1916]/12 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-heading text-xs font-bold text-[#1F1916]">
                      Atomic Events
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigateUrl ? onNavigateUrl('/portfolio') : onNavigate('portfolio')
                      }
                      className="font-heading text-[11px] font-semibold text-[#D81B80] hover:underline cursor-pointer"
                    >
                      View All in Portfolio
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {recentStudioEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded-xl bg-[#FFF8EE]/70 border border-[#1F1916]/12 px-3 py-2 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 font-heading text-[11px] font-bold text-[#1F1916]">
                            <span
                              className={
                                ev.stage === 'committed'
                                  ? 'text-[#16794F]'
                                  : ev.stage === 'rolled_back'
                                    ? 'text-[#D81B80]'
                                    : 'text-[#1F1916]'
                              }
                            >
                              {ev.stage === 'committed'
                                ? 'Confirmed'
                                : ev.stage === 'rolled_back'
                                  ? 'Cancelled'
                                  : ev.stage.toUpperCase()}
                            </span>
                            <span className="text-[#6C5E54]">&middot;</span>
                            <span className="truncate">
                              {ev.editionCode} {ev.editionTitle}
                            </span>
                          </div>
                          <p className="font-body text-[11px] text-[#4B4039] leading-snug">
                            {ev.detail}
                          </p>
                        </div>
                        {ev.txSignature && (
                          <ExplorerButtonGroup
                            type="tx"
                            target={ev.txSignature}
                            variant="compact"
                            titlePrefix="View receipt on"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Pinned Bar: Live Status + Single Dynamic Action Button */}
            <div className="shrink-0 p-4 sm:p-5 border-t border-[#1F1916]/12 bg-[#FFF8EE]/75 backdrop-blur-md space-y-2.5">
              {liveStageMsg && submitting && (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-[#FFF8EE]/85 border border-[#1F1916]/12 px-3 py-2">
                  <p className="font-body text-xs text-[#1F1916]">{liveStageMsg}</p>
                  <BrandSignature logoSizeClassName="w-5 h-5" wordmarkSizeClassName="text-[11px]" />
                </div>
              )}

              {actionError && (
                <div
                  role="alert"
                  className="rounded-xl px-3.5 py-2.5 border border-[#D81B80]/40 bg-[#D81B80]/10 font-body text-xs text-[#D81B80] font-medium"
                >
                  {actionError}
                </div>
              )}

              {config.publishMode === 'self-mint' &&
                machineActionState.isLowBalance &&
                machineActionState.gateNotice &&
                !actionError && (
                  <div className="rounded-xl px-3.5 py-2 bg-[#D81B80]/10 border border-[#D81B80]/30 flex items-center gap-2 font-heading text-xs text-[#D81B80]">
                    <AlertCircle size={14} className="shrink-0" />
                    <span>{machineActionState.gateNotice}</span>
                  </div>
                )}

              <button
                type="button"
                disabled={machineActionState.disabled}
                onClick={() => void handlePublishSubmit()}
                data-testid="mint-machine-submit"
                className={`relative overflow-hidden w-full py-3 px-4 rounded-xl font-heading text-xs sm:text-[13px] font-semibold inline-flex items-center justify-between gap-3 cursor-pointer shadow-lg hover:brightness-105 transition-all disabled:opacity-60 ${
                  (config.publishMode === 'mintmarket-listing' && !isSignedIn) ||
                  (config.publishMode === 'self-mint' && !connected)
                    ? 'bg-[#1F1916] text-[#FFF9FB]'
                    : 'bg-[#D81B80] text-[#FFF9FB]'
                }`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  {renderPrimaryActionIcon()}
                  <span className="truncate">{machineActionState.ctaText}</span>
                </span>
                <span
                  data-testid="mint-machine-submit-value"
                  className="px-2.5 py-0.5 rounded-lg bg-[#FFF9FB]/18 text-[#FFF9FB] font-heading text-[11px] font-bold tabular-nums shrink-0"
                >
                  {machineActionState.ctaValueLabel}
                </span>
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
