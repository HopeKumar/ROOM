import Hls from 'hls.js';
import { BaseMediaProvider } from './BaseMediaProvider';
import {
  MediaSourceType,
  MediaCapabilities,
  UniversalMediaSource,
  MediaQualityLevel,
  MediaAudioTrack,
  MediaSubtitleTrack,
} from '../types';
import { createMediaError } from '../mediaErrors';

export class HLSProvider extends BaseMediaProvider {
  public readonly id: string = 'HLSProvider';
  public readonly sourceType: MediaSourceType = 'hls';

  public readonly capabilities: MediaCapabilities = {
    canPlay: true,
    canPause: true,
    canSeek: true,
    canSetVolume: true,
    canMute: true,
    canSetPlaybackRate: true,
    canSetQuality: true,
    canSelectAudioTrack: true,
    canSelectSubtitleTrack: true,
    canFullscreen: true,
    canPictureInPicture: true,
    supportsAdaptiveBitrate: true,
    canSynchronize: true,
  };

  protected videoEl: HTMLVideoElement | null = null;
  protected hlsInstance: Hls | null = null;
  private _boundVideoListeners: Map<string, EventListener> = new Map();
  private _authToken: string | null = null;
  private _roomId: string | null = null;
  private _networkRetryCount = 0;
  private _hasRefreshedTokenForSession = false;
  private static readonly MAX_NETWORK_RETRIES = 3;

  public async initialize(
    container: HTMLElement,
    source: UniversalMediaSource,
    options?: { autoPlay?: boolean; initialTime?: number; authToken?: string; roomId?: string }
  ): Promise<void> {
    this._container = container;
    this._source = source;
    this._authToken = options?.authToken || null;
    this._roomId = options?.roomId || null;
    this._networkRetryCount = 0;
    this.setError(null);

    // Create or reuse video element inside container
    let video = container.querySelector('video') as HTMLVideoElement | null;
    if (!video) {
      video = document.createElement('video');
      video.className = 'w-full h-full object-contain bg-black';
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.preload = 'auto';
      video.controls = false;
      container.appendChild(video);
    }
    this.videoEl = video;

    this.attachVideoListeners();

    video.playbackRate = this._state.playbackRate;
    video.volume = this._state.volume;
    video.muted = this._state.isMuted;

    // Check Hls.isSupported()
    if (Hls.isSupported()) {
      if (this.hlsInstance) {
        this.hlsInstance.destroy();
        this.hlsInstance = null;
      }

      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 90,
        xhrSetup: (xhr, url) => {
          let finalUrl = url;
          // Ensure ROOM Authorization headers are attached ONLY to /api/media/hls/ requests.
          // Never send ROOM Firebase tokens to external media providers.
          const isRoomGateway =
            finalUrl.startsWith('/api/media/hls/') ||
            (typeof window !== 'undefined' &&
              (finalUrl.startsWith(`${window.location.origin}/api/media/hls/`) ||
                (finalUrl.startsWith('/') && finalUrl.startsWith('/api/media/hls/'))));

          if (isRoomGateway) {
            if (this._roomId && !finalUrl.includes('roomId=')) {
              finalUrl = `${finalUrl}${finalUrl.includes('?') ? '&' : '?'}roomId=${encodeURIComponent(this._roomId)}`;
              xhr.open('GET', finalUrl, true);
            }
            if (this._authToken) {
              xhr.setRequestHeader('Authorization', `Bearer ${this._authToken}`);
            }
          }
        },
      });
      this.hlsInstance = hls;

      hls.attachMedia(video);

      hls.on(Hls.Events.MEDIA_ATTACHED, () => {
        hls.loadSource(source.resolvedUrl);
      });

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        this.updateState({
          isReady: true,
          currentQuality: hls.currentLevel === -1 ? 'auto' : hls.currentLevel,
        });

        this.emit('qualitiesChange', this.getAvailableQualities());
        this.emit('audioTracksChange', this.getAudioTracks());
        this.emit('subtitleTracksChange', this.getSubtitleTracks());
        this.emit('ready');

        if (options?.initialTime && options.initialTime > 0) {
          video.currentTime = options.initialTime;
        }

