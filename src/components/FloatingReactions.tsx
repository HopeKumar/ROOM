import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { FloatingReaction } from '../types';

interface FloatingReactionsProps {
  reactions: FloatingReaction[];
}

export default function FloatingReactions({ reactions }: FloatingReactionsProps) {
  return (
    <div className="absolute inset-0 pointer-events-none z-30 overflow-hidden">
      <AnimatePresence>
        {reactions.map((r) => (
          <motion.div
            key={r.id}
            initial={{ 
              opacity: 0, 
              y: '100%', 
              x: `${r.x}%`, 
              scale: r.scale * 0.6, 
              rotate: r.rotation 
            }}
            animate={{ 
              opacity: [0, 1, 1, 0], 
              y: '-20%', 
              x: [`${r.x}%`, `${r.x + (r.rotation > 0 ? 15 : -15)}%`],
              scale: r.scale * 1.2 
            }}
            transition={{ 
              duration: 2.8, 
              ease: "easeOut" 
            }}
            className="absolute bottom-0 flex flex-col items-center select-none"
          >
            <span className="text-3xl lg:text-4xl filter drop-shadow-[0_4px_8px_rgba(0,0,0,0.8)]">
              {r.emoji}
            </span>
            {r.senderName && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/80 text-white font-medium border border-white/20 mt-1 shadow">
                {r.senderName}
              </span>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
