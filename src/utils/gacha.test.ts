import { describe, expect, it } from 'vitest';
import { FISH_SPECIES } from '../data/species';
import { HatchConditionId, RARITY_ORDER } from '../types';
import {
  buildHatchContext,
  conditionalShareOfTier,
  getEligibleConditionalSpecies,
  getLocalTimeParts,
  HatchContext,
  isConditionMet,
  toServerHatchContext,
} from './gacha';

/** Local-time context; defaults describe a quiet weekday afternoon with nothing special. */
function ctx(over: Partial<HatchContext> & { at?: [number, number, number, number] } = {}): HatchContext {
  const [y, m, d, h] = over.at ?? [2027, 3, 3, 15]; // Wed 3 Mar 2027 15:00 (3/3 is a mirror date!)
  return {
    now: new Date(y, m - 1, d, h, 30),
    lastSessionMinutes: 25,
    lastGamingMinutes: 0,
    danceMode: 'normal',
    isAudioMutedOrPaused: false,
    hasFriendInTank: false,
    isSyncedWithFriend: false,
    completedDuoSession: false,
    ...over,
  };
}
const met = (c: HatchConditionId, over: Parameters<typeof ctx>[0] = {}) => isConditionMet(c, ctx(over));
const at = (y: number, m: number, d: number, h: number): [number, number, number, number] => [y, m, d, h];
const PLAIN_DAY = at(2027, 3, 9, 15); // Tuesday 9 Mar 2027, 15:xx — no date conditions

describe('species catalog (0.3.0-A)', () => {
  it('has 33 species: 3 conditional fish per rarity, plus a gaming fish in rare / epic / legendary', () => {
    expect(FISH_SPECIES).toHaveLength(33);
    expect(new Set(FISH_SPECIES.map((s) => s.id)).size).toBe(33);
    const conditionalPerTier = { common: 3, uncommon: 3, rare: 4, epic: 4, legendary: 4 };
    for (const rarity of RARITY_ORDER) {
      const tier = FISH_SPECIES.filter((s) => s.rarity === rarity);
      expect(tier.filter((s) => s.subRarity === 'conditional')).toHaveLength(conditionalPerTier[rarity]);
      expect(tier.filter((s) => s.subRarity !== 'conditional').map((s) => s.subRarity).sort()).toEqual(
        ['rare-in-tier', 'standard', 'variant']
      );
    }
  });

  it('conditional fish have a unique condition, a story and a number-free hint', () => {
    const conditional = FISH_SPECIES.filter((s) => s.subRarity === 'conditional');
    expect(new Set(conditional.map((s) => s.condition)).size).toBe(18);
    for (const s of conditional) {
      expect(s.condition, s.id).toBeTruthy();
      expect(s.hint, s.id).toBeTruthy();
      expect(s.hint, `${s.id} hint must stay cryptic`).not.toMatch(/\d|bpm|:00|am\b|pm\b/i);
      expect(s.story.trim(), `${s.id} needs a story`).toBeTruthy();
    }
    for (const s of FISH_SPECIES.filter((sp) => sp.subRarity !== 'conditional')) {
      expect(s.condition, s.id).toBeUndefined();
      expect(s.hint, s.id).toBeUndefined();
    }
  });

  it('uses the spec gold rates', () => {
    const rates = Object.fromEntries(FISH_SPECIES.map((s) => [s.id, s.baseGoldPerHour]));
    expect(rates).toMatchObject({
      'dawn-minnow': 16, 'weekend-betta': 18, 'rhythm-rasbora': 20,
      'midnight-lanternfish': 60, 'buddy-loach': 70, 'first-tide-shrimp': 80,
      'sunbeam-angelfish': 220, 'turbo-triggerfish': 270, 'silent-monkfish': 310,
      'abyssal-nautilus': 850, 'harmony-ray': 1000, 'solstice-jelly': 1180,
      'eclipse-koi': 3800, 'hyperdrive-leviathan': 4600, 'covenant-dragon': 5400,
      'joystick-tetra': 290, 'raid-manta': 1100, 'final-boss-leviathan': 5000,
    });
    const gamingFish = FISH_SPECIES.filter((sp) =>
      ['game-on', 'weekend-raid', 'final-boss'].includes(sp.condition ?? '')
    ).map((sp) => [sp.id, sp.rarity]);
    expect(gamingFish).toEqual([
      ['joystick-tetra', 'rare'],
      ['raid-manta', 'epic'],
      ['final-boss-leviathan', 'legendary'],
    ]);
  });
});

