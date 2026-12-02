import { BaseMediaProvider } from './BaseMediaProvider';
import {
  MediaSourceType,
  MediaCapabilities,
  UniversalMediaSource,
} from '../types';
import { normalizeYouTubeError, createMediaError } from '../mediaErrors';

// Global YouTube IFrame API Promise
let ytApiPromise: Promise<void> | null = null;

function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window not available'));
  }

  if ((window as any).YT && (window as any).YT.Player) {
    return Promise.resolve();
  }

  if (!ytApiPromise) {
    ytApiPromise = new Promise((resolve, reject) => {
      const existingScript = document.getElementById('youtube-iframe-api-script');
      if (!existingScript) {
        const tag = document.createElement('script');
        tag.id = 'youtube-iframe-api-script';
        tag.src = 'https://www.youtube.com/iframe_api';
        tag.async = true;
        tag.onerror = () => reject(new Error('Failed to load YouTube IFrame API'));
        document.head.appendChild(tag);
      }

      const prevCallback = (window as any).onYouTubeIframeAPIReady;
      (window as any).onYouTubeIframeAPIReady = () => {
        if (typeof prevCallback === 'function') {
          prevCallback();
        }
        resolve();
      };

      // Fallback check in case script was already ready
      const checkInterval = setInterval(() => {
        if ((window as any).YT && (window as any).YT.Player) {
          clearInterval(checkInterval);
          resolve();
        }
      }, 100);

      setTimeout(() => {
        clearInterval(checkInterval);
        if ((window as any).YT && (window as any).YT.Player) {
          resolve();
        } else {
          reject(new Error('YouTube IFrame API load timeout'));
        }
      }, 10000);
    });
  }

  return ytApiPromise;
}

export class YouTubeProvider extends BaseMediaProvider {
  public readonly id = 'YouTubeProvider';
  public readonly sourceType: MediaSourceType = 'youtube';

  public readonly capabilities: MediaCapabilities = {
    canPlay: true,
    canPause: true,
    canSeek: true,
    canSetVolume: true,
    canMute: true,
    canSetPlaybackRate: true,
    canSetQuality: false, // Deprecated by YouTube API, managed automatically by provider
    canSelectAudioTrack: false,
    canSelectSubtitleTrack: false,
    canFullscreen: true,
    canPictureInPicture: false,
    supportsAdaptiveBitrate: true,
    canSynchronize: true,
  };

  private player: any = null;
  private mountEl: HTMLDivElement | null = null;
  private timeUpdateInterval: any = null;
  private isPlayerReady = false;

