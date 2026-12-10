import { FishSpecies, Rarity, StarRank, STAR_MULTIPLIERS, SubRarity } from '../types';

export const FISH_SPECIES: FishSpecies[] = [
  // Common Tier
  {
    id: 'guppy',
    name: 'Guppy',
    rarity: 'common',
    subRarity: 'standard',
    baseGoldPerHour: 10,
    description: 'Delicate fan-tailed swimmer that drifts calmly near the surface.',
    story:
      'Born in sunlit forest streams, the Guppy carries a tiny banner of silk wherever the current wanders. Pond keepers say its steady figure-eight patrols set the gentle rhythm for every long afternoon of deep work. Though small, it greets every returning focus session with an eager ripple near the glass.',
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
    description: 'Slender shoaling fish marked by an iridescent cyan and crimson stripe.',
    story:
      'In the shaded blackwater tributaries of the deep canopy, Neon Tetras navigate twilight by flashing electric ribbons along their flanks. When the pond dims at dusk, a single Tetra can turn an ordinary corner of water into a quiet constellation. Observers swear they school tighter whenever the timer enters its final five minutes.',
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
    description: 'Gentle pearlescent bottom-dweller that patrols the substrate.',
    story:
      'Cloaked in pale porcelain scales, the Albino Corydoras spends its days tidying forgotten pebbles with twitching whiskers. It rarely hurries, preferring the meditative calm of the riverbed while louder swimmers dart overhead. Every now and then it dashes to the surface for a single breath before drifting back to its quiet post.',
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
    description: 'Warm amber reef dweller with crisp ivory bands and a bobbing stride.',
    story:
      'Fearless and fiercely loyal to its chosen nook, the Clownfish treats every swaying frond as a private fortress. Its bouncy, rhythmic swim looks playful, yet it keeps meticulous watch over the currents around its home. Divers admire how effortlessly it thrives amidst stinging anemones that would deter creatures ten times its size.',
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
    description: 'Deep cobalt surgeonfish accented with a sunlit yellow tail.',
    story:
      'Cutting brisk arcs through open coral gardens, the Blue Tang flashes its marigold tail like a lantern in deep indigo water. Curious by nature, it darts from one side of the reef to the other as if chasing a half-remembered errand. Yet whenever calm settles over the pond, it glides smoothly in wide, unhurried loops.',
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
    description: 'Ornate twilight reef fish patterned in teal, tangerine, and indigo.',
    story:
      'Painted in swirls of turquoise and burnt orange that resemble hand-glazed lacquerware, the Mandarin Dragonet prefers the hush of dusk. Rather than rushing through open water, it hovers just above the seabed like a hummingbird inspecting coral crevices. Seeing one emerge in full light is considered a mark of rare patience.',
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
    description: 'Upright, unhurried glider propelled by a delicate fluttering dorsal fin.',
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
    description: 'Regal, slow-gliding predator crowned with plumed venomous rays.',
    story:
      'Draped in striped crimson robes and a fan of needle-fine spines, the Lionfish drifts through the reef with unbothered aristocrat poise. It never chases in haste, trusting stillness and shadow to bring fortune within reach. Even the boldest tankmates politely yield the center lane when its plumed silhouette approaches.',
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
    description: 'Botanical drift specialist camouflaged with translucent kelp-like fronds.',
    story:
      'Adorned with emerald appendages indistinguishable from drifting kelp, the Leafy Seadragon is an illusion woven by the southern oceans. It surrenders gracefully to gentle swells, propelled by gossamer fins too transparent to notice at first glance. Only when its golden eye blinks does the floating seaweed reveal a living spirit.',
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
      'With broad obsidian wings that slice through the blue like a silent glider, the Manta Ray turns swimming into flight. It travels miles of open sea in effortless arcs, banking through shafts of sunlight with uncanny intelligence. Watching its slow wingbeats across the tank makes even the busiest workday feel spacious.',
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
    description: 'Translucent violet bell drifting on rhythmic, meditative pulses.',
    story:
      'Shaped like a pale crescent moon caught beneath the waves, the Moon Jellyfish moves with a hypnotic pulse older than continents. Four luminous petals glow softly inside its bell as trailing filaments trace invisible currents. Having no hurry and no destination, it embodies pure, unhurried presence.',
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
    description: 'Silvery abyssal ribbon with a sweeping crimson crest.',
    story:
      'Long mistaken by ancient mariners for a sea serpent, the Giant Oarfish ripples through twilight depths like a ribbon of hammered silver. A scarlet crown trails behind its brow, flaring softly whenever it ascends from the abyssal trenches. To glimpse one swimming peacefully in still water is said to foretell a stretch of rare clarity.',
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
    description: 'Ancient lobe-finned living fossil speckled with moonlit silver scales.',
    story:
      'Believed vanished for sixty-six million years, the Coelacanth endures in submarine caves untouched by passing eras. Its armored midnight scales carry flecks of starlight, and its lobed fins alternate like deliberate footsteps through deep time. Having outlasted empires and ice ages alike, it reminds every watcher that steady persistence conquers all.',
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
    description: 'Ethereal bioluminescent sovereign gliding silently through the abyss.',
    story:
      'Forged where sunlight never reaches, the Ghost Leviathan weaves through the midnight zone wrapped in a cool cyan halo. Its translucent body reveals a glowing spine that pulses faintly like distant aurora reflected on dark glass. Though whispered of in deep-sea folklore as a phantom of the void, inside the pond it brings a hushed, awe-inspiring stillness.',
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
    description: 'Luminous golden-ivory carp trailed by flowing, star-flecked fins.',
    story:
      'Old mountain legends tell of a koi that climbed a waterfall of clouds and returned wearing molten gold and vermilion ink upon its back. Wherever its veil-like tail sweeps, faint ripples shimmer as though reflecting lantern light from a quiet temple courtyard. Only the most dedicated focus keepers ever welcome this mythic guardian into their pond.',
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
