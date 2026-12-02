import React from 'react';
import { Home, ArrowRight } from 'lucide-react';

interface EmptyStateProps {
  title: string;
  desc: string;
  actionText?: string;
  onAction?: () => void;
}

export default function EmptyState({ title, desc, actionText, onAction }: EmptyStateProps) {
  return (
    <div id="empty_state_root" className="p-12 bg-[#111111] border border-[#1b1b1b] rounded-sm text-center max-w-md mx-auto space-y-4">
      <div className="w-10 h-10 rounded-sm bg-[#1b1b1b] flex items-center justify-center mx-auto text-[#f26419]">
        <Home className="w-5 h-5" />
      </div>

      <div className="space-y-1.5">
        <h3 className="font-display text-base font-semibold text-white tracking-wide">{title}</h3>
        <p className="text-xs text-gray-400 font-light leading-relaxed">{desc}</p>
      </div>

      {actionText && onAction && (
        <button 
          onClick={onAction}
          className="px-5 py-2.5 bg-[#f26419] text-[#090909] hover:bg-white hover:text-black transition-colors rounded-sm text-[10px] font-display font-medium uppercase tracking-widest flex items-center gap-1.5 mx-auto"
        >
          <span>{actionText}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
