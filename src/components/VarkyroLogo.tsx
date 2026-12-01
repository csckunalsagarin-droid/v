import React from 'react';

interface VarkyroLogoProps {
  variant?: 'light' | 'dark';
  showTagline?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const VarkyroLogo: React.FC<VarkyroLogoProps> = ({
  variant = 'dark',
  showTagline = false,
  size = 'md',
}) => {
  const iconDim = size === 'sm' ? 32 : size === 'lg' ? 50 : 38;
  const wordSize = size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-2xl' : 'text-xl';

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0 select-none">
      <svg
        width={iconDim}
        height={iconDim}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="vkLeftArm" x1="8" y1="10" x2="34" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="50%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#1E40AF" />
          </linearGradient>
          <linearGradient id="vkInnerFold" x1="20" y1="14" x2="36" y2="52" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#60A5FA" />
            <stop offset="100%" stopColor="#1D4ED8" />
          </linearGradient>
          <linearGradient id="vkRightArm" x1="30" y1="54" x2="56" y2="10" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#3B82F6" />
            <stop offset="48%" stopColor="#7C3AED" />
            <stop offset="100%" stopColor="#9333EA" />
          </linearGradient>
          <linearGradient id="vkOrbitalArc" x1="10" y1="40" x2="56" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="55%" stopColor="#818CF8" />
            <stop offset="100%" stopColor="#C084FC" />
          </linearGradient>
        </defs>
        {/* Left cobalt wing */}
        <path d="M9 12H23.5L33.5 40L26.5 53L9 12Z" fill="url(#vkLeftArm)" />
        {/* Inner bevel facet */}
        <path d="M18.5 12H23.5L32.5 37L27.5 41.5L18.5 12Z" fill="url(#vkInnerFold)" opacity="0.7" />
        {/* Right royal-violet wing */}
        <path d="M40.5 12H55L36.5 53H26.5L40.5 12Z" fill="url(#vkRightArm)" />
        {/* Signature orbital swoosh */}
        <path
          d="M8.5 37.5C20 44.5 42 40.5 55.5 23.5"
          stroke="url(#vkOrbitalArc)"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      </svg>

      <div className="flex flex-col leading-none">
        <span
          className={`font-display font-extrabold tracking-tight whitespace-nowrap ${wordSize} ${
            variant === 'light' ? 'text-white' : 'text-slate-900'
          }`}
        >
          {variant === 'light' ? (
            <>
              <span>VARK</span>
              <span className="bg-gradient-to-r from-sky-400 to-violet-400 bg-clip-text text-transparent">
                YRO
              </span>
            </>
          ) : (
            <>
              <span>VARK</span>
              <span className="bg-gradient-to-r from-blue-600 to-violet-600 bg-clip-text text-transparent">
                YRO
              </span>
            </>
          )}
        </span>
        {showTagline && (
          <span
            className={`text-[11px] font-medium tracking-wide whitespace-nowrap mt-1 ${
              variant === 'light' ? 'text-sky-200/90' : 'text-slate-500'
            }`}
          >
            Buy · Sell · Verify · Trust
          </span>
        )}
      </div>
    </div>
  );
};
