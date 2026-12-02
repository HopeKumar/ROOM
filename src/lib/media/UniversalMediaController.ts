import {
  UniversalMediaSource,
  UnifiedMediaProvider,
  MediaCapabilities,
  MediaPlaybackState,
  MediaEventType,
  MediaEventListener,
  MediaQualityLevel,
  MediaAudioTrack,
  MediaSubtitleTrack,
  MediaNormalizedError,
} from './types';
import { createProviderForSource } from './playerFactory';
import { createMediaError } from './mediaErrors';

export interface ControllerOptions {
  autoPlay?: boolean;
  initialTime?: number;
  authToken?: string;
  roomId?: string;
}

export class UniversalMediaController {
  private _provider: UnifiedMediaProvider | null = null;
  private _container: HTMLElement | null = null;
  private _currentSource: UniversalMediaSource | null = null;
  private _currentSessionId = 0;
  private _listeners: Map<MediaEventType, Set<MediaEventListener>> = new Map();
  private _destroyed = false;

  private _lastState: MediaPlaybackState = {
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

  constructor(container?: HTMLElement) {
    if (container) {
      this._container = container;
    }
  }

  public setContainer(container: HTMLElement | null): void {
    if (this._container === container) return;
    this._container = container;
  }

  public get container(): HTMLElement | null {
    return this._container;
  }

  public get currentSource(): UniversalMediaSource | null {
    return this._currentSource;
  }

  public get provider(): UnifiedMediaProvider | null {
    return this._provider;
  }

  public get capabilities(): MediaCapabilities {
    if (this._provider) {
      return this._provider.capabilities;
    }
    return {
      canPlay: false,
      canPause: false,
      canSeek: false,
      canSetVolume: false,
      canMute: false,
      canSetPlaybackRate: false,
      canSetQuality: false,
      canSelectAudioTrack: false,
      canSelectSubtitleTrack: false,
      canFullscreen: false,
      canPictureInPicture: false,
      supportsAdaptiveBitrate: false,
      canSynchronize: false,
    };
  }

  public getState(): MediaPlaybackState {
    if (this._provider) {
      return this._provider.state;
    }
    return { ...this._lastState };
  }

  public async loadSource(source: UniversalMediaSource, options?: ControllerOptions): Promise<void> {
    if (this._destroyed) return;
    if (!this._container) {
      throw new Error('[UniversalMediaController] Cannot load source without a mounted container element.');
    }

    // Monotonic session token to abort stale asynchronous operations
    const sessionId = ++this._currentSessionId;

    // Source Idempotency Check:
    // If the exact same source is already loaded and active, avoid tearing down the DOM video/iframe.
    // Instead, smoothly synchronize playback settings (initialTime, autoPlay, tokens).
    if (
      this._provider &&
      this._currentSource &&
      this._currentSource.rawUrl === source.rawUrl &&
      this._currentSource.type === source.type &&
      !this._lastState.error
    ) {
      this._currentSource = source;
      if (options?.authToken) this.updateAuthToken(options.authToken);
      if (options?.roomId) this.updateRoomId(options.roomId);
      if (typeof options?.initialTime === 'number' && Math.abs(this.getCurrentTime() - options.initialTime) > 1.0) {
        this.seek(options.initialTime);
      }
      if (options?.autoPlay && !this.getState().isPlaying) {
        this.play().catch(() => {});
      }
      return;
    }

    this._currentSource = source;

    // Check if source is unsupported
    if (!source.isPlayable || source.type === 'unsupported') {
      this.teardownProvider();
      const err = createMediaError(
        'UNSUPPORTED_SOURCE',
        source.unsupportedReason || 'This media source is not supported for playback in ROOM.'
      );
      this._lastState = {
        ...this._lastState,
        isPlaying: false,
        isBuffering: false,
        isReady: false,
        error: err,
      };
      this.emit('error', err);
      this.emit('stateChange', this._lastState);
      return;
    }

    // Teardown previous provider cleanly
    this.teardownProvider();

    this.emit('buffering', true);

    const provider = createProviderForSource(source);
    this._provider = provider;

    // Bind provider events to controller listeners
    this.bindProviderEvents(provider, sessionId);

    try {
      await provider.initialize(this._container, source, {
        autoPlay: options?.autoPlay,
        initialTime: options?.initialTime,
        authToken: options?.authToken,
        roomId: options?.roomId,
      });

      // Check if session was superseded during async init
      if (sessionId !== this._currentSessionId || this._destroyed) {
        provider.destroy();
        return;
      }

      this._lastState = provider.state;
      this.emit('stateChange', this._lastState);
    } catch (err: any) {
      if (sessionId !== this._currentSessionId || this._destroyed) return;
      const normErr = createMediaError('PLAYBACK_FAILED', 'Failed to initialize player: ' + (err?.message || 'unknown error'));
      this._lastState = {
        ...this._lastState,
        error: normErr,
        isBuffering: false,
      };
      this.emit('error', normErr);
      this.emit('stateChange', this._lastState);
    }
  }

  private bindProviderEvents(provider: UnifiedMediaProvider, sessionId: number): void {
    const isCurrent = () => !this._destroyed && sessionId === this._currentSessionId && this._provider === provider;

    const forward = (event: MediaEventType) => {
      provider.on(event, (payload) => {
        if (!isCurrent()) return;
        if (event === 'stateChange') {
          this._lastState = payload;
        }
        this.emit(event, payload);
      });
    };

    forward('stateChange');
    forward('timeUpdate');
    forward('durationChange');
    forward('play');
    forward('pause');
    forward('seeking');
    forward('seeked');
    forward('buffering');
    forward('ready');
    forward('ended');
    forward('error');
    forward('qualitiesChange');
    forward('audioTracksChange');
    forward('subtitleTracksChange');
    forward('rateChange');
    forward('volumeChange');
  }

  private teardownProvider(): void {
    if (this._provider) {
      this._provider.destroy();
      this._provider = null;
    }
    if (this._container) {
      this._container.innerHTML = '';
    }
  }

  // --- Observable Event Subscription ---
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

  private emit<T = any>(event: MediaEventType, payload?: T): void {
    if (this._destroyed) return;
    const set = this._listeners.get(event);
    if (set) {
      set.forEach((fn) => {
        try {
          fn(payload);
        } catch (err) {
          console.error(`[UniversalMediaController] Error in listener for "${event}":`, err);
        }
      });
    }
  }

  // --- Unified Player Controls ---
  public async play(): Promise<void> {
    if (this._provider && this.capabilities.canPlay) {
      await this._provider.play();
    }
  }

  public pause(): void {
    if (this._provider && this.capabilities.canPause) {
      this._provider.pause();
    }
  }

  public seek(timeInSeconds: number): void {
    if (this._provider && this.capabilities.canSeek) {
      this._provider.seek(timeInSeconds);
    }
  }

  public getCurrentTime(): number {
    return this.getState().currentTime;
  }

  public getDuration(): number {
    return this.getState().duration;
  }

  public setVolume(volume: number): void {
    if (this._provider && this.capabilities.canSetVolume) {
      this._provider.setVolume(volume);
    }
  }

  public getVolume(): number {
    return this.getState().volume;
  }

  public mute(): void {
    if (this._provider && this.capabilities.canMute) {
      this._provider.mute();
    }
  }

  public unmute(): void {
    if (this._provider && this.capabilities.canMute) {
      this._provider.unmute();
    }
  }

  public isMuted(): boolean {
    return this.getState().isMuted;
  }

  public setPlaybackRate(rate: number): void {
    if (this._provider && this.capabilities.canSetPlaybackRate) {
      this._provider.setPlaybackRate(rate);
    }
  }

  public getPlaybackRate(): number {
    return this.getState().playbackRate;
  }

  public setQuality(qualityId: string | number): void {
    if (this._provider && this.capabilities.canSetQuality) {
      this._provider.setQuality(qualityId);
    }
  }

  public getQuality(): string | number | 'auto' {
    return this.getState().currentQuality;
  }

  public getAvailableQualities(): MediaQualityLevel[] {
    if (this._provider && this.capabilities.canSetQuality) {
      return this._provider.getAvailableQualities();
    }
    return [];
  }

  public setAudioTrack(trackId: string | number): void {
    if (this._provider && this.capabilities.canSelectAudioTrack) {
      this._provider.setAudioTrack(trackId);
    }
  }

  public getAudioTracks(): MediaAudioTrack[] {
    if (this._provider && this.capabilities.canSelectAudioTrack) {
      return this._provider.getAudioTracks();
    }
    return [];
  }

  public setSubtitleTrack(trackId: string | number | null): void {
    if (this._provider && this.capabilities.canSelectSubtitleTrack) {
      this._provider.setSubtitleTrack(trackId);
    }
  }

  public getSubtitleTracks(): MediaSubtitleTrack[] {
    if (this._provider && this.capabilities.canSelectSubtitleTrack) {
      return this._provider.getSubtitleTracks();
    }
    return [];
  }

  public async enterFullscreen(): Promise<void> {
    if (this._provider && this.capabilities.canFullscreen) {
      await this._provider.enterFullscreen();
    }
  }

  public async exitFullscreen(): Promise<void> {
    if (this._provider) {
      await this._provider.exitFullscreen();
    }
  }

  public async enterPictureInPicture(): Promise<void> {
    if (this._provider && this.capabilities.canPictureInPicture) {
      await this._provider.enterPictureInPicture();
    }
  }

  public async exitPictureInPicture(): Promise<void> {
    if (this._provider && this.capabilities.canPictureInPicture) {
      await this._provider.exitPictureInPicture();
    }
  }

  public async retry(): Promise<void> {
    if (this._provider) {
      await this._provider.retry();
    } else if (this._currentSource) {
      await this.loadSource(this._currentSource);
    }
  }

  public updateAuthToken(token: string | null): void {
    if (this._provider && typeof this._provider.updateAuthToken === 'function') {
      this._provider.updateAuthToken(token);
    }
  }

  public updateRoomId(roomId: string | null): void {
    if (this._provider && typeof (this._provider as any).updateRoomId === 'function') {
      (this._provider as any).updateRoomId(roomId);
    }
  }

  public destroy(): void {
    this._destroyed = true;
    this.teardownProvider();
    this._listeners.clear();
    this._container = null;
    this._currentSource = null;
  }
}
