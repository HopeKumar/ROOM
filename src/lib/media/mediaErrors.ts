import { NormalizedMediaErrorCode, MediaNormalizedError } from './types';

const ERROR_USER_MESSAGES: Record<NormalizedMediaErrorCode, string> = {
  UNSUPPORTED_SOURCE: 'This media source format or website is not supported for playback in ROOM.',
  PROVIDER_UNAVAILABLE: 'The media player service is currently unavailable. Please try again shortly.',
  NETWORK_ERROR: 'Network connection interrupted while streaming media. Retrying...',
  MEDIA_NOT_FOUND: 'The requested media could not be found or may have been deleted.',
  MEDIA_FORBIDDEN: 'Access denied: You do not have permission to play this media.',
  MEDIA_CODEC_UNSUPPORTED: 'Your browser does not support the audio or video format for this media.',
  DRM_REQUIRED: 'This stream requires digital rights management (DRM) which is not supported.',
  EMBED_NOT_ALLOWED: 'The owner of this media has disabled playback outside their platform.',
  PROVIDER_ERROR: 'The playback service encountered an internal error.',
  PLAYBACK_FAILED: 'Playback could not be started. Please check your connection or try another source.'
};

export function createMediaError(
  code: NormalizedMediaErrorCode,
  customUserMessage?: string,
  technicalDetails?: string,
  recoverable = false
): MediaNormalizedError {
  return {
    code,
    message: technicalDetails || code,
    userMessage: customUserMessage || ERROR_USER_MESSAGES[code] || 'Playback encountered an issue.',
    recoverable,
    details: technicalDetails ? sanitizeErrorDetails(technicalDetails) : undefined,
  };
}

/**
 * Sanitizes technical details to ensure NO Firebase ID tokens, sensitive query strings,
 * or server paths are exposed to the end user.
 */
function sanitizeErrorDetails(raw: string): string {
  return raw
    .replace(/Bearer\s+[A-Za-z0-9-_.]+/gi, 'Bearer [REDACTED]')
    .replace(/token=[A-Za-z0-9-_.]+/gi, 'token=[REDACTED]')
    .replace(/key=[A-Za-z0-9-_.]+/gi, 'key=[REDACTED]')
    .replace(/\/app\/applet\/[^\s]+/gi, '[Internal Path]');
}

/**
 * Normalizes HTML5 Media Element Errors
 */
export function normalizeHtml5Error(error: MediaError | null, srcUrl?: string): MediaNormalizedError {
  if (!error) {
    return createMediaError('PLAYBACK_FAILED', 'Failed to load video stream.');
  }

  switch (error.code) {
    case MediaError.MEDIA_ERR_ABORTED:
      return createMediaError('PLAYBACK_FAILED', 'Playback was aborted.', 'Media playback aborted by client', true);
    case MediaError.MEDIA_ERR_NETWORK:
      return createMediaError('NETWORK_ERROR', 'Network error encountered while loading video.', 'Network error', true);
    case MediaError.MEDIA_ERR_DECODE:
      return createMediaError('MEDIA_CODEC_UNSUPPORTED', 'Media decode error. The file may be corrupt or encoded in an unsupported codec.', 'Decode error');
    case MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED:
      return createMediaError('UNSUPPORTED_SOURCE', 'This media format is not supported by your browser.', 'Source not supported');
    default:
      return createMediaError('PLAYBACK_FAILED', 'An unexpected playback error occurred.', `Error code ${error.code}`);
  }
}

/**
 * Normalizes YouTube IFrame Player Error Codes
 */
export function normalizeYouTubeError(errorCode: number): MediaNormalizedError {
  switch (errorCode) {
    case 2:
      return createMediaError('UNSUPPORTED_SOURCE', 'Invalid YouTube video URL or parameters.');
    case 5:
      return createMediaError('PROVIDER_ERROR', 'YouTube HTML5 player error occurred.', 'HTML5 Player Error', true);
    case 100:
      return createMediaError('MEDIA_NOT_FOUND', 'This YouTube video was not found or has been removed.');
    case 101:
    case 150:
      return createMediaError('EMBED_NOT_ALLOWED', 'The owner of this YouTube video does not allow playback embedded in third-party rooms.');
    default:
      return createMediaError('PROVIDER_ERROR', `YouTube player error (${errorCode}).`, `YouTube error code ${errorCode}`);
  }
}
