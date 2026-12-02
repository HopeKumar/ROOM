# ROOM — MongoDB Schema & Architecture Documentation

This document provides a comprehensive technical reference for the MongoDB database architecture implemented for **ROOM — Real-Time Social Watch & Collaboration Platform**. All persistent application data is backed strictly by MongoDB through Mongoose under the database `room_production`.

---

## 1. Architectural Principles & Design Decisions

1. **Single Source of Truth**: MongoDB is the exclusive persistent database. Firebase/Firestore has been completely decommissioned.
2. **Strict DB Startup**: The application mandates `DATABASE_PROVIDER=mongodb` and `STRICT_DB=true`. Boot fails with descriptive exit codes if MongoDB is unreachable or misconfigured.
3. **Identity & Authorization Decoupling**: Identity is established exclusively via cryptographically signed JWT tokens (`uid`, `sub`, `email`, `role`). Client-supplied body IDs are ignored to prevent privilege escalation.
4. **Relational Integrity via Normalized Models**: Document referencing (`_id`, `roomId`, `userId`, `mediaId`) is combined with targeted denormalization (e.g. host name and avatar caching) to optimize query latency and prevent unbounded document growth.
5. **High-Throughput Indexing**: Compound unique indexes prevent race conditions (duplicate room memberships, duplicate friendships, duplicate poll votes). TTL indexes automate session expiration.
6. **Auditing & Telemetry**: Critical administrative, authentication, and media actions emit immutable audit records into the `auditLogs` collection.

---

## 2. Comprehensive Collection Specifications

### 2.1 `users`
- **Model**: `UserModel` (`server/models/User.ts`)
- **Purpose**: Core user account identities, authentication credentials, security status, and profile metadata.
- **Fields & BSON Types**:
  - `_id`: `ObjectId` (Primary Key)
  - `username`: `String` (Display handle, 3–30 characters, alphanumeric + `_`, required)
  - `usernameLower`: `String` (Normalized lowercase handle for collision-free lookups, unique)
  - `displayName`: `String` (Human-readable name, 1–50 characters, required)
  - `email`: `String` (Normalized email address, lowercase, trimmed, unique)
  - `emailVerified`: `Boolean` (Default: `false`)
  - `passwordHash`: `String` (Bcrypt hash with 12 salt rounds, required)
  - `photoURL`: `String` (Avatar image URL or Gravatar placeholder)
  - `bio`: `String` (User biography, max 300 characters)
  - `role`: `String` (Enum: `'user' | 'standard' | 'admin'`, default: `'user'`)
  - `accountStatus`: `String` (Enum: `'active' | 'suspended' | 'pending'`, default: `'active'`)
  - `lastActiveAt`: `Date` (Last authenticated activity)
  - `createdAt`: `Date` (Timestamp)
  - `updatedAt`: `Date` (Timestamp)
- **Indexes**:
  - `{ email: 1 }` (Unique)
  - `{ usernameLower: 1 }` (Unique)
  - `{ role: 1 }`
  - `{ createdAt: -1 }`
- **Sample Document**:
```json
{
  "_id": "672b1234567890abcdef1001",
  "username": "AdminUser",
  "usernameLower": "adminuser",
  "displayName": "System Administrator",
  "email": "admin@room.internal",
  "emailVerified": true,
  "passwordHash": "$2a$12$e8YkYc0m4tG1bK...b.2p8",
  "photoURL": "https://images.unsplash.com/photo-1534528741775-53994a69daeb",
  "bio": "Lead system operator and cinema architect.",
  "role": "admin",
  "accountStatus": "active",
  "lastActiveAt": "2026-11-06T19:00:00.000Z",
  "createdAt": "2026-11-06T18:00:00.000Z",
  "updatedAt": "2026-11-06T19:00:00.000Z"
}
```

---

