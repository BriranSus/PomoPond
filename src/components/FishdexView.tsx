import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Coins, Compass, Hash, Lock, X } from 'lucide-react';
import { FISH_SPECIES, getSpeciesByRarity } from '../data/species';
import {
  FishdexEntry,
  FishSpecies,
  RARITY_META,
  RARITY_ORDER,
  SUB_RARITY_LABELS,
} from '../types';
import { FishIllustration } from './FishIllustration';
import { ShinyBadge } from './ShinyBadge';

interface FishdexViewProps {
  fishdex: Record<string, FishdexEntry>;
}

export const FishdexView: React.FC<FishdexViewProps> = ({ fishdex }) => {
  const [selectedSpecies, setSelectedSpecies] = useState<FishSpecies | null>(null);
  const [hintSpecies, setHintSpecies] = useState<FishSpecies | null>(null);
  const [showShinyVariant, setShowShinyVariant] = useState(false);

  const hintCloseRef = useRef<HTMLButtonElement | null>(null);
  const detailCloseRef = useRef<HTMLButtonElement | null>(null);
  const anyModalOpen = Boolean(hintSpecies || selectedSpecies);

  // Keyboard support for both modals: focus the Close button, Escape closes, and focus
  // returns to the card that opened the modal.
  useEffect(() => {
    if (!anyModalOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    (hintCloseRef.current ?? detailCloseRef.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHintSpecies(null);
        setSelectedSpecies(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, [anyModalOpen]);

  const openDetail = (species: FishSpecies) => {
    setShowShinyVariant(false);
    setSelectedSpecies(species);
  };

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
              Catalog of all {FISH_SPECIES.length} aquatic species across 5 rarity tiers. Click a
              discovered species to read its story, or a locked conditional species for a hint.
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
                          onClick={() => openDetail(species)}
                          className={`group text-left rounded-2xl border p-4 transition-all cursor-pointer bg-[#0a1922]/85 hover:bg-[#0d202b]/95 ${meta.border}`}
                        >
                          <div className="flex items-center justify-between mb-2">
                            <span className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-slate-500">
                              {SUB_RARITY_LABELS[species.subRarity]}
                              {entry.hasShiny && <ShinyBadge />}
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

                    const lockedBody = (
                      <>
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
                          {species.hint ? (
                            <div className="flex items-center gap-1 text-[11px] text-slate-500 mt-1 italic group-hover:text-teal-200/80 transition-colors">
                              <Compass className="w-3 h-3 shrink-0" />
                              Rumors surround this species. Tap for a hint...
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-600 mt-1 italic">
                              Hatch this species to uncover its story...
                            </div>
                          )}
                        </div>
                      </>
                    );

                    // Locked conditional species open a cryptic hint; others are not clickable
                    if (species.hint) {
                      return (
                        <button
                          key={species.id}
                          type="button"
                          onClick={() => setHintSpecies(species)}
                          aria-label="Locked species: read its hint"
                          className="group text-left rounded-2xl border p-4 bg-[#08131a]/70 border-white/[0.07] hover:border-teal-400/25 hover:bg-[#0a1820]/80 transition-colors cursor-pointer"
                        >
                          {lockedBody}
                        </button>
                      );
                    }

                    return (
                      <div
                        key={species.id}
                        className="rounded-2xl border p-4 bg-[#08131a]/70 border-white/[0.05]"
                      >
                        {lockedBody}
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
            role="dialog"
            aria-modal="true"
            aria-label={selectedSpecies.name}
            className={`relative w-full max-w-md rounded-2xl bg-[#0a1a23]/95 border shadow-2xl p-6 text-slate-100 ${selectedMeta.border}`}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              ref={detailCloseRef}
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
              {showShinyVariant && <ShinyBadge size="sm" />}
            </div>

            <div className="relative h-32 rounded-xl bg-black/30 border border-white/[0.05] flex items-center justify-center mb-4">
              <FishIllustration
                species={selectedSpecies}
                stars={selectedEntry.maxStars}
                width={176}
                height={108}
                animate
                shiny={showShinyVariant}
              />
              {selectedEntry.hasShiny && (
                <div
                  role="group"
                  aria-label="Appearance"
                  className="absolute bottom-2 right-2 flex items-center rounded-lg bg-black/45 border border-white/[0.08] p-0.5 text-[10px] font-medium"
                >
                  {(
                    [
                      { id: false, label: 'Normal' },
                      { id: true, label: 'Shiny' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setShowShinyVariant(opt.id)}
                      aria-pressed={showShinyVariant === opt.id}
                      className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                        showShinyVariant === opt.id
                          ? opt.id
                            ? 'bg-fuchsia-400/20 text-fuchsia-100'
                            : 'bg-teal-400/20 text-teal-100'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 mb-1.5">
              <h2 className="text-lg font-semibold text-slate-50">
                {showShinyVariant ? `Shiny ${selectedSpecies.name}` : selectedSpecies.name}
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
              {selectedSpecies.hint && (
                <p className="mt-2.5 pt-2.5 border-t border-white/[0.06] text-[11px] text-slate-400 italic leading-relaxed">
                  Field rumor: {selectedSpecies.hint}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Locked Conditional Species — cryptic hint only */}
      {hintSpecies && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={() => setHintSpecies(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Species hint"
            className="relative w-full max-w-xs rounded-2xl bg-[#0a1a23]/95 border border-white/[0.1] shadow-2xl p-5 text-center text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              ref={hintCloseRef}
              type="button"
              onClick={() => setHintSpecies(null)}
              aria-label="Close"
              className="absolute top-3.5 right-3.5 p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="h-20 rounded-xl bg-black/30 border border-white/[0.05] flex items-center justify-center mb-3">
              <FishIllustration species={hintSpecies} silhouette width={130} height={74} />
            </div>
            <div className="flex items-center justify-center gap-1.5 text-[10px] uppercase tracking-wider text-slate-400 mb-2">
              <Compass className="w-3 h-3 text-teal-300/80" />
              Field Rumor
            </div>
            <p className="text-sm text-slate-200 italic leading-relaxed">“{hintSpecies.hint}”</p>
          </div>
        </div>
      )}
    </div>
  );
};
