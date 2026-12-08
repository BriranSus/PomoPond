import React from 'react';
import { FISH_SPECIES, getSpeciesByRarity } from '../data/species';
import {
  FishdexEntry,
  RARITY_META,
  RARITY_ORDER,
  SUB_RARITY_LABELS,
} from '../types';
import { FishIllustration } from './FishIllustration';

interface FishdexViewProps {
  fishdex: Record<string, FishdexEntry>;
}

export const FishdexView: React.FC<FishdexViewProps> = ({ fishdex }) => {
  const discoveredCount = FISH_SPECIES.filter(
    (s) => fishdex[s.id]?.discovered
  ).length;

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-5 pb-24">
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-wrap items-end justify-between gap-2 mb-6">
          <div>
            <h1 className="text-lg font-semibold text-slate-100 tracking-tight">
              Fishdex
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Catalog of all 15 aquatic species across 5 rarity tiers.
            </p>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.07] text-xs font-medium text-slate-200 tabular-nums">
            {discoveredCount} / {FISH_SPECIES.length} Discovered
          </div>
        </div>

        <div className="space-y-6">
          {RARITY_ORDER.map((rarity) => {
            const meta = RARITY_META[rarity];
            const tierSpecies = getSpeciesByRarity(rarity);

            return (
              <section key={rarity}>
                <div className="flex items-center gap-2 mb-3">
                  <span className={`w-2 h-2 rounded-full ${meta.dot}`} />
                  <h2
                    className={`text-xs font-semibold uppercase tracking-wider ${meta.text}`}
                  >
                    {meta.label} Tier
                  </h2>
                  <div className="flex-1 h-px bg-white/[0.06]" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {tierSpecies.map((species) => {
                    const entry = fishdex[species.id];
                    const discovered = Boolean(entry?.discovered);

                    return (
                      <div
                        key={species.id}
                        className={`rounded-2xl border p-4 transition-colors ${
                          discovered
                            ? `bg-[#0a1922]/85 ${meta.border}`
                            : 'bg-[#08131a]/70 border-white/[0.05]'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[10px] uppercase tracking-wider text-slate-500">
                            {SUB_RARITY_LABELS[species.subRarity]}
                          </span>
                          {discovered ? (
                            <span
                              className="text-xs text-amber-300 tracking-tight"
                              title={`Highest rank: ${entry.maxStars}★`}
                            >
                              {'★'.repeat(entry.maxStars)}
                              <span className="text-slate-700">
                                {'★'.repeat(3 - entry.maxStars)}
                              </span>
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-600">Locked</span>
                          )}
                        </div>

                        <div className="h-[68px] rounded-xl bg-black/25 border border-white/[0.04] flex items-center justify-center mb-3">
                          <FishIllustration
                            species={species}
                            stars={discovered ? entry.maxStars : 1}
                            silhouette={!discovered}
                            width={106}
                            height={62}
                          />
                        </div>

                        {discovered ? (
                          <div>
                            <div className="text-sm font-medium text-slate-100">
                              {species.name}
                            </div>
                            <div className="flex items-center justify-between mt-1.5 text-xs">
                              <span className="text-teal-200/90 tabular-nums">
                                {species.baseGoldPerHour.toLocaleString()} G/hr
                              </span>
                              <span className="text-slate-400 tabular-nums">
                                Hatched: {entry.totalHatched}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="text-sm font-medium text-slate-500 tracking-widest">
                              ???
                            </div>
                            <div className="text-[11px] text-slate-600 mt-1">
                              Undiscovered species
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
};