describe('time conditions', () => {
  it('dawn: 05:00–07:59', () => {
    expect(met('dawn', { at: at(2027, 3, 9, 4) })).toBe(false);
    expect(met('dawn', { at: at(2027, 3, 9, 5) })).toBe(true);
    expect(met('dawn', { at: at(2027, 3, 9, 7) })).toBe(true);
    expect(met('dawn', { at: at(2027, 3, 9, 8) })).toBe(false);
  });

  it('midnight: 22:00–03:59', () => {
    expect(met('midnight', { at: at(2027, 3, 9, 21) })).toBe(false);
    expect(met('midnight', { at: at(2027, 3, 9, 22) })).toBe(true);
    expect(met('midnight', { at: at(2027, 3, 9, 0) })).toBe(true);
    expect(met('midnight', { at: at(2027, 3, 9, 3) })).toBe(true);
    expect(met('midnight', { at: at(2027, 3, 9, 4) })).toBe(false);
  });

  it('midday: 12:00–13:59', () => {
    expect(met('midday', { at: at(2027, 3, 9, 11) })).toBe(false);
    expect(met('midday', { at: at(2027, 3, 9, 12) })).toBe(true);
    expect(met('midday', { at: at(2027, 3, 9, 13) })).toBe(true);
    expect(met('midday', { at: at(2027, 3, 9, 14) })).toBe(false);
  });

  it('weekend: Saturday and Sunday only', () => {
    expect(met('weekend', { at: at(2027, 3, 6, 10) })).toBe(true); // Sat
    expect(met('weekend', { at: at(2027, 3, 7, 10) })).toBe(true); // Sun
    expect(met('weekend', { at: at(2027, 3, 8, 10) })).toBe(false); // Mon
    expect(met('weekend', { at: at(2027, 3, 12, 10) })).toBe(false); // Fri
  });

  it('twilight: 17:00–18:59, or a 50 min session at night (20:00–03:59)', () => {
    expect(met('twilight', { at: at(2027, 3, 9, 16) })).toBe(false);
    expect(met('twilight', { at: at(2027, 3, 9, 17) })).toBe(true);
    expect(met('twilight', { at: at(2027, 3, 9, 18) })).toBe(true);
    expect(met('twilight', { at: at(2027, 3, 9, 19) })).toBe(false);
    expect(met('twilight', { at: at(2027, 3, 9, 21) })).toBe(false);
    expect(met('twilight', { at: at(2027, 3, 9, 21), lastSessionMinutes: 50 })).toBe(true);
    expect(met('twilight', { at: at(2027, 3, 9, 3), lastSessionMinutes: 50 })).toBe(true);
    expect(met('twilight', { at: at(2027, 3, 9, 4), lastSessionMinutes: 50 })).toBe(false);
    expect(met('twilight', { at: at(2027, 3, 9, 19), lastSessionMinutes: 50 })).toBe(false);
  });
});

describe('calendar conditions', () => {
  it('calendar-turn: 1st, 15th or last day of the month', () => {
    expect(met('calendar-turn', { at: at(2027, 3, 1, 10) })).toBe(true);
    expect(met('calendar-turn', { at: at(2027, 3, 15, 10) })).toBe(true);
    expect(met('calendar-turn', { at: at(2027, 3, 31, 10) })).toBe(true);
    expect(met('calendar-turn', { at: at(2027, 4, 30, 10) })).toBe(true);
    expect(met('calendar-turn', { at: at(2027, 2, 28, 10) })).toBe(true); // non-leap Feb
    expect(met('calendar-turn', { at: at(2028, 2, 28, 10) })).toBe(false); // leap year
    expect(met('calendar-turn', { at: at(2028, 2, 29, 10) })).toBe(true);
    expect(met('calendar-turn', { at: at(2027, 3, 30, 10) })).toBe(false);
    expect(met('calendar-turn', { at: PLAIN_DAY })).toBe(false);
  });

  it('mirror-date: month === day, or the 11th / 22nd', () => {
    expect(met('mirror-date', { at: at(2027, 1, 1, 10) })).toBe(true);
    expect(met('mirror-date', { at: at(2027, 12, 12, 10) })).toBe(true);
    expect(met('mirror-date', { at: at(2027, 6, 11, 10) })).toBe(true);
    expect(met('mirror-date', { at: at(2027, 6, 22, 10) })).toBe(true);
    expect(met('mirror-date', { at: at(2027, 6, 21, 10) })).toBe(false);
    expect(met('mirror-date', { at: at(2027, 12, 13, 10) })).toBe(false);
  });

  it('getLocalTimeParts detects the last day of the month', () => {
    expect(getLocalTimeParts(new Date(2027, 11, 31, 23, 59)).isLastDayOfMonth).toBe(true);
    expect(getLocalTimeParts(new Date(2027, 11, 30, 23, 59)).isLastDayOfMonth).toBe(false);
  });
});

