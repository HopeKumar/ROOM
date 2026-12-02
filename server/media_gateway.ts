import path from 'path';

export interface MediaAccessAuthorization {
  authorized: boolean;
  status: number;
  error?: string;
  accessMode?: 'library' | 'room';
  mediaDoc?: any;
  ownerUid?: string;
  processingJobId?: string;
  processingVersion?: number;
}

export interface AuthorizeMediaAccessParams {
  adminDb: any;
  authenticatedUid: string;
  mediaId: string;
  roomIdHint?: string;
  accessMode?: 'library' | 'room';
}

/**
 * Authorizes a user's request to access a private media asset (HLS stream or poster thumbnail).
 * 
 * Enforces authoritative access contexts:
 * 1. LIBRARY ACCESS: When no roomIdHint is supplied. Evaluates personal ownership in users/{authenticatedUid}/media/{mediaId}.
 * 2. ROOM ACCESS: When roomIdHint is supplied. Strictly enforces room playback context:
 *    - Room must exist
 *    - Room activeMediaId must match requested mediaId (room.activeMediaId === mediaId)
 *    - User must be authorized for the room (owner, public room, or active member)
 *    - Explicit active media share record in rooms/{roomId}/mediaShares/{mediaId}
 *    - Authoritative canonical media binding in users/{share.ownerUid}/media/{mediaId}
 *    - Media must be ready and have a valid processingJobId
 *    - NO silent fallback to library ownership bypass!
 */
