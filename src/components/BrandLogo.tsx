import { useState } from 'react';

export const ANGILSTECH_LOGO_SRC = '/assets/aistudio/Screenshot_2026-10-20_174432_17f0d1b1.png';
export const COHORT_GROUP_PHOTO_SRC = '/assets/aistudio/Screenshot_2026-12-12_213607_769be1da.png';

interface BrandLogoProps {
  variant?: 'mark' | 'wordmark' | 'trademark';
  size?: 'sm' | 'md' | 'lg';
  inverted?: boolean;
  className?: string;
}

export function BrandLogo({
  variant = 'wordmark',
  size = 'md',
  inverted = false,
  className = '',
}: BrandLogoProps) {
  const [broken, setBroken] = useState(false);

  const tileSizes = {
    sm: 'w-8 h-8 rounded-lg',
    md: 'w-9 h-9 rounded-lg',
    lg: 'w-12 h-12 rounded-xl',
  };

  const plaqueSizes = {
    sm: 'w-20 h-14 rounded-lg',
    md: 'w-24 h-16 rounded-xl',
    lg: 'w-32 h-22 rounded-xl',
  };

  const logoTile = broken ? (
    <div
      className={`${tileSizes[size]} bg-sky-600 text-white font-display font-bold text-xs flex items-center justify-center shrink-0`}
      aria-hidden="true"
    >
      AT
    </div>
  ) : (
    <div
      className={`${tileSizes[size]} relative overflow-hidden bg-white ring-1 ring-slate-200 dark:ring-white/15 shrink-0 shadow-xs`}
    >
      <img
        src={ANGILSTECH_LOGO_SRC}
        alt="angilsTech trademark logo"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="w-full h-full object-contain [clip-path:inset(5%_0_0_0)] p-0.5"
      />
    </div>
  );

  if (variant === 'mark') {
    return <span className={`inline-flex items-center shrink-0 ${className}`}>{logoTile}</span>;
  }

  if (variant === 'trademark') {
    return (
      <div className={`inline-flex items-center gap-3.5 ${className}`}>
        {broken ? (
          <div
            className={`${plaqueSizes[size]} bg-sky-600 text-white font-display font-bold text-lg flex items-center justify-center shrink-0`}
            aria-hidden="true"
          >
            angilsTech
          </div>
        ) : (
          <div
            className={`${plaqueSizes[size]} relative overflow-hidden bg-white ring-1 ring-slate-200 dark:ring-white/15 p-1.5 shrink-0 shadow-sm`}
          >
            <img
              src={ANGILSTECH_LOGO_SRC}
              alt="angilsTech official trademark logo"
              referrerPolicy="no-referrer"
              onError={() => setBroken(true)}
              className="w-full h-full object-contain [clip-path:inset(5%_0_0_0)]"
            />
          </div>
        )}
        <div className="min-w-0">
          <p
            className={`font-display font-semibold tracking-tight leading-tight ${
              inverted ? 'text-white' : 'text-slate-900 dark:text-slate-50'
            } ${size === 'lg' ? 'text-base' : 'text-sm'}`}
          >
            angilsTech<span className="text-[0.65em] align-top ml-0.5 opacity-75">™</span>
          </p>
          <p
            className={`text-xs ${
              inverted ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            C.T.Hub · Cohort 2
          </p>
        </div>
      </div>
    );
  }

  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      {logoTile}
      <span
        className={`font-display text-base font-bold tracking-tight ${
          inverted ? 'text-white' : 'text-slate-900 dark:text-white'
        }`}
      >
        AngilsTech C.T.Hub
      </span>
    </span>
  );
}
