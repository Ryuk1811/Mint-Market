import { useState } from 'react';
import { SignInIcon, XIcon } from '@primer/octicons-react';

interface SignInDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirmSignIn: (handle: string) => void;
}

export function SignInDialog({ open, onClose, onConfirmSignIn }: SignInDialogProps) {
  const [handle, setHandle] = useState('collector.atelier');
  const [passcode, setPasscode] = useState('mint-vault-2026');
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = handle.trim();
    if (!cleaned) {
      setError('Please enter your collector handle.');
      return;
    }
    setError('');
    onConfirmSignIn(cleaned);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1F1916]/25 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="signin-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mm-glass-card w-full max-w-md rounded-2xl p-6 sm:p-7">
        <div className="flex items-start justify-between gap-4 mb-4">
          <h2 id="signin-dialog-title" className="font-heading text-xl font-bold text-[#1F1916]">
            Sign in to Mint Market
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="w-9 h-9 rounded-xl mm-glass-mint text-[#1F1916] flex items-center justify-center cursor-pointer"
          >
            <XIcon size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="collector-handle"
              className="block font-heading text-xs font-medium text-[#1F1916] mb-1.5"
            >
              Collector Handle
            </label>
            <input
              id="collector-handle"
              type="text"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              placeholder="e.g. collector.atelier"
              className="w-full px-4 py-2.5 rounded-xl bg-[#E8D8C3]/55 border border-[#1F1916]/16 font-body text-sm text-[#1F1916] focus:outline-2 focus:outline-[#D81B80]"
            />
          </div>

          <div>
            <label
              htmlFor="collector-key"
              className="block font-heading text-xs font-medium text-[#1F1916] mb-1.5"
            >
              Vault Key
            </label>
            <input
              id="collector-key"
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl bg-[#E8D8C3]/55 border border-[#1F1916]/16 font-heading text-sm text-[#1F1916] focus:outline-2 focus:outline-[#D81B80]"
            />
          </div>

          {error && (
            <p className="font-body text-xs text-[#D81B80] font-medium" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl font-heading text-xs font-medium text-[#4B4039] hover:bg-[#98E2C6]/30 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="relative overflow-hidden inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D81B80] text-[#FFF9FB] font-heading text-xs font-semibold cursor-pointer shadow-md"
            >
              <md-ripple></md-ripple>
              <SignInIcon size={14} />
              <span>Continue</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
