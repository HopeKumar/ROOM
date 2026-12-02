import { UniversalMediaSource, UnifiedMediaProvider } from './types';
import { YouTubeProvider } from './providers/YouTubeProvider';
import { HLSProvider } from './providers/HLSProvider';
import { HTML5DirectProvider } from './providers/HTML5DirectProvider';
import { RoomMediaProvider } from './providers/RoomMediaProvider';
import { EmbedProvider } from './providers/EmbedProvider';

export function createProviderForSource(source: UniversalMediaSource): UnifiedMediaProvider {
  switch (source.type) {
    case 'room-media':
      return new RoomMediaProvider();
    case 'youtube':
      return new YouTubeProvider();
    case 'hls':
      return new HLSProvider();
    case 'direct':
      return new HTML5DirectProvider();
    case 'embed':
      return new EmbedProvider();
    case 'unsupported':
    default:
      // Fallback to HTML5DirectProvider which will report source error cleanly
      return new HTML5DirectProvider();
  }
}
