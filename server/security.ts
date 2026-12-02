import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { GoogleGenAI, Type } from '@google/genai';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import fs from 'fs';
import path from 'path';

/**
 * ============================================================================
 * ROOM SERVER SECURITY & API HARDENING MODULE (H4.1)
 * ============================================================================
 * Provides:
 * 1. Firebase Admin ID-Token Verification & Reusable requireFirebaseAuth Middleware
 * 2. In-Memory Sliding-Window Rate Limiting (Using Verified UID as Primary Key)
 * 3. Explicit CORS Allowlist (No broad wildcard/suffix trust)
 * 4. Strict Request Schemas (Zod)
 * 5. Gemini Metadata Generation (No arbitrary URL hallucinations)
 * 6. HTTPS-Only URL Policy (Browser-consumed; no server-side fetching)
 * 7. Structured Secret-Redacting Logging
 * ============================================================================
 */

// Read Firebase applet configuration
let firebaseAppletConfig: any = {};
try {
  const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    firebaseAppletConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
  }
} catch {
  // Ignored in non-file environments
}

// ============================================================================
// 1. STRUCTURED LOGGING & SECRET SANITIZATION
// ============================================================================

const SENSITIVE_KEYS = new Set([
  'authorization',
  'token',
  'jwt',
  'idtoken',
  'apikey',
  'api_key',
  'secret',
  'livekit_api_secret',
  'gemini_api_key',
  'password',
  'credential',
  'credentials',
]);

export function sanitizeLogValue(key: string, val: any): any {
  if (val === null || val === undefined) return val;
  const lower = key.toLowerCase();
  for (const sensitive of SENSITIVE_KEYS) {
    if (lower.includes(sensitive)) {
      return '[REDACTED]';
    }
  }
  if (typeof val === 'string' && val.length > 500) {
    return `${val.substring(0, 200)}... [TRUNCATED ${val.length} chars]`;
  }
  if (typeof val === 'object' && !Array.isArray(val)) {
    const cleanObj: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      cleanObj[k] = sanitizeLogValue(k, v);
    }
    return cleanObj;
  }
  return val;
}

export function safeLog(
  level: 'info' | 'warn' | 'error',
  endpoint: string,
  message: string,
  context?: Record<string, any>
) {
  const timestamp = new Date().toISOString();
  const sanitizedContext: Record<string, any> = {};
  if (context) {
    for (const [k, v] of Object.entries(context)) {
      sanitizedContext[k] = sanitizeLogValue(k, v);
    }
  }
  const payload = {
    timestamp,
    level,
    endpoint,
    message,
    ...sanitizedContext,
  };
  if (level === 'error') {
    console.error(JSON.stringify(payload));
  } else if (level === 'warn') {
    console.warn(JSON.stringify(payload));
  } else {
    console.log(JSON.stringify(payload));
  }
}

// ============================================================================
// 2. FIREBASE ADMIN AUTHENTICATION & MIDDLEWARE
// ============================================================================

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string') {
    return null;
  }
  if (!authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.substring(7).trim();
  return token.length > 0 ? token : null;
}

export interface VerifiedUser {
  uid: string;
  email?: string;
  displayName?: string;
}

export interface AuthenticatedRequest extends Request {
  auth?: VerifiedUser;
}

/**
 * Verifies Firebase ID Token authoritatively.
 * Primary: Firebase Admin SDK verifyIdToken()
 * Fallback: Identity Toolkit REST API when Firebase Admin Auth is not yet bound
 */
import { AuthService } from './services/authService';

