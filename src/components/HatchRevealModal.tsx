import React, { useEffect, useState } from 'react';
import { Egg, X } from 'lucide-react';
import { HatchResult, RARITY_META, SUB_RARITY_LABELS } from '../types';
import { FishIllustration } from './FishIllustration';
import { ShinyBadge } from './ShinyBadge';

interface HatchRevealModalProps {
  result: HatchResult | null;
  onClose: () => void;
}

export const HatchRevealModal: React.FC<HatchRevealModalProps> = ({
  result,
  onClose,
}) => {
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    if (!result) {
      setRevealed(false);
      return;
    }
    setRevealed(false);
    const t = window.setTimeout(() => setRevealed(true), 650);
    return () => window.clearTimeout(t);
  }, [result]);

  if (!result) return null;

  const { species, isNewDiscovery, placedInTank } = result;
  const isShiny = result.fish.isShiny === true;
  const meta = RARITY_META[species.rarity];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      onClick={revealed ? onClose : undefined}
    >
      <div
        className={`relative w-full max-w-sm rounded-2xl bg-[#0a1a23]/95 border p-6 text-center shadow-2xl transition-all duration-300 ${meta.border}`}
        onClick={(e) => e.stopPropagation()}
      >
        {revealed && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute top-3.5 right-3.5 p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {!revealed ? (
          <div className="py-10 flex flex-col items-center">
            <div
              className={`w-16 h-16 rounded-2xl border flex items-center justify-center mb-4 animate-pulse ${meta.bg} ${meta.border} ${meta.text}`}
            >
              <Egg className="w-8 h-8 animate-bounce" />
            </div>
            <div className="text-sm font-medium text-slate-200">
              Hatching specimen...
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Preparing aquarium entry
            </div>
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-center gap-2 mb-3">
              <span
                className={`px-2.5 py-0.5 rounded-md border text-[11px] font-medium ${meta.badgeBg}`}
              >
                {meta.label} · {SUB_RARITY_LABELS[species.subRarity]}
              </span>
              {isShiny && <ShinyBadge size="sm" />}
              {isNewDiscovery && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-400/15 border border-teal-400/30 text-[11px] font-medium text-teal-200">
                  New
                </span>
              )}
            </div>

            <div className="my-3 h-28 rounded-xl bg-black/30 border border-white/[0.05] flex items-center justify-center">
              <FishIllustration
                species={species}
                stars={1}
                width={150}
                height={92}
                animate
                shiny={isShiny}
              />
            </div>

            <h2 className="text-lg font-semibold text-slate-100">
              {isShiny ? `Shiny ${species.name}` : species.name}
            </h2>
            {isShiny && (
              <p className="text-[11px] text-fuchsia-200/80 mt-0.5">
                A 1-in-512 color variant. Same Gold/hr, rarer look.
              </p>
            )}
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              {species.description}
            </p>

            <div className="mt-4 flex items-center justify-center gap-4 text-xs">
              <div className="px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-teal-200 tabular-nums">
                {species.baseGoldPerHour.toLocaleString()} G/hr
              </div>
              <div className="px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-slate-300">
                {placedInTank ? 'Added to Aquarium' : 'Tank Full → Reserve'}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="mt-5 w-full py-2 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/35 text-xs font-medium text-teal-100 transition-colors cursor-pointer"
            >
              Continue
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
