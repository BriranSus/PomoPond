import React, { useEffect, useState } from 'react';
import { Bug, X } from 'lucide-react';
import { MusicEngineSnapshot } from '../audio/MusicEngine';
import { RARITY_META } from '../types';
import { buildHatchContext, getEligibleConditionalSpecies, SHINY_RATE } from '../utils/gacha';

interface DevToolsPanelProps {
  forceShiny: boolean;
  onForceShinyChange: (on: boolean) => void;
  snapshot: MusicEngineSnapshot;
  lastSessionMinutes: number;
  lastGamingMinutes: number;
  /** Friend flags as this client sees them (the server re-checks them on hatch) */
  friend: { inTank: boolean; synced: boolean; duo: boolean };
}

/**
 * Dev Fast Mode tools. Rendered only by `npm run dev` (import.meta.env.DEV), never in
 * production builds. The Shiny switch is a *request*: the server honours it only for
 * accounts listed in pomopond_internal.dev_testers, so production stays strictly 1/512.
 */
export const DevToolsPanel: React.FC<DevToolsPanelProps> = ({
  forceShiny,
  onForceShinyChange,
  snapshot,
  lastSessionMinutes,
  lastGamingMinutes,
  friend,
}) => {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => setNow(new Date()), 5000);
    return () => window.clearInterval(id);
  }, [open]);

  const ctx = buildHatchContext({
    now,
    lastSessionMinutes,
    lastGamingMinutes,
    danceMode: snapshot.danceMode,
    isAudioMutedOrPaused: snapshot.isSilent,
    hasFriendInTank: friend.inTank,
    isSyncedWithFriend: friend.synced,
    completedDuoSession: friend.duo,
  });
  const yesNo = (v: boolean) => <span className="text-teal-200">{v ? 'yes' : 'no'}</span>;
  const eligible = getEligibleConditionalSpecies(ctx);

  return (
    <div className="fixed left-3 bottom-[124px] z-40 text-[11px]">
      {open ? (
        <div className="w-64 rounded-xl bg-[#0a1a23]/95 border border-amber-400/30 shadow-2xl p-3 text-slate-200 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-semibold text-amber-200">
              <Bug className="w-3.5 h-3.5" />
              Dev Fast Mode
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close dev tools"
              className="p-0.5 rounded text-slate-400 hover:text-slate-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={forceShiny}
              onChange={(e) => onForceShinyChange(e.target.checked)}
              className="mt-0.5 accent-fuchsia-400"
            />
            <span>
              Force Shiny on next hatch
              <span className="block text-[10px] text-slate-500">
                Only works for accounts in pomopond_internal.dev_testers. Production rate: 1/
                {Math.round(1 / SHINY_RATE)}.
              </span>
            </span>
          </label>

          <div className="rounded-lg bg-black/25 border border-white/[0.06] p-2 space-y-1">
            <div className="text-slate-400">Hatch context right now</div>
            <div>
              Dance: <span className="text-teal-200">{snapshot.danceMode}</span> · Silent:{' '}
              <span className="text-teal-200">{snapshot.isSilent ? 'yes' : 'no'}</span>
            </div>
            <div>
              Egg finished by:{' '}
              <span className="text-teal-200">
                {lastGamingMinutes
                  ? `${lastGamingMinutes} min gaming`
                  : lastSessionMinutes
                  ? `${lastSessionMinutes} min focus`
                  : '—'}
              </span>
            </div>
            <div>
              Friend in tank: {yesNo(friend.inTank)} · Synced: {yesNo(friend.synced)} · Duo egg:{' '}
              {yesNo(friend.duo)}
            </div>
            <div className="truncate text-slate-500" title={snapshot.track.title}>
              Track: {snapshot.track.title || '—'}
            </div>
          </div>

          <div>
            <div className="text-slate-400 mb-1">Conditional fish in the pool now</div>
            {eligible.length === 0 ? (
              <div className="text-slate-500">None</div>
            ) : (
              <ul className="space-y-0.5">
                {eligible.map((s) => (
                  <li key={s.id} className="flex items-center gap-1.5">
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: RARITY_META[s.rarity].hex }}
                    />
                    {s.name}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/30 text-amber-200 font-semibold cursor-pointer"
        >
          <Bug className="w-3 h-3" />
          DEV
        </button>
      )}
    </div>
  );
};