export async function verifyUserToken(
  idToken: string,
  apiKeyOverride?: string
): Promise<VerifiedUser | null> {
  if (!idToken || typeof idToken !== 'string') return null;

  // 0. Primary: Verify MongoDB JWT Access Token
  const jwtPayload = AuthService.verifyAccessToken(idToken);
  if (jwtPayload && jwtPayload.uid) {
    return {
      uid: jwtPayload.uid,
      email: jwtPayload.email,
      displayName: jwtPayload.displayName,
    };
  }

  // 1. Secondary: Firebase Admin SDK verifyIdToken
  if (getApps().length > 0) {
    try {
      const decoded = await getAuth().verifyIdToken(idToken);
      if (decoded && decoded.uid) {
        return {
          uid: decoded.uid,
          email: decoded.email,
          displayName: (decoded as any).name || (decoded as any).displayName,
        };
      }
    } catch (adminAuthErr: any) {
      safeLog('warn', 'auth_verify', 'Firebase Admin token verification rejected, trying fallback', {
        code: adminAuthErr?.code || 'invalid_token',
      });
    }
  }

  // 2. Fallback: Identity Toolkit if Firebase Admin SDK not initialized in test/harness environment
  const apiKey = apiKeyOverride || firebaseAppletConfig.apiKey || process.env.FIREBASE_API_KEY;
  if (apiKey) {
    try {
      const authVerifyRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );

      if (!authVerifyRes.ok) {
        return null;
      }

      const data = await authVerifyRes.json();
      const userRecord = data.users?.[0];
      if (!userRecord || !userRecord.localId) {
        return null;
      }

      return {
        uid: userRecord.localId,
        email: userRecord.email,
        displayName: userRecord.displayName,
      };
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Reusable Express Authentication Middleware.
 * Extracts Bearer token, verifies via Firebase Admin, attaches req.auth = { uid, ... }.
 * Rejects unauthenticated requests with HTTP 401.
 */
export async function requireFirebaseAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const idToken = extractBearerToken(req);
  if (!idToken) {
    safeLog('warn', req.path, 'Authentication failed: missing Bearer token');
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    const user = await verifyUserToken(idToken);
    if (!user || !user.uid) {
      safeLog('warn', req.path, 'Authentication failed: invalid or expired Firebase token');
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    // Attach authoritative identity derived exclusively from the verified token
    (req as AuthenticatedRequest).auth = user;
    (req as any).authenticatedUid = user.uid; // Compatibility bridge
    next();
  } catch (err: any) {
    safeLog('error', req.path, 'Authentication exception', {
      error: err instanceof Error ? err.message : 'Unknown auth error',
    });
    res.status(401).json({ error: 'Unauthorized' });
  }
}

// ============================================================================
// 3. IN-MEMORY SLIDING WINDOW RATE LIMITER
// NOTE: Single-container / in-memory protection.
// In a distributed multi-instance Cloud Run deployment, a centralized store
// (such as Redis) would be used.
// Rate limiting applies AFTER authentication and uses the verified UID as primary key.
// ============================================================================

interface RateLimitEntry {
  timestamps: number[];
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  name: string;
  message?: string;
}

export class InMemoryRateLimiter {
  private store: Map<string, RateLimitEntry> = new Map();
  private windowMs: number;
  private maxRequests: number;
  private name: string;
  private message: string;
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor(options: RateLimiterOptions) {
    this.windowMs = options.windowMs;
    this.maxRequests = options.maxRequests;
    this.name = options.name;
    this.message = options.message || 'Too many requests. Please slow down.';

    if (typeof setInterval !== 'undefined') {
      this.cleanupInterval = setInterval(() => this.cleanup(), 5 * 60 * 1000);
      if (this.cleanupInterval.unref) {
        this.cleanupInterval.unref();
      }
    }
  }

  public check(key: string): { allowed: boolean; remaining: number; resetTime: number } {
    const now = Date.now();
    const windowStart = now - this.windowMs;

    let entry = this.store.get(key);
    if (!entry) {
      entry = { timestamps: [] };
      this.store.set(key, entry);
    }

    entry.timestamps = entry.timestamps.filter((ts) => ts > windowStart);

    if (entry.timestamps.length >= this.maxRequests) {
      const oldest = entry.timestamps[0] || now;
      const resetTime = oldest + this.windowMs;
      return {
        allowed: false,
        remaining: 0,
        resetTime,
      };
    }

    entry.timestamps.push(now);
    return {
      allowed: true,
      remaining: this.maxRequests - entry.timestamps.length,
      resetTime: now + this.windowMs,
    };
  }

  public resetKey(key: string) {
    this.store.delete(key);
  }

  public resetAll() {
    this.store.clear();
  }

  private cleanup() {
    const now = Date.now();
    const windowStart = now - this.windowMs;
    for (const [key, entry] of this.store.entries()) {
      entry.timestamps = entry.timestamps.filter((ts) => ts > windowStart);
      if (entry.timestamps.length === 0) {
        this.store.delete(key);
      }
    }
  }

  /**
   * Express middleware.
   * Primary key: verified Firebase UID from req.auth.uid (immune to req.body spoofing).
   * Secondary fallback key: client IP.
   */
  public middleware(getKey?: (req: Request) => string) {
    return (req: Request, res: Response, next: NextFunction): void => {
      const key = getKey
        ? getKey(req)
        : ((req as AuthenticatedRequest).auth?.uid || (req as any).authenticatedUid || req.ip || 'anonymous');

      const result = this.check(key);

      res.setHeader('X-RateLimit-Limit', this.maxRequests);
      res.setHeader('X-RateLimit-Remaining', result.remaining);
      res.setHeader('X-RateLimit-Reset', Math.ceil(result.resetTime / 1000));

      if (!result.allowed) {
        safeLog('warn', this.name, 'Rate limit exceeded', {
          key,
          limit: this.maxRequests,
        });
        res.status(429).json({
          error: this.message,
          retryAfterSeconds: Math.max(1, Math.ceil((result.resetTime - Date.now()) / 1000)),
        });
        return;
      }

      next();
    };
  }
}

// Rate Limiter Configurations
export const vibeRateLimiter = new InMemoryRateLimiter({
  name: 'vibe_ai_limiter',
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
  message: 'Vibe recommendation rate limit reached. Please wait before generating more suggestions.',
});

export const mediaProcessRateLimiter = new InMemoryRateLimiter({
  name: 'media_process_limiter',
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  message: 'Media processing rate limit reached. Please wait before transcoding additional videos.',
});

export const livekitTokenRateLimiter = new InMemoryRateLimiter({
  name: 'livekit_token_limiter',
  windowMs: 15 * 60 * 1000,
  maxRequests: 60,
  message: 'LiveKit media token rate limit reached. Please wait before requesting another session token.',
});

export const mediaMutationRateLimiter = new InMemoryRateLimiter({
  name: 'media_mutation_limiter',
  windowMs: 15 * 60 * 1000,
  maxRequests: 60,
  message: 'Media mutation rate limit reached. Please wait a moment.',
});

export const mediaStreamRateLimiter = new InMemoryRateLimiter({
  name: 'media_stream_limiter',
  windowMs: 60 * 1000,
  maxRequests: 600,
  message: 'Streaming request rate limit exceeded. Please wait a moment.',
});

export const mediaThumbnailRateLimiter = new InMemoryRateLimiter({
  name: 'media_thumbnail_limiter',
  windowMs: 60 * 1000,
  maxRequests: 120,
  message: 'Thumbnail request rate limit exceeded. Please wait a moment.',
});

// ============================================================================
// 4. EXPLICIT CORS POLICY (NO BROAD SUFFIX TRUST)
// ============================================================================

export function createCorsMiddleware() {
  const explicitAllowedOrigins = new Set(
    [
      process.env.APP_URL,
      process.env.FRONTEND_URL,
    ].filter(Boolean) as string[]
  );

  if (process.env.NODE_ENV !== 'production') {
    explicitAllowedOrigins.add('http://localhost:3000');
    explicitAllowedOrigins.add('http://127.0.0.1:3000');
    explicitAllowedOrigins.add('http://localhost:5173');
    explicitAllowedOrigins.add('http://127.0.0.1:5173');
  }

  return (req: Request, res: Response, next: NextFunction): void => {
    const origin = req.headers.origin;

    // Authorize strictly against explicit allowlist (no suffix or regex matching)
    if (origin && explicitAllowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }

    res.setHeader(
      'Access-Control-Allow-Headers',
      'Origin, X-Requested-With, Content-Type, Accept, Authorization'
    );
    res.setHeader(
      'Access-Control-Allow-Methods',
      'GET, POST, PUT, DELETE, OPTIONS'
    );

    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  };
}

// ============================================================================
// 5. REQUEST SCHEMAS (ZOD)
// ============================================================================

export const ID_REGEX = /^[a-zA-Z0-9_\-]+$/;

export const VibeRequestSchema = z.object({
  prompt: z
    .string()
    .max(2000, 'Prompt must not exceed 2000 characters')
    .optional()
    .transform((val) => (val ? val.trim() : 'Cozy ambient watch party for friends')),
  mood: z
    .string()
    .max(100, 'Mood must not exceed 100 characters')
    .optional()
    .transform((val) => (val ? val.trim() : 'Cozy Ambient')),
  friendsCount: z
    .number()
    .int('Friends count must be an integer')
    .min(1, 'Friends count must be at least 1')
    .max(50, 'Friends count cannot exceed 50')
    .optional()
    .default(3),
});

export const LiveKitTokenRequestSchema = z.object({
  roomId: z
    .string()
    .min(1, 'Room ID cannot be empty')
    .max(128, 'Room ID must not exceed 128 characters')
    .regex(ID_REGEX, 'Room ID must contain only alphanumeric characters, underscores, or hyphens'),
  displayName: z
    .string()
    .max(64, 'Display name must not exceed 64 characters')
    .optional(),
});

export const MediaIdParamSchema = z.object({
  mediaId: z
    .string()
    .min(1, 'Media ID cannot be empty')
    .max(128, 'Media ID must not exceed 128 characters')
    .regex(ID_REGEX, 'Media ID must contain only alphanumeric characters, underscores, or hyphens'),
});

export const MediaShareRequestSchema = z.object({
  roomId: z
    .string()
    .min(1, 'Room ID cannot be empty')
    .max(128, 'Room ID must not exceed 128 characters')
    .regex(ID_REGEX, 'Room ID must contain only alphanumeric characters, underscores, or hyphens'),
  mediaId: z
    .string()
    .min(1, 'Media ID cannot be empty')
    .max(128, 'Media ID must not exceed 128 characters')
    .regex(ID_REGEX, 'Media ID must contain only alphanumeric characters, underscores, or hyphens'),
});

// ============================================================================
// 6. HTTPS URL POLICY (BROWSER-CONSUMED; NO SERVER FETCH)
// ============================================================================

/**
 * HTTPS URL Policy:
 * Validates that URLs returned to the client browser are strictly HTTPS and do not reference loopback or cloud metadata endpoints.
 * SECURITY BOUNDARY NOTE: These URLs are browser-consumed and are NOT fetched server-side (SSRF prevention).
 */
export function isSafeHttpsUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:') {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '::1' ||
      hostname === '169.254.169.254' ||
      hostname.endsWith('.internal') ||
      hostname.endsWith('.local')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

// Alias for backward compatibility if imported elsewhere
export const isSafeHttpUrl = isSafeHttpsUrl;

// ============================================================================
// 7. GEMINI METADATA GENERATION & OUTPUT VALIDATION
// Gemini generates recommendation metadata ONLY. It does NOT invent arbitrary URLs.
// ============================================================================

export const GeminiRecommendationMetadataSchema = z.object({
  title: z.string().min(1).max(200),
  category: z.string().max(50).default('Movie'),
  duration: z.string().max(50).default('Stream'),
  description: z.string().max(600).default(''),
  whyItFits: z.string().max(600).default(''),
  moodTags: z.array(z.string().max(50)).max(10).default([]),
});

export const GeminiOutputSchema = z.object({
  recommendations: z.array(GeminiRecommendationMetadataSchema).min(1).max(10),
});

export type GeminiRecommendationMetadata = z.infer<typeof GeminiRecommendationMetadataSchema>;

export interface ResolvedVibeRecommendation extends GeminiRecommendationMetadata {
  videoUrl?: string | null;
  thumbnail?: string | null;
}

/**
 * Adapts recommendation metadata into a clean recommendation response.
 * Vibe recommendations provide atmospheric and narrative metadata.
 * Does not fabricate sample video URLs or thumbnails.
 */
export function resolveRecommendationMedia(
  metadata: GeminiRecommendationMetadata
): ResolvedVibeRecommendation {
  return {
    ...metadata,
    videoUrl: null,
    thumbnail: null,
  };
}

export interface GenerateVibeOptions {
  ai: GoogleGenAI;
  prompt: string;
  mood: string;
  friendsCount: number;
  timeoutMs?: number;
}

export async function generateVibeRecommendationsWithTimeout(
  options: GenerateVibeOptions
): Promise<ResolvedVibeRecommendation[]> {
  const { ai, prompt, mood, friendsCount, timeoutMs = 15000 } = options;

  // System instruction strictly separated from user prompt (Prompt injection defense)
  const systemInstruction =
    'You are an expert AI Media Curator for a social watch-party app called ROOM. ' +
    'Generate exactly 3 distinct, high quality ambient video/media stream recommendations for friends. ' +
    'Provide creative titles, mood tags, durations, short descriptions, and why each item fits the requested vibe. ' +
    'Return ONLY valid JSON conforming to the requested schema. Do NOT invent video URLs or thumbnail URLs.';

  const userContent = `Curate 3 media recommendations matching:
Mood: "${mood}"
Group size: ${friendsCount} friends
Prompt/Vibe: "${prompt}"`;

  const geminiPromise = ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: userContent,
    config: {
      systemInstruction,
      maxOutputTokens: 1024,
      temperature: 0.7,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          recommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                category: { type: Type.STRING },
                duration: { type: Type.STRING },
                description: { type: Type.STRING },
                whyItFits: { type: Type.STRING },
                moodTags: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: [
                'title',
                'category',
                'duration',
                'description',
                'whyItFits',
                'moodTags',
              ],
            },
          },
        },
        required: ['recommendations'],
      },
    },
  });

  let timeoutHandle: NodeJS.Timeout | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutHandle = setTimeout(() => {
      reject(new Error('GEMINI_TIMEOUT'));
    }, timeoutMs);
  });

  try {
    const response = await Promise.race([geminiPromise, timeoutPromise]);
    if (timeoutHandle) clearTimeout(timeoutHandle);

    const rawText = response.text || '{}';
    let parsedJson: any;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      throw new Error('MALFORMED_AI_JSON');
    }

    const validated = GeminiOutputSchema.safeParse(parsedJson);
    if (!validated.success) {
      safeLog('warn', 'gemini_validation', 'Gemini output failed schema validation', {
        errors: validated.error.flatten(),
      });
      // Fallback extraction of individual valid items
      const items = parsedJson?.recommendations;
      if (Array.isArray(items)) {
        const validItems: GeminiRecommendationMetadata[] = [];
        for (const item of items) {
          const itemRes = GeminiRecommendationMetadataSchema.safeParse(item);
          if (itemRes.success) {
            validItems.push(itemRes.data);
          }
        }
        if (validItems.length > 0) {
          return validItems.map((meta) => resolveRecommendationMedia(meta));
        }
      }
      throw new Error('INVALID_AI_OUTPUT');
    }

    // Return recommendation metadata without fabricated media URLs
    return validated.data.recommendations.map((meta) => resolveRecommendationMedia(meta));
  } catch (err: any) {
    if (timeoutHandle) clearTimeout(timeoutHandle);
    throw err;
  }
}
