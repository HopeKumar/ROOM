import { describe, it, expect, vi } from 'vitest';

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

/**
 * Pure evaluation function mirroring UnifiedMediaPlayer's single-source-of-truth state machine
 */
export function computeOverlayAndPlayerState(params: {
  isPlayerReady: boolean;
  actualPlayerState: PlayerStatus;
  isBuffering: boolean;
  autoPlay: boolean;
}) {
  const { isPlayerReady, actualPlayerState, isBuffering, autoPlay } = params;

  // Single source of truth for ROOM custom play overlay:
  // ONLY display when:
  // - Player has initialized (isPlayerReady is true)
  // - Actual player is confirmed PAUSED (or ready and autoPlay is false)
  // - NOT playing, buffering, loading, unstarted, ended, or error
  const showCustomPlayOverlay =
    isPlayerReady &&
    !isBuffering &&
    (actualPlayerState === 'paused' || (!autoPlay && actualPlayerState === 'ready'));

  return {
    showCustomPlayOverlay,
    actualPlayerState,
    isBuffering,
  };
}

describe('YouTube Playback State and Play Button Synchronization', () => {
  describe('Rule A: When YouTube reports PLAYING (code 1)', () => {
    it('sets state to playing, clears buffering, and hides ROOM custom play overlay', () => {
      const state = computeOverlayAndPlayerState({
        isPlayerReady: true,
        actualPlayerState: 'playing',
        isBuffering: false,
        autoPlay: true,
      });

      expect(state.actualPlayerState).toBe('playing');
      expect(state.isBuffering).toBe(false);
      expect(state.showCustomPlayOverlay).toBe(false);
    });

    it('ensures overlay is never displayed while video is playing even if autoPlay was false', () => {
      const state = computeOverlayAndPlayerState({
        isPlayerReady: true,
        actualPlayerState: 'playing',
        isBuffering: false,
        autoPlay: false,
      });

      expect(state.showCustomPlayOverlay).toBe(false);
    });
  });

  describe('Rule B: When YouTube reports PAUSED (code 2)', () => {
    it('sets state to paused and displays custom play overlay when ready', () => {
      const state = computeOverlayAndPlayerState({
        isPlayerReady: true,
        actualPlayerState: 'paused',
        isBuffering: false,
        autoPlay: true,
      });

      expect(state.actualPlayerState).toBe('paused');
      expect(state.showCustomPlayOverlay).toBe(true);
    });

    it('does not display custom play overlay if player is buffering', () => {
      const state = computeOverlayAndPlayerState({
        isPlayerReady: true,
        actualPlayerState: 'paused',
        isBuffering: true,
        autoPlay: true,
      });

      expect(state.showCustomPlayOverlay).toBe(false);
    });
  });

  describe('Rule C: When YouTube reports BUFFERING (code 3)', () => {
    it('sets buffering state and hides play overlay without falsely claiming paused', () => {
      const state = computeOverlayAndPlayerState({
        isPlayerReady: true,
        actualPlayerState: 'buffering',
        isBuffering: true,
        autoPlay: true,
      });

      expect(state.actualPlayerState).toBe('buffering');
      expect(state.isBuffering).toBe(true);
      expect(state.showCustomPlayOverlay).toBe(false);
    });
  });

  describe('Rule D: When YouTube reports ENDED (code 0)', () => {
    it('updates ended state and does not show active play overlay', () => {
      const state = computeOverlayAndPlayerState({
        isPlayerReady: true,
        actualPlayerState: 'ended',
        isBuffering: false,
        autoPlay: true,
      });

      expect(state.actualPlayerState).toBe('ended');
      expect(state.showCustomPlayOverlay).toBe(false);
    });
  });

  describe('Rule E: When player is not ready (loading / unstarted)', () => {
    it('hides custom play overlay during loading / initialization even if paused locally', () => {
      const state = computeOverlayAndPlayerState({
        isPlayerReady: false,
        actualPlayerState: 'loading',
        isBuffering: false,
        autoPlay: true,
      });

      expect(state.showCustomPlayOverlay).toBe(false);
    });

    it('hides custom play overlay when player status is unstarted', () => {
      const state = computeOverlayAndPlayerState({
        isPlayerReady: false,
        actualPlayerState: 'unstarted',
        isBuffering: false,
        autoPlay: true,
      });

      expect(state.showCustomPlayOverlay).toBe(false);
    });

    it('shows play overlay when player is ready and autoPlay is false', () => {
      const state = computeOverlayAndPlayerState({
        isPlayerReady: true,
        actualPlayerState: 'ready',
        isBuffering: false,
        autoPlay: false,
      });

      expect(state.showCustomPlayOverlay).toBe(true);
    });

    it('does not show play overlay when player is ready and autoPlay is true (awaiting autoplay)', () => {
      const state = computeOverlayAndPlayerState({
        isPlayerReady: true,
        actualPlayerState: 'ready',
        isBuffering: false,
        autoPlay: true,
      });

      expect(state.showCustomPlayOverlay).toBe(false);
    });
  });

  describe('Time advancement detection', () => {
    it('detects when time is progressing and confirms playing state', () => {
      let state: PlayerStatus = 'paused';
      let prevTime = 10;
      const onPlay = vi.fn();

      const simulateTimeUpdate = (currTime: number) => {
        if (currTime > 0 && Math.abs(currTime - prevTime) > 0.05) {
          if (state !== 'playing') {
            state = 'playing';
            onPlay();
          }
        }
        prevTime = currTime;
      };

      simulateTimeUpdate(10.25);
      expect(state).toBe('playing');
      expect(onPlay).toHaveBeenCalledTimes(1);

      const overlayResult = computeOverlayAndPlayerState({
        isPlayerReady: true,
        actualPlayerState: state,
        isBuffering: false,
        autoPlay: true,
      });
      expect(overlayResult.showCustomPlayOverlay).toBe(false);
    });
  });
});
