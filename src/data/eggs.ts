import { EggTierConfig, Rarity } from '../types';

export const EGG_TIERS: EggTierConfig[] = [
  {
    tier: 'common',
    name: 'Common Egg',
    cost: 100,
    incubationMinutes: 25,
    description: 'Accessible shallow-water egg. Hatches in one standard focus session.',
    probabilities: {
      common: 90.0,
      uncommon: 8.0,
      rare: 1.5,
      epic: 0.4,
      legendary: 0.1,
    },
  },
  {
    tier: 'uncommon',
    name: 'Uncommon Egg',
    cost: 600,
    incubationMinutes: 50,
    description: 'Reef-dwelling specimen with balanced odds for colorful swimmers.',
    probabilities: {
      common: 35.0,
      uncommon: 50.0,
      rare: 12.0,
      epic: 2.5,
      legendary: 0.5,
    },
  },
  {
    tier: 'rare',
    name: 'Rare Egg',
    cost: 3000,
    incubationMinutes: 100,
    description: 'Kelp-forest capsule favoring intricate, higher-yield marine species.',
    probabilities: {
      common: 15.0,
      uncommon: 30.0,
      rare: 45.0,
      epic: 8.5,
      legendary: 1.5,
    },
  },
  {
    tier: 'epic',
    name: 'Epic Egg',
    cost: 15000,
    incubationMinutes: 150,
    description: 'Open-ocean pelagic shell with strong potential for rare deep-water giants.',
    probabilities: {
      common: 5.0,
      uncommon: 15.0,
      rare: 30.0,
      epic: 42.0,
      legendary: 8.0,
    },
  },
  {
    tier: 'legendary',
    name: 'Legendary Egg',
    cost: 75000,
    incubationMinutes: 250,
    description: 'Abyssal relic with a 50% chance to awaken a mythic aquatic sovereign.',
    probabilities: {
      common: 2.5,
      uncommon: 7.5,
      rare: 15.0,
      epic: 25.0,
      legendary: 50.0,
    },
  },
];

export const EGG_BY_TIER: Record<Rarity, EggTierConfig> = Object.fromEntries(
  EGG_TIERS.map((e) => [e.tier, e])
) as Record<Rarity, EggTierConfig>;

export const SUB_RARITY_WEIGHTS: Array<{ subRarity: 'standard' | 'variant' | 'rare-in-tier'; weight: number }> = [
  { subRarity: 'standard', weight: 70 },
  { subRarity: 'variant', weight: 25 },
  { subRarity: 'rare-in-tier', weight: 5 },
];