### 2.2 `rooms`
- **Model**: `RoomModel` (`server/models/Room.ts`)
- **Purpose**: Virtual theaters and watch parties hosting synchronized media streams, video mesh, and real-time collaboration.
- **Fields & BSON Types**:
  - `_id`: `ObjectId` (Primary Key)
  - `name`: `String` (Room name, 1–100 characters, required)
  - `ownerId`: `String` (User ID of the room creator/host, required)
  - `ownerDisplayName`: `String` (Denormalized host name)
  - `ownerPhotoURL`: `String` (Denormalized host avatar)
  - `inviteCode`: `String` (Unique 6–8 character uppercase alphanumeric code, required)
  - `visibility`: `String` (Enum: `'public' | 'private'`, default: `'public'`)
  - `theme`: `String` (Enum: `'amber' | 'blue' | 'classic' | 'warm' | 'cyan' | 'violet' | 'emerald' | 'midnight'`, default: `'amber'`)
  - `activeMediaId`: `String` (Current loaded media identifier or `null`)
  - `activeMedia`: `Subdocument` (`IActiveMedia`: `id`, `title`, `category`, `duration`, `thumbnail`, `videoUrl`, `description`, `sourceType`, `addedBy`, `addedByUid`)
  - `isPlaying`: `Boolean` (Playback running state)
  - `currentTime`: `Number` (Media playhead in seconds)
  - `playbackUpdatedAt`: `Date` (Timestamp of last playback event)
  - `playbackRevision`: `Number` (Monotonic version counter for conflict-free sync)
  - `queueCounter`: `Number` (Tracks queue position additions)
  - `createdAt`: `Date` (Timestamp)
  - `updatedAt`: `Date` (Timestamp)
- **Indexes**:
  - `{ inviteCode: 1 }` (Unique)
  - `{ ownerId: 1 }`
  - `{ visibility: 1, createdAt: -1 }`
- **Sample Document**:
```json
{
  "_id": "672b1234567890abcdef2001",
  "name": "Cyberpunk Cinema Clubhouse",
  "ownerId": "672b1234567890abcdef1001",
  "ownerDisplayName": "System Administrator",
  "inviteCode": "CYBER77",
  "visibility": "public",
  "theme": "amber",
  "activeMediaId": "672b1234567890abcdef8001",
  "isPlaying": true,
  "currentTime": 142.5,
  "playbackRevision": 1730919600000,
  "playbackUpdatedAt": "2026-11-06T19:00:00.000Z",
  "queueCounter": 1,
  "createdAt": "2026-11-06T18:15:00.000Z",
  "updatedAt": "2026-11-06T19:00:00.000Z"
}
```

---

### 2.3 `roomMembers`
- **Model**: `RoomMemberModel` (`server/models/RoomMember.ts`)
- **Purpose**: Tracks participant membership, roles, and real-time WebRTC presence inside a room.
- **Fields & BSON Types**:
  - `_id`: `ObjectId` (Primary Key)
  - `roomId`: `String` (Reference to `rooms._id`, required)
  - `userId`: `String` (Reference to `users._id`, required)
  - `displayName`: `String` (Member display name)
  - `photoURL`: `String` (Member avatar)
  - `role`: `String` (Enum: `'host' | 'co-host' | 'viewer' | 'member'`, default: `'viewer'`)
  - `presence`: `String` (Enum: `'online' | 'idle' | 'offline'`, default: `'online'`)
  - `isAudioMuted`: `Boolean` (Default: `false`)
  - `isVideoOff`: `Boolean` (Default: `false`)
  - `isScreenSharing`: `Boolean` (Default: `false`)
  - `joinedAt`: `Date` (Timestamp)
  - `lastSeenAt`: `Date` (Timestamp)
- **Indexes**:
  - `{ roomId: 1, userId: 1 }` (Compound Unique — prevents duplicate membership)
  - `{ userId: 1 }`
  - `{ roomId: 1, presence: 1 }`
- **Sample Document**:
```json
{
  "_id": "672b1234567890abcdef3001",
  "roomId": "672b1234567890abcdef2001",
  "userId": "672b1234567890abcdef1002",
  "displayName": "Alice Walker",
  "photoURL": "https://images.unsplash.com/photo-1494790108377-be9c29b29330",
  "role": "viewer",
  "presence": "online",
  "isAudioMuted": false,
  "isVideoOff": false,
  "isScreenSharing": false,
  "joinedAt": "2026-11-06T18:20:00.000Z",
  "lastSeenAt": "2026-11-06T19:00:00.000Z"
}
```

---

