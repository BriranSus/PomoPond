import React, { useEffect } from 'react';
import { ScrollText, Sparkles, Wrench, Zap, X } from 'lucide-react';
import {
  LATEST_PATCH,
  markPatchLogSeen,
  PATCH_LOG,
  PatchChangeKind,
} from '../data/patchLog';

interface PatchLogModalProps {
  onClose: () => void;
}

const KIND_STYLES: Record<
  PatchChangeKind,
  { label: string; badge: string; icon: typeof Sparkles }
> = {
  added: {
    label: 'Added',
    badge: 'bg-teal-400/15 text-teal-200 border-teal-400/30',
    icon: Sparkles,
  },
  fixed: {
    label: 'Fixed',
    badge: 'bg-emerald-400/15 text-emerald-200 border-emerald-400/30',
    icon: Wrench,
  },
  improved: {
    label: 'Improved',
    badge: 'bg-sky-400/15 text-sky-200 border-sky-400/30',
    icon: Zap,
  },
};

export const PatchLogModal: React.FC<PatchLogModalProps> = ({ onClose }) => {
  useEffect(() => {
    markPatchLogSeen(LATEST_PATCH.version);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="PomoPond Patch Log"
        className="relative w-full max-w-lg max-h-[82vh] flex flex-col rounded-2xl bg-[#0a1a23]/96 border border-white/[0.1] shadow-2xl text-slate-100 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.08] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-teal-500/15 border border-teal-400/30 flex items-center justify-center text-teal-200">
              <ScrollText className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-50">
                Patch Log · What&apos;s New
              </h2>
              <p className="text-[11px] text-slate-400">
                Current version: v{LATEST_PATCH.version}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close patch log"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Releases List */}
        <div className="overflow-y-auto px-5 py-4 space-y-4">
          {PATCH_LOG.map((release, idx) => {
            const isLatest = idx === 0;
            return (
              <section
                key={release.version}
                className={`rounded-2xl border p-4 ${
                  isLatest
                    ? 'bg-teal-500/[0.06] border-teal-400/25'
                    : 'bg-white/[0.025] border-white/[0.06]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-100">
                      v{release.version}
                    </span>
                    {isLatest && (
                      <span className="px-2 py-0.5 rounded-md bg-teal-400/20 border border-teal-400/35 text-[10px] font-semibold uppercase tracking-wide text-teal-100">
                        Latest
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {release.date}
                  </span>
                </div>

                <h3 className="text-xs font-semibold text-slate-200">
                  {release.title}
                </h3>
                <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                  {release.summary}
                </p>

                <ul className="mt-3 space-y-2">
                  {release.changes.map((change, cIdx) => {
                    const style = KIND_STYLES[change.kind];
                    const Icon = style.icon;
                    return (
                      <li
                        key={cIdx}
                        className="flex items-start gap-2 text-[11px] text-slate-300 leading-relaxed"
                      >
                        <span
                          className={`mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9px] font-semibold uppercase tracking-wide shrink-0 ${style.badge}`}
                        >
                          <Icon className="w-2.5 h-2.5" aria-hidden="true" />
                          {style.label}
                        </span>
                        <span>{change.text}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-white/[0.07] flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/35 text-xs font-medium text-teal-100 transition-colors cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
