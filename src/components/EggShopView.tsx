import React from 'react';
import { Clock, Coins, Egg, Info, Sparkles } from 'lucide-react';
import { EGG_TIERS } from '../data/eggs';
import { IncubatorState, Rarity, RARITY_META, RARITY_ORDER } from '../types';

interface EggShopViewProps {
  gold: number;
  incubator: IncubatorState | null;
  onBuyEgg: (tier: Rarity) => void;
  onGoToAquarium: () => void;
}

export const EggShopView: React.FC<EggShopViewProps> = ({
  gold,
  incubator,
  onBuyEgg,
  onGoToAquarium,
}) => {
  const incubatorOccupied = incubator !== null;
  const eggReady = incubator !== null && incubator.minutesRemaining <= 0;

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-5 pb-24">
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
          <div>
            <h1 className="text-lg font-semibold text-slate-100 tracking-tight">
              Specimen Egg Shop
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Each egg uses a 2-step weighted roll: Fish Rarity first, then Sub-Rarity
              (70% Standard · 25% Variant · 5% Rare-in-Tier).
            </p>
          </div>

          {incubatorOccupied && (
            <button
              type="button"
              onClick={onGoToAquarium}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                eggReady
                  ? 'bg-teal-500/20 border-teal-400/35 text-teal-100 hover:bg-teal-500/30'
                  : 'bg-white/[0.04] border-white/[0.08] text-slate-300 hover:bg-white/[0.08]'
              }`}
            >
              {eggReady ? (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  Egg Ready — Return to Hatch
                </>
              ) : (
                <>
                  <Clock className="w-3.5 h-3.5" />
                  Incubating ({incubator.minutesRemaining}m left)
                </>
              )}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {EGG_TIERS.map((egg) => {
            const meta = RARITY_META[egg.tier];
            const canAfford = gold >= egg.cost;
            const disabled = incubatorOccupied || !canAfford;

            return (
              <div
                key={egg.tier}
                className={`flex flex-col justify-between rounded-2xl bg-[#0a1922]/85 backdrop-blur-md border p-4 transition-colors ${meta.border}`}
              >
                <div>
                  {/* Card header */}
                  <div className="flex items-start justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-10 h-10 rounded-xl border flex items-center justify-center ${meta.bg} ${meta.border} ${meta.text}`}
                      >
                        <Egg className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-slate-100">
                          {egg.name}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5 tabular-nums">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {egg.incubationMinutes} min
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.04] border border-white/[0.07] text-xs font-medium text-amber-200 tabular-nums">
                      <Coins className="w-3 h-3 text-amber-300" />
                      {egg.cost.toLocaleString()} G
                    </div>
                  </div>

                  <p className="text-xs text-slate-400 leading-relaxed mb-3.5">
                    {egg.description}
                  </p>

                  {/* Probability Table */}
                  <div className="rounded-xl bg-black/25 border border-white/[0.05] p-2.5 mb-4">
                    <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-400 mb-2">
                      <Info className="w-3 h-3" />
                      Rarity Drop Rates
                    </div>
                    <div className="space-y-1.5">
                      {RARITY_ORDER.map((rarity) => {
                        const pct = egg.probabilities[rarity];
                        const rMeta = RARITY_META[rarity];
                        return (
                          <div
                            key={rarity}
                            className="flex items-center gap-2 text-[11px]"
                          >
                            <span className={`w-16 ${rMeta.text}`}>
                              {rMeta.label}
                            </span>
                            <div className="flex-1 h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.max(2, pct)}%`,
                                  backgroundColor: rMeta.hex,
                                  opacity: 0.78,
                                }}
                              />
                            </div>
                            <span className="w-10 text-right text-slate-300 tabular-nums">
                              {pct.toFixed(1)}%
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Purchase button */}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onBuyEgg(egg.tier)}
                  className={`w-full py-2 px-3 rounded-xl border text-xs font-medium transition-colors ${
                    !disabled
                      ? 'bg-teal-500/20 hover:bg-teal-500/30 border-teal-400/35 text-teal-100 cursor-pointer'
                      : 'bg-white/[0.03] border-white/[0.06] text-slate-500 cursor-not-allowed'
                  }`}
                >
                  {incubatorOccupied
                    ? 'Incubator Occupied'
                    : !canAfford
                    ? `Need ${(egg.cost - Math.floor(gold)).toLocaleString()} more G`
                    : `Place in Incubator · ${egg.cost.toLocaleString()} G`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
