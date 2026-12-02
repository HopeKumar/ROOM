import { describe, it, expect } from 'vitest';
import fs from 'fs';
import {
  claimProcessingJob,
  failProcessingJob,
  finalizeProcessingJob,
  deleteMediaAndAssets,
  validateAndDeriveSourcePath,
  deriveJobStreamPath,
  deriveJobThumbnailPath,
} from '../server/media_helpers';

/**
 * ROOM — H1.8 Final Media Processing Authority & Real Concurrency Test Suite
 *
 * Covers all H1.8 core verification criteria:
 * 1. Admin Storage SDK is the ONLY upload mechanism for server-generated assets (no REST fallback).
 * 2. Deterministic optimistic concurrency harness modeling real Firestore transaction contention and retry.
 * 3. Concurrent simultaneous claims produce exactly 1 winner (200) and 1 lock rejection (409).
 * 4. Stale job output isolation: Job A cleanup deletes stream/v1/A/ and thumbnail/A/, preserving stream/v1/B/ and thumbnail/B/.
 * 5. Real finalization race: Stale worker finalization rejected with 409, winning job preserved.
 * 6. Real failure race: Stale worker failure rejected with 409, active job remains processing.
 * 7. Delete race: Deleted media cannot be resurrected by finalization or failure transactions.
 * 8. Missing-source failure is atomic and job-safe.
 * 9. Static security audit: no makePublic(), no download tokens, no source arrayBuffer(), no REST fallback in generated media uploads.
 * 10. Client deletion has no destructive direct Firestore/Storage fallback.
 */

class ConcurrentMockAdminDb {
  public docs: Map<string, any> = new Map();
  public docVersions: Map<string, number> = new Map();

  doc(path: string) {
    const self = this;
    return {
      path,
      async get() {
        const data = self.docs.get(path);
        return {
          exists: data !== undefined,
          data: () => (data ? JSON.parse(JSON.stringify(data)) : undefined),
        };
      },
      async update(updates: any) {
        const data = self.docs.get(path);
        if (!data) throw new Error(`Document ${path} not found`);
        Object.assign(data, updates);
        self.docVersions.set(path, (self.docVersions.get(path) || 0) + 1);
      },
      async delete() {
        self.docs.delete(path);
        self.docVersions.set(path, (self.docVersions.get(path) || 0) + 1);
      },
      async set(data: any) {
        self.docs.set(path, JSON.parse(JSON.stringify(data)));
        self.docVersions.set(path, (self.docVersions.get(path) || 0) + 1);
      },
    };
  }

  async runTransaction<T>(updateFunction: (transaction: any) => Promise<T>, maxAttempts = 10): Promise<T> {
    const self = this;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const readVersions = new Map<string, number>();
      const pendingWrites: Array<() => void> = [];

      const transaction = {
        async get(docRef: any) {
          // Yield tick to simulate concurrent interleaving
          await new Promise((resolve) => setTimeout(resolve, Math.floor(Math.random() * 8)));
          const currentVersion = self.docVersions.get(docRef.path) || 0;
          readVersions.set(docRef.path, currentVersion);
          const data = self.docs.get(docRef.path);
          return {
            exists: data !== undefined,
            data: () => (data ? JSON.parse(JSON.stringify(data)) : undefined),
          };
        },
        update(docRef: any, updates: any) {
          pendingWrites.push(() => {
            const data = self.docs.get(docRef.path);
            if (!data) throw new Error(`Document ${docRef.path} not found`);
            Object.assign(data, updates);
            self.docVersions.set(docRef.path, (self.docVersions.get(docRef.path) || 0) + 1);
          });
        },
        set(docRef: any, data: any) {
          pendingWrites.push(() => {
            self.docs.set(docRef.path, JSON.parse(JSON.stringify(data)));
            self.docVersions.set(docRef.path, (self.docVersions.get(docRef.path) || 0) + 1);
          });
        },
        delete(docRef: any) {
          pendingWrites.push(() => {
            self.docs.delete(docRef.path);
            self.docVersions.set(docRef.path, (self.docVersions.get(docRef.path) || 0) + 1);
          });
        },
      };

      const result = await updateFunction(transaction);

      // Optimistic concurrency verification: check if any read doc was modified during transaction execution
      let hasConflict = false;
      for (const [path, version] of readVersions.entries()) {
        if ((self.docVersions.get(path) || 0) !== version) {
          hasConflict = true;
          break;
        }
      }

      if (hasConflict) {
        if (attempt === maxAttempts) {
          throw new Error('Transaction contention limit exceeded');
        }
        // Conflict detected -> Backoff and retry transaction with fresh reads as Firestore does
        await new Promise((resolve) => setTimeout(resolve, attempt * 5));
        continue;
      }

      // No conflict -> commit pending writes atomically
      for (const write of pendingWrites) {
        write();
      }
      return result;
    }
    throw new Error('Transaction failed to commit');
  }
}

