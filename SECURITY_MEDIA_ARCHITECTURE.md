# Private Media Authorization & HLS Gateway Architecture (ROOM H5)

## 1. Executive Summary & Security Goals

The ROOM Private Media Gateway provides a cryptographically secure, zero-trust media delivery pipeline. All private media (uploaded source videos, transcoded HLS multi-bitrate streams, and extracted video poster thumbnails) are strictly protected against unauthorized access, credential forgery, room membership spoofing, and file-system path traversal.

### Threat Vectors Mitigated

| Threat Vector | Mitigation Strategy |
| :--- | :--- |
| **Direct Firebase Storage Access** | `storage.rules` sets `allow read: if false;` across all private user media storage paths (`source/`, `thumbnail/`, `stream/`). No client can bypass the gateway. |
| **Path Traversal Attacks** | `sanitizeHlsAssetPath` enforces strict regex whitelisting, blocks `..`, backslashes, decoded traversal (`%2e%2e`, `%2f`), restricts depth to $\le 3$, and validates allowed extensions. |
| **Arbitrary Storage Paths** | The gateway never accepts storage paths from the client. The storage path is derived authoritatively using `resolveHlsStoragePath` and `resolveThumbnailStoragePath`. |
| **Owner Spoofing** | Caller identity is derived exclusively from verified Firebase Authentication tokens (`req.auth.uid`). Claims in the request body or query parameters are ignored. |
| **Room ID Spoofing** | The gateway verifies the referenced room exists, validates format with `^[a-zA-Z0-9_\-]+$`, and requires verified room ownership, public room status, or explicit room membership. |
| **Unshared Media Access** | Room playback strictly requires an authoritative record in `rooms/{roomId}/mediaShares/{mediaId}` with `active: true`. Non-shared media is rejected with 403. |
| **Revoked Media Shares** | When media is unshared or marked `active: false`, authorization is immediately revoked. Subsequent HLS manifest and segment requests are blocked. |
| **Deleted Rooms or Media** | If either the room or the underlying media document is deleted, authorization fails immediately with generic error codes. |
| **Incomplete Processing / Unready Media** | Media in `uploading`, `processing`, or `failed` states cannot be streamed; requests return 400 (for owner) or 403 (for room participants). |
| **HLS Child Resource Bypasses** | Every individual segment (`.ts`), rendition playlist (`.m3u8`), and subtitle track (`.vtt`) is independently authorized through the gateway with Bearer token authentication. |
| **Information Leakage** | All unauthorized room attempts return generic `Access denied` messages to prevent room enumeration or document existence probing. |

---

## 2. Canonical Security Authorization Chain

The Gateway enforces a mandatory, non-bypassable sequence for every request:

```
┌─────────────────────────────────────────────────────────────┐
│ 1. AUTHENTICATION                                            │
│    Bearer Firebase ID Token verified (extracts caller UID)   │
└──────────────────────────────┬──────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────┐
│ 2. AUTHORIZATION CONTEXT RESOLUTION                         │
│    Is caller the Media Owner? OR Room ID Hint Provided?     │
└──────────────┬──────────────────────────────┬───────────────┘
               │ (Owner Context)              │ (Room Context)
               ▼                              ▼
┌──────────────────────────────┐┌──────────────────────────────┐
│ 3A. OWNER LIBRARY ACCESS     ││ 3B. ROOM ACCESS VALIDATION   │
│ - users/{uid}/media/{id}     ││ - rooms/{roomId} exists      │
│ - data.ownerUid === uid      ││ - caller is owner or member  │
│ - data.id === mediaId        ││   (or room is public)        │
└──────────────┬───────────────┘└──────────────┬───────────────┘
               │                               │
               │                               ▼
               │                ┌──────────────────────────────┐
               │                │ 4. EXPLICIT MEDIA SHARE      │
               │                │ - rooms/{roomId}/            │
               │                │   mediaShares/{mediaId}      │
               │                │ - share.active === true      │
               │                │ - share.ownerUid extracted   │
               │                └──────────────┬───────────────┘
               │                               │
               │                               ▼
               │                ┌──────────────────────────────┐
               │                │ 5. CANONICAL MEDIA BINDING   │
               │                │ - users/{shareOwner}/        │
               │                │   media/{mediaId} exists     │
               │                │ - media.ownerUid === shareOwner
               └──────────────┬─┘└─────────────┬───────────────┘
                              │                │
                              ▼                ▼
┌─────────────────────────────────────────────────────────────┐
│ 6. MEDIA READY & INTEGRITY CHECK                            │
│    - processingStatus === 'ready'                           │
│    - processingJobId is valid non-empty string              │
└──────────────────────────────┬──────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────┐
│ 7. AUTHORITATIVE CANONICAL PATH DERIVATION                  │
│    Derived on server from ownerUid + mediaId + jobId        │
└──────────────────────────────┬──────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────┐
│ 8. AUTHORIZED DELIVERY                                      │
│    Private Cache-Control, Security Headers, Range Streaming │
└─────────────────────────────────────────────────────────────┘
```

