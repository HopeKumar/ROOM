import React, { useRef, useState, useEffect, useImperativeHandle, forwardRef, useCallback } from 'react';
import { Play, Loader2 } from 'lucide-react';
import { UniversalMediaSource, MediaNormalizedError } from '../../lib/media';
import { YouTubePlayer, YouTubePlayerRef } from './YouTubePlayer';
import { HlsVideoPlayer, HlsVideoPlayerRef } from './HlsVideoPlayer';
import { DirectVideoPlayer, DirectVideoPlayerRef } from './DirectVideoPlayer';
import { UnsupportedMediaState } from './UnsupportedMediaState';

export type PlayerStatus =
  | 'idle'
  | 'unstarted'
  | 'loading'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'buffering'
  | 'ended'
  | 'error';

export interface UnifiedMediaPlayerRef {
  play: () => Promise<void>;
  pause: () => void;
  seek: (seconds: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  setVolume: (volume: number) => void;
  setMuted: (muted: boolean) => void;
}

export interface UnifiedMediaPlayerProps {
  source: UniversalMediaSource | null;
  isHost?: boolean;
  initialTime?: number;
  autoPlay?: boolean;
  isMuted?: boolean;
  volume?: number;
  authToken?: string;
  roomId?: string;
  whiteboardOverlay?: React.ReactNode;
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
  onPlayerStatusChange?: (status: PlayerStatus) => void;
}

export const UnifiedMediaPlayer = forwardRef<UnifiedMediaPlayerRef, UnifiedMediaPlayerProps>(({
  source,
  isHost = true,
  initialTime = 0,
  autoPlay = false,
  isMuted = false,
  volume = 1,
  authToken,
  roomId,
  whiteboardOverlay,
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
  onPlayerStatusChange,
}, ref) => {
  const activePlayerRef = useRef<YouTubePlayerRef | HlsVideoPlayerRef | DirectVideoPlayerRef | null>(null);

  // Single source of truth for actual player state
  const [actualPlayerState, setActualPlayerState] = useState<PlayerStatus>('loading');
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [isPlayActionPending, setIsPlayActionPending] = useState<boolean>(false);
  const [isPlayerReady, setIsPlayerReady] = useState<boolean>(false);

  // Reset player state whenever active media source changes
  useEffect(() => {
    setActualPlayerState('loading');
    setIsBuffering(false);
    setIsPlayActionPending(false);
    setIsPlayerReady(false);
  }, [source?.rawUrl, source?.resolvedUrl]);

  // Expose imperative playback controls to parent
  useImperativeHandle(ref, () => ({
    play: async () => {
      if (activePlayerRef.current) {
        setIsPlayActionPending(true);
        try {
          await activePlayerRef.current.play();
          setActualPlayerState('playing');
          setIsBuffering(false);
          setIsPlayerReady(true);
          onPlayerStatusChange?.('playing');
          onPlay?.();
        } finally {
          setIsPlayActionPending(false);
        }
      }
    },
    pause: () => {
      if (activePlayerRef.current) {
        activePlayerRef.current.pause();
        setActualPlayerState('paused');
        setIsBuffering(false);
        onPlayerStatusChange?.('paused');
        onPause?.();
      }
    },
    seek: (seconds: number) => {
      if (activePlayerRef.current) {
        activePlayerRef.current.seek(seconds);
      }
    },
    getCurrentTime: () => {
      return activePlayerRef.current ? activePlayerRef.current.getCurrentTime() : 0;
    },
    getDuration: () => {
      return activePlayerRef.current ? activePlayerRef.current.getDuration() : 0;
    },
    setVolume: (vol: number) => {
      if (activePlayerRef.current) {
        activePlayerRef.current.setVolume(vol);
      }
    },
    setMuted: (muted: boolean) => {
      if (activePlayerRef.current) {
        activePlayerRef.current.setMuted(muted);
      }
    }
  }));

  const handlePlay = useCallback(() => {
    setIsPlayerReady(true);
    setActualPlayerState('playing');
    setIsBuffering(false);
    setIsPlayActionPending(false);
    onPlayerStatusChange?.('playing');
    onPlay?.();
  }, [onPlay, onPlayerStatusChange]);

  const handlePause = useCallback(() => {
    setActualPlayerState('paused');
    setIsBuffering(false);
    setIsPlayActionPending(false);
    onPlayerStatusChange?.('paused');
    onPause?.();
  }, [onPause, onPlayerStatusChange]);

  const handleBuffering = useCallback((buffering: boolean) => {
    setIsBuffering(buffering);
    if (buffering) {
      setActualPlayerState('buffering');
      onPlayerStatusChange?.('buffering');
    }
    onBuffering?.(buffering);
  }, [onBuffering, onPlayerStatusChange]);

  const handleReady = useCallback((dur: number) => {
    setIsPlayerReady(true);
    setActualPlayerState((prev) => (prev === 'playing' ? 'playing' : 'ready'));
    onPlayerStatusChange?.('ready');
    onReady?.(dur);
  }, [onReady, onPlayerStatusChange]);

  const handleEnded = useCallback(() => {
    setActualPlayerState('ended');
    setIsBuffering(false);
    setIsPlayActionPending(false);
    onPlayerStatusChange?.('ended');
    onEnded?.();
  }, [onEnded, onPlayerStatusChange]);

  const handleError = useCallback((err: MediaNormalizedError) => {
    setActualPlayerState('error');
    setIsBuffering(false);
    setIsPlayActionPending(false);
    onPlayerStatusChange?.('error');
    onError?.(err);
  }, [onError, onPlayerStatusChange]);

  const lastTimeRef = useRef<number>(0);
  const handleTimeUpdate = useCallback((time: number) => {
    // If media time is actively advancing, media is confirmed playing
    if (time > 0 && Math.abs(time - lastTimeRef.current) > 0.05) {
      if (actualPlayerState !== 'playing') {
        setIsPlayerReady(true);
        setActualPlayerState('playing');
        setIsBuffering(false);
        setIsPlayActionPending(false);
        onPlayerStatusChange?.('playing');
        onPlay?.();
      }
    }
    lastTimeRef.current = time;
    onTimeUpdate?.(time);
  }, [actualPlayerState, onPlay, onPlayerStatusChange, onTimeUpdate]);

  // Handle center play overlay click
  const handleOverlayPlayClick = useCallback(async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (actualPlayerState === 'playing') return;
    if (activePlayerRef.current) {
      setIsPlayActionPending(true);
      try {
        await activePlayerRef.current.play();
        setActualPlayerState('playing');
        setIsBuffering(false);
        setIsPlayerReady(true);
        onPlayerStatusChange?.('playing');
        onPlay?.();
      } catch (err) {
        console.warn('[UnifiedMediaPlayer] Overlay play error:', err);
      } finally {
        setIsPlayActionPending(false);
      }
    }
  }, [actualPlayerState, onPlay, onPlayerStatusChange]);

  // Single source of truth for ROOM custom play overlay:
  // ONLY display when:
  // - Player has initialized (isPlayerReady is true)
  // - Actual player is confirmed PAUSED (or ready and autoPlay is false)
  // - NOT playing, buffering, loading, unstarted, ended, or error
  const showCustomPlayOverlay =
    isPlayerReady &&
    !isBuffering &&
    (actualPlayerState === 'paused' || (!autoPlay && actualPlayerState === 'ready'));

  // Route to the appropriate player based on validated source type
  const renderPlayer = () => {
    if (!source || !source.isPlayable || source.type === 'unsupported') {
      return (
        <UnsupportedMediaState
          source={source}
          onRetry={() => {
            if (activePlayerRef.current) activePlayerRef.current.play();
          }}
        />
      );
    }

    switch (source.type) {
      case 'youtube':
        return (
          <YouTubePlayer
            ref={activePlayerRef}
            source={source}
            isHost={isHost}
            initialTime={initialTime}
            autoPlay={autoPlay}
            isMuted={isMuted}
            volume={volume}
            onPlay={handlePlay}
            onPause={handlePause}
            onSeek={onSeek}
            onTimeUpdate={handleTimeUpdate}
            onDurationChange={onDurationChange}
            onBuffering={handleBuffering}
            onReady={handleReady}
            onEnded={handleEnded}
            onError={handleError}
          />
        );

      case 'hls':
        return (
          <HlsVideoPlayer
            ref={activePlayerRef}
            source={source}
            isHost={isHost}
            initialTime={initialTime}
            autoPlay={autoPlay}
            isMuted={isMuted}
            volume={volume}
            authToken={authToken}
            roomId={roomId}
            onPlay={handlePlay}
            onPause={handlePause}
            onSeek={onSeek}
            onTimeUpdate={handleTimeUpdate}
            onDurationChange={onDurationChange}
            onBuffering={handleBuffering}
            onReady={handleReady}
            onEnded={handleEnded}
            onError={handleError}
          />
        );

      case 'room-media':
        // If ROOM private media has an HLS manifest, route to HLS player
        if (source.resolvedUrl.includes('.m3u8') || source.storagePath?.includes('.m3u8') || source.metadata?.isHls) {
          return (
            <HlsVideoPlayer
              ref={activePlayerRef}
              source={source}
              isHost={isHost}
              initialTime={initialTime}
              autoPlay={autoPlay}
              isMuted={isMuted}
              volume={volume}
              authToken={authToken}
              roomId={roomId}
              onPlay={handlePlay}
              onPause={handlePause}
              onSeek={onSeek}
              onTimeUpdate={handleTimeUpdate}
              onDurationChange={onDurationChange}
              onBuffering={handleBuffering}
              onReady={handleReady}
              onEnded={handleEnded}
              onError={handleError}
            />
          );
        }
        return (
          <DirectVideoPlayer
            ref={activePlayerRef}
            source={source}
            isHost={isHost}
            initialTime={initialTime}
            autoPlay={autoPlay}
            isMuted={isMuted}
            volume={volume}
            onPlay={handlePlay}
            onPause={handlePause}
            onSeek={onSeek}
            onTimeUpdate={handleTimeUpdate}
            onDurationChange={onDurationChange}
            onBuffering={handleBuffering}
            onReady={handleReady}
            onEnded={handleEnded}
            onError={handleError}
          />
        );

      case 'direct':
      case 'embed':
      default:
        return (
          <DirectVideoPlayer
            ref={activePlayerRef}
            source={source}
            isHost={isHost}
            initialTime={initialTime}
            autoPlay={autoPlay}
            isMuted={isMuted}
            volume={volume}
            onPlay={handlePlay}
            onPause={handlePause}
            onSeek={onSeek}
            onTimeUpdate={handleTimeUpdate}
            onDurationChange={onDurationChange}
            onBuffering={handleBuffering}
            onReady={handleReady}
            onEnded={handleEnded}
            onError={handleError}
          />
        );
    }
  };

  return (
    <div
      className={`relative w-full h-full bg-black flex items-center justify-center overflow-hidden ${className}`}
      data-unified-player="root"
    >
      {/* 1. Underlying Active Player Component */}
      <div className="absolute inset-0 w-full h-full">
        {renderPlayer()}
      </div>

      {/* 2. Custom Play Overlay when paused and ready */}
      {showCustomPlayOverlay && (
        <div 
          onClick={handleOverlayPlayClick}
          className="absolute inset-0 z-20 flex items-center justify-center bg-black/35 backdrop-blur-[2px] transition-all cursor-pointer group hover:bg-black/45"
          data-play-overlay="custom"
        >
          <div className="w-16 h-16 rounded-full bg-[#f26419]/90 hover:bg-[#f26419] flex items-center justify-center text-white shadow-2xl group-hover:scale-110 active:scale-95 transition-all">
            {isPlayActionPending ? (
              <Loader2 className="w-7 h-7 animate-spin" />
            ) : (
              <Play className="w-8 h-8 ml-1 fill-current" />
            )}
          </div>
        </div>
      )}

      {/* 3. Whiteboard Layer (when enabled) */}
      {whiteboardOverlay && (
        <div className="absolute inset-0 z-25 pointer-events-auto">
          {whiteboardOverlay}
        </div>
      )}
    </div>
  );
});

UnifiedMediaPlayer.displayName = 'UnifiedMediaPlayer';
