import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ListVideo, Play, Trash2, ArrowUp, ArrowDown, Plus, Clock, Bookmark, Sparkles, FastForward, CheckCircle2 } from 'lucide-react';
import { WatchlistItem, QueueItem, MediaItem } from '../types';
import { PrivateThumbnail } from './PrivateThumbnail';

interface WatchlistQueueDrawerProps {
  queue: QueueItem[];
  watchlist: WatchlistItem[];
  activeMedia?: MediaItem | null;
  isHost?: boolean;
  onPlayItemNow: (media: MediaItem) => void;
  onRemoveQueueItem: (id: string) => void;
  onRemoveWatchlistItem: (id: string) => void;
  onMoveUp: (index: number) => void;
  onMoveDown: (index: number) => void;
  onAddWatchlistToQueue: (item: WatchlistItem) => void;
  onAdvanceQueue?: () => void;
  onOpenCustomStream: () => void;
}

export default function WatchlistQueueDrawer({
  queue,
  watchlist,
  activeMedia,
  isHost = true,
  onPlayItemNow,
  onRemoveQueueItem,
  onRemoveWatchlistItem,
  onMoveUp,
  onMoveDown,
  onAddWatchlistToQueue,
  onAdvanceQueue,
  onOpenCustomStream
}: WatchlistQueueDrawerProps) {
  const [activeTab, setActiveTab] = useState<'queue' | 'watchlist'>('queue');

  return (
    <div className="bg-[#0f111a]/95 backdrop-blur-xl border border-white/10 rounded-2xl p-4 text-white space-y-3.5">
      {/* Drawer Header */}
      <div className="flex items-center justify-between pb-3 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-[#f26419]/20 text-[#f26419] border border-[#f26419]/30">
            <ListVideo className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-bold text-sm flex items-center gap-2">
              Media Hub
              <span className="px-2 py-0.5 rounded-full bg-white/10 text-gray-300 text-[10px] font-mono">
                {activeTab === 'queue' ? `${queue.length} in queue` : `${watchlist.length} saved`}
              </span>
            </h3>
            <p className="text-[11px] text-gray-400">Shared room playlist & nominations</p>
          </div>
        </div>
        <button 
          onClick={onOpenCustomStream}
          className="px-2.5 py-1.5 rounded-lg bg-[#f26419] hover:bg-[#d85310] text-white text-xs font-semibold flex items-center gap-1 transition-all shadow-md shadow-[#f26419]/20"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Stream</span>
        </button>
      </div>

      {/* Currently Playing Quick Bar */}
      {activeMedia && (
        <div className="bg-white/5 border border-emerald-500/20 rounded-xl p-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative flex-shrink-0">
              <PrivateThumbnail 
                src={activeMedia.thumbnail || ''}
                alt={activeMedia.title || 'Now Playing'} 
                className="w-10 h-8 rounded-lg object-cover" 
              />
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-emerald-500 rounded-full animate-ping" />
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-emerald-500 rounded-full" />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] uppercase font-bold text-emerald-400 tracking-wider">Now Playing</span>
              <h4 className="font-semibold text-xs text-white truncate">{activeMedia.title || 'Untitled'}</h4>
            </div>
          </div>
          {queue.length > 0 && isHost && onAdvanceQueue && (
            <button
              onClick={onAdvanceQueue}
              className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/30 text-xs font-semibold flex items-center gap-1 transition-all"
              title="Skip to Next in Queue"
            >
              <FastForward className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Next</span>
            </button>
          )}
        </div>
      )}

      {/* View Switcher: Queue vs Watchlist */}
      <div className="flex bg-black/40 p-1 rounded-xl border border-white/5 text-xs font-semibold">
        <button
          onClick={() => setActiveTab('queue')}
          className={`flex-1 py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition-all ${
            activeTab === 'queue' ? 'bg-[#f26419] text-white shadow-sm' : 'text-gray-400 hover:text-white'
          }`}
        >
          <ListVideo className="w-3.5 h-3.5" />
          <span>Playback Queue ({queue.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('watchlist')}
          className={`flex-1 py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition-all ${
            activeTab === 'watchlist' ? 'bg-[#f26419] text-white shadow-sm' : 'text-gray-400 hover:text-white'
          }`}
        >
          <Bookmark className="w-3.5 h-3.5" />
          <span>Watchlist ({watchlist.length})</span>
        </button>
      </div>

      {/* Tab Content */}
      <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
        {activeTab === 'queue' ? (
          queue.length === 0 ? (
            <div className="text-center py-8 border border-dashed border-white/10 rounded-xl p-4 text-xs text-gray-400 space-y-2">
              <p>Queue is empty.</p>
              <p className="text-[11px] text-gray-500">
                Add videos from your <span className="text-[#f26419] cursor-pointer" onClick={() => setActiveTab('watchlist')}>Watchlist</span> or click <span className="text-[#f26419]">Add Stream</span> above.
              </p>
            </div>
          ) : (
            queue.map((item, index) => (
              <div 
                key={item.id} 
                className="bg-white/5 border border-white/5 hover:border-white/20 rounded-xl p-2.5 flex items-center justify-between gap-3 group transition-all"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono text-xs text-gray-500 font-bold w-4 text-center">#{index + 1}</span>
                  <PrivateThumbnail 
                    src={item.thumbnail || item.media?.thumbnail} 
                    alt={item.title} 
                    className="w-12 h-10 rounded-lg object-cover flex-shrink-0" 
                  />
                  <div className="min-w-0">
                    <h4 className="font-semibold text-xs text-white truncate">{item.title}</h4>
                    <div className="flex items-center gap-2 text-[10px] text-gray-400 mt-0.5">
                      <span className="text-[#f26419] font-medium">{item.category}</span>
                      <span>•</span>
                      <span className="flex items-center gap-0.5">
                        <Clock className="w-3 h-3 text-gray-400" /> {item.duration}
                      </span>
                      <span>•</span>
                      <span className="truncate">By {item.addedBy}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 opacity-90 group-hover:opacity-100 flex-shrink-0">
                  {index > 0 && (
                    <button 
                      onClick={() => onMoveUp(index)} 
                      className="p-1 rounded hover:bg-white/10 text-gray-400 hover:text-white"
                      title="Move Up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {index < queue.length - 1 && (
                    <button 
                      onClick={() => onMoveDown(index)} 
                      className="p-1 rounded hover:bg-white/10 text-gray-400 hover:text-white"
                      title="Move Down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button 
                    onClick={() => onPlayItemNow(item.media || item as any)} 
                    className="p-1.5 rounded-lg bg-[#f26419]/20 hover:bg-[#f26419] text-[#f26419] hover:text-white transition-all"
                    title="Play Now"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                  </button>
                  <button 
                    onClick={() => onRemoveQueueItem(item.id)} 
                    className="p-1.5 rounded-lg hover:bg-red-500/20 text-gray-500 hover:text-red-400 transition-all"
                    title="Remove from Queue"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )
        ) : (
          watchlist.length === 0 ? (
            <div className="text-center py-8 border border-dashed border-white/10 rounded-xl p-4 text-xs text-gray-400 space-y-2">
              <p>Watchlist is empty.</p>
              <p className="text-[11px] text-gray-500">Save your favorite shows or movies to watch together later.</p>
            </div>
          ) : (
            watchlist.map((item) => (
              <div 
                key={item.id} 
                className="bg-white/5 border border-white/5 hover:border-white/20 rounded-xl p-2.5 flex items-center justify-between gap-3 group transition-all"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <PrivateThumbnail 
                    src={item.thumbnail || item.media?.thumbnail} 
                    alt={item.title || item.media?.title} 
                    className="w-12 h-10 rounded-lg object-cover flex-shrink-0" 
                  />
                  <div className="min-w-0">
                    <h4 className="font-semibold text-xs text-white truncate">{item.title || item.media?.title}</h4>
                    <div className="flex items-center gap-2 text-[10px] text-gray-400 mt-0.5">
                      <span className="text-[#f26419] font-medium">{item.category || item.media?.category}</span>
                      <span>•</span>
                      <span className="truncate">Added by {item.addedBy}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <button 
                    onClick={() => onAddWatchlistToQueue(item)} 
                    className="px-2 py-1 rounded-lg bg-white/10 hover:bg-[#f26419] text-xs text-gray-300 hover:text-white transition-all flex items-center gap-1 font-medium"
                    title="Send to Queue"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Queue</span>
                  </button>
                  <button 
                    onClick={() => onPlayItemNow(item.media || item as any)} 
                    className="p-1.5 rounded-lg bg-[#f26419]/20 hover:bg-[#f26419] text-[#f26419] hover:text-white transition-all"
                    title="Play Now"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                  </button>
                  <button 
                    onClick={() => onRemoveWatchlistItem(item.id)} 
                    className="p-1.5 rounded-lg hover:bg-red-500/20 text-gray-500 hover:text-red-400 transition-all"
                    title="Remove from Watchlist"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )
        )}
      </div>
    </div>
  );
}
