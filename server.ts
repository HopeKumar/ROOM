import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import path from 'path';
import fs from 'fs';
import { spawn } from 'child_process';
import helmet from 'helmet';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { AccessToken } from 'livekit-server-sdk';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, Firestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import {
  claimProcessingJob,
  failProcessingJob,
  finalizeProcessingJob,
  deleteMediaAndAssets,
  validateAndDeriveSourcePath,
  deriveJobStreamPath,
  deriveJobThumbnailPath,
} from './server/media_helpers';
import {
  authorizeMediaAccess,
  sanitizeHlsAssetPath,
  resolveHlsStoragePath,
  resolveThumbnailStoragePath,
  getMimeTypeForAsset,
} from './server/media_gateway';
import {
  extractBearerToken,
  requireFirebaseAuth,
  createCorsMiddleware,
  safeLog,
  vibeRateLimiter,
  mediaProcessRateLimiter,
  livekitTokenRateLimiter,
  mediaMutationRateLimiter,
  mediaStreamRateLimiter,
  mediaThumbnailRateLimiter,
  VibeRequestSchema,
  LiveKitTokenRequestSchema,
  MediaIdParamSchema,
  MediaShareRequestSchema,
  generateVibeRecommendationsWithTimeout,
} from './server/security';
import { connectMongoDB, getDbHealth, disconnectMongoDB } from './server/db';
import http from 'http';
import apiRouter from './server/routes';
import { isMongoConnected } from './server/database/connection';
import { RoomRepository } from './server/repositories/roomRepository';
import { RoomMemberRepository } from './server/repositories/roomMemberRepository';
import { initSocketIO } from './server/services/socketService';

// Read Firebase applet configuration
let firebaseAppletConfig: any = {};
try {
  const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    firebaseAppletConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
  }
} catch (e) {
  safeLog('warn', 'startup', 'Could not read firebase-applet-config.json');
}

// Initialize Firebase Admin SDK for server-authoritative Firestore & Storage operations
let adminDb: Firestore | null = null;
let adminStorageBucket: any = null;

try {
  const projectId = firebaseAppletConfig.projectId || process.env.FIREBASE_PROJECT_ID;
  if (projectId) {
    if (!getApps().length) {
      initializeApp({
        projectId,
        storageBucket: firebaseAppletConfig.storageBucket || `${projectId}.appspot.com`,
      });
    }
    const dbId = firebaseAppletConfig.firestoreDatabaseId;
    adminDb = (dbId && dbId !== '(default)') ? getFirestore(dbId) : getFirestore();
    adminStorageBucket = getStorage().bucket();
  }
} catch (adminErr) {
  safeLog('warn', 'startup', 'Firebase Admin SDK initialization warning');
}

// Helper function: Safely run subprocesses without shell string interpolation (Prevents command injection!)
function runProcess(command: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(command, args);
    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    proc.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    proc.on('close', (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`Process exited with code ${code}`));
      }
    });

    proc.on('error', (err) => {
      reject(err);
    });
  });
}

// Helper function: Upload single generated file to Firebase Storage (Admin Storage SDK ONLY)
async function uploadFileToStorage(
  filePath: string,
  storagePath: string,
  mimeType: string,
  bucket: string
): Promise<string> {
  if (!adminStorageBucket) throw new Error('Firebase Admin Storage bucket unavailable');

  const fileBuffer = fs.readFileSync(filePath);
  const file = adminStorageBucket.file(storagePath);
  await file.save(fileBuffer, {
    contentType: mimeType,
  });
  return storagePath;
}

