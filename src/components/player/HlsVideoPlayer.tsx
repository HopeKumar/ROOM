import React, { useEffect, useRef, useState, useImperativeHandle, forwardRef } from 'react';
import Hls from 'hls.js';
import { AlertCircle, Loader2, Play, RefreshCw } from 'lucide-react';
import { UniversalMediaSource, MediaNormalizedError } from '../../lib/media';

export interface HlsVideoPlayerRef {
  play: () => Promise<void>;
  pause: () => void;
  seek: (seconds: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  setVolume: (volume: number) => void;
  setMuted: (muted: boolean) => void;
}

export interface HlsVideoPlayerProps {
  source: UniversalMediaSource;
  isHost?: boolean;
  initialTime?: number;
  autoPlay?: boolean;
  isMuted?: boolean;
  volume?: number;
  authToken?: string;
  roomId?: string;
  className?: string;
  onPlay?: () => void;
  onPause?: () => void;
  onSeek?: (seconds: number) => void;
  onTimeUpdate?: (currentTime: number) => void;
  onDurationChange?: (duration: number) => void;
  onBuffering?: (isBuffering: boolean) => void;
  onReady?: (duration: number) => void;
  onEnded?: () => void;
  onError?: (error: MediaNormalizedError) => void;
}

export const HlsVideoPlayer = forwardRef<HlsVideoPlayerRef, HlsVideoPlayerProps>(({
  source,
  isHost = true,
  initialTime = 0,
  autoPlay = false,
  isMuted = false,
  volume = 1,
  authToken,
  roomId,
  className = '',
  onPlay,
  onPause,
  onSeek,
  onTimeUpdate,
  onDurationChange,
  onBuffering,
  onReady,
  onEnded,
  onError,
}, ref) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Expose imperative playback controls
  useImperativeHandle(ref, () => ({
    play: async () => {
      const video = videoRef.current;
      if (video) {
        try {
          await video.play();
        } catch (err: any) {
          if (err.name === 'NotAllowedError') {
            onPause?.();
          }
        }
      }
    },
    pause: () => {
      const video = videoRef.current;
      if (video) {
        video.pause();
      }
    },
    seek: (seconds: number) => {
      const video = videoRef.current;
      if (video) {
        video.currentTime = Math.max(0, seconds);
      }
    },
    getCurrentTime: () => {
      return videoRef.current ? videoRef.current.currentTime : 0;
    },
    getDuration: () => {
      return videoRef.current ? (videoRef.current.duration || 0) : 0;
    },
    setVolume: (vol: number) => {
      if (videoRef.current) {
        videoRef.current.volume = Math.max(0, Math.min(1, vol));
      }
    },
    setMuted: (muted: boolean) => {
      if (videoRef.current) {
        videoRef.current.muted = muted;
      }
    }
  }));

  useEffect(() => {
    const video = videoRef.current;
    const url = source.resolvedUrl || source.rawUrl;
    if (!video || !url) return;

    setIsLoading(true);
    setIsBuffering(true);
    setErrorMsg(null);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const canNativeHls = video.canPlayType('application/vnd.apple.mpegurl');

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 90,
        xhrSetup: (xhr, reqUrl) => {
          if (authToken && reqUrl.includes('/api/media/hls/')) {
            xhr.setRequestHeader('Authorization', `Bearer ${authToken}`);
          }
          if (roomId && reqUrl.includes('/api/media/hls/')) {
            xhr.setRequestHeader('X-Room-ID', roomId);
          }
        }
      });
      hlsRef.current = hls;

      hls.loadSource(url);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        setIsLoading(false);
        setIsBuffering(false);
        onBuffering?.(false);

        if (initialTime > 0) {
          video.currentTime = initialTime;
        }

        onReady?.(video.duration || 0);

        if (autoPlay) {
          video.play().catch((err: any) => {
            if (err.name === 'NotAllowedError') {
              onPause?.();
            }
          });
        }
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          console.warn('[HlsVideoPlayer] Fatal HLS error:', data.type, data.details);
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR:
              hls.startLoad();
              break;
            case Hls.ErrorTypes.MEDIA_ERROR:
              hls.recoverMediaError();
              break;
            default:
              hls.destroy();
              setIsLoading(false);
              setIsBuffering(false);
              setErrorMsg('Failed to load HLS stream.');
              onError?.({
                code: 'PLAYBACK_FAILED',
                message: 'HLS playback error',
                userMessage: 'Stream playback failed. Please retry.',
                recoverable: true
              });
              break;
          }
        }
      });
    } else if (canNativeHls) {
      video.src = url;
      if (initialTime > 0) video.currentTime = initialTime;
      if (autoPlay) {
        video.play().catch((err: any) => {
          if (err.name === 'NotAllowedError') onPause?.();
        });
      }
    } else {
      setIsLoading(false);
      setIsBuffering(false);
      setErrorMsg('HLS streaming is not supported in this browser.');
      onError?.({
        code: 'MEDIA_CODEC_UNSUPPORTED',
        message: 'HLS not supported',
        userMessage: 'HLS streaming is not supported by your browser.',
        recoverable: false
      });
    }

    const handlePlay = () => {
      setIsLoading(false);
      setIsBuffering(false);
      onBuffering?.(false);
      onPlay?.();
    };

    const handlePause = () => {
      onPause?.();
    };

    const handleTimeUpdate = () => {
      onTimeUpdate?.(video.currentTime);
    };

    const handleDurationChange = () => {
      if (video.duration && !isNaN(video.duration)) {
        onDurationChange?.(video.duration);
      }
    };

    const handleWaiting = () => {
      setIsBuffering(true);
      onBuffering?.(true);
    };

    const handlePlaying = () => {
      setIsBuffering(false);
      onBuffering?.(false);
    };

    const handleEnded = () => {
      onEnded?.();
    };

    video.addEventListener('play', handlePlay);
    video.addEventListener('pause', handlePause);
    video.addEventListener('timeupdate', handleTimeUpdate);
    video.addEventListener('durationchange', handleDurationChange);
    video.addEventListener('waiting', handleWaiting);
    video.addEventListener('playing', handlePlaying);
    video.addEventListener('ended', handleEnded);

    return () => {
      video.removeEventListener('play', handlePlay);
      video.removeEventListener('pause', handlePause);
      video.removeEventListener('timeupdate', handleTimeUpdate);
      video.removeEventListener('durationchange', handleDurationChange);
      video.removeEventListener('waiting', handleWaiting);
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('ended', handleEnded);

      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      video.removeAttribute('src');
      video.load();
    };
  }, [source.resolvedUrl, source.rawUrl, initialTime, autoPlay, authToken, roomId, onPlay, onPause, onSeek, onTimeUpdate, onDurationChange, onBuffering, onReady, onEnded, onError]);

  // Sync mute & volume props
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = isMuted;
    }
  }, [isMuted]);

  useEffect(() => {
    if (videoRef.current && typeof volume === 'number') {
      videoRef.current.volume = Math.max(0, Math.min(1, volume));
    }
  }, [volume]);

  return (
    <div
      className={`relative w-full h-full bg-black flex items-center justify-center overflow-hidden ${className}`}
      data-player-type="hls"
    >
      <video
        ref={videoRef}
        className="w-full h-full object-contain"
        playsInline
        controls={false}
      />

      {/* Loading Indicator */}
      {isLoading && !errorMsg && (
        <div className="absolute inset-0 bg-black/80 backdrop-blur-sm z-20 flex flex-col items-center justify-center p-6 text-center">
          <div className="p-4 rounded-2xl bg-[#111114] border border-white/10 shadow-2xl flex flex-col items-center gap-3">
            <Loader2 className="w-8 h-8 text-emerald-500 animate-spin" />
            <div className="space-y-1">
              <h4 className="text-xs font-bold text-white tracking-wide uppercase">Connecting HLS Stream</h4>
              <p className="text-[11px] text-gray-400">Loading master playlist...</p>
            </div>
          </div>
        </div>
      )}

      {/* Buffering Indicator */}
      {isBuffering && !isLoading && !errorMsg && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
          <div className="px-4 py-3 rounded-2xl bg-black/70 backdrop-blur-md border border-white/10 flex items-center gap-3 shadow-2xl">
            <Loader2 className="w-5 h-5 text-emerald-500 animate-spin" />
            <span className="text-xs font-semibold text-white tracking-wide">Buffering Stream...</span>
          </div>
        </div>
      )}

      {/* Error Panel */}
      {errorMsg && (
        <div className="absolute inset-0 bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center z-30">
          <div className="max-w-md w-full bg-[#141418] border border-red-500/30 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="w-12 h-12 mx-auto rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-white mb-1">HLS Stream Error</h4>
              <p className="text-xs text-gray-300 leading-relaxed">{errorMsg}</p>
            </div>
            <button
              onClick={() => {
                if (hlsRef.current && source.resolvedUrl) {
                  hlsRef.current.loadSource(source.resolvedUrl);
                  setErrorMsg(null);
                }
              }}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-all mx-auto"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Stream</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
});

HlsVideoPlayer.displayName = 'HlsVideoPlayer';
