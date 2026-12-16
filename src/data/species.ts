import { FishSpecies, Rarity, StarRank, STAR_MULTIPLIERS, SubRarity } from '../types';

export const FISH_SPECIES: FishSpecies[] = [
  // Common Tier
  {
    id: 'guppy',
    shinyHue: 150,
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
    shinyHue: 200,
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
    shinyHue: 180,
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
    shinyHue: 200,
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
    shinyHue: 150,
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
    shinyHue: 120,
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
    shinyHue: 160,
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
    shinyHue: 190,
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
    shinyHue: 140,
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
    shinyHue: 170,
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
    shinyHue: 130,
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
    shinyHue: 200,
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
    shinyHue: 150,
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
    shinyHue: 120,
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
    shinyHue: 210,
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

  // ---------------------------------------------------------------------------
  // Conditional species (Beta 0.3.0-A): each one only joins its tier's hatch pool
  // while its condition is met at the moment of hatching (see src/utils/gacha.ts).
  // ---------------------------------------------------------------------------

  // Common Tier
  {
    id: 'dawn-minnow',
    shinyHue: 160,
    name: 'Dawn Minnow',
    rarity: 'common',
    subRarity: 'conditional',
    condition: 'dawn',
    hint: "Only surfaces when the morning mist hasn't lifted yet.",
    baseGoldPerHour: 16,
    description: 'Early bird if its a fish',
    story:
      `This fih loves waking up early, that's it ngl.`,
    colors: {
      primary: '#f3c9a8',
      secondary: '#c9a3d6',
      accent: '#ffd36e',
      fin: '#f7a8a0',
    },
    size: 0.7,
    speed: 34,
    depthRange: [0.14, 0.4],
    shape: 'minnow',
  },
  {
    id: 'weekend-betta',
    shinyHue: 170,
    name: 'Weekend Betta',
    rarity: 'common',
    subRarity: 'conditional',
    condition: 'weekend',
    hint: 'Too laid-back for the weekday rush; it only shows up when the workweek ends.',
    baseGoldPerHour: 18,
    description: 'This fish only appears on weekends because he hates work.',
    story:
      'Literally me frfr ongong.',
    colors: {
      primary: '#3b6fd8',
      secondary: '#7c3aed',
      accent: '#22d3ee',
      fin: '#d946ef',
    },
    size: 0.92,
    speed: 18,
    depthRange: [0.15, 0.42],
    shape: 'betta',
  },
  {
    id: 'rhythm-rasbora',
    shinyHue: 190,
    name: 'Rhythm Rasbora',
    rarity: 'common',
    subRarity: 'conditional',
    condition: 'bounce-tempo',
    hint: 'Drawn to the surface by a lively, upbeat tempo.',
    baseGoldPerHour: 20,
    description: 'Low cortisol fih.',
    story:
      'When the music picks up, whole schools start flicking their tails in perfect sync. Turn the volume down and they politely pretend nothing happened.',
    colors: {
      primary: '#f08a4b',
      secondary: '#1f2933',
      accent: '#fb7185',
      fin: '#fdba74',
    },
    size: 0.74,
    speed: 36,
    depthRange: [0.2, 0.5],
    shape: 'rasbora',
  },

  // Uncommon Tier
  {
    id: 'midnight-lanternfish',
    shinyHue: 140,
    name: 'Midnight Lanternfish',
    rarity: 'uncommon',
    subRarity: 'conditional',
    condition: 'midnight',
    hint: 'Prefers the quiet hours when the rest of the world is asleep.',
    baseGoldPerHour: 60,
    description: 'College students if they were a fih.',
    story:
      'Lanternfish rise from the deep every night in the largest migration on the planet, but this one seems to have followed a desk lamp instead. Its glowing dots blink softly whenever someone is still working long after midnight. It never judges, it just keeps you company.',
    colors: {
      primary: '#1e2a4a',
      secondary: '#33416b',
      accent: '#7dd3fc',
      fin: '#475a8c',
    },
    size: 0.8,
    speed: 28,
    depthRange: [0.5, 0.8],
    shape: 'lanternfish',
  },
  {
    id: 'buddy-loach',
    shinyHue: 200,
    name: 'Buddy Loach',
    rarity: 'uncommon',
    subRarity: 'conditional',
    condition: 'friend-in-tank',
    hint: 'Far too shy to hatch alone—it waits for familiar company nearby.',
    baseGoldPerHour: 70,
    description: 'Hates being the only one in the room.',
    story:
      'It simply will not leave its egg until it can tell a friend is nearby. Once out, it follows other fish around like a fuckass.',
    colors: {
      primary: '#f59e0b',
      secondary: '#111827',
      accent: '#ef4444',
      fin: '#f97316',
    },
    size: 0.95,
    speed: 24,
    depthRange: [0.66, 0.86],
    shape: 'loach',
  },
  {
    id: 'first-tide-shrimp',
    shinyHue: 150,
    name: 'First-Tide Shrimp',
    rarity: 'uncommon',
    subRarity: 'conditional',
    condition: 'calendar-turn',
    hint: "Follows the calendar's turning points: beginnings, midpoints, and endings.",
    baseGoldPerHour: 80,
    description: 'A shrimp that seems to keep a calendar in its head.',
    story:
      'Bro shrimping.',
    colors: {
      primary: '#fb923c',
      secondary: '#fde2c4',
      accent: '#f43f5e',
      fin: '#fdba74',
    },
    size: 0.82,
    speed: 20,
    depthRange: [0.62, 0.86],
    shape: 'shrimp',
  },

  // Rare Tier
  {
    id: 'sunbeam-angelfish',
    shinyHue: 180,
    name: 'Sunbeam Angelfish',
    rarity: 'rare',
    subRarity: 'conditional',
    condition: 'midday',
    hint: 'Loves basking directly beneath the brightest midday sun.',
    baseGoldPerHour: 220,
    description: 'A tall, golden angelfish that glows brightest only at lunchtime.',
    story:
      'Reminds you to take a break and touch some grass.',
    colors: {
      primary: '#fde047',
      secondary: '#f59e0b',
      accent: '#fff7d6',
      fin: '#fbbf24',
    },
    size: 1.02,
    speed: 20,
    depthRange: [0.14, 0.4],
    shape: 'angelfish',
  },
  {
    id: 'turbo-triggerfish',
    shinyHue: 160,
    name: 'Turbo Triggerfish',
    rarity: 'rare',
    subRarity: 'conditional',
    condition: 'spin-tempo',
    hint: 'Only a frantic, dizzying rhythm can shake this fish out of its egg.',
    baseGoldPerHour: 270,
    description: 'Fih with ADHD and autism.',
    story:
      'It swim through the tank in sharp zig-zags as if it is late for something extremely important. Nobody knows where it is going, including the fish itself.',
    colors: {
      primary: '#e0f2fe',
      secondary: '#0f172a',
      accent: '#facc15',
      fin: '#38bdf8',
    },
    size: 0.98,
    speed: 40,
    depthRange: [0.3, 0.62],
    shape: 'triggerfish',
  },
  {
    id: 'silent-monkfish',
    shinyHue: 130,
    name: 'Silent Monkfish',
    rarity: 'rare',
    subRarity: 'conditional',
    condition: 'silence',
    hint: 'Startled by melodies; it only emerges in total stillness.',
    baseGoldPerHour: 310,
    description: 'Boring ah fih',
    story:
      'The Silent Monkfish can sit perfectly still for hours, its tiny lure glowing in front of its very large and very serious face. Any music makes it grumpy and it retreats into the sand.',
    colors: {
      primary: '#6b5b4b',
      secondary: '#4a3f35',
      accent: '#a7f3d0',
      fin: '#8c7a66',
    },
    size: 1.08,
    speed: 14,
    depthRange: [0.7, 0.88],
    shape: 'monkfish',
  },
  {
    id: 'joystick-tetra',
    shinyHue: 120,
    name: 'Joystick Tetra',
    rarity: 'rare',
    subRarity: 'conditional',
    condition: 'game-on',
    hint: 'Only shows up when a keeper puts the work away and picks up a controller instead.',
    baseGoldPerHour: 290,
    description: `Holy shit it's a RGB Tetra`,
    story:
      'Loves to play with its joystick.',
    colors: {
      primary: '#22d3ee',
      secondary: '#7c3aed',
      accent: '#f472b6',
      fin: '#a3e635',
    },
    size: 0.95,
    speed: 30,
    depthRange: [0.28, 0.6],
    shape: 'tetra',
  },

  // Epic Tier
  {
    id: 'abyssal-nautilus',
    shinyHue: 200,
    name: 'Abyssal Nautilus',
    rarity: 'epic',
    subRarity: 'conditional',
    condition: 'long-dive',
    hint: 'Only patience and a long, unbroken dive can coax it from its shell.',
    baseGoldPerHour: 850,
    description: 'Bro is in constant lock in flowstate',
    story:
      'Remember to take a break btw.',
    colors: {
      primary: '#f5ebe0',
      secondary: '#b4532a',
      accent: '#f59e0b',
      fin: '#e7c9a9',
    },
    size: 1.06,
    speed: 16,
    depthRange: [0.45, 0.78],
    shape: 'nautilus',
  },
  {
    id: 'harmony-ray',
    shinyHue: 150,
    name: 'Harmony Ray',
    rarity: 'epic',
    subRarity: 'conditional',
    condition: 'friend-sync',
    hint: 'Born only when two minds drift to the exact same wavelength.',
    baseGoldPerHour: 1000,
    description: 'Glides in perfect rhythm with whatever its companions are listening to.',
    story:
      'Gaymond part 2.',
    colors: {
      primary: '#5b6ee1',
      secondary: '#312e81',
      accent: '#f0abfc',
      fin: '#a5b4fc',
    },
    size: 1.24,
    speed: 22,
    depthRange: [0.2, 0.5],
    shape: 'eagleray',
  },
  {
    id: 'solstice-jelly',
    shinyHue: 120,
    name: 'Solstice Jelly',
    rarity: 'epic',
    subRarity: 'conditional',
    condition: 'mirror-date',
    hint: 'It has an uncanny fascination with mirrored numbers on the calendar.',
    baseGoldPerHour: 1180,
    description: 'This jellyfish loves shopping in shopee 11/11',
    story:
      'It is the only creature known to appreciate a well-formatted date.',
    colors: {
      primary: '#f9a8d4',
      secondary: '#c084fc',
      accent: '#fef3c7',
      fin: '#f0abfc',
    },
    size: 1.0,
    speed: 12,
    depthRange: [0.15, 0.48],
    shape: 'twinjelly',
  },
  {
    id: 'raid-manta',
    shinyHue: 200,
    name: 'Raid Manta',
    rarity: 'epic',
    subRarity: 'conditional',
    condition: 'weekend-raid',
    hint: 'Joins the party only for a long raid on a lazy weekend.',
    baseGoldPerHour: 1100,
    description: 'A manta ray that stick its hard-earned achievements list on its back.',
    story:
      `It grinds game achievements like there's no tomorrow, gaymond part 3.`,
    colors: {
      primary: '#7f1d1d',
      secondary: '#1c1917',
      accent: '#fbbf24',
      fin: '#b91c1c',
    },
    size: 1.26,
    speed: 21,
    depthRange: [0.2, 0.52],
    shape: 'manta',
  },

  // Legendary Tier
  {
    id: 'eclipse-koi',
    shinyHue: 180,
    name: 'Eclipse Koi',
    rarity: 'legendary',
    subRarity: 'conditional',
    condition: 'twilight',
    hint: 'Appears only when day surrenders to night, or during the deepest nocturnal focus.',
    baseGoldPerHour: 3800,
    description: 'This fih made out of moon and sun i guess idk.',
    story:
      'It loves to rewards keepers who keep working long into the dark.',
    colors: {
      primary: '#1e1b4b',
      secondary: '#f97316',
      accent: '#fde68a',
      fin: '#7c3aed',
    },
    size: 1.32,
    speed: 20,
    depthRange: [0.2, 0.58],
    shape: 'eclipsekoi',
  },
  {
    id: 'hyperdrive-leviathan',
    shinyHue: 150,
    name: 'Hyperdrive Leviathan',
    rarity: 'legendary',
    subRarity: 'conditional',
    condition: 'hyperdrive',
    hint: 'A creature of pure adrenaline—forged by relentless focus and a blistering tempo.',
    baseGoldPerHour: 4600,
    description: 'This leviathan probably would love adofai.',
    story:
      'It is said to appear only when hours of focus collide with a song so fast the water starts to fizz.',
    colors: {
      primary: '#ff2e88',
      secondary: '#2b0b3f',
      accent: '#22d3ee',
      fin: '#a855f7',
    },
    size: 1.38,
    speed: 30,
    depthRange: [0.25, 0.6],
    shape: 'hyperleviathan',
  },
  {
    id: 'covenant-dragon',
    shinyHue: 200,
    name: 'Covenant Dragon',
    rarity: 'legendary',
    subRarity: 'conditional',
    condition: 'duo-vigil',
    hint: 'Awakens only when two keepers finish a shared vigil side by side.',
    baseGoldPerHour: 5400,
    description: 'An ancient river dragon bound by a promise kept by two friends.',
    story:
      'Long ago two fishkeepers promised to finish their work together no matter how long it took, and the river remembered. The Covenant Dragon carries that promise in the pearl it holds under its chin. It will only wake for keepers who prove the bond is still alive.',
    colors: {
      primary: '#0f766e',
      secondary: '#134e4a',
      accent: '#fcd34d',
      fin: '#f87171',
    },
    size: 1.42,
    speed: 18,
    depthRange: [0.22, 0.6],
    shape: 'dragon',
  },
  {
    id: 'final-boss-leviathan',
    shinyHue: 160,
    name: 'Final Boss Leviathan',
    rarity: 'legendary',
    subRarity: 'conditional',
    condition: 'final-boss',
    hint: 'The deepest boss only spawns for the most devoted weekend players, long after the clock strikes twelve.',
    baseGoldPerHour: 5000,
    description: 'The final boss of the aquarium. It has three phases',
    story:
      'Many keepers have tried to beat it, but none has succeeded',
    colors: {
      primary: '#111827',
      secondary: '#4c1d95',
      accent: '#ef4444',
      fin: '#a855f7',
    },
    size: 1.46,
    speed: 17,
    depthRange: [0.3, 0.66],
    shape: 'leviathan',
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
  subRarity: Exclude<SubRarity, 'conditional'>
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
