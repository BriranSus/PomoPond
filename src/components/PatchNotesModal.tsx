import React, { useEffect, useRef } from 'react';
import { Sparkles, X } from 'lucide-react';
import { PatchNote } from '../data/patchNotes';

interface PatchNotesModalProps {
  notes: PatchNote[];
  /** 'update': the notes of a new version (shown once); 'history': opened from the top bar */
  variant: 'update' | 'history';
  currentVersion: string;
  onClose: () => void;
}

const HEADING_TONE: Record<string, string> = {
  New: 'text-teal-200 bg-teal-400/10 border-teal-400/25',
  Improvements: 'text-sky-200 bg-sky-400/10 border-sky-400/25',
  Fixes: 'text-amber-200 bg-amber-400/10 border-amber-400/25',
  Notes: 'text-slate-300 bg-white/[0.05] border-white/[0.1]',
};

function formatDate(date?: string): string | null {
  if (!date) return null;
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** "What's new" window: the notes of one or more versions, newest first. */
export const PatchNotesModal: React.FC<PatchNotesModalProps> = ({
  notes,
  variant,
  currentVersion,
  onClose,
}) => {
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (notes.length === 0) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="patch-notes-title"
        className="relative w-full max-w-md max-h-[86vh] flex flex-col rounded-2xl bg-[#0a1a23]/95 border border-white/[0.1] shadow-2xl text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 border-b border-white/[0.07]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-500/15 border border-teal-400/30 flex items-center justify-center text-teal-200 shrink-0">
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="patch-notes-title" className="text-sm font-semibold">
                {variant === 'update' ? "What's new in PomoPond" : 'Patch notes'}
              </h2>
              <div className="text-[11px] text-slate-400">
                {variant === 'update'
                  ? `Updated to v${currentVersion}`
                  : `You're on v${currentVersion}`}
              </div>
            </div>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close patch notes"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 space-y-5">
          {notes.map((note) => (
            <article key={note.version} className="space-y-2.5">
              <header className="flex items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="text-xs font-semibold text-teal-200 tabular-nums">v{note.version}</span>
                  {note.title && <span className="text-xs text-slate-200 truncate">{note.title}</span>}
                </div>
                {note.date && (
                  <span className="text-[10px] text-slate-500 shrink-0">{formatDate(note.date)}</span>
                )}
              </header>
              {note.sections.map((section) => (
                <section key={section.heading}>
                  <span
                    className={`inline-block mb-1.5 px-1.5 py-0.5 rounded-md border text-[10px] font-medium ${
                      HEADING_TONE[section.heading] ?? HEADING_TONE.Notes
                    }`}
                  >
                    {section.heading}
                  </span>
                  <ul className="space-y-1.5">
                    {section.items.map((item) => (
                      <li key={item} className="flex gap-2 text-[12px] leading-relaxed text-slate-300">
                        <span className="mt-[7px] w-1 h-1 rounded-full bg-slate-500 shrink-0" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </article>
          ))}
        </div>

        <div className="px-5 pb-5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/35 text-xs font-medium text-teal-100 cursor-pointer"
          >
            {variant === 'update' ? 'Got it' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
