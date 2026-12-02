import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Music, Play, Pause, Volume2, VolumeX, Radio, Sparkles, X, ExternalLink, RefreshCw, Disc, Plus } from 'lucide-react';

interface TrackItem {
  id: string;
  title: string;
  artist: string;
  source: 'Spotify' | 'SoundCloud' | 'Lo-Fi Radio';
  embedUrl: string;
  coverUrl: string;
}

const PRESET_TRACKS: TrackItem[] = [
  {
    id: 'track-1',
    title: 'Cozy Lo-Fi Beats for Chill Study & Watch Parties',
    artist: 'ChilledCow / Lofi Girl',
    source: 'SoundCloud',
    embedUrl: 'https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/1149487006&color=%23f26419&auto_play=false&hide_related=true&show_comments=false',
    coverUrl: 'https://images.unsplash.com/photo-1518609878373-06d740f60d8b?auto=format&fit=crop&w=600&q=80'
  },
  {
    id: 'track-2',
    title: 'Synthwave Dreams & Night Drive Nostalgia',
    artist: 'Retro Cyber Vibes',
    source: 'Spotify',
    embedUrl: 'https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT?utm_source=generator&theme=0',
    coverUrl: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=600&q=80'
  },
  {
    id: 'track-3',
    title: 'Ambient Deep Space Synth & Nebulae Sounds',
    artist: 'Stellar Soundscapes',
    source: 'Lo-Fi Radio',
    embedUrl: 'https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/293025023&color=%23f26419&auto_play=false',
    coverUrl: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=600&q=80'
  }
];

interface SpotifySoundcloudWidgetProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function SpotifySoundcloudWidget({ isOpen, onClose }: SpotifySoundcloudWidgetProps) {
  const [activeTrack, setActiveTrack] = useState<TrackItem>(PRESET_TRACKS[0]);
  const [customUrlInput, setCustomUrlInput] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(80);
  const [isMuted, setIsMuted] = useState(false);

  if (!isOpen) return null;

  const handleAddCustomTrack = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customUrlInput.trim()) return;

    let source: 'Spotify' | 'SoundCloud' | 'Lo-Fi Radio' = 'SoundCloud';
    let embedUrl = customUrlInput;

    if (customUrlInput.includes('spotify.com')) {
      source = 'Spotify';
      if (!customUrlInput.includes('/embed/')) {
        embedUrl = customUrlInput.replace('spotify.com/track/', 'spotify.com/embed/track/');
      }
    } else if (customUrlInput.includes('soundcloud.com')) {
      source = 'SoundCloud';
      embedUrl = `https://w.soundcloud.com/player/?url=${encodeURIComponent(customUrlInput)}&color=%23f26419&auto_play=true`;
    }

    const newTrack: TrackItem = {
      id: `custom-${Date.now()}`,
      title: 'Custom Stream Track',
      artist: 'Member Stream',
      source,
      embedUrl,
      coverUrl: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=600&q=80'
    };

    setActiveTrack(newTrack);
    setCustomUrlInput('');
    setIsPlaying(true);
  };

  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.95, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95, y: 10 }}
      className="fixed bottom-20 right-6 z-50 w-96 bg-[#0c0e17]/95 backdrop-blur-2xl border border-white/15 rounded-2xl shadow-2xl p-4 text-white space-y-4"
    >
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-[#f26419]/20 text-[#f26419] border border-[#f26419]/30">
            <Music className="w-4 h-4 animate-bounce" />
          </div>
          <div>
            <h3 className="font-bold text-sm flex items-center gap-2">
              Background Audio Sync
              <span className="px-2 py-0.5 rounded-full bg-green-500/20 text-green-400 text-[9px] font-mono border border-green-500/30">
                Spotify & SoundCloud
              </span>
            </h3>
            <p className="text-[11px] text-gray-400">Stream ambient audio alongside room videos</p>
          </div>
        </div>
        <button onClick={onClose} className="p-1 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white">
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Preset Tracks Selector */}
      <div className="space-y-2">
        <span className="text-[10px] font-mono text-gray-400 uppercase tracking-wider block">Featured Ambient Channels</span>
        <div className="grid grid-cols-3 gap-2">
          {PRESET_TRACKS.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setActiveTrack(t);
                setIsPlaying(true);
              }}
              className={`p-2 rounded-xl border text-left transition-all flex flex-col justify-between h-20 relative overflow-hidden group ${
                activeTrack.id === t.id
                  ? 'border-[#f26419] bg-[#f26419]/15'
                  : 'border-white/10 bg-white/5 hover:border-white/20'
              }`}
            >
              <img src={t.coverUrl} alt={t.title} className="absolute inset-0 w-full h-full object-cover opacity-25 group-hover:opacity-40 transition-opacity" />
              <div className="relative z-10 flex items-center justify-between">
                <span className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded ${
                  t.source === 'Spotify' ? 'bg-green-500/20 text-green-400' : 'bg-orange-500/20 text-orange-400'
                }`}>
                  {t.source}
                </span>
                {activeTrack.id === t.id && <Disc className="w-3 h-3 text-[#f26419] animate-spin" />}
              </div>
              <span className="relative z-10 text-[10px] font-semibold text-white truncate leading-tight mt-1">{t.title}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Embed Container Frame */}
      <div className="rounded-xl overflow-hidden border border-white/10 bg-black/60 h-28 relative flex items-center justify-center">
        {activeTrack.embedUrl ? (
          <iframe 
            src={activeTrack.embedUrl}
            width="100%" 
            height="100%" 
            frameBorder="0" 
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" 
            loading="lazy"
            className="w-full h-full"
          />
        ) : (
          <div className="flex flex-col items-center gap-2 text-gray-500 text-xs">
            <Radio className="w-6 h-6 text-[#f26419]" />
            <span>Select or paste a track link below</span>
          </div>
        )}
      </div>

      {/* Custom Link Input */}
      <form onSubmit={handleAddCustomTrack} className="flex gap-2">
        <input 
          type="text"
          value={customUrlInput}
          onChange={(e) => setCustomUrlInput(e.target.value)}
          placeholder="Paste Spotify or SoundCloud link..."
          className="flex-grow bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#f26419]"
        />
        <button 
          type="submit"
          className="px-3.5 py-2 rounded-xl bg-[#f26419] hover:bg-[#d85310] text-white text-xs font-semibold flex items-center gap-1 transition-all"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Load</span>
        </button>
      </form>
    </motion.div>
  );
}
