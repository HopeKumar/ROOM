import React from 'react';
import { Page } from '../types';
import { Home, Gamepad2, ShieldAlert } from 'lucide-react';

interface NotFoundPageProps {
  onNavigate: (page: Page) => void;
}

export default function NotFoundPage({ onNavigate }: NotFoundPageProps) {
  return (
    <div id="not_found_root" className="min-h-screen bg-[#090909] text-[#f5f5f7] font-sans flex flex-col justify-between p-6">
      <header className="max-w-5xl w-full mx-auto py-4">
        <div onClick={() => onNavigate('LANDING')} className="flex items-center gap-3 cursor-pointer">
          <div className="w-8 h-8 rounded-full bg-[#f26419] flex items-center justify-center font-display font-bold text-black text-sm tracking-wider">
            R
          </div>
          <span className="font-display text-lg font-medium tracking-widest text-[#f5f5f7]">ROOM</span>
        </div>
      </header>

      <main className="max-w-3xl w-full mx-auto my-auto text-center space-y-6 py-6">
        <div className="relative inline-flex items-center justify-center p-4 bg-[#111111] border border-[#1b1b1b] rounded-sm">
          <ShieldAlert className="w-8 h-8 text-[#f26419]" />
          <div className="absolute inset-0 rounded-full bg-[#f26419]/5 blur-lg pointer-events-none" />
        </div>

        <div className="space-y-2 max-w-md mx-auto">
          <span className="text-[10px] font-mono uppercase tracking-widest text-gray-500">ERROR SECTOR 404</span>
          <h1 className="font-display text-3xl font-light text-white tracking-tight">Lost in the Cosmos</h1>
          <p className="text-xs text-gray-400 font-light leading-relaxed">
            The social room or collection token you requested does not exist. While we recalculate trajectories, enjoy a round of Pikachu Dash!
          </p>
        </div>

        {/* Dynamic Game Center Embed */}
        <div className="w-full max-w-2xl mx-auto border border-[#1b1b1b] bg-[#111111] rounded-sm p-1.5 shadow-2xl">
          <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#1b1b1b] text-left text-xs font-mono text-gray-500">
            <span className="flex items-center gap-2 text-white">
              <Gamepad2 className="w-3.5 h-3.5 text-[#f26419]" />
              <span>PIKACHU DASH v1.0.4</span>
            </span>
            <span className="text-[10px] animate-pulse text-[#f26419]">● OFFLINE SIMULATION READY</span>
          </div>
          <div className="relative w-full aspect-[2/1] bg-[#0c0c0c] overflow-hidden">
            <iframe 
              src="/pokemon_runner.html" 
              className="w-full h-full border-0 block" 
              title="Pikachu Dash Pokémon Runner Game"
              sandbox="allow-scripts allow-same-origin"
            />
          </div>
        </div>

        <div className="flex justify-center gap-4 pt-2">
          <button 
            onClick={() => onNavigate('DASHBOARD')}
            className="px-6 py-3 bg-[#f26419] text-[#090909] text-xs font-display font-medium uppercase tracking-widest rounded-sm hover:bg-white hover:text-black transition-colors flex items-center gap-2"
          >
            <Home className="w-4 h-4" />
            <span>Return Dashboard</span>
          </button>
        </div>
      </main>

      <footer className="text-center text-[10px] text-gray-600 font-mono uppercase tracking-wider py-4">
        © 2026 ROOM. PREMIUM CLUBHOUSE NETWORKS.
      </footer>
    </div>
  );
}
