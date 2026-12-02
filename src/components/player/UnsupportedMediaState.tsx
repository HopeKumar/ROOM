import React from 'react';
import { AlertTriangle, RefreshCw, ExternalLink, Film, HelpCircle } from 'lucide-react';
import { UniversalMediaSource, MediaNormalizedError } from '../../lib/media';

interface UnsupportedMediaStateProps {
  source: UniversalMediaSource | null;
  error?: MediaNormalizedError | null;
  onRetry?: () => void;
  className?: string;
}

export const UnsupportedMediaState: React.FC<UnsupportedMediaStateProps> = ({
  source,
  error,
  onRetry,
  className = ''
}) => {
  const getReasonMessage = () => {
    if (error?.userMessage) return error.userMessage;
    if (source?.unsupportedReason) return source.unsupportedReason;
    if (!source) return 'No media source selected. Paste a URL or choose from your media library.';
    return 'This media source is currently unsupported or cannot be played directly.';
  };

  const getSourceBadge = () => {
    if (!source) return 'None';
    switch (source.type) {
      case 'youtube': return 'YouTube';
      case 'hls': return 'HLS Stream';
      case 'direct': return 'Direct Video';
      case 'room-media': return 'ROOM Private Media';
      case 'embed': return source.embedProvider ? `${source.embedProvider} (Embed)` : 'Embed';
      default: return 'Unsupported';
    }
  };

  return (
    <div className={`w-full h-full flex flex-col items-center justify-center p-6 bg-gradient-to-b from-[#181a29] to-[#0c0e17] text-white select-none ${className}`}>
      <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 mb-4 shadow-lg shadow-amber-500/5">
        {error ? <AlertTriangle className="w-8 h-8" /> : <Film className="w-8 h-8 text-gray-400" />}
      </div>

      <h3 className="text-lg font-bold text-white mb-2 text-center">
        {error ? 'Unable to Play Media' : source ? 'Unsupported Media Source' : 'Ready for Media'}
      </h3>

      <p className="text-sm text-gray-300 max-w-md text-center mb-4 leading-relaxed">
        {getReasonMessage()}
      </p>

      {source && (
        <div className="bg-white/5 border border-white/10 rounded-xl p-3 max-w-md w-full mb-6 space-y-1.5 text-xs">
          <div className="flex justify-between items-center text-gray-400">
            <span>Detected Type:</span>
            <span className="font-semibold text-white px-2 py-0.5 rounded bg-white/10">
              {getSourceBadge()}
            </span>
          </div>
          {source.rawUrl && (
            <div className="flex justify-between items-center text-gray-400 pt-1 border-t border-white/5">
              <span>Source URL:</span>
              <span className="font-mono text-gray-300 truncate max-w-[200px]" title={source.rawUrl}>
                {source.rawUrl}
              </span>
            </div>
          )}
        </div>
      )}

      <div className="flex items-center gap-3">
        {onRetry && (
          <button
            onClick={onRetry}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#f26419] hover:bg-[#e0530b] text-white font-medium text-xs shadow-lg shadow-[#f26419]/20 transition-all active:scale-95"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Playback</span>
          </button>
        )}
      </div>

      <div className="mt-8 flex items-center gap-2 text-[11px] text-gray-400">
        <HelpCircle className="w-3.5 h-3.5 text-gray-400" />
        <span>Supported sources: YouTube, HLS (.m3u8), and direct video files (.mp4, .webm, .ogg)</span>
      </div>
    </div>
  );
};
