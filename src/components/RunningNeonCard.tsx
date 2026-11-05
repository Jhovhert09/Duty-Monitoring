import React, { useState } from 'react';

export type NeonVariant = 'emerald' | 'cyan' | 'purple' | 'amber' | 'fuchsia' | 'indigo' | 'rose';

export interface RunningNeonCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  variant?: NeonVariant;
  enabled?: boolean;
  className?: string;
  innerClassName?: string;
  roundedClassName?: string; // Outer corner radius
  innerRoundedClassName?: string; // Inner container corner radius
  borderThickness?: '1px' | '2px' | '3px';
  interactive?: boolean; // Hover accelerates rotation & brightens bloom
}

const NEON_CONFIGS: Record<
  NeonVariant,
  {
    gradient: string;
    shadow: string;
    glowBloom: string;
    staticBorder: string;
    topGlow: string;
  }
> = {
  emerald: {
    gradient:
      'conic-gradient(from 0deg, transparent 0 240deg, rgba(5,150,105,0.2) 265deg, rgba(16,185,129,0.7) 295deg, rgba(52,211,153,1) 330deg, #a7f3d0 350deg, #ecfdf5 358deg, transparent 360deg)',
    shadow: 'shadow-[0_0_22px_rgba(16,185,129,0.35),0_0_45px_rgba(16,185,129,0.12)]',
    glowBloom: 'rgba(16,185,129,0.85)',
    staticBorder: 'border border-emerald-500/30',
    topGlow: 'bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_12px_rgba(16,185,129,0.9)]',
  },
  cyan: {
    gradient:
      'conic-gradient(from 0deg, transparent 0 240deg, rgba(2,132,199,0.2) 265deg, rgba(14,165,233,0.7) 295deg, rgba(56,189,248,1) 330deg, #bae6fd 350deg, #f0f9ff 358deg, transparent 360deg)',
    shadow: 'shadow-[0_0_22px_rgba(14,165,233,0.35),0_0_45px_rgba(14,165,233,0.12)]',
    glowBloom: 'rgba(14,165,233,0.85)',
    staticBorder: 'border border-sky-500/30',
    topGlow: 'bg-gradient-to-r from-transparent via-sky-400 to-transparent shadow-[0_0_12px_rgba(14,165,233,0.9)]',
  },
  purple: {
    gradient:
      'conic-gradient(from 0deg, transparent 0 240deg, rgba(124,58,237,0.2) 265deg, rgba(168,85,247,0.7) 295deg, rgba(192,132,252,1) 330deg, #f3e8ff 350deg, #faf5ff 358deg, transparent 360deg)',
    shadow: 'shadow-[0_0_22px_rgba(168,85,247,0.35),0_0_45px_rgba(168,85,247,0.12)]',
    glowBloom: 'rgba(168,85,247,0.85)',
    staticBorder: 'border border-purple-500/30',
    topGlow: 'bg-gradient-to-r from-transparent via-purple-400 to-transparent shadow-[0_0_12px_rgba(168,85,247,0.9)]',
  },
  amber: {
    gradient:
      'conic-gradient(from 0deg, transparent 0 240deg, rgba(217,119,6,0.2) 265deg, rgba(245,158,11,0.7) 295deg, rgba(251,191,36,1) 330deg, #fef08a 350deg, #fffbeb 358deg, transparent 360deg)',
    shadow: 'shadow-[0_0_22px_rgba(245,158,11,0.35),0_0_45px_rgba(245,158,11,0.12)]',
    glowBloom: 'rgba(245,158,11,0.85)',
    staticBorder: 'border border-amber-500/30',
    topGlow: 'bg-gradient-to-r from-transparent via-amber-400 to-transparent shadow-[0_0_12px_rgba(245,158,11,0.9)]',
  },
  fuchsia: {
    gradient:
      'conic-gradient(from 0deg, transparent 0 240deg, rgba(192,38,211,0.2) 265deg, rgba(217,70,239,0.7) 295deg, rgba(232,121,249,1) 330deg, #f5d0fe 350deg, #fdf4ff 358deg, transparent 360deg)',
    shadow: 'shadow-[0_0_22px_rgba(217,70,239,0.35),0_0_45px_rgba(217,70,239,0.12)]',
    glowBloom: 'rgba(217,70,239,0.85)',
    staticBorder: 'border border-fuchsia-500/30',
    topGlow: 'bg-gradient-to-r from-transparent via-fuchsia-400 to-transparent shadow-[0_0_12px_rgba(217,70,239,0.9)]',
  },
  indigo: {
    gradient:
      'conic-gradient(from 0deg, transparent 0 240deg, rgba(79,70,229,0.2) 265deg, rgba(99,102,241,0.7) 295deg, rgba(129,140,248,1) 330deg, #e0e7ff 350deg, #eef2ff 358deg, transparent 360deg)',
    shadow: 'shadow-[0_0_22px_rgba(99,102,241,0.35),0_0_45px_rgba(99,102,241,0.12)]',
    glowBloom: 'rgba(99,102,241,0.85)',
    staticBorder: 'border border-indigo-500/30',
    topGlow: 'bg-gradient-to-r from-transparent via-indigo-400 to-transparent shadow-[0_0_12px_rgba(99,102,241,0.9)]',
  },
  rose: {
    gradient:
      'conic-gradient(from 0deg, transparent 0 240deg, rgba(225,29,72,0.2) 265deg, rgba(244,63,94,0.7) 295deg, rgba(251,113,133,1) 330deg, #fecdd3 350deg, #fff1f2 358deg, transparent 360deg)',
    shadow: 'shadow-[0_0_22px_rgba(244,63,94,0.35),0_0_45px_rgba(244,63,94,0.12)]',
    glowBloom: 'rgba(244,63,94,0.85)',
    staticBorder: 'border border-rose-500/30',
    topGlow: 'bg-gradient-to-r from-transparent via-rose-400 to-transparent shadow-[0_0_12px_rgba(244,63,94,0.9)]',
  },
};

