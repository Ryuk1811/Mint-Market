interface BrandLogoProps {
  sizeClassName?: string;
  className?: string;
}

export const MINT_MARKET_LOGO_SRC = '/assets/aistudio/Firefly-2_660698d5.png';

export function BrandLogo({
  sizeClassName = 'w-[2.125rem] h-[2.125rem]',
  className = '',
}: BrandLogoProps) {
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full overflow-hidden shrink-0 select-none drop-shadow-sm ${sizeClassName} ${className}`}
    >
      <img
        src={MINT_MARKET_LOGO_SRC}
        alt="Mint Market Logo"
        width={68}
        height={68}
        className="w-full h-full object-cover scale-[1.21] transition-transform duration-200 group-hover:scale-[1.26]"
      />
    </span>
  );
}

interface BrandWordmarkProps {
  className?: string;
  sizeClassName?: string;
}

export function BrandWordmark({
  className = '',
  sizeClassName = 'text-[clamp(1.05rem,0.95rem+0.35vw,1.25rem)]',
}: BrandWordmarkProps) {
  return (
    <span
      className={`font-heading font-black tracking-tight inline-flex items-baseline select-none ${sizeClassName} ${className}`}
    >
      <span className="text-[#D81B80] tracking-tighter drop-shadow-[0_1px_1px_rgba(216,27,128,0.15)]">
        Mint
      </span>
      <span className="text-[#0E8363] ml-0.5 tracking-tight font-extrabold drop-shadow-[0_1px_1px_rgba(14,131,99,0.15)]">
        Market
      </span>
    </span>
  );
}

interface BrandSignatureProps {
  logoSizeClassName?: string;
  wordmarkSizeClassName?: string;
  className?: string;
}

export function BrandSignature({
  logoSizeClassName = 'w-[2.125rem] h-[2.125rem]',
  wordmarkSizeClassName = 'text-[clamp(1.05rem,0.95rem+0.35vw,1.25rem)]',
  className = '',
}: BrandSignatureProps) {
  return (
    <div className={`group inline-flex items-center gap-[0.625rem] shrink-0 ${className}`}>
      <BrandLogo sizeClassName={logoSizeClassName} />
      <BrandWordmark sizeClassName={wordmarkSizeClassName} />
    </div>
  );
}
