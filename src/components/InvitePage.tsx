import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Copy, Check, Users, ArrowRight, ShieldAlert, Calendar, Home, Loader2, Sparkles } from 'lucide-react';
import { Page, Room } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { getRoomByCodeOrId, joinRoom } from '../lib/firebase';

interface InvitePageProps {
  onNavigate: (page: Page) => void;
  roomId?: string;
  inviteCode?: string;
  onSelectRoom?: (roomId: string) => void;
}

export default function InvitePage({ onNavigate, roomId, inviteCode, onSelectRoom }: InvitePageProps) {
  const { currentUser, userProfile, isAuthenticated } = useAuth();
  const [copied, setCopied] = useState(false);
  const [timeLeft, setTimeLeft] = useState({ h: 2, m: 14, s: 59 });
  const [room, setRoom] = useState<Room | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isJoining, setIsJoining] = useState(false);

  // Search query fallback if props not provided
  const targetLookup = inviteCode || roomId || '';

  useEffect(() => {
    let isMounted = true;
    const loadRoom = async () => {
      if (!targetLookup) {
        if (isMounted) {
          setError('No invite code or room specified.');
          setLoading(false);
        }
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const found = await getRoomByCodeOrId(targetLookup);
        if (isMounted) {
          if (found) {
            setRoom(found);
          } else {
            setError('Room not found or invitation expired.');
          }
        }
      } catch (err: any) {
        if (isMounted) setError(err.message || 'Failed to load invitation.');
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadRoom();
    return () => {
      isMounted = false;
    };
  }, [targetLookup]);

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft(prev => {
        if (prev.s > 0) return { ...prev, s: prev.s - 1 };
        if (prev.m > 0) return { h: prev.h, m: prev.m - 1, s: 59 };
        if (prev.h > 0) return { h: prev.h - 1, m: 59, s: 59 };
        return { h: 0, m: 0, s: 0 };
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const inviteLink = `${window.location.origin}?invite=${room?.inviteCode || targetLookup}`;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(inviteLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleClaimEntrance = async () => {
    if (!room) return;
    if (!currentUser || !isAuthenticated) {
      onNavigate('AUTH_LOGIN');
      return;
    }
    setIsJoining(true);
    setError(null);
    try {
      const result = await joinRoom(room.id, currentUser, userProfile);
      if (!result.success) {
        setError(result.error || 'Could not join room.');
        setIsJoining(false);
        return;
      }
      if (onSelectRoom) {
        onSelectRoom(room.id);
      } else {
        onNavigate('ROOM_VIEW');
      }
    } catch (err: any) {
      setError(err?.message || 'Could not join room.');
    } finally {
      setIsJoining(false);
    }
  };

  return (
    <div id="invite_page_root" className="relative min-h-screen bg-transparent text-[#f5f5f7] font-sans flex flex-col justify-between p-6 overflow-hidden">
      
      {/* Immersive background image */}
      {room?.activeMediaThumbnail && (
        <div className="absolute inset-0 z-0 opacity-15 pointer-events-none">
          <img 
            referrerPolicy="no-referrer"
            src={room.activeMediaThumbnail} 
            alt="Cozy cinematic space" 
            className="w-full h-full object-cover filter brightness-[0.4] saturate-[1.1] contrast-[1.2]"
          />
        </div>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/85 to-black/70 z-0 pointer-events-none" />
      <div className="absolute top-1/4 left-1/4 w-96 h-96 rounded-full bg-[#f26419]/5 blur-[120px] z-0 pointer-events-none" />

      {/* Top logo header */}
      <header className="relative z-10 flex justify-between items-center max-w-5xl w-full mx-auto py-4">
        <div onClick={() => onNavigate('LANDING')} className="flex items-center gap-3 cursor-pointer">
          <div className="w-8 h-8 rounded-full bg-[#f26419] flex items-center justify-center font-display font-bold text-black text-sm tracking-wider">
            R
          </div>
          <span className="font-display text-lg font-medium tracking-widest text-[#f5f5f7]">ROOM</span>
        </div>
        <button 
          onClick={() => onNavigate('DASHBOARD')}
          className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-gray-400 hover:text-white transition-colors"
        >
          <Home className="w-4 h-4" />
          <span>Dashboard</span>
        </button>
      </header>

      {/* Center card box */}
      <main className="max-w-md w-full mx-auto my-auto bg-[#111111]/90 backdrop-blur-md border border-[#1b1b1b] p-8 rounded-xl relative z-10 text-center space-y-6 shadow-2xl">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-40 h-40 rounded-full bg-[#f26419]/5 blur-[60px] pointer-events-none" />

        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#1b1b1b] border border-[#262626] text-[9px] font-mono tracking-widest text-[#f26419] uppercase">
          <Calendar className="w-3 h-3 text-[#f26419]" />
          <span>INVITATION PASS</span>
        </div>

        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-6 h-6 text-[#f26419] animate-spin" />
            <span className="text-xs font-mono uppercase text-gray-400">Locating space...</span>
          </div>
        ) : (
          <>
            <div className="space-y-2">
              <h1 className="font-display text-3xl font-light text-white tracking-tight" style={{ fontFamily: "'Instrument Serif', serif" }}>
                {room?.name || 'Room invitation'}
              </h1>
              <p className="text-sm text-gray-400 font-light leading-relaxed">
                {room?.ownerDisplayName || 'Hosted gathering'} has invited you to gather and stream{' '}
                <span className="text-white font-medium">{room?.activeMediaTitle || 'No media selected'}</span>.
              </p>
            </div>

            {/* Big countdown timer */}
            <div className="grid grid-cols-3 gap-3 max-w-xs mx-auto py-4 border-y border-[#1b1b1b]">
              <div>
                <span className="text-3xl font-display font-semibold text-white tracking-tight block">0{timeLeft.h}</span>
                <span className="text-[10px] font-mono uppercase tracking-widest text-gray-500">hours</span>
              </div>
              <div>
                <span className="text-3xl font-display font-semibold text-[#f26419] tracking-tight block">{timeLeft.m.toString().padStart(2, '0')}</span>
                <span className="text-[10px] font-mono uppercase tracking-widest text-gray-500">minutes</span>
              </div>
              <div>
                <span className="text-3xl font-display font-semibold text-white tracking-tight block">{timeLeft.s.toString().padStart(2, '0')}</span>
                <span className="text-[10px] font-mono uppercase tracking-widest text-gray-500">seconds</span>
              </div>
            </div>

            {/* Invited users presence display */}
            <div className="space-y-3">
              <span className="text-[10px] font-mono uppercase tracking-widest text-gray-500 block">
                {room?.memberCount ? `${room.memberCount} Members In Space` : 'Room Space Live'}
              </span>
              <p className="text-xs text-gray-400 font-light">Code: <span className="font-mono text-[#f26419] font-bold">#{room?.inviteCode || targetLookup}</span></p>
            </div>

            {/* Copy invite box */}
            <div className="space-y-2">
              <label className="block text-[10px] font-mono uppercase tracking-widest text-gray-400 text-left">Share Invitation Link</label>
              <div className="flex bg-[#090909] border border-[#1b1b1b] rounded-lg p-1.5 justify-between items-center gap-3">
                <span className="text-xs font-mono text-gray-400 truncate pl-2">{inviteLink}</span>
                <button 
                  onClick={handleCopyLink}
                  className="p-2 bg-[#1b1b1b] text-gray-400 hover:text-[#f26419] rounded-lg transition-all flex items-center justify-center"
                  title="Copy link"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="p-3 bg-red-950/40 border border-red-500/30 text-red-400 text-xs rounded-lg text-left flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button 
              onClick={handleClaimEntrance}
              disabled={isJoining}
              className="w-full py-4 bg-[#f26419] text-[#090909] rounded-full text-xs font-display font-medium uppercase tracking-widest hover:bg-white hover:text-black transition-all flex items-center justify-center gap-2 shadow-lg cursor-pointer"
            >
              {isJoining ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Entering Room...</span>
                </>
              ) : isAuthenticated ? (
                <>
                  <span>Join Room as {userProfile?.displayName || currentUser?.displayName || 'Member'}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              ) : (
                <>
                  <span>Sign In / Register to Join</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </>
        )}
      </main>

      {/* Footer info */}
      <footer className="relative z-10 text-center text-[11px] text-gray-500 font-light max-w-md mx-auto py-4">
        {isAuthenticated ? 'Authenticated session active. Ready to enter space.' : 'Sign in or register your account to join this room with full video and audio.'}
      </footer>
    </div>
  );
}
