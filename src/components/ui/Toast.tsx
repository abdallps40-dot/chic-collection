import React from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';
import { useApp } from '@/contexts/AppContext';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-[110] flex flex-col gap-2 w-[92vw] max-w-md pointer-events-none">
      {toasts.map((toast) => {
        const icon = {
          success: <CheckCircle2 className="w-4 h-4 text-[#27865B] shrink-0" />,
          error: <XCircle className="w-4 h-4 text-[#D94B4B] shrink-0" />,
          warning: <AlertTriangle className="w-4 h-4 text-[#D9822B] shrink-0" />,
          info: <Info className="w-4 h-4 text-[#C6A46C] shrink-0" />,
        }[toast.type];

        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-[#171717] text-[#F6F4F0] border border-[#C6A46C]/35 shadow-xl text-sm animate-fade-in-up"
          >
            {icon}
            <span className="flex-1 leading-snug">{toast.text}</span>
            <button
              onClick={() => dismissToast(toast.id)}
              className="opacity-60 hover:opacity-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
