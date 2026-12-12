import React from 'react';

interface ShinyBadgeProps {
  size?: 'xs' | 'sm';
  className?: string;
}

/**
 * Text-only "SHINY" label with an iridescent gradient. Deliberately no star / sparkle
 * glyphs: ★ is reserved for Fish Merge star ranks.
 */
export const ShinyBadge: React.FC<ShinyBadgeProps> = ({ size = 'xs', className = '' }) => (
  <span
    className={`inline-flex items-center rounded-md border border-fuchsia-300/40 bg-gradient-to-r from-cyan-400/15 via-fuchsia-400/15 to-amber-300/15 font-semibold tracking-[0.12em] shrink-0 ${
      size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-1.5 py-px text-[9px]'
    } ${className}`}
  >
    <span className="bg-gradient-to-r from-cyan-200 via-fuchsia-200 to-amber-200 bg-clip-text text-transparent">
      SHINY
    </span>
  </span>
);
