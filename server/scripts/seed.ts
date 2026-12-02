import dotenv from 'dotenv';
dotenv.config();

import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectToMongoDB } from '../database/connection';
import {
  UserModel,
  RoomModel,
  RoomMemberModel,
  MessageModel,
  FriendshipModel,
  RoomInviteModel,
  NotificationModel,
  MediaItemModel,
  MediaShareModel,
  WatchlistItemModel,
  PlaybackQueueItemModel,
  GroupVoteModel,
  GroupVoteResponseModel,
  WhiteboardStrokeModel,
  StickyNoteModel,
  SharedMemoryModel,
  UserSettingsModel,
  UserSessionModel,
  AuditLogModel,
} from '../models';

async function seed() {
  console.log('🚀 Starting ROOM MongoDB Production Seeding...');
  const conn = await connectToMongoDB();
  console.log(` Connected to MongoDB: ${conn.connection.name}`);

  // Clear existing collections for a clean, deterministic seed
  console.log('🧹 Purging old collections in room_production...');
  await Promise.all([
    UserModel.deleteMany({}),
    RoomModel.deleteMany({}),
    RoomMemberModel.deleteMany({}),
    MessageModel.deleteMany({}),
    FriendshipModel.deleteMany({}),
    RoomInviteModel.deleteMany({}),
    NotificationModel.deleteMany({}),
    MediaItemModel.deleteMany({}),
    MediaShareModel.deleteMany({}),
    WatchlistItemModel.deleteMany({}),
    PlaybackQueueItemModel.deleteMany({}),
    GroupVoteModel.deleteMany({}),
    GroupVoteResponseModel.deleteMany({}),
    WhiteboardStrokeModel.deleteMany({}),
    StickyNoteModel.deleteMany({}),
    SharedMemoryModel.deleteMany({}),
    UserSettingsModel.deleteMany({}),
    UserSessionModel.deleteMany({}),
    AuditLogModel.deleteMany({}),
  ]);
  console.log('✨ Purge completed.');

  // 1. USERS
  console.log('👤 Seeding core user accounts...');
  const adminHash = await bcrypt.hash('AdminPass123!', 10);
  const userHash = await bcrypt.hash('UserPass123!', 10);

  const admin: any = await UserModel.create({
    username: 'admin',
    usernameLower: 'admin',
    displayName: 'System Administrator',
    email: 'admin@room.internal',
    emailVerified: true,
    passwordHash: adminHash,
    bio: 'Lead Platform Architect & Security Invigilator for ROOM Social Watch Platform.',
    photoURL: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
    role: 'admin',
    accountStatus: 'active',
  });

  const alice: any = await UserModel.create({
    username: 'alice',
    usernameLower: 'alice',
    displayName: 'Alice Walker',
    email: 'alice@room.internal',
    emailVerified: true,
    passwordHash: userHash,
    bio: 'Cinema buff, sci-fi enthusiast, and community moderator.',
    photoURL: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150',
    role: 'standard',
    accountStatus: 'active',
  });

  const bob: any = await UserModel.create({
    username: 'bob',
    usernameLower: 'bob',
    displayName: 'Bob Chen',
    email: 'bob@room.internal',
    emailVerified: true,
    passwordHash: userHash,
    bio: 'Tech lead & indie documentary fan.',
    photoURL: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150',
    role: 'standard',
    accountStatus: 'active',
  });

  const charlie: any = await UserModel.create({
    username: 'charlie',
    usernameLower: 'charlie',
    displayName: 'Charlie Davis',
    email: 'charlie@room.internal',
    emailVerified: true,
    passwordHash: userHash,
    bio: 'Sound designer & anime reviewer.',
    photoURL: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150',
    role: 'standard',
    accountStatus: 'active',
  });

  console.log(` Created 4 users: ${admin.email}, ${alice.email}, ${bob.email}, ${charlie.email}`);

  // 2. USER SETTINGS
  console.log('⚙️ Creating user settings...');
  await Promise.all([
    UserSettingsModel.create({
      userId: admin._id.toString(),
      theme: 'amber',
      volume: 90,
      notificationsEnabled: true,
    }),
    UserSettingsModel.create({
      userId: alice._id.toString(),
      theme: 'violet',
      volume: 80,
      notificationsEnabled: true,
    }),
    UserSettingsModel.create({
      userId: bob._id.toString(),
      theme: 'cyan',
      volume: 85,
      notificationsEnabled: true,
    }),
    UserSettingsModel.create({
      userId: charlie._id.toString(),
      theme: 'emerald',
      volume: 70,
      notificationsEnabled: false,
    }),
  ]);

  // 3. MEDIA ITEMS
  console.log('🎬 Seeding media items...');
  const bunnyMedia: any = await MediaItemModel.create({
    ownerId: admin._id,
    title: 'Big Buck Bunny 4K HDR',
    description: 'Open-source animated short film by the Blender Institute.',
    category: 'Movie',
    sourceType: 'custom',
    storagePath: `users/${admin._id}/media/bunny-4k/source/bunny.mp4`,
    processingStatus: 'ready',
    processingJobId: 'job-bunny-001',
    thumbnailPath: `users/${admin._id}/media/bunny-4k/thumbnail.jpg`,
    manifestPath: `users/${admin._id}/media/bunny-4k/master.m3u8`,
    videoUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    duration: '9:56',
    durationSeconds: 596,
  });

  const elephantsMedia: any = await MediaItemModel.create({
    ownerId: alice._id,
    title: 'Elephants Dream (Sci-Fi Edition)',
    description: 'The world first open-movie 3D animated film.',
    category: 'Sci-Fi',
    sourceType: 'custom',
    storagePath: `users/${alice._id}/media/elephants-dream/source/elephants.mp4`,
    processingStatus: 'ready',
    processingJobId: 'job-elephants-002',
    thumbnailPath: `users/${alice._id}/media/elephants-dream/thumbnail.jpg`,
    manifestPath: `users/${alice._id}/media/elephants-dream/master.m3u8`,
    videoUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    duration: '10:54',
    durationSeconds: 654,
  });

  const sintelMedia: any = await MediaItemModel.create({
    ownerId: bob._id,
    title: 'Sintel Fantasy Epic',
    description: 'A lonely young woman searches for a baby dragon.',
    category: 'Fantasy',
    sourceType: 'custom',
    storagePath: `users/${bob._id}/media/sintel/source/sintel.mp4`,
    processingStatus: 'ready',
    processingJobId: 'job-sintel-003',
    thumbnailPath: `users/${bob._id}/media/sintel/thumbnail.jpg`,
    manifestPath: `users/${bob._id}/media/sintel/master.m3u8`,
    videoUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    duration: '14:48',
    durationSeconds: 888,
  });

  // 4. ROOMS
  console.log('📺 Seeding synchronized social rooms...');
  const cyberpunkRoom: any = await RoomModel.create({
    name: 'Cyberpunk Cinema Clubhouse',
    ownerId: admin._id,
    inviteCode: 'CYBER77',
    visibility: 'public',
    theme: 'amber',
    activeMediaId: bunnyMedia._id,
    isPlaying: true,
    currentTime: 142.5,
    playbackRevision: Date.now(),
    playbackUpdatedAt: new Date(),
    activeMedia: {
      id: bunnyMedia._id.toString(),
      title: bunnyMedia.title,
      description: bunnyMedia.description,
      category: bunnyMedia.category,
      duration: bunnyMedia.duration,
      videoUrl: bunnyMedia.videoUrl,
      sourceType: bunnyMedia.sourceType,
    },
  });

  const animeRoom: any = await RoomModel.create({
    name: 'Anime & Chill Sanctuary',
    ownerId: alice._id,
    inviteCode: 'ANIME26',
    visibility: 'public',
    theme: 'violet',
    activeMediaId: elephantsMedia._id,
    isPlaying: false,
    currentTime: 45.0,
    playbackRevision: Date.now(),
    playbackUpdatedAt: new Date(),
    activeMedia: {
      id: elephantsMedia._id.toString(),
      title: elephantsMedia.title,
      description: elephantsMedia.description,
      category: elephantsMedia.category,
      duration: elephantsMedia.duration,
      videoUrl: elephantsMedia.videoUrl,
      sourceType: elephantsMedia.sourceType,
    },
  });

  const privateLab: any = await RoomModel.create({
    name: 'Private Screenplay Lab',
    ownerId: bob._id,
    inviteCode: 'SECRET9',
    visibility: 'private',
    theme: 'cyan',
    activeMediaId: sintelMedia._id,
    isPlaying: false,
    currentTime: 0,
    playbackRevision: Date.now(),
    playbackUpdatedAt: new Date(),
  });

  // 5. ROOM MEMBERS
  console.log('👥 Adding room members...');
  await Promise.all([
    // Cyberpunk Room: Admin (host), Alice, Bob
    RoomMemberModel.create({
      roomId: cyberpunkRoom._id,
      userId: admin._id,
      role: 'host',
      presence: 'online',
      status: 'watching',
      displayName: admin.displayName,
      photoURL: admin.photoURL,
    }),
    RoomMemberModel.create({
      roomId: cyberpunkRoom._id,
      userId: alice._id,
      role: 'member',
      presence: 'online',
      status: 'watching',
      displayName: alice.displayName,
      photoURL: alice.photoURL,
    }),
    RoomMemberModel.create({
      roomId: cyberpunkRoom._id,
      userId: bob._id,
      role: 'member',
      presence: 'online',
      status: 'idle',
      displayName: bob.displayName,
      photoURL: bob.photoURL,
    }),

    // Anime Room: Alice (host), Charlie
    RoomMemberModel.create({
      roomId: animeRoom._id,
      userId: alice._id,
      role: 'host',
      presence: 'online',
      status: 'watching',
      displayName: alice.displayName,
      photoURL: alice.photoURL,
    }),
    RoomMemberModel.create({
      roomId: animeRoom._id,
      userId: charlie._id,
      role: 'member',
      presence: 'online',
      status: 'watching',
      displayName: charlie.displayName,
      photoURL: charlie.photoURL,
    }),

    // Private Lab: Bob (host)
    RoomMemberModel.create({
      roomId: privateLab._id,
      userId: bob._id,
      role: 'host',
      presence: 'online',
      status: 'idle',
      displayName: bob.displayName,
      photoURL: bob.photoURL,
    }),
  ]);

  // 6. MEDIA SHARES
  console.log('🔒 Authorizing private media shares...');
  await Promise.all([
    MediaShareModel.create({
      roomId: cyberpunkRoom._id,
      mediaId: bunnyMedia._id,
      ownerId: admin._id,
      sharedBy: admin._id,
      active: true,
    }),
    MediaShareModel.create({
      roomId: animeRoom._id,
      mediaId: elephantsMedia._id,
      ownerId: alice._id,
      sharedBy: alice._id,
      active: true,
    }),
    MediaShareModel.create({
      roomId: privateLab._id,
      mediaId: sintelMedia._id,
      ownerId: bob._id,
      sharedBy: bob._id,
      active: true,
    }),
  ]);

  // 7. CHAT MESSAGES
  console.log('💬 Seeding chat streams...');
  await Promise.all([
    MessageModel.create({
      roomId: cyberpunkRoom._id,
      senderId: admin._id,
      senderDisplayName: admin.displayName,
      senderPhotoURL: admin.photoURL,
      message: 'Welcome everyone to the Cyberpunk Cinema stream! Live sync is active on MongoDB.',
      messageType: 'text',
    }),
    MessageModel.create({
      roomId: cyberpunkRoom._id,
      senderId: alice._id,
      senderDisplayName: alice.displayName,
      senderPhotoURL: alice.photoURL,
      message: 'The 4K stream looks crystal clear! Love this player.',
      messageType: 'text',
    }),
    MessageModel.create({
      roomId: cyberpunkRoom._id,
      senderId: bob._id,
      senderDisplayName: bob.displayName,
      senderPhotoURL: bob.photoURL,
      message: 'Audio levels are balanced perfectly through LiveKit.',
      messageType: 'text',
    }),
    MessageModel.create({
      roomId: animeRoom._id,
      senderId: alice._id,
      senderDisplayName: alice.displayName,
      senderPhotoURL: alice.photoURL,
      message: 'Starting the animated short now!',
      messageType: 'text',
    }),
  ]);

  // 8. FRIENDSHIPS
  console.log('🤝 Seeding mutual friendships...');
  const pair1 = [admin._id.toString(), alice._id.toString()].sort();
  const pair2 = [alice._id.toString(), bob._id.toString()].sort();
  const pair3 = [alice._id.toString(), charlie._id.toString()].sort();

  await Promise.all([
    FriendshipModel.create({
      requesterId: admin._id,
      recipientId: alice._id,
      users: pair1,
      status: 'accepted',
    }),
    FriendshipModel.create({
      requesterId: alice._id,
      recipientId: bob._id,
      users: pair2,
      status: 'accepted',
    }),
    FriendshipModel.create({
      requesterId: charlie._id,
      recipientId: alice._id,
      users: pair3,
      status: 'accepted',
    }),
  ]);

  // 9. NOTIFICATIONS
  console.log('🔔 Creating user notifications...');
  await Promise.all([
    NotificationModel.create({
      targetUserId: alice._id,
      actorUserId: admin._id,
      actorName: admin.displayName,
      actorAvatar: admin.photoURL,
      type: 'room_invite',
      title: 'Room Invitation',
      body: 'System Administrator invited you to join Cyberpunk Cinema Clubhouse',
      relatedEntityId: cyberpunkRoom._id.toString(),
      read: false,
    }),
    NotificationModel.create({
      targetUserId: bob._id,
      actorUserId: alice._id,
      actorName: alice.displayName,
      actorAvatar: alice.photoURL,
      type: 'friend_request_accepted',
      title: 'Friend Request Accepted',
      body: 'Alice Walker accepted your friend request.',
      relatedEntityId: alice._id.toString(),
      read: true,
    }),
  ]);

  // 10. WATCHLIST & QUEUES
  console.log('📑 Seeding watchlist and playback queue...');
  await Promise.all([
    WatchlistItemModel.create({
      roomId: cyberpunkRoom._id.toString(),
      mediaId: elephantsMedia._id.toString(),
      title: elephantsMedia.title,
      duration: elephantsMedia.duration,
      category: elephantsMedia.category,
      videoUrl: elephantsMedia.videoUrl,
      addedByUid: alice._id.toString(),
      addedBy: alice.displayName,
      orderIndex: 0,
      media: elephantsMedia.toJSON(),
    }),
    PlaybackQueueItemModel.create({
      roomId: cyberpunkRoom._id.toString(),
      addedByUid: admin._id.toString(),
      addedBy: admin.displayName,
      mediaId: sintelMedia._id.toString(),
      title: sintelMedia.title,
      duration: sintelMedia.duration,
      category: sintelMedia.category,
      videoUrl: sintelMedia.videoUrl,
      position: 0,
      media: sintelMedia.toJSON(),
    }),
  ]);

  // 11. POLLS & VOTING
  console.log('🗳️ Seeding group voting session...');
  const poll: any = await GroupVoteModel.create({
    roomId: cyberpunkRoom._id.toString(),
    question: 'What genre should we stream for tomorrow midnight screening?',
    endsInSeconds: 300,
    totalVotes: 3,
    status: 'active',
    options: [
      { id: 'opt-scifi', title: 'Cyberpunk & Sci-Fi Classics', votes: 2 },
      { id: 'opt-thriller', title: 'Psychological Thriller', votes: 1 },
      { id: 'opt-anime', title: 'Studio Ghibli Retrospective', votes: 0 },
    ],
  });

  await Promise.all([
    GroupVoteResponseModel.create({
      sessionId: poll._id,
      roomId: cyberpunkRoom._id,
      userId: admin._id,
      userDisplayName: admin.displayName,
      optionId: 'opt-scifi',
    }),
    GroupVoteResponseModel.create({
      sessionId: poll._id,
      roomId: cyberpunkRoom._id,
      userId: alice._id,
      userDisplayName: alice.displayName,
      optionId: 'opt-scifi',
    }),
    GroupVoteResponseModel.create({
      sessionId: poll._id,
      roomId: cyberpunkRoom._id,
      userId: bob._id,
      userDisplayName: bob.displayName,
      optionId: 'opt-thriller',
    }),
  ]);

  // 12. WHITEBOARD & STICKY NOTES
  console.log('🎨 Seeding collaborative whiteboard & notes...');
  await Promise.all([
    WhiteboardStrokeModel.create({
      roomId: cyberpunkRoom._id,
      userId: admin._id,
      tool: 'pen',
      color: '#f26419',
      width: 4,
      points: [
        { x: 100, y: 150 },
        { x: 120, y: 160 },
        { x: 150, y: 175 },
      ],
    }),
    StickyNoteModel.create({
      roomId: cyberpunkRoom._id.toString(),
      userId: alice._id.toString(),
      text: 'Remember to pause at 04:30 to discuss the color grading!',
      color: '#fef08a',
      x: 300,
      y: 220,
    }),
  ]);

  // 13. SHARED MEMORIES
  console.log('📸 Seeding shared memories...');
  await SharedMemoryModel.create({
    userId: alice._id.toString(),
    roomId: cyberpunkRoom._id.toString(),
    roomName: cyberpunkRoom.name,
    title: 'Cyberpunk Stream Opening Night',
    date: new Date().toLocaleDateString(),
    imageUrl: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=800',
    tags: ['cyberpunk', 'premiere', 'community'],
    likesCount: 3,
    comments: [
      {
        id: 'c1',
        author: admin.displayName,
        avatar: admin.photoURL,
        text: 'Incredible turnout! Looking forward to the next one.',
        timestamp: new Date().toLocaleTimeString(),
      },
    ],
  });

  // 14. INITIAL AUDIT LOGS
  console.log('📜 Initializing system audit logs...');
  await Promise.all([
    AuditLogModel.create({
      action: 'CREATE',
      collectionName: 'users',
      documentId: admin._id.toString(),
      userId: admin._id.toString(),
      details: { email: admin.email, role: admin.role },
      status: 'success',
      executionDurationMs: 12,
    }),
    AuditLogModel.create({
      action: 'CREATE',
      collectionName: 'rooms',
      documentId: cyberpunkRoom._id.toString(),
      userId: admin._id.toString(),
      details: { name: cyberpunkRoom.name, inviteCode: cyberpunkRoom.inviteCode },
      status: 'success',
      executionDurationMs: 8,
    }),
    AuditLogModel.create({
      action: 'AUTH',
      collectionName: 'userSessions',
      documentId: admin._id.toString(),
      userId: admin._id.toString(),
      details: { event: 'SEED_INITIALIZATION_SUCCESS' },
      status: 'success',
      executionDurationMs: 4,
    }),
  ]);

  console.log('✅ ROOM MongoDB Production Seeding Successfully Completed!');
  console.log('----------------------------------------------------');
  console.log('🔑 Credentials Summary:');
  console.log('   Admin:   admin@room.internal   / AdminPass123!');
  console.log('   Alice:   alice@room.internal   / UserPass123!');
  console.log('   Bob:     bob@room.internal     / UserPass123!');
  console.log('   Charlie: charlie@room.internal / UserPass123!');
  console.log('----------------------------------------------------');
  await mongoose.disconnect();
  process.exit(0);
}

seed().catch((err) => {
  console.error('❌ Seeding failed with error:', err);
  process.exit(1);
});