export async function authorizeMediaAccess(params: AuthorizeMediaAccessParams): Promise<MediaAccessAuthorization> {
  const { adminDb, authenticatedUid, mediaId, roomIdHint } = params;

  if (!adminDb || !authenticatedUid || !mediaId) {
    return { authorized: false, status: 400, error: 'Missing required authorization parameters' };
  }

  // Format validation for media ID
  if (!/^[a-zA-Z0-9_\-]+$/.test(mediaId)) {
    return { authorized: false, status: 400, error: 'Invalid media ID format' };
  }

  // Explicit access mode determination:
  // If roomIdHint is supplied, the request MUST be evaluated strictly as ROOM ACCESS.
  // Personal library ownership bypass is forbidden when requesting in a room context.
  const accessMode: 'library' | 'room' = roomIdHint ? 'room' : (params.accessMode || 'library');

  try {
    if (accessMode === 'room') {
      // -------------------------------------------------------------
      // EXPLICIT ROOM ACCESS CONTEXT
      // -------------------------------------------------------------
      if (!roomIdHint || !/^[a-zA-Z0-9_\-]+$/.test(roomIdHint)) {
        return { authorized: false, status: 400, error: 'Invalid roomId format' };
      }

      const roomRef = adminDb.doc(`rooms/${roomIdHint}`);
      const roomSnap = await roomRef.get();

      if (!roomSnap.exists) {
        return { authorized: false, status: 404, error: 'Referenced room not found' };
      }

      const roomData = roomSnap.data() || {};

      // 1. ENFORCE ACTIVE MEDIA: The room's activeMediaId must strictly match the requested mediaId
      if (!roomData.activeMediaId || roomData.activeMediaId !== mediaId) {
        return {
          authorized: false,
          status: 403,
          error: 'Access denied',
        };
      }

      // 2. Verify User is authorized for this room according to visibility policy
      // Public room: allows authenticated public participants
      // Private room: requires room owner (or host) OR active room member
      const isRoomOwner = roomData.ownerId === authenticatedUid || roomData.hostId === authenticatedUid;
      const isPublicRoom = roomData.visibility === 'public' || !roomData.visibility;
      let isMember = false;

      if (!isRoomOwner && !isPublicRoom) {
        const memberRef = adminDb.doc(`rooms/${roomIdHint}/members/${authenticatedUid}`);
        const memberSnap = await memberRef.get();
        isMember = memberSnap.exists;
      }

      if (!isRoomOwner && !isPublicRoom && !isMember) {
        return {
          authorized: false,
          status: 403,
          error: 'Access denied',
        };
      }

      // 3. Verify Explicit Media Share in rooms/{roomId}/mediaShares/{mediaId}
      const mediaShareRef = adminDb.doc(`rooms/${roomIdHint}/mediaShares/${mediaId}`);
      const mediaShareSnap = await mediaShareRef.get();

      if (!mediaShareSnap.exists) {
        return {
          authorized: false,
          status: 403,
          error: 'Access denied',
        };
      }

      const shareData = mediaShareSnap.data() || {};
      if (shareData.active === false || shareData.active === undefined) {
        return {
          authorized: false,
          status: 403,
          error: 'Access denied',
        };
      }

      const mediaOwnerUid = shareData.ownerUid;
      if (!mediaOwnerUid || !/^[a-zA-Z0-9_\-]+$/.test(mediaOwnerUid)) {
        return {
          authorized: false,
          status: 403,
          error: 'Access denied',
        };
      }

      // 4. Resolve Canonical Media Document authoritatively from owner UID in mediaShare record
      const targetMediaRef = adminDb.doc(`users/${mediaOwnerUid}/media/${mediaId}`);
      const targetSnap = await targetMediaRef.get();

      if (!targetSnap.exists) {
        return {
          authorized: false,
          status: 403,
          error: 'Access denied',
        };
      }

      const mediaData = targetSnap.data() || {};

      // 5. Strictly verify canonical ownerUid binding in the media document itself
      if (mediaData.ownerUid !== mediaOwnerUid) {
        return {
          authorized: false,
          status: 403,
          error: 'Access denied',
        };
      }

      // 6. Strictly verify canonical media ID matches
      if (mediaData.id && mediaData.id !== mediaId) {
        return {
          authorized: false,
          status: 403,
          error: 'Access denied',
        };
      }

      // 7. Verify media processing status is 'ready'
      const status = mediaData.processingStatus || mediaData.status;
      if (status !== 'ready') {
        return {
          authorized: false,
          status: 403,
          error: 'Media asset is not ready for delivery',
        };
      }

      // 8. Verify authoritative processingJobId
      const processingJobId = mediaData.processingJobId;
      if (!processingJobId || !/^[a-zA-Z0-9_\-]+$/.test(processingJobId)) {
        return {
          authorized: false,
          status: 403,
          error: 'Access denied',
        };
      }

      return {
        authorized: true,
        status: 200,
        accessMode: 'room',
        mediaDoc: mediaData,
        ownerUid: mediaOwnerUid,
        processingJobId,
        processingVersion: mediaData.processingVersion || 1,
      };
    }

    // -------------------------------------------------------------
    // EXPLICIT LIBRARY / PERSONAL ACCESS CONTEXT (NO roomIdHint)
    // -------------------------------------------------------------
    const ownerDocRef = adminDb.doc(`users/${authenticatedUid}/media/${mediaId}`);
    const ownerDocSnap = await ownerDocRef.get();

    if (!ownerDocSnap.exists) {
      return {
        authorized: false,
        status: 403,
        error: 'Access denied',
      };
    }

    const data = ownerDocSnap.data() || {};
    if (data.ownerUid !== authenticatedUid) {
      return {
        authorized: false,
        status: 403,
        error: 'Access denied',
      };
    }

    if (data.id && data.id !== mediaId) {
      return {
        authorized: false,
        status: 403,
        error: 'Access denied',
      };
    }

    const status = data.processingStatus || data.status;
    if (status !== 'ready') {
      return {
        authorized: false,
        status: 400,
        error: `Media asset is not ready for delivery (current status: ${status || 'unknown'})`,
      };
    }

    const processingJobId = data.processingJobId;
    if (!processingJobId || !/^[a-zA-Z0-9_\-]+$/.test(processingJobId)) {
      return {
        authorized: false,
        status: 400,
        error: 'Media asset metadata lacks authoritative processingJobId',
      };
    }

    return {
      authorized: true,
      status: 200,
      accessMode: 'library',
      mediaDoc: data,
      ownerUid: authenticatedUid,
      processingJobId,
      processingVersion: data.processingVersion || 1,
    };
  } catch (err: any) {
    console.error('Error during media access authorization:', err);
    return {
      authorized: false,
      status: 500,
      error: 'Internal error checking media access authorization',
    };
  }
}