### 2.4 `messages`
- **Model**: `MessageModel` (`server/models/Message.ts`)
- **Purpose**: Persisted group chat messages, timestamps, and formatting for virtual theaters.
- **Fields & BSON Types**:
  - `_id`: `ObjectId` (Primary Key)
  - `roomId`: `String` (Target room, required)
  - `senderId`: `String` (Sender user ID, required)
  - `senderDisplayName`: `String` (Denormalized sender name)
  - `senderPhotoURL`: `String` (Denormalized sender avatar)
  - `senderRole`: `String` (Sender room role)
  - `message`: `String` (Text payload, max 2000 chars, required)
  - `messageType`: `String` (Enum: `'text' | 'system' | 'action' | 'media_alert'`, default: `'text'`)
  - `reactions`: `Array` (List of user reaction objects)
  - `isEdited`: `Boolean` (Default: `false`)
  - `editedAt`: `Date` (Optional)
  - `deletedAt`: `Date` (Soft deletion timestamp)
  - `createdAt`: `Date` (Timestamp)
- **Indexes**:
  - `{ roomId: 1, createdAt: -1 }` (Efficient room timeline pagination)
  - `{ senderId: 1 }`
- **Sample Document**:
```json
{
  "_id": "672b1234567890abcdef4001",
  "roomId": "672b1234567890abcdef2001",
  "senderId": "672b1234567890abcdef1002",
  "senderDisplayName": "Alice Walker",
  "message": "Welcome everyone to Cyberpunk Cinema! Synthwave vibes ready.",
  "messageType": "text",
  "reactions": [],
  "isEdited": false,
  "createdAt": "2026-11-06T18:25:00.000Z"
}
```

---

### 2.5 `friendships`
- **Model**: `FriendshipModel` (`server/models/Friendship.ts`)
- **Purpose**: Bi-directional social connections, incoming friend requests, and relationship tracking.
- **Fields & BSON Types**:
  - `_id`: `ObjectId` (Primary Key)
  - `requesterId`: `String` (Initiating user ID, required)
  - `recipientId`: `String` (Receiving user ID, required)
  - `userA`: `String` (Normalized lexicographically smaller ID)
  - `userB`: `String` (Normalized lexicographically larger ID)
  - `status`: `String` (Enum: `'pending' | 'accepted' | 'declined' | 'blocked'`, default: `'pending'`)
  - `createdAt`: `Date` (Timestamp)
  - `updatedAt`: `Date` (Timestamp)
- **Indexes**:
  - `{ userA: 1, userB: 1 }` (Compound Unique — guarantees only 1 friendship document per user pair)
  - `{ requesterId: 1, status: 1 }`
  - `{ recipientId: 1, status: 1 }`
- **Sample Document**:
```json
{
  "_id": "672b1234567890abcdef5001",
  "requesterId": "672b1234567890abcdef1002",
  "recipientId": "672b1234567890abcdef1003",
  "userA": "672b1234567890abcdef1002",
  "userB": "672b1234567890abcdef1003",
  "status": "accepted",
  "createdAt": "2026-11-06T18:10:00.000Z",
  "updatedAt": "2026-11-06T18:15:00.000Z"
}
```

---

### 2.6 `roomInvites`
- **Model**: `RoomInviteModel` (`server/models/RoomInvite.ts`)
- **Purpose**: Direct and code-based invitations for private and public watch party access.
- **Fields & BSON Types**:
  - `_id`: `ObjectId` (Primary Key)
  - `roomId`: `String` (Target room, required)
  - `roomName`: `String` (Denormalized room name)
  - `inviterId`: `String` (Host user ID, required)
  - `inviterDisplayName`: `String` (Host name)
  - `recipientId`: `String` (Target user ID or empty string for open code)
  - `inviteCode`: `String` (Unique invitation code)
  - `status`: `String` (Enum: `'pending' | 'accepted' | 'declined' | 'expired'`, default: `'pending'`)
  - `expiresAt`: `Date` (Expiration date)
  - `createdAt`: `Date` (Timestamp)
- **Indexes**:
  - `{ roomId: 1, recipientId: 1 }`
  - `{ inviteCode: 1 }`
  - `{ recipientId: 1, status: 1 }`
