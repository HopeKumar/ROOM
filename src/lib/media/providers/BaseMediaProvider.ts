import {
  UnifiedMediaProvider,
  MediaSourceType,
  MediaCapabilities,
  MediaPlaybackState,
  MediaEventType,
  MediaEventListener,
  MediaQualityLevel,
  MediaAudioTrack,
  MediaSubtitleTrack,
  UniversalMediaSource,
  MediaNormalizedError,
} from '../types';
import { createMediaError } from '../mediaErrors';

export abstract class BaseMediaProvider implements UnifiedMediaProvider {
  public abstract readonly id: string;
  public abstract readonly sourceType: MediaSourceType;
  public abstract readonly capabilities: MediaCapabilities;

  protected _container: HTMLElement | null = null;
  protected _source: UniversalMediaSource | null = null;
  protected _listeners: Map<MediaEventType, Set<MediaEventListener>> = new Map();
  protected _destroyed = false;

  protected _state: MediaPlaybackState = {
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    volume: 1.0,
    isMuted: false,
    playbackRate: 1.0,
    isBuffering: false,
    isReady: false,
    currentQuality: 'auto',
    error: null,
  };

  public get state(): MediaPlaybackState {
    return { ...this._state };
  }

  public abstract initialize(
    container: HTMLElement,
    source: UniversalMediaSource,
    options?: { autoPlay?: boolean; initialTime?: number; authToken?: string; roomId?: string }
  ): Promise<void>;

  public destroy(): void {
    this._destroyed = true;
    this._listeners.clear();
    this._container = null;
    this._source = null;
  }

  public on(event: MediaEventType, listener: MediaEventListener): () => void {
    if (!this._listeners.has(event)) {
      this._listeners.set(event, new Set());
    }
    this._listeners.get(event)!.add(listener);
    return () => this.off(event, listener);
  }

  public off(event: MediaEventType, listener: MediaEventListener): void {
    const set = this._listeners.get(event);
    if (set) {
      set.delete(listener);
      if (set.size === 0) {
        this._listeners.delete(event);
      }
    }
  }

  protected emit<T = any>(event: MediaEventType, payload?: T): void {
    if (this._destroyed) return;
    const listeners = this._listeners.get(event);
    if (listeners) {
      listeners.forEach((fn) => {
        try {
          fn(payload);
        } catch (err) {
          console.error(`Error in media event listener for "${event}":`, err);
        }
      });
    }
  }

  protected updateState(partial: Partial<MediaPlaybackState>): void {
    if (this._destroyed) return;
    let hasChanged = false;
    for (const [key, value] of Object.entries(partial)) {
      if ((this._state as any)[key] !== value) {
        (this._state as any)[key] = value;
        hasChanged = true;
      }
    }
    if (hasChanged) {
      this.emit('stateChange', this.state);
    }
  }

  protected setError(error: MediaNormalizedError | null): void {
    this.updateState({ error, isBuffering: false });
    if (error) {
      this.emit('error', error);
    }
  }

  // Common stub controls for unsupported features
  public abstract play(): Promise<void>;
  public abstract pause(): void;
  public abstract seek(timeInSeconds: number): void;
  public abstract setVolume(volume: number): void;
  public abstract mute(): void;
  public abstract unmute(): void;
  public abstract setPlaybackRate(rate: number): void;

  public setQuality(qualityId: string | number): void {
    if (!this.capabilities.canSetQuality) {
      console.warn(`[${this.id}] setQuality is UNSUPPORTED_BY_PROVIDER`);
      return;
    }
  }

  public getAvailableQualities(): MediaQualityLevel[] {
    return [];
  }

  public setAudioTrack(trackId: string | number): void {
    if (!this.capabilities.canSelectAudioTrack) {
      console.warn(`[${this.id}] setAudioTrack is UNSUPPORTED_BY_PROVIDER`);
      return;
    }
  }

  public getAudioTracks(): MediaAudioTrack[] {
    return [];
  }

  public setSubtitleTrack(trackId: string | number | null): void {
    if (!this.capabilities.canSelectSubtitleTrack) {
      console.warn(`[${this.id}] setSubtitleTrack is UNSUPPORTED_BY_PROVIDER`);
      return;
    }
  }

  public getSubtitleTracks(): MediaSubtitleTrack[] {
    return [];
  }

  public async enterFullscreen(): Promise<void> {
    if (!this._container) return;
    if (document.fullscreenElement) return;
    try {
      if (this._container.requestFullscreen) {
        await this._container.requestFullscreen();
      }
    } catch (err) {
      console.warn('Failed to enter fullscreen:', err);
    }
  }

  public async exitFullscreen(): Promise<void> {
    if (!document.fullscreenElement) return;
    try {
      if (document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch (err) {
      console.warn('Failed to exit fullscreen:', err);
    }
  }

  public async enterPictureInPicture(): Promise<void> {
    console.warn(`[${this.id}] enterPictureInPicture is UNSUPPORTED_BY_PROVIDER`);
  }

  public async exitPictureInPicture(): Promise<void> {
    console.warn(`[${this.id}] exitPictureInPicture is UNSUPPORTED_BY_PROVIDER`);
  }

  public async retry(): Promise<void> {
    if (this._source && this._container) {
      this.setError(null);
      await this.initialize(this._container, this._source, {
        autoPlay: this._state.isPlaying,
        initialTime: this._state.currentTime,
      });
    }
  }
}
