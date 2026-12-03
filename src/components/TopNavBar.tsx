import { useState } from 'react';
import {
  ArrowUpRightIcon,
  SignInIcon,
  SignOutIcon,
  ThreeBarsIcon,
  XIcon,
} from '@primer/octicons-react';
import type { NavTabId } from '../types/marketplace';

interface TopNavBarProps {
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  isSignedIn: boolean;
  userName: string;
  onAuthClick: () => void;
}

const NAV_ITEMS: Array<{ id: NavTabId; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'docs', label: 'Docs' },
  { id: 'mint-market', label: 'Mint Market' },
  { id: 'mint-machine', label: 'Mint Machine' },
  { id: 'dashboard', label: 'Dashboard' },
];

export function TopNavBar({
  activeTab,
  onSelectTab,
  isSignedIn,
  userName,
  onAuthClick,
}: TopNavBarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSelect = (id: NavTabId) => {
    onSelectTab(id);
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-4 z-40 px-4 sm:px-6 lg:px-8 pt-2">
      <div className="mm-glass-nav max-w-[1340px] mx-auto rounded-2xl px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1 (Left): Logo + Brand Name */}
        <button
          type="button"
          onClick={() => handleSelect('home')}
          className="flex items-center gap-2.5 shrink-0 whitespace-nowrap rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D81B80] cursor-pointer bg-transparent border-0 p-0"
          aria-label="Mint Market Home"
        >
          <span
            className="w-8 h-8 rounded-xl flex items-center justify-center shadow-sm border border-[#FFF8EE]/70"
            style={{
              background:
                'linear-gradient(135deg, #98E2C6 0%, #E8D8C3 55%, rgba(216, 27, 128, 0.28) 100%)',
            }}
            aria-hidden="true"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path
                d="M12 2.5L20 7.2V16.8L12 21.5L4 16.8V7.2L12 2.5Z"
                stroke="#1F1916"
                strokeWidth="1.75"
                strokeLinejoin="round"
              />
              <path
                d="M12 2.5V12M12 12L20 7.2M12 12L4 7.2"
                stroke="#D81B80"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
              <rect x="10" y="10" width="4" height="4" rx="1" fill="#D81B80" />
            </svg>
          </span>
          <span className="font-heading text-base sm:text-lg font-bold tracking-tight text-[#1F1916]">
            Mint <span className="text-[#D81B80]">Market</span>
          </span>
        </button>

        {/* Zone 2 (Center): Single-line Navigation Tabs */}
        <nav
          className="hidden lg:flex items-center justify-center gap-2 xl:gap-4"
          aria-label="Primary Views"
          role="tablist"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSelect(item.id)}
                className={`relative px-3.5 py-2 rounded-xl font-heading text-[13px] font-medium whitespace-nowrap shrink-0 transition-all duration-200 cursor-pointer border ${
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
                <span>{item.label}</span>
                {isActive && (
                  <span
                    className="absolute bottom-1 left-1/2 -translate-x-1/2 w-5 h-[2px] rounded-xs bg-[#D81B80]"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3 (Extreme Right): Sign in / Sign out Rounded-Rectangle Action */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onAuthClick}
            className="relative overflow-hidden inline-flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-xl font-heading text-xs sm:text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-transform duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D81B80]"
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
                    boxShadow: '0 8px 20px -6px rgba(31, 25, 22, 0.45)',
                  }
            }
          >
            <md-ripple></md-ripple>
            {isSignedIn ? (
              <>
                <span className="hidden sm:inline text-[#1F1916]">{userName}</span>
                <span className="text-[#D81B80]">Sign out</span>
                <SignOutIcon size={14} />
              </>
            ) : (
              <>
                <span>Sign in</span>
                <span className="text-[#98E2C6]" aria-hidden="true">
                  <ArrowUpRightIcon size={14} />
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-xl border border-[#FFF8EE]/65 bg-[#E8D8C3]/65 text-[#1F1916] cursor-pointer"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <XIcon size={18} /> : <ThreeBarsIcon size={18} />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <nav
          className="lg:hidden mt-2.5 max-w-[1340px] mx-auto mm-glass-card rounded-2xl p-3 flex flex-col gap-1.5"
          aria-label="Mobile Navigation"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`w-full text-left px-4 py-2.5 rounded-xl font-heading text-sm font-medium flex items-center justify-between cursor-pointer border ${
                  isActive
                    ? 'bg-[#98E2C6]/45 text-[#1F1916] border-[#FFF8EE]/70'
                    : 'bg-transparent text-[#4B4039] border-transparent hover:bg-[#98E2C6]/25'
                }`}
              >
                <span>{item.label}</span>
                {isActive && (
                  <span className="text-xs text-[#D81B80] font-semibold">Active</span>
                )}
              </button>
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
              {isSignedIn ? <SignOutIcon size={16} /> : <SignInIcon size={16} />}
            </button>
          </div>
        </nav>
      )}
    </header>
  );
}
