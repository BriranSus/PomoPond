import { FishSpecies, Rarity, StarRank, STAR_MULTIPLIERS, SubRarity } from '../types';

export const FISH_SPECIES: FishSpecies[] = [
  // Common Tier
  {
    id: 'guppy',
    name: 'Guppy',
    rarity: 'common',
    subRarity: 'standard',
    baseGoldPerHour: 10,
    description: 'Very common fish, fun fact some species of this fish lives in the gutter',
    story:
      'Most fishkeeper like to keep guppies because of their resilience to many different kinds of environments, not to mention they are very easy to breed. Most office workers would look at a guppy and would be in peace especially after a long afternoon of deep work.',
    colors: {
      primary: '#7c9eb2',
      secondary: '#527385',
      accent: '#d4a373',
      fin: '#e07a5f',
    },
    size: 0.78,
    speed: 26,
    depthRange: [0.16, 0.45],
    shape: 'guppy',
  },
  {
    id: 'neon-tetra',
    name: 'Neon Tetra',
    rarity: 'common',
    subRarity: 'variant',
    baseGoldPerHour: 15,
    description: 'A small fish with a stripe of red and blue color base.',
    story:
      'Neon tetras are known for their ability to adapt to different environments, making them a popular choice for fishkeepers. They are also known for their peaceful nature, making them a great addition to any community tank. Though keeping neon tetras might need atleast a 10 gallon tank because they school in a group of 10-15 other neon tetras.',
    colors: {
      primary: '#4b6578',
      secondary: '#38bdf8',
      accent: '#f43f5e',
      fin: '#94a3b8',
    },
    size: 0.72,
    speed: 32,
    depthRange: [0.22, 0.55],
    shape: 'tetra',
  },
  {
    id: 'albino-corydoras',
    name: 'Albino Corydoras',
    rarity: 'common',
    subRarity: 'rare-in-tier',
    baseGoldPerHour: 22,
    description: 'People in Indonesia call this the broombroom fish lmaoo',
    story:
      'Corydoras likes tidying pebbles or food with its whiskers. It is never in hurry for anything, always calm and waiting for the perfect opportunity to feast. It is sometimes a good reminder for us to take our time for some things and whether you are rushing or not, all will lead to the same end goal.',
    colors: {
      primary: '#e8ddd0',
      secondary: '#d4c3b2',
      accent: '#f2b5b5',
      fin: '#f4ece1',
    },
    size: 0.84,
    speed: 22,
    depthRange: [0.68, 0.86],
    shape: 'corydoras',
  },

  // Uncommon Tier
  {
    id: 'clownfish',
    name: 'Clownfish',
    rarity: 'uncommon',
    subRarity: 'standard',
    baseGoldPerHour: 45,
    description: 'Aint no way its Nemo from the hit anime Finding Dory',
    story:
      'Nemos are clownfish which are known for their ability to thrive in the harsh environment of the sea, yet despite that they are still full of energy. Fun Fact: They are also known for their ability to change their sex to adapt to the environment, making them the first fish that can be trans.',
    colors: {
      primary: '#ea7a36',
      secondary: '#c85a1c',
      accent: '#f8fafc',
      fin: '#1e293b',
    },
    size: 0.88,
    speed: 27,
    depthRange: [0.35, 0.68],
    shape: 'clownfish',
  },
  {
    id: 'blue-tang',
    name: 'Blue Tang',
    rarity: 'uncommon',
    subRarity: 'variant',
    baseGoldPerHour: 65,
    description: 'No way its dory from the hit movie naruto.',
    story:
      'Cutting brisk arcs through open coral gardens, the Blue Tang flashes its marigold tail like a lantern in deep indigo water. Curious by nature, it darts from one side of the reef to the other as if chasing a half-remembered errand. Yet whenever calm settles over the pond, it glides smoothly in wide, unhurried loops. (From AI btw I cant think of shit currently)',
    colors: {
      primary: '#2563eb',
      secondary: '#1e3a8a',
      accent: '#facc15',
      fin: '#0f172a',
    },
    size: 0.96,
    speed: 34,
    depthRange: [0.22, 0.62],
    shape: 'tang',
  },
  {
    id: 'mandarin-dragonet',
    name: 'Mandarin Dragonet',
    rarity: 'uncommon',
    subRarity: 'rare-in-tier',
    baseGoldPerHour: 90,
    description: 'Mmm Mandarin Orange.',
    story:
      'This fish looks like it came from a chinese painting, with its vibrant colors and intricate patterns. They are also known for their territorial nature, making them a poor addition to any community tank. But they look cool tho.',
    colors: {
      primary: '#0ea5a4',
      secondary: '#f97316',
      accent: '#38bdf8',
      fin: '#1d4ed8',
    },
    size: 0.92,
    speed: 21,
    depthRange: [0.55, 0.82],
    shape: 'dragonet',
  },

  // Rare Tier
  {
    id: 'seahorse',
    name: 'Seahorse',
    rarity: 'rare',
    subRarity: 'standard',
    baseGoldPerHour: 180,
    description: 'Honse',
    story:
      'Clinging to seagrass stems with its curled tail, the Seahorse watches the world pass in upright serenity. Its tiny dorsal fin beats dozens of times a second, yet its movement feels as weightless as a floating ember. Sailors once kept dried charms in its likeness, believing it guided travelers safely across restless tides.',
    colors: {
      primary: '#e0a96d',
      secondary: '#b87d43',
      accent: '#f6d8ae',
      fin: '#fde68a',
    },
    size: 0.94,
    speed: 14,
    depthRange: [0.3, 0.72],
    shape: 'seahorse',
  },
  {
    id: 'lionfish',
    name: 'Lionfish',
    rarity: 'rare',
    subRarity: 'variant',
    baseGoldPerHour: 250,
    description: 'The lion does not concerns itself with being toxic to other fishes',
    story:
      'The lionfish is a predatory fish that is known for its venomous spines. Its spiky appearance may be intimidating, but it is also a beautiful creature that is a sight to behold.',
    colors: {
      primary: '#b9483b',
      secondary: '#f1e4d1',
      accent: '#6b2320',
      fin: '#e7cbb5',
    },
    size: 1.08,
    speed: 18,
    depthRange: [0.34, 0.7],
    shape: 'lionfish',
  },
  {
    id: 'leafy-seadragon',
    name: 'Leafy Seadragon',
    rarity: 'rare',
    subRarity: 'rare-in-tier',
    baseGoldPerHour: 340,
    description: 'Ts lowkirkenuinely looks like a leaf',
    story:
      'It spends its days impersonating weed, chilling',
    colors: {
      primary: '#65a373',
      secondary: '#3f7856',
      accent: '#d9c67a',
      fin: '#86efac',
    },
    size: 1.12,
    speed: 15,
    depthRange: [0.28, 0.68],
    shape: 'seadragon',
  },

  // Epic Tier
  {
    id: 'manta-ray',
    name: 'Manta Ray',
    rarity: 'epic',
    subRarity: 'standard',
    baseGoldPerHour: 700,
    description: 'Graceful pelagic glider sweeping effortlessly through deep currents.',
    story:
      'Gaymond',
    colors: {
      primary: '#33485c',
      secondary: '#1e2c3a',
      accent: '#cbd5e1',
      fin: '#475569',
    },
    size: 1.32,
    speed: 24,
    depthRange: [0.18, 0.56],
    shape: 'manta',
  },
  {
    id: 'moon-jellyfish',
    name: 'Moon Jellyfish',
    rarity: 'epic',
    subRarity: 'variant',
    baseGoldPerHour: 950,
    description: 'Jellyfish made out of moon probably idk.',
    story:
      'Shaped like a pale crescent moon caught beneath the ocean Having no hurry and no destination, it embodies pure, unhurried presence.',
    colors: {
      primary: '#c4b5fd',
      secondary: '#8b5cf6',
      accent: '#e9d5ff',
      fin: '#a78bfa',
    },
    size: 1.08,
    speed: 12,
    depthRange: [0.16, 0.64],
    shape: 'jellyfish',
  },
  {
    id: 'giant-oarfish',
    name: 'Giant Oarfish',
    rarity: 'epic',
    subRarity: 'rare-in-tier',
    baseGoldPerHour: 1300,
    description: `Oh shit it's the "we are fucked" fish.`,
    story:
      'It is said that if you see this fish, it means that the world is ending.',
    colors: {
      primary: '#cbd5e1',
      secondary: '#94a3b8',
      accent: '#e11d48',
      fin: '#fb7185',
    },
    size: 1.36,
    speed: 20,
    depthRange: [0.24, 0.66],
    shape: 'oarfish',
  },

  // Legendary Tier
  {
    id: 'coelacanth',
    name: 'Coelacanth',
    rarity: 'legendary',
    subRarity: 'standard',
    baseGoldPerHour: 3000,
    description: `Isn't this fih ancient?`,
    story:
      'Believed vanished for sixty-six million years, the Coelacanth endures in submarine caves untouched by passing eras. Its armored midnight scales carry flecks of starlight, and its lobed fins alternate like deliberate footsteps through deep time. Having outlasted empires and ice ages alike, it reminds every watcher that steady persistence conquers all. Like ur mom.',
    colors: {
      primary: '#2c5364',
      secondary: '#1a3644',
      accent: '#e2e8f0',
      fin: '#4d7c8a',
    },
    size: 1.32,
    speed: 17,
    depthRange: [0.46, 0.8],
    shape: 'coelacanth',
  },
  {
    id: 'ghost-leviathan',
    name: 'Ghost Leviathan',
    rarity: 'legendary',
    subRarity: 'variant',
    baseGoldPerHour: 4200,
    description: `Wtf, isn't this the fish from a particular game?`,
    story:
      `Holy fuck that's a big ass fih.`,
    colors: {
      primary: '#67e8f9',
      secondary: '#0891b2',
      accent: '#f0fdfa',
      fin: '#38bdf8',
    },
    size: 1.44,
    speed: 23,
    depthRange: [0.2, 0.62],
    shape: 'leviathan',
  },
  {
    id: 'celestial-koi',
    name: 'Celestial Koi',
    rarity: 'legendary',
    subRarity: 'rare-in-tier',
    baseGoldPerHour: 6000,
    description: 'Koi made out of pure gold and enchanted orphans.',
    story:
      `This fish illegally prints money for you, that's his secret.`,
    colors: {
      primary: '#f8fafc',
      secondary: '#f59e0b',
      accent: '#ef4444',
      fin: '#fde68a',
    },
    size: 1.34,
    speed: 20,
    depthRange: [0.18, 0.56],
    shape: 'koi',
  },
];

export const SPECIES_BY_ID: Record<string, FishSpecies> = Object.fromEntries(
  FISH_SPECIES.map((s) => [s.id, s])
);

export function getSpeciesByRarity(rarity: Rarity): FishSpecies[] {
  return FISH_SPECIES.filter((s) => s.rarity === rarity);
}

export function getSpeciesByRarityAndSubRarity(
  rarity: Rarity,
  subRarity: SubRarity
): FishSpecies {
  const match = FISH_SPECIES.find(
    (s) => s.rarity === rarity && s.subRarity === subRarity
  );
  if (!match) {
    throw new Error(`No species found for ${rarity} / ${subRarity}`);
  }
  return match;
}

export function getFishEffectiveGoldPerHour(
  speciesId: string,
  stars: StarRank
): number {
  const species = SPECIES_BY_ID[speciesId];
  if (!species) return 0;
  return species.baseGoldPerHour * STAR_MULTIPLIERS[stars];
}

export function getFishReleaseRefund(
  speciesId: string,
  stars: StarRank
): number {
  return Math.max(1, Math.round(getFishEffectiveGoldPerHour(speciesId, stars) * 0.25));
}