        if (options?.autoPlay) {
          video.play().catch((err) => {
            console.warn('[HLSProvider] Autoplay restricted:', err);
          });
        }
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        this.updateState({
          currentQuality: data.level === -1 ? 'auto' : data.level,
        });
        this.emit('qualitiesChange', this.getAvailableQualities());
      });

      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => {
        this.emit('audioTracksChange', this.getAudioTracks());
      });

      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => {
        this.emit('subtitleTracksChange', this.getSubtitleTracks());
      });

      hls.on(Hls.Events.ERROR, async (_event, data) => {
        if (!data.fatal) {
          // Non-fatal warning
          return;
        }

        const httpStatus = (data.response as any)?.code || (data.response as any)?.status;
        if (httpStatus === 401) {
          if (!this._hasRefreshedTokenForSession) {
            this._hasRefreshedTokenForSession = true;
            console.warn('[HLSProvider] Authentication error (401). Attempting single token refresh...');
            try {
              const { auth } = await import('../../firebase');
              if (auth.currentUser) {
                const freshToken = await auth.currentUser.getIdToken(true);
                this._authToken = freshToken;
                console.log('[HLSProvider] Token refreshed successfully. Restarting HLS stream load.');
                if (!this._destroyed && this.hlsInstance) {
                  this.hlsInstance.startLoad();
                  return;
                }
              }
            } catch (refreshErr) {
              console.warn('[HLSProvider] Token refresh failed:', refreshErr);
            }
          } else {
            console.warn('[HLSProvider] Token already refreshed for session; preventing refresh loop.');
          }

          this.setError(createMediaError(
            'MEDIA_FORBIDDEN',
            'Authentication session expired for this private media stream.',
            `HTTP 401 at ${data.details || 'stream'}`,
            true
          ));
          return;
        }

        if (httpStatus === 403) {
          this.setError(createMediaError(
            'MEDIA_FORBIDDEN',
            'Access denied for this private media stream.',
            `HTTP 403 at ${data.details || 'stream'}`,
            true
          ));
          return;
        }

        switch (data.type) {
          case Hls.ErrorTypes.NETWORK_ERROR:
            if (this._networkRetryCount < HLSProvider.MAX_NETWORK_RETRIES) {
              this._networkRetryCount++;
              const delay = Math.pow(2, this._networkRetryCount) * 500;
              console.warn(`[HLSProvider] Fatal network error. Retrying ${this._networkRetryCount}/${HLSProvider.MAX_NETWORK_RETRIES} in ${delay}ms...`);
              setTimeout(() => {
                if (!this._destroyed && this.hlsInstance) {
                  this.hlsInstance.startLoad();
                }
              }, delay);
            } else {
              this.setError(createMediaError('NETWORK_ERROR', 'Network connection failed while streaming HLS media. Please check your connection.', data.details, true));
            }
            break;

          case Hls.ErrorTypes.MEDIA_ERROR:
            console.warn('[HLSProvider] Fatal media error, attempting recovery...');
            try {
              hls.recoverMediaError();
            } catch (recoveryErr) {
              this.setError(createMediaError('MEDIA_CODEC_UNSUPPORTED', 'Media decode error occurred during HLS streaming.', String(recoveryErr)));
            }
            break;

          default:
            this.setError(createMediaError('PLAYBACK_FAILED', 'An unexpected HLS streaming error occurred.', data.details));
            hls.destroy();
            break;
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      // Native Safari HLS support
      video.src = source.resolvedUrl;
      if (options?.initialTime && options.initialTime > 0) {
        video.currentTime = options.initialTime;
      }
      if (options?.autoPlay) {
        video.play().catch(() => {});
      }
      this.updateState({ isReady: true });
      this.emit('ready');
    } else {
      this.setError(createMediaError('UNSUPPORTED_SOURCE', 'HLS streaming is not supported on this browser.'));
    }
  }

  public updateAuthToken(token: string | null): void {
    this._authToken = token;
  }

  private attachVideoListeners(): void {
    if (!this.videoEl) return;
    this.detachVideoListeners();

    const video = this.videoEl;

    const add = (event: string, handler: EventListener) => {
      this._boundVideoListeners.set(event, handler);
      video.addEventListener(event, handler);
    };

    add('timeupdate', () => {
      this.updateState({ currentTime: video.currentTime });
      this.emit('timeUpdate', video.currentTime);
    });

    add('durationchange', () => {
      if (video.duration && !isNaN(video.duration)) {
        this.updateState({ duration: video.duration });
        this.emit('durationChange', video.duration);
      }
    });

    add('play', () => {
      this.updateState({ isPlaying: true, isBuffering: false });
      this.emit('play');
    });

    add('pause', () => {
      this.updateState({ isPlaying: false, isBuffering: false });
      this.emit('pause');
    });

    add('waiting', () => {
      this.updateState({ isBuffering: true });
      this.emit('buffering', true);
    });

    add('playing', () => {
      this.updateState({ isBuffering: false });
      this.emit('buffering', false);
    });

    add('seeking', () => {
      this.emit('seeking', video.currentTime);
    });

    add('seeked', () => {
      this.emit('seeked', video.currentTime);
    });

    add('ratechange', () => {
      this.updateState({ playbackRate: video.playbackRate });
      this.emit('rateChange', video.playbackRate);
    });

    add('volumechange', () => {
      this.updateState({ volume: video.volume, isMuted: video.muted });
      this.emit('volumeChange', { volume: video.volume, isMuted: video.muted });
    });

    add('ended', () => {
      this.updateState({ isPlaying: false });
      this.emit('ended');
    });
  }

  private detachVideoListeners(): void {
    if (!this.videoEl) return;
    for (const [event, handler] of this._boundVideoListeners.entries()) {
      this.videoEl.removeEventListener(event, handler);
    }
    this._boundVideoListeners.clear();
  }

  public async play(): Promise<void> {
    if (!this.videoEl) return;
    try {
      await this.videoEl.play();
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        this.setError(createMediaError('PLAYBACK_FAILED', 'Unable to play HLS stream: ' + (err.message || 'unknown error')));
      }
    }
  }

  public pause(): void {
    if (this.videoEl) {
      this.videoEl.pause();
    }
  }

  public seek(timeInSeconds: number): void {
    if (this.videoEl && !isNaN(timeInSeconds)) {
      this.videoEl.currentTime = Math.max(0, timeInSeconds);
    }
  }

  public setVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(1, volume));
    this.updateState({ volume: clamped, isMuted: clamped === 0 });
    if (this.videoEl) {
      this.videoEl.volume = clamped;
      if (clamped > 0 && this.videoEl.muted) {
        this.videoEl.muted = false;
      }
    }
  }

  public mute(): void {
    this.updateState({ isMuted: true });
    if (this.videoEl) {
      this.videoEl.muted = true;
    }
  }

  public unmute(): void {
    this.updateState({ isMuted: false });
    if (this.videoEl) {
      this.videoEl.muted = false;
    }
  }

  public setPlaybackRate(rate: number): void {
    const validRate = Math.max(0.25, Math.min(4.0, rate));
    this.updateState({ playbackRate: validRate });
    if (this.videoEl) {
      this.videoEl.playbackRate = validRate;
    }
  }

  public setQuality(qualityId: string | number): void {
    if (!this.hlsInstance) return;
    const levelIndex = qualityId === 'auto' ? -1 : Number(qualityId);
    this.hlsInstance.currentLevel = levelIndex;
    this.updateState({ currentQuality: levelIndex === -1 ? 'auto' : levelIndex });
  }

  public getAvailableQualities(): MediaQualityLevel[] {
    if (!this.hlsInstance || !this.hlsInstance.levels) {
      return [{ id: 'auto', name: 'Auto (Adaptive)', isAuto: true }];
    }

    const levels: MediaQualityLevel[] = [
      { id: 'auto', name: 'Auto (Adaptive)', isAuto: true },
    ];

    this.hlsInstance.levels.forEach((lvl, idx) => {
      const height = lvl.height || 720;
      levels.push({
        id: idx,
        name: `${height}p`,
        height: lvl.height,
        width: lvl.width,
        bitrate: lvl.bitrate,
      });
    });

    return levels;
  }

  public setAudioTrack(trackIndex: string | number): void {
    if (!this.hlsInstance) return;
    const idx = typeof trackIndex === 'string' ? parseInt(trackIndex, 10) : trackIndex;
    this.hlsInstance.audioTrack = idx;
    this.updateState({ currentAudioTrack: idx });
  }

  public getAudioTracks(): MediaAudioTrack[] {
    if (!this.hlsInstance || !this.hlsInstance.audioTracks) return [];
    return this.hlsInstance.audioTracks.map((t, idx) => ({
      id: idx,
      name: t.name || t.lang || `Track ${idx + 1}`,
      language: t.lang,
      isDefault: t.default,
    }));
  }

  public setSubtitleTrack(trackIndex: string | number | null): void {
    if (!this.hlsInstance) return;
    const idx = trackIndex === null ? -1 : typeof trackIndex === 'string' ? parseInt(trackIndex, 10) : trackIndex;
    this.hlsInstance.subtitleTrack = idx;
    this.updateState({ currentSubtitleTrack: trackIndex });
  }

  public getSubtitleTracks(): MediaSubtitleTrack[] {
    if (!this.hlsInstance || !this.hlsInstance.subtitleTracks) return [];
    return this.hlsInstance.subtitleTracks.map((t, idx) => ({
      id: idx,
      name: t.name || t.lang || `Subtitle ${idx + 1}`,
      language: t.lang,
      isDefault: t.default,
    }));
  }

  public async enterPictureInPicture(): Promise<void> {
    if (!this.videoEl || !document.pictureInPictureEnabled) return;
    try {
      if (this.videoEl !== document.pictureInPictureElement) {
        await this.videoEl.requestPictureInPicture();
      }
    } catch (err) {
      console.warn('Failed to enter Picture-in-Picture:', err);
    }
  }

  public async exitPictureInPicture(): Promise<void> {
    if (!document.pictureInPictureElement) return;
    try {
      await document.exitPictureInPicture();
    } catch (err) {
      console.warn('Failed to exit Picture-in-Picture:', err);
    }
  }

  public updateRoomId(roomId: string | null): void {
    this._roomId = roomId;
  }

  public destroy(): void {
    this.detachVideoListeners();
    if (this.hlsInstance) {
      this.hlsInstance.destroy();
      this.hlsInstance = null;
    }
    if (this.videoEl) {
      this.videoEl.pause();
      this.videoEl.removeAttribute('src');
      this.videoEl.load();
      if (this.videoEl.parentElement) {
        this.videoEl.parentElement.removeChild(this.videoEl);
      }
      this.videoEl = null;
    }
    super.destroy();
  }
}
