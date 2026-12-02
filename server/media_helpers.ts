import crypto from 'crypto';

export interface ClaimProcessingJobParams {
  adminDb: any;
  authenticatedUid: string;
  mediaId: string;
  forceRetry?: boolean;
}

export interface ClaimProcessingJobResult {
  status: number;
  error?: string;
  jobId?: string;
  fields?: any;
  fileName?: string;
  storagePath?: string;
}

export interface FinalizeProcessingJobParams {
  adminDb: any;
  authenticatedUid: string;
  mediaId: string;
  jobId: string;
  readyData: {
    version?: number;
    sourceMimeType?: string;
    sourceSizeBytes?: number;
    durationSeconds?: number;
    width?: number;
    height?: number;
    audioPresence?: boolean;
    thumbnailUrl?: string;
    streaming?: {
      protocol?: 'hls' | string;
      manifestPath?: string;
      manifestUrl?: string;
      availableQualities?: string[];
    } | null;
  };
}

export interface FinalizeProcessingJobResult {
  status: number;
  error?: string;
  success?: boolean;
}

export interface FailProcessingJobParams {
  adminDb: any;
  authenticatedUid: string;
  mediaId: string;
  jobId: string;
  error: string;
}

export interface FailProcessingJobResult {
  status: number;
  error?: string;
  success?: boolean;
}

export interface DeleteMediaParams {
  adminDb: any;
  adminStorageBucket: any;
  authenticatedUid: string;
  mediaId: string;
}

export interface DeleteMediaResult {
  status: number;
  error?: string;
  success?: boolean;
}

/**
 * Validates and sanitizes the source storage path to prevent directory traversal
 */
export function validateAndDeriveSourcePath(
  authenticatedUid: string,
  mediaId: string,
  clientFileName?: string,
  clientStoragePath?: string
): { derivedPath: string; isValid: boolean; error?: string } {
  const rawFileName = clientFileName || 'source_media.mp4';
  const sanitizedFileName = rawFileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const derivedPath = `users/${authenticatedUid}/media/${mediaId}/source/${sanitizedFileName}`;
  const expectedSourcePrefix = `users/${authenticatedUid}/media/${mediaId}/source/`;

  const testPath = clientStoragePath || derivedPath;
  if (
    !testPath.startsWith(expectedSourcePrefix) ||
    testPath.includes('..') ||
    testPath.includes('/stream/') ||
    testPath.includes('/thumbnail/') ||
    sanitizedFileName.includes('..')
  ) {
    return { derivedPath, isValid: false, error: 'Invalid or forged storage path or filename traversal detected' };
  }

  return { derivedPath, isValid: true };
}

/**
 * Derives immutable job-specific HLS stream storage prefix
 */
export function deriveJobStreamPath(uid: string, mediaId: string, jobId: string, version: number = 1): string {
  return `users/${uid}/media/${mediaId}/stream/v${version}/${jobId}`;
}

/**
 * Derives immutable job-specific poster thumbnail storage path
 */
export function deriveJobThumbnailPath(uid: string, mediaId: string, jobId: string): string {
  return `users/${uid}/media/${mediaId}/thumbnail/${jobId}/thumbnail.jpg`;
}

/**
 * Atomically claims a media item for processing within a Firestore transaction.
 */
