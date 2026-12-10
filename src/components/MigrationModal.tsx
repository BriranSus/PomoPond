import React, { useState } from 'react';
import { CloudUpload, Coins, Fish, HardDrive, Loader2, Sparkles } from 'lucide-react';
import { GameState } from '../types';
import { formatGold } from '../utils/offlineGold';

interface MigrationModalProps {
  localSave: GameState;
  onImport: () => Promise<void>;
  onStartFresh: () => void;
}

export const MigrationModal: React.FC<MigrationModalProps> = ({
  localSave,
  onImport,
  onStartFresh,
}) => {
  const [importing, setImporting] = useState(false);

  const discoveredCount = Object.values(localSave.fishdex).filter(
    (entry) => entry.discovered
  ).length;

  const handleImport = async () => {
    setImporting(true);
    try {
      await onImport();
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl bg-[#0a1a23]/95 border border-teal-400/25 shadow-2xl p-6 text-slate-100">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-10 h-10 rounded-xl bg-teal-400/15 border border-teal-400/30 flex items-center justify-center text-teal-200 shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Local Save Detected
            </h2>
            <p className="text-xs text-slate-400">
              We found a PomoPond v1.0 save stored on this browser.
            </p>
          </div>
        </div>

        {/* Summary card */}
        <div className="my-4 grid grid-cols-3 gap-2 rounded-xl bg-black/30 border border-white/[0.06] p-3 text-center">
          <div>
            <div className="flex items-center justify-center gap-1 text-xs font-semibold text-amber-200 tabular-nums">
              <Coins className="w-3.5 h-3.5 text-amber-300" />
              {formatGold(localSave.gold)} G
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">Gold</div>
          </div>
          <div>
            <div className="flex items-center justify-center gap-1 text-xs font-semibold text-teal-200 tabular-nums">
              <Fish className="w-3.5 h-3.5 text-teal-300" />
              {localSave.ownedFish.length}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">Owned Fish</div>
          </div>
          <div>
            <div className="flex items-center justify-center gap-1 text-xs font-semibold text-sky-200 tabular-nums">
              <Sparkles className="w-3.5 h-3.5 text-sky-300" />
              {discoveredCount} / 15
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">Fishdex</div>
          </div>
        </div>

        <p className="text-xs text-slate-400 leading-relaxed mb-5">
          Would you like to transfer your local aquarium into your cloud account, or begin fresh with the v1.1 starter Guppy?
        </p>

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={importing}
            onClick={handleImport}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-teal-500/25 hover:bg-teal-500/35 border border-teal-400/40 text-xs font-medium text-teal-50 transition-colors cursor-pointer disabled:opacity-50"
          >
            {importing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CloudUpload className="w-4 h-4" />
            )}
            Import Local Save to Cloud
          </button>

          <button
            type="button"
            disabled={importing}
            onClick={onStartFresh}
            className="w-full py-2.5 px-4 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-slate-300 transition-colors cursor-pointer disabled:opacity-50"
          >
            Start Fresh
          </button>
        </div>
      </div>
    </div>
  );
};
