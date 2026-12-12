import React from 'react';
import { Fish } from 'lucide-react';
import { RARITY_META } from '../types';
import { isFishAvatarUrl, parseFishAvatar } from '../utils/fishAvatar';
import { FishIllustration } from './FishIllustration';

interface UserAvatarProps {
  avatarUrl?: string | null;
  displayName?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'w-6 h-6',
  sm: 'w-8 h-8',
  md: 'w-10 h-10',
  lg: 'w-16 h-16',
};

const SIZE_PX: Record<NonNullable<UserAvatarProps['size']>, number> = {
  xs: 24,
  sm: 32,
  md: 40,
  lg: 64,
};

interface FishAvatarBadgeProps {
  avatarUrl: string;
  size: NonNullable<UserAvatarProps['size']>;
  title?: string;
  className?: string;
}

/** Circular deep-water badge with the fish sprite (Shiny gets an iridescent ring). */
export const FishAvatarBadge: React.FC<FishAvatarBadgeProps> = ({
  avatarUrl,
  size,
  title,
  className = '',
}) => {
  const fish = parseFishAvatar(avatarUrl);
  const px = SIZE_PX[size];
  if (!fish) return null;
  const ringColor = RARITY_META[fish.species.rarity].hex;
  return (
    <div
      title={title ?? (fish.shiny ? `Shiny ${fish.species.name}` : fish.species.name)}
      className={`relative rounded-full overflow-hidden shrink-0 flex items-center justify-center ${className}`}
      style={{
        width: px,
        height: px,
        background: 'radial-gradient(circle at 50% 35%, #12404f 0%, #0a2430 55%, #06141b 100%)',
        boxShadow: fish.shiny
          ? `inset 0 0 0 1.5px rgba(240, 171, 252, 0.75), 0 0 8px rgba(103, 232, 249, 0.35)`
          : `inset 0 0 0 1px ${ringColor}66`,
      }}
    >
      <FishIllustration
        species={fish.species}
        width={px}
        height={px}
        zoom={1.2}
        shiny={fish.shiny}
      />
    </div>
  );
};

const ICON_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'w-3 h-3',
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-7 h-7',
};

export const UserAvatar: React.FC<UserAvatarProps> = ({
  avatarUrl,
  displayName = 'Angler',
  size = 'sm',
  className = '',
}) => {
  if (isFishAvatarUrl(avatarUrl) && parseFishAvatar(avatarUrl)) {
    return (
      <FishAvatarBadge
        avatarUrl={avatarUrl as string}
        size={size}
        title={displayName}
        className={className}
      />
    );
  }

  if (avatarUrl && !isFishAvatarUrl(avatarUrl)) {
    return (
      <img
        src={avatarUrl}
        alt={displayName}
        className={`${SIZE_CLASSES[size]} rounded-full object-cover ring-1 ring-teal-400/30 shrink-0 ${className}`}
      />
    );
  }

  return (
    <div
      title={displayName}
      className={`${SIZE_CLASSES[size]} rounded-full bg-gradient-to-br from-teal-500/25 to-sky-500/20 border border-teal-400/30 flex items-center justify-center text-teal-200 shrink-0 ${className}`}
    >
      <Fish className={ICON_CLASSES[size]} />
    </div>
  );
};

export function formatFocusHours(totalMinutes: number): string {
  const safe = Math.max(0, Math.floor(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return `${hours}h ${mins}m`;
}
