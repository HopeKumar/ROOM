import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Settings,
  RotateCcw,
  Sliders,
  Captions,
  Music,
  Tv,
  Layers,
  Sparkles,
  AlertTriangle,
  RefreshCw,
  Eye
} from 'lucide-react';
import {
  UniversalMediaController,
  UniversalMediaSource,
  MediaPlaybackState,
  MediaCapabilities,
  MediaQualityLevel,
  MediaAudioTrack,
  MediaSubtitleTrack,
  MediaNormalizedError,
  formatMediaTime
} from '../lib/media';

interface UniversalMediaPlayerProps {
  source: UniversalMediaSource | null;
  controller: UniversalMediaController;
  isHost: boolean;
  onPlay?: () => void;
  onPause?: () => void;
  onSeek?: (seconds: number) => void;
  onNextQueueItem?: () => void;
  className?: string;
  authToken?: string;
  roomId?: string;
  whiteboardOverlay?: React.ReactNode;
  initialTime?: number;
  autoPlay?: boolean;
}

export const UniversalMediaPlayer: React.FC<UniversalMediaPlayerProps> = ({
  source,
  controller,
  isHost,
  onPlay,
  onPause,
  onSeek,
  onNextQueueItem,
  className = '',
  authToken,
  roomId,
  whiteboardOverlay,
  initialTime,
  autoPlay
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const controlsTimeoutRef = useRef<any>(null);

  const [state, setState] = useState<MediaPlaybackState>(controller.getState());
  const [capabilities, setCapabilities] = useState<MediaCapabilities>(controller.capabilities);
  const [qualities, setQualities] = useState<MediaQualityLevel[]>([]);
  const [audioTracks, setAudioTracks] = useState<MediaAudioTrack[]>([]);
  const [subtitleTracks, setSubtitleTracks] = useState<MediaSubtitleTrack[]>([]);

  const [showControls, setShowControls] = useState(true);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [showAudioMenu, setShowAudioMenu] = useState(false);
  const [showSubtitleMenu, setShowSubtitleMenu] = useState(false);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);

  // Initialize container binding
  useEffect(() => {
    if (containerRef.current) {
      controller.setContainer(containerRef.current);
    }
  }, [controller]);

  // Load source when source changes (without reloading on auth/roomId updates)
  useEffect(() => {
    if (source && containerRef.current) {
      controller.loadSource(source, {
        autoPlay: autoPlay ?? state.isPlaying,
        initialTime: initialTime ?? state.currentTime,
        authToken,
        roomId,
      }).catch((err) => {
        console.warn('[UniversalMediaPlayer] Failed to load source:', err);
      });
    }
  }, [source, controller]);

  // Update auth token dynamically without reloading source
  useEffect(() => {
    controller.updateAuthToken(authToken || null);
  }, [authToken, controller]);

  // Update room ID dynamically without reloading source
  useEffect(() => {
    controller.updateRoomId(roomId || null);
  }, [roomId, controller]);

  // Subscribe to controller events
  useEffect(() => {
    const unsubs = [
      controller.on('stateChange', (newState: MediaPlaybackState) => {
        setState(newState);
        setCapabilities(controller.capabilities);
      }),
      controller.on('qualitiesChange', (levels: MediaQualityLevel[]) => {
        setQualities(levels);
      }),
      controller.on('audioTracksChange', (tracks: MediaAudioTrack[]) => {
        setAudioTracks(tracks);
      }),
      controller.on('subtitleTracksChange', (tracks: MediaSubtitleTrack[]) => {
        setSubtitleTracks(tracks);
      }),
      controller.on('ready', () => {
        setCapabilities(controller.capabilities);
        setQualities(controller.getAvailableQualities());
        setAudioTracks(controller.getAudioTracks());
        setSubtitleTracks(controller.getSubtitleTracks());
      }),
      controller.on('ended', () => {
        if (isHost && onNextQueueItem) {
          onNextQueueItem();
        }
      })
    ];

    return () => {
      unsubs.forEach(fn => fn());
    };
  }, [controller, isHost, onNextQueueItem]);

  // Handle Fullscreen change listener
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  // Auto-hide controls timer
  const handleMouseMove = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }
    if (state.isPlaying) {
      controlsTimeoutRef.current = setTimeout(() => {
        if (!showSettingsMenu && !showQualityMenu && !showSpeedMenu && !showAudioMenu && !showSubtitleMenu) {
          setShowControls(false);
        }
      }, 3500);
    }
  };

  const handleTogglePlay = () => {
    if (!isHost) return;
    if (state.isPlaying) {
      if (onPause) onPause();
      else controller.pause();
    } else {
      if (onPlay) onPlay();
      else controller.play();
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isHost || !capabilities.canSeek || !state.duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickPos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetTime = clickPos * state.duration;
    if (onSeek) onSeek(targetTime);
    else controller.seek(targetTime);
  };

  const handleTimelineHover = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!state.duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverTime(pos * state.duration);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    controller.setVolume(val);
  };

  const handleToggleMute = () => {
    if (state.isMuted) {
      controller.unmute();
    } else {
      controller.mute();
    }
  };

  const handleSpeedChange = (speed: number) => {
    controller.setPlaybackRate(speed);
    setShowSpeedMenu(false);
  };

  const handleQualitySelect = (qualityId: string | number) => {
    controller.setQuality(qualityId);
    setShowQualityMenu(false);
  };

  const handleAudioTrackSelect = (trackId: string | number) => {
    controller.setAudioTrack(trackId);
    setShowAudioMenu(false);
  };

  const handleSubtitleTrackSelect = (trackId: string | number | null) => {
    controller.setSubtitleTrack(trackId);
    setShowSubtitleMenu(false);
  };

  const progressPercent = state.duration > 0 ? (state.currentTime / state.duration) * 100 : 0;

  const getSourceBadge = () => {
    if (!source) return null;
    switch (source.type) {
      case 'youtube':
        return { label: 'YouTube', color: 'bg-red-600/90 border-red-500/40 text-white' };
      case 'room-media':
        return { label: 'ROOM Private Vault', color: 'bg-[#f26419]/90 border-[#f26419]/40 text-white' };
      case 'hls':
        return { label: 'HLS Live Stream', color: 'bg-emerald-600/90 border-emerald-500/40 text-white' };
      case 'direct':
        return { label: 'Direct Media', color: 'bg-blue-600/90 border-blue-500/40 text-white' };
      case 'embed':
        return { label: source.embedProvider ? source.embedProvider.toUpperCase() : 'Embed', color: 'bg-purple-600/90 border-purple-500/40 text-white' };
      default:
        return { label: 'Stream', color: 'bg-zinc-700/90 border-zinc-600 text-zinc-300' };
    }
  };

  const badge = getSourceBadge();

  return (
    <div
      id="universal-media-player-root"
      onMouseMove={handleMouseMove}
      onMouseLeave={() => state.isPlaying && setShowControls(false)}
      className={`relative w-full aspect-video bg-black rounded-lg overflow-hidden border border-[#222] group select-none shadow-2xl ${className}`}
    >
      {/* 1. Underlying Stage Container */}
      <div
        id="universal-player-stage"
        ref={containerRef}
        className="w-full h-full flex items-center justify-center bg-black overflow-hidden"
      />

      {/* 2. Collaborative Whiteboard Overlay (when enabled) */}
      {whiteboardOverlay && (
        <div className="absolute inset-0 pointer-events-auto z-10">
          {whiteboardOverlay}
        </div>
      )}

      {/* 3. Buffering Indicator */}
      {state.isBuffering && !state.error && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/40 pointer-events-none z-20">
          <div className="flex flex-col items-center gap-3 p-4 bg-black/70 backdrop-blur-md rounded-xl border border-white/10 shadow-2xl">
            <div className="w-9 h-9 border-3 border-[#f26419] border-t-transparent rounded-full animate-spin" />
            <span className="text-[11px] font-mono tracking-widest text-zinc-300 uppercase">Synchronizing Buffer...</span>
          </div>
        </div>
      )}

      {/* 4. Normalized Error Banner */}
      {state.error && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/85 backdrop-blur-md p-6 z-30">
          <div className="max-w-md w-full bg-[#121214] border border-red-500/40 rounded-xl p-6 shadow-2xl text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-full bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-base font-semibold text-white tracking-tight">Playback Interrupted</h4>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                {state.error.userMessage}
              </p>
              {state.error.details && (
                <p className="text-[10px] font-mono text-zinc-500 mt-2 bg-black/50 p-2 rounded border border-zinc-800 break-words text-left">
                  Code: {state.error.code} | {state.error.details}
                </p>
              )}
            </div>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                onClick={() => controller.retry()}
                className="px-4 py-2 bg-[#f26419] hover:bg-[#ff7b36] text-white text-xs font-medium rounded-lg shadow transition-all flex items-center gap-2"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry Playback
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Top Bar: Source Badge & Title */}
      <div
        className={`absolute top-0 left-0 right-0 p-4 bg-gradient-to-b from-black/80 via-black/40 to-transparent transition-opacity duration-300 pointer-events-none flex items-center justify-between z-20 ${
          showControls || !state.isPlaying ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div className="flex items-center gap-2.5 max-w-[70%] truncate">
          {badge && (
            <span className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider font-semibold border shadow-sm ${badge.color}`}>
              {badge.label}
            </span>
          )}
          <span className="text-sm font-medium text-white/95 truncate drop-shadow">
            {source?.title || 'Shared Stream'}
          </span>
        </div>

        {!isHost && (
          <div className="px-2.5 py-1 rounded bg-black/60 backdrop-blur border border-white/10 flex items-center gap-1.5 text-[10px] font-mono text-zinc-300">
            <Eye className="w-3 h-3 text-[#f26419]" />
            <span>Host Authoritative Sync</span>
          </div>
        )}
      </div>

      {/* 6. Cinematic Floating Bottom Control Bar */}
      <div
        className={`absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-black/90 via-black/50 to-transparent transition-opacity duration-300 z-20 flex flex-col gap-2.5 ${
          showControls || !state.isPlaying ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Timeline Scrub Bar (Only if canSeek) */}
        {capabilities.canSeek && (
          <div
            id="player-timeline-container"
            onClick={handleSeek}
            onMouseMove={handleTimelineHover}
            onMouseLeave={() => setHoverTime(null)}
            className={`relative w-full h-1.5 hover:h-3 bg-white/20 hover:bg-white/30 rounded-full transition-all duration-150 ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
          >
            {/* Progress Fill */}
            <div
              className="absolute left-0 top-0 bottom-0 bg-[#f26419] rounded-full transition-all"
              style={{ width: `${progressPercent}%` }}
            />

            {/* Hover Tooltip */}
            {hoverTime !== null && isHost && (
              <div
                className="absolute bottom-4 -translate-x-1/2 px-2 py-0.5 bg-black/90 text-white text-[10px] font-mono rounded border border-white/20 shadow-lg pointer-events-none"
                style={{
                  left: `${(hoverTime / (state.duration || 1)) * 100}%`
                }}
              >
                {formatMediaTime(hoverTime)}
              </div>
            )}
          </div>
        )}

        {/* Controls Row */}
        <div className="flex items-center justify-between text-white text-xs">
          {/* Left Controls */}
          <div className="flex items-center gap-3">
            {/* Play/Pause Toggle */}
            {capabilities.canPlay && (
              <button
                id="player-play-pause-button"
                onClick={handleTogglePlay}
                disabled={!isHost}
                title={!isHost ? 'Only host controls playback' : state.isPlaying ? 'Pause (Space)' : 'Play (Space)'}
                className={`w-8 h-8 rounded-full flex items-center justify-center transition-all ${
                  !isHost
                    ? 'opacity-40 cursor-not-allowed bg-white/10'
                    : 'bg-white/10 hover:bg-[#f26419] hover:text-black active:scale-95 text-white'
                }`}
              >
                {state.isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
              </button>
            )}

            {/* Volume Control */}
            <div className="flex items-center gap-1.5 group/vol">
              <button
                id="player-mute-button"
                onClick={handleToggleMute}
                className="p-1.5 hover:bg-white/10 rounded-full text-zinc-300 hover:text-white transition-colors"
                title={state.isMuted ? 'Unmute' : 'Mute'}
              >
                {state.isMuted || state.volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <input
                id="player-volume-slider"
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={state.isMuted ? 0 : state.volume}
                onChange={handleVolumeChange}
                className="w-16 h-1 accent-[#f26419] bg-white/30 rounded-lg appearance-none cursor-pointer"
              />
            </div>

            {/* Time Stamp Display */}
            <div className="font-mono text-[11px] text-zinc-300 ml-1 flex items-center gap-1">
              <span>{formatMediaTime(state.currentTime)}</span>
              {state.duration > 0 ? (
                <>
                  <span className="text-zinc-600">/</span>
                  <span className="text-zinc-400">{formatMediaTime(state.duration)}</span>
                </>
              ) : (source?.type === 'hls' && Boolean((source.metadata as any)?.isLive)) ? (
                <span className="ml-1.5 px-1.5 py-0.2 bg-red-600/80 text-white rounded text-[9px] uppercase font-bold">Live</span>
              ) : (
                <>
                  <span className="text-zinc-600">/</span>
                  <span className="text-zinc-500">00:00</span>
                </>
              )}
            </div>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2 relative">
            {/* Speed Selector (if supported) */}
            {capabilities.canSetPlaybackRate && (
              <div className="relative">
                <button
                  id="player-speed-button"
                  onClick={() => setShowSpeedMenu(!showSpeedMenu)}
                  className="px-2 py-1 bg-white/10 hover:bg-white/20 rounded text-[11px] font-mono transition-colors text-zinc-200"
                  title="Playback Rate"
                >
                  {state.playbackRate}x
                </button>
                {showSpeedMenu && (
                  <div className="absolute bottom-8 right-0 bg-[#151515] border border-white/10 rounded-lg p-1.5 shadow-2xl flex flex-col gap-1 w-24 z-30">
                    {[0.5, 0.75, 1.0, 1.25, 1.5, 2.0].map((rate) => (
                      <button
                        key={rate}
                        onClick={() => handleSpeedChange(rate)}
                        className={`px-2 py-1 text-[11px] font-mono text-left rounded hover:bg-white/10 transition-colors ${
                          state.playbackRate === rate ? 'text-[#f26419] font-bold bg-white/5' : 'text-zinc-300'
                        }`}
                      >
                        {rate}x {rate === 1.0 && '(Normal)'}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Quality Selector (if supported) */}
            {capabilities.canSetQuality && qualities.length > 0 && (
              <div className="relative">
                <button
                  id="player-quality-button"
                  onClick={() => setShowQualityMenu(!showQualityMenu)}
                  className="p-1.5 hover:bg-white/10 rounded-full text-zinc-300 hover:text-white transition-colors"
                  title="Stream Quality"
                >
                  <Sliders className="w-4 h-4" />
                </button>
                {showQualityMenu && (
                  <div className="absolute bottom-8 right-0 bg-[#151515] border border-white/10 rounded-lg p-1.5 shadow-2xl flex flex-col gap-1 w-32 z-30 max-h-48 overflow-y-auto">
                    <span className="text-[9px] font-mono uppercase tracking-wider text-zinc-500 px-2 py-1">Resolution</span>
                    {qualities.map((q) => (
                      <button
                        key={q.id}
                        onClick={() => handleQualitySelect(q.id)}
                        className={`px-2 py-1 text-[11px] font-mono text-left rounded hover:bg-white/10 transition-colors truncate ${
                          state.currentQuality === q.id ? 'text-[#f26419] font-bold bg-white/5' : 'text-zinc-300'
                        }`}
                      >
                        {q.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Audio Track Selector (if supported & multiple tracks) */}
            {capabilities.canSelectAudioTrack && audioTracks.length > 1 && (
              <div className="relative">
                <button
                  id="player-audio-button"
                  onClick={() => setShowAudioMenu(!showAudioMenu)}
                  className="p-1.5 hover:bg-white/10 rounded-full text-zinc-300 hover:text-white transition-colors"
                  title="Audio Language Tracks"
                >
                  <Music className="w-4 h-4" />
                </button>
                {showAudioMenu && (
                  <div className="absolute bottom-8 right-0 bg-[#151515] border border-white/10 rounded-lg p-1.5 shadow-2xl flex flex-col gap-1 w-36 z-30">
                    <span className="text-[9px] font-mono uppercase tracking-wider text-zinc-500 px-2 py-1">Audio Tracks</span>
                    {audioTracks.map((track) => (
                      <button
                        key={track.id}
                        onClick={() => handleAudioTrackSelect(track.id)}
                        className={`px-2 py-1 text-[11px] text-left rounded hover:bg-white/10 transition-colors truncate ${
                          state.currentAudioTrack === track.id ? 'text-[#f26419] font-bold bg-white/5' : 'text-zinc-300'
                        }`}
                      >
                        {track.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Subtitle Track Selector (if supported & tracks available) */}
            {capabilities.canSelectSubtitleTrack && subtitleTracks.length > 0 && (
              <div className="relative">
                <button
                  id="player-subtitles-button"
                  onClick={() => setShowSubtitleMenu(!showSubtitleMenu)}
                  className={`p-1.5 hover:bg-white/10 rounded-full transition-colors ${
                    state.currentSubtitleTrack !== null && state.currentSubtitleTrack !== undefined
                      ? 'text-[#f26419]'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                  title="Subtitles & Closed Captions"
                >
                  <Captions className="w-4 h-4" />
                </button>
                {showSubtitleMenu && (
                  <div className="absolute bottom-8 right-0 bg-[#151515] border border-white/10 rounded-lg p-1.5 shadow-2xl flex flex-col gap-1 w-36 z-30">
                    <span className="text-[9px] font-mono uppercase tracking-wider text-zinc-500 px-2 py-1">Subtitles</span>
                    <button
                      onClick={() => handleSubtitleTrackSelect(null)}
                      className={`px-2 py-1 text-[11px] text-left rounded hover:bg-white/10 transition-colors ${
                        state.currentSubtitleTrack === null || state.currentSubtitleTrack === undefined
                          ? 'text-[#f26419] font-bold bg-white/5'
                          : 'text-zinc-300'
                      }`}
                    >
                      Off
                    </button>
                    {subtitleTracks.map((track) => (
                      <button
                        key={track.id}
                        onClick={() => handleSubtitleTrackSelect(track.id)}
                        className={`px-2 py-1 text-[11px] text-left rounded hover:bg-white/10 transition-colors truncate ${
                          state.currentSubtitleTrack === track.id ? 'text-[#f26419] font-bold bg-white/5' : 'text-zinc-300'
                        }`}
                      >
                        {track.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Picture in Picture (if supported) */}
            {capabilities.canPictureInPicture && (
              <button
                id="player-pip-button"
                onClick={() => controller.enterPictureInPicture()}
                className="p-1.5 hover:bg-white/10 rounded-full text-zinc-300 hover:text-white transition-colors"
                title="Picture-in-Picture"
              >
                <Layers className="w-4 h-4" />
              </button>
            )}

            {/* Fullscreen Toggle */}
            {capabilities.canFullscreen && (
              <button
                id="player-fullscreen-button"
                onClick={() => (isFullscreen ? controller.exitFullscreen() : controller.enterFullscreen())}
                className="p-1.5 hover:bg-white/10 rounded-full text-zinc-300 hover:text-white transition-colors"
                title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              >
                {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
