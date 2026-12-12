import React from 'react';
import { MusicStatus } from '../../room/roomProtocol';
import { UserAvatar } from '../UserAvatar';

interface HeadsetAvatarProps {
  avatarUrl: string | null;
  displayName: string;
  /** Null: no headset (not listening to YouTube) */
  headsetColor: string | null;
  musicStatus: MusicStatus;
  size?: 'sm' | 'md';
}

const BOX: Record<NonNullable<HeadsetAvatarProps['size']>, number> = { sm: 32, md: 40 };

export function musicStatusLabel(status: MusicStatus): string {
  if (status === 'host_sync') return 'Listening to the room music';
  if (status === 'own_music') return 'Listening to their own YouTube music';
  return 'Not listening to YouTube';
}

/**
 * A participant avatar (custom photo or unlockable fish) with a coloured headset drawn
 * over it while they listen to YouTube / YouTube Music.
 */
export const HeadsetAvatar: React.FC<HeadsetAvatarProps> = ({
  avatarUrl,
  displayName,
  headsetColor,
  musicStatus,
  size = 'md',
}) => {
  const px = BOX[size];
  return (
    <span
      className="relative inline-flex shrink-0"
      style={{ width: px, height: px }}
      title={`${displayName} · ${musicStatusLabel(musicStatus)}`}
    >
      <UserAvatar avatarUrl={avatarUrl} displayName={displayName} size={size} />
      {headsetColor && (
        <svg
          viewBox="0 0 48 48"
          aria-hidden="true"
          className="absolute pointer-events-none transition-opacity duration-300"
          style={{
            left: -px * 0.14,
            top: -px * 0.16,
            width: px * 1.28,
            height: px * 1.28,
            filter: `drop-shadow(0 0 3px ${headsetColor}99)`,
          }}
        >
          {/* Headband */}
          <path
            d="M7.5 27 V22.5 a16.5 16.5 0 0 1 33 0 V27"
            fill="none"
            stroke={headsetColor}
            strokeWidth="3.4"
            strokeLinecap="round"
          />
          {/* Ear cups */}
          <rect x="2.5" y="23" width="8.5" height="13.5" rx="3.8" fill={headsetColor} />
          <rect x="37" y="23" width="8.5" height="13.5" rx="3.8" fill={headsetColor} />
          <rect x="5" y="26" width="3.4" height="7.5" rx="1.7" fill="#06141b" opacity="0.35" />
          <rect x="39.6" y="26" width="3.4" height="7.5" rx="1.7" fill="#06141b" opacity="0.35" />
        </svg>
      )}
    </span>
  );
};