/**
 * Sanitizes and validates the requested relative HLS asset path to prevent directory traversal
 */
export function sanitizeHlsAssetPath(rawAssetPath: string): { isValid: boolean; sanitizedPath?: string; error?: string } {
  if (!rawAssetPath || typeof rawAssetPath !== 'string') {
    return { isValid: false, error: 'Asset path is required' };
  }

  // Reject control characters or null bytes
  if (/[\x00-\x1f\x7f]/.test(rawAssetPath)) {
    return { isValid: false, error: 'Invalid characters in asset path' };
  }

  // Try decoding to check for hidden encoded attacks like %2e%2e or %2f
  let decoded = rawAssetPath;
  try {
    decoded = decodeURIComponent(rawAssetPath);
  } catch {
    return { isValid: false, error: 'Malformed asset path encoding' };
  }

  // Check both raw and decoded for traversal patterns
  if (
    decoded.includes('..') ||
    decoded.includes('\\') ||
    rawAssetPath.includes('..') ||
    rawAssetPath.includes('\\')
  ) {
    return { isValid: false, error: 'Invalid or forged HLS asset path' };
  }

  // Trim leading/trailing slashes
  const cleanPath = decoded.replace(/^\/+|\/+$/g, '');

  // Guard against directory traversal or illegal characters
  if (!/^[a-zA-Z0-9_\-\.\/]+$/.test(cleanPath)) {
    return { isValid: false, error: 'Invalid or forged HLS asset path' };
  }

  // Split and validate segments
  const segments = cleanPath.split('/');
  if (segments.length === 0 || segments.length > 3) {
    return { isValid: false, error: 'Invalid asset path depth' };
  }

  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || !/^[a-zA-Z0-9_\-\.]+$/.test(seg)) {
      return { isValid: false, error: 'Invalid path segment' };
    }
  }

  // Validate allowed extensions
  const allowedExtensions = ['.m3u8', '.ts', '.vtt', '.aac', '.mp4', '.jpg', '.jpeg'];
  const ext = path.extname(cleanPath).toLowerCase();
  if (!allowedExtensions.includes(ext)) {
    return { isValid: false, error: `Disallowed HLS asset file extension: ${ext}` };
  }

  return { isValid: true, sanitizedPath: cleanPath };
}

/**
 * Derives the immutable Storage path for an HLS asset using authoritative Firestore metadata
 */
export function resolveHlsStoragePath(
  ownerUid: string,
  mediaId: string,
  processingJobId: string,
  processingVersion: number = 1,
  sanitizedAssetPath: string
): string {
  return `users/${ownerUid}/media/${mediaId}/stream/v${processingVersion}/${processingJobId}/${sanitizedAssetPath}`;
}

/**
 * Derives the immutable Storage path for a poster thumbnail using authoritative Firestore metadata
 */
export function resolveThumbnailStoragePath(
  ownerUid: string,
  mediaId: string,
  processingJobId: string
): string {
  return `users/${ownerUid}/media/${mediaId}/thumbnail/${processingJobId}/thumbnail.jpg`;
}

/**
 * Maps asset file extensions to standard MIME types
 */
export function getMimeTypeForAsset(assetPath: string): string {
  const ext = path.extname(assetPath).toLowerCase();
  switch (ext) {
    case '.m3u8':
      return 'application/vnd.apple.mpegurl';
    case '.ts':
      return 'video/MP2T';
    case '.vtt':
      return 'text/vtt';
    case '.aac':
      return 'audio/aac';
    case '.mp4':
      return 'video/mp4';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.png':
      return 'image/png';
    default:
      return 'application/octet-stream';
  }
}
