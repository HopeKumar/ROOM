import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, Heart, MessageSquare, Download, Share2, Tag, Camera, MapPin, 
  Send, Sparkles, ZoomIn, ZoomOut, ChevronLeft, ChevronRight, Image as ImageIcon, Plus
} from 'lucide-react';
import { SharedMemory } from '../types';
import { useAuth } from '../contexts/AuthContext';

interface PhotoLightboxModalProps {
  memory: SharedMemory | null;
  memoriesList: SharedMemory[];
  onClose: () => void;
  onSelectMemory: (memory: SharedMemory) => void;
  onAddMemory?: (newMem: SharedMemory) => void;
}

export default function PhotoLightboxModal({ 
  memory, 
  memoriesList, 
  onClose, 
  onSelectMemory,
  onAddMemory 
}: PhotoLightboxModalProps) {
  if (!memory) return null;

  const { currentUser, userProfile } = useAuth();
  const [likesCount, setLikesCount] = useState(typeof memory.likesCount === 'number' ? memory.likesCount : 0);
  const [hasLiked, setHasLiked] = useState(false);
  const [comments, setComments] = useState(memory.comments || []);
  const [newCommentText, setNewCommentText] = useState('');
  const [zoomLevel, setZoomLevel] = useState(1);
  const [showRecapCard, setShowRecapCard] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const currentIndex = memory?.id && Array.isArray(memoriesList) 
    ? memoriesList.findIndex(m => m && m.id === memory.id) 
    : -1;

  const handlePrev = () => {
    if (currentIndex > 0) {
      onSelectMemory(memoriesList[currentIndex - 1]);
      setZoomLevel(1);
    }
  };

  const handleNext = () => {
    if (currentIndex < memoriesList.length - 1) {
      onSelectMemory(memoriesList[currentIndex + 1]);
      setZoomLevel(1);
    }
  };

  const handleToggleLike = () => {
    if (hasLiked) {
      setLikesCount(prev => prev - 1);
      setHasLiked(false);
    } else {
      setLikesCount(prev => prev + 1);
      setHasLiked(true);
    }
  };

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCommentText.trim()) return;
    const authorName = userProfile?.displayName || currentUser?.displayName || 'You';
    const authorAvatar = userProfile?.photoURL || currentUser?.photoURL || '';
    const comment = {
      id: `c-${Date.now()}`,
      author: authorName,
      avatar: authorAvatar,
      text: newCommentText.trim(),
      timestamp: 'Just now'
    };
    setComments(prev => [...prev, comment]);
    setNewCommentText('');
  };

  const handleDownloadCard = () => {
    // Create a simulated recap canvas card download
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 630;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // Dark gradient background
      const grad = ctx.createLinearGradient(0, 0, 1200, 630);
      grad.addColorStop(0, '#0d0f17');
      grad.addColorStop(1, '#1b1e2e');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1200, 630);

      ctx.fillStyle = '#f26419';
      ctx.font = 'bold 36px sans-serif';
      ctx.fillText('ROOM • Event Memory Recap', 80, 90);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 52px sans-serif';
      ctx.fillText(memory.title, 80, 170);

      ctx.fillStyle = '#9ca3af';
      ctx.font = '28px sans-serif';
      ctx.fillText(`${memory.roomName} • ${memory.date}`, 80, 220);

      if (memory.location) {
        ctx.fillText(`📍 ${memory.location}`, 80, 270);
      }

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText('Captured with friends on ROOM Live Cinema', 80, 540);

      const link = document.createElement('a');
      link.download = `${memory.title.toLowerCase().replace(/\s+/g, '-')}-recap.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onAddMemory) {
      setIsUploading(true);
      const reader = new FileReader();
      reader.onload = (event) => {
        const result = event.target?.result as string;
        const newMemory: SharedMemory = {
          id: `mem-${Date.now()}`,
          imageUrl: result,
          title: file.name.replace(/\.[^/.]+$/, "") || 'New Memory Snapshot',
          date: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
          roomName: memory.roomName || undefined,
          location: memory.location || undefined,
          cameraDetails: memory.cameraDetails || undefined,
          tags: ['Upload', 'Snapshot'],
          likesCount: 0,
          comments: []
        };
        onAddMemory(newMemory);
        onSelectMemory(newMemory);
        setIsUploading(false);
      };
      reader.readAsDataURL(file);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-xl p-4 lg:p-8 overflow-hidden">
        
        {/* Top Control Bar */}
        <div className="absolute top-0 left-0 right-0 z-20 px-6 py-4 flex items-center justify-between border-b border-white/10 bg-black/40 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <span className="px-3 py-1 rounded-full bg-[#f26419]/20 text-[#f26419] border border-[#f26419]/30 text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> Apple Photos Lightbox
            </span>
            <span className="text-sm text-gray-400">
              {currentIndex + 1} of {memoriesList.length}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {/* Upload image button */}
            <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium flex items-center gap-2 transition-all">
              <Plus className="w-4 h-4 text-[#f26419]" />
              <span>Upload Photo</span>
              <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
            </label>

            {/* Zoom Controls */}
            <div className="flex items-center bg-white/5 rounded-lg border border-white/10 p-1">
              <button 
                onClick={() => setZoomLevel(prev => Math.max(0.8, prev - 0.2))}
                className="p-1.5 hover:bg-white/10 rounded text-gray-300 hover:text-white"
                title="Zoom Out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs px-2 text-gray-400 font-mono">{Math.round(zoomLevel * 100)}%</span>
              <button 
                onClick={() => setZoomLevel(prev => Math.min(2.5, prev + 0.2))}
                className="p-1.5 hover:bg-white/10 rounded text-gray-300 hover:text-white"
                title="Zoom In"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>

            {/* Download Recap Card Button */}
            <button 
              onClick={handleDownloadCard}
              className="px-3.5 py-1.5 rounded-lg bg-[#f26419] hover:bg-[#d85310] text-white text-xs font-semibold flex items-center gap-2 transition-all shadow-lg shadow-[#f26419]/20"
            >
              <Download className="w-4 h-4" />
              <span>Event Recap Card</span>
            </button>

            {/* Close Lightbox */}
            <button 
              onClick={onClose}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-all ml-2"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Previous & Next Navigation Buttons */}
        {currentIndex > 0 && (
          <button 
            onClick={handlePrev}
            className="absolute left-6 top-1/2 -translate-y-1/2 z-20 p-3 rounded-full bg-black/60 hover:bg-white/20 text-white border border-white/10 backdrop-blur-md transition-all"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}
        {currentIndex < memoriesList.length - 1 && (
          <button 
            onClick={handleNext}
            className="absolute right-6 top-1/2 -translate-y-1/2 z-20 p-3 rounded-full bg-black/60 hover:bg-white/20 text-white border border-white/10 backdrop-blur-md transition-all"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        )}

        {/* Lightbox Content Layout */}
        <div className="w-full h-full pt-16 flex flex-col lg:flex-row gap-6 max-w-7xl mx-auto overflow-hidden">
          
          {/* Main Photo Display Stage */}
          <div className="flex-1 flex items-center justify-center relative overflow-hidden bg-black/40 rounded-2xl border border-white/5 p-4 group">
            <motion.img 
              key={memory.id}
              src={memory.imageUrl} 
              alt={memory.title}
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: zoomLevel, opacity: 1 }}
              transition={{ type: "spring", stiffness: 200, damping: 20 }}
              className="max-h-[80vh] w-auto max-w-full object-contain rounded-xl shadow-2xl transition-transform duration-200"
            />

            {/* Bottom Floating Info Badge */}
            <div className="absolute bottom-6 left-6 right-6 p-4 rounded-xl bg-black/70 backdrop-blur-md border border-white/10 flex items-center justify-between text-white opacity-0 group-hover:opacity-100 transition-opacity">
              <div>
                <h3 className="font-semibold text-lg">{memory.title}</h3>
                <p className="text-xs text-gray-400">{memory.roomName} • {memory.date}</p>
              </div>
              <div className="flex items-center gap-2">
                <button 
                  onClick={handleToggleLike}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all ${
                    hasLiked ? 'bg-red-500/20 text-red-400 border-red-500/30' : 'bg-white/10 hover:bg-white/20 text-white border-white/10'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${hasLiked ? 'fill-red-400' : ''}`} />
                  <span>{likesCount}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Sidebar: Details, Metadata & Threaded Comments */}
          <div className="w-full lg:w-96 flex flex-col bg-[#0f111a]/90 backdrop-blur-xl rounded-2xl border border-white/10 p-6 overflow-y-auto">
            
            {/* Header info */}
            <div className="border-b border-white/10 pb-4 mb-4">
              <h2 className="text-xl font-bold text-white mb-1">{memory.title}</h2>
              <div className="flex items-center gap-2 text-xs text-gray-400">
                <span className="px-2 py-0.5 rounded bg-white/10 text-white">{memory.roomName}</span>
                <span>•</span>
                <span>{memory.date}</span>
              </div>
            </div>

            {/* Metadata Badges */}
            <div className="space-y-3 mb-6 bg-white/5 rounded-xl p-3 border border-white/5 text-xs text-gray-300">
              {memory.location && (
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#f26419]" />
                  <span>{memory.location}</span>
                </div>
              )}
              {memory.cameraDetails && (
                <div className="flex items-center gap-2">
                  <Camera className="w-4 h-4 text-blue-400" />
                  <span>{memory.cameraDetails}</span>
                </div>
              )}
              {memory.tags && memory.tags.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap pt-1">
                  <Tag className="w-3.5 h-3.5 text-purple-400" />
                  {memory.tags.map((tag, i) => (
                    <span key={i} className="px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-300 border border-purple-500/20 text-[10px]">
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Comments Header */}
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <MessageSquare className="w-4 h-4 text-[#f26419]" />
                <span>Threaded Comments ({comments.length})</span>
              </div>
            </div>

            {/* Comments List */}
            <div className="flex-1 space-y-3 overflow-y-auto max-h-[300px] pr-1 mb-4">
              {comments.length === 0 ? (
                <div className="text-center py-8 text-xs text-gray-500">
                  No comments yet. Be the first friend to leave a note!
                </div>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="bg-white/5 rounded-xl p-3 border border-white/5 text-xs">
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="flex items-center gap-2">
                        <img src={c.avatar} alt={c.author} className="w-5 h-5 rounded-full object-cover" />
                        <span className="font-semibold text-white">{c.author}</span>
                      </div>
                      <span className="text-[10px] text-gray-400">{c.timestamp}</span>
                    </div>
                    <p className="text-gray-300 pl-7">{c.text}</p>
                  </div>
                ))
              )}
            </div>

            {/* Add Comment Form */}
            <form onSubmit={handleAddComment} className="mt-auto flex items-center gap-2 pt-3 border-t border-white/10">
              <input 
                type="text" 
                value={newCommentText}
                onChange={(e) => setNewCommentText(e.target.value)}
                placeholder="Leave a comment..."
                className="flex-1 bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#f26419]"
              />
              <button 
                type="submit"
                disabled={!newCommentText.trim()}
                className="p-2 rounded-xl bg-[#f26419] hover:bg-[#d85310] disabled:opacity-40 text-white transition-all"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>

          </div>

        </div>

      </div>
    </AnimatePresence>
  );
}
