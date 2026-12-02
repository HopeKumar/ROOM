import React, { useState, useMemo } from 'react';
import { motion } from 'motion/react';
import { Link, Play, X, Upload, CheckCircle2, ShieldAlert } from 'lucide-react';
import { MediaItem } from '../types';
import MediaLibraryModal from './MediaLibraryModal';
import { validateMediaSource, detectMediaSource, MediaSourceValidationResult } from '../lib/media';

interface CustomStreamModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectMedia: (media: MediaItem) => void;
  onAddToQueue: (media: MediaItem) => void;
  onAddToWatchlist?: (media: MediaItem) => void;
}

export default function CustomStreamModal({
  isOpen,
  onClose,
  onSelectMedia,
  onAddToQueue,
  onAddToWatchlist
}: CustomStreamModalProps) {
  const [activeTab, setActiveTab] = useState<'url' | 'library'>('url');
  const [streamUrl, setStreamUrl] = useState('');
  const [streamTitle, setStreamTitle] = useState('');
  const [category, setCategory] = useState<'Movie' | 'Show' | 'Music' | 'Game Stream'>('Movie');
  const [submitError, setSubmitError] = useState<string | null>(null);

  const validationResult: MediaSourceValidationResult | null = useMemo(() => {
    if (!streamUrl.trim()) return null;
    return validateMediaSource(streamUrl.trim());
  }, [streamUrl]);

  if (!isOpen) return null;

  if (activeTab === 'library') {
    return (
      <MediaLibraryModal
        isOpen={true}
        onClose={onClose}
        onSelectMedia={onSelectMedia}
        onAddToQueue={onAddToQueue}
        onAddToWatchlist={onAddToWatchlist}
      />
    );
  }

  const buildMediaItem = (): MediaItem | null => {
    const trimmed = streamUrl.trim();
    const validation = validateMediaSource(trimmed);

    if (validation.type === 'unsupported') {
      setSubmitError("This URL isn't supported by ROOM.");
      return null;
    }

    const resolved = detectMediaSource(trimmed);
    const autoTitle = streamTitle.trim() || resolved.title || 'Universal Stream';

    let videoUrl = trimmed;
    if (validation.type === 'youtube' && validation.youtubeVideoId) {
      videoUrl = `https://www.youtube.com/watch?v=${validation.youtubeVideoId}`;
    }

    return {
      id: `custom-stream-${Date.now()}`,
      title: autoTitle,
      category,
      duration: typeof resolved.duration === 'string' ? resolved.duration : 'Stream',
      thumbnail: resolved.thumbnailUrl || (validation.type === 'youtube' && validation.youtubeVideoId ? `https://img.youtube.com/vi/${validation.youtubeVideoId}/hqdefault.jpg` : ''),
      videoUrl: resolved.resolvedUrl || videoUrl,
      description: `Custom stream (${validation.type}) from ${trimmed}`,
      sourceType: validation.type,
      streamingProtocol: validation.type === 'hls' ? 'hls' : undefined,
    };
  };

  const isPlayable = Boolean(validationResult && validationResult.type !== 'unsupported');

  const handlePlayNow = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const media = buildMediaItem();
    if (!media) return;
    onSelectMedia(media);
    onClose();
  };

  const handleQueue = () => {
    setSubmitError(null);
    const media = buildMediaItem();
    if (!media) return;
    onAddToQueue(media);
    onClose();
  };

  const handleWatchlist = () => {
    setSubmitError(null);
    const media = buildMediaItem();
    if (!media) return;
    onAddToWatchlist?.(media);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <motion.div 
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        className="w-full max-w-lg bg-[#0e0e10] border border-[#262626] rounded-xl shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Header with Navigation Tabs */}
        <div className="flex items-center justify-between p-4 border-b border-[#1f1f23] bg-[#141416]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => { setActiveTab('url'); setSubmitError(null); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all flex items-center gap-1.5 ${
                activeTab === 'url'
                  ? 'bg-[#f26419] text-black shadow-lg shadow-[#f26419]/20'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Link className="w-3.5 h-3.5" />
              Direct / Stream Link
            </button>
            <button
              type="button"
              onClick={() => { setActiveTab('library'); setSubmitError(null); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all flex items-center gap-1.5 ${
                activeTab === 'library'
                  ? 'bg-[#f26419] text-black shadow-lg shadow-[#f26419]/20'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              Private Media Vault
            </button>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Form */}
        <form onSubmit={handlePlayNow} className="p-6 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-mono uppercase tracking-wider text-gray-400 flex items-center justify-between">
              <span>Stream / Video URL</span>
              <span className="text-[10px] text-zinc-500">YouTube, HLS (.m3u8), MP4 / WebM</span>
            </label>
            <div className="relative">
              <input 
                type="text" 
                value={streamUrl}
                onChange={(e) => {
                  setStreamUrl(e.target.value);
                  if (submitError) setSubmitError(null);
                }}
                placeholder="https://www.youtube.com/watch?v=... or https://.../stream.m3u8"
                className="w-full bg-[#18181b] border border-[#2e2e33] focus:border-[#f26419] rounded-lg px-3.5 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none transition-colors"
                autoFocus
              />
            </div>

            {/* Live Source Validation Feedback */}
            {validationResult && (
              <div className="mt-2">
                {validationResult.type !== 'unsupported' ? (
                  <div className="p-2.5 bg-emerald-950/30 border border-emerald-500/30 rounded-lg flex items-start gap-2 text-xs text-emerald-300">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold capitalize flex items-center gap-1.5">
                        <span>Recognized Provider:</span>
                        <span className="px-1.5 py-0.2 bg-emerald-500/20 text-emerald-200 rounded font-mono text-[10px] uppercase">
                          {validationResult.type}
                        </span>
                      </div>
                      <p className="text-[11px] text-emerald-400/80 mt-0.5">
                        Ready to broadcast in room
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="p-2.5 bg-amber-950/30 border border-amber-500/30 rounded-lg flex items-start gap-2 text-xs text-amber-300">
                    <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">This URL isn't supported by ROOM.</div>
                      <p className="text-[11px] text-amber-400/80 mt-0.5 leading-relaxed">
                        {validationResult.reason || "Please provide a direct video URL (.mp4, .webm, .mkv, .mov), an HLS stream (.m3u8), or a valid YouTube link."}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {submitError && (
              <div className="p-2.5 bg-red-950/40 border border-red-500/40 rounded-lg text-xs text-red-300 flex items-center gap-2 mt-2">
                <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-mono uppercase tracking-wider text-gray-400">
              Custom Title (Optional)
            </label>
            <input 
              type="text" 
              value={streamTitle}
              onChange={(e) => setStreamTitle(e.target.value)}
              placeholder="e.g. Community Movie Night"
              className="w-full bg-[#18181b] border border-[#2e2e33] focus:border-[#f26419] rounded-lg px-3.5 py-2 text-sm text-white placeholder-gray-500 focus:outline-none transition-colors"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-mono uppercase tracking-wider text-gray-400">
              Category
            </label>
            <div className="grid grid-cols-4 gap-2">
              {(['Movie', 'Show', 'Music', 'Game Stream'] as const).map((cat) => (
                <button
                  type="button"
                  key={cat}
                  onClick={() => setCategory(cat)}
                  className={`py-2 px-1 rounded-lg text-xs font-medium text-center transition-all truncate border ${
                    category === cat
                      ? 'bg-[#f26419]/20 border-[#f26419] text-[#f26419]'
                      : 'bg-[#18181b] border-[#2e2e33] text-gray-400 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#1f1f23]">
            {onAddToWatchlist && (
              <button
                type="button"
                onClick={handleWatchlist}
                disabled={!isPlayable}
                className="px-3 py-2 bg-[#1f1f23] hover:bg-[#2e2e33] disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-white rounded-lg transition-colors"
              >
                + Watchlist
              </button>
            )}
            <button
              type="button"
              onClick={handleQueue}
              disabled={!isPlayable}
              className="px-3 py-2 bg-[#1f1f23] hover:bg-[#2e2e33] disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-white rounded-lg transition-colors"
            >
              + Queue
            </button>
            <button
              type="submit"
              disabled={!isPlayable}
              className="px-4 py-2 bg-[#f26419] hover:bg-[#ff7b36] disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-black rounded-lg shadow-lg shadow-[#f26419]/20 flex items-center gap-1.5 transition-all"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Play in Room
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
