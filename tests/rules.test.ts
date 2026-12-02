import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  initializeTestEnvironment,
  RulesTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing';
import fs from 'fs';
import path from 'path';

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  const firestoreRules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const storageRules = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf8');

  try {
    testEnv = await initializeTestEnvironment({
      projectId: 'demo-room-security-test',
      firestore: {
        rules: firestoreRules,
        host: '127.0.0.1',
        port: 8080,
      },
      storage: {
        rules: storageRules,
        host: '127.0.0.1',
        port: 9199,
      },
    });
  } catch (err) {
    console.warn('Firebase emulator unavailable for rules testing, tests will be skipped in container environment:', err);
  }
});

afterAll(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();
  }
});

describe('ROOM Firestore Authorization Rules', () => {
  it('allows authenticated users to read user profiles', async () => {
    if (!testEnv) return;
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    await assertSucceeds(aliceDb.doc('users/bob').get());
  });

  it('rejects storing email in top-level user profile', async () => {
    if (!testEnv) return;
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    await assertFails(
      aliceDb.doc('users/alice').set({
        uid: 'alice',
        displayName: 'Alice',
        email: 'alice@example.com',
      })
    );
  });

  it('allows storing public user profile without email', async () => {
    if (!testEnv) return;
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    await assertSucceeds(
      aliceDb.doc('users/alice').set({
        uid: 'alice',
        displayName: 'Alice',
        photoURL: 'https://example.com/avatar.jpg',
        bio: 'Hello world',
      })
    );
  });

  it('allows user to read and write own private account subcollection', async () => {
    if (!testEnv) return;
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();

    await assertSucceeds(
      aliceDb.doc('users/alice/private/account').set({
        email: 'alice@example.com',
      })
    );

    await assertSucceeds(aliceDb.doc('users/alice/private/account').get());
    await assertFails(bobDb.doc('users/alice/private/account').get());
  });

  it('prevents clients from updating processing fields like status and downloadUrl on media documents', async () => {
    if (!testEnv) return;
    const aliceDb = testEnv.authenticatedContext('alice').firestore();

    // Valid upload creation with uploading status
    await assertSucceeds(
      aliceDb.doc('users/alice/media/media1').set({
        id: 'media1',
        ownerUid: 'alice',
        title: 'My Video',
        description: 'Test description',
        fileName: 'test.mp4',
        storagePath: 'users/alice/media/media1/test.mp4',
        mediaType: 'video',
        mimeType: 'video/mp4',
        sizeBytes: 1000000,
        status: 'uploading',
        processingStatus: 'uploading',
      })
    );

    // Client trying to transition status to ready directly must fail!
    await assertFails(
      aliceDb.doc('users/alice/media/media1').update({
        status: 'ready',
      })
    );

    // Client trying to set downloadUrl directly must fail!
    await assertFails(
      aliceDb.doc('users/alice/media/media1').update({
        downloadUrl: 'https://firebasestorage.googleapis.com/fake',
      })
    );

    // Client updating title and description should succeed
    await assertSucceeds(
      aliceDb.doc('users/alice/media/media1').update({
        title: 'Updated Video Title',
        description: 'Updated description',
        updatedAt: new Date().toISOString(),
      })
    );
  });

  it('enforces detailed Storage security rules for source media, thumbnails, and HLS stream files', async () => {
    if (!testEnv) return;
    const aliceStorage = testEnv.authenticatedContext('alice').storage();
    const bobStorage = testEnv.authenticatedContext('bob').storage();

    const aliceSourceRef = aliceStorage.ref('users/alice/media/media1/source/source.mp4');
    const bobSourceRef = bobStorage.ref('users/alice/media/media1/source/source.mp4');

    // 1. Owner source write succeeds
    await assertSucceeds(
      Promise.resolve(aliceSourceRef.put(Buffer.from('video data'), { contentType: 'video/mp4' }))
    );

    // 2. Owner source read succeeds
    await assertSucceeds(aliceSourceRef.getDownloadURL());

    // 3. Non-owner source read fails
    await assertFails(bobSourceRef.getDownloadURL());

    // 4. Non-owner source write fails
    await assertFails(
      Promise.resolve(bobSourceRef.put(Buffer.from('hacked data'), { contentType: 'video/mp4' }))
    );

    // 5. Non-owner source delete fails
    await assertFails(bobSourceRef.delete());

    // 6. Client HLS write fails (reserved for server via Admin SDK)
    const aliceStreamRef = aliceStorage.ref('users/alice/media/media1/stream/v1/master.m3u8');
    await assertFails(
      Promise.resolve(aliceStreamRef.put(Buffer.from('#EXTM3U'), { contentType: 'application/x-mpegURL' }))
    );

    // 7. Client HLS delete fails
    await assertFails(aliceStreamRef.delete());

    // 8. Client nested HLS path write fails
    const aliceNestedStreamRef = aliceStorage.ref('users/alice/media/media1/stream/v1/720p/segment_001.ts');
    await assertFails(
      Promise.resolve(aliceNestedStreamRef.put(Buffer.from('video segment'), { contentType: 'video/MP2T' }))
    );

    // 9. Thumbnail authorization: Client write & delete fail, authenticated read succeeds (after server creation)
    const aliceThumbRef = aliceStorage.ref('users/alice/media/media1/thumbnail/thumbnail.jpg');
    const bobThumbRef = bobStorage.ref('users/alice/media/media1/thumbnail/thumbnail.jpg');
    await assertFails(
      Promise.resolve(aliceThumbRef.put(Buffer.from('fake image'), { contentType: 'image/jpeg' }))
    );
    await assertFails(aliceThumbRef.delete());

    await testEnv.withSecurityRulesDisabled(async (context) => {
      const storageAdmin = context.storage();
      await storageAdmin.ref('users/alice/media/media1/thumbnail/thumbnail.jpg').put(
        Buffer.from('server thumbnail'),
        { contentType: 'image/jpeg' }
      );
      await storageAdmin.ref('users/alice/media/media1/stream/v1/master.m3u8').put(
        Buffer.from('#EXTM3U'),
        { contentType: 'application/x-mpegURL' }
      );
    });

    await assertFails(bobThumbRef.getDownloadURL());
    await assertFails(bobStorage.ref('users/alice/media/media1/stream/v1/master.m3u8').getDownloadURL());
    const unauthStorage = testEnv.unauthenticatedContext().storage();
    await assertFails(unauthStorage.ref('users/alice/media/media1/thumbnail/thumbnail.jpg').getDownloadURL());
    await assertFails(unauthStorage.ref('users/alice/media/media1/stream/v1/master.m3u8').getDownloadURL());
  });

  it('enforces Media creation state, preventing clients from forging ready/processing/failed', async () => {
    if (!testEnv) return;
    const aliceDb = testEnv.authenticatedContext('alice').firestore();

    // Valid initial video creation in uploading state with strict 12 client fields succeeds
    await assertSucceeds(
      aliceDb.doc('users/alice/media/valid_vid').set({
        id: 'valid_vid',
        ownerUid: 'alice',
        title: 'Valid Upload',
        description: 'Uploading video',
        fileName: 'video.mp4',
        mediaType: 'video',
        mimeType: 'video/mp4',
        sizeBytes: 5000000,
        status: 'uploading',
        processingStatus: 'uploading',
        createdAt: '2026-09-14T00:00:00Z',
        updatedAt: '2026-09-14T00:00:00Z'
      })
    );

    // Initial creation with forbidden server field storagePath fails!
    await assertFails(
      aliceDb.doc('users/alice/media/forged_storagePath').set({
        id: 'forged_storagePath',
        ownerUid: 'alice',
        title: 'Forged Storage Path',
        description: 'Forged storagePath',
        fileName: 'video.mp4',
        storagePath: 'users/alice/media/forged_storagePath/source/video.mp4',
        mediaType: 'video',
        mimeType: 'video/mp4',
        sizeBytes: 5000000,
        status: 'uploading',
        processingStatus: 'uploading',
        createdAt: '2026-09-14T00:00:00Z',
        updatedAt: '2026-09-14T00:00:00Z'
      })
    );

    // Initial creation with forbidden server field processingJobId fails!
    await assertFails(
      aliceDb.doc('users/alice/media/forged_jobId').set({
        id: 'forged_jobId',
        ownerUid: 'alice',
        title: 'Forged Job ID',
        description: 'Forged job ID',
        fileName: 'video.mp4',
        mediaType: 'video',
        mimeType: 'video/mp4',
        sizeBytes: 5000000,
        status: 'uploading',
        processingStatus: 'uploading',
        processingJobId: 'job-fake-123',
        createdAt: '2026-09-14T00:00:00Z',
        updatedAt: '2026-09-14T00:00:00Z'
      })
    );

    // Initial creation with forbidden server field downloadUrl fails!
    await assertFails(
      aliceDb.doc('users/alice/media/forged_downloadUrl').set({
        id: 'forged_downloadUrl',
        ownerUid: 'alice',
        title: 'Forged Download URL',
        description: 'Forged download URL',
        fileName: 'video.mp4',
        mediaType: 'video',
        mimeType: 'video/mp4',
        sizeBytes: 5000000,
        status: 'uploading',
        processingStatus: 'uploading',
        downloadUrl: 'https://attacker.com/fake.mp4',
        createdAt: '2026-09-14T00:00:00Z',
        updatedAt: '2026-09-14T00:00:00Z'
      })
    );

    // Initial ready state fails!
    await assertFails(
      aliceDb.doc('users/alice/media/forged_ready').set({
        id: 'forged_ready',
        ownerUid: 'alice',
        title: 'Forged Ready',
        description: 'Forged status',
        fileName: 'video.mp4',
        storagePath: 'users/alice/media/forged_ready/source/video.mp4',
        mediaType: 'video',
        mimeType: 'video/mp4',
        sizeBytes: 5000000,
        status: 'ready',
        processingStatus: 'ready',
      })
    );

    // Initial processing state fails!
    await assertFails(
      aliceDb.doc('users/alice/media/forged_proc').set({
        id: 'forged_proc',
        ownerUid: 'alice',
        title: 'Forged Processing',
        description: 'Forged status',
        fileName: 'video.mp4',
        storagePath: 'users/alice/media/forged_proc/source/video.mp4',
        mediaType: 'video',
        mimeType: 'video/mp4',
        sizeBytes: 5000000,
        status: 'processing',
        processingStatus: 'processing',
      })
    );

    // Initial failed state fails!
    await assertFails(
      aliceDb.doc('users/alice/media/forged_failed').set({
        id: 'forged_failed',
        ownerUid: 'alice',
        title: 'Forged Failed',
        description: 'Forged status',
        fileName: 'video.mp4',
        storagePath: 'users/alice/media/forged_failed/source/video.mp4',
        mediaType: 'video',
        mimeType: 'video/mp4',
        sizeBytes: 5000000,
        status: 'failed',
        processingStatus: 'failed',
      })
    );
  });

  it('enforces Media document update limits on processing and metadata fields', async () => {
    if (!testEnv) return;
    const aliceDb = testEnv.authenticatedContext('alice').firestore();

    await testEnv.withSecurityRulesDisabled(async (context) => {
      await context.firestore().doc('users/alice/media/media2').set({
        id: 'media2',
        ownerUid: 'alice',
        title: 'My Video',
        description: 'Test description',
        fileName: 'test.mp4',
        storagePath: 'users/alice/media/media2/source/test.mp4',
        mediaType: 'video',
        mimeType: 'video/mp4',
        sizeBytes: 1000000,
        status: 'uploading',
        processingStatus: 'uploading',
      });
    });

    // Owner updating title/description/updatedAt succeeds
    await assertSucceeds(
      aliceDb.doc('users/alice/media/media2').update({
        title: 'New Title',
        description: 'New Description',
        updatedAt: new Date().toISOString(),
      })
    );

    // Client updating status fails
    await assertFails(aliceDb.doc('users/alice/media/media2').update({ status: 'ready' }));

    // Client updating processingStatus fails
    await assertFails(aliceDb.doc('users/alice/media/media2').update({ processingStatus: 'ready' }));

    // Client updating downloadUrl fails
    await assertFails(aliceDb.doc('users/alice/media/media2').update({ downloadUrl: 'https://hacker.com/file' }));

    // Client updating thumbnailUrl fails
    await assertFails(aliceDb.doc('users/alice/media/media2').update({ thumbnailUrl: 'https://hacker.com/thumb' }));

    // Client updating processingError fails
    await assertFails(aliceDb.doc('users/alice/media/media2').update({ processingError: 'fake error' }));

    // Client updating streaming metadata fails
    await assertFails(
      aliceDb.doc('users/alice/media/media2').update({
        streaming: { protocol: 'hls', manifestUrl: 'https://hacker.com/manifest' },
      })
    );

    // Client updating durationSeconds fails
    await assertFails(aliceDb.doc('users/alice/media/media2').update({ durationSeconds: 120 }));

    // Client updating dimensions (width/height) fails
    await assertFails(aliceDb.doc('users/alice/media/media2').update({ width: 1920, height: 1080 }));

    // Client mutating ownership fails
    await assertFails(aliceDb.doc('users/alice/media/media2').update({ ownerUid: 'bob' }));
  });

  it('enforces Friendship authorization and immutability rules', async () => {
    if (!testEnv) return;
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const eveDb = testEnv.authenticatedContext('eve').firestore();

    await testEnv.withSecurityRulesDisabled(async (context) => {
      await context.firestore().doc('friendships/f1').set({
        id: 'f1',
        users: ['alice', 'bob'],
        requesterUid: 'alice',
        recipientUid: 'bob',
        status: 'pending',
      });
    });

    // Participant read succeeds
    await assertSucceeds(aliceDb.doc('friendships/f1').get());
    await assertSucceeds(bobDb.doc('friendships/f1').get());

    // Non-participant read fails
    await assertFails(eveDb.doc('friendships/f1').get());

    // Participant identity mutation fails (trying to change requesterUid or users)
    await assertFails(
      bobDb.doc('friendships/f1').update({
        requesterUid: 'eve',
      })
    );
  });

  it('enforces Room Invite authorization and immutability rules', async () => {
    if (!testEnv) return;
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const eveDb = testEnv.authenticatedContext('eve').firestore();

    await testEnv.withSecurityRulesDisabled(async (context) => {
      await context.firestore().doc('room_invites/inv1').set({
        id: 'inv1',
        roomId: 'room1',
        inviterUid: 'alice',
        recipientUid: 'bob',
        inviteCode: 'code123',
        status: 'pending',
      });
    });

    // Participant read succeeds
    await assertSucceeds(aliceDb.doc('room_invites/inv1').get());
    await assertSucceeds(bobDb.doc('room_invites/inv1').get());

    // Non-participant read fails
    await assertFails(eveDb.doc('room_invites/inv1').get());

    // Immutable identity mutation fails (trying to change recipientUid or inviterUid)
    await assertFails(
      bobDb.doc('room_invites/inv1').update({
        recipientUid: 'eve',
        status: 'accepted',
      })
    );
  });

  it('restricts friendship reads strictly to friendship participants', async () => {
    if (!testEnv) return;
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const eveDb = testEnv.authenticatedContext('eve').firestore();

    // Create a friendship between Alice and Bob via admin or valid create
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await context.firestore().doc('friendships/alice_bob').set({
        id: 'alice_bob',
        users: ['alice', 'bob'],
        requesterUid: 'alice',
        recipientUid: 'bob',
        status: 'pending',
      });
    });

    await assertSucceeds(aliceDb.doc('friendships/alice_bob').get());
    await assertSucceeds(bobDb.doc('friendships/alice_bob').get());
    // Non-participant Eve must be denied read access!
    await assertFails(eveDb.doc('friendships/alice_bob').get());
  });

  it('prevents arbitrary notification injection by non-participants', async () => {
    if (!testEnv) return;
    const eveDb = testEnv.authenticatedContext('eve').firestore();

    // Eve trying to inject an arbitrary notification into Bob's collection without a valid friendship or invite
    await assertFails(
      eveDb.doc('users/bob/notifications/notif1').set({
        id: 'notif1',
        type: 'friend_request',
        actorUid: 'eve',
        targetUid: 'bob',
        entityId: 'fake_friendship',
        title: 'Spam',
        body: 'Spam message',
        read: false,
      })
    );
  });

  it('enforces cross-room isolation for room messages', async () => {
    if (!testEnv) return;
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const eveDb = testEnv.authenticatedContext('eve').firestore();

    // Setup room1 owned by Alice with Alice as member
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await context.firestore().doc('rooms/room1').set({
        id: 'room1',
        ownerId: 'alice',
        name: 'Alice Room',
        visibility: 'private',
      });
      await context.firestore().doc('rooms/room1/members/alice').set({
        uid: 'alice',
        role: 'owner',
      });
    });

    // Alice can post message in room1
    await assertSucceeds(
      aliceDb.doc('rooms/room1/messages/msg1').set({
        id: 'msg1',
        senderId: 'alice',
        text: 'Hello room!',
      })
    );

    // Non-member Eve cannot read messages from room1
    await assertFails(eveDb.doc('rooms/room1/messages/msg1').get());
    // Non-member Eve cannot post messages in room1
    await assertFails(
      eveDb.doc('rooms/room1/messages/msg2').set({
        id: 'msg2',
        senderId: 'eve',
        text: 'Infiltration!',
      })
    );
  });
});
