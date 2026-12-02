import { useState, useEffect, useRef, useCallback, RefObject } from 'react';
import { RoomAuthUser as FirebaseUser } from '../lib/firebase';
import { Room, MediaItem, UserProfile } from '../types';
import { 
  updatePlaybackControlInFirestore, 
  setActiveMediaInFirestore, 
  advanceQueue, 
  getTimestampMs 
} from '../lib/firebase';
import { UniversalMediaController, UniversalMediaSource, detectMediaSource, MediaNormalizedError } from '../lib/media';
import { UnifiedMediaPlayerRef, PlayerStatus } from '../components/player';

interface UseSynchronizedPlaybackParams {
  roomId: string;
  roomData: Room | null;
  currentUser: FirebaseUser | null;
  userProfile?: UserProfile | null;
  isHost: boolean;
  playerRef?: RefObject<UnifiedMediaPlayerRef | null>;
  controllerRef?: RefObject<UniversalMediaController | null>;
  controller?: UniversalMediaController | null;
  videoRef?: RefObject<HTMLVideoElement | null>;
}

export function useSynchronizedPlayback({
  roomId,
  roomData,
  currentUser,
  userProfile,
  isHost,
  playerRef,
  controllerRef,
  controller: directController,
  videoRef
}: UseSynchronizedPlaybackParams) {
  const [activeMedia, setActiveMedia] = useState<MediaItem | null>(null);
  const [universalSource, setUniversalSource] = useState<UniversalMediaSource | null>(null);

  // Separate REAL PLAYER STATE from ROOM METADATA STATE
  const [playerStatus, setPlayerStatus] = useState<PlayerStatus>('idle');
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  // Active player/controller resolution
  const getActivePlayer = useCallback((): UnifiedMediaPlayerRef | null => {
    if (playerRef?.current) return playerRef.current;
    return null;
  }, [playerRef]);

  const getActiveController = useCallback((): UniversalMediaController | null => {
    if (controllerRef?.current) return controllerRef.current;
    if (directController) return directController;
    return null;
  }, [controllerRef, directController]);

  // Monotonic authoritative revision tracking from Firestore snapshots ONLY
  const lastAppliedRevision = useRef<number>(-1);
  const pendingLocalActionRev = useRef<number>(-1);
  const currentLoadedUrl = useRef<string | null>(null);

  // Compute effective playback position using server timestamp
  const calculateEffectivePosition = useCallback((room: Room | null): number => {
    if (!room) return 0;
    const baseTime = typeof room.currentTime === 'number' && isFinite(room.currentTime) && room.currentTime >= 0
      ? room.currentTime
      : 0;
    if (!room.isPlaying) return baseTime;

    const updatedAtMs = getTimestampMs(room.playbackUpdatedAt);
    if (!updatedAtMs) return baseTime;

    const elapsedSec = (Date.now() - updatedAtMs) / 1000;
    if (elapsedSec < 0 || elapsedSec > 21600) {
      return baseTime;
    }
    return baseTime + elapsedSec;
  }, []);

  // 1. Authoritative Room State Subscription (Runs when roomData changes in Firestore)
  useEffect(() => {
    if (!roomData) return;

    const rev = typeof roomData.playbackRevision === 'number' ? roomData.playbackRevision : 0;

    // Reject stale revisions
    if (lastAppliedRevision.current !== -1 && rev < lastAppliedRevision.current) {
      return;
    }

    const isDuplicateEcho = (lastAppliedRevision.current !== -1 && rev === lastAppliedRevision.current);
    const isMatchingLocalEcho = (pendingLocalActionRev.current !== -1 && rev === pendingLocalActionRev.current);

    if (rev > lastAppliedRevision.current) {
      lastAppliedRevision.current = rev;
    }

    if (rev >= pendingLocalActionRev.current) {
      pendingLocalActionRev.current = -1;
    }

    // Build Active Media object from room document
    let mediaItem: MediaItem | null = null;
    if (roomData.activeMediaVideoUrl) {
      mediaItem = {
        id: roomData.activeMediaId || 'current-media',
        title: roomData.activeMediaTitle || 'Shared Stream',
        category: (roomData.activeMediaCategory as any) || 'Movie',
        duration: roomData.activeMediaDuration || '00:00',
        thumbnail: roomData.activeMediaThumbnail || '',
        videoUrl: roomData.activeMediaVideoUrl,
        description: roomData.activeMediaDescription || '',
        addedBy: roomData.activeMediaAddedBy || 'Host',
        addedByUid: roomData.activeMediaAddedByUid || ''
      };
    }

    const effectiveTime = calculateEffectivePosition(roomData);
    const targetIsPlaying = Boolean(roomData.isPlaying);

    setActiveMedia(mediaItem);

    if (mediaItem) {
      const resolved = detectMediaSource(mediaItem);
      setUniversalSource(resolved);

      const player = getActivePlayer();
      const controller = getActiveController();

      // If active player is available, sync state
      if (player) {
        if (!isDuplicateEcho && !isMatchingLocalEcho) {
          const currentPos = player.getCurrentTime();
          const drift = Math.abs(currentPos - effectiveTime);
          if (drift > 1.2) {
            player.seek(effectiveTime);
          }
          if (targetIsPlaying) {
            if (!isPlaying && playerStatus !== 'playing') {
              player.play().catch(() => {});
            }
          } else {
            if (isPlaying || playerStatus === 'playing') {
              player.pause();
            }
          }
        }
      } else if (controller) {
        const urlChanged = controller.currentSource 
          ? controller.currentSource.rawUrl !== mediaItem.videoUrl
          : currentLoadedUrl.current !== mediaItem.videoUrl;

        if (urlChanged && controller.container) {
          currentLoadedUrl.current = mediaItem.videoUrl;
          controller.loadSource(resolved, {
            autoPlay: targetIsPlaying,
            initialTime: effectiveTime,
            roomId,
          }).catch((err) => {
            console.warn('[useSynchronizedPlayback] Controller load error:', err);
          });
        } else if (!urlChanged && controller.container) {
          if (!isDuplicateEcho && !isMatchingLocalEcho) {
            const currentPos = controller.getCurrentTime();
            const drift = Math.abs(currentPos - effectiveTime);
            if (drift > 1.2) {
              controller.seek(effectiveTime);
            }
            if (targetIsPlaying) {
              if (!isPlaying && playerStatus !== 'playing') {
                controller.play().catch(() => {});
              }
            } else {
              if (isPlaying || playerStatus === 'playing') {
                controller.pause();
              }
            }
          }
        }
      }
    } else {
      setUniversalSource(null);
      setPlayerStatus('idle');
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
    }
  }, [roomData, calculateEffectivePosition, getActivePlayer, getActiveController, roomId, isPlaying, playerStatus]);

  // Player Event Handlers (Fed by real UnifiedMediaPlayer)
  const handlePlayerPlay = useCallback(() => {
    setIsPlaying(true);
    setIsBuffering(false);
    setPlayerStatus('playing');
    setPlaybackError(null);
  }, []);

  const handlePlayerPause = useCallback(() => {
    setIsPlaying(false);
    setIsBuffering(false);
    setPlayerStatus('paused');
  }, []);

  const handlePlayerTimeUpdate = useCallback((time: number) => {
    setCurrentTime(time);
  }, []);

  const handlePlayerDurationChange = useCallback((dur: number) => {
    setDuration(dur);
  }, []);

  const handlePlayerBuffering = useCallback((buffering: boolean) => {
    setIsBuffering(buffering);
    if (buffering) setPlayerStatus('buffering');
  }, []);

  const handlePlayerReady = useCallback((dur: number) => {
    setPlayerStatus((prev) => (prev === 'playing' ? 'playing' : 'ready'));
    if (dur > 0) setDuration(dur);
  }, []);

  const handlePlayerEnded = useCallback(() => {
    setIsPlaying(false);
    setIsBuffering(false);
    setPlayerStatus('ended');
  }, []);

  const handlePlayerError = useCallback((err: MediaNormalizedError) => {
    setIsPlaying(false);
    setIsBuffering(false);
    setPlayerStatus('error');
    setPlaybackError(err.userMessage || 'Playback error');
  }, []);

  // Register next expected revision for local echo suppression
  const registerPendingLocalAction = useCallback(() => {
    const currentRev = (roomData && typeof roomData.playbackRevision === 'number') 
      ? roomData.playbackRevision 
      : 0;
    const nextRev = Math.max(lastAppliedRevision.current, currentRev) + 1;
    pendingLocalActionRev.current = nextRev;
    lastAppliedRevision.current = nextRev;
    return nextRev;
  }, [roomData]);

  // Host Action: Play
  const handlePlay = async () => {
    setPlaybackError(null);
    if (!currentUser) return;

    const player = getActivePlayer();
    const controller = getActiveController();

    setIsPlaying(true);
    setPlayerStatus('playing');

    // 1. Command local player immediately
    if (player) {
      await player.play();
    } else if (controller) {
      await controller.play();
    }

    const currentPos = player 
      ? player.getCurrentTime() 
      : (controller ? controller.getCurrentTime() : currentTime);

    const nextRev = registerPendingLocalAction();

    // 2. Broadcast authoritative update to Firestore
    try {
      await updatePlaybackControlInFirestore(roomId, currentUser, {
        isPlaying: true,
        currentTime: currentPos,
        playbackRevision: nextRev
      });
    } catch (err: any) {
      console.error('Failed to sync play state to Firestore:', err);
      setPlaybackError(err.message || 'Failed to sync play state.');
    }
  };

  // Host Action: Pause
  const handlePause = async () => {
    setPlaybackError(null);
    if (!currentUser) return;

    const player = getActivePlayer();
    const controller = getActiveController();

    setIsPlaying(false);
    setPlayerStatus('paused');

    if (player) {
      player.pause();
    } else if (controller) {
      controller.pause();
    }

    const currentPos = player 
      ? player.getCurrentTime() 
      : (controller ? controller.getCurrentTime() : currentTime);

    const nextRev = registerPendingLocalAction();

    try {
      await updatePlaybackControlInFirestore(roomId, currentUser, {
        isPlaying: false,
        currentTime: currentPos,
        playbackRevision: nextRev
      });
    } catch (err: any) {
      console.error('Failed to sync pause state to Firestore:', err);
      setPlaybackError(err.message || 'Failed to sync pause state.');
    }
  };

  // Host Action: Seek
  const handleSeek = async (targetTime: number) => {
    setPlaybackError(null);
    if (!currentUser) return;

    const player = getActivePlayer();
    const controller = getActiveController();

    if (player) {
      player.seek(targetTime);
    } else if (controller) {
      controller.seek(targetTime);
    }
    setCurrentTime(targetTime);

    const nextRev = registerPendingLocalAction();

    try {
      await updatePlaybackControlInFirestore(roomId, currentUser, {
        isPlaying,
        currentTime: targetTime,
        playbackRevision: nextRev
      });
    } catch (err: any) {
      console.error('Failed to sync seek to Firestore:', err);
      setPlaybackError(err.message || 'Failed to sync seek.');
    }
  };

  // Host Action: Change Active Media
  const handleSelectMedia = async (media: MediaItem, autoPlay = true) => {
    setPlaybackError(null);
    if (!currentUser) return;

    const resolved = detectMediaSource(media);
    if (!resolved.isPlayable) {
      setPlaybackError(resolved.unsupportedReason || 'This media source format is not supported.');
      return;
    }

    setPlayerStatus(autoPlay ? 'loading' : 'ready');
    setActiveMedia(media);
    setUniversalSource(resolved);
    setIsPlaying(autoPlay);

    registerPendingLocalAction();

    try {
      await setActiveMediaInFirestore(roomId, currentUser, media, userProfile, autoPlay);
    } catch (err: any) {
      console.error('Failed to set active media in Firestore:', err);
      setPlaybackError(err.message || 'Failed to set active media.');
    }
  };

  // Host Action: Advance Queue
  const handleAdvanceQueueMedia = async () => {
    setPlaybackError(null);
    if (!currentUser) return null;

    registerPendingLocalAction();

    try {
      const nextMedia = await advanceQueue(roomId, currentUser);
      if (nextMedia) {
        const resolved = detectMediaSource(nextMedia);
        setActiveMedia(nextMedia);
        setUniversalSource(resolved);
        setPlayerStatus('loading');
      }
      return nextMedia;
    } catch (err: any) {
      console.error('Failed to advance queue in Firestore:', err);
      setPlaybackError(err.message || 'Failed to advance queue.');
      return null;
    }
  };

  return {
    activeMedia,
    universalSource,
    playerStatus,
    isPlaying,
    currentTime,
    duration,
    isBuffering,
    playbackError,
    setPlaybackError,
    setPlayerStatus,
    handlePlayerPlay,
    handlePlayerPause,
    handlePlayerTimeUpdate,
    handlePlayerDurationChange,
    handlePlayerBuffering,
    handlePlayerReady,
    handlePlayerEnded,
    handlePlayerError,
    handlePlay,
    handlePause,
    handleSeek,
    handleSelectMedia,
    handleAdvanceQueueMedia,
  };
}
