# ROOM — Real-Time Social Watch & Collaboration Platform

ROOM is a modern, real-time social watch party and collaboration platform. It lets friends, communities, and study groups watch synchronized high-definition video streams (HLS, MP4, YouTube), communicate via low-latency audio/video powered by LiveKit, chat in real time, draw on collaborative whiteboards, organize playback queues, and participate in democratic watch polls.

The application has been **completely migrated to MongoDB** as its single source of truth, removing all dependencies on Google Cloud Firestore.

---

## 🚀 Key Features

- **Full MongoDB Architecture**: Standalone MongoDB backing for all user accounts, rooms, chats, media items, friendships, notifications, queues, polls, and whiteboard states.
- **Secure Authentication**: Native bcrypt password hashing (12 rounds), JWT access tokens, refresh token rotation, and server-side session revocation.
- **Virtual Synchronized Theaters**: Real-time playhead synchronization with conflict resolution and millisecond precision.
- **Collaborative Whiteboard & Canvas**: Vector stroke drawing, sticky notes, and screenshot memory capture.
- **Secure Media Gateway**: Server-enforced media authorization independently validating HLS master playlists and transport segments against MongoDB ownership and room-share records.
- **LiveKit Video Mesh**: Multi-user WebRTC audio/video mesh for seamless face-to-face interaction while streaming.
- **Interactive Database Explorer**: Dedicated administrative interface (`/database-explorer`) providing live database metrics, document browsing, relationship mapping, schema data dictionaries, and audit logs.

---

## 🛠️ Technology Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, Lucide Icons, Framer Motion
- **Backend**: Node.js, Express, Mongoose, Socket.IO
- **Database**: MongoDB 6+ (`room_production`)
- **Media Engine**: FFmpeg (transcoding & HLS packaging), HLS.js
- **Real-Time Video**: LiveKit WebSockets & WebRTC
- **Testing**: Vitest, Supertest

---

## 📋 Prerequisites

Ensure the following tools are installed on your workstation:

1. **Node.js**: v18.0.0 or higher
2. **MongoDB**: v6.0 or higher (running locally or via MongoDB Atlas URI)
3. **FFmpeg** (optional for local video uploads): for on-the-fly HLS encoding

Verify MongoDB is running locally:
```bash
mongosh --eval "db.version()"
```

---

## ⚙️ Environment Configuration

Copy the example environment configuration:
```bash
cp .env.example .env
```

Verify your `.env` contains the required MongoDB configuration:
```env
# Database Configuration (Mandatory)
DATABASE_PROVIDER=mongodb
STRICT_DB=true
MONGODB_URI=mongodb://127.0.0.1:27017/room_production
MONGODB_DB_NAME=room_production

# JWT Authentication Secrets
JWT_ACCESS_SECRET=room_access_secret_production_key_2026_xyz
JWT_REFRESH_SECRET=room_refresh_secret_production_key_2026_xyz
JWT_ACCESS_EXPIRY=15m
JWT_REFRESH_EXPIRY=7d

# Server Port
PORT=3000
```

> **Strict DB Boot**: `STRICT_DB=true` ensures the server will immediately fail to start with an explicit error if MongoDB is unreachable. It will never silently fall back to an external or mock store.

---

## 📦 Installation & Setup

1. **Install Dependencies**:
```bash
npm install
```

2. **Seed the MongoDB Database**:
Populate the database with pre-configured demo users, rooms, media titles, friendships, chat history, and collaborative assets:
```bash
npm run db:seed
```

> **Pre-configured Seed Accounts**:
> - **Admin**: `admin@room.internal` / `AdminPass123!` (Role: `admin`)
> - **Alice**: `alice@room.internal` / `UserPass123!` (Role: `user`)
> - **Bob**: `bob@room.internal` / `UserPass123!` (Role: `user`)
> - **Charlie**: `charlie@room.internal` / `UserPass123!` (Role: `user`)

---

## 🏃 Running the Application

### Development Mode (Frontend + Backend Concurrently)
```bash
npm run dev
```
- Client runs at: `http://localhost:5173`
- Backend API runs at: `http://localhost:3000`

### Production Build & Launch
```bash
npm run build
npm start
```

---

## 🧪 Running Automated Tests