- **Sample Document**:
```json
{
  "_id": "672b1234567890abcdef6001",
  "roomId": "672b1234567890abcdef2001",
  "roomName": "Cyberpunk Cinema Clubhouse",
  "inviterId": "672b1234567890abcdef1001",
  "inviterDisplayName": "System Administrator",
  "recipientId": "672b1234567890abcdef1002",
  "inviteCode": "CYBER77",
  "status": "accepted",
  "createdAt": "2026-11-06T18:18:00.000Z"
}
```

---

### 2.7 `notifications`
- **Model**: `NotificationModel` (`server/models/Notification.ts`)
- **Purpose**: User alert inbox (room invitations, friend requests, member arrivals, system notices).
- **Fields & BSON Types**:
  - `_id`: `ObjectId` (Primary Key)
  - `targetUserId`: `String` (Receiving user ID, required, indexed)
  - `actorUserId`: `String` (Initiating user ID, required)
  - `actorName`: `String` (Actor display name)
  - `actorAvatar`: `String` (Actor profile image)
  - `type`: `String` (Enum: `'friend_request' | 'friend_request_accepted' | 'room_invite' | 'friend_joined_room' | 'system'`)
  - `title`: `String` (Notification headline)
  - `body`: `String` (Detailed text)
  - `relatedEntityId`: `String` (Associated Room ID or User ID)
  - `read`: `Boolean` (Default: `false`, indexed)
  - `readAt`: `Date` (Optional timestamp)
  - `expiresAt`: `Date` (Optional TTL expiration)
  - `createdAt`: `Date` (Timestamp)
- **Indexes**:
  - `{ targetUserId: 1, read: 1, createdAt: -1 }` (Optimized unread inbox queries)
  - `{ expiresAt: 1 }` (TTL index when set)
- **Sample Document**:
```json
{
  "_id": "672b1234567890abcdef7001",
  "targetUserId": "672b1234567890abcdef1002",
  "actorUserId": "672b1234567890abcdef1001",
  "actorName": "System Administrator",
  "actorAvatar": "https://images.unsplash.com/photo-1534528741775-53994a69daeb",
  "type": "room_invite",
  "title": "Room Invitation",
  "body": "System Administrator invited you to join Cyberpunk Cinema Clubhouse",
  "relatedEntityId": "672b1234567890abcdef2001",
  "read": false,
  "createdAt": "2026-11-06T18:19:00.000Z"
}
```

---

### 2.8 `mediaItems`
- **Model**: `MediaItemModel` (`server/models/MediaItem.ts`)
- **Purpose**: Authoritative catalog of media files, FFmpeg transcoding jobs, HLS manifests, and access metadata.
- **Fields & BSON Types**:
  - `_id`: `ObjectId` (Primary Key)
  - `ownerId`: `String` (Uploader user ID, required, indexed)
  - `title`: `String` (Media title, required)
  - `description`: `String` (Description text)
  - `category`: `String` (Enum: `'Movie' | 'Anime' | 'Show' | 'Music' | 'Other'`, default: `'Movie'`)
  - `sourceType`: `String` (Enum: `'hls' | 'mp4' | 'youtube' | 'custom'`, default: `'hls'`)
  - `storagePath`: `String` (Physical server storage directory)
  - `processingStatus`: `String` (Enum: `'pending' | 'uploading' | 'processing' | 'ready' | 'failed'`, default: `'pending'`)
  - `processingProgress`: `Number` (0–100%)
  - `processingJobId`: `String` (Transcoding task ID)
  - `thumbnailPath`: `String` (Relative server path to preview thumbnail)
  - `manifestPath`: `String` (Relative server path to `master.m3u8`)
  - `videoUrl`: `String` (Direct stream URL fallback)
  - `duration`: `String` (Formatted duration e.g. `'10:34'`)
  - `durationSeconds`: `Number` (Total seconds)
  - `fileSizeBytes`: `Number` (Input file size)
  - `mimeType`: `String` (Input MIME type)
  - `errorMessage`: `String` (Failure message if status is `'failed'`)
  - `createdAt`: `Date` (Timestamp)
  - `updatedAt`: `Date` (Timestamp)