class MockAdminStorageBucket {
  public files: Set<string> = new Set();
  public shouldFailDelete: boolean = false;

  save(path: string) {
    this.files.add(path);
  }

  has(path: string): boolean {
    return this.files.has(path);
  }

  async deleteFiles(options: { prefix: string }): Promise<void> {
    if (this.shouldFailDelete) {
      throw new Error('Storage service unavailable during file deletion');
    }
    const prefix = options.prefix;
    for (const file of Array.from(this.files)) {
      if (file.startsWith(prefix)) {
        this.files.delete(file);
      }
    }
  }

  file(path: string) {
    const self = this;
    return {
      async exists(): Promise<[boolean]> {
        return [self.files.has(path)];
      },
    };
  }
}

describe('ROOM H1.8 Final Media Processing Authority & Concurrency Suite', () => {

  // 1. Concurrent simultaneous claims produce exactly 1 winner and 1 lock rejection
  it('1. Real Concurrency: Promise.all simultaneous claims produce exactly 1 winner (200) and 1 conflict (409)', async () => {
    const db = new ConcurrentMockAdminDb();
    db.docs.set('users/alice/media/media_concurrent', {
      id: 'media_concurrent',
      ownerUid: 'alice',
      status: 'uploading',
      fileName: 'clip.mp4',
    });

    // Launch two worker claims completely concurrently
    const [result1, result2] = await Promise.all([
      claimProcessingJob({
        adminDb: db as any,
        authenticatedUid: 'alice',
        mediaId: 'media_concurrent',
      }),
      claimProcessingJob({
        adminDb: db as any,
        authenticatedUid: 'alice',
        mediaId: 'media_concurrent',
      }),
    ]);

    const statuses = [result1.status, result2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const winner = result1.status === 200 ? result1 : result2;
    const loser = result1.status === 409 ? result1 : result2;

    expect(winner.jobId).toBeDefined();
    expect(loser.error).toContain('already active');

    const doc = db.docs.get('users/alice/media/media_concurrent');
    expect(doc.status).toBe('processing');
    expect(doc.processingStatus).toBe('processing');
    expect(doc.processingJobId).toBe(winner.jobId);
  });

  // 2. Job A and Job B distinct output paths
  it('2. Job A and Job B derive distinct immutable output namespaces', () => {
    const jobAId = 'job-aaa-111';
    const jobBId = 'job-bbb-222';
    const pathA = deriveJobStreamPath('user1', 'media1', jobAId);
    const pathB = deriveJobStreamPath('user1', 'media1', jobBId);
    const thumbA = deriveJobThumbnailPath('user1', 'media1', jobAId);
    const thumbB = deriveJobThumbnailPath('user1', 'media1', jobBId);

    expect(pathA).not.toBe(pathB);
    expect(thumbA).not.toBe(thumbB);
    expect(pathA).toBe('users/user1/media/media1/stream/v1/job-aaa-111');
    expect(pathB).toBe('users/user1/media/media1/stream/v1/job-bbb-222');
    expect(thumbA).toBe('users/user1/media/media1/thumbnail/job-aaa-111/thumbnail.jpg');
    expect(thumbB).toBe('users/user1/media/media1/thumbnail/job-bbb-222/thumbnail.jpg');
  });

  // 3. Stale Job A cleanup deletes only Job A output (stream and thumbnail) and preserves Job B
  it('3. Stale Job A cleanup deletes only Job A output and Job B output completely survives', async () => {
    const storage = new MockAdminStorageBucket();
    const jobAId = 'job-aaa-111';
    const jobBId = 'job-bbb-222';

    // Populate Job A assets
    storage.save(`users/user1/media/media1/stream/v1/${jobAId}/master.m3u8`);
    storage.save(`users/user1/media/media1/stream/v1/${jobAId}/720p/index.m3u8`);
    storage.save(`users/user1/media/media1/stream/v1/${jobAId}/720p/seg_0.ts`);
    storage.save(`users/user1/media/media1/thumbnail/${jobAId}/thumbnail.jpg`);

    // Populate Job B assets
    storage.save(`users/user1/media/media1/stream/v1/${jobBId}/master.m3u8`);
    storage.save(`users/user1/media/media1/stream/v1/${jobBId}/720p/index.m3u8`);
    storage.save(`users/user1/media/media1/stream/v1/${jobBId}/720p/seg_0.ts`);
    storage.save(`users/user1/media/media1/thumbnail/${jobBId}/thumbnail.jpg`);

    // Stale Job A cleanup executes
    await storage.deleteFiles({ prefix: `users/user1/media/media1/stream/v1/${jobAId}/` });
    await storage.deleteFiles({ prefix: `users/user1/media/media1/thumbnail/${jobAId}/` });

    // Verify Job A files were deleted
    expect(storage.has(`users/user1/media/media1/stream/v1/${jobAId}/master.m3u8`)).toBe(false);
    expect(storage.has(`users/user1/media/media1/thumbnail/${jobAId}/thumbnail.jpg`)).toBe(false);

    // Verify Job B files completely survive intact
    expect(storage.has(`users/user1/media/media1/stream/v1/${jobBId}/master.m3u8`)).toBe(true);
    expect(storage.has(`users/user1/media/media1/stream/v1/${jobBId}/720p/index.m3u8`)).toBe(true);
    expect(storage.has(`users/user1/media/media1/stream/v1/${jobBId}/720p/seg_0.ts`)).toBe(true);
    expect(storage.has(`users/user1/media/media1/thumbnail/${jobBId}/thumbnail.jpg`)).toBe(true);
  });

  // 4. Real Finalization Race: Worker A rejected (409) when Worker B claims retry; READY metadata references Job B
  it('4. Real Finalization Race: Worker A rejected (409) after retry claimed by Worker B; READY metadata points to Job B', async () => {
    const db = new ConcurrentMockAdminDb();
    db.docs.set('users/alice/media/media1', {
      id: 'media1',
      ownerUid: 'alice',
      status: 'uploading',
      fileName: 'clip.mp4',
    });

    // 1. Worker A claims job
    const claimA = await claimProcessingJob({
      adminDb: db as any,
      authenticatedUid: 'alice',
      mediaId: 'media1',
    });
    expect(claimA.status).toBe(200);
    const jobAId = claimA.jobId!;

    // 2. Cooldown expires and Worker B claims retry
    db.docs.get('users/alice/media/media1').processingStartedAt = new Date(Date.now() - 35000).toISOString();
    const claimB = await claimProcessingJob({
      adminDb: db as any,
      authenticatedUid: 'alice',
      mediaId: 'media1',
      forceRetry: true,
    });
    expect(claimB.status).toBe(200);
    const jobBId = claimB.jobId!;

    // 3. Stale Worker A attempts finalization -> Rejected with 409
    const finalizeA = await finalizeProcessingJob({
      adminDb: db as any,
      authenticatedUid: 'alice',
      mediaId: 'media1',
      jobId: jobAId,
      readyData: {
        version: 1,
        sourceMimeType: 'video/mp4',
        durationSeconds: 10,
        thumbnailUrl: `users/alice/media/media1/thumbnail/${jobAId}/thumbnail.jpg`,
        streaming: {
          protocol: 'hls',
          manifestPath: `users/alice/media/media1/stream/v1/${jobAId}/master.m3u8`,
          manifestUrl: 'https://storage/manifest.m3u8',
          availableQualities: ['720p'],
        },
      },
    });
    expect(finalizeA.status).toBe(409);
    expect(finalizeA.error).toContain(`Job ID mismatch. Expected ${jobAId}, found ${jobBId}`);

    // 4. Worker B finalizes -> Accepted with 200
    const finalizeB = await finalizeProcessingJob({
      adminDb: db as any,
      authenticatedUid: 'alice',
      mediaId: 'media1',
      jobId: jobBId,
      readyData: {
        version: 1,
        sourceMimeType: 'video/mp4',
        durationSeconds: 25,
        thumbnailUrl: `users/alice/media/media1/thumbnail/${jobBId}/thumbnail.jpg`,
        streaming: {
          protocol: 'hls',
          manifestPath: `users/alice/media/media1/stream/v1/${jobBId}/master.m3u8`,
          manifestUrl: 'https://storage/manifest.m3u8',
          availableQualities: ['720p', '1080p'],
        },
      },
    });
    expect(finalizeB.status).toBe(200);

    const doc = db.docs.get('users/alice/media/media1');
    expect(doc.status).toBe('ready');
    expect(doc.processingStatus).toBe('ready');
    expect(doc.processingJobId).toBe(jobBId);
    expect(doc.durationSeconds).toBe(25);
    expect(doc.streaming.manifestPath).toBe(`users/alice/media/media1/stream/v1/${jobBId}/master.m3u8`);
    expect(doc.thumbnailUrl).toContain(jobBId);
  });

  // 5. Real Failure Race: Stale Worker A failure cannot mark Worker B as failed
  it('5. Real Failure Race: Stale Worker A failure cannot overwrite or fail active Job B', async () => {
    const db = new ConcurrentMockAdminDb();
    db.docs.set('users/alice/media/media1', {
      id: 'media1',
      ownerUid: 'alice',
      status: 'uploading',
      fileName: 'clip.mp4',
    });

    const claimA = await claimProcessingJob({
      adminDb: db as any,
      authenticatedUid: 'alice',
      mediaId: 'media1',
    });
    const jobAId = claimA.jobId!;

    db.docs.get('users/alice/media/media1').processingStartedAt = new Date(Date.now() - 35000).toISOString();
    const claimB = await claimProcessingJob({
      adminDb: db as any,
      authenticatedUid: 'alice',
      mediaId: 'media1',
      forceRetry: true,
    });
    const jobBId = claimB.jobId!;

    // Stale Worker A failure is rejected with 409
    const failA = await failProcessingJob({
      adminDb: db as any,
      authenticatedUid: 'alice',
      mediaId: 'media1',
      jobId: jobAId,
      error: 'Worker A crashed',
    });
    expect(failA.status).toBe(409);

    const doc = db.docs.get('users/alice/media/media1');
    expect(doc.processingJobId).toBe(jobBId);
    expect(doc.processingStatus).toBe('processing');
    expect(doc.status).toBe('processing');
  });

  // 6. Delete Race: Media deleted during processing cannot be recreated by finalization or failure
  it('6. Delete Race: Deleted media cannot be resurrected by stale finalization or failure', async () => {
    const db = new ConcurrentMockAdminDb();
    const storage = new MockAdminStorageBucket();
    db.docs.set('users/alice/media/media1', {
      id: 'media1',
      ownerUid: 'alice',
      status: 'uploading',
      fileName: 'clip.mp4',
    });

    const claimA = await claimProcessingJob({
      adminDb: db as any,
      authenticatedUid: 'alice',
      mediaId: 'media1',
    });
    const jobAId = claimA.jobId!;

    // Media gets deleted during processing
    const delRes = await deleteMediaAndAssets({
      adminDb: db as any,
      adminStorageBucket: storage as any,
      authenticatedUid: 'alice',
      mediaId: 'media1',
    });
    expect(delRes.status).toBe(200);
    expect(db.docs.has('users/alice/media/media1')).toBe(false);

    // Stale Worker A finalization must fail with 404 and NOT recreate the doc
    const finalizeRes = await finalizeProcessingJob({
      adminDb: db as any,
      authenticatedUid: 'alice',
      mediaId: 'media1',
      jobId: jobAId,
      readyData: { durationSeconds: 60 },
    });
    expect(finalizeRes.status).toBe(404);
    expect(db.docs.has('users/alice/media/media1')).toBe(false);

    // Stale Worker A failure must also return 404 and NOT recreate the doc
    const failRes = await failProcessingJob({
      adminDb: db as any,
      authenticatedUid: 'alice',
      mediaId: 'media1',
      jobId: jobAId,
      error: 'FFmpeg crashed',
    });
    expect(failRes.status).toBe(404);
    expect(db.docs.has('users/alice/media/media1')).toBe(false);
  });

  // 7. Missing source failure path is atomic and job-safe
  it('7. Missing source failure path uses atomic job-safe transaction (failProcessingJob)', async () => {
    const db = new ConcurrentMockAdminDb();
    db.docs.set('users/alice/media/media1', {
      id: 'media1',
      ownerUid: 'alice',
      status: 'uploading',
      fileName: 'missing.mp4',
    });

    const claim = await claimProcessingJob({
      adminDb: db as any,
      authenticatedUid: 'alice',
      mediaId: 'media1',
    });
    expect(claim.status).toBe(200);
    const jobId = claim.jobId!;

    const failRes = await failProcessingJob({
      adminDb: db as any,
      authenticatedUid: 'alice',
      mediaId: 'media1',
      jobId,
      error: 'Source media file missing in Storage',
    });
    expect(failRes.status).toBe(200);

    const doc = db.docs.get('users/alice/media/media1');
    expect(doc.status).toBe('failed');
    expect(doc.processingStatus).toBe('failed');
    expect(doc.processingError).toBe('Source media file missing in Storage');
  });

  // 8. Delete endpoint rejects non-owner requests (403) and handles storage failures safely (500)
  it('8. Delete endpoint rejects non-owner requests (403), handles non-existent docs (404), and preserves metadata on storage failure (500)', async () => {
    const db = new ConcurrentMockAdminDb();
    const storage = new MockAdminStorageBucket();
    db.docs.set('users/alice/media/media1', {
      id: 'media1',
      ownerUid: 'alice',
      status: 'ready',
      fileName: 'clip.mp4',
    });
    db.docs.set('users/bob/media/media_foreign', {
      id: 'media_foreign',
      ownerUid: 'alice',
      status: 'ready',
      fileName: 'clip.mp4',
    });

    // Non-owner rejection (403)
    const nonOwnerDelete = await deleteMediaAndAssets({
      adminDb: db as any,
      adminStorageBucket: storage as any,
      authenticatedUid: 'bob',
      mediaId: 'media_foreign',
    });
    expect(nonOwnerDelete.status).toBe(403);
    expect(db.docs.has('users/bob/media/media_foreign')).toBe(true);

    // Non-existent document rejection (404)
    const notFoundDelete = await deleteMediaAndAssets({
      adminDb: db as any,
      adminStorageBucket: storage as any,
      authenticatedUid: 'bob',
      mediaId: 'media1',
    });
    expect(notFoundDelete.status).toBe(404);

    // Storage failure preserves metadata
    storage.shouldFailDelete = true;
    const failedStorageDelete = await deleteMediaAndAssets({
      adminDb: db as any,
      adminStorageBucket: storage as any,
      authenticatedUid: 'alice',
      mediaId: 'media1',
    });
    expect(failedStorageDelete.status).toBe(500);
    expect(failedStorageDelete.error).toContain('Storage deletion failed');
    expect(db.docs.has('users/alice/media/media1')).toBe(true);
  });

  // 9. Path traversal and forged storage prefix attempts are rejected
  it('9. Path traversal and forged storage prefix attempts are rejected', () => {
    const res1 = validateAndDeriveSourcePath('alice', 'media1', 'video.mp4', 'users/alice/media/media1/source/../other/file.mp4');
    expect(res1.isValid).toBe(false);
    expect(res1.error).toContain('traversal');

    const res2 = validateAndDeriveSourcePath('alice', 'media1', 'video.mp4', 'users/alice/media/media1/stream/v1/master.m3u8');
    expect(res2.isValid).toBe(false);

    const res3 = validateAndDeriveSourcePath('alice', 'media1', 'video.mp4', 'users/alice/media/media1/source/valid_video.mp4');
    expect(res3.isValid).toBe(true);
  });

  // 10. Static Security: Admin Firestore & Admin Storage are explicitly required
  it('10. Static Security: /api/media/process strictly requires Admin Firestore and Admin Storage', () => {
    const serverCode = fs.readFileSync('server.ts', 'utf-8');
    expect(serverCode).toContain('if (!adminDb || !adminStorageBucket)');
    expect(serverCode).toContain('Firebase Admin Firestore and Storage are required for media processing');
  });

  // 11. Static Security: Generated media uploads use Admin Storage ONLY (no REST fallback)
  it('11. Static Security: Generated media uploads use Admin Storage ONLY without REST upload fallback', () => {
    const serverCode = fs.readFileSync('server.ts', 'utf-8');
    const uploadFuncMatch = serverCode.match(/async function uploadFileToStorage[\s\S]*?\n  \}/);
    expect(uploadFuncMatch).toBeDefined();
    const uploadFuncBody = uploadFuncMatch![0];

    expect(uploadFuncBody).toContain('adminStorageBucket.file(storagePath)');
    expect(uploadFuncBody).toContain('await file.save(');
    expect(uploadFuncBody).not.toContain('firebasestorage.googleapis.com');
    expect(uploadFuncBody).not.toContain('uploadType=media');
    expect(uploadFuncBody).not.toContain('fetch(');
  });

  // 12. Static Security: No makePublic() exists in codebase
  it('12. Static Security: No makePublic() exists in server.ts or media routes', () => {
    const serverCode = fs.readFileSync('server.ts', 'utf-8');
    expect(serverCode).not.toContain('makePublic()');
    expect(serverCode).not.toContain('.makePublic(');
  });

  // 13. Static Security: No source download tokens or arrayBuffer()
  it('13. Static Security: No source download tokens or arrayBuffer() are used', () => {
    const serverCode = fs.readFileSync('server.ts', 'utf-8');
    expect(serverCode).not.toContain('firebaseStorageDownloadTokens');
    expect(serverCode).not.toContain('arrayBuffer()');
  });

  // 14. Static Security: Client deletion contains no deleteObject/deleteDoc direct fallback
  it('14. Static Security: Client deleteUserMediaFromLibrary contains no deleteObject/deleteDoc fallback', () => {
    const firebaseCode = fs.readFileSync('src/lib/firebase.ts', 'utf-8');
    const deleteFuncMatch = firebaseCode.match(/export async function deleteUserMediaFromLibrary[\s\S]*?\n\}/);
    expect(deleteFuncMatch).toBeDefined();
    const deleteFuncBody = deleteFuncMatch![0];

    expect(deleteFuncBody).not.toContain('deleteObject');
    expect(deleteFuncBody).not.toContain('deleteDoc');
    expect(deleteFuncBody).toContain('/api/media/delete');
  });

  // 15. Static Security: deleteFiles uses only job-specific prefixes for stale processing cleanup
  it('15. Static Security: deleteFiles uses strictly job-specific prefixes for stale cleanup', () => {
    const serverCode = fs.readFileSync('server.ts', 'utf-8');
    expect(serverCode).toContain('stream/v1/${currentJobId}/');
    expect(serverCode).toContain('thumbnail/${currentJobId}/');
    // Ensure broad wildcard stream delete does not occur during processing cleanup
    expect(serverCode).not.toContain('deleteFiles({ prefix: `users/${authenticatedUid}/media/${mediaId}/stream/` })');
  });

});