export async function claimProcessingJob(params: ClaimProcessingJobParams): Promise<ClaimProcessingJobResult> {
  const { adminDb, authenticatedUid, mediaId, forceRetry } = params;
  if (!adminDb || !authenticatedUid || !mediaId) {
    return { status: 400, error: 'Invalid parameters for claimProcessingJob' };
  }

  const mediaRef = adminDb.doc(`users/${authenticatedUid}/media/${mediaId}`);
  let claimSuccess = false;
  let claimError = '';
  let claimStatusCode = 500;
  let currentJobId = '';
  let fields: any = {};
  let fileName = '';
  let storagePath = '';

  try {
    await adminDb.runTransaction(async (transaction: any) => {
      const docSnap = await transaction.get(mediaRef);
      if (!docSnap.exists) {
        claimError = 'Media document not found';
        claimStatusCode = 404;
        return;
      }

      const data = docSnap.data() || {};
      if (data.ownerUid !== authenticatedUid) {
        claimError = 'Access denied: You do not own this media document';
        claimStatusCode = 403;
        return;
      }

      const currentStatus = data.processingStatus || data.status || 'uploading';
      const startedAtTime = data.processingStartedAt ? new Date(data.processingStartedAt).getTime() : 0;
      const nowMs = Date.now();

      if (currentStatus === 'processing' && !forceRetry) {
        claimError = 'Processing job is already active for this media item';
        claimStatusCode = 409;
        return;
      }

      if (currentStatus === 'processing' && forceRetry) {
        if (nowMs - startedAtTime < 30000) {
          claimError = 'Processing lock active. Cooldown in effect (30 seconds)';
          claimStatusCode = 409;
          return;
        }
      }

      if (currentStatus === 'ready' && !forceRetry) {
        claimError = 'Media is already processed and ready';
        claimStatusCode = 200;
        return;
      }

      const jobId = crypto.randomUUID();
      const rawFileName = data.fileName || 'source_media.mp4';
      const sanitizedFileName = rawFileName.replace(/[^a-zA-Z0-9._-]/g, '_');

      fileName = sanitizedFileName;
      storagePath = `users/${authenticatedUid}/media/${mediaId}/source/${sanitizedFileName}`;
      currentJobId = jobId;

      transaction.update(mediaRef, {
        status: 'processing',
        processingStatus: 'processing',
        processingJobId: jobId,
        processingStartedAt: new Date().toISOString(),
        processingError: null,
        updatedAt: new Date().toISOString(),
      });

      fields = data;
      claimSuccess = true;
    });
  } catch (txErr: any) {
    console.error('Atomic claim transaction failed:', txErr);
    return { status: 500, error: txErr.message || 'Atomic transaction claim failed' };
  }

  if (!claimSuccess) {
    return { status: claimStatusCode, error: claimError };
  }

  return {
    status: 200,
    jobId: currentJobId,
    fields,
    fileName,
    storagePath,
  };
}

/**
 * Atomically marks a media processing job as failed within a Firestore transaction.
 * Ensures that if document was deleted or claimed by a newer job, no state is mutated.
 */
export async function failProcessingJob(params: FailProcessingJobParams): Promise<FailProcessingJobResult> {
  const { adminDb, authenticatedUid, mediaId, jobId, error } = params;
  if (!adminDb || !authenticatedUid || !mediaId || !jobId) {
    return { status: 400, error: 'Invalid parameters for failProcessingJob' };
  }

  const mediaRef = adminDb.doc(`users/${authenticatedUid}/media/${mediaId}`);
  let resultStatus = 200;
  let resultError = '';

  try {
    await adminDb.runTransaction(async (transaction: any) => {
      const docSnap = await transaction.get(mediaRef);
      if (!docSnap.exists) {
        resultStatus = 404;
        resultError = `Media document ${mediaId} deleted prior to failure handling`;
        return;
      }

      const data = docSnap.data() || {};
      if (data.processingJobId !== jobId) {
        resultStatus = 409;
        resultError = `Stale job failure for ${mediaId}. Current job in doc: ${data.processingJobId}, failed job: ${jobId}.`;
        return;
      }

      if (data.processingStatus !== 'processing') {
        resultStatus = 409;
        resultError = `Processing status is no longer 'processing' for ${mediaId} (current: ${data.processingStatus}).`;
        return;
      }

      transaction.update(mediaRef, {
        status: 'failed',
        processingStatus: 'failed',
        processingError: error || 'Video processing failed',
        updatedAt: new Date().toISOString(),
      });
    });
  } catch (txErr: any) {
    console.error(`failProcessingJob transaction error for media ${mediaId}:`, txErr);
    return { status: 500, error: txErr.message || 'Failed to update failure state in Firestore' };
  }

  if (resultStatus !== 200) {
    return { status: resultStatus, error: resultError };
  }

  return { status: 200, success: true };
}

/**
 * Atomically finalizes a media processing job as READY within a Firestore transaction.
 * Verifies document existence, matching job ID, and processing status before writing ready metadata.
 */
