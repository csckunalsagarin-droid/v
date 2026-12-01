import React from 'react';

/**
 * Preserves the exact existing VARKYRO cosmic background and rotates ONLY
 * the existing corner Earth globe smoothly in its original corner position.
 * No extra globes, rings, waves, or full-background rotation are added.
 */
export const AnimatedGlobeBackground: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 overflow-hidden pointer-events-none select-none bg-[#040B1E]"
    >
      {/* Aspect-locked backdrop wrapper pinned to the right corner so the globe aligns 1:1 across viewports */}
      <div className="relative w-full h-full flex items-center justify-end overflow-hidden">
        <div className="relative aspect-video min-w-full min-h-full shrink-0">
          {/* Static cosmic background, stars, network arcs, and skyline */}
          <img
            src="/src/assets/images/hero_varkyro_globe_1796128151812.jpg"
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover block"
          />

          {/* Exact existing corner Earth sphere slice — stationary dark core shield prevents double-ghosting */}
          <div
            className="absolute rounded-full pointer-events-none"
            style={{
              left: '70.8%',
              top: '48%',
              width: '37.125%',
              aspectRatio: '1 / 1',
              transform: 'translate(-50%, -50%)',
              background:
                'radial-gradient(circle, rgba(4,12,36,0.94) 48%, rgba(4,12,36,0.72) 68%, transparent 94%)',
            }}
          />

          {/* Smooth continuous rotation applied ONLY to the existing corner Earth sphere */}
          <div
            className="absolute rounded-full overflow-hidden"
            style={{
              left: '70.8%',
              top: '48%',
              width: '37.125%',
              aspectRatio: '1 / 1',
              transform: 'translate(-50%, -50%)',
              WebkitMaskImage:
                'radial-gradient(circle, #000 56%, rgba(0,0,0,0.85) 74%, transparent 98%)',
              maskImage:
                'radial-gradient(circle, #000 56%, rgba(0,0,0,0.85) 74%, transparent 98%)',
            }}
          >
            <div className="relative w-full h-full animate-varkyro-corner-earth">
              <img
                src="/src/assets/images/hero_varkyro_globe_1796128151812.jpg"
                alt=""
                referrerPolicy="no-referrer"
                className="absolute max-w-none"
                style={{
                  width: '269.36%',
                  height: '151.515%',
                  left: '-140.71%',
                  top: '-22.73%',
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Subtle contrast scrim preserving readability without hiding the corner globe */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#040B1E]/90 via-[#071538]/55 to-[#040B1E]/40" />
    </div>
  );
};
