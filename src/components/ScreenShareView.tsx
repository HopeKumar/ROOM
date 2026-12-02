import React, { useEffect, useRef, useState } from 'react';
import { Monitor, Maximize2, Minimize2, StopCircle, Volume2, VolumeX, Sparkles, User } from 'lucide-react';
import { Track } from 'livekit-client';

export interface ScreenSharerInfo {
  identity: string;
  displayName: string;
  isLocal: boolean;
  videoTrack: Track | null;
  audioTrack?: Track | null;
}

interface ScreenShareViewProps {
  sharers: ScreenSharerInfo[];
  activeSharerId: string | null;
  onSelectSharer: (identity: string) => void;
  onStopSharing: () => void;
}

export default function ScreenShareView({
  sharers,
  activeSharerId,
  onSelectSharer,
  onStopSharing,
}: ScreenShareViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isMuted, setIsMuted] = useState(false);

  // Determine current active sharer
  const activeSharer = sharers.find(s => s.identity === activeSharerId) || sharers[0];
  const screenTrack = activeSharer?.videoTrack || null;
  const isLocalUser = activeSharer?.isLocal || false;

  // Attach/detach LiveKit video track to DOM element cleanly
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl || !screenTrack) return;

    screenTrack.attach(videoEl);

    return () => {
      screenTrack.detach(videoEl);
    };
  }, [screenTrack]);

  // Handle Fullscreen Toggle
  const toggleFullscreen = () => {
    if (!containerRef.current) return;

    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().then(() => {
        setIsFullscreen(true);
      }).catch(err => {
        console.warn('Fullscreen request denied:', err);
      });
    } else {
      document.exitFullscreen().then(() => {
        setIsFullscreen(false);
      }).catch(err => {
        console.warn('Exit fullscreen error:', err);
      });
    }
  };

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  if (!activeSharer || !screenTrack) {
    return null;
  }

  return (
    <div 
      ref={containerRef}
      className="relative w-full h-full min-h-[380px] bg-[#07080d] border border-[#1b1b1b] rounded-sm overflow-hidden flex flex-col justify-between group shadow-2xl"
    >
      {/* Top Header Overlay Bar */}
      <div className="absolute top-3 left-3 right-3 z-30 flex items-center justify-between gap-2 pointer-events-auto">
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none max-w-[70%]">
          {sharers.length > 1 ? (
            // Multiple sharers tabs
            <div className="flex items-center gap-1.5 p-1 rounded-full bg-black/80 backdrop-blur-md border border-white/10 shadow-lg">
              <span className="text-[10px] font-mono text-gray-400 px-2 uppercase tracking-widest flex items-center gap-1">
                <Monitor className="w-3 h-3 text-[#f26419]" /> Screens:
              </span>
              {sharers.map(s => {
                const isActive = s.identity === activeSharer.identity;
                return (
                  <button
                    key={s.identity}
                    onClick={() => onSelectSharer(s.identity)}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-all flex items-center gap-1.5 ${
                      isActive 
                        ? 'bg-[#f26419] text-white shadow-md' 
                        : 'bg-white/5 hover:bg-white/15 text-gray-300'
                    }`}
                  >
                    <span>{s.displayName}</span>
                    {s.isLocal && <span className="text-[9px] opacity-80">(You)</span>}
                  </button>
                );
              })}
            </div>
          ) : (
            // Single sharer status badge
            <div className="bg-black/80 backdrop-blur-md border border-white/10 px-3 py-1.5 rounded-full flex items-center gap-2 shadow-lg">
              <div className="relative flex items-center justify-center">
                <Monitor className="w-3.5 h-3.5 text-[#f26419]" />
                <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 bg-emerald-400 rounded-full animate-ping" />
              </div>
              <span className="text-xs font-semibold text-white">
                {isLocalUser ? (
                  <span className="text-[#f26419]">You are sharing your screen</span>
                ) : (
                  <span><strong>{activeSharer.displayName}</strong> is sharing screen</span>
                )}
              </span>
            </div>
          )}
        </div>

        {/* Right Side Action Controls */}
        <div className="flex items-center gap-2">
          {isLocalUser && (
            <button
              onClick={onStopSharing}
              className="px-3 py-1.5 rounded-full bg-red-600/90 hover:bg-red-500 text-white text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all shadow-lg shadow-red-600/20 active:scale-95"
              title="Stop Sharing Screen"
            >
              <StopCircle className="w-3.5 h-3.5" />
              <span>Stop Sharing</span>
            </button>
          )}

          <button
            onClick={() => setIsMuted(prev => !prev)}
            className="p-1.5 rounded-full bg-black/80 hover:bg-white/20 text-gray-300 hover:text-white border border-white/10 backdrop-blur-md transition-all"
            title={isMuted ? "Unmute Screen Audio" : "Mute Screen Audio"}
          >
            {isMuted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4 text-gray-300" />}
          </button>

          <button
            onClick={toggleFullscreen}
            className="p-1.5 rounded-full bg-black/80 hover:bg-white/20 text-gray-300 hover:text-white border border-white/10 backdrop-blur-md transition-all"
            title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Main Video Viewport */}
      <div className="relative flex-grow flex items-center justify-center bg-black overflow-hidden">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isLocalUser || isMuted} // Mute local screen share preview to avoid feedback
          className="w-full h-full object-contain"
        />

        {/* Local Sharer Subtle Overlay Hint */}
        {isLocalUser && (
          <div className="absolute bottom-4 left-4 z-20 pointer-events-none opacity-80 group-hover:opacity-100 transition-opacity">
            <span className="px-3 py-1 rounded-full bg-black/70 backdrop-blur-md border border-white/10 text-[10px] font-mono text-gray-300 flex items-center gap-1.5">
              <Sparkles className="w-3 h-3 text-[#f26419]" />
              LiveKit SFU Stream Active • Participants are viewing your display
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