export async function finalizeProcessingJob(params: FinalizeProcessingJobParams): Promise<FinalizeProcessingJobResult> {
  const { adminDb, authenticatedUid, mediaId, jobId, readyData } = params;
  if (!adminDb || !authenticatedUid || !mediaId || !jobId) {
    return { status: 400, error: 'Invalid parameters for finalizeProcessingJob' };
  }

  const mediaRef = adminDb.doc(`users/${authenticatedUid}/media/${mediaId}`);
  let finalizationStatus = 200;
  let finalizationError = '';
  const nowIso = new Date().toISOString();

  try {
    await adminDb.runTransaction(async (transaction: any) => {
      const docSnap = await transaction.get(mediaRef);
      if (!docSnap.exists) {
        finalizationStatus = 404;
        finalizationError = 'Media document was deleted during processing';
        return;
      }

      const data = docSnap.data() || {};
      if (data.processingJobId !== jobId) {
        finalizationStatus = 409;
        finalizationError = `Job ID mismatch. Expected ${jobId}, found ${data.processingJobId}. Another processing job has claimed this media item.`;
        return;
      }

      if (data.processingStatus !== 'processing') {
        finalizationStatus = 409;
        finalizationError = `Processing status mismatch. Expected 'processing', found '${data.processingStatus}'.`;
        return;
      }

      transaction.update(mediaRef, {
        status: 'ready',
        processingStatus: 'ready',
        processingVersion: readyData.version || 1,
        sourceMimeType: readyData.sourceMimeType || 'video/mp4',
        sourceSizeBytes: readyData.sourceSizeBytes || 0,
        durationSeconds: readyData.durationSeconds || 0,
        width: readyData.width || 0,
        height: readyData.height || 0,
        audioPresence: readyData.audioPresence !== undefined ? readyData.audioPresence : true,
        thumbnailUrl: readyData.thumbnailUrl || '',
        streaming: readyData.streaming ? {
          protocol: readyData.streaming.protocol || 'hls',
          manifestPath: readyData.streaming.manifestPath || '',
          manifestUrl: readyData.streaming.manifestUrl || '',
          availableQualities: readyData.streaming.availableQualities || [],
        } : null,
        processingCompletedAt: nowIso,
        processingError: null,
        updatedAt: nowIso,
      });
    });
  } catch (adminDbErr: any) {
    console.error('Finalization transaction error:', adminDbErr);
    return { status: 500, error: adminDbErr.message || 'Finalization transaction failed' };
  }

  if (finalizationStatus !== 200) {
    return { status: finalizationStatus, error: finalizationError };
  }

  return { status: 200, success: true };
}

/**
 * Server-authoritative media deletion:
 * 1. Verifies ownership
 * 2. Purges entire storage directory tree
 * 3. Deletes Firestore document only if Storage cleanup succeeded
 */
export async function deleteMediaAndAssets(params: DeleteMediaParams): Promise<DeleteMediaResult> {
  const { adminDb, adminStorageBucket, authenticatedUid, mediaId } = params;
  if (!adminDb || !adminStorageBucket || !authenticatedUid || !mediaId) {
    return { status: 400, error: 'Valid adminDb, adminStorageBucket, authenticatedUid, and mediaId are required' };
  }

  const docRef = adminDb.doc(`users/${authenticatedUid}/media/${mediaId}`);
  const snap = await docRef.get();
  if (!snap.exists) {
    return { status: 404, error: 'Media document not found' };
  }
  if (snap.data()?.ownerUid !== authenticatedUid) {
    return { status: 403, error: 'Access denied: You do not own this media document' };
  }

  // 1. Storage cleanup
  const prefix = `users/${authenticatedUid}/media/${mediaId}/`;
  try {
    await adminStorageBucket.deleteFiles({ prefix });
  } catch (sErr: any) {
    console.error(`Storage asset tree cleanup error for ${prefix}:`, sErr);
    return {
      status: 500,
      error: 'Storage deletion failed. Firestore metadata preserved for cleanup retry.',
    };
  }

  // 2. Firestore metadata cleanup only if Storage deletion succeeded
  await docRef.delete();
  return { status: 200, success: true };
}
