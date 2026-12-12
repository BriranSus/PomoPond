import React, { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Combine,
  Coins,
  Trash2,
  Waves,
} from 'lucide-react';
import {
  getFishEffectiveGoldPerHour,
  getFishReleaseRefund,
  SPECIES_BY_ID,
} from '../data/species';
import {
  OwnedFish,
  RARITY_META,
  RARITY_ORDER,
  STAR_MULTIPLIERS,
  StarRank,
} from '../types';
import { FishIllustration } from './FishIllustration';
import { ShinyBadge } from './ShinyBadge';

interface FishManagerViewProps {
  ownedFish: OwnedFish[];
  tankCapacity: number;
  onToggleInTank: (fishId: string) => void;
  onMerge: (speciesId: string, stars: 1 | 2) => void;
  onRelease: (fishId: string) => void;
}

interface MergeCandidate {
  speciesId: string;
  stars: 1 | 2;
  count: number;
  /** The server merges Shiny fish first, so any Shiny in the group makes the result Shiny */
  hasShiny: boolean;
}

export const FishManagerView: React.FC<FishManagerViewProps> = ({
  ownedFish,
  tankCapacity,
  onToggleInTank,
  onMerge,
  onRelease,
}) => {
  const [filter, setFilter] = useState<'all' | 'tank' | 'reserve'>('all');
  const [confirmReleaseId, setConfirmReleaseId] = useState<string | null>(null);

  const activeCount = ownedFish.filter((f) => f.inTank).length;
  const reserveCount = ownedFish.length - activeCount;

  // Compute all eligible 3-to-1 merge groups (same speciesId + same stars < 3)
  const mergeCandidates = useMemo<MergeCandidate[]>(() => {
    const counts = new Map<string, MergeCandidate>();
    for (const fish of ownedFish) {
      if (fish.stars === 3) continue;
      const mergeableStars: 1 | 2 = fish.stars;
      const key = `${fish.speciesId}::${mergeableStars}`;
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
        existing.hasShiny = existing.hasShiny || fish.isShiny === true;
      } else {
        counts.set(key, {
          speciesId: fish.speciesId,
          stars: mergeableStars,
          count: 1,
          hasShiny: fish.isShiny === true,
        });
      }
    }
    return Array.from(counts.values())
      .filter((c) => c.count >= 3)
      .sort((a, b) => {
        const gA = getFishEffectiveGoldPerHour(a.speciesId, a.stars);
        const gB = getFishEffectiveGoldPerHour(b.speciesId, b.stars);
        return gB - gA;
      });
  }, [ownedFish]);

  const mergeEligibleKeys = useMemo(() => {
    return new Set(mergeCandidates.map((c) => `${c.speciesId}::${c.stars}`));
  }, [mergeCandidates]);

  const filteredFish = useMemo(() => {
    const list = ownedFish.filter((f) => {
      if (filter === 'tank') return f.inTank;
      if (filter === 'reserve') return !f.inTank;
      return true;
    });
    return [...list].sort((a, b) => {
      // Tank fish first, then highest effective Gold/hr, then rarity
      if (a.inTank !== b.inTank) return a.inTank ? -1 : 1;
      const gDiff =
        getFishEffectiveGoldPerHour(b.speciesId, b.stars) -
        getFishEffectiveGoldPerHour(a.speciesId, a.stars);
      if (gDiff !== 0) return gDiff;
      const rA = RARITY_ORDER.indexOf(SPECIES_BY_ID[a.speciesId]?.rarity ?? 'common');
      const rB = RARITY_ORDER.indexOf(SPECIES_BY_ID[b.speciesId]?.rarity ?? 'common');
      return rB - rA;
    });
  }, [ownedFish, filter]);

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-5 pb-24">
      <div className="max-w-5xl mx-auto">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h1 className="text-lg font-semibold text-slate-100 tracking-tight">
              My Fish · Manage &amp; Merge
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Up to {tankCapacity} fish swim actively. Merge 3 identical specimens to upgrade star rank
              (1★ 1.0x → 2★ 2.5x → 3★ 6.5x). A Shiny in the group is merged first, so the result stays Shiny.
            </p>
          </div>

          <div className="flex items-center rounded-xl bg-white/[0.04] p-1 border border-white/[0.06] text-xs">
            {(
              [
                { id: 'all', label: `All (${ownedFish.length})` },
                { id: 'tank', label: `Tank (${activeCount}/${tankCapacity})` },
                { id: 'reserve', label: `Reserve (${reserveCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                  filter === tab.id
                    ? 'bg-teal-400/20 text-teal-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Ready-to-Merge Section */}
        {mergeCandidates.length > 0 && (
          <div className="mb-5 rounded-2xl bg-amber-400/[0.06] border border-amber-400/25 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-200 mb-3">
              <Combine className="w-4 h-4" />
              Ready to Merge (3 → 1)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {mergeCandidates.map((cand) => {
                const sp = SPECIES_BY_ID[cand.speciesId];
                if (!sp) return null;
                const nextStars = (cand.stars + 1) as StarRank;
                const nextGph = getFishEffectiveGoldPerHour(sp.id, nextStars);

                return (
                  <div
                    key={`${cand.speciesId}::${cand.stars}`}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[#091820]/80 border border-amber-400/20 px-3 py-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FishIllustration
                        species={sp}
                        stars={nextStars}
                        width={54}
                        height={36}
                        shiny={cand.hasShiny}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-100 min-w-0">
                          <span className="truncate">{sp.name}</span>
                          {cand.hasShiny && <ShinyBadge />}
                        </div>
                        <div className="text-[11px] text-amber-300/90 tabular-nums">
                          {'★'.repeat(cand.stars)} → {'★'.repeat(nextStars)} ·{' '}
                          {nextGph.toLocaleString()} G/hr
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onMerge(cand.speciesId, cand.stars)}
                      className="shrink-0 px-2.5 py-1.5 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/35 text-xs font-medium text-amber-100 transition-colors cursor-pointer"
                    >
                      Merge (3 → 1)
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Fish Grid */}
        {filteredFish.length === 0 ? (
          <div className="rounded-2xl bg-[#0a1922]/70 border border-white/[0.06] p-10 text-center">
            <Waves className="w-7 h-7 text-slate-500 mx-auto mb-2.5" />
            <div className="text-sm font-medium text-slate-300">
              {ownedFish.length === 0
                ? 'Your aquarium is waiting for its first specimen'
                : 'No fish in this view'}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {ownedFish.length === 0
                ? 'Purchase a Common Egg in the Egg Shop and complete a focus session to hatch it.'
                : 'Switch filters above to view fish in your tank or reserve.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredFish.map((fish) => {
              const species = SPECIES_BY_ID[fish.speciesId];
              if (!species) return null;
              const meta = RARITY_META[species.rarity];
              const gph = getFishEffectiveGoldPerHour(species.id, fish.stars);
              const refund = getFishReleaseRefund(species.id, fish.stars);
              const tankFull = activeCount >= tankCapacity;
              const canMergeThis =
                fish.stars < 3 && mergeEligibleKeys.has(`${fish.speciesId}::${fish.stars}`);
              const isConfirmingRelease = confirmReleaseId === fish.id;

              return (
                <div
                  key={fish.id}
                  className={`rounded-2xl bg-[#0a1922]/85 border p-3.5 flex flex-col justify-between gap-3 ${meta.border}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-[74px] h-[50px] rounded-xl bg-black/25 border border-white/[0.05] flex items-center justify-center shrink-0">
                        <FishIllustration
                          species={species}
                          stars={fish.stars}
                          width={70}
                          height={46}
                          shiny={fish.isShiny === true}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-medium text-slate-100 truncate">
                            {species.name}
                          </span>
                          {fish.isShiny && <ShinyBadge />}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${meta.badgeBg}`}
                          >
                            {meta.label}
                          </span>
                          <span className="text-xs text-amber-300 tracking-tight">
                            {'★'.repeat(fish.stars)}
                          </span>
                        </div>
                        <div className="text-xs text-teal-200/90 mt-1 tabular-nums">
                          {gph.toLocaleString()} G/hr
                          <span className="text-[10px] text-slate-500 ml-1">
                            ({STAR_MULTIPLIERS[fish.stars]}x)
                          </span>
                        </div>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-md text-[10px] font-medium border ${
                        fish.inTank
                          ? 'bg-teal-400/15 text-teal-200 border-teal-400/25'
                          : 'bg-white/[0.04] text-slate-400 border-white/[0.07]'
                      }`}
                    >
                      {fish.inTank ? 'In Tank' : 'Reserve'}
                    </span>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 pt-2 border-t border-white/[0.05]">
                    <button
                      type="button"
                      disabled={!fish.inTank && tankFull}
                      onClick={() => onToggleInTank(fish.id)}
                      className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg border text-[11px] font-medium transition-colors ${
                        fish.inTank
                          ? 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-slate-300 cursor-pointer'
                          : tankFull
                          ? 'bg-white/[0.02] border-white/[0.05] text-slate-600 cursor-not-allowed'
                          : 'bg-teal-500/15 hover:bg-teal-500/25 border-teal-400/30 text-teal-100 cursor-pointer'
                      }`}
                    >
                      {fish.inTank ? (
                        <>
                          <ArrowDownToLine className="w-3 h-3" />
                          To Reserve
                        </>
                      ) : (
                        <>
                          <ArrowUpFromLine className="w-3 h-3" />
                          {tankFull ? 'Tank Full' : 'Add to Tank'}
                        </>
                      )}
                    </button>

                    {canMergeThis && (
                      <button
                        type="button"
                        onClick={() => onMerge(fish.speciesId, fish.stars as 1 | 2)}
                        title="Merge 3 identical fish"
                        className="flex items-center gap-1 py-1.5 px-2.5 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/30 text-[11px] font-medium text-amber-200 transition-colors cursor-pointer"
                      >
                        <Combine className="w-3 h-3" />
                        Merge
                      </button>
                    )}

                    {isConfirmingRelease ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onRelease(fish.id);
                            setConfirmReleaseId(null);
                          }}
                          className="py-1.5 px-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/35 text-[11px] font-medium text-rose-200 cursor-pointer"
                        >
                          +{refund}G
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmReleaseId(null)}
                          className="py-1.5 px-2 rounded-lg bg-white/[0.05] text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmReleaseId(fish.id)}
                        title={`Release for +${refund} Gold (25% of hourly rate)`}
                        className="flex items-center gap-1 py-1.5 px-2 rounded-lg bg-white/[0.03] hover:bg-rose-500/15 border border-white/[0.06] hover:border-rose-400/30 text-[11px] text-slate-400 hover:text-rose-200 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <Coins className="w-2.5 h-2.5 opacity-70" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