- **Indexes**:
  - `{ ownerId: 1, createdAt: -1 }`
  - `{ processingStatus: 1 }`
- **Sample Document**:
```json
{
  "_id": "672b1234567890abcdef8001",
  "ownerId": "672b1234567890abcdef1001",
  "title": "Big Buck Bunny 4K Remaster",
  "description": "Open source blender foundation showcase benchmark.",
  "category": "Movie",
  "sourceType": "hls",
  "storagePath": "users/672b1234567890abcdef1001/media/bbb",
  "processingStatus": "ready",
  "processingProgress": 100,
  "manifestPath": "users/672b1234567890abcdef1001/media/bbb/master.m3u8",
  "thumbnailPath": "users/672b1234567890abcdef1001/media/bbb/thumbnail.jpg",
  "duration": "10:34",
  "durationSeconds": 634,
  "fileSizeBytes": 157286400,
  "createdAt": "2026-11-06T18:05:00.000Z",
  "updatedAt": "2026-11-06T18:07:00.000Z"
}
```

---

### 2.9 `mediaShares`
- **Model**: `MediaShareModel` (`server/models/MediaShare.ts`)
- **Purpose**: Authoritative permission grants enabling room participants to stream an owner's private media.
- **Fields & BSON Types**:
  - `_id`: `ObjectId` (Primary Key)
  - `roomId`: `String` (Target room, required)
  - `mediaId`: `String` (Reference to `mediaItems._id`, required)
  - `ownerId`: `String` (Owner user ID, required)
  - `sharedBy`: `String` (User ID granting access)
  - `active`: `Boolean` (Default: `true`)
  - `createdAt`: `Date` (Timestamp)
  - `revokedAt`: `Date` (Optional revocation timestamp)
- **Indexes**:
  - `{ roomId: 1, mediaId: 1 }` (Compound Unique — prevents duplicate share grants)
  - `{ mediaId: 1 }`
  - `{ ownerId: 1 }`
- **Sample Document**:
```json
{
  "_id": "672b1234567890abcdef9001",
  "roomId": "672b1234567890abcdef2001",
  "mediaId": "672b1234567890abcdef8001",
  "ownerId": "672b1234567890abcdef1001",
  "sharedBy": "672b1234567890abcdef1001",
  "active": true,
  "createdAt": "2026-11-06T18:16:00.000Z"
}
```

---

### 2.10 `watchlistItems`
- **Model**: `WatchlistItemModel` (`server/models/WatchlistItem.ts`)
- **Purpose**: Room curated wishlist of upcoming media titles planned for future watch sessions.
- **Fields & BSON Types**:
  - `_id`: `ObjectId` (Primary Key)
  - `roomId`: `String` (Room ID, required, indexed)
  - `mediaId`: `String` (Media ID, required)
  - `title`: `String` (Media title)
  - `category`: `String` (Category)
  - `duration`: `String` (Formatted duration)
  - `thumbnail`: `String` (Thumbnail URL)
  - `videoUrl`: `String` (Stream URL)
  - `addedBy`: `String` (Member name)
  - `addedByUid`: `String` (Member user ID)
  - `orderIndex`: `Number` (Position order)
  - `createdAt`: `Date` (Timestamp)
- **Indexes**:
  - `{ roomId: 1, orderIndex: 1 }`
  - `{ roomId: 1, mediaId: 1 }`

---

### 2.11 `playbackQueueItems`
- **Model**: `PlaybackQueueItemModel` (`server/models/PlaybackQueueItem.ts`)
- **Purpose**: Ordered playback sequence for continuous video streaming in virtual theaters.
- **Fields & BSON Types**:
  - `_id`: `ObjectId` (Primary Key)
  - `roomId`: `String` (Room ID, required, indexed)
  - `mediaId`: `String` (Media ID, required)
  - `position`: `Number` (Execution order index, required, indexed)
  - `title`: `String` (Media title)
  - `category`: `String` (Category)
  - `duration`: `String` (Formatted duration)
  - `thumbnail`: `String` (Thumbnail URL)
  - `videoUrl`: `String` (Stream URL)
  - `addedBy`: `String` (Member name)
  - `addedByUid`: `String` (Member user ID)
  - `createdAt`: `Date` (Timestamp)
