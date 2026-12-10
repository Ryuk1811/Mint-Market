export const MINT_MARKET_PLATFORM_NAME = 'Mint Market';
export const MINT_MARKET_LOGO_SRC = '/assets/mint-market-icon.png';
export const MINT_MARKET_PUBLIC_LOGO_URL = 'https://mintmarket.org/assets/mint-market-logo.png';

interface BrandLogoProps {
  sizeClassName?: string;
  className?: string;
}

export function BrandLogo({
  sizeClassName = 'w-[2.125rem] h-[2.125rem]',
  className = '',
}: BrandLogoProps) {
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full overflow-hidden shrink-0 select-none ${sizeClassName} ${className}`}
    >
      <img
        src={MINT_MARKET_LOGO_SRC}
        alt="Mint Market"
        width={40}
        height={40}
        decoding="async"
        className="w-full h-full object-contain block"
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
      className={`font-heading font-black tracking-tight inline-flex items-baseline select-none whitespace-nowrap ${sizeClassName} ${className}`}
    >
      <span className="text-[#D81B80] tracking-tighter">Mint</span>
      <span className="text-[#0E8363] ml-0.5 tracking-tight font-extrabold">Market</span>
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
    <div className={`inline-flex items-center gap-[0.625rem] shrink-0 whitespace-nowrap ${className}`}>
      <BrandLogo sizeClassName={logoSizeClassName} />
      <BrandWordmark sizeClassName={wordmarkSizeClassName} />
    </div>
  );
}
