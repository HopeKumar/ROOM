import { BaseMediaProvider } from './BaseMediaProvider';
import {
  MediaSourceType,
  MediaCapabilities,
  UniversalMediaSource,
  MediaSubtitleTrack,
} from '../types';
import { normalizeHtml5Error, createMediaError } from '../mediaErrors';

export class HTML5DirectProvider extends BaseMediaProvider {
  public readonly id = 'HTML5DirectProvider';
  public readonly sourceType: MediaSourceType = 'direct';

  public readonly capabilities: MediaCapabilities = {
    canPlay: true,
    canPause: true,
    canSeek: true,
    canSetVolume: true,
    canMute: true,
    canSetPlaybackRate: true,
    canSetQuality: false,
    canSelectAudioTrack: false,
    canSelectSubtitleTrack: true,
    canFullscreen: true,
    canPictureInPicture: true,
    supportsAdaptiveBitrate: false,
    canSynchronize: true,
  };

  protected videoEl: HTMLVideoElement | null = null;
  private _boundListeners: Map<string, EventListener> = new Map();

  public async initialize(
    container: HTMLElement,
    source: UniversalMediaSource,
    options?: { autoPlay?: boolean; initialTime?: number }
  ): Promise<void> {
    this._container = container;
    this._source = source;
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

    video.src = source.resolvedUrl;
    video.playbackRate = this._state.playbackRate;
    video.volume = this._state.volume;
    video.muted = this._state.isMuted;

    if (options?.initialTime && options.initialTime > 0) {
      video.currentTime = options.initialTime;
    }

    if (options?.autoPlay) {
      video.play().catch((err) => {
        console.warn('[HTML5DirectProvider] Initial autoplay blocked by browser policy:', err);
        // If autoplay with sound was blocked, retry muted if applicable
        if (err.name === 'NotAllowedError' && !video.muted) {
          video.muted = true;
          this.updateState({ isMuted: true });
          video.play().catch((mutedErr) => {
            console.warn('[HTML5DirectProvider] Muted autoplay also blocked:', mutedErr);
          });
        }
      });
    }

    this.updateState({
      isReady: true,
      currentQuality: 'direct',
    });
    this.emit('ready');
  }

  private attachVideoListeners(): void {
    if (!this.videoEl) return;
    this.detachVideoListeners();

    const video = this.videoEl;

    const add = (event: string, handler: EventListener) => {
      this._boundListeners.set(event, handler);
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

    add('error', () => {
      const normErr = normalizeHtml5Error(video.error, this._source?.resolvedUrl);
      this.setError(normErr);
    });
  }

  private detachVideoListeners(): void {
    if (!this.videoEl) return;
    for (const [event, handler] of this._boundListeners.entries()) {
      this.videoEl.removeEventListener(event, handler);
    }
    this._boundListeners.clear();
  }

  public async play(): Promise<void> {
    if (!this.videoEl) return;
    try {
      await this.videoEl.play();
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        this.setError(createMediaError('PLAYBACK_FAILED', 'Unable to play video: ' + (err.message || 'unknown error')));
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

  public setSubtitleTrack(trackIndex: string | number | null): void {
    if (!this.videoEl || !this.videoEl.textTracks) return;
    const tracks = this.videoEl.textTracks;
    const numericIndex = trackIndex === null ? -1 : typeof trackIndex === 'string' ? parseInt(trackIndex, 10) : trackIndex;

    for (let i = 0; i < tracks.length; i++) {
      tracks[i].mode = i === numericIndex ? 'showing' : 'disabled';
    }
    this.updateState({ currentSubtitleTrack: trackIndex });
    this.emit('subtitleTracksChange', this.getSubtitleTracks());
  }

  public getSubtitleTracks(): MediaSubtitleTrack[] {
    if (!this.videoEl || !this.videoEl.textTracks) return [];
    const tracks = this.videoEl.textTracks;
    const list: MediaSubtitleTrack[] = [];
    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i];
      list.push({
        id: i,
        name: t.label || t.language || `Track ${i + 1}`,
        language: t.language,
        kind: (t.kind as any) || 'subtitles',
        isDefault: t.mode === 'showing',
      });
    }
    return list;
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

  public destroy(): void {
    this.detachVideoListeners();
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
