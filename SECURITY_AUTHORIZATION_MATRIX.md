# ROOM Security & Authorization Matrix (H2.1)

## Overview
The ROOM media architecture enforces strict defense-in-depth security. Generated transcoding outputs (HLS streams and poster thumbnails) are blocked at the Firebase Storage layer and delivered exclusively through the server-side Express Media Gateway with cryptographic Firebase Auth verification and granular access authorization.

---

## Storage Access Policy (`storage.rules`)
- **Source Media (`users/{userId}/media/{mediaId}/source/**`)**:
  - Read: Owner only (`request.auth.uid == userId`).
  - Write: Owner only with size limit (<500MB) and valid video/audio/image content type.
- **Generated HLS Streams (`users/{userId}/media/{mediaId}/stream/**`)**:
  - Read: **DENIED (`allow read: if false;`)**. Direct client storage reads are blocked.
  - Write/Delete: DENIED (Server Admin SDK only).
- **Generated Thumbnails (`users/{userId}/media/{mediaId}/thumbnail/**`)**:
  - Read: **DENIED (`allow read: if false;`)**. Direct client storage reads are blocked.
  - Write/Delete: DENIED (Server Admin SDK only).

---

## Gateway Access Policy (`server/media_gateway.ts`)

### 1. Owner / Library Access
- **Condition**: Caller is authenticated (`request.auth` verified ID token) AND `users/{verifiedUid}/media/{mediaId}` exists, belongs to `verifiedUid`, `processingStatus === 'ready'`, and has a valid `processingJobId`.
- **Result**: Allowed (200).

### 2. Room Access Policy
- **Public Room**: Any authenticated user who is authorized to view the public room may access the room's **CURRENT active private media** (`room.activeMediaId === mediaId`). The public visibility of a room does **not** make private media files public or directly readable from Storage.
- **Private Room**: Only the room owner (`roomData.ownerId === authenticatedUid`) or an active room member (`rooms/{roomId}/members/{authenticatedUid}` exists) may access the room's current active private media.
- **Active Media Enforcement**: `room.activeMediaId` must strictly equal the requested `mediaId`.
- **Authoritative Owner Derivation**: The media owner is derived strictly from room state (`roomData.activeMediaAddedByUid || roomData.ownerId`). Client-supplied `ownerUidHint` is never trusted.

---

## Prohibited Patterns & Security Hardening
1. **No Client Owner Authority**: Clients cannot supply `ownerUidHint` to bypass ownership checks.
2. **No Ambiguous Collection-Group Fallback**: Removed `collectionGroup('media')` lookups to prevent cross-user media ID collision vulnerabilities.
3. **Traversal Prevention**: HLS asset paths are strictly sanitized to reject `..`, backslashes, absolute paths, and disallowed extensions.
4. **Token Refresh Hardening**: HLS client implements bounded retry/refresh (at most 1 forced refresh attempt per authorization failure) to prevent infinite 401/403 loops.