- **Indexes**:
  - `{ roomId: 1, position: 1 }`

---

### 2.12 `groupVotes`
- **Model**: `GroupVoteModel` (`server/models/GroupVote.ts`)
- **Purpose**: Real-time group polls and democratic media selection sessions.
- **Fields & BSON Types**:
  - `_id`: `ObjectId` (Primary Key)
  - `roomId`: `String` (Room ID, required, indexed)
  - `question`: `String` (Poll prompt, required)
  - `totalVotes`: `Number` (Aggregated count)
  - `options`: `Array<IGroupVoteOption>` (`id`, `title`, `votes`, `voters`, `voterUids`)
  - `endsInSeconds`: `Number` (Duration)
  - `status`: `String` (Enum: `'active' | 'closed' | 'ended'`, default: `'active'`)
  - `createdAt`: `Date` (Timestamp)
- **Indexes**:
  - `{ roomId: 1, status: 1 }`

---

### 2.13 `groupVoteResponses`
- **Model**: `GroupVoteResponseModel` (`server/models/GroupVoteResponse.ts`)
- **Purpose**: Individual vote casts; prevents multi-voting via compound uniqueness.
- **Fields & BSON Types**:
  - `_id`: `ObjectId` (Primary Key)
  - `voteId`: `String` (Reference to `groupVotes._id`, required)
  - `roomId`: `String` (Room ID, required)
  - `userId`: `String` (User ID, required)
  - `selectedOptionId`: `String` (Selected option identifier)
  - `createdAt`: `Date` (Timestamp)
- **Indexes**:
  - `{ voteId: 1, userId: 1 }` (Compound Unique — guarantees 1 ballot per user per poll)

---

### 2.14 `whiteboardStrokes`
- **Model**: `WhiteboardStrokeModel` (`server/models/WhiteboardStroke.ts`)
- **Purpose**: Vector strokes drawn on the collaborative in-room canvas.
- **Fields & BSON Types**:
  - `_id`: `ObjectId` (Primary Key)
  - `roomId`: `String` (Room ID, required, indexed)
  - `userId`: `String` (Drawer user ID)
  - `color`: `String` (Hex color)
  - `width`: `Number` (Brush width)
  - `tool`: `String` (Enum: `'pen' | 'brush' | 'highlighter' | 'eraser'`)
  - `points`: `Array<{ x: number, y: number, pressure: number }>` (Point stream)
  - `createdAt`: `Date` (Timestamp)
- **Indexes**:
  - `{ roomId: 1, createdAt: 1 }`

---

### 2.15 `stickyNotes`
- **Model**: `StickyNoteModel` (`server/models/StickyNote.ts`)
- **Purpose**: Collaborative post-it annotations placed onto the canvas or screen overlay.
- **Fields & BSON Types**:
  - `_id`: `ObjectId` (Primary Key)
  - `roomId`: `String` (Room ID, required, indexed)
  - `userId`: `String` (Author user ID)
  - `author`: `String` (Author display name)
  - `text`: `String` (Note content, required)
  - `color`: `String` (Color styling)
  - `x`: `Number` (Horizontal coordinate)
  - `y`: `Number` (Vertical coordinate)
  - `createdAt`: `Date` (Timestamp)
- **Indexes**:
  - `{ roomId: 1 }`

---

### 2.16 `sharedMemories`
- **Model**: `SharedMemoryModel` (`server/models/SharedMemory.ts`)
- **Purpose**: Screen captures, milestone reactions, and photo memories saved by room members.
- **Fields & BSON Types**:
  - `_id`: `ObjectId` (Primary Key)
  - `roomId`: `String` (Room ID, required, indexed)
  - `userId`: `String` (Uploader user ID, required)
  - `author`: `String` (Author display name)
  - `title`: `String` (Memory title)
  - `caption`: `String` (Description)
  - `imageUrl`: `String` (Media capture URL, required)
  - `likes`: `Array<string>` (User IDs who liked)
  - `comments`: `Array<ISharedMemoryComment>` (`id`, `userId`, `author`, `text`, `createdAt`)
  - `createdAt`: `Date` (Timestamp)
