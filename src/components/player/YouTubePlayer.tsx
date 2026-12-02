import React, { useEffect, useRef, useState, useImperativeHandle, forwardRef, useCallback } from 'react';
import { AlertCircle, Loader2, Play, RefreshCw, ExternalLink } from 'lucide-react';
import { UniversalMediaSource, MediaNormalizedError } from '../../lib/media';

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface YouTubePlayerRef {
  play: () => Promise<void>;
  pause: () => void;
  seek: (seconds: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  setVolume: (volume: number) => void;
  setMuted: (muted: boolean) => void;
}

export interface YouTubePlayerProps {
  source: UniversalMediaSource;
  isHost?: boolean;
  initialTime?: number;
  autoPlay?: boolean;
  isMuted?: boolean;
  volume?: number;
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

let ytApiScriptPromise: Promise<void> | null = null;

function loadYouTubeIFrameApiScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Window unavailable'));
  if (window.YT && window.YT.Player) return Promise.resolve();

  if (!ytApiScriptPromise) {
    ytApiScriptPromise = new Promise((resolve, reject) => {
      const existingScript = document.getElementById('youtube-iframe-api-script');
      if (!existingScript) {
        const tag = document.createElement('script');
        tag.id = 'youtube-iframe-api-script';
        tag.src = 'https://www.youtube.com/iframe_api';
        tag.async = true;
        tag.onerror = () => reject(new Error('Failed to load YouTube IFrame API script'));
        document.head.appendChild(tag);
      }

      const prevCallback = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prevCallback === 'function') prevCallback();
        resolve();
      };

      const checkInterval = setInterval(() => {
        if (window.YT && window.YT.Player) {
          clearInterval(checkInterval);
          resolve();
        }
      }, 100);

      setTimeout(() => {
        clearInterval(checkInterval);
        if (window.YT && window.YT.Player) {
          resolve();
        } else {
          reject(new Error('YouTube IFrame API script timed out'));
        }
      }, 8000);
    });
  }

  return ytApiScriptPromise;
}

