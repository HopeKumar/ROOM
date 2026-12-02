import { MediaProcessingStatus } from '../../types';

export type MediaSourceType = 'room-media' | 'direct' | 'hls' | 'youtube' | 'embed' | 'unsupported';

export type NormalizedMediaErrorCode =
  | 'UNSUPPORTED_SOURCE'
  | 'PROVIDER_UNAVAILABLE'
  | 'NETWORK_ERROR'
  | 'MEDIA_NOT_FOUND'
  | 'MEDIA_FORBIDDEN'
  | 'MEDIA_CODEC_UNSUPPORTED'
  | 'DRM_REQUIRED'
  | 'EMBED_NOT_ALLOWED'
  | 'PROVIDER_ERROR'
  | 'PLAYBACK_FAILED';

export interface MediaNormalizedError {
  code: NormalizedMediaErrorCode;
  message: string;
  userMessage: string;
  recoverable: boolean;
  details?: string;
}

export interface MediaCapabilities {
  canPlay: boolean;
  canPause: boolean;
  canSeek: boolean;
  canSetVolume: boolean;
  canMute: boolean;
  canSetPlaybackRate: boolean;
  canSetQuality: boolean;
  canSelectAudioTrack: boolean;
  canSelectSubtitleTrack: boolean;
  canFullscreen: boolean;
  canPictureInPicture: boolean;
  supportsAdaptiveBitrate: boolean;
  canSynchronize: boolean;
}

export interface MediaQualityLevel {
  id: string | number;
  name: string;
  height?: number;
  width?: number;
  bitrate?: number;
  isAuto?: boolean;
}

export interface MediaAudioTrack {
  id: string | number;
  name: string;
  language?: string;
  isDefault?: boolean;
}

export interface MediaSubtitleTrack {
  id: string | number;
  name: string;
  language?: string;
  kind?: 'subtitles' | 'captions';
  isDefault?: boolean;
}

export interface UniversalMediaSource {
  type: MediaSourceType;
  rawUrl: string;
  resolvedUrl: string;
  title?: string;
  description?: string;
  thumbnailUrl?: string;
  duration?: string | number;
  category?: 'Movie' | 'Show' | 'Music' | 'Game Stream' | string;
  
  // YouTube specific
  youtubeVideoId?: string;
  youtubeStartTime?: number;

  // ROOM Private Media specific
  mediaId?: string;
  ownerUid?: string;
  processingJobId?: string;
  processingVersion?: number;
  processingStatus?: MediaProcessingStatus;
  storagePath?: string;

  // Embed specific
  embedProvider?: 'vimeo' | 'twitch' | 'dailymotion' | 'generic';
  embedUrl?: string;

  // Resolution status
  isPlayable: boolean;
  unsupportedReason?: string;
  metadata?: Record<string, any>;
}

export interface MediaPlaybackState {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number; // 0 to 1
  isMuted: boolean;
  playbackRate: number;
  isBuffering: boolean;
  isReady: boolean;
  currentQuality: string | number;
  currentAudioTrack?: string | number;
  currentSubtitleTrack?: string | number | null;
  error: MediaNormalizedError | null;
}

export type MediaEventType =
  | 'stateChange'
  | 'timeUpdate'
  | 'durationChange'
  | 'play'
  | 'pause'
  | 'seeking'
  | 'seeked'
  | 'buffering'
  | 'ready'
  | 'ended'
  | 'error'
  | 'qualitiesChange'
  | 'audioTracksChange'
  | 'subtitleTracksChange'
  | 'rateChange'
  | 'volumeChange';

export type MediaEventListener<T = any> = (payload: T) => void;

export interface UnifiedMediaProvider {
  readonly id: string;
  readonly sourceType: MediaSourceType;
  readonly capabilities: MediaCapabilities;
  readonly state: MediaPlaybackState;

  // Lifecycle
  initialize(container: HTMLElement, source: UniversalMediaSource, options?: { autoPlay?: boolean; initialTime?: number; authToken?: string; roomId?: string }): Promise<void>;
  destroy(): void;

  // Playback controls
  play(): Promise<void>;
  pause(): void;
  seek(timeInSeconds: number): void;
  setVolume(volume: number): void; // 0.0 to 1.0
  mute(): void;
  unmute(): void;
  setPlaybackRate(rate: number): void;

  // Quality & Tracks
  setQuality(qualityId: string | number): void;
  getAvailableQualities(): MediaQualityLevel[];
  setAudioTrack(trackId: string | number): void;
  getAudioTracks(): MediaAudioTrack[];
  setSubtitleTrack(trackId: string | number | null): void;
  getSubtitleTracks(): MediaSubtitleTrack[];

  // Display
  enterFullscreen(): Promise<void>;
  exitFullscreen(): Promise<void>;
  enterPictureInPicture(): Promise<void>;
  exitPictureInPicture(): Promise<void>;

  // Event Subscription
  on(event: MediaEventType, listener: MediaEventListener): () => void;
  off(event: MediaEventType, listener: MediaEventListener): void;

  // Token management
  updateAuthToken?(token: string | null): void;

  // Recovery
  retry(): Promise<void>;
}
