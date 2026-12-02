import { UniversalMediaSource, MediaSourceType } from './types';
import { MediaItem } from '../../types';

export type MediaValidationType = 'direct' | 'hls' | 'youtube' | 'unsupported';

export interface MediaSourceValidationResult {
  type: MediaValidationType;
  url: string;
  reason?: string;
  youtubeVideoId?: string;
  youtubeStartTime?: number;
}

// Regex patterns for YouTube URL matching
const YOUTUBE_PATTERNS = [
  // youtube.com/watch?v=ID or m.youtube.com/watch?v=ID
  /(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\/watch\?(?:.*&)?v=([a-zA-Z0-9_-]{11})/i,
  // youtu.be/ID
  /(?:https?:\/\/)?youtu\.be\/([a-zA-Z0-9_-]{11})/i,
  // youtube.com/shorts/ID
  /(?:https?:\/\/)?(?:www\.)?youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/i,
  // youtube.com/embed/ID or youtube-nocookie.com/embed/ID
  /(?:https?:\/\/)?(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/([a-zA-Z0-9_-]{11})/i,
  // youtube.com/v/ID
  /(?:https?:\/\/)?(?:www\.)?youtube\.com\/v\/([a-zA-Z0-9_-]{11})/i,
  // youtube.com/live/ID
  /(?:https?:\/\/)?(?:www\.)?youtube\.com\/live\/([a-zA-Z0-9_-]{11})/i,
];

// Direct video & audio extensions
const DIRECT_MEDIA_EXTENSIONS = ['.mp4', '.webm', '.ogg', '.ogv', '.mov', '.m4v', '.mkv', '.mp3', '.wav', '.aac', '.m4a'];

// Direct HLS extensions
const HLS_EXTENSIONS = ['.m3u8'];

// Embed providers (secondary supported services)
const VIMEO_PATTERN = /(?:https?:\/\/)?(?:www\.|player\.)?vimeo\.com\/(?:channels\/(?:\w+\/)?|groups\/([^\/]*)\/videos\/|video\/|)(\d+)(?:[^\d].*)?/i;
const TWITCH_CHANNEL_PATTERN = /(?:https?:\/\/)?(?:www\.)?twitch\.tv\/([a-zA-Z0-9_]{3,25})$/i;
const TWITCH_CLIP_PATTERN = /(?:https?:\/\/)?clips\.twitch\.tv\/([a-zA-Z0-9_-]+)/i;
const DAILYMOTION_PATTERN = /(?:https?:\/\/)?(?:www\.)?dailymotion\.com\/video\/([a-zA-Z0-9]+)/i;

/**
 * Parses timestamp from URL parameters (e.g. t=120, t=1m30s)
 */
export function parseTimestampFromUrl(url: string): number | undefined {
  try {
    const urlObj = new URL(url.startsWith('http') ? url : `https://${url}`);
    const t = urlObj.searchParams.get('t') || urlObj.searchParams.get('start');
    if (!t) return undefined;

    // Numeric seconds
    if (/^\d+$/.test(t)) {
      return parseInt(t, 10);
    }

    // Format like 1h2m3s, 2m30s, 90s
    let totalSeconds = 0;
    const hours = t.match(/(\d+)h/i);
    const minutes = t.match(/(\d+)m/i);
    const seconds = t.match(/(\d+)s/i);

    if (hours) totalSeconds += parseInt(hours[1], 10) * 3600;
    if (minutes) totalSeconds += parseInt(minutes[1], 10) * 60;
    if (seconds) totalSeconds += parseInt(seconds[1], 10);

    return totalSeconds > 0 ? totalSeconds : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Extracts YouTube Video ID from any valid YouTube URL
 */
export function extractYouTubeVideoId(url: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();

  for (const pattern of YOUTUBE_PATTERNS) {
    const match = trimmed.match(pattern);
    if (match && match[1] && match[1].length === 11) {
      return match[1];
    }
  }

  return null;
}

/**
 * Validates and categorizes a raw media URL.
 * Strictly enforces HTTP/HTTPS protocols and categorizes into direct, hls, youtube, or unsupported.
 * Rejects unsafe protocols (javascript:, data:, blob:, file:, etc.) and unsupported web pages.
 */
export function validateMediaSource(url: string): MediaSourceValidationResult {
  if (!url || typeof url !== 'string') {
    return {
      type: 'unsupported',
      url: '',
      reason: 'Empty URL provided.',
    };
  }

  const trimmed = url.trim();
  if (!trimmed) {
    return {
      type: 'unsupported',
      url: '',
      reason: 'Empty URL provided.',
    };
  }

  // Parse URL safely
  let urlObj: URL;
  try {
    urlObj = new URL(trimmed);
  } catch {
    return {
      type: 'unsupported',
      url: trimmed,
      reason: 'Invalid URL format.',
    };
  }

  // Strictly enforce HTTP and HTTPS protocols
  if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') {
    return {
      type: 'unsupported',
      url: trimmed,
      reason: `Only HTTP and HTTPS protocols are allowed. Rejected protocol: ${urlObj.protocol}`,
    };
  }

  const hostname = urlObj.hostname.toLowerCase();
  const pathname = urlObj.pathname.toLowerCase();

  // Check for specific DRM or authenticated platform domains
  if (hostname.includes('netflix.com')) {
    return {
      type: 'unsupported',
      url: trimmed,
      reason: 'Netflix requires DRM protection and personal user authentication which cannot be streamed directly in ROOM.',
    };
  }

  if (hostname.includes('spotify.com')) {
    return {
      type: 'unsupported',
      url: trimmed,
      reason: 'Spotify tracks can be played using the integrated Spotify & SoundCloud widget in the top room bar.',
    };
  }

  if (hostname.includes('disneyplus.com') || hostname.includes('disney.com')) {
    return {
      type: 'unsupported',
      url: trimmed,
      reason: 'Disney+ requires DRM protected streaming which is not supported in ROOM.',
    };
  }

  if (hostname.includes('hulu.com')) {
    return {
      type: 'unsupported',
      url: trimmed,
      reason: 'Hulu requires DRM protected streaming which is not supported in ROOM.',
    };
  }

  if (hostname.includes('primevideo.com') || (hostname.includes('amazon.') && pathname.includes('/video'))) {
    return {
      type: 'unsupported',
      url: trimmed,
      reason: 'Amazon Prime Video requires DRM protected streaming which is not supported in ROOM.',
    };
  }

  // Check for YouTube URLs
  const youtubeId = extractYouTubeVideoId(trimmed);
  const isYouTubeHost = (
    hostname === 'youtube.com' ||
    hostname.endsWith('.youtube.com') ||
    hostname === 'youtu.be' ||
    hostname === 'youtube-nocookie.com' ||
    hostname.endsWith('.youtube-nocookie.com')
  );

  if (youtubeId && isYouTubeHost) {
    const startTime = parseTimestampFromUrl(trimmed);
    return {
      type: 'youtube',
      url: trimmed,
      youtubeVideoId: youtubeId,
      youtubeStartTime: startTime,
    };
  }

  // Check for HLS streams (.m3u8)
  if (pathname.endsWith('.m3u8') || pathname.includes('.m3u8')) {
    return {
      type: 'hls',
      url: trimmed,
    };
  }

  // Check for Direct Media video/audio files
  const isDirect = DIRECT_MEDIA_EXTENSIONS.some(ext => pathname.endsWith(ext) || pathname.includes(ext));
  if (isDirect) {
    return {
      type: 'direct',
      url: trimmed,
    };
  }

  return {
    type: 'unsupported',
    url: trimmed,
    reason: "This URL isn't supported by ROOM. Please provide a direct video URL (.mp4, .webm, .mkv, .mov), an HLS stream (.m3u8), or a valid YouTube link.",
  };
}

/**
 * Universal Source Detection & Resolution Function
 * Inspects a URL, string, or existing MediaItem and accurately classifies it into
 * room-media, hls, youtube, direct, embed, or unsupported.
 */
export function detectMediaSource(input: string | MediaItem | Partial<MediaItem>): UniversalMediaSource {
  if (!input) {
    return {
      type: 'unsupported',
      rawUrl: '',
      resolvedUrl: '',
      isPlayable: false,
      unsupportedReason: 'Empty media source provided.',
    };
  }

  // Handle MediaItem object or raw string
  let url = '';
  let title: string | undefined;
  let description: string | undefined;
  let thumbnail: string | undefined;
  let duration: string | number | undefined;
  let category: 'Movie' | 'Show' | 'Music' | 'Game Stream' | string | undefined;
  let mediaId: string | undefined;
  let ownerUid: string | undefined;
  let storagePath: string | undefined;
  let streamingProtocol: string | undefined;
  let processingStatus: any;

  if (typeof input === 'string') {
    url = input.trim();
  } else {
    url = (input.videoUrl || input.manifestUrl || '').trim();
    title = input.title;
    description = input.description;
    thumbnail = input.thumbnail;
    duration = input.duration;
    category = input.category;
    mediaId = input.id;
    storagePath = input.storagePath;
    streamingProtocol = input.streamingProtocol;
    processingStatus = input.processingStatus;
    ownerUid = input.addedByUid;
  }

  if (!url && !mediaId) {
    return {
      type: 'unsupported',
      rawUrl: '',
      resolvedUrl: '',
      isPlayable: false,
      unsupportedReason: 'Missing media URL or identifier.',
    };
  }

  // 1. Check for ROOM Private Media (Uploaded file via ROOM processing pipeline)
  const isRoomPrivateMedia = Boolean(
    storagePath ||
    url.includes('/api/media/hls/') ||
    url.includes('/api/media/thumbnail/') ||
    (typeof input === 'object' && (input.sourceType === 'uploaded' || (input as any).isPrivateRoomMedia))
  );

  if (isRoomPrivateMedia) {
    const isHls = streamingProtocol === 'hls' || url.includes('.m3u8') || url.includes('/api/media/hls/');
    return {
      type: 'room-media',
      rawUrl: url,
      resolvedUrl: url,
      title: title || 'ROOM Media',
      description,
      thumbnailUrl: thumbnail,
      duration,
      category: category || '',
      mediaId,
      ownerUid,
      storagePath,
      processingStatus: processingStatus || 'ready',
      isPlayable: true,
      metadata: {
        isHls,
        protocol: isHls ? 'hls' : 'direct',
      },
    };
  }

  // 2. Validate via authoritative validateMediaSource
  const validation = validateMediaSource(url);
  if (validation.type === 'youtube' && validation.youtubeVideoId) {
    const resolvedUrl = `https://www.youtube.com/watch?v=${validation.youtubeVideoId}`;
    const defaultThumb = `https://img.youtube.com/vi/${validation.youtubeVideoId}/hqdefault.jpg`;

    return {
      type: 'youtube',
      rawUrl: url,
      resolvedUrl,
      youtubeVideoId: validation.youtubeVideoId,
      youtubeStartTime: validation.youtubeStartTime,
      title: title || `YouTube (${validation.youtubeVideoId})`,
      description,
      thumbnailUrl: thumbnail || defaultThumb,
      duration,
      category: category || '',
      isPlayable: true,
    };
  }

  if (validation.type === 'hls') {
    return {
      type: 'hls',
      rawUrl: url,
      resolvedUrl: url,
      title: title || 'HLS Live Stream',
      description,
      thumbnailUrl: thumbnail,
      duration,
      category: category || '',
      isPlayable: true,
      metadata: {
        protocol: 'hls',
      },
    };
  }

  if (validation.type === 'direct') {
    return {
      type: 'direct',
      rawUrl: url,
      resolvedUrl: url,
      title: title || 'Direct Media Stream',
      description,
      thumbnailUrl: thumbnail,
      duration,
      category: category || '',
      isPlayable: true,
      metadata: {
        protocol: 'direct',
      },
    };
  }

  // 3. Fallback check for Embed Providers (Vimeo, Twitch, Dailymotion)
  const vimeoMatch = url.match(VIMEO_PATTERN);
  if (vimeoMatch && vimeoMatch[2]) {
    const vimeoId = vimeoMatch[2];
    return {
      type: 'embed',
      rawUrl: url,
      resolvedUrl: `https://player.vimeo.com/video/${vimeoId}`,
      embedProvider: 'vimeo',
      embedUrl: `https://player.vimeo.com/video/${vimeoId}?autoplay=1&title=0&byline=0`,
      title: title || `Vimeo Video (${vimeoId})`,
      thumbnailUrl: thumbnail,
      category: category || '',
      isPlayable: true,
    };
  }

  const twitchClipMatch = url.match(TWITCH_CLIP_PATTERN);
  if (twitchClipMatch && twitchClipMatch[1]) {
    const clipSlug = twitchClipMatch[1];
    return {
      type: 'embed',
      rawUrl: url,
      resolvedUrl: url,
      embedProvider: 'twitch',
      embedUrl: `https://clips.twitch.tv/embed?clip=${clipSlug}&parent=${typeof window !== 'undefined' ? window.location.hostname : 'localhost'}`,
      title: title || `Twitch Clip (${clipSlug})`,
      category: category || '',
      isPlayable: true,
    };
  }

  const twitchChannelMatch = url.match(TWITCH_CHANNEL_PATTERN);
  if (twitchChannelMatch && twitchChannelMatch[1]) {
    const channel = twitchChannelMatch[1];
    return {
      type: 'embed',
      rawUrl: url,
      resolvedUrl: url,
      embedProvider: 'twitch',
      embedUrl: `https://player.twitch.tv/?channel=${channel}&parent=${typeof window !== 'undefined' ? window.location.hostname : 'localhost'}`,
      title: title || `Twitch Channel (${channel})`,
      category: category || '',
      isPlayable: true,
    };
  }

  const dailymotionMatch = url.match(DAILYMOTION_PATTERN);
  if (dailymotionMatch && dailymotionMatch[1]) {
    const dmId = dailymotionMatch[1];
    return {
      type: 'embed',
      rawUrl: url,
      resolvedUrl: `https://www.dailymotion.com/embed/video/${dmId}`,
      embedProvider: 'dailymotion',
      embedUrl: `https://www.dailymotion.com/embed/video/${dmId}?autoplay=1`,
      title: title || `Dailymotion (${dmId})`,
      category: category || '',
      isPlayable: true,
    };
  }

  return {
    type: 'unsupported',
    rawUrl: url,
    resolvedUrl: url,
    isPlayable: false,
    unsupportedReason: validation.reason || "This URL isn't supported by ROOM.",
    title: title || 'Unsupported Web Link',
  };
}