// Helper function: Recursively upload directory to Firebase Storage (Admin Storage SDK ONLY)
async function uploadDirectoryToStorage(
  dirPath: string,
  baseStoragePath: string,
  bucket: string
): Promise<Record<string, string>> {
  const results: Record<string, string> = {};

  async function walk(currentDir: string, relativePath: string) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      const relPath = relativePath ? `${relativePath}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        await walk(fullPath, relPath);
      } else {
        let mimeType = 'application/octet-stream';
        if (entry.name.endsWith('.m3u8')) mimeType = 'application/x-mpegURL';
        else if (entry.name.endsWith('.ts')) mimeType = 'video/MP2T';
        else if (entry.name.endsWith('.jpg') || entry.name.endsWith('.jpeg')) mimeType = 'image/jpeg';

        const itemStoragePath = `${baseStoragePath}/${relPath}`;
        const downloadUrl = await uploadFileToStorage(fullPath, itemStoragePath, mimeType, bucket);
        results[itemStoragePath] = downloadUrl;
      }
    }
  }

  await walk(dirPath, '');
  return results;
}

// Initialize Gemini AI SDK if API Key is present (Server-Side ONLY)
const getGeminiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
};

/**
 * Creates and configures the Express application with all hardened security middlewares and routes.
 */
export function createApp(): express.Express {
  const app = express();

  // Configure reverse proxy trust for container environments (Cloud Run / Nginx)
  app.set('trust proxy', 1);

  // Apply Security Headers via Helmet
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      xContentTypeOptions: true,
      xFrameOptions: { action: 'sameorigin' },
    })
  );

  // Explicit CORS allowlist policy (no arbitrary suffix trust)
  app.use(createCorsMiddleware());

  // Strict Request Body Volumetric Bounds (100kb limit)
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));

  // Health check endpoint
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Mount Comprehensive MongoDB REST API Routes
  app.use('/api', apiRouter);

  // ============================================================================
  // API ROUTE 1: LIVEKIT SFU TOKEN GENERATION
  // Protected: requireFirebaseAuth -> rateLimiter -> Route Handler
  // ============================================================================
  app.post(
    '/api/livekit/token',
    requireFirebaseAuth,
    livekitTokenRateLimiter.middleware(),
    async (req, res) => {
      try {
        const { uid: authenticatedUid, displayName: userDisplayName } = (req as any).auth;
        const idToken = extractBearerToken(req);

        const bodyValidation = LiveKitTokenRequestSchema.safeParse(req.body);
        if (!bodyValidation.success) {
          safeLog('warn', '/api/livekit/token', 'Validation failed on request parameters', {
            uid: authenticatedUid,
            errors: bodyValidation.error.flatten(),
          });
          return res.status(400).json({ error: 'Invalid room ID or display name parameters' });
        }

        const { roomId, displayName } = bodyValidation.data;
        const verifiedDisplayName = displayName || userDisplayName || 'Room Member';

        // Check room access permissions: MongoDB First!
        let isAllowed = false;
        let roomExists = true;

        if (isMongoConnected()) {
          try {
            const room = await RoomRepository.findById(roomId);
            if (!room) {
              roomExists = false;
            } else {
              const visibility = room.visibility || 'public';
              const ownerId = room.ownerId;
              if (visibility === 'public' || ownerId === authenticatedUid) {
                isAllowed = true;
              } else {
                const member = await RoomMemberRepository.findMembership(room._id.toString(), authenticatedUid);
                if (member) {
                  isAllowed = true;
                }
              }
            }
          } catch (mErr) {
            safeLog('warn', '/api/livekit/token', 'MongoDB room check exception', { error: String(mErr) });
          }
        }

        if (!isAllowed && adminDb) {
          try {
            const roomDoc = await adminDb.collection('rooms').doc(roomId).get();
            if (!roomDoc.exists) {
              roomExists = false;
            } else {
              const roomData = roomDoc.data() || {};
              const visibility = roomData.visibility || 'public';
              const ownerId = roomData.ownerId;

              if (visibility === 'public' || ownerId === authenticatedUid) {
                isAllowed = true;
              } else {
                const memberDoc = await adminDb
                  .collection('rooms')
                  .doc(roomId)
                  .collection('members')
                  .doc(authenticatedUid)
                  .get();
                if (memberDoc.exists) {
                  isAllowed = true;
                }
              }
            }
          } catch (dbErr: any) {
            safeLog('info', '/api/livekit/token', `Admin DB check fallback (${dbErr?.message || dbErr}), checking REST`);
          }
        }

        if (!roomExists) {
          return res.status(404).json({ error: 'Room not found' });
        }

        if (!isAllowed && idToken) {
          const projectId = firebaseAppletConfig.projectId || process.env.FIREBASE_PROJECT_ID;
          const databaseId = firebaseAppletConfig.firestoreDatabaseId || '(default)';
          const firebaseApiKey = firebaseAppletConfig.apiKey || process.env.FIREBASE_API_KEY;

          if (projectId && firebaseApiKey) {
            const roomFetchRes = await fetch(
              `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents/rooms/${roomId}?key=${firebaseApiKey}`,
              {
                headers: {
                  Authorization: `Bearer ${idToken}`,
                },
              }
            );

            if (roomFetchRes.status === 404) {
              return res.status(404).json({ error: 'Room not found' });
            }

            if (roomFetchRes.ok) {
              const roomDoc = await roomFetchRes.json();
              const fields = roomDoc.fields || {};
              const visibility = fields.visibility?.stringValue || 'public';
              const ownerId = fields.ownerId?.stringValue;

              if (visibility === 'public' || ownerId === authenticatedUid) {
                isAllowed = true;
              } else {
                const memberFetchRes = await fetch(
                  `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents/rooms/${roomId}/members/${authenticatedUid}?key=${firebaseApiKey}`,
                  {
                    headers: {
                      Authorization: `Bearer ${idToken}`,
                    },
                  }
                );
                if (memberFetchRes.ok) {
                  isAllowed = true;
                }
              }
            }
          }
        }

        if (!isAllowed) {
          safeLog('warn', '/api/livekit/token', 'User denied room media access', {
            uid: authenticatedUid,
            roomId,
          });
          return res.status(403).json({ error: 'Access denied: You do not have permission to join this room' });
        }

        const livekitUrl = process.env.LIVEKIT_URL || process.env.VITE_LIVEKIT_URL;
        const apiKey = process.env.LIVEKIT_API_KEY;
        const apiSecret = process.env.LIVEKIT_API_SECRET;

        if (!apiKey || !apiSecret || !livekitUrl) {
          return res.status(503).json({
            error: 'LiveKit SFU credentials are not configured on the server.',
            configured: false,
          });
        }

        const at = new AccessToken(apiKey, apiSecret, {
          identity: authenticatedUid,
          name: verifiedDisplayName,
          ttl: '1h',
        });

        at.addGrant({
          roomJoin: true,
          room: roomId,
          canPublish: true,
          canSubscribe: true,
          canPublishData: true,
        });

        const token = await at.toJwt();

        safeLog('info', '/api/livekit/token', 'Issued LiveKit token', {
          uid: authenticatedUid,
          roomId,
        });

        return res.json({
          token,
          url: livekitUrl,
          configured: true,
        });
      } catch (err: any) {
        safeLog('error', '/api/livekit/token', 'Error generating LiveKit token', {
          error: err instanceof Error ? err.message : 'Unknown error',
        });
        return res.status(500).json({
          error: 'Failed to generate media token',
        });
      }
    }
  );

  // ============================================================================
  // API ROUTE 2: SMART GEMINI VIBE RECOMMENDATIONS
  // Protected: requireFirebaseAuth -> rateLimiter -> Route Handler
  // ============================================================================
  app.post(
    '/api/vibe-recommendations',
    requireFirebaseAuth,
    vibeRateLimiter.middleware(),
    async (req, res) => {
      try {
        const { uid: authenticatedUid } = (req as any).auth;

        const validationResult = VibeRequestSchema.safeParse(req.body);
        if (!validationResult.success) {
          safeLog('warn', '/api/vibe-recommendations', 'Request body validation failed', {
            uid: authenticatedUid,
            errors: validationResult.error.flatten(),
          });
          return res.status(400).json({
            error: 'Invalid request parameters or payload too large',
          });
        }

        const { prompt, mood, friendsCount } = validationResult.data;

        const ai = getGeminiClient();
        if (!ai) {
          safeLog('info', '/api/vibe-recommendations', 'Gemini API key unavailable, returning curated fallback', {
            uid: authenticatedUid,
          });
          return res.json({
            recommendations: [
              {
                title: 'Midnight Tokyo Lo-Fi Rain Walk',
                category: 'Music',
                duration: '2h 45m',
                description: 'A calming, ultra HD 4K stroll through neon-lit Shinjuku alleyways in soft rain.',
                whyItFits: 'Matches the cozy rainy mood for group ambient chill sessions.',
                videoUrl: null,
                thumbnail: null,
                moodTags: ['Cozy', 'Rain', 'Lo-Fi', '4K Ambient'],
              },
              {
                title: 'Cyberpunk Echoes 2099',
                category: 'Movie',
                duration: '1h 52m',
                description: 'A surreal sci-fi narrative through atmospheric synthscapes and deep mystery.',
                whyItFits: 'Selected for immersive group storytelling with cinematic sound design.',
                videoUrl: null,
                thumbnail: null,
                moodTags: ['Sci-Fi', 'Synthwave', 'Immersive'],
              },
              {
                title: 'Norwegian Aurora Borealis Fireside',
                category: 'Show',
                duration: '3h 10m',
                description: 'Live crackling wood fireplace under dancing green northern lights.',
                whyItFits: 'Perfect background warmth for group voice chit-chat.',
                videoUrl: null,
                thumbnail: null,
                moodTags: ['Fireside', 'Aurora', 'Calm'],
              },
            ],
            aiGenerated: false,
          });
        }

        try {
          const recommendations = await generateVibeRecommendationsWithTimeout({
            ai,
            prompt,
            mood,
            friendsCount,
            timeoutMs: 15000,
          });

          safeLog('info', '/api/vibe-recommendations', 'Successfully generated vibe recommendations', {
            uid: authenticatedUid,
            count: recommendations.length,
          });

          return res.json({
            recommendations,
            aiGenerated: true,
          });
        } catch (aiErr: any) {
          if (aiErr.message === 'GEMINI_TIMEOUT') {
            safeLog('warn', '/api/vibe-recommendations', 'Gemini AI request timed out', {
              uid: authenticatedUid,
            });
            return res.status(503).json({
              error: 'Recommendation service temporarily unavailable. Please try again.',
            });
          }

          safeLog('error', '/api/vibe-recommendations', 'Gemini AI execution error', {
            uid: authenticatedUid,
            error: aiErr instanceof Error ? aiErr.message : 'Unknown AI error',
          });

          return res.status(500).json({
            error: 'Unable to generate recommendations. Please try again.',
          });
        }
      } catch (err: any) {
        safeLog('error', '/api/vibe-recommendations', 'Unhandled exception in vibe endpoint', {
          error: err instanceof Error ? err.message : 'Unknown error',
        });
        return res.status(500).json({
          error: 'Unable to generate recommendations.',
        });
      }
    }
  );

  // ============================================================================
  // API ROUTE 3: RECURSIVE ASSET & METADATA MEDIA DELETION
  // Protected: requireFirebaseAuth -> rateLimiter -> Route Handler
  // ============================================================================
  app.post(
    '/api/media/delete',
    requireFirebaseAuth,
    mediaMutationRateLimiter.middleware(),
    async (req, res) => {
      try {
        const { uid: authenticatedUid } = (req as any).auth;

        const bodyValidation = MediaIdParamSchema.safeParse(req.body);
        if (!bodyValidation.success) {
          return res.status(400).json({ error: 'Valid media ID is required' });
        }
        const { mediaId } = bodyValidation.data;

        if (!adminDb || !adminStorageBucket) {
          return res.status(500).json({ error: 'Server configuration error' });
        }

        const result = await deleteMediaAndAssets({
          adminDb,
          adminStorageBucket,
          authenticatedUid,
          mediaId,
        });

        if (result.status !== 200) {
          return res.status(result.status).json({ error: result.error || 'Deletion failed' });
        }

        safeLog('info', '/api/media/delete', 'Media and assets deleted', {
          uid: authenticatedUid,
          mediaId,
        });

        return res.json({ success: true, message: 'Media and storage asset tree deleted successfully' });
      } catch (err: any) {
        safeLog('error', '/api/media/delete', 'Error in media delete', {
          error: err instanceof Error ? err.message : 'Unknown error',
        });
        return res.status(500).json({ error: 'Failed to delete media assets' });
      }
    }
  );

  // ============================================================================
  // API ROUTE 4: SHARE MEDIA TO ROOM (EXPLICIT SHARING CONSENT)
  // Protected: requireFirebaseAuth -> rateLimiter -> Route Handler
  // ============================================================================
  app.post(
    '/api/media/share-to-room',
    requireFirebaseAuth,
    mediaMutationRateLimiter.middleware(),
    async (req, res) => {
      try {
        const { uid: authenticatedUid } = (req as any).auth;

        const bodyValidation = MediaShareRequestSchema.safeParse(req.body);
        if (!bodyValidation.success) {
          return res.status(400).json({ error: 'Valid roomId and mediaId are required' });
        }
        const { roomId, mediaId } = bodyValidation.data;

        if (!adminDb) {
          return res.status(500).json({ error: 'Server configuration error' });
        }

        const roomRef = adminDb.collection('rooms').doc(roomId);
        const mediaRef = adminDb.collection('users').doc(authenticatedUid).collection('media').doc(mediaId);

        const [roomSnap, mediaSnap] = await Promise.all([roomRef.get(), mediaRef.get()]);

        if (!roomSnap.exists) {
          return res.status(404).json({ error: 'Room not found' });
        }

        if (!mediaSnap.exists) {
          return res.status(404).json({ error: 'Media not found or you are not the owner' });
        }

        const roomData = roomSnap.data() || {};
        const isOwner = roomData.ownerId === authenticatedUid;
        const isPublic = roomData.visibility === 'public';

        if (!isOwner && !isPublic) {
          const memberSnap = await roomRef.collection('members').doc(authenticatedUid).get();
          if (!memberSnap.exists) {
            return res.status(403).json({ error: 'You are not a member of this room' });
          }
        }

        const sharePayload = {
          mediaId,
          roomId,
          ownerUid: authenticatedUid,
          active: true,
          sharedByUid: authenticatedUid,
          sharedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          title: mediaSnap.data()?.title || 'Shared Media',
          durationSeconds: mediaSnap.data()?.durationSeconds || 0,
          thumbnailUrl: `/api/media/thumbnail/${mediaId}?roomId=${roomId}`,
          manifestUrl: `/api/media/hls/${mediaId}/master.m3u8?roomId=${roomId}`,
        };

        await Promise.all([
          adminDb.collection('rooms').doc(roomId).collection('mediaShares').doc(mediaId).set(sharePayload),
          adminDb.collection('rooms').doc(roomId).collection('shared_media').doc(mediaId).set(sharePayload),
        ]);

        safeLog('info', '/api/media/share-to-room', 'Media shared to room', {
          uid: authenticatedUid,
          roomId,
          mediaId,
        });

        return res.json({
          success: true,
          sharedMediaId: mediaId,
          roomId,
        });
      } catch (err: any) {
        safeLog('error', '/api/media/share-to-room', 'Error sharing media to room', {
          error: err instanceof Error ? err.message : 'Unknown error',
        });
        return res.status(500).json({ error: 'Failed to share media to room' });
      }
    }
  );

  // ============================================================================
  // API ROUTE 5: UNSHARE MEDIA FROM ROOM
  // Protected: requireFirebaseAuth -> rateLimiter -> Route Handler
  // ============================================================================
  app.post(
    '/api/media/unshare-from-room',
    requireFirebaseAuth,
    mediaMutationRateLimiter.middleware(),
    async (req, res) => {
      try {
        const { uid: authenticatedUid } = (req as any).auth;

        const bodyValidation = MediaShareRequestSchema.safeParse(req.body);
        if (!bodyValidation.success) {
          return res.status(400).json({ error: 'Valid roomId and mediaId are required' });
        }
        const { roomId, mediaId } = bodyValidation.data;

        if (!adminDb) {
          return res.status(500).json({ error: 'Server configuration error' });
        }

        const mediaShareRef = adminDb.collection('rooms').doc(roomId).collection('mediaShares').doc(mediaId);
        const sharedMediaRef = adminDb.collection('rooms').doc(roomId).collection('shared_media').doc(mediaId);

        const [mediaShareSnap, sharedMediaSnap] = await Promise.all([
          mediaShareRef.get(),
          sharedMediaRef.get(),
        ]);

        if (!mediaShareSnap.exists && !sharedMediaSnap.exists) {
          return res.status(404).json({ error: 'Media is not currently shared in this room' });
        }

        const shareData = mediaShareSnap.exists ? (mediaShareSnap.data() || {}) : (sharedMediaSnap.data() || {});
        const isMediaOwner = shareData.ownerUid === authenticatedUid;

        const roomDocSnap = await adminDb.collection('rooms').doc(roomId).get();
        const isRoomOwner = roomDocSnap.exists && roomDocSnap.data()?.ownerId === authenticatedUid;

        if (!isMediaOwner && !isRoomOwner) {
          return res.status(403).json({ error: 'Only the media owner or room host can unshare media from this room' });
        }

        await Promise.all([
          mediaShareRef.delete().catch(() => {}),
          sharedMediaRef.delete().catch(() => {}),
        ]);

        safeLog('info', '/api/media/unshare-from-room', 'Media unshared from room', {
          uid: authenticatedUid,
          roomId,
          mediaId,
        });

        return res.json({ success: true, message: 'Media unshared from room' });
      } catch (err: any) {
        safeLog('error', '/api/media/unshare-from-room', 'Error unsharing media', {
          error: err instanceof Error ? err.message : 'Unknown error',
        });
        return res.status(500).json({ error: 'Failed to unshare media from room' });
      }
    }
  );

  // Enforce private, no-store cache policy on all private media delivery endpoints
  app.use(['/api/media/thumbnail', '/api/media/hls'], (_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    next();
  });

  // ============================================================================
  // API ROUTE 6: PRIVATE THUMBNAIL GATEWAY
  // Protected: requireFirebaseAuth -> rateLimiter -> Route Handler
  // ============================================================================
  app.get(
    '/api/media/thumbnail/:mediaId',
    requireFirebaseAuth,
    mediaThumbnailRateLimiter.middleware((req) => (req as any).auth?.uid || req.ip),
    async (req, res) => {
      try {
        const { uid: authenticatedUid } = (req as any).auth;
        const mediaId = req.params.mediaId;
        const roomId = typeof req.query.roomId === 'string' ? req.query.roomId : undefined;

        if (!mediaId || typeof mediaId !== 'string') {
          return res.status(400).json({ error: 'Invalid media ID' });
        }

        if (!adminDb || !adminStorageBucket) {
          return res.status(500).json({ error: 'Server configuration error' });
        }

        const authResult = await authorizeMediaAccess({
          adminDb,
          authenticatedUid,
          mediaId,
          roomIdHint: roomId,
        });

        if (!authResult.authorized) {
          safeLog('warn', '/api/media/thumbnail', 'Unauthorized thumbnail access', {
            uid: authenticatedUid,
            mediaId,
            status: authResult.status,
          });
          return res.status(authResult.status).json({ error: 'Access denied' });
        }

        const mediaOwnerUid = authResult.ownerUid!;
        const processingJobId = authResult.processingJobId!;

        const thumbnailPath = resolveThumbnailStoragePath(mediaOwnerUid, mediaId, processingJobId);
        const file = adminStorageBucket.file(thumbnailPath);
        const [exists] = await file.exists();

        if (!exists) {
          return res.status(404).json({ error: 'Thumbnail not found' });
        }

        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Vary', 'Authorization, Origin');

        try {
          const [metadata] = await file.getMetadata();
          if (metadata && metadata.size) {
            res.setHeader('Content-Length', metadata.size.toString());
          }
        } catch {
          // Ignore metadata fetch error
        }

        const readStream = file.createReadStream();
        readStream.on('error', (streamErr: any) => {
          safeLog('error', '/api/media/thumbnail', 'Error streaming thumbnail', {
            error: streamErr instanceof Error ? streamErr.message : 'Stream error',
          });
          if (!res.headersSent) {
            res.status(500).json({ error: 'Failed to stream thumbnail' });
          }
        });

        readStream.pipe(res);
      } catch (err: any) {
        safeLog('error', '/api/media/thumbnail', 'Error in thumbnail gateway', {
          error: err instanceof Error ? err.message : 'Unknown error',
        });
        return res.status(500).json({ error: 'Failed to retrieve thumbnail' });
      }
    }
  );

  // ============================================================================
  // API ROUTE 7: PRIVATE HLS STREAM GATEWAY (MANIFESTS & VIDEO SEGMENTS)
  // Protected: requireFirebaseAuth -> rateLimiter -> Route Handler
  // ============================================================================
  app.get(
    ['/api/media/hls/:mediaId/*', '/api/media/hls/:mediaId'],
    requireFirebaseAuth,
    mediaStreamRateLimiter.middleware((req) => `${(req as any).auth?.uid || req.ip}:${req.params.mediaId}`),
    async (req, res) => {
      try {
        const { uid: authenticatedUid } = (req as any).auth;
        const mediaId = req.params.mediaId;
        const wildcardPath = req.params[0] || 'master.m3u8';
        const roomId = typeof req.query.roomId === 'string' ? req.query.roomId : undefined;

        if (!mediaId || typeof mediaId !== 'string') {
          return res.status(400).json({ error: 'Invalid media ID' });
        }

        const pathSanitizeResult = sanitizeHlsAssetPath(wildcardPath);
        if (!pathSanitizeResult.isValid || !pathSanitizeResult.sanitizedPath) {
          return res.status(400).json({ error: pathSanitizeResult.error || 'Invalid asset path' });
        }
        const sanitizedRelativePath = pathSanitizeResult.sanitizedPath;

        if (!adminDb || !adminStorageBucket) {
          return res.status(500).json({ error: 'Server configuration error' });
        }

        const authResult = await authorizeMediaAccess({
          adminDb,
          authenticatedUid,
          mediaId,
          roomIdHint: roomId,
        });

        if (!authResult.authorized) {
          safeLog('warn', '/api/media/hls', 'Unauthorized HLS stream access attempt', {
            uid: authenticatedUid,
            mediaId,
            status: authResult.status,
          });
          return res.status(authResult.status).json({ error: 'Access denied' });
        }

        const mediaOwnerUid = authResult.ownerUid!;
        const processingJobId = authResult.processingJobId!;
        const processingVersion = authResult.processingVersion || 1;

        const storagePath = resolveHlsStoragePath(
          mediaOwnerUid,
          mediaId,
          processingJobId,
          processingVersion,
          sanitizedRelativePath
        );

        const file = adminStorageBucket.file(storagePath);
        const [exists] = await file.exists();

        if (!exists) {
          return res.status(404).json({ error: 'HLS stream asset not found' });
        }

        const mimeType = getMimeTypeForAsset(sanitizedRelativePath);
        res.setHeader('Content-Type', mimeType);
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Vary', 'Authorization, Origin');

        res.setHeader('Accept-Ranges', 'bytes');

        let totalSize: number | undefined;
        try {
          const [metadata] = await file.getMetadata();
          if (metadata && metadata.size) {
            totalSize = parseInt(metadata.size.toString(), 10);
          }
        } catch {
          // Ignore metadata error
        }

        // Support HTTP Range requests for video/audio segments and partial media
        const range = req.headers.range;
        if (range && totalSize !== undefined && !isNaN(totalSize) && totalSize > 0) {
          const parts = range.replace(/bytes=/, '').split('-');
          const start = parseInt(parts[0], 10);
          const end = parts[1] ? parseInt(parts[1], 10) : totalSize - 1;

          if (!isNaN(start) && !isNaN(end) && start <= end && start < totalSize && end < totalSize) {
            res.status(206);
            res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
            res.setHeader('Content-Length', (end - start + 1).toString());

            const rangeStream = file.createReadStream({ start, end });
            rangeStream.on('error', (streamErr: any) => {
              safeLog('error', '/api/media/hls', 'Error streaming HLS range asset', {
                error: streamErr instanceof Error ? streamErr.message : 'Stream error',
              });
              if (!res.headersSent) {
                res.status(500).json({ error: 'Failed to stream HLS asset' });
              }
            });
            rangeStream.pipe(res);
            return;
          }
        }

        if (totalSize !== undefined && !isNaN(totalSize)) {
          res.setHeader('Content-Length', totalSize.toString());
        }

        const readStream = file.createReadStream();
        readStream.on('error', (streamErr: any) => {
          safeLog('error', '/api/media/hls', 'Error streaming HLS asset', {
            error: streamErr instanceof Error ? streamErr.message : 'Stream error',
          });
          if (!res.headersSent) {
            res.status(500).json({ error: 'Failed to stream HLS asset' });
          }
        });

        readStream.pipe(res);
      } catch (err: any) {
        safeLog('error', '/api/media/hls', 'Error streaming private HLS asset', {
          error: err instanceof Error ? err.message : 'Unknown error',
        });
        return res.status(500).json({ error: 'Failed to stream private HLS asset' });
      }
    }
  );

  // ============================================================================
  // API ROUTE 8: VIDEO PROCESSING & HLS TRANSCODING PIPELINE
  // Protected: requireFirebaseAuth -> rateLimiter -> Route Handler
  // ============================================================================
  app.post(
    '/api/media/process',
    requireFirebaseAuth,
    mediaProcessRateLimiter.middleware(),
    async (req, res) => {
      let tempDir: string | null = null;
      let authenticatedUid = '';
      let mediaId = '';
      let storageBucket = '';
      let currentJobId = '';

      try {
        const { uid } = (req as any).auth;
        authenticatedUid = uid;

        const bodyValidation = MediaIdParamSchema.safeParse(req.body);
        if (!bodyValidation.success) {
          return res.status(400).json({ error: 'Valid media ID is required' });
        }
        mediaId = bodyValidation.data.mediaId;

        const projectId = firebaseAppletConfig.projectId || process.env.FIREBASE_PROJECT_ID;
        storageBucket = firebaseAppletConfig.storageBucket || `${projectId}.appspot.com`;

        // Require Admin Firestore and Admin Storage (No weak fallback for media processing)
        if (!adminDb || !adminStorageBucket) {
          return res.status(500).json({ error: 'Server misconfiguration: Firebase Admin Firestore and Storage are required for media processing' });
        }

        // 2. Fetch Media Metadata & Perform Atomic Concurrency Claim
        const claimResult = await claimProcessingJob({
          adminDb,
          authenticatedUid,
          mediaId,
          forceRetry: Boolean(req.body.forceRetry),
        });

        if (claimResult.status !== 200) {
          return res.status(claimResult.status).json({ error: claimResult.error || 'Job claim rejected' });
        }

        currentJobId = claimResult.jobId!;
        const fields = claimResult.fields || {};
        const fileName = claimResult.fileName || 'source_media.mp4';
        const storagePath = claimResult.storagePath || '';

        // 3. Server-side Storage Source Derivation & Path Security Validation
        const pathValidation = validateAndDeriveSourcePath(authenticatedUid, mediaId, fileName, storagePath);
        if (!pathValidation.isValid) {
          return res.status(400).json({ error: pathValidation.error || 'Invalid storage path or traversal detected' });
        }

        // Verify file existence in Firebase Storage using Admin SDK
        const sourceFile = adminStorageBucket.file(storagePath);
        const [exists] = await sourceFile.exists();
        if (!exists) {
          await failProcessingJob({
            adminDb,
            authenticatedUid,
            mediaId,
            jobId: currentJobId,
            error: 'Source media file missing in Storage',
          });
          return res.status(400).json({ error: 'Source media file does not exist in Storage' });
        }

        // 4. Create temporary workspace directory
        tempDir = path.join('/tmp', `room-media-${mediaId}-${Date.now()}`);
        fs.mkdirSync(tempDir, { recursive: true });

        const sourcePath = path.join(tempDir, 'source_media');

        // 5. Download source media using streaming I/O (Bounded memory pipeline)
        const writeStream = fs.createWriteStream(sourcePath);
        await new Promise<void>((resolve, reject) => {
          const readStream = sourceFile.createReadStream();
          readStream.on('error', (err: any) => {
            writeStream.destroy();
            reject(new Error('Source Storage read stream error'));
          });
          writeStream.on('error', (err: any) => {
            readStream.destroy();
            reject(new Error('Local disk write stream error'));
          });
          writeStream.on('finish', () => resolve());
          readStream.pipe(writeStream);
        });

        // 6. Inspect metadata using ffprobe via safe process spawning
        let durationSeconds = 0;
        let sourceSizeBytes = fs.statSync(sourcePath).size;
        let width = 1280;
        let height = 720;
        let audioPresence = true;

        try {
          const ffprobeResult = await runProcess('/usr/bin/ffprobe', [
            '-v', 'error',
            '-show_entries', 'format=duration,size,bit_rate:stream=index,codec_type,codec_name,width,height,r_frame_rate',
            '-of', 'json',
            sourcePath,
          ]);
          const ffprobeData = JSON.parse(ffprobeResult.stdout || '{}');
          const streams = ffprobeData.streams || [];
          const format = ffprobeData.format || {};

          durationSeconds = Math.round(parseFloat(format.duration || '0') * 10) / 10 || 0;
          sourceSizeBytes = parseInt(format.size || String(sourceSizeBytes), 10);

          const videoStream = streams.find((s: any) => s.codec_type === 'video');
          const audioStream = streams.find((s: any) => s.codec_type === 'audio');

          if (videoStream) {
            width = videoStream.width || 1280;
            height = videoStream.height || 720;
          }
          audioPresence = Boolean(audioStream);
        } catch (ffErr) {
          safeLog('warn', '/api/media/process', 'ffprobe warning, using defaults');
        }

        // 7. Calculate Transcoding Ladder (No upscaling above source height!)
        const targetHeights = [360, 480, 720, 1080].filter((h) => h <= height || h === 360);
        if (targetHeights.length === 0) {
          targetHeights.push(360);
        }

        const hlsDir = path.join(tempDir, 'hls');
        fs.mkdirSync(hlsDir, { recursive: true });

        const availableQualities: string[] = [];

        for (const targetH of targetHeights) {
          const qualityName = `${targetH}p`;
          availableQualities.push(qualityName);
          const variantDir = path.join(hlsDir, qualityName);
          fs.mkdirSync(variantDir, { recursive: true });

          const targetW = Math.round(((targetH * width) / height) / 2) * 2;
          const segmentFilename = path.join(variantDir, 'segment_%03d.ts');
          const playlistFilename = path.join(variantDir, 'index.m3u8');

          let bitrate = '800k';
          let maxrate = '856k';
          let bufsize = '1200k';

          if (targetH >= 1080) {
            bitrate = '2800k';
            maxrate = '2996k';
            bufsize = '4200k';
          } else if (targetH >= 720) {
            bitrate = '1400k';
            maxrate = '1498k';
            bufsize = '2100k';
          } else if (targetH >= 480) {
            bitrate = '800k';
            maxrate = '856k';
            bufsize = '1200k';
          } else {
            bitrate = '400k';
            maxrate = '428k';
            bufsize = '600k';
          }

          const ffmpegArgs = [
            '-y',
            '-i', sourcePath,
            '-vf', `scale=${targetW}:${targetH}`,
            '-c:v', 'libx264',
            '-profile:v', 'main',
            '-crf', '22',
            '-maxrate', maxrate,
            '-bufsize', bufsize,
            '-c:a', 'aac',
            '-ar', '48000',
            '-b:a', '128k',
            '-hls_time', '4',
            '-hls_playlist_type', 'vod',
            '-hls_segment_filename', segmentFilename,
            playlistFilename,
          ];

          await runProcess('/usr/bin/ffmpeg', ffmpegArgs);
        }

        // 8. Generate Master HLS Multi-Bitrate Playlist
        let masterPlaylistContent = '#EXTM3U\n#EXT-X-VERSION:3\n';
        for (const qualityName of availableQualities) {
          const h = parseInt(qualityName, 10);
          let bw = 800000;
          if (h >= 1080) bw = 3000000;
          else if (h >= 720) bw = 1500000;
          else if (h >= 480) bw = 900000;
          else bw = 500000;

          const w = Math.round(((h * width) / height) / 2) * 2;
          masterPlaylistContent += `#EXT-X-STREAM-INF:BANDWIDTH=${bw},RESOLUTION=${w}x${h}\n${qualityName}/index.m3u8\n`;
        }

        fs.writeFileSync(path.join(hlsDir, 'master.m3u8'), masterPlaylistContent);

        // 9. Generate Representative Poster Thumbnail (at 10% duration or 2s)
        const seekTime = Math.min(2, Math.max(0.5, durationSeconds * 0.1)).toFixed(1);
        const thumbnailPath = path.join(tempDir, 'thumbnail.jpg');
        try {
          await runProcess('/usr/bin/ffmpeg', [
            '-ss', seekTime,
            '-i', sourcePath,
            '-vframes', '1',
            '-q:v', '2',
            thumbnailPath,
          ]);
        } catch (thumbErr) {
          safeLog('warn', '/api/media/process', 'Thumbnail generation warning');
        }

        // 10. Upload Transcoded Assets to Firebase Storage
        const version = 1;
        const baseStreamStoragePath = `users/${authenticatedUid}/media/${mediaId}/stream/v${version}/${currentJobId}`;
        const thumbnailStoragePath = `users/${authenticatedUid}/media/${mediaId}/thumbnail/${currentJobId}/thumbnail.jpg`;

        if (fs.existsSync(thumbnailPath)) {
          try {
            await uploadFileToStorage(
              thumbnailPath,
              thumbnailStoragePath,
              'image/jpeg',
              storageBucket
            );
          } catch (tErr) {
            safeLog('warn', '/api/media/process', 'Failed to upload thumbnail');
          }
        }

        await uploadDirectoryToStorage(
          hlsDir,
          baseStreamStoragePath,
          storageBucket
        );

        const masterManifestStoragePath = `${baseStreamStoragePath}/master.m3u8`;
        const privateMasterManifestUrl = `/api/media/hls/${mediaId}/master.m3u8`;
        const privateThumbnailUrl = `/api/media/thumbnail/${mediaId}`;

        // 11. Update Firestore Document with Authoritative Ready Metadata using ATOMIC TRANSACTION
        const readyData = {
          version,
          sourceMimeType: fields.mimeType?.stringValue || fields.mimeType || 'video/mp4',
          sourceSizeBytes,
          durationSeconds,
          width,
          height,
          audioPresence,
          thumbnailUrl: privateThumbnailUrl,
          streaming: {
            protocol: 'hls' as const,
            manifestPath: masterManifestStoragePath,
            manifestUrl: privateMasterManifestUrl,
            availableQualities,
          },
        };

        const finalizationResult = await finalizeProcessingJob({
          adminDb,
          authenticatedUid,
          mediaId,
          jobId: currentJobId,
          readyData,
        });

        if (finalizationResult.status !== 200) {
          safeLog('warn', '/api/media/process', 'Finalization aborted for media', {
            mediaId,
            status: finalizationResult.status,
          });
          if (adminStorageBucket) {
            try {
              if (baseStreamStoragePath) {
                await adminStorageBucket.deleteFiles({ prefix: `${baseStreamStoragePath}/` });
              }
              if (currentJobId) {
                await adminStorageBucket.deleteFiles({ prefix: `users/${authenticatedUid}/media/${mediaId}/thumbnail/${currentJobId}/` });
              }
            } catch (cleanErr) {
              safeLog('warn', '/api/media/process', 'Failed to clean up stale worker stream assets');
            }
          }
          return res.status(finalizationResult.status).json({ error: finalizationResult.error || 'Finalization failed' });
        }

        safeLog('info', '/api/media/process', 'Media processing finalized successfully', {
          uid: authenticatedUid,
          mediaId,
        });

        return res.json({
          success: true,
          mediaId,
          processingJobId: currentJobId,
          processingStatus: 'ready',
          durationSeconds,
          width,
          height,
          audioPresence,
          thumbnailUrl: privateThumbnailUrl,
          streaming: {
            protocol: 'hls',
            manifestPath: masterManifestStoragePath,
            manifestUrl: privateMasterManifestUrl,
            availableQualities,
          },
        });
      } catch (err: any) {
        safeLog('error', '/api/media/process', 'Video Processing Error', {
          error: err instanceof Error ? err.message : 'Unknown error',
        });

        if (adminStorageBucket && authenticatedUid && mediaId && currentJobId) {
          try {
            await adminStorageBucket.deleteFiles({ prefix: `users/${authenticatedUid}/media/${mediaId}/stream/v1/${currentJobId}/` });
            await adminStorageBucket.deleteFiles({ prefix: `users/${authenticatedUid}/media/${mediaId}/thumbnail/${currentJobId}/` });
          } catch (cleanErr) {
            safeLog('warn', '/api/media/process', 'Failed to clean up failed job assets');
          }
        }

        if (authenticatedUid && mediaId && currentJobId && adminDb) {
          await failProcessingJob({
            adminDb,
            authenticatedUid,
            mediaId,
            jobId: currentJobId,
            error: 'Video processing failed',
          });
        }

        return res.status(500).json({
          error: 'Video processing failed',
        });
      } finally {
        if (tempDir && fs.existsSync(tempDir)) {
          try {
            fs.rmSync(tempDir, { recursive: true, force: true });
          } catch (rmErr) {
            safeLog('warn', '/api/media/process', 'Failed to clean temp directory');
          }
        }
      }
    }
  );

  // Database Health Check Endpoint (Phase 1/2 Database Provider Status)
  app.get('/api/db-health', (req, res) => {
    const dbHealth = getDbHealth(adminDb);
    const statusCode = dbHealth.connected ? 200 : 503;
    return res.status(statusCode).json({
      status: dbHealth.connected ? 'ok' : 'degraded',
      database: dbHealth,
      timestamp: new Date().toISOString(),
    });
  });

  // Catch-all 404 handler for API routes
  app.all('/api/*', (req, res) => {
    return res.status(404).json({ error: 'API endpoint not found' });
  });

  // Global Error Handler: Never leak stack traces, internal paths, or credentials
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    safeLog('error', req.path, 'Unhandled Express Server Error', {
      error: err instanceof Error ? err.message : 'Internal Server Error',
    });
    if (res.headersSent) {
      return next(err);
    }
    return res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

async function startServer() {
  try {
    await connectMongoDB();
  } catch (err: any) {
    safeLog('error', 'server', `Failed to start server due to database connection error: ${err?.message || err}`);
    process.exit(1);
  }

  const app = createApp();
  const PORT = parseInt(process.env.PORT || '3000', 10);

  // Serve app via Vite middleware in dev mode, static files in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    app.use('*', async (req, res, next) => {
      const url = req.originalUrl;
      try {
        let template = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8');
        template = await vite.transformIndexHtml(url, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  initSocketIO(server);

  server.listen(PORT, '0.0.0.0', () => {
    safeLog('info', 'server', `Server listening on port ${PORT} with MongoDB and Socket.IO`);
  });

  server.on('error', (e: any) => {
    if (e.code === 'EADDRINUSE') {
      safeLog('error', 'server', `Port ${PORT} is already in use.`);
      process.exit(1);
    }
  });

  // Graceful shutdown
  const handleShutdown = async (signal: string) => {
    safeLog('info', 'server', `Received ${signal}, shutting down gracefully...`);
    await disconnectMongoDB();
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => handleShutdown('SIGTERM'));
  process.on('SIGINT', () => handleShutdown('SIGINT'));
}

if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
  startServer();
}
