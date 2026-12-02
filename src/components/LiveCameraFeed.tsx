import React, { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Mic, MicOff, Sparkles, AlertCircle, Monitor } from 'lucide-react';
import { Track } from 'livekit-client';

interface LiveCameraFeedProps {
  userName: string;
  userAvatar: string;
  isLocalUser?: boolean;
  isCamOn?: boolean;
  isMicMuted?: boolean;
  isScreenSharing?: boolean;
  videoTrack?: Track | null;
  deviceError?: string | null;
  onToggleCam?: () => void;
  onToggleMic?: () => void;
}

export default function LiveCameraFeed({
  userName,
  userAvatar,
  isLocalUser = false,
  isCamOn = true,
  isMicMuted = false,
  isScreenSharing = false,
  videoTrack,
  deviceError,
  onToggleCam,
  onToggleMic
}: LiveCameraFeedProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const [hasPermissionError, setHasPermissionError] = useState(false);
  const [isBlurBg, setIsBlurBg] = useState(false);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;

    if (videoTrack && isCamOn) {
      setHasPermissionError(false);
      videoTrack.attach(videoEl);

      return () => {
        videoTrack.detach(videoEl);
      };
    } else {
      videoEl.srcObject = null;
    }
  }, [videoTrack, isCamOn, isLocalUser]);

  const displayPermissionError = deviceError || (hasPermissionError ? 'Camera Off (Denied)' : null);

  return (
    <div className="relative w-full h-full rounded-2xl overflow-hidden bg-[#0d0f17] border border-white/10 shadow-lg group">
      
      {/* Live Video Feed or Fallback Avatar */}
      {isCamOn && !displayPermissionError ? (
        <video 
          ref={videoRef}
          autoPlay
          playsInline
          muted={isLocalUser} // Always mute local video playback to avoid audio feedback loop
          className={`w-full h-full object-cover transition-all ${
            isLocalUser ? 'transform -scale-x-100' : ''
          } ${isBlurBg ? 'blur-sm scale-105' : ''}`}
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center p-3 bg-gradient-to-b from-[#181a29] to-[#0c0e17]">
          <img 
            src={userAvatar} 
            alt={userName} 
            className="w-12 h-12 md:w-14 md:h-14 rounded-full object-cover border-2 border-[#f26419]/50 shadow-xl mb-1.5" 
          />
          <span className="text-xs font-semibold text-white">{userName}</span>
          <div className="text-[10px] text-gray-400 mt-1 flex flex-col items-center gap-1 text-center px-2">
            {displayPermissionError ? (
              <>
                <span className="text-amber-400 flex items-center gap-1 text-[10px] leading-tight">
                  <AlertCircle className="w-3 h-3 flex-shrink-0" />
                  <span>{displayPermissionError}</span>
                </span>
                {isLocalUser && onToggleCam && (
                  <button
                    onClick={onToggleCam}
                    className="mt-0.5 px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-[9px] font-medium border border-amber-500/30 transition-all"
                  >
                    Retry Camera
                  </button>
                )}
              </>
            ) : (
              <span>Camera Off</span>
            )}
          </div>
        </div>
      )}

      {/* Top Name Badge & Mic Status Meter */}
      <div className="absolute top-2 left-2 right-2 flex items-center justify-between z-10">
        <span className="px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-md border border-white/10 text-[10px] font-semibold text-white flex items-center gap-1.5 shadow">
          <span className={`w-2 h-2 rounded-full ${!isMicMuted ? 'bg-emerald-400 animate-pulse' : 'bg-red-500'}`} />
          {userName} {isLocalUser && '(You)'}
        </span>

        <div className="flex items-center gap-1 bg-black/70 backdrop-blur-md border border-white/10 px-2 py-1 rounded-full text-white text-[10px]">
          {isScreenSharing && (
            <span className="text-[#f26419] flex items-center gap-1 font-mono border-r border-white/10 pr-1.5 mr-0.5">
              <Monitor className="w-3 h-3 animate-pulse" />
              SHARING
            </span>
          )}
          {!isMicMuted ? (
            <span className="text-emerald-400 flex items-center gap-1 font-mono">
              <Mic className="w-3 h-3" />
              LIVE
            </span>
          ) : (
            <span className="text-red-400 flex items-center gap-1 font-mono">
              <MicOff className="w-3 h-3" />
              MUTED
            </span>
          )}
        </div>
      </div>

      {/* Bottom Floating Control Bar for Local User */}
      {isLocalUser && (
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1.5 p-1 rounded-xl bg-black/80 backdrop-blur-md border border-white/10 opacity-0 group-hover:opacity-100 transition-opacity z-20">
          <button 
            onClick={onToggleCam}
            className={`p-1.5 rounded-lg text-xs font-medium transition-all ${
              isCamOn ? 'bg-white/10 text-white hover:bg-white/20' : 'bg-red-500/20 text-red-400 border border-red-500/30'
            }`}
            title={isCamOn ? 'Turn off camera' : 'Turn on camera'}
          >
            {isCamOn ? <Camera className="w-3.5 h-3.5" /> : <CameraOff className="w-3.5 h-3.5" />}
          </button>

          <button 
            onClick={onToggleMic}
            className={`p-1.5 rounded-lg text-xs font-medium transition-all ${
              !isMicMuted ? 'bg-white/10 text-white hover:bg-white/20' : 'bg-red-500/20 text-red-400 border border-red-500/30'
            }`}
            title={isMicMuted ? 'Unmute mic' : 'Mute mic'}
          >
            {!isMicMuted ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
          </button>

          <button 
            onClick={() => setIsBlurBg(prev => !prev)}
            className={`p-1.5 rounded-lg text-xs font-medium transition-all ${
              isBlurBg ? 'bg-[#f26419] text-white' : 'bg-white/10 text-gray-300 hover:bg-white/20'
            }`}
            title="Toggle Blur Background"
          >
            <Sparkles className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

    </div>
  );
}