describe('session, music and social conditions', () => {
  it('long-dive needs a 50 min session', () => {
    expect(met('long-dive', { lastSessionMinutes: 25 })).toBe(false);
    expect(met('long-dive', { lastSessionMinutes: 49 })).toBe(false);
    expect(met('long-dive', { lastSessionMinutes: 50 })).toBe(true);
  });

  it('tempo conditions follow the dance tier', () => {
    expect(met('bounce-tempo', { danceMode: 'bounce' })).toBe(true);
    expect(met('bounce-tempo', { danceMode: 'spin' })).toBe(false);
    expect(met('spin-tempo', { danceMode: 'spin' })).toBe(true);
    expect(met('spin-tempo', { danceMode: 'bounce' })).toBe(false);
    expect(met('hyperdrive', { danceMode: 'spin', lastSessionMinutes: 50 })).toBe(true);
    expect(met('hyperdrive', { danceMode: 'spin', lastSessionMinutes: 25 })).toBe(false);
    expect(met('hyperdrive', { danceMode: 'bounce', lastSessionMinutes: 50 })).toBe(false);
  });

  it('silence overrides a stale tempo and unlocks the silent condition', () => {
    expect(met('silence', { isAudioMutedOrPaused: true })).toBe(true);
    expect(met('silence', { isAudioMutedOrPaused: false })).toBe(false);
    expect(met('spin-tempo', { danceMode: 'spin', isAudioMutedOrPaused: true })).toBe(false);
    expect(met('hyperdrive', { danceMode: 'spin', isAudioMutedOrPaused: true, lastSessionMinutes: 50 })).toBe(false);
  });

  it('friend conditions', () => {
    expect(met('friend-in-tank', { hasFriendInTank: true })).toBe(true);
    expect(met('friend-in-tank')).toBe(false);
    expect(met('friend-sync', { hasFriendInTank: true, isSyncedWithFriend: true })).toBe(true);
    expect(met('friend-sync', { hasFriendInTank: false, isSyncedWithFriend: true })).toBe(false);
    expect(met('duo-vigil', { hasFriendInTank: true, completedDuoSession: true })).toBe(true);
    expect(met('duo-vigil', { hasFriendInTank: true, completedDuoSession: false })).toBe(false);
  });
});

describe('gaming conditions', () => {
  const SAT = (h: number) => at(2027, 3, 6, h); // Saturday 6 Mar 2027
  const SUN = (h: number) => at(2027, 3, 7, h);
  const FRI = (h: number) => at(2027, 3, 12, h);
  const TUE = (h: number) => at(2027, 3, 9, h);

  it('game-on (Joystick Tetra): a gaming session of 45 min or more finished the egg', () => {
    expect(met('game-on', { lastGamingMinutes: 0 })).toBe(false);
    expect(met('game-on', { lastGamingMinutes: 44 })).toBe(false);
    expect(met('game-on', { lastGamingMinutes: 45 })).toBe(true);
    expect(met('game-on', { lastGamingMinutes: 60 })).toBe(true);
    expect(met('game-on', { lastGamingMinutes: 120 })).toBe(true);
    // A focus session never counts as gaming
    expect(met('game-on', { lastSessionMinutes: 50, lastGamingMinutes: 0 })).toBe(false);
  });

  it('weekend-raid (Raid Manta): 90+ min of gaming on a weekend', () => {
    expect(met('weekend-raid', { at: SAT(15), lastGamingMinutes: 90 })).toBe(true);
    expect(met('weekend-raid', { at: SUN(15), lastGamingMinutes: 120 })).toBe(true);
    expect(met('weekend-raid', { at: SAT(15), lastGamingMinutes: 60 })).toBe(false);
    expect(met('weekend-raid', { at: FRI(15), lastGamingMinutes: 90 })).toBe(false);
    expect(met('weekend-raid', { at: TUE(15), lastGamingMinutes: 120 })).toBe(false);
  });

  it('final-boss (Final Boss Leviathan): 120 min of gaming, on a weekend, at midnight (22:00–03:59)', () => {
    expect(met('final-boss', { at: SAT(23), lastGamingMinutes: 120 })).toBe(true);
    expect(met('final-boss', { at: SUN(2), lastGamingMinutes: 120 })).toBe(true); // Saturday night
    expect(met('final-boss', { at: SUN(3), lastGamingMinutes: 120 })).toBe(true);
    expect(met('final-boss', { at: SUN(4), lastGamingMinutes: 120 })).toBe(false);
    expect(met('final-boss', { at: SAT(21), lastGamingMinutes: 120 })).toBe(false);
    expect(met('final-boss', { at: SAT(23), lastGamingMinutes: 90 })).toBe(false);
    expect(met('final-boss', { at: FRI(23), lastGamingMinutes: 120 })).toBe(false); // Friday night
    expect(met('final-boss', { at: SAT(23), lastSessionMinutes: 50, lastGamingMinutes: 0 })).toBe(false);
  });

  it('a gaming session does not unlock the long focus conditions', () => {
    expect(met('long-dive', { lastSessionMinutes: 0, lastGamingMinutes: 120 })).toBe(false);
    expect(met('hyperdrive', { lastSessionMinutes: 0, lastGamingMinutes: 120, danceMode: 'spin' })).toBe(false);
  });

  it('a midnight weekend 120 min gaming session unlocks all three gaming fish', () => {
    const c = ctx({ at: SAT(23), lastSessionMinutes: 0, lastGamingMinutes: 120 });
    const ids = getEligibleConditionalSpecies(c).map((s) => s.id);
    expect(ids).toEqual(
      expect.arrayContaining(['joystick-tetra', 'raid-manta', 'final-boss-leviathan'])
    );
  });
});

