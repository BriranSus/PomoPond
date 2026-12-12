import { SPECIES_BY_ID } from '../data/species';
import { FishdexEntry, FishSpecies } from '../types';

/**
 * Fish profile pictures are stored in profiles.avatar_url as "fish:<speciesId>" or
 * "fish:<speciesId>:shiny" (custom uploads stay storage URLs). The server only accepts
 * fish the user has discovered (and owned as a Shiny for the Shiny variant).
 */
export interface FishAvatar {
  species: FishSpecies;
  shiny: boolean;
}

const FISH_AVATAR_RE = /^fish:([a-z0-9-]{1,40})(:shiny)?$/;

export function parseFishAvatar(avatarUrl: string | null | undefined): FishAvatar | null {
  if (!avatarUrl) return null;
  const m = FISH_AVATAR_RE.exec(avatarUrl);
  if (!m) return null;
  const species = SPECIES_BY_ID[m[1]];
  return species ? { species, shiny: Boolean(m[2]) } : null;
}

export function isFishAvatarUrl(avatarUrl: string | null | undefined): boolean {
  return typeof avatarUrl === 'string' && avatarUrl.startsWith('fish:');
}

export function toFishAvatarUrl(speciesId: string, shiny: boolean): string {
  return shiny ? `fish:${speciesId}:shiny` : `fish:${speciesId}`;
}

/** Whether the user may pick this fish avatar (mirrors the server-side trigger). */
export function isFishAvatarUnlocked(
  fishdex: Record<string, FishdexEntry>,
  speciesId: string,
  shiny: boolean
): boolean {
  const entry = fishdex[speciesId];
  if (!entry?.discovered) return false;
  return shiny ? entry.hasShiny === true : true;
}
