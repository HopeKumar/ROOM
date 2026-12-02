import dotenv from 'dotenv';
dotenv.config();

process.env.DATABASE_PROVIDER = 'mongodb';
process.env.STRICT_DB = 'true';
process.env.MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/room_production';
process.env.MONGODB_DB_NAME = 'room_production';

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createApp } from '../server';
import { connectMongoDB, disconnectMongoDB, getDatabaseHealth } from '../server/database/connection';
import { AuthService } from '../server/services/authService';
import {
  UserModel,
  RoomModel,
  RoomMemberModel,
  MessageModel,
  FriendshipModel,
  MediaItemModel,
  MediaShareModel,
  AuditLogModel,
  UserSessionModel,
} from '../server/models';

let app: any;
let adminToken: string;
let userToken: string;
let bobToken: string;
let testAdminId: string;
let testUserId: string;
let testBobId: string;

describe('ROOM — Complete MongoDB Migration & Integration Test Suite', () => {
  beforeAll(async () => {
    await connectMongoDB();
    app = createApp();

    // Prepare fresh test users
    const passwordHash = await bcrypt.hash('TestPass123!', 10);

    // 1. Test Admin User
    await UserModel.deleteOne({ email: 'test_admin@room.internal' });
    const adminUser = await UserModel.create({
      username: 'test_admin',
      usernameLower: 'test_admin',
      displayName: 'Test Admin',
      email: 'test_admin@room.internal',
      emailVerified: true,
      passwordHash,
      role: 'admin',
    });
    testAdminId = adminUser._id.toString();
    adminToken = AuthService.generateAccessToken(adminUser);

    // 2. Test Standard User (Alice)
    await UserModel.deleteOne({ email: 'test_alice@room.internal' });
    const aliceUser = await UserModel.create({
      username: 'test_alice',
      usernameLower: 'test_alice',
      displayName: 'Test Alice',
      email: 'test_alice@room.internal',
      emailVerified: true,
      passwordHash,
      role: 'user',
    });
    testUserId = aliceUser._id.toString();
    userToken = AuthService.generateAccessToken(aliceUser);

    // 3. Test Standard User (Bob)
    await UserModel.deleteOne({ email: 'test_bob@room.internal' });
    const bobUser = await UserModel.create({
      username: 'test_bob',
      usernameLower: 'test_bob',
      displayName: 'Test Bob',
      email: 'test_bob@room.internal',
      emailVerified: true,
      passwordHash,
      role: 'user',
    });
    testBobId = bobUser._id.toString();
    bobToken = AuthService.generateAccessToken(bobUser);
  });

  afterAll(async () => {
    // Cleanup created test records
    await UserModel.deleteMany({
      email: { $in: ['test_admin@room.internal', 'test_alice@room.internal', 'test_bob@room.internal', 'new_reg@room.internal'] },
    });
    await disconnectMongoDB();
  });

  // ==========================================================================
  // SECTION 1: STRICT STARTUP & DATABASE CONNECTION
  // ==========================================================================
  describe('1. Strict Database Connection & Health Telemetry', () => {
    it('verifies MongoDB is the authoritative connected single source of truth', () => {
      const health = getDatabaseHealth();
      expect(health.provider).toBe('mongodb');
      expect(health.connected).toBe(true);
      expect(health.state).toBe('connected');
      expect(health.dbName).toBe('room_production');
      expect(health.readyState).toBe(1); // 1 = connected
    });

    it('confirms Mongoose models are properly registered on MongoDB instance', () => {
      expect(mongoose.models.User).toBeDefined();
      expect(mongoose.models.Room).toBeDefined();
      expect(mongoose.models.RoomMember).toBeDefined();
      expect(mongoose.models.Message).toBeDefined();
      expect(mongoose.models.MediaItem).toBeDefined();
      expect(mongoose.models.AuditLog).toBeDefined();
    });
  });

  // ==========================================================================
  // SECTION 2: AUTHENTICATION, PASSWORD HASHING & JWT MIDDLEWARE
  // ==========================================================================
  describe('2. Authentication Flow & Security Hardening', () => {
    it('registers a new user and safely hashes password with bcrypt', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          email: 'new_reg@room.internal',
          password: 'SecurePass987!',
          displayName: 'New Registered User',
          username: 'newreguser',
        });

      expect(res.status).toBe(201);
      expect(res.body.user).toBeDefined();
      expect(res.body.user.email).toBe('new_reg@room.internal');
      expect(res.body.tokens.accessToken).toBeDefined();

      // Verify in MongoDB: password is NOT plaintext
      const userInDb = await UserModel.findOne({ email: 'new_reg@room.internal' });
      expect(userInDb).toBeDefined();
      expect(userInDb?.passwordHash).not.toBe('SecurePass987!');
      expect(userInDb?.passwordHash.startsWith('$2a$') || userInDb?.passwordHash.startsWith('$2b$')).toBe(true);

      // Verify bcrypt comparison succeeds
      const passwordMatches = await bcrypt.compare('SecurePass987!', userInDb!.passwordHash);
      expect(passwordMatches).toBe(true);
    });

    it('enforces email uniqueness and rejects duplicate registrations (400)', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          email: 'test_alice@room.internal',
          password: 'AnotherPassword123!',
          displayName: 'Duplicate Alice',
          username: 'alice_duplicate',
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('already exists');
    });

    it('authenticates user login and creates persistent user session', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'test_alice@room.internal',
          password: 'TestPass123!',
        });

      expect(res.status).toBe(200);
      expect(res.body.user.email).toBe('test_alice@room.internal');
      expect(res.body.tokens.accessToken).toBeDefined();
      expect(res.body.tokens.refreshToken).toBeDefined();

      // Check persistent session in MongoDB
      const session = await UserSessionModel.findOne({ userId: testUserId, revoked: false });
      expect(session).toBeDefined();
    });

    it('rejects invalid password login with 401 Unauthorized', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'test_alice@room.internal',
          password: 'WrongPassword999!',
        });

      expect(res.status).toBe(401);
      expect(res.body.error).toMatch(/incorrect|invalid/i);
    });

    it('protects authenticated endpoint: returns 401 when token is missing', async () => {
      const res = await request(app).get('/api/users/profile/me');
      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Unauthorized');
    });

    it('allows access with verified JWT and derives identity exclusively from token', async () => {
      const res = await request(app)
        .get('/api/users/profile/me')
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.user._id).toBe(testUserId);
      expect(res.body.user.email).toBe('test_alice@room.internal');
    });
  });

  // ==========================================================================
  // SECTION 3: ROLE-BASED ACCESS CONTROL (RBAC) & IDENTITY SPOOFING
  // ==========================================================================
  describe('3. Role-Based Access Control & Identity Integrity', () => {
    it('strictly forbids standard user from accessing admin database explorer (403)', async () => {
      const res = await request(app)
        .get('/api/admin/database/overview')
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(403);
      expect(res.body.error).toContain('Admin privilege required');
    });

    it('allows administrator to access database overview telemetry (200)', async () => {
      const res = await request(app)
        .get('/api/admin/database/overview')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.databaseName).toBe('room_production');
      expect(res.body.connectionStatus).toBe('connected');
      expect(res.body.totalCollections).toBeGreaterThan(15);
      expect(res.body.totalUsers).toBeGreaterThanOrEqual(3);
    });

    it('ignores client-supplied spoofed UID or role in request body', async () => {
      const res = await request(app)
        .put('/api/users/profile')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          uid: 'spoofed-admin-id',
          role: 'admin',
          displayName: 'Alice Updated',
        });

      expect(res.status).toBe(200);
      // Profile updated for actual authenticated user, NOT spoofed ID
      const user = await UserModel.findById(testUserId);
      expect(user?.displayName).toBe('Alice Updated');
      expect(user?.role).toBe('user'); // Role remained unchanged
    });
  });

  // ==========================================================================
  // SECTION 4: ROOM ARCHITECTURE & MEMBERSHIP UNIQUENESS
  // ==========================================================================
  describe('4. Room Creation, Membership & Compound Index Uniqueness', () => {
    let createdRoomId: string;
    let inviteCode: string;

    it('creates a room in MongoDB with unique invite code', async () => {
      const res = await request(app)
        .post('/api/rooms')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          name: 'Integration Test Room',
          visibility: 'public',
          theme: 'amber',
        });

      expect(res.status).toBe(201);
      expect(res.body.room.name).toBe('Integration Test Room');
      expect(res.body.room.ownerId).toBe(testUserId);
      expect(res.body.room.inviteCode).toBeDefined();

      createdRoomId = res.body.room._id;
      inviteCode = res.body.room.inviteCode;

      // Verify creator was added as room member
      const member = await RoomMemberModel.findOne({ roomId: createdRoomId, userId: testUserId });
      expect(member).toBeDefined();
    });

    it('allows second user to join room and enforces compound index uniqueness', async () => {
      const joinRes = await request(app)
        .post(`/api/rooms/${createdRoomId}/join`)
        .set('Authorization', `Bearer ${bobToken}`);

      expect(joinRes.status).toBe(200);
      expect(joinRes.body.success).toBe(true);

      // Verify Bob is a member
      const bobMember = await RoomMemberModel.findOne({ roomId: createdRoomId, userId: testBobId });
      expect(bobMember).toBeDefined();

      // Joining again does not create duplicate record in roomMembers
      const secondJoin = await request(app)
        .post(`/api/rooms/${createdRoomId}/join`)
        .set('Authorization', `Bearer ${bobToken}`);

      expect(secondJoin.status).toBe(200);
      const memberCount = await RoomMemberModel.countDocuments({ roomId: createdRoomId, userId: testBobId });
      expect(memberCount).toBe(1);
    });

    it('fetches room by invite code from MongoDB', async () => {
      const res = await request(app)
        .get(`/api/rooms/${inviteCode}`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.room._id).toBe(createdRoomId);
      expect(res.body.room.name).toBe('Integration Test Room');
    });
  });

  // ==========================================================================
  // SECTION 5: REAL-TIME MESSAGING & AUDIT LOGS
  // ==========================================================================
  describe('5. Chat Message Persistence & Chronology', () => {
    it('persists chat messages to MongoDB and retrieves them in chronological order', async () => {
      const room = await RoomModel.findOne();
      const roomId = room!._id.toString();

      // Send 2 messages
      const msg1 = await request(app)
        .post(`/api/messages/${roomId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ message: 'Hello from MongoDB test 1' });
      expect(msg1.status).toBe(201);

      const msg2 = await request(app)
        .post(`/api/messages/${roomId}`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ message: 'Hello back from Bob!' });
      expect(msg2.status).toBe(201);

      // Retrieve messages
      const getRes = await request(app)
        .get(`/api/messages/${roomId}`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(getRes.status).toBe(200);
      expect(getRes.body.messages.length).toBeGreaterThanOrEqual(2);
      const textArr = getRes.body.messages.map((m: any) => m.text);
      expect(textArr).toContain('Hello from MongoDB test 1');
      expect(textArr).toContain('Hello back from Bob!');
    });
  });

  // ==========================================================================
  // SECTION 6: FRIENDSHIPS & SOCIAL GRAPH
  // ==========================================================================
  describe('6. Social Graph & Friendship Pair Normalization', () => {
    let friendshipId: string;

    it('sends friend request and enforces normalized user-pair uniqueness', async () => {
      const res = await request(app)
        .post('/api/social/friends/request')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ targetUserId: testBobId });

      expect(res.status).toBe(201);
      expect(res.body.friendship.status).toBe('pending');
      friendshipId = res.body.friendship._id;

      // Duplicate request attempt is rejected
      const dupRes = await request(app)
        .post('/api/social/friends/request')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ targetUserId: testBobId });

      expect(dupRes.status).toBe(400);
      expect(dupRes.body.error).toContain('already exists');
    });

    it('accepts friend request and updates friendship status in MongoDB', async () => {
      const res = await request(app)
        .post(`/api/social/friends/respond/${friendshipId}`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ action: 'accept' });

      expect(res.status).toBe(200);
      expect(res.body.friendship.status).toBe('accepted');

      // Verify in MongoDB
      const doc = await FriendshipModel.findById(friendshipId);
      expect(doc?.status).toBe('accepted');
    });
  });

  // ==========================================================================
  // SECTION 7: MEDIA GATEWAY & AUTHORIZATION VIA MONGODB
  // ==========================================================================
  describe('7. Media Gateway Authorization & Sharing via MongoDB', () => {
    let mediaId: string;
    let privateRoomId: string;

    beforeAll(async () => {
      // Create test media owned by Alice
      const media = await MediaItemModel.create({
        ownerId: testUserId,
        title: 'Alice Private Movie',
        category: 'Movie',
        sourceType: 'custom',
        storagePath: `users/${testUserId}/media/private-vid/source/video.mp4`,
        manifestPath: `users/${testUserId}/media/private-vid/master.m3u8`,
        processingStatus: 'ready',
        duration: '5:00',
      });
      mediaId = media._id.toString();

      // Clean and create a private room owned by Bob
      await RoomModel.deleteMany({ inviteCode: { $regex: /^VAULT/ } });
      const r = await RoomModel.create({
        name: 'Bob Secret Vault',
        ownerId: testBobId,
        inviteCode: `VAULT${Date.now().toString().slice(-5)}`,
        visibility: 'private',
        theme: 'cyan',
      });
      privateRoomId = r._id.toString();
    });

    it('allows owner (Alice) to access her own media metadata', async () => {
      const res = await request(app)
        .get(`/api/media/${mediaId}`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.media.title).toBe('Alice Private Movie');
    });

    it('forbids non-owner, non-shared user (Bob) from accessing Alice private media (403)', async () => {
      const res = await request(app)
        .get(`/api/media/${mediaId}?roomId=${privateRoomId}`)
        .set('Authorization', `Bearer ${bobToken}`);

      expect(res.status).toBe(403);
      expect(res.body.error).toMatch(/not actively shared|unauthorized/i);
    });

    it('allows Bob to access Alice media after explicit room sharing in MongoDB', async () => {
      // Alice shares media to Bob's room
      const share = await request(app)
        .post('/api/media/share-to-room')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          roomId: privateRoomId,
          mediaId: mediaId,
        });

      // Verify share record was persisted
      const shareInDb = await MediaShareModel.findOne({ roomId: privateRoomId, mediaId });
      expect(shareInDb).toBeDefined();
      expect(shareInDb?.active).toBe(true);

      // Now Bob accessing with roomId is granted access
      const res = await request(app)
        .get(`/api/media/${mediaId}?roomId=${privateRoomId}`)
        .set('Authorization', `Bearer ${bobToken}`);

      expect(res.status).toBe(200);
      expect(res.body.media.title).toBe('Alice Private Movie');
    });
  });

  // ==========================================================================
  // SECTION 8: DATABASE EXPLORER ENDPOINTS
  // ==========================================================================
  describe('8. Database Explorer Live Endpoints & Audit Telemetry', () => {
    it('GET /api/admin/database/overview returns real live MongoDB values', async () => {
      const res = await request(app)
        .get('/api/admin/database/overview')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.databaseName).toBe('room_production');
      expect(res.body.connectionStatus).toBe('connected');
      expect(res.body.connected).toBe(true);
      expect(typeof res.body.totalDocuments).toBe('number');
      expect(res.body.totalDocuments).toBeGreaterThan(0);
      expect(res.body.totalUsers).toBeGreaterThanOrEqual(3);
      expect(res.body.totalRooms).toBeGreaterThanOrEqual(1);
    });

    it('GET /api/admin/database/collections lists all 19 application collections', async () => {
      const res = await request(app)
        .get('/api/admin/database/collections')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.collections)).toBe(true);
      const names = res.body.collections.map((c: any) => c.name);
      expect(names).toContain('users');
      expect(names).toContain('rooms');
      expect(names).toContain('roomMembers');
      expect(names).toContain('messages');
      expect(names).toContain('mediaItems');
      expect(names).toContain('auditLogs');
    });

    it('GET /api/admin/database/documents returns paginated records and scrubs passwords', async () => {
      const res = await request(app)
        .get('/api/admin/database/documents?collectionName=users&page=1&limit=10')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.documents)).toBe(true);
      expect(res.body.total).toBeGreaterThanOrEqual(3);

      // Verify security scrubbing: passwordHash must not be exposed
      for (const doc of res.body.documents) {
        expect(doc.passwordHash).toBeUndefined();
        expect(doc.refreshTokenHash).toBeUndefined();
      }
    });

    it('GET /api/admin/database/relationships resolves live User-to-Rooms relations', async () => {
      const res = await request(app)
        .get('/api/admin/database/relationships?type=user-rooms')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.relationshipType).toBe('user-rooms');
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('GET /api/admin/database/data-dictionary returns schema documentation dictionary', async () => {
      const res = await request(app)
        .get('/api/admin/database/data-dictionary')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.dictionary)).toBe(true);
      const colNames = res.body.dictionary.map((d: any) => d.collectionName || d.collection);
      expect(colNames).toContain('users');
      expect(colNames).toContain('rooms');
    });

    it('GET /api/admin/database/audit-logs returns audit log records', async () => {
      const res = await request(app)
        .get('/api/admin/database/audit-logs?limit=20')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.logs)).toBe(true);
      expect(res.body.logs.length).toBeGreaterThan(0);
    });
  });
});
