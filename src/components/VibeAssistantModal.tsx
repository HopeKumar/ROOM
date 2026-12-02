import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Sparkles, Play, Plus, Clock, Film, Tv, Music, Video, Loader2, ArrowRight, Wand2, AlertCircle } from 'lucide-react';
import { VibeRecommendation, MediaItem } from '../types';
import { useAuth } from '../contexts/AuthContext';

interface VibeAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectMedia: (media: MediaItem) => void;
  onAddToQueue: (media: MediaItem) => void;
}

const PRESET_MOODS = [
  { label: '🌧️ Cozy Rainy Lo-Fi', prompt: 'Suggest a cozy ambient rainy lo-fi film or music session for friends studying and relaxing' },
  { label: '🚀 Cyberpunk Sci-Fi', prompt: 'Suggest an immersive futuristic sci-fi film or synthwave spectacle for 3 friends' },
  { label: '🔥 Campfire Acoustic', prompt: 'Suggest an acoustic fireside stream with warm natural soundscapes' },
  { label: '🎮 High Energy Esports', prompt: 'Suggest a high octane live gaming tournament stream for watch party' }
];

export default function VibeAssistantModal({ isOpen, onClose, onSelectMedia, onAddToQueue }: VibeAssistantModalProps) {
  if (!isOpen) return null;

  const { currentUser } = useAuth();
  const [promptInput, setPromptInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [recommendations, setRecommendations] = useState<VibeRecommendation[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  const handleGenerate = async (customPrompt?: string) => {
    const activePrompt = customPrompt || promptInput || 'Cozy ambient watch party for 3 friends';
    setIsLoading(true);
    setHasSearched(true);
    setErrorMessage(null);

    try {
      if (!currentUser) {
        setErrorMessage('Please sign in to generate AI vibe recommendations.');
        setIsLoading(false);
        return;
      }

      const idToken = await currentUser.getIdToken();
      const res = await fetch('/api/vibe-recommendations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          prompt: activePrompt,
          friendsCount: 3,
        }),
      });

      if (res.status === 401) {
        setErrorMessage('Authentication expired or invalid. Please sign in again.');
        return;
      }

      if (res.status === 429) {
        setErrorMessage('AI recommendation rate limit reached. Please wait a moment before trying again.');
        return;
      }

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        setErrorMessage(errorData.error || 'Unable to generate recommendations right now.');
        return;
      }

      const data = await res.json();
      if (data.recommendations && Array.isArray(data.recommendations)) {
        setRecommendations(data.recommendations);
      } else {
        setErrorMessage('No recommendations returned.');
      }
    } catch (err) {
      console.error('Failed to fetch vibe recommendations', err);
      setErrorMessage('Network error while requesting recommendations.');
    } finally {
      setIsLoading(false);
    }
  };

  const handlePlayNow = (rec: VibeRecommendation) => {
    if (!rec.videoUrl) return;
    const media: MediaItem = {
      id: `gemini-rec-${Date.now()}`,
      title: rec.title,
      category: rec.category,
      duration: rec.duration,
      thumbnail: rec.thumbnail || '',
      videoUrl: rec.videoUrl,
      description: rec.description
    };
    onSelectMedia(media);
    onClose();
  };

  const handleQueue = (rec: VibeRecommendation) => {
    if (!rec.videoUrl) return;
    const media: MediaItem = {
      id: `gemini-rec-${Date.now()}`,
      title: rec.title,
      category: rec.category,
      duration: rec.duration,
      thumbnail: rec.thumbnail || '',
      videoUrl: rec.videoUrl,
      description: rec.description
    };
    onAddToQueue(media);
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
        <motion.div 
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.95, opacity: 0 }}
          className="w-full max-w-3xl bg-[#0d0f17] border border-[#f26419]/30 rounded-2xl shadow-2xl p-6 overflow-hidden flex flex-col max-h-[85vh]"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-4 border-b border-white/10">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-[#f26419]/20 border border-[#f26419]/40 text-[#f26419]">
                <Wand2 className="w-5 h-5 animate-pulse" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  Gemini AI Smart Vibe Recommendations
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#f26419]/20 text-[#f26419] border border-[#f26419]/30">⌘K Powered</span>
                </h2>
                <p className="text-xs text-gray-400">Describe your group mood or select a vibe preset to get instant AI-curated streams</p>
              </div>
            </div>
            <button 
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white text-xs"
            >
              Esc
            </button>
          </div>

          {/* Quick Vibe Chips */}
          <div className="py-4 border-b border-white/5">
            <label className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider block mb-2">
              Popular Group Moods
            </label>
            <div className="flex items-center gap-2 flex-wrap">
              {PRESET_MOODS.map((preset, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setPromptInput(preset.prompt);
                    handleGenerate(preset.prompt);
                  }}
                  className="px-3 py-1.5 rounded-full bg-white/5 hover:bg-[#f26419]/20 border border-white/10 hover:border-[#f26419]/40 text-xs text-gray-300 hover:text-white transition-all flex items-center gap-1.5"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Input Box */}
          <div className="py-4 flex items-center gap-3">
            <div className="relative flex-1">
              <input 
                type="text"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleGenerate()}
                placeholder='e.g. "Suggest a cozy ambient rainy film for 3 friends on a Friday night"'
                className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#f26419] transition-all"
              />
              <Sparkles className="w-4 h-4 text-[#f26419] absolute right-3.5 top-3.5 pointer-events-none" />
            </div>
            <button
              onClick={() => handleGenerate()}
              disabled={isLoading}
              className="px-5 py-3 rounded-xl bg-[#f26419] hover:bg-[#d85310] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-2 transition-all shadow-lg shadow-[#f26419]/20"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Curating...</span>
                </>
              ) : (
                <>
                  <Wand2 className="w-4 h-4" />
                  <span>Get Vibe</span>
                </>
              )}
            </button>
          </div>

          {/* Error Message */}
          {errorMessage && (
            <div className="mb-3 px-4 py-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Recommendations List */}
          <div className="flex-1 overflow-y-auto space-y-4 pr-1 py-2">
            {!hasSearched && (
              <div className="text-center py-12 border border-dashed border-white/10 rounded-2xl p-6">
                <Sparkles className="w-8 h-8 text-[#f26419] mx-auto mb-2 opacity-60" />
                <h4 className="text-sm font-semibold text-white">Ask Gemini for any stream vibe</h4>
                <p className="text-xs text-gray-400 mt-1 max-w-md mx-auto">
                  Type custom requirements or click a mood chip above to instantly populate matched videos with custom atmosphere descriptions.
                </p>
              </div>
            )}

            {isLoading && (
              <div className="text-center py-12 space-y-3">
                <Loader2 className="w-8 h-8 text-[#f26419] animate-spin mx-auto" />
                <p className="text-xs text-gray-300">Gemini AI is analyzing soundscapes, genres, and narrative moods...</p>
              </div>
            )}

            {!isLoading && recommendations.map((rec, idx) => (
              <div key={idx} className="bg-white/5 border border-white/10 rounded-xl p-4 flex flex-col md:flex-row gap-4 hover:border-[#f26419]/40 transition-all group">
                <div className="w-full md:w-44 h-28 rounded-lg overflow-hidden relative flex-shrink-0 bg-white/5 flex items-center justify-center">
                  {rec.thumbnail ? (
                    <img src={rec.thumbnail} alt={rec.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-[#f26419]/10 text-[#f26419] p-3 text-center">
                      <Sparkles className="w-6 h-6 mb-1 opacity-70" />
                      <span className="text-[10px] font-medium text-gray-400">Atmospheric Vibe</span>
                    </div>
                  )}
                  <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/80 text-[10px] text-white font-mono flex items-center gap-1">
                    <Clock className="w-3 h-3 text-[#f26419]" /> {rec.duration}
                  </span>
                </div>
                <div className="flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="px-2 py-0.5 rounded bg-[#f26419]/20 text-[#f26419] text-[10px] font-semibold uppercase">
                        {rec.category}
                      </span>
                      {rec.moodTags?.map((tag, tIdx) => (
                        <span key={tIdx} className="text-[10px] text-gray-400 bg-white/5 px-2 py-0.5 rounded">
                          #{tag}
                        </span>
                      ))}
                    </div>
                    <h3 className="font-bold text-white text-base">{rec.title}</h3>
                    <p className="text-xs text-gray-300 mt-1">{rec.description}</p>
                    <p className="text-[11px] text-[#f26419] mt-1 font-medium">✨ Why it fits: {rec.whyItFits}</p>
                  </div>
                  <div className="flex items-center gap-2 mt-3 pt-2 border-t border-white/5">
                    {rec.videoUrl ? (
                      <>
                        <button 
                          onClick={() => handlePlayNow(rec)}
                          className="px-3.5 py-1.5 rounded-lg bg-[#f26419] hover:bg-[#d85310] text-white text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Play className="w-3.5 h-3.5 fill-white" />
                          <span>Play in Room</span>
                        </button>
                        <button 
                          onClick={() => handleQueue(rec)}
                          className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium flex items-center gap-1.5"
                        >
                          <Plus className="w-3.5 h-3.5 text-[#f26419]" />
                          <span>Add to Queue</span>
                        </button>
                      </>
                    ) : (
                      <span className="text-[11px] text-gray-400 italic">
                        Atmospheric recommendation (search or paste media to play)
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

        </motion.div>
      </div>
    </AnimatePresence>
  );
}
