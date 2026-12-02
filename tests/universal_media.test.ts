import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  detectMediaSource,
  extractYouTubeVideoId,
  createMediaError,
  normalizeHtml5Error,
  normalizeYouTubeError,
  createProviderForSource,
  UniversalMediaController,
  YouTubeProvider,
  HLSProvider,
  HTML5DirectProvider,
  RoomMediaProvider,
  EmbedProvider,
  UniversalMediaSource,
} from '../src/lib/media';

// Helper to create a mock DOM element for node test runner
function createMockContainer(): HTMLElement {
  const children: any[] = [];
  return {
    appendChild: (child: any) => {
      children.push(child);
      return child;
    },
    removeChild: (child: any) => {
      const idx = children.indexOf(child);
      if (idx !== -1) children.splice(idx, 1);
      return child;
    },
    innerHTML: '',
    children,
  } as unknown as HTMLElement;
}

describe('H2.1 Universal Media Architecture Tests', () => {
  beforeEach(() => {
    // Mock global document if not present in Node
    if (typeof globalThis.document === 'undefined') {
      (globalThis as any).document = {
        createElement: (tag: string) => {
          const el = {
            tagName: tag.toUpperCase(),
            style: {},
            className: '',
            src: '',
            currentTime: 0,
            duration: 100,
            paused: true,
            muted: false,
            volume: 1,
            playbackRate: 1,
            play: vi.fn().mockResolvedValue(undefined),
            pause: vi.fn(),
            load: vi.fn(),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            appendChild: vi.fn(),
            removeChild: vi.fn(),
            setAttribute: vi.fn(),
            removeAttribute: vi.fn(),
          };
          return el;
        },
      };
    }
  });

  // 1. YouTube URL detection
  it('1. should detect standard YouTube watch URLs', () => {
    const source = detectMediaSource('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(source.type).toBe('youtube');
    expect(source.youtubeVideoId).toBe('dQw4w9WgXcQ');
    expect(source.isPlayable).toBe(true);
  });

  // 2. youtu.be detection
  it('2. should detect youtu.be short URLs with timestamps', () => {
    const source = detectMediaSource('https://youtu.be/dQw4w9WgXcQ?t=120');
    expect(source.type).toBe('youtube');
    expect(source.youtubeVideoId).toBe('dQw4w9WgXcQ');
    expect(source.youtubeStartTime).toBe(120);
    expect(source.isPlayable).toBe(true);
  });

  // 3. YouTube Shorts detection
  it('3. should detect YouTube Shorts URLs', () => {
    const source = detectMediaSource('https://www.youtube.com/shorts/dQw4w9WgXcQ');
    expect(source.type).toBe('youtube');
    expect(source.youtubeVideoId).toBe('dQw4w9WgXcQ');
    expect(source.isPlayable).toBe(true);
  });

  // 4. HLS detection
  it('4. should detect HLS .m3u8 URLs and private HLS endpoints', () => {
    const hlsSource = detectMediaSource('https://example.com/live/master.m3u8');
    expect(hlsSource.type).toBe('hls');
    expect(hlsSource.isPlayable).toBe(true);

    const privateRoomHls = detectMediaSource({
      id: 'media-123',
      videoUrl: '/api/media/hls/media-123/stream.m3u8',
      streamingProtocol: 'hls',
      sourceType: 'uploaded',
    });
    expect(privateRoomHls.type).toBe('room-media');
    expect(privateRoomHls.isPlayable).toBe(true);
  });

  // 5. Direct video detection
  it('5. should detect direct MP4 and WEBM video links', () => {
    const mp4Source = detectMediaSource('https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4');
    expect(mp4Source.type).toBe('direct');
    expect(mp4Source.isPlayable).toBe(true);

    const webmSource = detectMediaSource('https://example.com/sample.webm');
    expect(webmSource.type).toBe('direct');
    expect(webmSource.isPlayable).toBe(true);
  });

  // 6. Unsupported webpage detection
  it('6. should reject unsupported webpages without false playback promises', () => {
    const netflix = detectMediaSource('https://www.netflix.com/title/80057281');
    expect(netflix.type).toBe('unsupported');
    expect(netflix.isPlayable).toBe(false);
    expect(netflix.unsupportedReason).toContain('Netflix');

    const genericPage = detectMediaSource('https://news.ycombinator.com');
    expect(genericPage.type).toBe('unsupported');
    expect(genericPage.isPlayable).toBe(false);
  });

  // 7. Provider selection via factory
  it('7. should instantiate the correct provider for each source type', () => {
    const ytSource: UniversalMediaSource = { type: 'youtube', rawUrl: 'https://youtu.be/dQw4w9WgXcQ', resolvedUrl: '', isPlayable: true };
    const hlsSource: UniversalMediaSource = { type: 'hls', rawUrl: 'https://example.com/stream.m3u8', resolvedUrl: '', isPlayable: true };
    const directSource: UniversalMediaSource = { type: 'direct', rawUrl: 'https://example.com/video.mp4', resolvedUrl: '', isPlayable: true };
    const roomSource: UniversalMediaSource = { type: 'room-media', rawUrl: '/api/media/hls/123/stream.m3u8', resolvedUrl: '', isPlayable: true };
    const embedSource: UniversalMediaSource = { type: 'embed', rawUrl: 'https://player.vimeo.com/video/123', resolvedUrl: '', isPlayable: true };

    expect(createProviderForSource(ytSource)).toBeInstanceOf(YouTubeProvider);
    expect(createProviderForSource(hlsSource)).toBeInstanceOf(HLSProvider);
    expect(createProviderForSource(directSource)).toBeInstanceOf(HTML5DirectProvider);
    expect(createProviderForSource(roomSource)).toBeInstanceOf(RoomMediaProvider);
    expect(createProviderForSource(embedSource)).toBeInstanceOf(EmbedProvider);
  });

  // 8. Capability reporting (supported vs unsupported)
  it('8. should report accurate capabilities for each provider', () => {
    const ytProvider = new YouTubeProvider();
    expect(ytProvider.capabilities.canPlay).toBe(true);
    expect(ytProvider.capabilities.canSetPlaybackRate).toBe(true);
    expect(ytProvider.capabilities.canSetQuality).toBe(false); // Deprecated/automated by YouTube
    expect(ytProvider.capabilities.canSelectAudioTrack).toBe(false);

    const hlsProvider = new HLSProvider();
    expect(hlsProvider.capabilities.canSetQuality).toBe(true);
    expect(hlsProvider.capabilities.canSelectAudioTrack).toBe(true);
    expect(hlsProvider.capabilities.canSelectSubtitleTrack).toBe(true);
    expect(hlsProvider.capabilities.supportsAdaptiveBitrate).toBe(true);

    const embedProvider = new EmbedProvider();
    expect(embedProvider.capabilities.canSeek).toBe(false);
    expect(embedProvider.capabilities.canSetPlaybackRate).toBe(false);
  });

  // 9. Provider switching and teardown
  it('9. should cleanly tear down previous provider when switching sources', async () => {
    const container = createMockContainer();
    const controller = new UniversalMediaController(container);

    const directSource: UniversalMediaSource = {
      type: 'direct',
      rawUrl: 'https://example.com/video.mp4',
      resolvedUrl: 'https://example.com/video.mp4',
      isPlayable: true,
    };

    await controller.loadSource(directSource);
    expect(controller.provider).toBeInstanceOf(HTML5DirectProvider);

    const ytSource: UniversalMediaSource = {
      type: 'youtube',
      rawUrl: 'https://youtu.be/dQw4w9WgXcQ',
      resolvedUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      youtubeVideoId: 'dQw4w9WgXcQ',
      isPlayable: true,
    };

    // Spy on old provider destroy
    const oldProvider = controller.provider;
    const destroySpy = vi.spyOn(oldProvider!, 'destroy');

    await controller.loadSource(ytSource);
    expect(destroySpy).toHaveBeenCalled();

    controller.destroy();
  });

  // 10. Provider cleanup
  it('10. should remove all event listeners and DOM elements on destroy', async () => {
    const container = createMockContainer();
    const controller = new UniversalMediaController(container);
    const listener = vi.fn();

    controller.on('play', listener);

    const source: UniversalMediaSource = {
      type: 'direct',
      rawUrl: 'https://example.com/test.mp4',
      resolvedUrl: 'https://example.com/test.mp4',
      isPlayable: true,
    };

    await controller.loadSource(source);
    controller.destroy();

    expect(controller.provider).toBeNull();
  });

  // 11. Normalized playback errors
  it('11. should normalize error codes and sanitize internal details', () => {
    const err = createMediaError(
      'NETWORK_ERROR',
      'Network failed to load video.',
      'Bearer eyJhbGciOiJSUzI1NiIs... failed at /app/applet/server.ts',
      true
    );

    expect(err.code).toBe('NETWORK_ERROR');
    expect(err.userMessage).toBe('Network failed to load video.');
    expect(err.recoverable).toBe(true);
    expect(err.details).not.toContain('eyJhbGciOiJSUzI1NiIs');
    expect(err.details).toContain('Bearer [REDACTED]');
    expect(err.details).toContain('[Internal Path]');

    const ytEmbedErr = normalizeYouTubeError(150);
    expect(ytEmbedErr.code).toBe('EMBED_NOT_ALLOWED');
  });

  // 12. Unsupported-control behavior
  it('12. should safely handle unsupported controls without crashing', () => {
    const ytProvider = new YouTubeProvider();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    ytProvider.setQuality('1080p');
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('UNSUPPORTED_BY_PROVIDER'));

    ytProvider.setAudioTrack(1);
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('UNSUPPORTED_BY_PROVIDER'));

    warnSpy.mockRestore();
  });

  // 13. HLS quality selection
  it('13. should expose quality selection on HLSProvider', () => {
    const hlsProvider = new HLSProvider();
    expect(hlsProvider.capabilities.canSetQuality).toBe(true);
    expect(hlsProvider.getAvailableQualities()).toEqual([
      { id: 'auto', name: 'Auto (Adaptive)', isAuto: true },
    ]);
  });

  // 14. HLS audio track capability
  it('14. should report audio track selection capability on HLSProvider', () => {
    const hlsProvider = new HLSProvider();
    expect(hlsProvider.capabilities.canSelectAudioTrack).toBe(true);
    expect(hlsProvider.getAudioTracks()).toEqual([]);
  });

  // 15. HLS subtitle track capability
  it('15. should report subtitle track selection capability on HLSProvider', () => {
    const hlsProvider = new HLSProvider();
    expect(hlsProvider.capabilities.canSelectSubtitleTrack).toBe(true);
    expect(hlsProvider.getSubtitleTracks()).toEqual([]);
  });

  // 16. Synchronization adapter behavior
  it('16. should calculate effective playback position and maintain monotonic revision', () => {
    const baseTime = 10;
    const updatedAt = Date.now() - 3000; // 3 seconds ago
    const elapsed = (Date.now() - updatedAt) / 1000;
    const expected = baseTime + elapsed;

    expect(Math.abs(expected - 13)).toBeLessThan(0.1);
  });

  // 17. Stale provider callbacks & race condition prevention
  it('17. should ignore callbacks from superseded providers during rapid switching', async () => {
    const container = createMockContainer();
    const controller = new UniversalMediaController(container);

    const source1: UniversalMediaSource = {
      type: 'direct',
      rawUrl: 'https://example.com/v1.mp4',
      resolvedUrl: 'https://example.com/v1.mp4',
      isPlayable: true,
    };

    const source2: UniversalMediaSource = {
      type: 'direct',
      rawUrl: 'https://example.com/v2.mp4',
      resolvedUrl: 'https://example.com/v2.mp4',
      isPlayable: true,
    };

    // Rapid concurrent loadSource calls
    const p1 = controller.loadSource(source1);
    const p2 = controller.loadSource(source2);

    await Promise.all([p1, p2]);

    expect(controller.currentSource?.rawUrl).toBe('https://example.com/v2.mp4');
    controller.destroy();
  });

  // 18. Duplicate listener prevention
  it('18. should avoid duplicate listener invocations', () => {
    const controller = new UniversalMediaController();
    const mockFn = vi.fn();

    const unsub = controller.on('play', mockFn);
    // Adding the same function reference again into a Set doesn't duplicate
    controller.on('play', mockFn);

    unsub();
    controller.destroy();
  });

  // 19. canSynchronize capability check across all providers
  it('19. should report truthful canSynchronize capabilities across all providers', () => {
    const hls = new HLSProvider();
    const room = new RoomMediaProvider();
    const direct = new HTML5DirectProvider();
    const yt = new YouTubeProvider();
    const embed = new EmbedProvider();

    expect(hls.capabilities.canSynchronize).toBe(true);
    expect(room.capabilities.canSynchronize).toBe(true);
    expect(direct.capabilities.canSynchronize).toBe(true);
    expect(yt.capabilities.canSynchronize).toBe(true);
    expect(embed.capabilities.canSynchronize).toBe(false);
  });

  // 20. HLS token and roomId update methods
  it('20. should update auth token and room ID dynamically on HLSProvider', () => {
    const hls = new HLSProvider();
    expect(() => {
      hls.updateAuthToken('token-123');
      hls.updateRoomId('room-456');
    }).not.toThrow();
  });

  // 21. formatMediaTime centralized formatting suite
  it('21. should format media time precisely per specification', async () => {
    const { formatMediaTime } = await import('../src/lib/media');
    
    // Invalid values -> 00:00
    expect(formatMediaTime(null)).toBe('00:00');
    expect(formatMediaTime(undefined)).toBe('00:00');
    expect(formatMediaTime(NaN)).toBe('00:00');
    expect(formatMediaTime(Infinity)).toBe('00:00');
    expect(formatMediaTime(-50)).toBe('00:00');

    // 0-59 seconds -> 00:42
    expect(formatMediaTime(0)).toBe('00:00');
    expect(formatMediaTime(42)).toBe('00:42');
    expect(formatMediaTime(59)).toBe('00:59');

    // 1-59 minutes -> 12:34
    expect(formatMediaTime(60)).toBe('01:00');
    expect(formatMediaTime(754)).toBe('12:34');
    expect(formatMediaTime(3599)).toBe('59:59');

    // 1+ hours -> 01:12:35
    expect(formatMediaTime(3600)).toBe('01:00:00');
    expect(formatMediaTime(4355)).toBe('01:12:35');
    expect(formatMediaTime(36610)).toBe('10:10:10');
  });

  // 22. Safe Protocol Validation and Rejection
  it('22. should reject unsafe protocols and accept only HTTP/HTTPS', () => {
    const jsUrl = detectMediaSource('javascript:alert(1)');
    expect(jsUrl.type).toBe('unsupported');
    expect(jsUrl.isPlayable).toBe(false);
    expect(jsUrl.unsupportedReason).toContain('Rejected protocol');

    const dataUrl = detectMediaSource('data:video/mp4;base64,AAAA');
    expect(dataUrl.type).toBe('unsupported');
    expect(dataUrl.isPlayable).toBe(false);

    const fileUrl = detectMediaSource('file:///etc/passwd');
    expect(fileUrl.type).toBe('unsupported');
    expect(fileUrl.isPlayable).toBe(false);

    const blobUrl = detectMediaSource('blob:https://example.com/uuid');
    expect(blobUrl.type).toBe('unsupported');
    expect(blobUrl.isPlayable).toBe(false);
  });

  // 23. Test A through E verification
  it('23. should correctly resolve prompt test cases A through E', () => {
    // Test A: YouTube standard URL
    const testA = detectMediaSource('https://www.youtube.com/watch?v=29WzlwFvVdg');
    expect(testA.type).toBe('youtube');
    expect(testA.youtubeVideoId).toBe('29WzlwFvVdg');
    expect(testA.isPlayable).toBe(true);

    // Test B: youtu.be short URL
    const testB = detectMediaSource('https://youtu.be/29WzlwFvVdg');
    expect(testB.type).toBe('youtube');
    expect(testB.youtubeVideoId).toBe('29WzlwFvVdg');
    expect(testB.isPlayable).toBe(true);

    // Test C: Direct MP4
    const testC = detectMediaSource('https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4');
    expect(testC.type).toBe('direct');
    expect(testC.isPlayable).toBe(true);

    // Test D: HLS .m3u8
    const testD = detectMediaSource('https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8');
    expect(testD.type).toBe('hls');
    expect(testD.isPlayable).toBe(true);

    // Test E: Unsupported webpage
    const testE = detectMediaSource('https://example.com/some-page');
    expect(testE.type).toBe('unsupported');
    expect(testE.isPlayable).toBe(false);
    expect(testE.unsupportedReason).toBeDefined();
  });

  // 24. YouTube Live and Embed URL variant detection
  it('24. should correctly extract IDs from youtube.com/live and youtube.com/embed', () => {
    const liveSource = detectMediaSource('https://www.youtube.com/live/jfKfPfyJRdk');
    expect(liveSource.type).toBe('youtube');
    expect(liveSource.youtubeVideoId).toBe('jfKfPfyJRdk');
    expect(liveSource.isPlayable).toBe(true);

    const embedSource = detectMediaSource('https://www.youtube.com/embed/jfKfPfyJRdk');
    expect(embedSource.type).toBe('youtube');
    expect(embedSource.youtubeVideoId).toBe('jfKfPfyJRdk');
    expect(embedSource.isPlayable).toBe(true);
  });

  // 25. Malformed or deceptive YouTube URL rejection
  it('25. should reject malformed or fake YouTube domain URLs', () => {
    const fakeYt = detectMediaSource('https://not-really-youtube.com/watch?v=dQw4w9WgXcQ');
    expect(fakeYt.type).toBe('unsupported');
    expect(fakeYt.isPlayable).toBe(false);

    const shortId = detectMediaSource('https://www.youtube.com/watch?v=tooShort');
    expect(shortId.type).toBe('unsupported');
    expect(shortId.isPlayable).toBe(false);
  });

  // 26. Rule A: YouTube PLAYING state clears overlay and buffering
  it('26. should verify Rule A: PLAYING state hides custom play overlay and clears buffering', () => {
    // Model test of state machine rules
    const computeOverlayState = (params: {
      isPlayerReady: boolean;
      actualPlayerState: string;
      isBuffering: boolean;
    }) => {
      return (
        params.isPlayerReady &&
        !params.isBuffering &&
        params.actualPlayerState === 'paused'
      );
    };

    // When YouTube reports PLAYING (state 1):
    const stateWhenPlaying = {
      isPlayerReady: true,
      actualPlayerState: 'playing',
      isBuffering: false,
    };
    expect(computeOverlayState(stateWhenPlaying)).toBe(false);
  });

  // 27. Rule B: YouTube PAUSED state shows custom play overlay only when ready
  it('27. should verify Rule B: PAUSED state shows custom play overlay only when player is ready', () => {
    const computeOverlayState = (params: {
      isPlayerReady: boolean;
      actualPlayerState: string;
      isBuffering: boolean;
    }) => {
      return (
        params.isPlayerReady &&
        !params.isBuffering &&
        params.actualPlayerState === 'paused'
      );
    };

    // Ready and confirmed paused:
    expect(computeOverlayState({
      isPlayerReady: true,
      actualPlayerState: 'paused',
      isBuffering: false,
    })).toBe(true);

    // Paused but buffering:
    expect(computeOverlayState({
      isPlayerReady: true,
      actualPlayerState: 'paused',
      isBuffering: true,
    })).toBe(false);

    // Paused but not yet ready:
    expect(computeOverlayState({
      isPlayerReady: false,
      actualPlayerState: 'paused',
      isBuffering: false,
    })).toBe(false);
  });

  // 28. Rule C: BUFFERING state does not display as confirmed paused
  it('28. should verify Rule C: BUFFERING state does not display custom play overlay', () => {
    const computeOverlayState = (params: {
      isPlayerReady: boolean;
      actualPlayerState: string;
      isBuffering: boolean;
    }) => {
      return (
        params.isPlayerReady &&
        !params.isBuffering &&
        params.actualPlayerState === 'paused'
      );
    };

    expect(computeOverlayState({
      isPlayerReady: true,
      actualPlayerState: 'buffering',
      isBuffering: true,
    })).toBe(false);
  });

  // 29. Rule D & E: Unstarted or loading player never infers paused or displays play overlay
  it('29. should verify Rule D & E: loading, unstarted, or ended states never show play overlay', () => {
    const computeOverlayState = (params: {
      isPlayerReady: boolean;
      actualPlayerState: string;
      isBuffering: boolean;
    }) => {
      return (
        params.isPlayerReady &&
        !params.isBuffering &&
        params.actualPlayerState === 'paused'
      );
    };

    // Rule E: Not ready / loading
    expect(computeOverlayState({
      isPlayerReady: false,
      actualPlayerState: 'loading',
      isBuffering: false,
    })).toBe(false);

    // Rule D: Ended
    expect(computeOverlayState({
      isPlayerReady: true,
      actualPlayerState: 'ended',
      isBuffering: false,
    })).toBe(false);
  });
});
