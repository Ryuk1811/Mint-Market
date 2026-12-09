/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createDefaultAuthorizationCache,
  createDefaultChainSelector,
  createDefaultWalletNotFoundHandler,
  registerMwa,
  SolanaMobileWalletAdapterRemoteWalletName,
  SolanaMobileWalletAdapterWalletName,
} from '@solana-mobile/wallet-standard-mobile';
import type { WalletCapabilities, WalletTypeInfo } from '../types/marketplace';

export interface DetectedUsbHardwareDevice {
  kind: 'ledger' | 'trezor';
  vendorId: number;
  productId: number;
  productName: string;
  authorized: boolean;
}

export interface MobileWalletDeepLink {
  id: string;
  name: string;
  href: string;
  note: string;
}

export const LEDGER_USB_VENDOR_IDS = new Set([0x2c97, 0x2581]);
export const TREZOR_USB_VENDOR_IDS = new Set([0x534c, 0x1209]);

let mwaRegistered = false;

export function ensureMwaRegistered(): void {
  if (mwaRegistered || typeof window === 'undefined') return;
  try {
    registerMwa({
      appIdentity: {
        name: 'Mint Market',
        uri: window.location.origin,
      },
      authorizationCache: createDefaultAuthorizationCache(),
      chains: ['solana:mainnet'],
      chainSelector: createDefaultChainSelector(),
      onWalletNotFound: createDefaultWalletNotFoundHandler(),
    });
    mwaRegistered = true;
  } catch {
    // Non-fatal in desktop browsers or restricted contexts without MWA host handler
  }
}

export function resolveLedgerProductName(
  productId?: number,
  rawProductName?: string
): string {
  if (rawProductName && rawProductName.trim()) {
    return rawProductName.trim();
  }
  const high = typeof productId === 'number' ? productId >> 8 : 0;
  if (productId === 0x0001 || high === 0x10) return 'Ledger Nano S';
  if (productId === 0x0004 || high === 0x40) return 'Ledger Nano X';
  if (productId === 0x0005 || high === 0x50) return 'Ledger Nano S Plus';
  if (productId === 0x0006 || high === 0x60) return 'Ledger Stax';
  if (productId === 0x0007 || high === 0x70) return 'Ledger Flex';
  return 'Ledger Hardware Wallet';
}

export function resolveTrezorProductName(
  productId?: number,
  rawProductName?: string
): string {
  if (rawProductName && rawProductName.trim()) {
    return rawProductName.trim();
  }
  if (productId === 0x0001) return 'Trezor Model One';
  if (productId === 0x53c1) return 'Trezor Model T / Safe';
  if (productId === 0x53c0) return 'Trezor Bootloader';
  return 'Trezor Hardware Wallet';
}

export function detectBrowserBuiltinWalletName(): string | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    solana?: {
      isBraveWallet?: boolean;
      isOpera?: boolean;
      isCoinbaseWallet?: boolean;
      isTrust?: boolean;
      isTrustWallet?: boolean;
      isPhantom?: boolean;
    };
    braveSolana?: unknown;
    opera?: unknown;
  };
  const nav = navigator as unknown as {
    brave?: { isBrave?: () => Promise<boolean> };
  };

  if (win.braveSolana || win.solana?.isBraveWallet || nav.brave) {
    return 'Brave Wallet';
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (win.solana?.isOpera || win.opera || /\bOPR\//i.test(ua)) {
    return 'Opera Crypto Wallet';
  }
  if (win.solana?.isTrust || win.solana?.isTrustWallet) {
    return 'Trust Wallet';
  }
  if (win.solana?.isCoinbaseWallet) {
    return 'Coinbase Wallet';
  }
  return null;
}

export function detectWalletCapabilities(): WalletCapabilities {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      webHidSupported: false,
      webHidBlockedByPolicy: false,
      webUsbSupported: false,
      webAuthnSupported: false,
      indexedDbSupported: false,
      isEmbeddedIframe: false,
      isMobileBrowser: false,
      isSecureContext: false,
      browserBuiltinName: null,
    };
  }

  let isEmbeddedIframe = false;
  try {
    isEmbeddedIframe = window.self !== window.top;
  } catch {
    isEmbeddedIframe = true;
  }

  const navAny = navigator as unknown as { hid?: unknown; usb?: unknown };
  const webHidSupported = Boolean(navAny.hid && window.isSecureContext);
  const webUsbSupported = Boolean(navAny.usb && window.isSecureContext);

  let webHidBlockedByPolicy = false;
  if (isEmbeddedIframe && typeof document !== 'undefined') {
    const docPolicy = document as unknown as {
      permissionsPolicy?: { allowsFeature?: (name: string) => boolean };
      featurePolicy?: { allowsFeature?: (name: string) => boolean };
    };
    const policy = docPolicy.permissionsPolicy ?? docPolicy.featurePolicy;
    if (policy && typeof policy.allowsFeature === 'function') {
      try {
        webHidBlockedByPolicy = policy.allowsFeature('hid') === false;
      } catch {
        webHidBlockedByPolicy = false;
      }
    }
  }

  const ua = navigator.userAgent || '';
  const isMobileBrowser = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);

  return {
    webHidSupported,
    webHidBlockedByPolicy,
    webUsbSupported,
    webAuthnSupported:
      typeof PublicKeyCredential !== 'undefined' && Boolean(navigator.credentials),
    indexedDbSupported: typeof indexedDB !== 'undefined',
    isEmbeddedIframe,
    isMobileBrowser,
    isSecureContext: Boolean(window.isSecureContext),
    browserBuiltinName: detectBrowserBuiltinWalletName(),
  };
}