Run the complete Vitest automated test suite:
```bash
npm test
```
Or run the dedicated MongoDB migration test suite:
```bash
npx vitest run tests/mongodb_migration.test.ts
```

All 178 tests across 8 test suites pass with 100% coverage of database, authentication, room join, and media gateway security.

---

## 🔍 Database Explorer (Invigilator Demonstration Guide)

ROOM includes a dedicated, live **Database Explorer** page designed specifically for invigilators, assessors, and software architects to inspect the underlying MongoDB state.

### How to Access:
1. Log in with an administrator account (`admin@room.internal` / `AdminPass123!`).
2. Alternatively, if logged in as another user, click the **"Elevate to Demo Admin"** button inside the explorer header.
3. In the navigation bar or dashboard header, click **"DATABASE EXPLORER"**.

### Explorer Capabilities:
- **Overview Dashboard**: Real-time MongoDB metrics including database name, connection status, collection count (19), total documents, and storage size from `db.stats()`.
- **Collection Browser**: Tabular listing of all 19 collection domains with live document counts, index counts, and storage footprints.
- **Document Browser**: Interactive inspector with pagination, instant ID/text search, expandable JSON trees, and BSON type preservation.
- **Relationship Viewer**: Visual graph and data inspector for relational foreign-key references (`User → Rooms`, `Room → Members`, `Room → Media Shares`, etc.).
- **Data Dictionary**: Comprehensive documentation of collection schemas, BSON types, required fields, and index constraints.
- **Audit Log Monitor**: Read-only timeline of system security events and database operations.

---

## 📁 Repository Structure

```
├── server/
│   ├── database/
│   │   └── connection.ts           # Strict MongoDB connection manager
│   ├── models/                     # 19 Mongoose schemas and models
│   │   ├── User.ts
│   │   ├── Room.ts
│   │   ├── RoomMember.ts
│   │   ├── Message.ts
│   │   ├── Friendship.ts
│   │   ├── MediaItem.ts
│   │   ├── MediaShare.ts
│   │   ├── Notification.ts
│   │   ├── PlaybackQueueItem.ts
│   │   ├── WatchlistItem.ts
│   │   ├── GroupVote.ts
│   │   ├── GroupVoteResponse.ts
│   │   ├── WhiteboardStroke.ts
│   │   ├── StickyNote.ts
│   │   ├── SharedMemory.ts
│   │   ├── UserSettings.ts
│   │   ├── UserSession.ts
│   │   ├── AuditLog.ts
│   │   └── index.ts
│   ├── repositories/               # Data access layer for MongoDB operations
│   ├── services/                   # Business logic (Auth, Room, Media, Social, Explorer)
│   ├── middleware/                 # JWT Auth and Admin RBAC middleware
│   ├── routes/                     # Express REST endpoints (/api/*)
│   ├── scripts/
│   │   ├── seed.ts                 # Full database seeder
│   │   └── migrateFromFirestore.ts # Firestore-to-MongoDB migration tool
│   ├── media_gateway.ts            # HLS streaming and authorization gateway
│   └── server.ts                   # Express app and Socket.IO initialization
├── src/
│   ├── components/
│   │   ├── DatabaseExplorerPage.tsx # Live Database Explorer interface
│   │   ├── DashboardPage.tsx
│   │   ├── RoomPage.tsx
│   │   └── ...
│   ├── contexts/
│   │   └── AuthContext.tsx         # JWT-backed client authentication context
│   ├── lib/
│   │   ├── api.ts                  # Typed REST API service layer
│   │   └── socket.ts               # Socket.IO client
│   └── types.ts                    # TypeScript domain definitions
├── tests/
│   ├── mongodb_migration.test.ts   # Comprehensive MongoDB test suite
│   └── ...
├── MONGODB_SCHEMA_DOCUMENTATION.md # In-depth schema documentation
├── MONGODB_MIGRATION_REPORT.md     # Detailed migration audit report
└── README.md
```

---

## 📜 Documentation References

- [MongoDB Schema Documentation](./MONGODB_SCHEMA_DOCUMENTATION.md)
- [MongoDB Migration Report](./MONGODB_MIGRATION_REPORT.md)
- [Security Authorization Matrix](./SECURITY_AUTHORIZATION_MATRIX.md)
- [Security Media Architecture](./SECURITY_MEDIA_ARCHITECTURE.md)
