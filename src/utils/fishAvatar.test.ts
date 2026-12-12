import { describe, expect, it } from 'vitest';
import { isFishAvatarUnlocked, parseFishAvatar, toFishAvatarUrl } from './fishAvatar';

describe('fish avatars', () => {
  it('round-trips avatar urls', () => {
    expect(toFishAvatarUrl('guppy', false)).toBe('fish:guppy');
    expect(toFishAvatarUrl('guppy', true)).toBe('fish:guppy:shiny');
    expect(parseFishAvatar('fish:guppy')).toMatchObject({ shiny: false, species: { id: 'guppy' } });
    expect(parseFishAvatar('fish:covenant-dragon:shiny')).toMatchObject({
      shiny: true,
      species: { id: 'covenant-dragon' },
    });
  });

  it('rejects anything else', () => {
    expect(parseFishAvatar(null)).toBeNull();
    expect(parseFishAvatar('https://x/avatars/a.png')).toBeNull();
    expect(parseFishAvatar('fish:unknown')).toBeNull();
    expect(parseFishAvatar('fish:guppy:gold')).toBeNull();
  });

  it('unlock rules mirror the server trigger', () => {
    const dex = {
      guppy: { discovered: true, maxStars: 1 as const, totalHatched: 1 },
      clownfish: { discovered: true, maxStars: 1 as const, totalHatched: 2, hasShiny: true },
    };
    expect(isFishAvatarUnlocked(dex, 'guppy', false)).toBe(true);
    expect(isFishAvatarUnlocked(dex, 'guppy', true)).toBe(false);
    expect(isFishAvatarUnlocked(dex, 'clownfish', true)).toBe(true);
    expect(isFishAvatarUnlocked(dex, 'koi', false)).toBe(false);
  });
});