  public async initialize(
    container: HTMLElement,
    source: UniversalMediaSource,
    options?: { autoPlay?: boolean; initialTime?: number }
  ): Promise<void> {
    this._container = container;
    this._source = source;
    this.setError(null);
    this.isPlayerReady = false;

    const videoId = source.youtubeVideoId;
    if (!videoId) {
      this.setError(createMediaError('UNSUPPORTED_SOURCE', 'Invalid or missing YouTube video ID.'));
      return;
    }

    try {
      await loadYouTubeIframeApi();
    } catch (err: any) {
      this.setError(createMediaError('PROVIDER_UNAVAILABLE', 'Could not load YouTube player service.', err?.message, true));
      return;
    }

    if (this._destroyed) return;

    // Create mount element inside container
    const mountId = `yt-player-${Math.random().toString(36).substring(2, 9)}`;
    const mountDiv = document.createElement('div');
    mountDiv.id = mountId;
    mountDiv.className = 'w-full h-full';
    container.innerHTML = '';
    container.appendChild(mountDiv);
    this.mountEl = mountDiv;

    const startSeconds = options?.initialTime || source.youtubeStartTime || 0;

    return new Promise((resolve) => {
      const YT = (window as any).YT;
      this.player = new YT.Player(mountId, {
        videoId,
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: options?.autoPlay ? 1 : 0,
          controls: 0,
          disablekb: 0,
          enablejsapi: 1,
          fs: 1,
          iv_load_policy: 3,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          start: Math.floor(startSeconds),
        },
        events: {
          onReady: (event: any) => {
            if (this._destroyed) return;
            this.isPlayerReady = true;

            const dur = event.target.getDuration ? event.target.getDuration() : 0;
            const vol = event.target.getVolume ? event.target.getVolume() / 100 : 1;
            const muted = event.target.isMuted ? event.target.isMuted() : false;

            this.updateState({
              isReady: true,
              duration: dur,
              volume: vol,
              isMuted: muted,
              currentQuality: 'auto',
            });

            if (startSeconds > 0) {
              event.target.seekTo(startSeconds, true);
            }

            if (options?.autoPlay) {
              event.target.playVideo();
            }

            this.startTimeUpdatePolling();
            this.emit('ready');
            resolve();
          },
          onStateChange: (event: any) => {
            if (this._destroyed) return;
            const stateCode = event.data;
            // YT.PlayerState: UNSTARTED = -1, ENDED = 0, PLAYING = 1, PAUSED = 2, BUFFERING = 3, CUED = 5
            switch (stateCode) {
              case 1: // PLAYING
                this.updateState({ isPlaying: true, isBuffering: false });
                this.emit('play');
                break;
              case 2: // PAUSED
                this.updateState({ isPlaying: false, isBuffering: false });
                this.emit('pause');
                break;
              case 3: // BUFFERING
                this.updateState({ isBuffering: true });
                this.emit('buffering', true);
                break;
              case 0: // ENDED
                this.updateState({ isPlaying: false, isBuffering: false });
                this.emit('ended');
                break;
              case -1: // UNSTARTED
              case 5: // CUED
                break;
            }
          },
          onError: (event: any) => {
            if (this._destroyed) return;
            const normErr = normalizeYouTubeError(event.data);
            this.setError(normErr);
          },
        },
      });
    });
  }

  private startTimeUpdatePolling(): void {
    this.stopTimeUpdatePolling();
    this.timeUpdateInterval = setInterval(() => {
      if (!this.player || !this.isPlayerReady || this._destroyed) return;

      try {
        if (typeof this.player.getCurrentTime === 'function') {
          const curr = this.player.getCurrentTime();
          if (typeof curr === 'number' && !isNaN(curr)) {
            this.updateState({ currentTime: curr });
            this.emit('timeUpdate', curr);
          }
        }

        if (typeof this.player.getDuration === 'function') {
          const dur = this.player.getDuration();
          if (typeof dur === 'number' && !isNaN(dur) && dur > 0 && dur !== this._state.duration) {
            this.updateState({ duration: dur });
            this.emit('durationChange', dur);
          }
        }
      } catch (err) {
        // Player might be in transition
      }
    }, 250);
  }

  private stopTimeUpdatePolling(): void {
    if (this.timeUpdateInterval) {
      clearInterval(this.timeUpdateInterval);
      this.timeUpdateInterval = null;
    }
  }

  public async play(): Promise<void> {
    if (this.player && this.isPlayerReady && typeof this.player.playVideo === 'function') {
      this.player.playVideo();
    }
  }

  public pause(): void {
    if (this.player && this.isPlayerReady && typeof this.player.pauseVideo === 'function') {
      this.player.pauseVideo();
    }
  }

  public seek(timeInSeconds: number): void {
    if (this.player && this.isPlayerReady && typeof this.player.seekTo === 'function') {
      const target = Math.max(0, timeInSeconds);
      this.player.seekTo(target, true);
      this.updateState({ currentTime: target });
      this.emit('seeked', target);
    }
  }

  public setVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(1, volume));
    this.updateState({ volume: clamped, isMuted: clamped === 0 });
    if (this.player && this.isPlayerReady && typeof this.player.setVolume === 'function') {
      this.player.setVolume(Math.round(clamped * 100));
      if (clamped > 0 && this.player.isMuted && this.player.isMuted()) {
        this.player.unMute();
      }
    }
  }

  public mute(): void {
    this.updateState({ isMuted: true });
    if (this.player && this.isPlayerReady && typeof this.player.mute === 'function') {
      this.player.mute();
    }
  }

  public unmute(): void {
    this.updateState({ isMuted: false });
    if (this.player && this.isPlayerReady && typeof this.player.unMute === 'function') {
      this.player.unMute();
    }
  }

  public setPlaybackRate(rate: number): void {
    const validRate = Math.max(0.25, Math.min(2.0, rate));
    this.updateState({ playbackRate: validRate });
    if (this.player && this.isPlayerReady && typeof this.player.setPlaybackRate === 'function') {
      this.player.setPlaybackRate(validRate);
    }
  }

  public destroy(): void {
    this.stopTimeUpdatePolling();
    if (this.player) {
      try {
        if (typeof this.player.destroy === 'function') {
          this.player.destroy();
        }
      } catch (_) {}
      this.player = null;
    }
    if (this.mountEl && this.mountEl.parentElement) {
      this.mountEl.parentElement.removeChild(this.mountEl);
      this.mountEl = null;
    }
    this.isPlayerReady = false;
    super.destroy();
  }
}
