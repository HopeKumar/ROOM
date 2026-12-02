import { BaseMediaProvider } from './BaseMediaProvider';
import {
  MediaSourceType,
  MediaCapabilities,
  UniversalMediaSource,
} from '../types';
import { createMediaError } from '../mediaErrors';

export class EmbedProvider extends BaseMediaProvider {
  public readonly id = 'EmbedProvider';
  public readonly sourceType: MediaSourceType = 'embed';

  public readonly capabilities: MediaCapabilities = {
    canPlay: true,
    canPause: true,
    canSeek: false,
    canSetVolume: true,
    canMute: true,
    canSetPlaybackRate: false,
    canSetQuality: false,
    canSelectAudioTrack: false,
    canSelectSubtitleTrack: false,
    canFullscreen: true,
    canPictureInPicture: false,
    supportsAdaptiveBitrate: false,
    canSynchronize: false,
  };

  private iframeEl: HTMLIFrameElement | null = null;

  public async initialize(
    container: HTMLElement,
    source: UniversalMediaSource,
    options?: { autoPlay?: boolean }
  ): Promise<void> {
    this._container = container;
    this._source = source;
    this.setError(null);

    const embedUrl = source.embedUrl || source.resolvedUrl;
    if (!embedUrl) {
      this.setError(createMediaError('UNSUPPORTED_SOURCE', 'Missing embed source URL.'));
      return;
    }

    container.innerHTML = '';
    const iframe = document.createElement('iframe');
    iframe.className = 'w-full h-full border-0';
    iframe.src = embedUrl;
    iframe.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
    iframe.allowFullscreen = true;

    // Standard web pages or generic embeds must be fully sandboxed using high-security permissions.
    if (source.embedProvider === 'generic' || !source.embedProvider) {
      iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation allow-forms allow-popups');
    }

    this.iframeEl = iframe;
    container.appendChild(iframe);

    this.updateState({
      isReady: true,
      isPlaying: Boolean(options?.autoPlay),
    });
    this.emit('ready');
  }

  public async play(): Promise<void> {
    this.updateState({ isPlaying: true });
    this.emit('play');
  }

  public pause(): void {
    this.updateState({ isPlaying: false });
    this.emit('pause');
  }

  public seek(timeInSeconds: number): void {
    console.warn('[EmbedProvider] seek is UNSUPPORTED_BY_PROVIDER');
  }

  public setVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(1, volume));
    this.updateState({ volume: clamped, isMuted: clamped === 0 });
    this.emit('volumeChange', { volume: clamped, isMuted: clamped === 0 });
  }

  public mute(): void {
    this.updateState({ isMuted: true });
    this.emit('volumeChange', { volume: this._state.volume, isMuted: true });
  }

  public unmute(): void {
    this.updateState({ isMuted: false });
    this.emit('volumeChange', { volume: this._state.volume, isMuted: false });
  }

  public setPlaybackRate(rate: number): void {
    console.warn('[EmbedProvider] setPlaybackRate is UNSUPPORTED_BY_PROVIDER');
  }

  public destroy(): void {
    if (this.iframeEl && this.iframeEl.parentElement) {
      this.iframeEl.parentElement.removeChild(this.iframeEl);
      this.iframeEl = null;
    }
    super.destroy();
  }
}