export const YouTubePlayer = forwardRef<YouTubePlayerRef, YouTubePlayerProps>(({
  source,
  isHost = true,
  initialTime = 0,
  autoPlay = false,
  isMuted = false,
  volume = 1,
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
  const mountContainerRef = useRef<HTMLDivElement>(null);
  const playerInstanceRef = useRef<any>(null);
  const timeUpdateIntervalRef = useRef<any>(null);
  const isReadyRef = useRef<boolean>(false);
  const isDestroyedRef = useRef<boolean>(false);
  const initialTimeRef = useRef<number>(initialTime);
  const lastReportedStateRef = useRef<number | null>(null);
  const lastPolledTimeRef = useRef<number>(-1);

  // Keep fresh references to callbacks to avoid effect churn
  const callbacksRef = useRef({
    onPlay,
    onPause,
    onSeek,
    onTimeUpdate,
    onDurationChange,
    onBuffering,
    onReady,
    onEnded,
    onError,
  });

  useEffect(() => {
    callbacksRef.current = {
      onPlay,
      onPause,
      onSeek,
      onTimeUpdate,
      onDurationChange,
      onBuffering,
      onReady,
      onEnded,
      onError,
    };
  });

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [isPlayingLocally, setIsPlayingLocally] = useState<boolean>(false);
  const [playerError, setPlayerError] = useState<{ message: string; embedDisallowed?: boolean } | null>(null);

  const videoId = source.youtubeVideoId || source.metadata?.videoId;

  // Expose imperative playback controls
  useImperativeHandle(ref, () => ({
    play: async () => {
      if (playerInstanceRef.current && isReadyRef.current) {
        try {
          playerInstanceRef.current.playVideo();
          setIsPlayingLocally(true);
          lastReportedStateRef.current = 1;
          callbacksRef.current.onBuffering?.(false);
          callbacksRef.current.onPlay?.();
        } catch (err) {
          console.warn('[YouTubePlayer] Play error:', err);
        }
      }
    },
    pause: () => {
      if (playerInstanceRef.current && isReadyRef.current) {
        try {
          playerInstanceRef.current.pauseVideo();
          setIsPlayingLocally(false);
          lastReportedStateRef.current = 2;
          callbacksRef.current.onBuffering?.(false);
          callbacksRef.current.onPause?.();
        } catch (err) {
          console.warn('[YouTubePlayer] Pause error:', err);
        }
      }
    },
    seek: (seconds: number) => {
      if (playerInstanceRef.current && isReadyRef.current) {
        try {
          const target = Math.max(0, seconds);
          playerInstanceRef.current.seekTo(target, true);
        } catch (err) {
          console.warn('[YouTubePlayer] Seek error:', err);
        }
      }
    },
    getCurrentTime: () => {
      if (playerInstanceRef.current && isReadyRef.current) {
        try {
          const t = playerInstanceRef.current.getCurrentTime();
          return typeof t === 'number' && !isNaN(t) ? t : 0;
        } catch {
          return 0;
        }
      }
      return 0;
    },
    getDuration: () => {
      if (playerInstanceRef.current && isReadyRef.current) {
        try {
          const d = playerInstanceRef.current.getDuration();
          return typeof d === 'number' && !isNaN(d) ? d : 0;
        } catch {
          return 0;
        }
      }
      return 0;
    },
    setVolume: (vol: number) => {
      if (playerInstanceRef.current && isReadyRef.current) {
        try {
          const clamped = Math.max(0, Math.min(100, Math.round(vol * 100)));
          playerInstanceRef.current.setVolume(clamped);
        } catch (err) {
          console.warn('[YouTubePlayer] Volume error:', err);
        }
      }
    },
    setMuted: (muted: boolean) => {
      if (playerInstanceRef.current && isReadyRef.current) {
        try {
          if (muted) {
            playerInstanceRef.current.mute();
          } else {
            playerInstanceRef.current.unMute();
          }
        } catch (err) {
          console.warn('[YouTubePlayer] Mute error:', err);
        }
      }
    }
  }));

  // Polling interval to query real player current time & enforce truth from getPlayerState()
  const startTimePolling = useCallback(() => {
    if (timeUpdateIntervalRef.current) clearInterval(timeUpdateIntervalRef.current);
    timeUpdateIntervalRef.current = setInterval(() => {
      if (isDestroyedRef.current || !playerInstanceRef.current || !isReadyRef.current) return;
      try {
        const player = playerInstanceRef.current;
        const curr = player.getCurrentTime?.();
        if (typeof curr === 'number' && !isNaN(curr)) {
          callbacksRef.current.onTimeUpdate?.(curr);

          // If current time is advancing forward, video is visibly playing
          if (lastPolledTimeRef.current >= 0 && (curr - lastPolledTimeRef.current) > 0.05) {
            setIsPlayingLocally(true);
            setIsLoading(false);
            setIsBuffering(false);
            if (lastReportedStateRef.current !== 1) {
              lastReportedStateRef.current = 1;
              callbacksRef.current.onBuffering?.(false);
              callbacksRef.current.onPlay?.();
            }
          }
          lastPolledTimeRef.current = curr;
        }

        // Query authoritative YouTube player state code:
        // -1: UNSTARTED, 0: ENDED, 1: PLAYING, 2: PAUSED, 3: BUFFERING, 5: CUED
        const stateCode = player.getPlayerState?.();
        if (typeof stateCode === 'number') {
          if (stateCode === 1) {
            setIsPlayingLocally(true);
            setIsLoading(false);
            setIsBuffering(false);
            if (lastReportedStateRef.current !== 1) {
              lastReportedStateRef.current = 1;
              callbacksRef.current.onBuffering?.(false);
              callbacksRef.current.onPlay?.();
            }
          } else if (stateCode === 2) {
            setIsPlayingLocally(false);
            setIsBuffering(false);
            if (lastReportedStateRef.current !== 2) {
              lastReportedStateRef.current = 2;
              callbacksRef.current.onBuffering?.(false);
              callbacksRef.current.onPause?.();
            }
          } else if (stateCode === 3) {
            setIsBuffering(true);
            if (lastReportedStateRef.current !== 3) {
              lastReportedStateRef.current = 3;
              callbacksRef.current.onBuffering?.(true);
            }
          } else if (stateCode === 0) {
            setIsPlayingLocally(false);
            setIsBuffering(false);
            if (lastReportedStateRef.current !== 0) {
              lastReportedStateRef.current = 0;
              callbacksRef.current.onBuffering?.(false);
              callbacksRef.current.onEnded?.();
            }
          } else if (stateCode === 5) { // CUED
            setIsLoading(false);
            setIsBuffering(false);
          }
        }
      } catch (_) {}
    }, 250);
  }, []);

  const stopTimePolling = useCallback(() => {
    if (timeUpdateIntervalRef.current) {
      clearInterval(timeUpdateIntervalRef.current);
      timeUpdateIntervalRef.current = null;
    }
  }, []);

  // Sync mute state dynamically without recreating the player
  useEffect(() => {
    if (playerInstanceRef.current && isReadyRef.current) {
      try {
        if (isMuted) {
          playerInstanceRef.current.mute();
        } else {
          playerInstanceRef.current.unMute();
        }
      } catch (_) {}
    }
  }, [isMuted]);

  // Sync volume dynamically without recreating the player
  useEffect(() => {
    if (playerInstanceRef.current && isReadyRef.current && typeof volume === 'number') {
      try {
        const clamped = Math.max(0, Math.min(100, Math.round(volume * 100)));
        playerInstanceRef.current.setVolume(clamped);
      } catch (_) {}
    }
  }, [volume]);

  // Initialize YouTube IFrame Player API - ONLY depends on videoId!
  useEffect(() => {
    if (!videoId) {
      setIsLoading(false);
      setPlayerError({ message: 'Invalid or missing YouTube Video ID.' });
      return;
    }

    isDestroyedRef.current = false;
    isReadyRef.current = false;
    setIsLoading(true);
    setIsBuffering(false);
    setIsPlayingLocally(false);
    setPlayerError(null);

    let isMounted = true;
    const mountEl = mountContainerRef.current;
    if (!mountEl) return;

    // Create a dedicated inner DOM target for YouTube to replace
    const mountId = `yt-iframe-slot-${Math.random().toString(36).substring(2, 9)}`;
    const slotDiv = document.createElement('div');
    slotDiv.id = mountId;
    slotDiv.className = 'w-full h-full';
    mountEl.innerHTML = '';
    mountEl.appendChild(slotDiv);

    const startSeconds = source.youtubeStartTime ?? initialTimeRef.current ?? 0;

    loadYouTubeIFrameApiScript()
      .then(() => {
        if (!isMounted || isDestroyedRef.current) return;

        const YT = window.YT;
        if (!YT || !YT.Player) {
          throw new Error('YouTube Player class not found');
        }

        // Clean up any stale player instance
        if (playerInstanceRef.current) {
          try {
            playerInstanceRef.current.destroy();
          } catch (_) {}
          playerInstanceRef.current = null;
        }

        // Determine safe origin for postMessage handshake
        const safeOrigin = typeof window !== 'undefined' && window.location.origin
          ? window.location.origin
          : 'http://localhost:3000';

        const player = new YT.Player(mountId, {
          videoId,
          width: '100%',
          height: '100%',
          host: 'https://www.youtube.com',
          playerVars: {
            autoplay: autoPlay ? 1 : 0,
            controls: 0,
            disablekb: 1,
            enablejsapi: 1,
            fs: 1,
            iv_load_policy: 3,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
            origin: safeOrigin,
            start: Math.floor(startSeconds),
          },
          events: {
            onReady: (event: any) => {
              if (!isMounted || isDestroyedRef.current) return;
              isReadyRef.current = true;
              setIsLoading(false);
              setIsBuffering(false);

              const dur = event.target.getDuration ? event.target.getDuration() : 0;
              if (dur > 0) {
                callbacksRef.current.onDurationChange?.(dur);
              }
              callbacksRef.current.onReady?.(dur);

              if (startSeconds > 0) {
                try {
                  event.target.seekTo(startSeconds, true);
                } catch (_) {}
              }

              if (isMuted) {
                try { event.target.mute(); } catch (_) {}
              }

              if (typeof volume === 'number') {
                try { event.target.setVolume(Math.round(volume * 100)); } catch (_) {}
              }

              if (autoPlay) {
                try {
                  event.target.playVideo();
                } catch (_) {
                  callbacksRef.current.onPause?.();
                }
              }

              startTimePolling();
            },
            onStateChange: (event: any) => {
              if (!isMounted || isDestroyedRef.current) return;
              const stateCode = event.data;
              lastReportedStateRef.current = stateCode;
              // YT.PlayerState: -1=UNSTARTED, 0=ENDED, 1=PLAYING, 2=PAUSED, 3=BUFFERING, 5=CUED
              switch (stateCode) {
                case 1: // PLAYING
                  setIsLoading(false);
                  setIsBuffering(false);
                  setIsPlayingLocally(true);
                  callbacksRef.current.onBuffering?.(false);
                  callbacksRef.current.onPlay?.();
                  break;
                case 2: // PAUSED
                  setIsBuffering(false);
                  setIsPlayingLocally(false);
                  callbacksRef.current.onBuffering?.(false);
                  callbacksRef.current.onPause?.();
                  break;
                case 3: // BUFFERING
                  setIsBuffering(true);
                  callbacksRef.current.onBuffering?.(true);
                  break;
                case 0: // ENDED
                  setIsBuffering(false);
                  setIsPlayingLocally(false);
                  callbacksRef.current.onBuffering?.(false);
                  callbacksRef.current.onEnded?.();
                  break;
                case 5: // CUED
                  setIsLoading(false);
                  setIsBuffering(false);
                  break;
                case -1: // UNSTARTED
                  break;
              }
            },
            onError: (event: any) => {
              if (!isMounted || isDestroyedRef.current) return;
              setIsLoading(false);
              setIsBuffering(false);
              setIsPlayingLocally(false);

              const errCode = event.data;
              let errMsg = 'Playback failed for this YouTube video.';
              let embedDisallowed = false;

              if (errCode === 101 || errCode === 150) {
                errMsg = 'The video owner does not allow embedded playback on external websites.';
                embedDisallowed = true;
              } else if (errCode === 100 || errCode === 2) {
                errMsg = 'This YouTube video does not exist or has been made private.';
              } else if (errCode === 5) {
                errMsg = 'YouTube HTML5 player error.';
              }

              setPlayerError({ message: errMsg, embedDisallowed });
              callbacksRef.current.onError?.({
                code: embedDisallowed ? 'EMBED_NOT_ALLOWED' : 'PLAYBACK_FAILED',
                message: errMsg,
                userMessage: errMsg,
                recoverable: false
              });
            }
          }
        });

        playerInstanceRef.current = player;
      })
      .catch((err) => {
        if (!isMounted || isDestroyedRef.current) return;
        setIsLoading(false);
        const msg = err?.message || 'Could not load YouTube IFrame API.';
        setPlayerError({ message: msg });
        callbacksRef.current.onError?.({
          code: 'PROVIDER_UNAVAILABLE',
          message: msg,
          userMessage: 'YouTube player failed to load. Please check your network connection.',
          recoverable: true
        });
      });

    return () => {
      isMounted = false;
      isDestroyedRef.current = true;
      isReadyRef.current = false;
      stopTimePolling();

      if (playerInstanceRef.current) {
        try {
          playerInstanceRef.current.destroy();
        } catch (_) {}
        playerInstanceRef.current = null;
      }
      if (mountEl) {
        mountEl.innerHTML = '';
      }
    };
  }, [videoId, source.youtubeStartTime, startTimePolling, stopTimePolling]);

  return (
    <div
      className={`relative w-full h-full bg-black flex items-center justify-center overflow-hidden ${className}`}
      data-player-type="youtube"
    >
      {/* 1. Underlying YouTube IFrame Mount Container */}
      <div 
        ref={mountContainerRef} 
        className="w-full h-full [&>iframe]:w-full [&>iframe]:h-full [&>iframe]:border-0 pointer-events-auto" 
      />

      {/* 2. Loading State: "Loading video..." */}
      {isLoading && !playerError && (
        <div className="absolute inset-0 bg-black/80 backdrop-blur-sm z-20 flex flex-col items-center justify-center p-6 text-center pointer-events-none">
          <div className="p-4 rounded-2xl bg-[#111114] border border-white/10 shadow-2xl flex flex-col items-center gap-3">
            <Loader2 className="w-8 h-8 text-red-500 animate-spin" />
            <div className="space-y-1">
              <h4 className="text-xs font-bold text-white tracking-wide uppercase">Loading YouTube Player</h4>
              <p className="text-[11px] text-gray-400">Initializing video stream...</p>
            </div>
          </div>
        </div>
      )}

      {/* 3. Buffering Indicator */}
      {isBuffering && !isLoading && !playerError && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
          <div className="px-4 py-3 rounded-2xl bg-black/70 backdrop-blur-md border border-white/10 flex items-center gap-3 shadow-2xl">
            <Loader2 className="w-5 h-5 text-red-500 animate-spin" />
            <span className="text-xs font-semibold text-white tracking-wide">Buffering YouTube...</span>
          </div>
        </div>
      )}

      {/* 4. Error & Embed Disallowed Panel */}
      {playerError && (
        <div className="absolute inset-0 bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center z-30">
          <div className="max-w-md w-full bg-[#141418] border border-red-500/30 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="w-12 h-12 mx-auto rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400">
              <AlertCircle className="w-6 h-6" />
            </div>

            <div>
              <h4 className="text-sm font-bold text-white mb-1">Unable to Play YouTube Video</h4>
              <p className="text-xs text-gray-300 leading-relaxed">{playerError.message}</p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
              {playerError.embedDisallowed && videoId && (
                <a
                  href={`https://www.youtube.com/watch?v=${videoId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-lg shadow-red-600/20 transition-all active:scale-95 w-full sm:w-auto justify-center"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open on YouTube</span>
                </a>
              )}

              <button
                onClick={() => {
                  if (playerInstanceRef.current?.loadVideoById && videoId) {
                    playerInstanceRef.current.loadVideoById(videoId);
                    setPlayerError(null);
                  }
                }}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-all w-full sm:w-auto justify-center"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

YouTubePlayer.displayName = 'YouTubePlayer';
