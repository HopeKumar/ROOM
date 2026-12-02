import React, { useState } from 'react';
import { Page } from '../types';
import { X, Sparkles, Shield, Cpu, Users, Radio, Film } from 'lucide-react';

interface LandingPageProps {
  onNavigate: (page: Page) => void;
  onJoinRoomDirect?: (codeOrUrl: string) => void;
}

export default function LandingPage({ onNavigate, onJoinRoomDirect }: LandingPageProps) {
  const [showFeaturesModal, setShowFeaturesModal] = useState(false);
  const [showArchitectureModal, setShowArchitectureModal] = useState(false);
  const [quickCode, setQuickCode] = useState('');

  const handleEnterClubhouse = () => {
    // Navigate to Auth/Login Page so the user can enter the clubhouse
    onNavigate('AUTH_LOGIN');
  };

  const handleQuickJoin = () => {
    const trimmed = quickCode.trim();
    if (!trimmed) return;
    if (onJoinRoomDirect) {
      onJoinRoomDirect(trimmed);
    } else {
      onNavigate('AUTH_LOGIN');
    }
  };

  return (
    <div 
      id="landing_page_root" 
      className="relative min-h-screen w-full overflow-hidden flex flex-col justify-between bg-black selection:bg-white/20"
      style={{ fontFamily: "var(--font-body), sans-serif" }}
    >
      {/* Fullscreen Loop Video Background */}
      <video
        autoPlay
        loop
        muted
        playsInline
        className="absolute inset-0 w-full h-full object-cover z-0 pointer-events-none"
        src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260314_131748_f2ca2a28-fed7-44c8-b9a9-bd9acdd5ec31.mp4"
      />

      {/* Video Overlay Tint for Cinematic Contrast */}
      <div className="absolute inset-0 bg-black/25 z-0 pointer-events-none" />

      {/* Premium Warm Amber Ambient Luminescence overlay to brighten the scene */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(242,100,25,0.08)_0%,transparent_70%)] z-0 pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black via-transparent to-transparent opacity-40 z-0 pointer-events-none" />

      {/* Navigation Bar */}
      <nav className="relative z-10 w-full">
        <div className="flex flex-row justify-between items-center px-8 py-6 max-w-7xl mx-auto">
          {/* Logo */}
          <div 
            onClick={() => onNavigate('LANDING')}
            className="cursor-pointer text-3xl tracking-widest text-white hover:opacity-90 transition-opacity flex items-center gap-3"
            style={{ fontFamily: "'Instrument Serif', serif" }}
          >
            <div className="w-8 h-8 rounded-full bg-[#f26419] flex items-center justify-center font-display font-bold text-black text-sm tracking-wider">
              R
            </div>
            <span>ROOM<sup className="text-xs">®</sup></span>
          </div>

          {/* Navigation Links (hidden on mobile, flex on desktop) */}
          <div className="hidden md:flex flex-row items-center gap-8">
            <button 
              onClick={() => onNavigate('LANDING')} 
              className="text-sm font-medium text-white transition-colors"
            >
              Home
            </button>
            <button 
              onClick={() => setShowFeaturesModal(true)} 
              className="text-sm font-medium text-gray-400 hover:text-white transition-colors cursor-pointer"
            >
              Features
            </button>
            <button 
              onClick={() => setShowArchitectureModal(true)} 
              className="text-sm font-medium text-gray-400 hover:text-white transition-colors cursor-pointer"
            >
              Architecture
            </button>
            <button 
              onClick={() => onNavigate('DASHBOARD')} 
              className="text-sm font-medium text-gray-400 hover:text-white transition-colors cursor-pointer"
            >
              Clubhouse
            </button>
            <button 
              onClick={() => onNavigate('DATABASE_EXPLORER')} 
              className="text-xs font-mono uppercase tracking-wider text-[#10b981] hover:text-white transition-colors cursor-pointer flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#10b981]/10 border border-[#10b981]/30"
              title="Inspect live MongoDB database collections & telemetry"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#10b981] animate-pulse" />
              DB Explorer
            </button>
          </div>

          {/* Nav CTA Button */}
          <div className="flex items-center gap-3">
            <button 
              onClick={() => onNavigate('AUTH_LOGIN')}
              className="text-xs font-mono uppercase tracking-widest text-gray-300 hover:text-white px-4 py-2 transition-colors cursor-pointer"
            >
              Sign In
            </button>
            <button 
              onClick={handleEnterClubhouse}
              className="liquid-glass rounded-full px-6 py-2.5 text-sm text-white hover:scale-[1.03] transition-transform duration-300 cursor-pointer"
            >
              Enter Clubhouse
            </button>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <main className="relative z-10 flex-grow flex flex-col justify-center items-center text-center px-6 py-[90px] pt-32 pb-40">
        <div className="max-w-7xl mx-auto flex flex-col items-center">
          
          {/* Main Cinematic H1 Heading */}
          <h1 
            className="text-5xl sm:text-7xl md:text-8xl font-normal leading-[0.95] tracking-[-2.46px] max-w-7xl text-white animate-fade-rise"
            style={{ fontFamily: "'Instrument Serif', serif" }}
          >
            Be <em className="not-italic text-gray-400">together</em>, from <em className="not-italic text-gray-400">anywhere.</em>
          </h1>

          {/* Cinematic Subtext */}
          <p className="text-gray-400 text-base sm:text-lg max-w-2xl mt-8 leading-relaxed animate-fade-rise-delay font-light">
            Synchronize movies, soundscapes, shared ideas, and gaming streams perfectly inside virtual rooms built for comfortable togetherness. Escape the noise and connect in a cinema designed for your circle.
          </p>

          {/* Google Meet-Style Join or Enter Actions */}
          <div className="flex flex-col sm:flex-row items-center gap-4 mt-20 max-w-xl w-full justify-center animate-fade-rise-delay-2">
            <button 
              onClick={handleEnterClubhouse}
              className="liquid-glass rounded-full px-8 py-4 text-sm text-white hover:scale-[1.03] transition-all duration-300 cursor-pointer w-full sm:w-auto font-medium shadow-lg"
            >
              Enter Clubhouse
            </button>
            <div className="flex items-center gap-2 w-full sm:w-auto bg-[#111111]/80 border border-white/15 focus-within:border-[#f26419] rounded-full p-1.5 pl-4 backdrop-blur-md transition-all">
              <input 
                type="text"
                placeholder="Enter a code or link"
                value={quickCode}
                onChange={(e) => setQuickCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleQuickJoin();
                }}
                className="bg-transparent text-sm text-white placeholder:text-gray-500 outline-none w-full sm:w-48 font-mono"
              />
              <button 
                onClick={handleQuickJoin}
                disabled={!quickCode.trim()}
                className="px-5 py-2.5 bg-[#f26419] hover:bg-white hover:text-black text-black text-xs font-mono uppercase font-bold rounded-full transition-all disabled:opacity-40 disabled:hover:bg-[#f26419] disabled:hover:text-black cursor-pointer shadow-md"
              >
                Join
              </button>
            </div>
          </div>
        </div>
      </main>

      {/* Decorative Minimal Bottom Space */}
      <div className="relative z-10 w-full py-4 text-center">
        <span className="text-[10px] font-mono tracking-widest text-white/20 uppercase">
          © 2026 ROOM. Premium Clubhouse Networks. All rights reserved.
        </span>
      </div>

      {/* Features Modal */}
      {showFeaturesModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="bg-[#111111] border border-[#262626] rounded-sm max-w-lg w-full p-6 text-left shadow-2xl relative">
            <button 
              onClick={() => setShowFeaturesModal(false)}
              className="absolute top-4 right-4 text-gray-500 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 mb-4">
              <Sparkles className="w-4 h-4 text-[#f26419]" />
              <h3 className="font-display text-xl font-light text-white tracking-wide">Clubhouse Features</h3>
            </div>
            <div className="space-y-4 text-xs font-light text-gray-300 leading-relaxed">
              <div className="p-3 bg-white/5 border border-white/10 rounded-sm">
                <div className="flex items-center gap-2 font-mono uppercase text-[#f26419] font-medium mb-1">
                  <Film className="w-3.5 h-3.5" /> Synchronized Cinema
                </div>
                <p>Sub-100ms drift playback synchronization with host authority, queue management, and real-time state broadcast.</p>
              </div>
              <div className="p-3 bg-white/5 border border-white/10 rounded-sm">
                <div className="flex items-center gap-2 font-mono uppercase text-[#f26419] font-medium mb-1">
                  <Radio className="w-3.5 h-3.5" /> Spatial Voice & SFU Video
                </div>
                <p>Real-time low-latency conferencing powered by LiveKit SFU, screen sharing, and directional audio controls.</p>
              </div>
              <div className="p-3 bg-white/5 border border-white/10 rounded-sm">
                <div className="flex items-center gap-2 font-mono uppercase text-[#f26419] font-medium mb-1">
                  <Users className="w-3.5 h-3.5" /> Social Presence & Voting
                </div>
                <p>Real-time chat, floating reactions, democracy watch voting sessions, and private invitation links.</p>
              </div>
            </div>
            <div className="mt-6 flex justify-end">
              <button
                onClick={() => {
                  setShowFeaturesModal(false);
                  handleEnterClubhouse();
                }}
                className="px-5 py-2.5 bg-[#f26419] text-black font-mono text-xs uppercase tracking-wider font-semibold rounded-sm hover:bg-white transition-colors cursor-pointer"
              >
                Enter Clubhouse
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Architecture Modal */}
      {showArchitectureModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="bg-[#111111] border border-[#262626] rounded-sm max-w-lg w-full p-6 text-left shadow-2xl relative">
            <button 
              onClick={() => setShowArchitectureModal(false)}
              className="absolute top-4 right-4 text-gray-500 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 mb-4">
              <Cpu className="w-4 h-4 text-[#f26419]" />
              <h3 className="font-display text-xl font-light text-white tracking-wide">System Architecture</h3>
            </div>
            <div className="space-y-4 text-xs font-light text-gray-300 leading-relaxed">
              <div className="p-3 bg-white/5 border border-white/10 rounded-sm">
                <div className="flex items-center gap-2 font-mono uppercase text-[#f26419] font-medium mb-1">
                  <Shield className="w-3.5 h-3.5" /> Real Firebase Authentication
                </div>
                <p>Verified sessions with Google, GitHub, Apple OAuth, and email verification. Strict Firestore security rules protecting all rooms and user documents.</p>
              </div>
              <div className="p-3 bg-white/5 border border-white/10 rounded-sm">
                <div className="flex items-center gap-2 font-mono uppercase text-[#f26419] font-medium mb-1">
                  <Cpu className="w-3.5 h-3.5" /> Cloud Storage & Streaming Gateway
                </div>
                <p>Signed access modes, zero client credential leakage, and private non-cached media stream gateways.</p>
              </div>
              <div className="p-3 bg-white/5 border border-white/10 rounded-sm">
                <div className="flex items-center gap-2 font-mono uppercase text-[#f26419] font-medium mb-1">
                  <Radio className="w-3.5 h-3.5" /> Selective Forwarding Unit (SFU)
                </div>
                <p>Server-authoritative LiveKit token minting with role-based publish/subscribe permissions.</p>
              </div>
            </div>
            <div className="mt-6 flex justify-end">
              <button
                onClick={() => {
                  setShowArchitectureModal(false);
                  handleEnterClubhouse();
                }}
                className="px-5 py-2.5 bg-[#f26419] text-black font-mono text-xs uppercase tracking-wider font-semibold rounded-sm hover:bg-white transition-colors cursor-pointer"
              >
                Join Now
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
