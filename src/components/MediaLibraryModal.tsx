import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Video, Upload, Search, Filter, Trash2, Edit2, Play, Plus, Check, 
  AlertCircle, X, Film, Music, FileVideo, HardDrive, ArrowUpDown, Loader2, RefreshCw
} from 'lucide-react';
import { UserMediaMetadata, MediaItem, UploadProgressState } from '../types';
import { 
  subscribeToUserMedia, 
  uploadUserMediaWithProgress, 
  deleteUserMediaFromLibrary, 
  updateUserMediaMetadata,
  triggerMediaProcessing,
  MAX_MEDIA_FILE_SIZE_BYTES
} from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { PrivateThumbnail } from './PrivateThumbnail';

interface MediaLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectMedia?: (media: MediaItem) => void;
  onAddToQueue?: (media: MediaItem) => void;
  onAddToWatchlist?: (media: MediaItem) => void;
}

export default function MediaLibraryModal({
  isOpen,
  onClose,
  onSelectMedia,
  onAddToQueue,
  onAddToWatchlist
}: MediaLibraryModalProps) {
  const { currentUser, userProfile } = useAuth();
  const [mediaItems, setMediaItems] = useState<UserMediaMetadata[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Upload State
  const [isDragOver, setIsDragOver] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [customTitle, setCustomTitle] = useState('');
  const [customDescription, setCustomDescription] = useState('');
  const [activeUpload, setActiveUpload] = useState<UploadProgressState | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Search, Filter & Sort State
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ready' | 'processing' | 'uploading' | 'failed'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'video' | 'audio'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'name' | 'size'>('newest');

  // Edit / Rename State
  const [editingMedia, setEditingMedia] = useState<UserMediaMetadata | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Delete Confirmation State
  const [deletingMedia, setDeletingMedia] = useState<UserMediaMetadata | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Subscribe to Firestore media collection
  useEffect(() => {
    if (!currentUser || !isOpen) {
      setMediaItems([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const unsub = subscribeToUserMedia(
      currentUser.uid,
      (items) => {
        setMediaItems(items);
        setIsLoading(false);
      },
      (err) => {
        console.error('Error fetching user media library:', err);
        setErrorMessage('Could not load media library. Please check permissions.');
        setIsLoading(false);
      }
    );

    return () => unsub();
  }, [currentUser, isOpen]);

  if (!isOpen) return null;

  // Format Helpers
  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  const formatDate = (dateObj: any): string => {
    if (!dateObj) return 'Recently';
    let d = new Date();
    if (dateObj.seconds) d = new Date(dateObj.seconds * 1000);
    else if (dateObj instanceof Date) d = dateObj;
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  };

  // Convert UserMediaMetadata to ROOM MediaItem
  const toMediaItem = (item: UserMediaMetadata): MediaItem => {
    const isHls = item.streaming?.protocol === 'hls' || Boolean(item.streaming?.manifestUrl) || item.status === 'ready';
    const gatewayVideoUrl = item.streaming?.manifestUrl || `/api/media/hls/${item.id}/master.m3u8`;
    const gatewayThumbnailUrl = `/api/media/thumbnail/${item.id}`;

    return {
      id: item.id,
      title: item.title,
      category: item.mediaType === 'audio' ? 'Music' : 'Movie',
      duration: item.durationSeconds ? `${Math.floor(item.durationSeconds / 60)}:${String(Math.floor(item.durationSeconds % 60)).padStart(2, '0')}` : 'Uploaded',
      thumbnail: gatewayThumbnailUrl,
      videoUrl: gatewayVideoUrl,
      description: item.description || `Uploaded file (${formatBytes(item.sizeBytes)})`,
      sourceType: 'uploaded',
      addedBy: userProfile?.displayName || currentUser?.displayName || 'User',
      addedByUid: currentUser?.uid,
      storagePath: item.storagePath,
      manifestUrl: isHls ? gatewayVideoUrl : undefined,
      streamingProtocol: isHls ? 'hls' : 'direct',
      availableQualities: item.streaming?.availableQualities || [],
      processingStatus: item.status
    };
  };

  // Upload Handlers
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setSelectedFile(file);
      setCustomTitle(file.name.replace(/\.[^/.]+$/, ''));
      setErrorMessage(null);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      setSelectedFile(file);
      setCustomTitle(file.name.replace(/\.[^/.]+$/, ''));
      setErrorMessage(null);
    }
  };

  const startUpload = async () => {
    if (!currentUser) {
      setErrorMessage('You must be signed in to upload media.');
      return;
    }
    if (!selectedFile) return;

    setErrorMessage(null);
    setIsUploading(true);

    try {
      const { uploadTask, promise } = uploadUserMediaWithProgress(
        currentUser,
        selectedFile,
        customTitle,
        customDescription,
        (progressState) => {
          setActiveUpload(progressState);
        }
      );

      await promise;
      // Reset form on success
      setSelectedFile(null);
      setCustomTitle('');
      setCustomDescription('');
      setIsUploading(false);
      setTimeout(() => setActiveUpload(null), 3000);
    } catch (err: any) {
      console.error('Upload failed:', err);
      setErrorMessage(err.message || 'Upload failed. Please try again.');
      setIsUploading(false);
    }
  };

  const handleCancelUpload = () => {
    if (activeUpload?.cancelFn) {
      activeUpload.cancelFn();
    }
    setIsUploading(false);
  };

  const handleRetryUpload = () => {
    if (selectedFile) {
      startUpload();
    }
  };

  // Edit / Rename Handler
  const handleSaveEdit = async () => {
    if (!currentUser || !editingMedia) return;
    setIsSavingEdit(true);
    try {
      await updateUserMediaMetadata(currentUser, editingMedia.id, {
        title: editTitle.trim() || editingMedia.title,
        description: editDescription.trim()
      });
      setEditingMedia(null);
    } catch (err: any) {
      console.error('Error updating metadata:', err);
      alert('Could not update metadata: ' + (err.message || 'Permission denied'));
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Delete Handler
  const handleConfirmDelete = async () => {
    if (!currentUser || !deletingMedia) return;
    setIsDeleting(true);
    try {
      await deleteUserMediaFromLibrary(currentUser, deletingMedia);
      setDeletingMedia(null);
    } catch (err: any) {
      console.error('Error deleting media:', err);
      alert('Could not delete media: ' + (err.message || 'Permission denied'));
    } finally {
      setIsDeleting(false);
    }
  };

  // Filter & Sort Logic
  const filteredItems = mediaItems
    .filter((item) => {
      // Search
      const matchesSearch = 
        item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.fileName.toLowerCase().includes(searchQuery.toLowerCase());
      // Status
      const matchesStatus = statusFilter === 'all' || item.status === statusFilter;
      // Type
      const matchesType = typeFilter === 'all' || item.mediaType === typeFilter;
      return matchesSearch && matchesStatus && matchesType;
    })
    .sort((a, b) => {
      if (sortBy === 'newest') return (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0);
      if (sortBy === 'oldest') return (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0);
      if (sortBy === 'name') return a.title.localeCompare(b.title);
      if (sortBy === 'size') return b.sizeBytes - a.sizeBytes;
      return 0;
    });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 sm:p-6 overflow-y-auto">
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        className="w-full max-w-5xl bg-[#0d0f17] border border-white/10 rounded-2xl shadow-2xl text-white flex flex-col max-h-[90vh] overflow-hidden"
      >
        {/* Top Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-white/[0.02]">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-[#f26419]/20 text-[#f26419] border border-[#f26419]/30">
              <Video className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold flex items-center gap-2">
                Media Library & Uploads
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-white/10 text-gray-300">
                  {mediaItems.length} items
                </span>
              </h2>
              <p className="text-xs text-gray-400">Upload, manage, and stream personal media files directly in your ROOM</p>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="p-2 rounded-xl hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Main Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">

          {/* Error Alert */}
          {errorMessage && (
            <div className="flex items-center justify-between p-3.5 bg-red-500/10 border border-red-500/30 rounded-xl text-xs text-red-300">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0" />
                <span>{errorMessage}</span>
              </div>
              <button onClick={() => setErrorMessage(null)} className="p-1 hover:bg-white/10 rounded-lg">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Upload Dropzone & Form */}
          <div className="bg-white/[0.02] border border-white/10 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-gray-300 flex items-center gap-2">
                <Upload className="w-4 h-4 text-[#f26419]" />
                Upload New Media File
              </h3>
              <span className="text-[11px] text-gray-400">
                Max file size: 500 MB (MP4, WebM, QuickTime, MP3, WAV)
              </span>
            </div>

            {!selectedFile ? (
              <div
                onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-2 ${
                  isDragOver 
                    ? 'border-[#f26419] bg-[#f26419]/10' 
                    : 'border-white/15 bg-white/[0.01] hover:border-white/30 hover:bg-white/[0.03]'
                }`}
              >
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  onChange={handleFileChange}
                  accept="video/mp4,video/webm,video/ogg,video/quicktime,video/x-m4v,audio/mp3,audio/mpeg,audio/wav,audio/aac"
                  className="hidden" 
                />
                <div className="p-3 rounded-full bg-white/5 border border-white/10 text-gray-300">
                  <Upload className="w-6 h-6 text-[#f26419]" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-white">
                    Drag and drop your media file here, or <span className="text-[#f26419] underline">browse</span>
                  </p>
                  <p className="text-[11px] text-gray-400 mt-1">
                    Supports high quality MP4, WebM, MOV, and MP3 audio files
                  </p>
                </div>
              </div>
            ) : (
              <div className="bg-white/5 border border-white/10 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <FileVideo className="w-5 h-5 text-[#f26419]" />
                    <div>
                      <p className="text-xs font-semibold text-white">{selectedFile.name}</p>
                      <p className="text-[11px] text-gray-400">{formatBytes(selectedFile.size)}</p>
                    </div>
                  </div>
                  <button 
                    disabled={isUploading}
                    onClick={() => setSelectedFile(null)} 
                    className="p-1 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white text-xs"
                  >
                    Change file
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="text-[11px] font-semibold text-gray-300 block mb-1">Title</label>
                    <input 
                      type="text"
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      placeholder="Title for Room stream"
                      disabled={isUploading}
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#f26419]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-gray-300 block mb-1">Description (Optional)</label>
                    <input 
                      type="text"
                      value={customDescription}
                      onChange={(e) => setCustomDescription(e.target.value)}
                      placeholder="Notes or episode details"
                      disabled={isUploading}
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#f26419]"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSelectedFile(null)}
                    disabled={isUploading}
                    className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-gray-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={startUpload}
                    disabled={isUploading}
                    className="px-5 py-2 rounded-xl bg-[#f26419] hover:bg-[#d85310] text-xs font-semibold text-white flex items-center gap-2 shadow-lg shadow-[#f26419]/20"
                  >
                    {isUploading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" /> Uploading...
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4" /> Start Upload
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Active Upload Progress Bar */}
            {activeUpload && (
              <div className="bg-[#f26419]/10 border border-[#f26419]/30 rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    {activeUpload.status === 'uploading' || activeUpload.status === 'finalizing' ? (
                      <Loader2 className="w-4 h-4 text-[#f26419] animate-spin" />
                    ) : activeUpload.status === 'complete' ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-red-400" />
                    )}
                    <span className="font-semibold text-white">{activeUpload.fileName}</span>
                    <span className="text-gray-400 capitalize">({activeUpload.status})</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-gray-300">
                      {formatBytes(activeUpload.bytesTransferred)} / {formatBytes(activeUpload.totalBytes)} ({activeUpload.percentage}%)
                    </span>
                    {(activeUpload.status === 'uploading' || activeUpload.status === 'preparing') && (
                      <button 
                        onClick={handleCancelUpload}
                        className="px-2 py-0.5 rounded bg-red-500/20 hover:bg-red-500/30 text-red-300 text-[11px]"
                      >
                        Cancel
                      </button>
                    )}
                    {(activeUpload.status === 'failed' || activeUpload.status === 'cancelled') && (
                      <button 
                        onClick={handleRetryUpload}
                        className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white text-[11px] flex items-center gap-1"
                      >
                        <RefreshCw className="w-3 h-3" /> Retry
                      </button>
                    )}
                  </div>
                </div>

                <div className="w-full bg-white/10 h-2 rounded-full overflow-hidden">
                  <motion.div 
                    initial={{ width: 0 }}
                    animate={{ width: `${activeUpload.percentage}%` }}
                    className={`h-full transition-all duration-300 ${
                      activeUpload.status === 'complete' 
                        ? 'bg-emerald-500' 
                        : activeUpload.status === 'failed' 
                        ? 'bg-red-500' 
                        : 'bg-[#f26419]'
                    }`}
                  />
                </div>

                {activeUpload.errorMessage && (
                  <p className="text-[11px] text-red-300 pt-0.5">{activeUpload.errorMessage}</p>
                )}
              </div>
            )}
          </div>

          {/* Search, Filter & Sort Toolbar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white/[0.02] border border-white/10 rounded-xl p-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5 pointer-events-none" />
              <input 
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search media by title or filename..."
                className="w-full bg-white/5 border border-white/10 rounded-lg pl-9 pr-3 py-1.5 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#f26419]"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Type Filter */}
              <div className="flex items-center bg-white/5 border border-white/10 rounded-lg p-0.5">
                {(['all', 'video', 'audio'] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setTypeFilter(t)}
                    className={`px-2.5 py-1 rounded-md text-[11px] capitalize transition-all ${
                      typeFilter === t ? 'bg-[#f26419] text-white font-semibold' : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              {/* Status Filter */}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-gray-300 focus:outline-none focus:border-[#f26419]"
              >
                <option value="all" className="bg-[#0d0f17]">All Statuses</option>
                <option value="ready" className="bg-[#0d0f17]">Ready</option>
                <option value="processing" className="bg-[#0d0f17]">Processing (Transcoding)</option>
                <option value="uploading" className="bg-[#0d0f17]">Uploading</option>
                <option value="failed" className="bg-[#0d0f17]">Failed</option>
              </select>

              {/* Sort selector */}
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-gray-300 focus:outline-none focus:border-[#f26419]"
              >
                <option value="newest" className="bg-[#0d0f17]">Sort: Newest</option>
                <option value="oldest" className="bg-[#0d0f17]">Sort: Oldest</option>
                <option value="name" className="bg-[#0d0f17]">Sort: Name</option>
                <option value="size" className="bg-[#0d0f17]">Sort: Size</option>
              </select>
            </div>
          </div>

          {/* Media Items Grid */}
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-16 text-gray-400 space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-[#f26419]" />
              <p className="text-xs font-semibold">Loading media library...</p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 bg-white/[0.01] border border-dashed border-white/10 rounded-2xl text-center p-6 space-y-3">
              <Film className="w-10 h-10 text-gray-600" />
              <div>
                <h4 className="text-sm font-bold text-white">No media files found</h4>
                <p className="text-xs text-gray-400 max-w-sm mt-1">
                  {searchQuery || statusFilter !== 'all' || typeFilter !== 'all'
                    ? 'No media matches your current search or filter criteria.'
                    : 'Upload your first MP4 video or audio file to start watching together in ROOM!'}
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {filteredItems.map((item) => {
                const mediaItem = toMediaItem(item);
                const isReady = item.status === 'ready';

                return (
                  <motion.div
                    key={item.id}
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="group bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 rounded-xl overflow-hidden shadow-lg transition-all flex flex-col"
                  >
                    {/* Thumbnail / Poster */}
                    <div className="relative aspect-video bg-black/40 overflow-hidden flex items-center justify-center">
                      <PrivateThumbnail
                        src={item.thumbnailUrl || (item.status === 'ready' ? `/api/media/thumbnail/${item.id}` : undefined)}
                        alt={item.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        placeholderNode={
                          <div className="flex flex-col items-center justify-center gap-1.5 text-gray-500">
                            {item.mediaType === 'audio' ? (
                              <Music className="w-8 h-8 text-[#f26419]/70" />
                            ) : (
                              <FileVideo className="w-8 h-8 text-gray-400" />
                            )}
                            <span className="text-[10px] uppercase font-mono tracking-wider">{item.mediaType}</span>
                          </div>
                        }
                      />

                      {/* Status Overlay Badge */}
                      <div className="absolute top-2 left-2 flex flex-col gap-1 items-start">
                        {item.status === 'ready' ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/80 text-white backdrop-blur-md flex items-center gap-1">
                            READY {item.streaming?.protocol === 'hls' && <span className="text-[9px] bg-black/40 px-1 rounded font-mono text-emerald-200">HLS</span>}
                          </span>
                        ) : item.status === 'processing' ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-500/90 text-white backdrop-blur-md flex items-center gap-1 animate-pulse">
                            <Loader2 className="w-3 h-3 animate-spin" /> TRANSCODING HLS
                          </span>
                        ) : item.status === 'uploading' ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#f26419]/80 text-white backdrop-blur-md flex items-center gap-1">
                            <Loader2 className="w-3 h-3 animate-spin" /> UPLOADING
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-red-500/80 text-white backdrop-blur-md">
                            FAILED
                          </span>
                        )}
                      </div>

                      {/* Quick Play Hover Button */}
                      {isReady && onSelectMedia && (
                        <button
                          onClick={() => {
                            onSelectMedia(mediaItem);
                            onClose();
                          }}
                          className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 text-white font-semibold text-xs"
                        >
                          <div className="p-3 rounded-full bg-[#f26419] text-white shadow-xl hover:scale-110 transition-transform">
                            <Play className="w-5 h-5 fill-white" />
                          </div>
                        </button>
                      )}
                    </div>

                    {/* Content Details */}
                    <div className="p-3.5 flex-1 flex flex-col justify-between space-y-3">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-bold text-xs text-white line-clamp-1 group-hover:text-[#f26419] transition-colors">
                            {item.title}
                          </h4>
                          <button
                            onClick={() => {
                              setEditingMedia(item);
                              setEditTitle(item.title);
                              setEditDescription(item.description || '');
                            }}
                            className="p-1 hover:bg-white/10 rounded text-gray-400 hover:text-white"
                            title="Edit metadata"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="text-[11px] text-gray-400 line-clamp-1 mt-0.5">
                          {item.fileName}
                        </p>
                        <div className="flex items-center gap-2 text-[10px] text-gray-500 mt-2 flex-wrap">
                          <span>{formatBytes(item.sizeBytes)}</span>
                          <span>•</span>
                          <span>{formatDate(item.createdAt)}</span>
                          {item.streaming?.availableQualities && item.streaming.availableQualities.length > 0 && (
                            <>
                              <span>•</span>
                              <span className="text-[#f26419] font-mono">{item.streaming.availableQualities.join(' • ')}</span>
                            </>
                          )}
                        </div>
                        {item.processingError && (
                          <p className="text-[10px] text-red-400 mt-1 line-clamp-1">
                            {item.processingError}
                          </p>
                        )}
                      </div>

                      {/* Action Bar */}
                      <div className="pt-2 border-t border-white/5 flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1">
                          {isReady && onSelectMedia && (
                            <button
                              onClick={() => {
                                onSelectMedia(mediaItem);
                                onClose();
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-[#f26419]/20 hover:bg-[#f26419] text-[#f26419] hover:text-white text-[11px] font-semibold flex items-center gap-1 transition-all"
                              title="Stream now in room"
                            >
                              <Play className="w-3 h-3 fill-current" /> Play
                            </button>
                          )}
                          {!isReady && item.status === 'failed' && currentUser && (
                            <button
                              onClick={async () => {
                                try {
                                  await triggerMediaProcessing(currentUser, item.id, true);
                                } catch (err: any) {
                                  alert('Transcoding retry error: ' + err.message);
                                }
                              }}
                              className="px-2 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-[11px] font-semibold flex items-center gap-1 transition-all"
                              title="Retry video transcoding"
                            >
                              <RefreshCw className="w-3 h-3" /> Retry
                            </button>
                          )}
                          {isReady && onAddToQueue && (
                            <button
                              onClick={() => onAddToQueue(mediaItem)}
                              className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-gray-300 hover:text-white text-[11px] font-semibold flex items-center gap-1 transition-all"
                              title="Add to playback queue"
                            >
                              <Plus className="w-3 h-3" /> Queue
                            </button>
                          )}
                          {isReady && onAddToWatchlist && (
                            <button
                              onClick={() => onAddToWatchlist(mediaItem)}
                              className="px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-gray-300 hover:text-white text-[11px] font-semibold transition-all"
                              title="Add to watchlist"
                            >
                              + Watchlist
                            </button>
                          )}
                        </div>

                        <button
                          onClick={() => setDeletingMedia(item)}
                          className="p-1.5 rounded-lg hover:bg-red-500/20 text-gray-500 hover:text-red-400 transition-colors"
                          title="Delete from library"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}

        </div>

        {/* Edit Metadata Modal */}
        <AnimatePresence>
          {editingMedia && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="w-full max-w-md bg-[#0d0f17] border border-white/10 rounded-xl p-5 shadow-2xl space-y-4"
              >
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Edit2 className="w-4 h-4 text-[#f26419]" /> Edit Media Metadata
                </h3>
                <div>
                  <label className="text-xs font-semibold text-gray-300 block mb-1">Title</label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#f26419]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-300 block mb-1">Description</label>
                  <textarea
                    rows={3}
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#f26419]"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    onClick={() => setEditingMedia(null)}
                    className="px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-gray-300"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSaveEdit}
                    disabled={isSavingEdit}
                    className="px-4 py-1.5 rounded-lg bg-[#f26419] hover:bg-[#d85310] text-xs font-semibold text-white flex items-center gap-1.5"
                  >
                    {isSavingEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Save Changes'}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Delete Confirmation Modal */}
        <AnimatePresence>
          {deletingMedia && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="w-full max-w-sm bg-[#0d0f17] border border-red-500/30 rounded-xl p-5 shadow-2xl space-y-4"
              >
                <div className="flex items-center gap-3 text-red-400">
                  <AlertCircle className="w-6 h-6 flex-shrink-0" />
                  <h3 className="text-sm font-bold text-white">Delete Media File?</h3>
                </div>
                <p className="text-xs text-gray-300">
                  Are you sure you want to delete <span className="font-semibold text-white">"{deletingMedia.title}"</span>? This will permanently delete the binary file from Storage and metadata from Firestore.
                </p>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    onClick={() => setDeletingMedia(null)}
                    disabled={isDeleting}
                    className="px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-gray-300"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleConfirmDelete}
                    disabled={isDeleting}
                    className="px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-semibold text-white flex items-center gap-1.5"
                  >
                    {isDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Delete Media'}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

      </motion.div>
    </div>
  );
}
