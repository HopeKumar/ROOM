import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Vote, CheckCircle2, Clock, Plus, Trophy, Sparkles, Film, Play, ListPlus, Users, StopCircle, RotateCcw, AlertCircle, X } from 'lucide-react';
import { GroupVote, GroupVoteOption } from '../types';
import { PrivateThumbnail } from './PrivateThumbnail';

interface WatchNextVotingWidgetProps {
  currentVote: GroupVote;
  isHost?: boolean;
  onCastVote: (optionId: string) => void;
  onSelectOptionToPlay: (option: GroupVoteOption) => void;
  onAddCandidateOption: (title: string, category: string, videoUrl?: string) => void;
  onAddOptionToQueue?: (option: GroupVoteOption) => void;
  onCreateNewPoll?: (question: string, options: { title: string; category: string; videoUrl?: string }[]) => Promise<void>;
  onEndPoll?: () => Promise<void>;
}

export default function WatchNextVotingWidget({
  currentVote,
  isHost = true,
  onCastVote,
  onSelectOptionToPlay,
  onAddCandidateOption,
  onAddOptionToQueue,
  onCreateNewPoll,
  onEndPoll
}: WatchNextVotingWidgetProps) {
  const [showAddModal, setShowAddModal] = useState(false);
  const [showCreatePollModal, setShowCreatePollModal] = useState(false);
  const [widgetError, setWidgetError] = useState<string | null>(null);

  // Nominate state
  const [newTitle, setNewTitle] = useState('');
  const [newVideoUrl, setNewVideoUrl] = useState('');
  const [newCategory, setNewCategory] = useState('Movie');

  // Create Poll state
  const [pollQuestion, setPollQuestion] = useState('What should we watch next?');
  const [pollOptions, setPollOptions] = useState<Array<{ title: string; category: string; videoUrl: string }>>([
    { title: '', category: 'Movie', videoUrl: '' },
    { title: '', category: 'Show', videoUrl: '' }
  ]);

  const isClosed = currentVote.status === 'ended';

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    try {
      setWidgetError(null);
      await onAddCandidateOption(newTitle.trim(), newCategory, newVideoUrl.trim() || undefined);
      setNewTitle('');
      setNewVideoUrl('');
      setShowAddModal(false);
    } catch (err: any) {
      setWidgetError(err?.message || 'Could not add nomination.');
    }
  };

  const handleCreatePollSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateNewPoll) return;
    try {
      setWidgetError(null);
      await onCreateNewPoll(pollQuestion, pollOptions);
      setShowCreatePollModal(false);
    } catch (err: any) {
      setWidgetError(err?.message || 'Failed to create new poll.');
    }
  };

  const handleEndPollClick = async () => {
    if (!onEndPoll) return;
    try {
      setWidgetError(null);
      await onEndPoll();
    } catch (err: any) {
      setWidgetError(err?.message || 'Failed to end poll.');
    }
  };

  const winningOption = currentVote.options && currentVote.options.length > 0 
    ? currentVote.options.reduce((max, opt) => (opt.votes > max.votes ? opt : max), currentVote.options[0])
    : null;

  return (
    <div className="bg-[#0f111a]/90 backdrop-blur-xl border border-white/10 rounded-2xl p-5 text-white space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-white/10 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-lg bg-[#f26419]/20 text-[#f26419] border border-[#f26419]/30">
            <Vote className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-bold text-sm flex items-center gap-2">
              Watch Next Group Voting
              {isClosed ? (
                <span className="px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 text-[10px] uppercase font-semibold">Ended</span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] uppercase font-semibold">Live</span>
              )}
            </h3>
            <p className="text-[11px] text-gray-400">{currentVote.question || 'What video should we play next in this room?'}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isClosed && (
            <button 
              onClick={() => setShowAddModal(prev => !prev)}
              className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-all text-xs flex items-center gap-1 font-medium"
              title="Nominate Video"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nominate</span>
            </button>
          )}

          {isHost && (
            <>
              {!isClosed && onEndPoll && (
                <button
                  onClick={handleEndPollClick}
                  className="px-2.5 py-1.5 rounded-lg bg-red-950/40 hover:bg-red-900/60 border border-red-500/30 text-red-300 hover:text-white transition-all text-xs flex items-center gap-1 font-medium"
                  title="Close Poll"
                >
                  <StopCircle className="w-3.5 h-3.5" />
                  <span>Close Poll</span>
                </button>
              )}

              {onCreateNewPoll && (
                <button
                  onClick={() => setShowCreatePollModal(prev => !prev)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#f26419] hover:bg-orange-500 text-white font-medium text-xs transition-all flex items-center gap-1 shadow-md"
                  title="Create New Poll"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Poll</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Error Notice */}
      {widgetError && (
        <div className="bg-red-950/80 border border-red-500/30 text-xs text-red-200 px-3 py-2 rounded-xl flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0" />
            <span>{widgetError}</span>
          </div>
          <button onClick={() => setWidgetError(null)} className="text-red-400 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Host Create New Poll Modal */}
      {showCreatePollModal && (
        <form onSubmit={handleCreatePollSubmit} className="bg-black/60 border border-[#f26419]/40 rounded-xl p-4 space-y-3 animate-fadeIn">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-[#f26419] uppercase tracking-wider">Host: Create New Group Poll</h4>
            <button type="button" onClick={() => setShowCreatePollModal(false)} className="text-gray-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] text-gray-400">Poll Question</label>
            <input 
              type="text"
              required
              maxLength={200}
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              placeholder="e.g. Which movie should we stream for Movie Night?"
              className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#f26419]"
            />
          </div>

          <div className="space-y-2">
            <label className="text-[11px] text-gray-400 block">Poll Options (2 to 6 options)</label>
            {pollOptions.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input 
                  type="text"
                  required
                  maxLength={100}
                  value={opt.title}
                  onChange={(e) => {
                    const updated = [...pollOptions];
                    updated[idx].title = e.target.value;
                    setPollOptions(updated);
                  }}
                  placeholder={`Option ${idx + 1} title...`}
                  className="flex-grow bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#f26419]"
                />
                <select
                  value={opt.category}
                  onChange={(e) => {
                    const updated = [...pollOptions];
                    updated[idx].category = e.target.value;
                    setPollOptions(updated);
                  }}
                  className="bg-black/40 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-gray-300 focus:outline-none"
                >
                  <option value="Movie">Movie</option>
                  <option value="Show">Show</option>
                  <option value="Music">Music</option>
                  <option value="Game Stream">Game Stream</option>
                </select>
                {pollOptions.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setPollOptions(pollOptions.filter((_, i) => i !== idx))}
                    className="p-1 text-red-400 hover:text-red-300"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}

            {pollOptions.length < 6 && (
              <button
                type="button"
                onClick={() => setPollOptions([...pollOptions, { title: '', category: 'Movie', videoUrl: '' }])}
                className="text-xs text-[#f26419] hover:underline flex items-center gap-1 font-medium pt-1"
              >
                <Plus className="w-3 h-3" />
                <span>Add another option</span>
              </button>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => setShowCreatePollModal(false)}
              className="px-3 py-1.5 text-xs text-gray-400 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3.5 py-1.5 bg-[#f26419] hover:bg-orange-500 text-white font-semibold text-xs rounded-lg shadow-md"
            >
              Start Poll
            </button>
          </div>
        </form>
      )}

      {/* Nominate modal inline */}
      {showAddModal && !isClosed && (
        <form onSubmit={handleAddSubmit} className="bg-white/5 border border-white/10 rounded-xl p-3 space-y-2.5 animate-fadeIn">
          <label className="text-xs font-semibold text-gray-300 block">Nominate a Video for Group Vote</label>
          <input 
            type="text"
            required
            maxLength={100}
            value={newTitle ?? ''}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Video title or movie name..."
            className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#f26419]"
          />
          <input 
            type="text"
            value={newVideoUrl ?? ''}
            onChange={(e) => setNewVideoUrl(e.target.value)}
            placeholder="Optional video URL (YouTube, MP4, Twitch)..."
            className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#f26419]"
          />
          <div className="flex items-center justify-between gap-2">
            <select 
              value={newCategory} 
              onChange={(e) => setNewCategory(e.target.value)}
              className="bg-black/40 border border-white/10 rounded-lg px-2 py-1 text-xs text-gray-300 focus:outline-none"
            >
              <option value="Movie">Movie</option>
              <option value="Show">Show</option>
              <option value="Music">Music</option>
              <option value="Game Stream">Game Stream</option>
            </select>
            <div className="flex items-center gap-2">
              <button 
                type="button" 
                onClick={() => setShowAddModal(false)}
                className="px-2.5 py-1 text-xs text-gray-400 hover:text-white"
              >
                Cancel
              </button>
              <button 
                type="submit"
                className="px-3 py-1 bg-[#f26419] hover:bg-[#d85310] text-white text-xs font-semibold rounded-lg shadow-sm"
              >
                Add Option
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Poll Options */}
      <div className="space-y-3">
        {(!currentVote.options || currentVote.options.length === 0) ? (
          <div className="text-center py-6 text-xs text-gray-500 border border-dashed border-white/10 rounded-xl">
            No voting options yet. Click Nominate to add the first candidate!
          </div>
        ) : (
          currentVote.options.map((opt) => {
            const isVoted = currentVote.userVotedOptionId === opt.id;
            const percentage = currentVote.totalVotes > 0 ? Math.round((opt.votes / currentVote.totalVotes) * 100) : 0;
            const isLeading = winningOption?.id === opt.id && opt.votes > 0;

            return (
              <div 
                key={opt.id} 
                className={`relative overflow-hidden rounded-xl border p-3 transition-all ${
                  isVoted 
                    ? 'border-[#f26419] bg-[#f26419]/10' 
                    : 'border-white/10 bg-white/5 hover:border-white/20'
                }`}
              >
                {/* Background Progress Fill */}
                <div 
                  className="absolute left-0 top-0 bottom-0 bg-[#f26419]/15 transition-all duration-500 pointer-events-none"
                  style={{ width: `${percentage}%` }}
                />

                <div className="relative z-10 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {opt.thumbnail && (
                      <PrivateThumbnail src={opt.thumbnail} alt={opt.title} className="w-12 h-10 rounded-lg object-cover flex-shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-xs text-white truncate">{opt.title}</span>
                        {isLeading && (
                          <span className="flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 flex-shrink-0">
                            <Trophy className="w-3 h-3 text-amber-400" /> {isClosed ? 'Winner' : 'Leading'}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-gray-400 mt-0.5 flex-wrap">
                        <span className="text-[#f26419] font-medium">{opt.category}</span>
                        <span>•</span>
                        <span>{opt.duration}</span>
                        <span>•</span>
                        <span className="font-semibold text-white">{percentage}% ({opt.votes} votes)</span>
                      </div>
                      {opt.voters && opt.voters.length > 0 && (
                        <div className="flex items-center gap-1 text-[10px] text-gray-400 mt-1">
                          <Users className="w-2.5 h-2.5 text-gray-500" />
                          <span className="truncate">{opt.voters.join(', ')}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                      onClick={() => onCastVote(opt.id)}
                      disabled={isClosed}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                        isVoted 
                          ? 'bg-[#f26419] text-white shadow-md' 
                          : isClosed
                            ? 'bg-white/5 text-gray-500 cursor-not-allowed'
                            : 'bg-white/10 hover:bg-white/20 text-gray-200'
                      }`}
                    >
                      {isVoted ? 'Voted ✓' : isClosed ? 'Closed' : 'Vote'}
                    </button>
                    {onAddOptionToQueue && (
                      <button
                        onClick={() => onAddOptionToQueue(opt)}
                        className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-gray-300 hover:text-white transition-all"
                        title="Add to Playback Queue"
                      >
                        <ListPlus className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {isLeading && isHost && (
                      <button 
                        onClick={() => onSelectOptionToPlay(opt)}
                        className="p-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/30"
                        title="Play Winner in Room Now"
                      >
                        <Play className="w-3.5 h-3.5 fill-emerald-400" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer Info */}
      <div className="flex items-center justify-between text-[11px] text-gray-400 pt-2 border-t border-white/5">
        <div className="flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-[#f26419]" />
          <span>Real-time multiplayer poll</span>
        </div>
        <span>Total Votes: {currentVote.totalVotes || 0}</span>
      </div>
    </div>
  );
}

