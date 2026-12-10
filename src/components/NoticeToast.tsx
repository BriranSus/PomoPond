import React, { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type NoticeTone = 'info' | 'success' | 'error';

export interface Notice {
  id: string;
  tone: NoticeTone;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface NoticeToastProps {
  notice: Notice | null;
  onClose: () => void;
}

const TONE_STYLES: Record<NoticeTone, { border: string; icon: React.ReactNode }> = {
  info: {
    border: 'border-sky-400/30',
    icon: <Info className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />,
  },
  success: {
    border: 'border-teal-400/30',
    icon: <CheckCircle2 className="w-4 h-4 text-teal-300 shrink-0 mt-0.5" />,
  },
  error: {
    border: 'border-rose-400/35',
    icon: <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />,
  },
};

/** Small, unobtrusive status toast (save errors, server rejections, confirmations). */
export const NoticeToast: React.FC<NoticeToastProps> = ({ notice, onClose }) => {
  useEffect(() => {
    if (!notice) return;
    const ms = notice.tone === 'error' ? 9000 : 4500;
    const t = window.setTimeout(onClose, ms);
    return () => window.clearTimeout(t);
  }, [notice, onClose]);

  if (!notice) return null;
  const tone = TONE_STYLES[notice.tone];

  return (
    <div
      role={notice.tone === 'error' ? 'alert' : 'status'}
      className={`fixed bottom-20 left-1/2 -translate-x-1/2 z-50 max-w-sm w-[calc(100vw-2rem)] sm:w-auto rounded-xl bg-[#0a1c26]/95 border ${tone.border} backdrop-blur-xl shadow-2xl p-3 text-xs animate-[fadeIn_200ms_ease-out]`}
    >
      <div className="flex items-start gap-2.5">
        {tone.icon}
        <div className="flex-1 min-w-0 text-slate-200 leading-relaxed">
          {notice.message}
          {notice.actionLabel && notice.onAction && (
            <button
              type="button"
              onClick={() => {
                notice.onAction?.();
                onClose();
              }}
              className="ml-2 font-medium text-teal-300 hover:text-teal-200 underline-offset-2 hover:underline cursor-pointer"
            >
              {notice.actionLabel}
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss"
          className="text-slate-500 hover:text-slate-200 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
