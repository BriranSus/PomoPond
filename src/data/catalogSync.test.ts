import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CONDITIONAL_WEIGHT, SHINY_RATE } from '../utils/gacha';
import { EGG_TIERS, SUB_RARITY_WEIGHTS } from './eggs';
import { LATEST_PATCH, PATCH_LOG } from './patchLog';
import { FISH_SPECIES } from './species';

/**
 * The server (supabase/schema.sql) is the source of truth for gacha odds, prices and
 * gold rates. The client catalog is used for display only, so both must match exactly.
 */
const schema = readFileSync(
  fileURLToPath(new URL('../../supabase/schema.sql', import.meta.url)),
  'utf8'
);

function seedBlock(table: string): string {
  const start = schema.indexOf(`insert into public.${table}`);
  expect(start, `seed for ${table} not found`).toBeGreaterThan(-1);
  const end = schema.indexOf('on conflict', start);
  return schema.slice(start, end);
}

describe('server catalog matches client data', () => {
  it('fish species (id, rarity, sub-rarity, base gold/hr, condition)', () => {
    const rows = [
      ...seedBlock('fish_species').matchAll(
        /\('([^']+)',\s*'([^']+)',\s*'([^']+)',\s*([\d.]+),\s*(null|'[^']+')\)/g
      ),
    ].map((m) => ({
      id: m[1],
      rarity: m[2],
      subRarity: m[3],
      baseGoldPerHour: Number(m[4]),
      condition: m[5] === 'null' ? null : m[5].slice(1, -1),
    }));
    const client = FISH_SPECIES.map((s) => ({
      id: s.id,
      rarity: s.rarity,
      subRarity: s.subRarity,
      baseGoldPerHour: s.baseGoldPerHour,
      condition: s.condition ?? null,
    }));
    expect(rows).toEqual(client);
  });

  it('every hatch condition is implemented by the server', () => {
    const fn = schema.slice(schema.indexOf('function pomopond_internal.hatch_condition_met'));
    for (const s of FISH_SPECIES.filter((sp) => sp.condition)) {
      expect(fn, `condition ${s.condition}`).toContain(`when '${s.condition}'`);
    }
  });

  it('conditional weight and Shiny rate match the server roll', () => {
    expect(schema).toContain(`v_roll := random() * (100 + ${CONDITIONAL_WEIGHT} * v_eligible_count);`);
    expect(SHINY_RATE).toBe(1 / 512);
    expect(schema).toContain('v_shiny := random() < (1.0 / 512);');
  });

  it('egg tiers (cost, incubation, probabilities)', () => {
    const rows = [
      ...seedBlock('egg_tiers').matchAll(
        /\('([^']+)',\s*([\d.]+),\s*([\d.]+),\s*([\d.]+),\s*([\d.]+),\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)\)/g
      ),
    ].map((m) => ({
      tier: m[1],
      cost: Number(m[2]),
      incubationMinutes: Number(m[3]),
      probabilities: {
        common: Number(m[4]),
        uncommon: Number(m[5]),
        rare: Number(m[6]),
        epic: Number(m[7]),
        legendary: Number(m[8]),
      },
    }));
    const client = EGG_TIERS.map((e) => ({
      tier: e.tier,
      cost: e.cost,
      incubationMinutes: e.incubationMinutes,
      probabilities: e.probabilities,
    }));
    expect(rows).toEqual(client);
  });

  it('every egg tier probability table sums to 100', () => {
    for (const egg of EGG_TIERS) {
      const sum = Object.values(egg.probabilities).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(100, 6);
    }
  });

  it('sub-rarity weights match the server roll (70 / 25 / 5)', () => {
    expect(SUB_RARITY_WEIGHTS.map((w) => w.weight)).toEqual([70, 25, 5]);
    expect(schema).toMatch(/if v_roll < 70 then[\s\S]*v_sub := 'standard'[\s\S]*elsif v_roll < 95 then[\s\S]*v_sub := 'variant'/);
  });

  it('star multipliers match', () => {
    expect(schema).toContain('case p_stars when 3 then 6.5 when 2 then 2.5 else 1.0 end');
  });

  it('patch log latest version matches package.json', () => {
    const pkg = JSON.parse(
      readFileSync(fileURLToPath(new URL('../../package.json', import.meta.url)), 'utf8')
    ) as { version: string };
    expect(PATCH_LOG.length).toBeGreaterThan(0);
    expect(LATEST_PATCH.version).toBe(pkg.version);
  });
});
