import React, { useState } from 'react';
import { BookOpen, Coins, Hash, Lock, X } from 'lucide-react';
import { FISH_SPECIES, getSpeciesByRarity } from '../data/species';
import {
  FishdexEntry,
  FishSpecies,
  RARITY_META,
  RARITY_ORDER,
  SUB_RARITY_LABELS,
} from '../types';
import { FishIllustration } from './FishIllustration';

interface FishdexViewProps {
  fishdex: Record<string, FishdexEntry>;
}

export const FishdexView: React.FC<FishdexViewProps> = ({ fishdex }) => {
  const [selectedSpecies, setSelectedSpecies] = useState<FishSpecies | null>(null);

  const discoveredCount = FISH_SPECIES.filter(
    (s) => fishdex[s.id]?.discovered
  ).length;

  const selectedEntry = selectedSpecies ? fishdex[selectedSpecies.id] : null;
  const selectedMeta = selectedSpecies ? RARITY_META[selectedSpecies.rarity] : null;

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-5 pb-24">
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-wrap items-end justify-between gap-2 mb-6">
          <div>
            <h1 className="text-lg font-semibold text-slate-100 tracking-tight">
              Fishdex
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Catalog of all 15 aquatic species across 5 rarity tiers. Click any discovered species to read its story.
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

                    if (discovered) {
                      return (
                        <button
                          key={species.id}
                          type="button"
                          onClick={() => setSelectedSpecies(species)}
                          className={`group text-left rounded-2xl border p-4 transition-all cursor-pointer bg-[#0a1922]/85 hover:bg-[#0d202b]/95 ${meta.border}`}
                        >
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-[10px] uppercase tracking-wider text-slate-500">
                              {SUB_RARITY_LABELS[species.subRarity]}
                            </span>
                            <span
                              className="text-xs text-amber-300 tracking-tight"
                              title={`Highest rank: ${entry.maxStars}★`}
                            >
                              {'★'.repeat(entry.maxStars)}
                              <span className="text-slate-700">
                                {'★'.repeat(3 - entry.maxStars)}
                              </span>
                            </span>
                          </div>

                          <div className="h-[68px] rounded-xl bg-black/25 border border-white/[0.04] flex items-center justify-center mb-3 group-hover:border-white/[0.09] transition-colors">
                            <FishIllustration
                              species={species}
                              stars={entry.maxStars}
                              width={106}
                              height={62}
                            />
                          </div>

                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <div className="text-sm font-medium text-slate-100 group-hover:text-teal-200 transition-colors">
                                {species.name}
                              </div>
                              <BookOpen className="w-3.5 h-3.5 text-slate-500 group-hover:text-teal-300 transition-colors shrink-0" />
                            </div>
                            <p className="text-[11px] text-slate-400 mt-1 line-clamp-2 leading-snug">
                              {species.description}
                            </p>
                            <div className="flex items-center justify-between mt-2 text-xs">
                              <span className="text-teal-200/90 tabular-nums">
                                {species.baseGoldPerHour.toLocaleString()} G/hr
                              </span>
                              <span className="text-slate-400 tabular-nums">
                                Hatched: {entry.totalHatched}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    }

                    return (
                      <div
                        key={species.id}
                        className="rounded-2xl border p-4 bg-[#08131a]/70 border-white/[0.05]"
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[10px] uppercase tracking-wider text-slate-500">
                            {SUB_RARITY_LABELS[species.subRarity]}
                          </span>
                          <span className="flex items-center gap-1 text-[10px] text-slate-600">
                            <Lock className="w-2.5 h-2.5" />
                            Locked
                          </span>
                        </div>

                        <div className="h-[68px] rounded-xl bg-black/25 border border-white/[0.04] flex items-center justify-center mb-3">
                          <FishIllustration
                            species={species}
                            stars={1}
                            silhouette
                            width={106}
                            height={62}
                          />
                        </div>

                        <div>
                          <div className="text-sm font-medium text-slate-500 tracking-widest">
                            ???
                          </div>
                          <div className="text-[11px] text-slate-600 mt-1 italic">
                            Hatch this species to uncover its story...
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      {/* Discovered Fish Detail Card Modal */}
      {selectedSpecies && selectedEntry && selectedMeta && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={() => setSelectedSpecies(null)}
        >
          <div
            className={`relative w-full max-w-md rounded-2xl bg-[#0a1a23]/95 border shadow-2xl p-6 text-slate-100 ${selectedMeta.border}`}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedSpecies(null)}
              aria-label="Close"
              className="absolute top-4 right-4 p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 mb-3">
              <span
                className={`px-2.5 py-0.5 rounded-md border text-[11px] font-medium ${selectedMeta.badgeBg}`}
              >
                {selectedMeta.label}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.07] text-[11px] text-slate-300">
                {SUB_RARITY_LABELS[selectedSpecies.subRarity]}
              </span>
            </div>

            <div className="h-32 rounded-xl bg-black/30 border border-white/[0.05] flex items-center justify-center mb-4">
              <FishIllustration
                species={selectedSpecies}
                stars={selectedEntry.maxStars}
                width={176}
                height={108}
                animate
              />
            </div>

            <div className="flex items-center justify-between gap-2 mb-1.5">
              <h2 className="text-lg font-semibold text-slate-50">
                {selectedSpecies.name}
              </h2>
              <span
                className="text-sm text-amber-300 tracking-tight"
                title={`Highest star rank: ${selectedEntry.maxStars}★`}
              >
                {'★'.repeat(selectedEntry.maxStars)}
                <span className="text-slate-700">
                  {'★'.repeat(3 - selectedEntry.maxStars)}
                </span>
              </span>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed mb-4">
              {selectedSpecies.description}
            </p>

            {/* Stats row */}
            <div className="grid grid-cols-2 gap-2.5 mb-4">
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.06] text-xs">
                <Coins className="w-3.5 h-3.5 text-teal-300" />
                <div>
                  <div className="text-[10px] text-slate-400">Base Rate</div>
                  <div className="font-medium text-teal-200 tabular-nums">
                    {selectedSpecies.baseGoldPerHour.toLocaleString()} G/hr
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.06] text-xs">
                <Hash className="w-3.5 h-3.5 text-sky-300" />
                <div>
                  <div className="text-[10px] text-slate-400">Total Hatched</div>
                  <div className="font-medium text-slate-100 tabular-nums">
                    {selectedEntry.totalHatched.toLocaleString()}
                  </div>
                </div>
              </div>
            </div>

            {/* Evocative Lore / Short Story */}
            <div className="rounded-xl bg-black/25 border border-white/[0.06] p-3.5">
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-slate-400 mb-1.5">
                <BookOpen className="w-3 h-3 text-teal-300/80" />
                Field Notes
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {selectedSpecies.story}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
