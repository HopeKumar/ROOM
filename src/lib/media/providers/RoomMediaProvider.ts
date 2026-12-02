import { HLSProvider } from './HLSProvider';
import {
  MediaSourceType,
  MediaCapabilities,
  UniversalMediaSource,
} from '../types';

export class RoomMediaProvider extends HLSProvider {
  public override readonly id = 'RoomMediaProvider';
  public override readonly sourceType: MediaSourceType = 'room-media';

  // Room media retains full HLS/direct capabilities
  public override readonly capabilities: MediaCapabilities = {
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

  private _mediaId?: string;
  private _ownerUid?: string;
  private _processingJobId?: string;
  private _processingVersion?: number;
  private _processingStatus?: string;

  public get mediaId(): string | undefined {
    return this._mediaId;
  }

  public get ownerUid(): string | undefined {
    return this._ownerUid;
  }

  public get processingJobId(): string | undefined {
    return this._processingJobId;
  }

  public get processingVersion(): number | undefined {
    return this._processingVersion;
  }

  public get processingStatus(): string | undefined {
    return this._processingStatus;
  }

  public override async initialize(
    container: HTMLElement,
    source: UniversalMediaSource,
    options?: { autoPlay?: boolean; initialTime?: number; authToken?: string; roomId?: string }
  ): Promise<void> {
    this._mediaId = source.mediaId;
    this._ownerUid = source.ownerUid;
    this._processingJobId = source.processingJobId;
    this._processingVersion = source.processingVersion;
    this._processingStatus = source.processingStatus;

    // Build gateway URL if raw mediaId is provided without full URL
    let resolvedUrl = source.resolvedUrl;
    if (this._mediaId && (!resolvedUrl || resolvedUrl.startsWith('custom-stream-') || resolvedUrl.startsWith('media-') || !resolvedUrl.startsWith('/api/media/hls/'))) {
      resolvedUrl = `/api/media/hls/${this._mediaId}/master.m3u8`;
    }

    // Propagate roomId query parameter if provided
    if (options?.roomId && resolvedUrl.startsWith('/api/media/') && !resolvedUrl.includes('roomId=')) {
      resolvedUrl = `${resolvedUrl}${resolvedUrl.includes('?') ? '&' : '?'}roomId=${encodeURIComponent(options.roomId)}`;
    }

    const modifiedSource: UniversalMediaSource = {
      ...source,
      resolvedUrl,
    };

    await super.initialize(container, modifiedSource, options);
  }
}
