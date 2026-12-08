import { EGG_BY_TIER, SUB_RARITY_WEIGHTS } from '../data/eggs';
import { getSpeciesByRarityAndSubRarity } from '../data/species';
import { FishSpecies, Rarity, RARITY_ORDER, SubRarity } from '../types';

function pickWeighted<T>(entries: Array<{ value: T; weight: number }>): T {
  const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = Math.random() * total;
  for (const entry of entries) {
    roll -= entry.weight;
    if (roll <= 0) {
      return entry.value;
    }
  }
  return entries[entries.length - 1].value;
}

/**
 * 2-Step Weighted Gacha Roll:
 * Step 1: Roll Fish Rarity from the egg tier's probability table.
 * Step 2: Roll Sub-Rarity within that tier (70% Standard, 25% Variant, 5% Rare-in-Tier).
 */
export function rollEggGacha(eggTier: Rarity): FishSpecies {
  const egg = EGG_BY_TIER[eggTier];

  const rolledRarity = pickWeighted<Rarity>(
    RARITY_ORDER.map((rarity) => ({
      value: rarity,
      weight: egg.probabilities[rarity],
    }))
  );

  const rolledSubRarity = pickWeighted<SubRarity>(
    SUB_RARITY_WEIGHTS.map((entry) => ({
      value: entry.subRarity,
      weight: entry.weight,
    }))
  );

  return getSpeciesByRarityAndSubRarity(rolledRarity, rolledSubRarity);
}