export async function probeAuthorizedUsbHardware(): Promise<DetectedUsbHardwareDevice[]> {
  if (typeof navigator === 'undefined') return [];
  const results: DetectedUsbHardwareDevice[] = [];
  const seen = new Set<string>();

  const navAny = navigator as unknown as {
    hid?: {
      getDevices?: () => Promise<
        Array<{ vendorId: number; productId: number; productName?: string }>
      >;
    };
    usb?: {
      getDevices?: () => Promise<
        Array<{ vendorId: number; productId: number; productName?: string }>
      >;
    };
  };

  if (navAny.hid?.getDevices) {
    try {
      const hidDevices = await navAny.hid.getDevices();
      for (const dev of hidDevices) {
        if (LEDGER_USB_VENDOR_IDS.has(dev.vendorId)) {
          const key = `ledger:${dev.vendorId}:${dev.productId}`;
          if (!seen.has(key)) {
            seen.add(key);
            results.push({
              kind: 'ledger',
              vendorId: dev.vendorId,
              productId: dev.productId,
              productName: resolveLedgerProductName(dev.productId, dev.productName),
              authorized: true,
            });
          }
        } else if (TREZOR_USB_VENDOR_IDS.has(dev.vendorId)) {
          const key = `trezor:${dev.vendorId}:${dev.productId}`;
          if (!seen.has(key)) {
            seen.add(key);
            results.push({
              kind: 'trezor',
              vendorId: dev.vendorId,
              productId: dev.productId,
              productName: resolveTrezorProductName(dev.productId, dev.productName),
              authorized: true,
            });
          }
        }
      }
    } catch {
      // Permission policy may restrict navigator.hid.getDevices() inside embedded frames
    }
  }

  if (navAny.usb?.getDevices) {
    try {
      const usbDevices = await navAny.usb.getDevices();
      for (const dev of usbDevices) {
        if (TREZOR_USB_VENDOR_IDS.has(dev.vendorId)) {
          const key = `trezor:${dev.vendorId}:${dev.productId}`;
          if (!seen.has(key)) {
            seen.add(key);
            results.push({
              kind: 'trezor',
              vendorId: dev.vendorId,
              productId: dev.productId,
              productName: resolveTrezorProductName(dev.productId, dev.productName),
              authorized: true,
            });
          }
        } else if (LEDGER_USB_VENDOR_IDS.has(dev.vendorId)) {
          const key = `ledger:${dev.vendorId}:${dev.productId}`;
          if (!seen.has(key)) {
            seen.add(key);
            results.push({
              kind: 'ledger',
              vendorId: dev.vendorId,
              productId: dev.productId,
              productName: resolveLedgerProductName(dev.productId, dev.productName),
              authorized: true,
            });
          }
        }
      }
    } catch {
      // Ignore WebUSB probe failures in restricted frames
    }
  }

  return results;
}

export function getMobileWalletDeepLinks(currentUrl?: string): MobileWalletDeepLink[] {
  const targetUrl =
    currentUrl ||
    (typeof window !== 'undefined' ? window.location.href : 'https://mintmarket.org');
  const encodedUrl = encodeURIComponent(targetUrl);
  const originRef =
    typeof window !== 'undefined'
      ? encodeURIComponent(window.location.origin)
      : encodeURIComponent('https://mintmarket.org');

  return [
    {
      id: 'phantom-mobile',
      name: 'Phantom Mobile App',
      href: `https://phantom.app/ul/browse/${encodedUrl}?ref=${originRef}`,
      note: 'Opens Mint Market inside Phantom iOS / Android',
    },
    {
      id: 'solflare-mobile',
      name: 'Solflare Mobile App',
      href: `https://solflare.com/ul/v1/browse/${encodedUrl}?ref=${originRef}`,
      note: 'Opens Mint Market inside Solflare iOS / Android',
    },
    {
      id: 'backpack-mobile',
      name: 'Backpack Mobile App',
      href: `https://backpack.app/ul/browse/${encodedUrl}?ref=${originRef}`,
      note: 'Opens Mint Market inside Backpack mobile',
    },
  ];
}