- **Indexes**:
  - `{ roomId: 1, createdAt: -1 }`

---

### 2.17 `userSettings`
- **Model**: `UserSettingsModel` (`server/models/UserSettings.ts`)
- **Purpose**: User interface preferences, audio/video configurations, and privacy defaults.
- **Fields & BSON Types**:
  - `_id`: `ObjectId` (Primary Key)
  - `userId`: `String` (User ID, required, unique)
  - `theme`: `String` (Interface theme preference)
  - `audioVolume`: `Number` (Default player volume 0–100)
  - `micMuted`: `Boolean` (Microphone default)
  - `cameraMuted`: `Boolean` (Camera default)
  - `notificationSounds`: `Boolean` (Sound toggle)
  - `emailNotifications`: `Boolean` (Email toggle)
  - `updatedAt`: `Date` (Timestamp)
- **Indexes**:
  - `{ userId: 1 }` (Unique)

---

### 2.18 `userSessions`
- **Model**: `UserSessionModel` (`server/models/UserSession.ts`)
- **Purpose**: Manages refresh token rotation, active logins, device fingerprints, and revocation.
- **Fields & BSON Types**:
  - `_id`: `ObjectId` (Primary Key)
  - `userId`: `String` (User ID, required, indexed)
  - `refreshTokenHash`: `String` (SHA-256 hash of refresh token; raw token never stored)
  - `ipAddress`: `String` (Client IP)
  - `userAgent`: `String` (Browser agent)
  - `isValid`: `Boolean` (Revocation flag, default: `true`)
  - `expiresAt`: `Date` (Session expiration, required)
  - `createdAt`: `Date` (Timestamp)
- **Indexes**:
  - `{ userId: 1, isValid: 1 }`
  - `{ expiresAt: 1 }` (TTL index for automatic MongoDB expiration)

---

### 2.19 `auditLogs`
- **Model**: `AuditLogModel` (`server/models/AuditLog.ts`)
- **Purpose**: Immutable security audit trail recording administrative events, logins, and media mutations.
- **Fields & BSON Types**:
  - `_id`: `ObjectId` (Primary Key)
  - `actorId`: `String` (User ID of actor)
  - `actorEmail`: `String` (Email of actor)
  - `actorRole`: `String` (Role of actor)
  - `action`: `String` (Action name e.g. `'AUTH_LOGIN'`, `'MEDIA_UPLOAD'`, `'ROOM_CREATED'`)
  - `targetCollection`: `String` (Collection impacted)
  - `targetEntityId`: `String` (Entity ID impacted)
  - `details`: `Object` (Metadata payload)
  - `ipAddress`: `String` (Client IP)
  - `userAgent`: `String` (Client agent)
  - `createdAt`: `Date` (Timestamp)
- **Indexes**:
  - `{ createdAt: -1 }`
  - `{ actorId: 1, createdAt: -1 }`
  - `{ action: 1 }`

---

## 3. Referential Integrity & Relational Map

```
users (1) ──────────┬──────────< (N) rooms [ownerId]
                    ├──────────< (N) roomMembers [userId]
                    ├──────────< (N) messages [senderId]
                    ├──────────< (N) friendships [userA / userB]
                    ├──────────< (N) notifications [targetUserId]
                    ├──────────< (N) mediaItems [ownerId]
                    ├──────────< (1) userSettings [userId]
                    └──────────< (N) userSessions [userId]

rooms (1) ──────────┬──────────< (N) roomMembers [roomId]
                    ├──────────< (N) messages [roomId]
                    ├──────────< (N) mediaShares [roomId]
                    ├──────────< (N) watchlistItems [roomId]
                    ├──────────< (N) playbackQueueItems [roomId]
                    ├──────────< (N) groupVotes [roomId]
                    ├──────────< (N) whiteboardStrokes [roomId]
                    ├──────────< (N) stickyNotes [roomId]
                    └──────────< (N) sharedMemories [roomId]

mediaItems (1) ─────┬──────────< (N) mediaShares [mediaId]
                    ├──────────< (N) watchlistItems [mediaId]
                    └──────────< (N) playbackQueueItems [mediaId]

groupVotes (1) ────────────────< (N) groupVoteResponses [voteId]
```

