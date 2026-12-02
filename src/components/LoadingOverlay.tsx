import React from 'react';
import { motion } from 'motion/react';
import { Sparkles } from 'lucide-react';

interface LoadingOverlayProps {
  message?: string;
}

export default function LoadingOverlay({ message = 'Synchronizing cinema frames...' }: LoadingOverlayProps) {
  return (
    <div id="loading_overlay_root" className="fixed inset-0 bg-[#090909] z-50 flex flex-col justify-center items-center gap-6">
      <div className="relative w-24 h-24 flex items-center justify-center">
        {/* Glowing back circle */}
        <div className="absolute inset-0 rounded-full bg-[#f26419]/5 blur-xl animate-pulse" />
        
        {/* Rotating ring */}
        <div className="absolute inset-0 rounded-full border border-dashed border-[#262626] animate-[spin_12s_linear_infinite]" />
        
        {/* Animated accent dot */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-[#f26419] shadow-[0_0_10px_#f26419]" />
        
        <Sparkles className="w-5 h-5 text-[#f5f5f7] animate-pulse" />
      </div>

      <div className="space-y-1.5 text-center">
        <span className="font-mono text-[9px] uppercase tracking-widest text-gray-500 block">ROOM SECURE TUNNEL</span>
        <p className="text-xs font-light text-gray-300 tracking-wide animate-pulse">{message}</p>
      </div>
    </div>
  );
}