export const RunningNeonCard: React.FC<RunningNeonCardProps> = ({
  children,
  variant = 'emerald',
  enabled = true,
  className = '',
  innerClassName = '',
  roundedClassName = 'rounded-2xl',
  innerRoundedClassName = 'rounded-[14px]',
  borderThickness = '2px',
  interactive = true,
  ...rest
}) => {
  const [isHovered, setIsHovered] = useState(false);
  const config = NEON_CONFIGS[variant] || NEON_CONFIGS.emerald;

  const padClass =
    borderThickness === '1px' ? 'p-[1px]' : borderThickness === '3px' ? 'p-[3px]' : 'p-[2px]';

  if (!enabled) {
    return (
      <div
        className={`${roundedClassName} border border-neutral-800 bg-neutral-900 transition-all ${className}`}
        {...rest}
      >
        {children}
      </div>
    );
  }

  return (
    <div
      onMouseEnter={() => {
        if (interactive) setIsHovered(true);
      }}
      onMouseLeave={() => {
        if (interactive) setIsHovered(false);
      }}
      className={`relative ${roundedClassName} ${padClass} overflow-hidden transition-all duration-300 ${config.shadow} ${className}`}
      {...rest}
    >
      {/* 360° Running Neon Light Beam Track */}
      <div
        className={`absolute w-[300%] h-[300%] -left-[100%] -top-[100%] pointer-events-none ${
          isHovered ? 'animate-neon-running-fast' : 'animate-neon-running'
        }`}
        style={{ background: config.gradient }}
      />

      {/* Ambient Luminescent Glow Bloom Aura */}
      <div
        className={`absolute w-[300%] h-[300%] -left-[100%] -top-[100%] pointer-events-none blur-lg transition-opacity duration-300 ${
          isHovered
            ? 'animate-neon-running-fast opacity-95'
            : 'animate-neon-running opacity-70'
        }`}
        style={{ background: config.gradient }}
      />

      {/* Inner Card Content Container */}
      <div
        className={`relative z-10 w-full h-full ${innerRoundedClassName} bg-neutral-900/95 backdrop-blur-md transition-all duration-200 overflow-hidden ${innerClassName}`}
      >
        {children}
      </div>
    </div>
  );
};
