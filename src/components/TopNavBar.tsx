import { useEffect, useRef, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import {
  ArrowUpRight,
  Check,
  Copy,
  LogIn,
  LogOut,
  Menu,
  RefreshCw,
  Wallet,
  X,
} from 'lucide-react';
import type { NavTabId } from '../types/marketplace';
import { getNavTabPath } from '../lib/routes';
import { formatSol, truncateAddress } from '../utils/marketplaceLogic';
import { computeDynamicShellClearancePx } from '../utils/responsiveScale';
import { useSolanaSession } from './SolanaWalletProvider';

import { BrandSignature } from './BrandIdentity';

interface TopNavBarProps {
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  onNavigateUrl?: (url: string) => void;
  isSignedIn: boolean;
  userName: string;
  onAuthClick: () => void;
}

const NAV_ITEMS: Array<{ id: NavTabId; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'docs', label: 'Docs' },
  { id: 'mint-market', label: 'Mint Market' },
  { id: 'mint-machine', label: 'Mint Machine' },
  { id: 'portfolio', label: 'Portfolio' },
];

export function TopNavBar({
  activeTab,
  onSelectTab,
  onNavigateUrl,
  isSignedIn,
  userName,
  onAuthClick,
}: TopNavBarProps) {
  const { publicKey, connected, wallet, disconnect } = useWallet();
  const {
    solBalance,
    setWalletModalOpen,
    refreshWalletData,
  } = useSolanaSession();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const headerNode = headerRef.current;
    if (!headerNode) return;

    const updateClearance = () => {
      const rect = headerNode.getBoundingClientRect();
      if (rect.height > 0) {
        const px = computeDynamicShellClearancePx(rect.height, 8);
        document.documentElement.style.setProperty('--mm-nav-clearance', `${px}px`);
      }
    };

    updateClearance();
    window.addEventListener('resize', updateClearance);

    if (typeof ResizeObserver === 'undefined') {
      return () => window.removeEventListener('resize', updateClearance);
    }

    const observer = new ResizeObserver(updateClearance);
    observer.observe(headerNode);
    return () => {
      window.removeEventListener('resize', updateClearance);
      observer.disconnect();
    };
  }, [mobileMenuOpen, connected]);

  const address = connected && publicKey ? publicKey.toBase58() : '';
  const balanceText =
    solBalance === null ? '-- SOL' : formatSol(solBalance, 3);
  const activeWalletLabel = connected ? wallet?.adapter.name : undefined;

  const handleDisconnect = () => {
    void disconnect();
  };

  const handleCopy = async () => {
    if (!address) return;
    await navigator.clipboard.writeText(address);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleSelect = (id: NavTabId) => {
    if (onNavigateUrl) {
      onNavigateUrl(getNavTabPath(id));
    } else {
      onSelectTab(id);
    }
    setMobileMenuOpen(false);
  };

  const handleNavAnchorClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    id: NavTabId
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      setMobileMenuOpen(false);
      return;
    }
    e.preventDefault();
    handleSelect(id);
  };

  return (
    <header
      ref={headerRef}
      className="fixed top-0 left-0 right-0 z-50 px-[clamp(0.75rem,2.4vw,2rem)] pt-3 pb-1.5 bg-transparent pointer-events-none"
    >
      <div className="mm-glass-nav max-w-[var(--mm-shell-max,min(94vw,86rem))] mx-auto rounded-2xl px-[clamp(0.875rem,2vw,1.5rem)] py-2 flex items-center justify-between gap-[clamp(0.5rem,1.8vw,1.5rem)] pointer-events-auto shadow-lg">
        {/* Zone 1 (Left): 1x Logo + Brand Wordmark */}
        <a
          href="/"
          onClick={(e) => handleNavAnchorClick(e, 'home')}
          className="flex items-center shrink-0 whitespace-nowrap rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D81B80] cursor-pointer no-underline p-0"
          aria-label="Mint Market Home"
        >
          <BrandSignature />
        </a>

        {/* Zone 2 (Center): Single-line Navigation Tabs */}
        <nav
          className="hidden lg:flex items-center justify-center gap-1.5 xl:gap-3"
          aria-label="Primary Views"
          role="tablist"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <a
                key={item.id}
                href={getNavTabPath(item.id)}
                role="tab"
                aria-selected={isActive}
                onClick={(e) => handleNavAnchorClick(e, item.id)}
                className={`relative px-3 py-2 rounded-xl font-heading text-[13px] font-medium whitespace-nowrap shrink-0 transition-all duration-200 cursor-pointer border no-underline ${
                  isActive
                    ? 'text-[#1F1916] border-[#FFF8EE]/75 shadow-sm'
                    : 'text-[#4B4039] hover:text-[#1F1916] border-transparent hover:bg-[#98E2C6]/25'
                }`}
                style={
                  isActive
                    ? {
                        background:
                          'linear-gradient(135deg, rgba(152, 226, 198, 0.56) 0%, rgba(232, 216, 195, 0.64) 100%)',
                      }
                    : undefined
                }
              >
                <md-ripple></md-ripple>
                <span className="relative inline-block">
                  <span>{item.label}</span>
                  {isActive && (
                    <span
                      data-testid={`nav-underline-${item.id}`}
                      className="absolute left-0 right-0 -bottom-1 h-[2px] rounded-xs bg-[#D81B80] transition-all duration-200"
                      aria-hidden="true"
                    />
                  )}
                </span>
              </a>
            );
          })}
        </nav>

        {/* Zone 3 (Extreme Right): Wallet Connection & Auth Actions */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* Wallet Button */}
          {connected && address ? (
            <div className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E8D8C3]/70 border border-[#FFF8EE]/65 font-heading text-xs text-[#1F1916]">
              <button
                type="button"
                onClick={() => setWalletModalOpen(true)}
                className="font-bold text-[#D81B80] tabular-nums cursor-pointer bg-transparent border-0 p-0"
                title="Manage wallets"
              >
                {balanceText}
              </button>
              <span className="text-[#6C5E54]" aria-hidden="true">&middot;</span>
              <button
                type="button"
                onClick={() => setWalletModalOpen(true)}
                className="font-medium truncate max-w-[90px] cursor-pointer bg-transparent border-0 p-0 text-[#1F1916]"
                title="Switch or manage wallets"
              >
                {activeWalletLabel ? `${activeWalletLabel}: ` : ''}
                {truncateAddress(address, 3, 3)}
              </button>
              <button
                type="button"
                onClick={() => void handleCopy()}
                aria-label="Copy wallet address"
                className="p-1 hover:text-[#D81B80] cursor-pointer"
              >
                {copied ? <Check size={12} /> : <Copy size={12} />}
              </button>
              <button
                type="button"
                onClick={() => void refreshWalletData()}
                aria-label="Refresh balance"
                className="p-1 hover:text-[#D81B80] cursor-pointer"
              >
                <RefreshCw size={12} />
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                aria-label="Disconnect wallet"
                className="p-1 hover:text-[#D81B80] cursor-pointer text-[#D81B80]"
              >
                <X size={12} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setWalletModalOpen(true)}
              data-testid="navbar-connect-wallet"
              className="hidden sm:inline-flex relative overflow-hidden items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#98E2C6]/65 hover:bg-[#98E2C6]/90 border border-[#FFF8EE]/70 font-heading text-xs font-semibold text-[#1F1916] cursor-pointer whitespace-nowrap shadow-xs transition-all"
            >
              <md-ripple></md-ripple>
              <Wallet size={13} />
              <span>Connect Wallet</span>
            </button>
          )}

          {/* Sign In / Out Button */}
          <button
            type="button"
            onClick={onAuthClick}
            className="relative overflow-hidden inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-xl font-heading text-xs sm:text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-transform duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D81B80]"
            style={
              isSignedIn
                ? {
                    background:
                      'linear-gradient(135deg, rgba(152, 226, 198, 0.65) 0%, rgba(232, 216, 195, 0.72) 100%)',
                    color: '#1F1916',
                    border: '1px solid rgba(31, 25, 22, 0.16)',
                  }
                : {
                    background: '#1F1916',
                    color: '#FFF9FB',
                    border: '1px solid rgba(255, 248, 238, 0.25)',
                    boxShadow: '0 6px 16px -4px rgba(31, 25, 22, 0.35)',
                  }
            }
          >
            <md-ripple></md-ripple>
            {isSignedIn ? (
              <>
                <span className="hidden md:inline text-[#1F1916]">{userName}</span>
                <span className="text-[#D81B80]">Sign out</span>
                <LogOut size={13} />
              </>
            ) : (
              <>
                <span>Sign in</span>
                <span className="text-[#98E2C6]" aria-hidden="true">
                  <ArrowUpRight size={13} />
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl border border-[#FFF8EE]/65 bg-[#E8D8C3]/65 text-[#1F1916] cursor-pointer"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <nav
          className="lg:hidden mt-2 max-w-[1380px] mx-auto mm-glass-card rounded-2xl p-3 flex flex-col gap-1.5 shadow-xl pointer-events-auto"
          aria-label="Mobile Navigation"
        >
          {connected && address ? (
            <div className="px-3 py-2.5 rounded-xl bg-[#E8D8C3]/70 border border-[#FFF8EE]/70 flex items-center justify-between gap-2 font-heading text-xs">
              <span className="font-bold text-[#D81B80]">
                {balanceText}
              </span>
              <span className="text-[#1F1916] truncate">{truncateAddress(address, 4, 4)}</span>
              <button
                type="button"
                onClick={handleDisconnect}
                className="text-[#D81B80] font-semibold cursor-pointer"
              >
                Disconnect
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setWalletModalOpen(true);
              }}
              className="w-full px-4 py-2.5 rounded-xl bg-[#98E2C6]/70 text-[#1F1916] font-heading text-xs font-semibold text-center cursor-pointer"
            >
              Connect Wallet
            </button>
          )}

          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <a
                key={item.id}
                href={getNavTabPath(item.id)}
                onClick={(e) => handleNavAnchorClick(e, item.id)}
                className={`w-full text-left px-4 py-2.5 rounded-xl font-heading text-sm font-medium flex items-center justify-between cursor-pointer border no-underline ${
                  isActive
                    ? 'bg-[#98E2C6]/45 text-[#1F1916] border-[#FFF8EE]/70'
                    : 'bg-transparent text-[#4B4039] border-transparent hover:bg-[#98E2C6]/25'
                }`}
              >
                <span>{item.label}</span>
                {isActive && (
                  <span className="text-xs text-[#D81B80] font-semibold">Active</span>
                )}
              </a>
            );
          })}
          <div className="pt-1 border-t border-[#1F1916]/10 mt-1">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onAuthClick();
              }}
              className="w-full px-4 py-2.5 rounded-xl font-heading text-sm font-semibold text-[#D81B80] flex items-center justify-between cursor-pointer hover:bg-[#98E2C6]/25"
            >
              <span>{isSignedIn ? `Sign out (${userName})` : 'Sign in to Mint Market'}</span>
              {isSignedIn ? <LogOut size={16} /> : <LogIn size={16} />}
            </button>
          </div>
        </nav>
      )}
    </header>
  );
}