---

## 3. Storage Layer Isolation (`storage.rules`)

Firebase Storage rules block all direct client reads to prevent token guessing, URL leakage, or unauthorized public access:

```javascript
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    // Block direct client access to all private media folders
    match /users/{userId}/media/{mediaId}/source/{fileName} {
      allow read: if false; // All reading must route through Private Media Gateway
      allow write: if request.auth != null && request.auth.uid == userId;
    }

    match /users/{userId}/media/{mediaId}/thumbnail/{allPaths=**} {
      allow read: if false; // Private Gateway authorization required
      allow write: if false; // Server-side admin SDK writes only
    }

    match /users/{userId}/media/{mediaId}/stream/{allPaths=**} {
      allow read: if false; // Private Gateway authorization required
      allow write: if false; // Server-side admin SDK writes only
    }
  }
}
```

---

## 4. Gateway Endpoints & Routing

### 1. Poster Thumbnail Gateway
*   **Path**: `GET /api/media/thumbnail/:mediaId?roomId=:roomId`
*   **Protection**: `requireFirebaseAuth` + `mediaThumbnailRateLimiter` (120 req/min per UID)
*   **Storage Path**: `resolveThumbnailStoragePath(ownerUid, mediaId, jobId)`
*   **Headers**:
    *   `Content-Type: image/jpeg`
    *   `Cache-Control: private, max-age=3600`
    *   `Cross-Origin-Resource-Policy: cross-origin`
    *   `X-Content-Type-Options: nosniff`
    *   `Vary: Authorization, Origin`

### 2. Private HLS Stream Gateway
*   **Path**: `GET /api/media/hls/:mediaId/*?roomId=:roomId`
*   **Protection**: `requireFirebaseAuth` + `mediaStreamRateLimiter` (600 req/min per UID+mediaId)
*   **Storage Path**: `resolveHlsStoragePath(ownerUid, mediaId, jobId, version, sanitizedRelativePath)`
*   **Range Requests**: Supports HTTP 206 Partial Content for video/audio segments (`Accept-Ranges: bytes`)
*   **Headers**:
    *   `Content-Type`: Automatically mapped (`application/vnd.apple.mpegurl`, `video/MP2T`, `text/vtt`, etc.)
    *   `Cache-Control`:
        *   Segments (`.ts`): `private, max-age=86400, immutable`
        *   Manifests (`.m3u8`): `private, no-cache, no-store, must-revalidate`
    *   `Cross-Origin-Resource-Policy: cross-origin`
    *   `X-Content-Type-Options: nosniff`
    *   `Vary: Authorization, Origin`

---

## 5. Client Player Integration (`HLSProvider.ts`)

Private HLS delivery requires authenticating every sub-request (playlists, segments, keys). The `HLSProvider` hooks into `Hls.js`'s `xhrSetup`:

```typescript
// src/lib/media/providers/HLSProvider.ts
const hls = new Hls({
  xhrSetup: (xhr: XMLHttpRequest, url: string) => {
    // Attach current user's Firebase Auth token
    if (authToken) {
      xhr.setRequestHeader('Authorization', `Bearer ${authToken}`);
    }
    // Propagate roomId context to all relative child playlist and segment URLs
    if (roomId && !url.includes('roomId=')) {
      const delimiter = url.includes('?') ? '&' : '?';
      xhr.open('GET', `${url}${delimiter}roomId=${encodeURIComponent(roomId)}`, true);
    }
  }
});
```

---

## 6. Automated Security Verification

The architecture is covered by 26 automated unit and integration tests in `tests/media_gateway_authorization.test.ts`:

1.  **AUTH-01 to AUTH-03**: Authentication and input format validation.
2.  **LIB-01 to LIB-04**: Personal library isolation and readiness validation.
3.  **ROOM-01 to ROOM-09**: Room membership, explicit media sharing, revocation, and lifecycle handling.
4.  **IDENT-01 to IDENT-03**: Identity spoofing and ownership mismatch defense.
5.  **HLS-01 to HLS-06**: Path traversal defense, URL decode sanitization, extension validation, and canonical derivation.
6.  **PRIV-01**: Information leakage defense and generic access-denied error assertions.
