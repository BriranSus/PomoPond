import React from 'react';
import { Fish } from 'lucide-react';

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
  if (avatarUrl) {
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