describe('hatch context helpers', () => {
  it('buildHatchContext defaults friend features to off and normalizes silence', () => {
    const c = buildHatchContext({ danceMode: 'spin', isAudioMutedOrPaused: true, lastSessionMinutes: -5 });
    expect(c).toMatchObject({
      danceMode: 'normal',
      lastSessionMinutes: 0,
      lastGamingMinutes: 0,
      hasFriendInTank: false,
      isSyncedWithFriend: false,
      completedDuoSession: false,
    });
  });

  it('buildHatchContext passes friend flags; syncing needs a friend in the tank', () => {
    const live = buildHatchContext({
      danceMode: 'normal',
      isAudioMutedOrPaused: false,
      hasFriendInTank: true,
      isSyncedWithFriend: true,
      completedDuoSession: true,
    });
    expect(live).toMatchObject({ hasFriendInTank: true, isSyncedWithFriend: true, completedDuoSession: true });
    expect(isConditionMet('friend-sync', live)).toBe(true);
    expect(isConditionMet('duo-vigil', live)).toBe(true);
    const alone = buildHatchContext({
      danceMode: 'normal',
      isAudioMutedOrPaused: false,
      isSyncedWithFriend: true,
      completedDuoSession: true,
    });
    expect(alone.isSyncedWithFriend).toBe(false);
    expect(isConditionMet('duo-vigil', alone)).toBe(false);
  });

  it('eligible conditional species per tier', () => {
    // Saturday 2027-03-06 06:xx, 50-minute session, spin music
    const c = ctx({ at: at(2027, 3, 6, 6), lastSessionMinutes: 50, danceMode: 'spin' });
    const ids = getEligibleConditionalSpecies(c).map((s) => s.id).sort();
    expect(ids).toEqual(
      ['abyssal-nautilus', 'dawn-minnow', 'hyperdrive-leviathan', 'turbo-triggerfish', 'weekend-betta'].sort()
    );
    expect(getEligibleConditionalSpecies(c, 'legendary').map((s) => s.id)).toEqual(['hyperdrive-leviathan']);
  });

  it('server payload carries only what the server cannot observe', () => {
    const payload = toServerHatchContext(ctx({ danceMode: 'bounce' }), 'Asia/Jakarta');
    expect(payload).toEqual({
      timeZone: 'Asia/Jakarta',
      danceMode: 'bounce',
      isAudioMutedOrPaused: false,
      hasFriendInTank: false,
      isSyncedWithFriend: false,
      completedDuoSession: false,
    });
    expect(toServerHatchContext(ctx(), 'UTC', true).forceShiny).toBe(true);
  });

  it('conditional share of a tier', () => {
    expect(conditionalShareOfTier(0)).toBe(0);
    expect(conditionalShareOfTier(1)).toBeCloseTo(30 / 130);
    expect(conditionalShareOfTier(3)).toBeCloseTo(90 / 190);
  });
});
