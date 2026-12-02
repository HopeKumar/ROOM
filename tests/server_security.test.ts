import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import {
  extractBearerToken,
  verifyUserToken,
  requireFirebaseAuth,
  createCorsMiddleware,
  sanitizeLogValue,
  InMemoryRateLimiter,
  VibeRequestSchema,
  LiveKitTokenRequestSchema,
  MediaIdParamSchema,
  MediaShareRequestSchema,
  GeminiRecommendationMetadataSchema,
  GeminiOutputSchema,
  resolveRecommendationMedia,
  isSafeHttpsUrl,
  isSafeHttpUrl,
  generateVibeRecommendationsWithTimeout,
} from '../server/security';
import { createApp } from '../server';

describe('ROOM H4.1 Final API Security Hardening & HTTP Integration Suite', () => {
  describe('1. Authentication & Bearer Token Extraction', () => {
    it('should extract valid Bearer token from authorization header', () => {
      const mockReq: any = {
        headers: {
          authorization: 'Bearer valid-id-token-123',
        },
      };
      expect(extractBearerToken(mockReq)).toBe('valid-id-token-123');
    });

    it('should reject missing authorization header', () => {
      const mockReq: any = { headers: {} };
      expect(extractBearerToken(mockReq)).toBeNull();
    });

    it('should reject malformed or non-Bearer authorization schemes', () => {
      expect(extractBearerToken({ headers: { authorization: 'Basic dXNlcjpwYXNz' } } as any)).toBeNull();
      expect(extractBearerToken({ headers: { authorization: 'Bearer ' } } as any)).toBeNull();
      expect(extractBearerToken({ headers: { authorization: 'bearer token' } } as any)).toBeNull();
      expect(extractBearerToken({ headers: { authorization: 12345 } } as any)).toBeNull();
    });

    it('should return null when token verification fails', async () => {
      const originalFetch = global.fetch;
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ error: { message: 'INVALID_ID_TOKEN' } }),
      } as any);

      const result = await verifyUserToken('invalid-token', 'test-api-key');
      expect(result).toBeNull();

      global.fetch = originalFetch;
    });

    it('should return verified user payload on valid token verification', async () => {
      const originalFetch = global.fetch;
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          users: [
            {
              localId: 'uid-alice-123',
              email: 'alice@example.com',
              displayName: 'Alice Waters',
            },
          ],
        }),
      } as any);

      const result = await verifyUserToken('valid-token-alice', 'test-api-key');
      expect(result).not.toBeNull();
      expect(result?.uid).toBe('uid-alice-123');
      expect(result?.displayName).toBe('Alice Waters');

      global.fetch = originalFetch;
    });
  });

  describe('2. Reusable requireFirebaseAuth Middleware', () => {
    it('should return 401 when Authorization header is missing', async () => {
      const req: any = { headers: {}, path: '/api/test' };
      let statusCode = 0;
      let jsonPayload: any = null;
      const res: any = {
        status: (code: number) => {
          statusCode = code;
          return {
            json: (payload: any) => {
              jsonPayload = payload;
            },
          };
        },
      };
      let nextCalled = false;
      const next = () => {
        nextCalled = true;
      };

      await requireFirebaseAuth(req, res, next);
      expect(nextCalled).toBe(false);
      expect(statusCode).toBe(401);
      expect(jsonPayload.error).toBe('Unauthorized');
    });

    it('should return 401 when token is invalid or expired', async () => {
      const originalFetch = global.fetch;
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ error: { message: 'TOKEN_EXPIRED' } }),
      } as any);

      const req: any = { headers: { authorization: 'Bearer expired-token' }, path: '/api/test' };
      let statusCode = 0;
      let jsonPayload: any = null;
      const res: any = {
        status: (code: number) => {
          statusCode = code;
          return {
            json: (payload: any) => {
              jsonPayload = payload;
            },
          };
        },
      };
      let nextCalled = false;
      const next = () => {
        nextCalled = true;
      };

      await requireFirebaseAuth(req, res, next);
      expect(nextCalled).toBe(false);
      expect(statusCode).toBe(401);
      expect(jsonPayload.error).toBe('Unauthorized');

      global.fetch = originalFetch;
    });

    it('should attach verified identity to req.auth and call next() on valid token', async () => {
      const originalFetch = global.fetch;
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          users: [
            {
              localId: 'uid-alice-456',
              email: 'alice@example.com',
              displayName: 'Alice Waters',
            },
          ],
        }),
      } as any);

      const req: any = { headers: { authorization: 'Bearer valid-token-alice' }, path: '/api/test' };
      const res: any = { status: vi.fn().mockReturnThis(), json: vi.fn() };
      let nextCalled = false;
      const next = () => {
        nextCalled = true;
      };

      await requireFirebaseAuth(req, res, next);
      expect(nextCalled).toBe(true);
      expect(req.auth).toBeDefined();
      expect(req.auth.uid).toBe('uid-alice-456');

      global.fetch = originalFetch;
    });
  });

  describe('3. In-Memory Sliding-Window Rate Limiting & Identity Protection', () => {
    let limiter: InMemoryRateLimiter;

    beforeEach(() => {
      limiter = new InMemoryRateLimiter({
        name: 'test_limiter',
        windowMs: 1000,
        maxRequests: 3,
        message: 'Rate limit test message',
      });
    });

    it('should allow requests within threshold and reject N+1 with 429', () => {
      expect(limiter.check('user1').allowed).toBe(true);
      expect(limiter.check('user1').allowed).toBe(true);
      expect(limiter.check('user1').allowed).toBe(true);
      const res4 = limiter.check('user1');
      expect(res4.allowed).toBe(false);
      expect(res4.remaining).toBe(0);
      expect(res4.resetTime).toBeGreaterThan(Date.now());
    });

    it('should isolate rate limits between User A and User B', () => {
      limiter.check('userA');
      limiter.check('userA');
      limiter.check('userA');
      expect(limiter.check('userA').allowed).toBe(false);

      // User B has fresh independent quota
      const userBRes = limiter.check('userB');
      expect(userBRes.allowed).toBe(true);
      expect(userBRes.remaining).toBe(2);
    });

    it('should enforce that changing req.body.userId DOES NOT bypass verified UID rate limit bucket', () => {
      const middleware = limiter.middleware();
      let statusCalledWith = 0;
      let jsonCalledWith: any = null;

      const createMockRes = () => ({
        setHeader: vi.fn(),
        status: (code: number) => {
          statusCalledWith = code;
          return {
            json: (obj: any) => {
              jsonCalledWith = obj;
            },
          };
        },
      });

      // Request 1: Verified UID alice, body userId "alice"
      const req1: any = { auth: { uid: 'alice' }, body: { userId: 'alice' } };
      middleware(req1, createMockRes() as any, () => {});

      // Request 2: Verified UID alice, attacker modifies body userId to "bob"
      const req2: any = { auth: { uid: 'alice' }, body: { userId: 'bob' } };
      middleware(req2, createMockRes() as any, () => {});

      // Request 3: Verified UID alice, attacker modifies body userId to "charlie"
      const req3: any = { auth: { uid: 'alice' }, body: { userId: 'charlie' } };
      middleware(req3, createMockRes() as any, () => {});

      // Request 4: Verified UID alice -> should be blocked regardless of body modification!
      const req4: any = { auth: { uid: 'alice' }, body: { userId: 'dave' } };
      let nextCalled = false;
      middleware(req4, createMockRes() as any, () => {
        nextCalled = true;
      });

      expect(nextCalled).toBe(false);
      expect(statusCalledWith).toBe(429);
      expect(jsonCalledWith.error).toBe('Rate limit test message');
    });

    it('should not let unauthenticated traffic consume a privileged user quota', () => {
      const middleware = limiter.middleware();
      const mockRes = { setHeader: vi.fn(), status: vi.fn().mockReturnValue({ json: vi.fn() }) };

      // 3 unauthenticated requests (keyed by IP)
      middleware({ ip: '203.0.113.1' } as any, mockRes as any, () => {});
      middleware({ ip: '203.0.113.1' } as any, mockRes as any, () => {});
      middleware({ ip: '203.0.113.1' } as any, mockRes as any, () => {});

      // Authenticated User A is fresh and unaffected by unauthenticated IP exhaustion
      let userANextCalled = false;
      middleware({ auth: { uid: 'alice' } } as any, mockRes as any, () => {
        userANextCalled = true;
      });
      expect(userANextCalled).toBe(true);
    });
  });

  describe('4. Explicit CORS Allowlist Policy', () => {
    const originalEnv = process.env;

    beforeEach(() => {
      process.env = { ...originalEnv };
      process.env.APP_URL = 'https://room.example.com';
      process.env.FRONTEND_URL = 'https://app.room.example.com';
    });

    afterEach(() => {
      process.env = originalEnv;
    });

    it('should grant Access-Control-Allow-Origin for exact allowed production origins', () => {
      const cors = createCorsMiddleware();
      const headers: Record<string, string> = {};
      const res: any = {
        setHeader: (k: string, v: string) => {
          headers[k] = v;
        },
      };

      cors({ headers: { origin: 'https://room.example.com' }, method: 'GET' } as any, res, () => {});
      expect(headers['Access-Control-Allow-Origin']).toBe('https://room.example.com');
      expect(headers['Access-Control-Allow-Credentials']).toBe('true');
    });

    it('should NOT grant Access-Control-Allow-Origin for unknown/attacker origins', () => {
      const cors = createCorsMiddleware();
      const headers: Record<string, string> = {};
      const res: any = {
        setHeader: (k: string, v: string) => {
          headers[k] = v;
        },
      };

      cors({ headers: { origin: 'https://evil.example.com' }, method: 'GET' } as any, res, () => {});
      expect(headers['Access-Control-Allow-Origin']).toBeUndefined();
    });

    it('should NOT grant Access-Control-Allow-Origin for arbitrary .run.app or .google.com subdomains', () => {
      const cors = createCorsMiddleware();
      const headers: Record<string, string> = {};
      const res: any = {
        setHeader: (k: string, v: string) => {
          headers[k] = v;
        },
      };

      cors({ headers: { origin: 'https://attacker.run.app' }, method: 'GET' } as any, res, () => {});
      expect(headers['Access-Control-Allow-Origin']).toBeUndefined();

      cors({ headers: { origin: 'https://malicious-phishing.google.com' }, method: 'GET' } as any, res, () => {});
      expect(headers['Access-Control-Allow-Origin']).toBeUndefined();
    });
  });

  describe('5. Gemini Recommendation Architecture & URL Safety', () => {
    it('should validate Gemini recommendation metadata without requiring arbitrary URLs', () => {
      const metadata = {
        title: 'Cyberpunk Synthwave Session',
        category: 'Music',
        duration: '1h 30m',
        description: 'Immersive synth audio experience.',
        whyItFits: 'Great for group ambient vibe.',
        moodTags: ['Synth', 'Cyberpunk', 'Ambient'],
      };

      const parsed = GeminiRecommendationMetadataSchema.safeParse(metadata);
      expect(parsed.success).toBe(true);
    });

    it('VIBE-01: Vibe output contains metadata and does not inject sample MP4 URLs or sample thumbnails', () => {
      const metadata = {
        title: 'Cyberpunk Synthwave Session',
        category: 'Music',
        duration: '1h 30m',
        description: 'Immersive synth audio experience.',
        whyItFits: 'Great for group ambient vibe.',
        moodTags: ['Synth', 'Cyberpunk', 'Ambient'],
      };

      const resolved = resolveRecommendationMedia(metadata as any);
      expect(resolved.title).toBe('Cyberpunk Synthwave Session');
      expect(resolved.category).toBe('Music');
      expect(resolved.whyItFits).toBe('Great for group ambient vibe.');
      expect(resolved.videoUrl).toBeNull();
      expect(resolved.thumbnail).toBeNull();
    });

    it('VIBE-02: Gemini cannot supply arbitrary playable URLs (schema enforces metadata only)', () => {
      const maliciousGeminiOutput = {
        title: 'Malicious Stream',
        category: 'Music',
        duration: '1h',
        description: 'Stream attempt',
        whyItFits: 'Fits vibe',
        moodTags: ['Tag'],
        videoUrl: 'https://attacker.com/malicious.mp4',
        thumbnail: 'https://attacker.com/exploit.jpg',
      };

      const parsed = GeminiRecommendationMetadataSchema.parse(maliciousGeminiOutput);
      expect((parsed as any).videoUrl).toBeUndefined();
      expect((parsed as any).thumbnail).toBeUndefined();
    });

    it('VIBE-03: malformed Gemini output is rejected', () => {
      const malformedOutputs = [
        {},
        { title: 123 },
        { title: '' },
        { title: 'A'.repeat(250) },
        { title: 'Valid Title', moodTags: 'not-an-array' },
      ];

      for (const item of malformedOutputs) {
        const parsed = GeminiRecommendationMetadataSchema.safeParse(item);
        expect(parsed.success).toBe(false);
      }
    });

    it('VIBE-04: server does not fetch model-generated URLs (no SSRF execution)', async () => {
      const metadata = {
        title: 'Ambient Forest Rain',
        category: 'Movie',
        duration: '2h',
        description: 'Rain sounds in forest.',
        whyItFits: 'Calming mood',
        moodTags: ['Rain'],
      };

      const fetchSpy = vi.fn();
      const originalFetch = global.fetch;
      global.fetch = fetchSpy as any;

      try {
        const resolved = resolveRecommendationMedia(metadata as any);
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(resolved.videoUrl).toBeNull();
      } finally {
        global.fetch = originalFetch;
      }
    });

    it('should enforce HTTPS-only policy for client URLs and reject HTTP and dangerous schemes', () => {
      expect(isSafeHttpsUrl('https://example.com/sample.mp4')).toBe(true);
      expect(isSafeHttpsUrl('https://example.com/photo-1.jpg')).toBe(true);

      // Insecure HTTP rejected
      expect(isSafeHttpsUrl('http://insecure.example.com/video.mp4')).toBe(false);

      // Dangerous schemes rejected
      expect(isSafeHttpsUrl('javascript:alert(1)')).toBe(false);
      expect(isSafeHttpsUrl('data:text/html,<script>evil()</script>')).toBe(false);
      expect(isSafeHttpsUrl('file:///etc/passwd')).toBe(false);
      expect(isSafeHttpsUrl('blob:https://evil.com')).toBe(false);

      // Localhost/SSRF targets rejected
      expect(isSafeHttpsUrl('https://localhost:3000/secret')).toBe(false);
      expect(isSafeHttpsUrl('https://127.0.0.1:8080/data')).toBe(false);
      expect(isSafeHttpsUrl('https://169.254.169.254/metadata')).toBe(false);
    });
  });

  describe('6. Route-Level Express Integration Tests (Actual HTTP Endpoints)', () => {
    let app: Express;
    const originalFetch = global.fetch;

    beforeEach(() => {
      app = createApp();
      // Mock Google Identity Toolkit endpoint for fast token verification in tests
      global.fetch = vi.fn().mockImplementation(async (url: string) => {
        if (url.includes('identitytoolkit.googleapis.com')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              users: [
                {
                  localId: 'uid-test-alice',
                  email: 'alice@example.com',
                  displayName: 'Alice Waters',
                },
              ],
            }),
          } as any;
        }
        return {
          ok: false,
          status: 404,
          json: async () => ({ error: 'Not found' }),
        } as any;
      });
    });

    afterEach(() => {
      global.fetch = originalFetch;
    });

    it('GET /api/health should return ok without authentication', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
    });

    it('POST /api/vibe-recommendations: should reject unauthenticated requests with 401', async () => {
      const res = await request(app)
        .post('/api/vibe-recommendations')
        .send({ prompt: 'Chill evening movies' });

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Unauthorized');
    });

    it('POST /api/vibe-recommendations: should reject malformed Authorization header with 401', async () => {
      const res = await request(app)
        .post('/api/vibe-recommendations')
        .set('Authorization', 'Basic invalid-token')
        .send({ prompt: 'Chill evening movies' });

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Unauthorized');
    });

    it('POST /api/vibe-recommendations: should reject oversized prompt with 400', async () => {
      const oversizedPrompt = 'a'.repeat(2001);
      const res = await request(app)
        .post('/api/vibe-recommendations')
        .set('Authorization', 'Bearer valid-token-alice')
        .send({ prompt: oversizedPrompt });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Invalid request parameters');
    });

    it('POST /api/vibe-recommendations: should reject invalid friendsCount with 400', async () => {
      const res = await request(app)
        .post('/api/vibe-recommendations')
        .set('Authorization', 'Bearer valid-token-alice')
        .send({ friendsCount: 999 });

      expect(res.status).toBe(400);
    });

    it('POST /api/vibe-recommendations: should process valid request and return curated fallback when AI key unset', async () => {
      const savedKey = process.env.GEMINI_API_KEY;
      delete process.env.GEMINI_API_KEY;
      try {
        const res = await request(app)
          .post('/api/vibe-recommendations')
          .set('Authorization', 'Bearer valid-token-alice')
          .send({ prompt: 'Cozy night', mood: 'Warm', friendsCount: 3 });

        expect(res.status).toBe(200);
        expect(res.body.recommendations).toBeInstanceOf(Array);
        expect(res.body.recommendations.length).toBeGreaterThan(0);
        expect(res.body.recommendations[0].title).toBeDefined();
        expect(res.body.recommendations[0].videoUrl).toBeDefined();
        expect(res.body.aiGenerated).toBe(false);
      } finally {
        if (savedKey !== undefined) {
          process.env.GEMINI_API_KEY = savedKey;
        }
      }
    });

    it('POST /api/livekit/token: should reject unauthenticated requests with 401', async () => {
      const res = await request(app)
        .post('/api/livekit/token')
        .send({ roomId: 'room-101' });

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Unauthorized');
    });

    it('POST /api/livekit/token: should reject invalid room ID parameter with 400', async () => {
      const res = await request(app)
        .post('/api/livekit/token')
        .set('Authorization', 'Bearer valid-token-alice')
        .send({ roomId: 'bad room with spaces & <>' });

      expect(res.status).toBe(400);
    });

    it('POST /api/media/delete: should reject unauthenticated requests with 401', async () => {
      const res = await request(app)
        .post('/api/media/delete')
        .send({ mediaId: 'media-101' });

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Unauthorized');
    });

    it('POST /api/media/share-to-room: should reject unauthenticated requests with 401', async () => {
      const res = await request(app)
        .post('/api/media/share-to-room')
        .send({ roomId: 'room-1', mediaId: 'media-1' });

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Unauthorized');
    });

    it('POST /api/media/unshare-from-room: should reject unauthenticated requests with 401', async () => {
      const res = await request(app)
        .post('/api/media/unshare-from-room')
        .send({ roomId: 'room-1', mediaId: 'media-1' });

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Unauthorized');
    });

    it('GET /api/media/thumbnail/media-1: should reject unauthenticated requests with 401', async () => {
      const res = await request(app).get('/api/media/thumbnail/media-1');
      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Unauthorized');
    });

    it('GET /api/media/hls/media-1/master.m3u8: should reject unauthenticated requests with 401', async () => {
      const res = await request(app).get('/api/media/hls/media-1/master.m3u8');
      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Unauthorized');
    });

    it('Catch-all 404: unknown /api/unknown endpoint returns 404', async () => {
      const res = await request(app).get('/api/non-existent-endpoint');
      expect(res.status).toBe(404);
      expect(res.body.error).toBe('API endpoint not found');
    });
  });

  describe('7. Identity Spoofing Protection (Critical Security Check)', () => {
    it('should derive identity exclusively from verified token, ignoring client body spoofing attempts', async () => {
      const req: any = {
        headers: { authorization: 'Bearer token-for-alice' },
        body: {
          userId: 'BOB_SPOOFED',
          uid: 'BOB_SPOOFED',
          ownerUid: 'BOB_SPOOFED',
          authenticatedUid: 'BOB_SPOOFED',
        },
        path: '/api/vibe-recommendations',
      };

      const originalFetch = global.fetch;
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          users: [
            {
              localId: 'ALICE_VERIFIED_UID',
              email: 'alice@example.com',
            },
          ],
        }),
      } as any);

      await requireFirebaseAuth(req, { status: vi.fn().mockReturnThis(), json: vi.fn() } as any, () => {});

      // Authoritative identity MUST be Alice, NOT Bob!
      expect(req.auth.uid).toBe('ALICE_VERIFIED_UID');
      expect(req.auth.uid).not.toBe('BOB_SPOOFED');

      global.fetch = originalFetch;
    });
  });
});