export function isMwaAdapterName(name?: string | null): boolean {
  if (!name) return false;
  return (
    name === SolanaMobileWalletAdapterWalletName ||
    name === SolanaMobileWalletAdapterRemoteWalletName ||
    name.toLowerCase().includes('mobile wallet adapter')
  );
}

export function isBrowserBuiltinAdapterName(
  name?: string | null,
  capabilities?: WalletCapabilities
): boolean {
  if (!name) return false;
  const lower = name.toLowerCase();
  if (lower.includes('brave') || lower.includes('opera')) {
    return true;
  }
  if (capabilities?.browserBuiltinName) {
    const detectedLower = capabilities.browserBuiltinName.toLowerCase();
    return lower === detectedLower || lower.includes(detectedLower.split(' ')[0]);
  }
  return false;
}

export interface ClassifyConnectedWalletInput {
  kind: 'extension' | 'hardware-ledger' | 'hardware-trezor' | 'local-vault';
  adapterName?: string | null;
  deviceModel?: string;
  derivationPath?: string;
  hardwareBridgeVendor?: 'ledger' | 'trezor' | null;
  capabilities?: WalletCapabilities;
  usbHardwareDevices?: readonly DetectedUsbHardwareDevice[];
  passkeyProtected?: boolean;
}

export function classifyConnectedWallet(
  input: ClassifyConnectedWalletInput
): WalletTypeInfo {
  if (input.kind === 'hardware-ledger') {
    return {
      category: 'hardware-device',
      channel: 'webhid-ledger',
      providerName: input.deviceModel || 'Ledger Hardware Wallet',
      tagLabel: 'Hardware Wallet · USB WebHID',
      shortTag: 'Ledger USB',
      deviceModel: input.deviceModel,
      derivationPath: input.derivationPath,
      isHardware: true,
      supportsOffchainSignMessage: true,
    };
  }

  if (input.kind === 'hardware-trezor') {
    return {
      category: 'hardware-device',
      channel: 'trezor-connect',
      providerName: input.deviceModel || 'Trezor Hardware Wallet',
      tagLabel: 'Hardware Wallet · Trezor Connect',
      shortTag: 'Trezor',
      deviceModel: input.deviceModel,
      derivationPath: input.derivationPath,
      isHardware: true,
      supportsOffchainSignMessage: true,
    };
  }

  if (input.kind === 'local-vault') {
    return {
      category: 'on-device-soft',
      channel: 'local-encrypted-vault',
      providerName: input.passkeyProtected
        ? 'Encrypted Local Vault (Passkey Ready)'
        : 'Encrypted Local Vault',
      tagLabel: 'On-Device · Encrypted Local Vault',
      shortTag: 'Local Vault',
      derivationPath: input.derivationPath,
      isHardware: false,
      supportsOffchainSignMessage: true,
    };
  }

  const adapterName = input.adapterName?.trim() || 'Solana Extension';

  if (isMwaAdapterName(adapterName)) {
    return {
      category: 'on-device-soft',
      channel: 'mobile-wallet-adapter',
      providerName: adapterName,
      tagLabel: 'On-Device · Mobile Wallet (MWA)',
      shortTag: 'Mobile Wallet',
      isHardware: false,
      supportsOffchainSignMessage: true,
    };
  }

  if (input.hardwareBridgeVendor === 'ledger' || input.hardwareBridgeVendor === 'trezor') {
    const hardwareLabel =
      input.hardwareBridgeVendor === 'ledger' ? 'Ledger Bridge' : 'Trezor Bridge';
    const matchingUsb = input.usbHardwareDevices?.find(
      (d) => d.kind === input.hardwareBridgeVendor
    );
    return {
      category: 'hardware-bridge',
      channel: 'hardware-extension-bridge',
      providerName: matchingUsb
        ? `${matchingUsb.productName} via ${adapterName}`
        : `${hardwareLabel} via ${adapterName}`,
      tagLabel: 'Hardware via Extension Bridge',
      shortTag: hardwareLabel,
      deviceModel: matchingUsb?.productName,
      isHardware: true,
      supportsOffchainSignMessage: true,
      bridgeBackedBy: adapterName,
    };
  }

  if (isBrowserBuiltinAdapterName(adapterName, input.capabilities)) {
    return {
      category: 'on-device-soft',
      channel: 'browser-built-in',
      providerName: adapterName,
      tagLabel: 'On-Device · Browser Built-in',
      shortTag: 'Browser Wallet',
      isHardware: false,
      supportsOffchainSignMessage: true,
    };
  }

  return {
    category: 'web-extension',
    channel: 'wallet-standard-extension',
    providerName: adapterName,
    tagLabel: 'Web Extension Wallet',
    shortTag: 'Extension',
    isHardware: false,
    supportsOffchainSignMessage: true,
  };
}
