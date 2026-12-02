import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../server';
import {
  authorizeMediaAccess,
  sanitizeHlsAssetPath,
  resolveHlsStoragePath,
  resolveThumbnailStoragePath,
} from '../server/media_gateway';

class MockAdminDb {
  public docs: Map<string, any> = new Map();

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
      async set(data: any) {
        self.docs.set(path, JSON.parse(JSON.stringify(data)));
      },
    };
  }
}

describe('ROOM H5 Private Media Authorization & HLS Gateway Security Test Suite', () => {
  let db: MockAdminDb;

  beforeEach(() => {
    db = new MockAdminDb();
  });

  // ==========================================================================
  // 1. AUTHENTICATION & INPUT VALIDATION
  // ==========================================================================
  describe('1. Authentication & Input Validation', () => {
    it('AUTH-01: should reject missing adminDb, authenticatedUid, or mediaId', async () => {
      const res1 = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: '',
        mediaId: 'media1',
      });
      expect(res1.authorized).toBe(false);
      expect(res1.status).toBe(400);

      const res2 = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'alice',
        mediaId: '',
      });
      expect(res2.authorized).toBe(false);
      expect(res2.status).toBe(400);

      const res3 = await authorizeMediaAccess({
        adminDb: null as any,
        authenticatedUid: 'alice',
        mediaId: 'media1',
      });
      expect(res3.authorized).toBe(false);
      expect(res3.status).toBe(400);
    });

    it('AUTH-02: should reject invalid mediaId formats (characters outside [a-zA-Z0-9_-])', async () => {
      const maliciousIds = [
        '../media1',
        'media/1',
        'media1;DROP TABLE',
        'media 1',
        'media1?query=1',
        '<script>',
        'media.1',
      ];

      for (const id of maliciousIds) {
        const res = await authorizeMediaAccess({
          adminDb: db,
          authenticatedUid: 'alice',
          mediaId: id,
        });
        expect(res.authorized).toBe(false);
        expect(res.status).toBe(400);
      }
    });

    it('AUTH-03: should reject invalid roomId formats', async () => {
      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'alice',
        mediaId: 'media1',
        roomIdHint: '../rooms/room1',
      });
      expect(res.authorized).toBe(false);
      expect(res.status).toBe(400);
    });
  });

  // ==========================================================================
  // 2. LIBRARY / PERSONAL ACCESS (OWNER CONTEXT)
  // ==========================================================================
  describe('2. Library / Personal Access Context', () => {
    it('LIB-01: should allow owner to access their own ready media', async () => {
      db.docs.set('users/alice/media/media1', {
        id: 'media1',
        ownerUid: 'alice',
        processingStatus: 'ready',
        processingJobId: 'job-123',
        processingVersion: 1,
      });

      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'alice',
        mediaId: 'media1',
      });
      expect(res.authorized).toBe(true);
      expect(res.status).toBe(200);
      expect(res.ownerUid).toBe('alice');
      expect(res.processingJobId).toBe('job-123');
      expect(res.processingVersion).toBe(1);
    });

    it('LIB-02: should strictly reject non-owner library access (cross-user isolation)', async () => {
      db.docs.set('users/alice/media/media1', {
        id: 'media1',
        ownerUid: 'alice',
        processingStatus: 'ready',
        processingJobId: 'job-123',
      });

      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'bob',
        mediaId: 'media1',
      });
      expect(res.authorized).toBe(false);
      expect(res.status).toBe(403);
      expect(res.error).toBe('Access denied');
    });

    it('LIB-03: should reject owner media if processingStatus is not ready', async () => {
      const nonReadyStatuses = ['uploading', 'processing', 'failed', 'queued'];

      for (const st of nonReadyStatuses) {
        db.docs.set('users/alice/media/media1', {
          id: 'media1',
          ownerUid: 'alice',
          processingStatus: st,
          processingJobId: 'job-123',
        });

        const res = await authorizeMediaAccess({
          adminDb: db,
          authenticatedUid: 'alice',
          mediaId: 'media1',
        });
        expect(res.authorized).toBe(false);
        expect(res.status).toBe(400);
      }
    });

    it('LIB-04: should reject owner media if processingJobId is missing or invalid', async () => {
      db.docs.set('users/alice/media/media1', {
        id: 'media1',
        ownerUid: 'alice',
        processingStatus: 'ready',
        // missing processingJobId
      });

      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'alice',
        mediaId: 'media1',
      });
      expect(res.authorized).toBe(false);
      expect(res.status).toBe(400);
    });
  });

  // ==========================================================================
  // 3. ROOM CONTEXT & EXPLICIT SHARING
  // ==========================================================================
  describe('3. Room Context & Explicit Media Sharing', () => {
    beforeEach(() => {
      // Alice owns media1
      db.docs.set('users/alice/media/media1', {
        id: 'media1',
        ownerUid: 'alice',
        processingStatus: 'ready',
        processingJobId: 'job-456',
        processingVersion: 2,
      });

      // Room 1 (private)
      db.docs.set('rooms/room1', {
        id: 'room1',
        ownerId: 'host1',
        visibility: 'private',
        activeMediaId: 'media1',
      });

      // Room 2 (public)
      db.docs.set('rooms/room2', {
        id: 'room2',
        ownerId: 'host2',
        visibility: 'public',
        activeMediaId: 'media1',
      });

      // Memberships
      db.docs.set('rooms/room1/members/bob', { role: 'member' });
      db.docs.set('rooms/room1/members/alice', { role: 'member' });

      // Active share in room1
      db.docs.set('rooms/room1/mediaShares/media1', {
        mediaId: 'media1',
        roomId: 'room1',
        ownerUid: 'alice',
        active: true,
      });

      // Active share in room2
      db.docs.set('rooms/room2/mediaShares/media1', {
        mediaId: 'media1',
        roomId: 'room2',
        ownerUid: 'alice',
        active: true,
      });
    });

    it('ROOM-01: should allow authorized room member to access shared media', async () => {
      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'bob',
        mediaId: 'media1',
        roomIdHint: 'room1',
      });
      expect(res.authorized).toBe(true);
      expect(res.status).toBe(200);
      expect(res.ownerUid).toBe('alice');
      expect(res.processingJobId).toBe('job-456');
      expect(res.processingVersion).toBe(2);
    });

    it('ROOM-02: should allow room owner/host to access shared media', async () => {
      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'host1',
        mediaId: 'media1',
        roomIdHint: 'room1',
      });
      expect(res.authorized).toBe(true);
      expect(res.status).toBe(200);
      expect(res.ownerUid).toBe('alice');
    });

    it('ROOM-03: should allow public room participants to access shared media', async () => {
      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'anyone',
        mediaId: 'media1',
        roomIdHint: 'room2',
      });
      expect(res.authorized).toBe(true);
      expect(res.status).toBe(200);
    });

    it('ROOM-04: should reject non-members in private rooms', async () => {
      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'intruder',
        mediaId: 'media1',
        roomIdHint: 'room1',
      });
      expect(res.authorized).toBe(false);
      expect(res.status).toBe(403);
      expect(res.error).toBe('Access denied');
    });

    it('ROOM-05: should reject access when mediaShare does not exist', async () => {
      // Create media2 belonging to alice
      db.docs.set('users/alice/media/media2', {
        id: 'media2',
        ownerUid: 'alice',
        processingStatus: 'ready',
        processingJobId: 'job-789',
      });

      // No mediaShares/media2 created in room1
      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'bob',
        mediaId: 'media2',
        roomIdHint: 'room1',
      });
      expect(res.authorized).toBe(false);
      expect(res.status).toBe(403);
      expect(res.error).toBe('Access denied');
    });

    it('ROOM-06: should reject revoked media share (active: false)', async () => {
      db.docs.set('rooms/room1/mediaShares/media1', {
        mediaId: 'media1',
        roomId: 'room1',
        ownerUid: 'alice',
        active: false, // Revoked!
      });

      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'bob',
        mediaId: 'media1',
        roomIdHint: 'room1',
      });
      expect(res.authorized).toBe(false);
      expect(res.status).toBe(403);
      expect(res.error).toBe('Access denied');
    });

    it('ROOM-07: should reject access if room is deleted / does not exist', async () => {
      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'bob',
        mediaId: 'media1',
        roomIdHint: 'deleted_room',
      });
      expect(res.authorized).toBe(false);
      expect(res.status).toBe(404);
      expect(res.error).toBe('Referenced room not found');
    });

    it('ROOM-08: should reject access if underlying media document is deleted', async () => {
      // Delete alice's media doc
      db.docs.delete('users/alice/media/media1');

      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'bob',
        mediaId: 'media1',
        roomIdHint: 'room1',
      });
      expect(res.authorized).toBe(false);
      expect(res.status).toBe(403);
      expect(res.error).toBe('Access denied');
    });

    it('ROOM-09: should reject room access if underlying media is not ready', async () => {
      db.docs.set('users/alice/media/media1', {
        id: 'media1',
        ownerUid: 'alice',
        processingStatus: 'failed',
        processingJobId: 'job-456',
      });

      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'bob',
        mediaId: 'media1',
        roomIdHint: 'room1',
      });
      expect(res.authorized).toBe(false);
      expect(res.status).toBe(403);
      expect(res.error).toBe('Media asset is not ready for delivery');
    });
  });

  // ==========================================================================
  // 4. IDENTITY & SPOOFING RESISTANCE
  // ==========================================================================
  describe('4. Identity & Spoofing Resistance', () => {
    it('IDENT-01: should reject forged mediaShare where ownerUid in share mismatches ownerUid in canonical media document', async () => {
      // Alice owns media1
      db.docs.set('users/alice/media/media1', {
        id: 'media1',
        ownerUid: 'alice',
        processingStatus: 'ready',
        processingJobId: 'job-123',
      });

      // Attacker creates a room with spoofed ownerUid 'attacker' in mediaShare
      db.docs.set('rooms/room1', {
        id: 'room1',
        ownerId: 'attacker',
        visibility: 'public',
      });

      db.docs.set('rooms/room1/mediaShares/media1', {
        mediaId: 'media1',
        roomId: 'room1',
        ownerUid: 'attacker', // Spoofed!
        active: true,
      });

      // The document users/attacker/media/media1 does not exist
      const res1 = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'attacker',
        mediaId: 'media1',
        roomIdHint: 'room1',
      });
      expect(res1.authorized).toBe(false);
      expect(res1.status).toBe(403);
      expect(res1.error).toBe('Access denied');

      // Now suppose attacker creates users/attacker/media/media1 with data claiming ownerUid is alice
      db.docs.set('users/attacker/media/media1', {
        id: 'media1',
        ownerUid: 'alice', // Mismatched!
        processingStatus: 'ready',
        processingJobId: 'job-123',
      });

      const res2 = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'attacker',
        mediaId: 'media1',
        roomIdHint: 'room1',
      });
      expect(res2.authorized).toBe(false);
      expect(res2.status).toBe(403);
      expect(res2.error).toBe('Access denied');
    });

    it('IDENT-02: should reject mediaId mismatch spoofing inside the canonical media document', async () => {
      db.docs.set('users/alice/media/media1', {
        id: 'different_media_id', // Mismatch!
        ownerUid: 'alice',
        processingStatus: 'ready',
        processingJobId: 'job-123',
      });

      db.docs.set('rooms/room1', {
        id: 'room1',
        ownerId: 'alice',
        visibility: 'public',
        activeMediaId: 'media1',
      });

      db.docs.set('rooms/room1/mediaShares/media1', {
        mediaId: 'media1',
        roomId: 'room1',
        ownerUid: 'alice',
        active: true,
      });

      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'alice',
        mediaId: 'media1',
        roomIdHint: 'room1',
      });
      expect(res.authorized).toBe(false);
      expect(res.status).toBe(403);
    });

    it('IDENT-03: should reject malicious or malformed ownerUid in mediaShare record', async () => {
      db.docs.set('rooms/room1', {
        id: 'room1',
        ownerId: 'host1',
        visibility: 'public',
      });

      db.docs.set('rooms/room1/mediaShares/media1', {
        mediaId: 'media1',
        roomId: 'room1',
        ownerUid: '../../etc/passwd', // Path traversal attack in ownerUid!
        active: true,
      });

      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'host1',
        mediaId: 'media1',
        roomIdHint: 'room1',
      });
      expect(res.authorized).toBe(false);
      expect(res.status).toBe(403);
      expect(res.error).toBe('Access denied');
    });
  });

  // ==========================================================================
  // 5. HLS & STORAGE PATH TRAVERSAL DEFENSE
  // ==========================================================================
  describe('5. HLS Asset Path Security & Storage Isolation', () => {
    it('HLS-01: should accept canonical valid HLS paths (master playlist, variant, segment)', () => {
      const validPaths = [
        'master.m3u8',
        '720p/index.m3u8',
        '720p/segment_0001.ts',
        '1080p/segment_9999.ts',
        'audio/stream.aac',
        'subtitles/en.vtt',
      ];

      for (const p of validPaths) {
        const res = sanitizeHlsAssetPath(p);
        expect(res.isValid).toBe(true);
        expect(res.sanitizedPath).toBe(p);
      }
    });

    it('HLS-02: should reject path traversal attempts (dot-dot, url-encoded, backslashes)', () => {
      const traversalAttempts = [
        '../master.m3u8',
        '../../secret.txt',
        '720p/../../../etc/passwd',
        '..%2fmaster.m3u8',
        '%2e%2e%2fmaster.m3u8',
        '..%5csecret',
        '720p\\segment_001.ts',
        '..',
        './master.m3u8',
        'foo/../bar.ts',
      ];

      for (const attempt of traversalAttempts) {
        const res = sanitizeHlsAssetPath(attempt);
        expect(res.isValid).toBe(false);
      }
    });

    it('HLS-03: should reject disallowed extensions and non-whitelisted characters', () => {
      const forbiddenPaths = [
        'master.php',
        'payload.exe',
        'script.js',
        'config.json',
        '.env',
        '720p/segment.ts;rm -rf /',
        '720p/segment.ts\0.m3u8',
        'segment.ts<script>',
      ];

      for (const p of forbiddenPaths) {
        const res = sanitizeHlsAssetPath(p);
        expect(res.isValid).toBe(false);
      }
    });

    it('HLS-04: should reject excessive path depth', () => {
      const res = sanitizeHlsAssetPath('level1/level2/level3/level4/segment.ts');
      expect(res.isValid).toBe(false);
      expect(res.error).toBe('Invalid asset path depth');
    });

    it('HLS-05: resolveHlsStoragePath should derive canonical immutable path', () => {
      const path = resolveHlsStoragePath('alice', 'media1', 'job-abc', 1, '720p/segment_001.ts');
      expect(path).toBe('users/alice/media/media1/stream/v1/job-abc/720p/segment_001.ts');

      // Never uses client input for prefix
      expect(path.startsWith('users/alice/media/media1/stream/v1/job-abc/')).toBe(true);
    });

    it('HLS-06: resolveThumbnailStoragePath should derive canonical immutable thumbnail path', () => {
      const thumb = resolveThumbnailStoragePath('alice', 'media1', 'job-abc');
      expect(thumb).toBe('users/alice/media/media1/thumbnail/job-abc/thumbnail.jpg');
    });
  });

  // ==========================================================================
  // 6. ERROR PRIVACY & INFORMATION LEAKAGE DEFENSE
  // ==========================================================================
  describe('6. Error Privacy & Information Leakage Defense', () => {
    it('PRIV-01: should return generic "Access denied" on all unauthorized room attempts', async () => {
      db.docs.set('rooms/room1', {
        id: 'room1',
        ownerId: 'host1',
        visibility: 'private',
      });

      // 1. Non-member
      const res1 = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'stranger',
        mediaId: 'media1',
        roomIdHint: 'room1',
      });
      expect(res1.authorized).toBe(false);
      expect(res1.status).toBe(403);
      expect(res1.error).toBe('Access denied');

      // 2. Member without media share
      db.docs.set('rooms/room1/members/member1', { role: 'member' });
      const res2 = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'member1',
        mediaId: 'media1',
        roomIdHint: 'room1',
      });
      expect(res2.authorized).toBe(false);
      expect(res2.status).toBe(403);
      expect(res2.error).toBe('Access denied');

      // 3. Member with revoked media share
      db.docs.set('rooms/room1/mediaShares/media1', {
        mediaId: 'media1',
        roomId: 'room1',
        ownerUid: 'alice',
        active: false,
      });
      const res3 = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'member1',
        mediaId: 'media1',
        roomIdHint: 'room1',
      });
      expect(res3.authorized).toBe(false);
      expect(res3.status).toBe(403);
      expect(res3.error).toBe('Access denied');
    });
  });

  // ==========================================================================
  // 7. H5.1 EXPLICIT ACCESS MODES & ACTIVE MEDIA HARDENING
  // ==========================================================================
  describe('7. H5.1 Explicit Access Modes & Active Media Hardening', () => {
    beforeEach(() => {
      // Alice's media
      db.docs.set('users/alice/media/media1', {
        id: 'media1',
        ownerUid: 'alice',
        processingStatus: 'ready',
        processingJobId: 'job-123',
        processingVersion: 1,
      });

      // Second media owned by Alice
      db.docs.set('users/alice/media/media2', {
        id: 'media2',
        ownerUid: 'alice',
        processingStatus: 'ready',
        processingJobId: 'job-456',
        processingVersion: 1,
      });

      // Room 1 (private, activeMediaId: media1)
      db.docs.set('rooms/room1', {
        id: 'room1',
        ownerId: 'host1',
        visibility: 'private',
        activeMediaId: 'media1',
      });

      // Memberships
      db.docs.set('rooms/room1/members/bob', { role: 'member' });
      db.docs.set('rooms/room1/members/alice', { role: 'member' });

      // Shares
      db.docs.set('rooms/room1/mediaShares/media1', {
        mediaId: 'media1',
        roomId: 'room1',
        ownerUid: 'alice',
        active: true,
      });
      db.docs.set('rooms/room1/mediaShares/media2', {
        mediaId: 'media2',
        roomId: 'room1',
        ownerUid: 'alice',
        active: true,
      });
    });

    it('ACCESS MODE: no roomId + owner -> library allowed', async () => {
      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'alice',
        mediaId: 'media1',
      });
      expect(res.authorized).toBe(true);
      expect(res.status).toBe(200);
      expect(res.ownerUid).toBe('alice');
      expect(res.processingJobId).toBe('job-123');
    });

    it('ACCESS MODE: roomId + owner but unauthorized room -> denied (NO fallback to library)', async () => {
      db.docs.set('rooms/unauthorized_room', {
        id: 'unauthorized_room',
        ownerId: 'stranger',
        visibility: 'private',
        activeMediaId: 'different_media',
      });

      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'alice',
        mediaId: 'media1',
        roomIdHint: 'unauthorized_room',
      });
      expect(res.authorized).toBe(false);
      expect(res.status).toBe(403);
      expect(res.error).toBe('Access denied');
      expect(res.ownerUid).toBeUndefined();
    });

    it('ACCESS MODE: roomId + authorized room -> allowed', async () => {
      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'bob',
        mediaId: 'media1',
        roomIdHint: 'room1',
      });
      expect(res.authorized).toBe(true);
      expect(res.status).toBe(200);
      expect(res.ownerUid).toBe('alice');
    });

    it('ACTIVE MEDIA: activeMediaId == mediaId -> allowed', async () => {
      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'bob',
        mediaId: 'media1',
        roomIdHint: 'room1',
      });
      expect(res.authorized).toBe(true);
      expect(res.status).toBe(200);
    });

    it('ACTIVE MEDIA: activeMediaId != mediaId -> denied (even if share is active in room)', async () => {
      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'bob',
        mediaId: 'media2',
        roomIdHint: 'room1',
      });
      expect(res.authorized).toBe(false);
      expect(res.status).toBe(403);
      expect(res.error).toBe('Access denied');
      expect(res.ownerUid).toBeUndefined();
    });

    it('ACTIVE MEDIA: activeMediaId missing -> denied for room playback', async () => {
      db.docs.set('rooms/room_no_active', {
        id: 'room_no_active',
        ownerId: 'host1',
        visibility: 'public',
      });

      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'bob',
        mediaId: 'media1',
        roomIdHint: 'room_no_active',
      });
      expect(res.authorized).toBe(false);
      expect(res.status).toBe(403);
      expect(res.error).toBe('Access denied');
    });

    it('SPOOFING: ownerUidHint cannot bypass authoritative lookup', async () => {
      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'bob',
        mediaId: 'media1',
        roomIdHint: 'room1',
        ownerUidHint: 'malicious_spoofed_uid',
      } as any);
      expect(res.authorized).toBe(true);
      expect(res.ownerUid).toBe('alice');
    });

    it('SPOOFING: roomId swap denied', async () => {
      db.docs.set('rooms/room_other', {
        id: 'room_other',
        ownerId: 'stranger',
        visibility: 'public',
        activeMediaId: 'media1',
      });
      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'bob',
        mediaId: 'media1',
        roomIdHint: 'room_other',
      });
      expect(res.authorized).toBe(false);
      expect(res.status).toBe(403);
      expect(res.error).toBe('Access denied');
    });

    it('LIFECYCLE: invalid or empty processingJobId -> denied', async () => {
      db.docs.set('users/alice/media/media_bad_job', {
        id: 'media_bad_job',
        ownerUid: 'alice',
        processingStatus: 'ready',
        processingJobId: '',
      });

      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'alice',
        mediaId: 'media_bad_job',
      });
      expect(res.authorized).toBe(false);
      expect(res.status).toBe(400);
      expect(res.error).toBe('Media asset metadata lacks authoritative processingJobId');
    });

    it('THUMBNAIL: owner library allowed, room authorized allowed, unauthorized room denied', async () => {
      // 1. Owner library
      const libRes = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'alice',
        mediaId: 'media1',
      });
      expect(libRes.authorized).toBe(true);

      // 2. Room authorized
      const roomRes = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'bob',
        mediaId: 'media1',
        roomIdHint: 'room1',
      });
      expect(roomRes.authorized).toBe(true);

      // 3. Unauthorized room
      const unauthRes = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'bob',
        mediaId: 'media2',
        roomIdHint: 'room1',
      });
      expect(unauthRes.authorized).toBe(false);
      expect(unauthRes.status).toBe(403);
    });

    it('PRIVACY: unauthorized responses must not expose owner, storage path, or processingJobId', async () => {
      const res = await authorizeMediaAccess({
        adminDb: db,
        authenticatedUid: 'unauthorized_user',
        mediaId: 'media1',
        roomIdHint: 'room1',
      });
      expect(res.authorized).toBe(false);
      expect(res.error).toBe('Access denied');
      expect(res.ownerUid).toBeUndefined();
      expect(res.processingJobId).toBeUndefined();
      expect((res as any).storagePath).toBeUndefined();
    });
  });

  // ==========================================================================
  // 8. H5.1 CACHE-CONTROL COMPLIANCE
  // ==========================================================================
  describe('8. H5.1 Endpoint Cache-Control Compliance (private, no-store)', () => {
    it('CACHE: private media endpoints return Cache-Control: private, no-store', async () => {
      const app = createApp();

      const thumbRes = await request(app).get('/api/media/thumbnail/media-1');
      expect(thumbRes.headers['cache-control']).toBe('private, no-store');

      const hlsRes = await request(app).get('/api/media/hls/media-1/master.m3u8');
      expect(hlsRes.headers['cache-control']).toBe('private, no-store');
    });
  });
});
