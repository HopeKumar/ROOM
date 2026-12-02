import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Search, Bell, Users, User as UserIcon, LogOut, Plus, LogIn, Sparkles, 
  Tv, Film, Music, History, Image as ImageIcon, ArrowRight, Share2, Compass, 
  Calendar, X, Clock, CloudSun, Command, ChevronRight, Play, Check, 
  Activity, Video, MessageSquare, Monitor, Volume2, ShieldAlert, Wand2, Loader2, Key, Database
} from 'lucide-react';
import { Page, User, RoomState, MediaItem, SharedMemory, RoomHistoryItem, Room, UserProfile } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { createRoom, getRoomByCodeOrId, joinRoom, subscribeToPublicRooms, subscribeToUserRooms, subscribeToMemories } from '../lib/firebase';
import { listenToUserFriends, listenToNotifications } from '../lib/social';
import VibeAssistantModal from './VibeAssistantModal';
import PhotoLightboxModal from './PhotoLightboxModal';
import MediaLibraryModal from './MediaLibraryModal';
import SocialModal from './SocialModal';
import NotificationCenter from './NotificationCenter';
import UserProfileModal from './UserProfileModal';
import { PrivateThumbnail } from './PrivateThumbnail';

interface DashboardPageProps {
  onNavigate: (page: Page) => void;
  onSelectRoom: (roomId: string) => void;
  onLogout: () => void;
}

export default function DashboardPage({ onNavigate, onSelectRoom, onLogout }: DashboardPageProps) {
  const { currentUser, userProfile, isGuest, isAuthenticated } = useAuth();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showVibeModal, setShowVibeModal] = useState(false);
  const [showMediaLibraryModal, setShowMediaLibraryModal] = useState(false);
  const [selectedMemory, setSelectedMemory] = useState<SharedMemory | null>(null);
  const [memoriesList, setMemoriesList] = useState<SharedMemory[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [cmdSearchQuery, setCmdSearchQuery] = useState('');
  const [roomNameInput, setRoomNameInput] = useState('');
  const [roomIdInput, setRoomIdInput] = useState('');
  const [roomPrivacyInput, setRoomPrivacyInput] = useState<'public' | 'private'>('public');
  const [roomThemeInput, setRoomThemeInput] = useState<'amber' | 'blue' | 'classic' | 'warm'>('amber');

  useEffect(() => {
    const unsub = subscribeToMemories((mems) => {
      setMemoriesList(mems);
    });
    return () => unsub();
  }, []);
  
  // Real Firestore rooms state
  const [publicRooms, setPublicRooms] = useState<Room[]>([]);
  const [userRooms, setUserRooms] = useState<Room[]>([]);
  const [isCreatingRoom, setIsCreatingRoom] = useState(false);
  const [isJoiningRoom, setIsJoiningRoom] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);

  // Real Social & Notifications State
  const [showSocialModal, setShowSocialModal] = useState(false);
  const [socialModalTab, setSocialModalTab] = useState<'friends' | 'requests' | 'search'>('friends');
  const [realFriends, setRealFriends] = useState<UserProfile[]>([]);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [inspectUser, setInspectUser] = useState<UserProfile | null>(null);

  // Subscribe to real Firestore friends & notifications
  useEffect(() => {
    if (!currentUser?.uid) return;

    const unsubFriends = listenToUserFriends(currentUser.uid, (friendsList) => {
      setRealFriends(friendsList);
    });

    const unsubNotifs = listenToNotifications(currentUser.uid, (_, unread) => {
      setUnreadNotifCount(unread);
    });

    return () => {
      unsubFriends();
      unsubNotifs();
    };
  }, [currentUser?.uid]);

  // Subscribe to real Firestore rooms
  useEffect(() => {
    const unsubPublic = subscribeToPublicRooms((rooms) => {
      setPublicRooms(rooms);
    });
    let unsubUser = () => {};
    if (currentUser?.uid) {
      unsubUser = subscribeToUserRooms(currentUser.uid, (rooms) => {
        setUserRooms(rooms);
      });
    }
    return () => {
      unsubPublic();
      unsubUser();
    };
  }, [currentUser?.uid]);

  // Combine and deduplicate rooms
  const allRealRooms = useMemo(() => {
    const map = new Map<string, Room>();
    userRooms.forEach(r => map.set(r.id, r));
    publicRooms.forEach(r => map.set(r.id, r));
    return Array.from(map.values());
  }, [userRooms, publicRooms]);

  // Live countdown state for the cinematic hero
  const [countdown, setCountdown] = useState({ minutes: 3, seconds: 45 });
  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown(prev => {
        if (prev.seconds > 0) {
          return { ...prev, seconds: prev.seconds - 1 };
        } else if (prev.minutes > 0) {
          return { minutes: prev.minutes - 1, seconds: 59 };
        } else {
          return { minutes: 5, seconds: 0 };
        }
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Live clock state
  const [currentTime, setCurrentTime] = useState('');
  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setCurrentTime(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    };
    updateClock();
    const timer = setInterval(updateClock, 60000);
    return () => clearInterval(timer);
  }, []);

  // Keyboard shortcut listener for universal command palette (⌘K / Ctrl+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setShowCommandPalette(prev => !prev);
      } else if (e.key === 'Escape') {
        setShowCommandPalette(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Detailed rooms list from Firestore
  const premiumRoomsList = useMemo(() => {
    if (allRealRooms.length > 0) {
      return allRealRooms.map(room => ({
        id: room.id,
        name: room.name,
        inviteCode: room.inviteCode,
        activeUsers: [],
        currentMedia: room.activeMediaId ? {
          id: room.activeMediaId,
          title: room.activeMediaTitle || 'Unknown Media',
          category: room.activeMediaCategory || 'Unavailable',
          duration: 'Unavailable',
          thumbnail: room.activeMediaThumbnail || '',
          videoUrl: room.activeMediaVideoUrl || '',
          description: room.activeMediaDescription || ''
        } : null,
        theme: room.theme || 'amber',
        isPublic: room.visibility === 'public',
        progress: room.progress || 0,
        voiceActive: (room.memberCount || 1) > 1,
        watchingState: room.watchingState || 'Gathering Live',
        voiceUsersCount: room.memberCount || 1,
        ownerDisplayName: room.ownerDisplayName || 'Host',
      }));
    }

    return [];
  }, [allRealRooms]);

  // Command palette filter lists
  const filteredCommandRooms = premiumRoomsList.filter(room => 
    room.name.toLowerCase().includes(cmdSearchQuery.toLowerCase()) ||
    room.watchingState.toLowerCase().includes(cmdSearchQuery.toLowerCase()) ||
    room.inviteCode?.toLowerCase().includes(cmdSearchQuery.toLowerCase())
  );

  const filteredCommandMovies: any[] = [];

  const filteredCommandFriends = realFriends.filter(friend => 
    (friend.displayName || '').toLowerCase().includes(cmdSearchQuery.toLowerCase())
  );

  const handleSelectOrEnterRoom = async (roomId: string) => {
    if (currentUser) {
      await joinRoom(roomId, currentUser, userProfile);
    }
    onSelectRoom(roomId);
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = roomNameInput.trim();
    if (!name) return;
    if (!currentUser) {
      setCreateError('You must be signed in to create rooms. Please log in or register.');
      return;
    }
    setIsCreatingRoom(true);
    setCreateError(null);
    try {
      const newRoom = await createRoom(currentUser, {
        name,
        visibility: roomPrivacyInput,
        theme: roomThemeInput,
        userProfile,
      });
      setShowCreateModal(false);
      setRoomNameInput('');
      onSelectRoom(newRoom.id);
    } catch (err: any) {
      setCreateError(err.message || 'Failed to create room.');
    } finally {
      setIsCreatingRoom(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const input = roomIdInput.trim();
    if (!input) return;
    if (!currentUser) {
      setJoinError('You must be signed in to join rooms. Please log in or register.');
      return;
    }
    setIsJoiningRoom(true);
    setJoinError(null);
    try {
      const resolved = await getRoomByCodeOrId(input);
      if (!resolved) {
        setJoinError(`No active room found for "${input}". Check the code or ID.`);
        setIsJoiningRoom(false);
        return;
      }
      const joinResult = await joinRoom(resolved.id, currentUser, userProfile);
      if (!joinResult.success) {
        setJoinError(joinResult.error || 'Could not join room.');
        setIsJoiningRoom(false);
        return;
      }
      setShowJoinModal(false);
      setRoomIdInput('');
      onSelectRoom(resolved.id);
    } catch (err: any) {
      setJoinError(err.message || 'Failed to join room.');
    } finally {
      setIsJoiningRoom(false);
    }
  };

  return (
    <div id="dashboard_page_root" className="min-h-screen bg-transparent text-[#f5f5f7] font-sans selection:bg-[#f26419]/30 relative overflow-x-hidden">
      
      {/* Top Navigation Bar */}
      <header id="dashboard_header" className="sticky top-0 z-40 bg-[#0d0f17]/80 backdrop-blur-md border-b border-white/5 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-8">
          {/* Logo */}
          <div 
            onClick={() => onNavigate('LANDING')} 
            className="flex items-center gap-3 cursor-pointer group"
          >
            <div className="w-8 h-8 rounded-full bg-[#f26419] flex items-center justify-center font-display font-bold text-black text-sm tracking-wider">
              R
            </div>
            <span className="font-display text-xl font-medium tracking-widest text-[#f5f5f7] group-hover:text-[#f26419] transition-colors" style={{ fontFamily: "'Instrument Serif', serif" }}>
              ROOM<sup className="text-xs">®</sup>
            </span>
          </div>

          {/* Premium Search Trigger styled as elegant command search */}
          <div 
            onClick={() => setShowCommandPalette(true)}
            className="relative hidden md:flex items-center w-80 bg-white/5 border border-white/10 hover:border-[#f26419]/40 rounded-full py-2 px-4 text-xs text-gray-400 cursor-pointer transition-all"
          >
            <Search className="w-3.5 h-3.5 text-gray-500 mr-2.5" />
            <span>Search movies, rooms, or friends...</span>
            <span className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5 bg-white/10 px-2 py-0.5 rounded-md text-[9px] font-mono tracking-widest">
              <Command className="w-2.5 h-2.5" />K
            </span>
          </div>
        </div>

        {/* Header Right Controls */}
        <div className="flex items-center gap-5">
          {/* Media Library CTA */}
          <button 
            onClick={() => setShowMediaLibraryModal(true)}
            className="hidden sm:flex items-center gap-2 px-4 py-1.5 bg-[#f26419]/10 border border-[#f26419]/30 text-[10px] font-mono tracking-widest uppercase text-[#f26419] hover:bg-[#f26419] hover:text-white transition-all rounded-full"
          >
            <Video className="w-3.5 h-3.5" />
            Media Library
          </button>

          {/* Database Explorer Navigation Button */}
          <button 
            onClick={() => onNavigate('DATABASE_EXPLORER')}
            className="hidden sm:flex items-center gap-2 px-4 py-1.5 bg-[#10b981]/15 border border-[#10b981]/40 text-[10px] font-mono tracking-widest uppercase text-[#10b981] hover:bg-[#10b981] hover:text-black font-semibold transition-all rounded-full shadow-sm shadow-[#10b981]/10"
            title="Inspect live MongoDB collections, real-time stats & architecture"
          >
            <Database className="w-3.5 h-3.5" />
            DATABASE EXPLORER
          </button>



          {/* Friends & Social Trigger */}
          <button 
            onClick={() => {
              setSocialModalTab('friends');
              setShowSocialModal(true);
            }}
            className="p-2 text-gray-400 hover:text-[#f26419] transition-colors relative flex items-center gap-1.5"
            title="Friends & Social"
          >
            <Users className="w-4 h-4" />
            <span className="text-[10px] font-mono text-gray-400 hidden sm:inline">({realFriends.length})</span>
          </button>

          {/* Notifications Trigger */}
          <div className="relative">
            <button 
              onClick={() => setShowNotifications(!showNotifications)}
              className="relative p-2 text-gray-400 hover:text-[#f26419] transition-colors"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#f26419] ring-2 ring-black" />
              )}
            </button>

            <NotificationCenter
              isOpen={showNotifications}
              onClose={() => setShowNotifications(false)}
              onNavigateToRoom={(roomId) => {
                onSelectRoom(roomId);
              }}
              onOpenSocialModal={(tab) => {
                setSocialModalTab(tab);
                setShowSocialModal(true);
              }}
            />
          </div>

          {/* User profile capsule */}
          <div className="flex items-center gap-3 pl-3 border-l border-white/10">
            <div 
              onClick={() => onNavigate('SETTINGS')}
              className="flex items-center gap-2.5 cursor-pointer group"
            >
              {(userProfile?.photoURL || currentUser?.photoURL) ? (
                <img 
                  referrerPolicy="no-referrer" 
                  src={userProfile?.photoURL || currentUser?.photoURL || ''} 
                  alt="Avatar" 
                  className="w-7 h-7 rounded-full object-cover ring-2 ring-white/10 group-hover:ring-[#f26419] transition-all" 
                />
              ) : (
                <div className="w-7 h-7 rounded-full ring-2 ring-white/10 group-hover:ring-[#f26419] bg-[#1a1a1a] flex items-center justify-center text-[10px] font-bold text-white uppercase transition-all">
                  {(userProfile?.displayName || currentUser?.displayName || 'U').slice(0, 2)}
                </div>
              )}
              <div className="hidden sm:flex flex-col text-left">
                <span className="text-xs font-medium text-gray-400 group-hover:text-white transition-colors truncate max-w-[130px]">
                  {userProfile?.displayName || currentUser?.displayName || (isGuest ? 'Guest Explorer' : 'Room Member')}
                </span>
                {isGuest && (
                  <span className="text-[9px] font-mono text-amber-500 uppercase tracking-wider">Demo Guest</span>
                )}
              </div>
            </div>
            <button 
              onClick={onLogout}
              className="p-1.5 text-gray-500 hover:text-red-400 transition-colors"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Clubhouse Canvas Layout - Flow with visual rhythm */}
      <main id="dashboard_main" className="max-w-7xl mx-auto px-6 py-8 md:py-12 space-y-12">
        
        {/* SECTION 1: Dynamic Cinematic Hero Video Area (Emulates Apple TV) */}
        <section id="dashboard_hero" className="relative h-[480px] md:h-[520px] rounded-2xl overflow-hidden border border-white/10 flex flex-col justify-end p-8 md:p-12 shadow-3xl">
          
          {/* Subtle loop cinematic video background */}
          <video
            autoPlay
            loop
            muted
            playsInline
            className="absolute inset-0 w-full h-full object-cover z-0 pointer-events-none brightness-[0.55] saturate-[1.1] scale-100"
            src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260314_131748_f2ca2a28-fed7-44c8-b9a9-bd9acdd5ec31.mp4"
          />

          {/* Cinematic overlay masks */}
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/45 to-transparent z-0 pointer-events-none" />
          <div className="absolute inset-0 bg-radial-gradient(circle_at_center,transparent_40%,rgba(0,0,0,0.6)_100%) z-0 pointer-events-none" />

          {/* Top Floating Widgets (Weather & Time metadata - Apple TV vibe) */}
          <div className="absolute top-6 right-6 flex items-center gap-4 z-10 text-[11px] font-mono tracking-widest text-white/70">
            <div className="flex items-center gap-1.5 bg-black/40 backdrop-blur-md px-3.5 py-1.5 rounded-full border border-white/5">
              <CloudSun className="w-3.5 h-3.5 text-[#f26419]" />
              <span>68°F • KYOTO Rain</span>
            </div>
            <div className="flex items-center gap-1.5 bg-black/40 backdrop-blur-md px-3.5 py-1.5 rounded-full border border-white/5">
              <Clock className="w-3.5 h-3.5 text-[#0070f3]" />
              <span>{currentTime || "11:21 PM PST"}</span>
            </div>
          </div>

          {/* Hero Content Container */}
          <div className="relative z-10 max-w-2xl space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#f26419]/25 border border-[#f26419]/40 text-[10px] font-mono tracking-widest text-[#f26419] uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-[#f26419] animate-ping" />
              <span>Now Gathering Live</span>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-mono uppercase tracking-widest text-[#0070f3]">
                {premiumRoomsList[0] ? `Active Room: ${premiumRoomsList[0].name}` : 'No active gatherings'}
              </span>
              <h1 className="font-display text-3xl sm:text-5xl md:text-6xl font-normal tracking-tight text-white leading-none" style={{ fontFamily: "'Instrument Serif', serif" }}>
                {premiumRoomsList[0] ? (
                  <>Watching <em className="not-italic text-gray-300">{premiumRoomsList[0].currentMedia?.title || 'No media selected'}</em></>
                ) : (
                  <em className="not-italic text-gray-400">Create a room or join a gathering to start watching together.</em>
                )}
              </h1>
            </div>

            <p className="text-gray-300 text-sm md:text-base font-light leading-relaxed max-w-xl">
              {premiumRoomsList[0] ? 'Connect with friends in live synchronized rooms. Join perfectly in-sync with one tap.' : 'No active gatherings currently in progress.'}
            </p>

            {/* Countdown / Start metadata */}
            <div className="flex items-center gap-3.5 text-xs text-gray-400 font-mono">
              <span>• Live Synchronized Rooms</span>
              <span className="text-gray-500">•</span>
              <span className="text-[#f26419]">{premiumRoomsList.length} rooms available</span>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap gap-4 pt-2">
              <button 
                onClick={() => {
                  const targetRoomId = premiumRoomsList[0]?.id;
                  if (targetRoomId) {
                    handleSelectOrEnterRoom(targetRoomId);
                  } else {
                    setCreateError(null);
                    setShowCreateModal(true);
                  }
                }}
                className="px-7 py-3.5 bg-[#f26419] text-black text-xs font-display font-medium uppercase tracking-widest rounded-full hover:bg-white transition-all flex items-center gap-2 group shadow-xl hover:scale-[1.03] duration-300"
              >
                <span>{premiumRoomsList[0] ? 'Join Room' : 'Create Space'}</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1.5 transition-transform" />
              </button>

              <button 
                onClick={() => {
                  setCreateError(null);
                  setShowCreateModal(true);
                }}
                className="px-7 py-3.5 bg-black/40 backdrop-blur-md text-white text-xs font-display font-medium uppercase tracking-widest rounded-full border border-white/10 hover:border-[#f26419] hover:bg-black/60 transition-all flex items-center gap-2 hover:scale-[1.03] duration-300"
              >
                <Plus className="w-4 h-4 text-[#f26419]" />
                <span>Create Space</span>
              </button>

              <button 
                onClick={() => {
                  setJoinError(null);
                  setShowJoinModal(true);
                }}
                className="px-6 py-3.5 bg-white/5 backdrop-blur-md text-white text-xs font-display font-medium uppercase tracking-widest rounded-full border border-white/10 hover:border-white/30 hover:bg-white/10 transition-all flex items-center gap-2 hover:scale-[1.03] duration-300"
              >
                <Key className="w-4 h-4 text-gray-400" />
                <span>Enter with Code</span>
              </button>
            </div>
          </div>
        </section>


        {/* SECTION 2: Two-column layout (Left: Netflix Cinema Rooms, Right: Friends Live Presences) */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
          
          {/* LEFT: Live Rooms Canvas Grid (2 Columns) */}
          <div className="lg:col-span-2 space-y-6">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2.5">
                <Compass className="w-4 h-4 text-[#f26419]" />
                <h3 className="font-display text-lg font-medium text-white tracking-wide">Cinematic Room Previews</h3>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-[10px] font-mono uppercase tracking-widest text-gray-500">{premiumRoomsList.length} Active spaces</span>
                <button
                  onClick={() => {
                    setCreateError(null);
                    setShowCreateModal(true);
                  }}
                  className="px-3 py-1 bg-[#f26419]/20 hover:bg-[#f26419] border border-[#f26419]/40 text-[#f26419] hover:text-black transition-all rounded text-[10px] font-mono uppercase tracking-wider flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>New</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              {premiumRoomsList.map(room => {
                const accentColor = room.theme === 'amber' ? '#f26419' : room.theme === 'blue' ? '#0070f3' : '#f59e0b';
                return (
                  <div 
                    key={room.id}
                    id={`dashboard_room_card_${room.id}`}
                    onClick={() => handleSelectOrEnterRoom(room.id)}
                    className="relative bg-white/[0.02] border border-white/5 hover:border-white/20 hover:bg-white/[0.04] transition-all duration-500 rounded-xl overflow-hidden flex flex-col h-[320px] group cursor-pointer"
                  >
                    {/* Netflix style zoom preview thumbnail */}
                    <div className="h-44 w-full relative overflow-hidden bg-black/60">
                      {room.currentMedia?.thumbnail ? (
                        <PrivateThumbnail 
                          src={room.currentMedia.thumbnail} 
                          roomIdHint={room.id}
                          alt={room.name} 
                          className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105 group-hover:brightness-110" 
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#141414] via-black to-[#0a0a0a] p-4 text-center">
                          <Film className="w-10 h-10 text-neutral-600 mb-2 group-hover:text-[#f26419] transition-colors" />
                          <span className="text-[11px] font-mono text-gray-400 tracking-wider uppercase">Screening Lounge</span>
                          <span className="text-[10px] text-gray-600">Ready for synchronized media</span>
                        </div>
                      )}
                      {/* Gradient overlay on media cover */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent opacity-90" />

                      {/* Floating Voice Indicator inside the cover */}
                      {room.voiceActive && (
                        <div className="absolute top-4 left-4 flex items-center gap-1.5 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-full border border-green-500/30 text-[9px] font-mono text-green-400">
                          <span className="relative flex h-1.5 w-1.5">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-green-500"></span>
                          </span>
                          <span>Members Active ({room.voiceUsersCount})</span>
                        </div>
                      )}

                      {/* Theme indicator ribbon & Invite Code */}
                      <div className="absolute top-4 right-4 flex items-center gap-1.5">
                        {room.inviteCode && (
                          <div className="text-[8px] font-mono tracking-widest uppercase px-2 py-1 rounded bg-black/60 backdrop-blur-md border border-white/10 text-gray-300">
                            #{room.inviteCode}
                          </div>
                        )}
                        <div className="text-[8px] font-mono tracking-widest uppercase px-2 py-1 rounded bg-white/10 backdrop-blur-md border border-white/10 text-white">
                          {room.theme}
                        </div>
                      </div>

                      {/* Bottom-aligned mini metadata inside preview cover */}
                      <div className="absolute bottom-3 left-4 right-4 flex justify-between items-end">
                        <div>
                          <span className="text-[10px] font-mono text-gray-400 uppercase tracking-wider block">{room.watchingState}</span>
                          <h4 className="text-sm font-semibold text-white tracking-wide">{room.currentMedia?.title || 'Screening Session'}</h4>
                        </div>
                      </div>
                    </div>

                    {/* Room Info Body */}
                    <div className="p-5 flex-grow flex flex-col justify-between">
                      <div className="flex justify-between items-start">
                        <div>
                          <h4 className="text-base font-semibold text-white tracking-wide">{room.name}</h4>
                          <span className="text-[10px] font-mono text-gray-500 uppercase tracking-wider block mt-0.5">
                            {room.isPublic ? 'Public Gathering' : 'Invite Only'} • Host: {room.ownerDisplayName}
                          </span>
                        </div>

                        {/* Active users avatar ring */}
                        <div className="flex items-center gap-1.5">
                          {room.activeUsers.length > 0 ? (
                            <div className="flex -space-x-1.5">
                              {room.activeUsers.map(user => (
                                <img 
                                  referrerPolicy="no-referrer" 
                                  key={user.id} 
                                  src={user.avatar} 
                                  className="w-5 h-5 rounded-full border border-black object-cover" 
                                  title={user.name} 
                                />
                              ))}
                            </div>
                          ) : (
                            <span className="text-[9px] font-mono text-gray-600 uppercase">Live</span>
                          )}
                        </div>
                      </div>

                      {/* Custom styled movie progress slider bar */}
                      <div className="space-y-1.5 mt-3">
                        <div className="flex justify-between text-[9px] font-mono text-gray-500 uppercase tracking-widest">
                          <span>Sync Progress</span>
                          <span>{room.progress}%</span>
                        </div>
                        <div className="w-full h-1 bg-white/5 rounded-full overflow-hidden">
                          <div 
                            className="h-full rounded-full transition-all duration-1000"
                            style={{ 
                              width: `${Math.max(5, room.progress)}%`,
                              backgroundColor: accentColor
                            }}
                          />
                        </div>
                      </div>

                      {/* Hover action slide panel */}
                      <div className="flex justify-between items-center border-t border-white/5 pt-3 mt-3">
                        <span className="text-[9px] font-mono text-gray-500 uppercase tracking-widest">TAP TO JOIN</span>
                        <div className="flex items-center gap-1 text-[11px] font-mono text-[#f26419] font-medium uppercase tracking-widest group-hover:translate-x-1 transition-transform duration-300">
                          <span>Enter Space</span>
                          <ArrowRight className="w-3 h-3 group-hover:text-white transition-colors" />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* RIGHT: Friends Live Lounge Side Panel (Spotify styled presence) */}
          <div className="space-y-6">
            <div className="bg-white/[0.02] border border-white/5 p-6 rounded-xl space-y-6">
              <div className="flex items-center justify-between border-b border-white/5 pb-4">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#f26419]" />
                  <h3 className="font-display text-base font-semibold text-white tracking-wide">Friends Live Lounge</h3>
                </div>
                <button
                  onClick={() => {
                    setSocialModalTab('search');
                    setShowSocialModal(true);
                  }}
                  className="text-[10px] font-mono text-[#f26419] hover:underline uppercase flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Add Friends
                </button>
              </div>

              {realFriends.length === 0 ? (
                <div className="p-4 text-center space-y-3 bg-white/[0.01] rounded-lg border border-white/5">
                  <Users className="w-8 h-8 text-gray-600 mx-auto" />
                  <p className="text-xs text-gray-400 font-light">No friends added yet</p>
                  <p className="text-[10px] text-gray-500">
                    Find members by display name or @username to watch together.
                  </p>
                  <button
                    onClick={() => {
                      setSocialModalTab('search');
                      setShowSocialModal(true);
                    }}
                    className="w-full py-2 bg-[#f26419] text-black text-xs font-semibold rounded uppercase tracking-wider hover:bg-white transition-all"
                  >
                    Find People
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {realFriends.map(friend => (
                    <div 
                      key={friend.uid} 
                      onClick={() => setInspectUser(friend)}
                      className="flex items-center justify-between group p-2 hover:bg-white/[0.03] border border-transparent hover:border-white/5 rounded-lg transition-all duration-300 cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <div className="relative">
                          {friend.photoURL ? (
                            <img
                              referrerPolicy="no-referrer"
                              src={friend.photoURL}
                              alt={friend.displayName || 'Friend'}
                              className="w-9 h-9 rounded-full object-cover ring-2 ring-white/10 group-hover:ring-[#f26419] transition-all duration-300"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full ring-2 ring-white/10 group-hover:ring-[#f26419] bg-[#1a1a1a] flex items-center justify-center text-xs font-bold text-white uppercase transition-all duration-300">
                              {(friend.displayName || 'U').slice(0, 2)}
                            </div>
                          )}
                          <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-black bg-emerald-500" />
                        </div>
                        <div>
                          <h4 className="text-xs font-semibold text-white group-hover:text-[#f26419] transition-colors">
                            {friend.displayName || 'ROOM Member'}
                          </h4>
                          <span className="text-[10px] text-gray-500 font-mono">
                            @{friend.username || friend.usernameLower || 'member'}
                          </span>
                        </div>
                      </div>

                      <span className="text-[9px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                        Friend
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>


        {/* SECTION 3: Active Rooms List */}
        <section className="space-y-6 pt-4">
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-2">
              <Tv className="w-4 h-4 text-[#0070f3]" />
              <h3 className="font-display text-lg font-medium text-white tracking-wide">Active Rooms & Streams</h3>
            </div>
            <span className="text-[10px] font-mono text-gray-500 uppercase tracking-widest">{premiumRoomsList.length} rooms active</span>
          </div>

          {premiumRoomsList.length === 0 ? (
            <div className="p-8 text-center bg-white/[0.01] border border-white/5 rounded-xl text-xs text-gray-500">
              No active rooms found. Create or join a room above!
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {premiumRoomsList.map(room => (
                <div 
                  key={room.id}
                  onClick={() => handleSelectOrEnterRoom(room.id)}
                  className="bg-white/[0.02] border border-white/5 hover:border-white/10 hover:bg-white/[0.04] transition-all duration-500 rounded-xl overflow-hidden group cursor-pointer p-5 space-y-3"
                >
                  <div className="flex justify-between items-center">
                    <h4 className="text-sm font-semibold text-white tracking-wide">{room.name}</h4>
                    <span className="text-[10px] font-mono text-[#f26419] bg-[#f26419]/10 px-2 py-0.5 rounded border border-[#f26419]/20">{room.watchingState}</span>
                  </div>
                  <p className="text-xs text-gray-400 font-light line-clamp-2">{room.description}</p>
                </div>
              ))}
            </div>
          )}
        </section>


        {/* SECTION 4: Premium Quick Action Cards (Magazine Segment) */}
        <section className="space-y-6 pt-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#f26419]" />
            <h3 className="font-display text-lg font-medium text-white tracking-wide">Gathering Operations</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            
            {/* Action Card 1: Host Tonight */}
            <div 
              onClick={() => setShowCreateModal(true)}
              className="bg-white/[0.02] border border-white/5 hover:border-[#f26419]/35 hover:bg-gradient-to-b hover:from-[#f26419]/5 hover:to-transparent p-5 rounded-xl transition-all duration-500 cursor-pointer flex flex-col justify-between h-44 group"
            >
              <div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center text-gray-400 group-hover:bg-[#f26419] group-hover:text-black transition-all duration-300">
                <Plus className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-xs font-semibold text-white tracking-wide uppercase group-hover:text-[#f26419]">Host Tonight</h4>
                <p className="text-[10px] text-gray-500 leading-normal font-light">Set up a temporary or persistent screening room instantly.</p>
              </div>
            </div>

            {/* Action Card 2: Join with ID */}
            <div 
              onClick={() => setShowJoinModal(true)}
              className="bg-white/[0.02] border border-white/5 hover:border-[#0070f3]/35 hover:bg-gradient-to-b hover:from-[#0070f3]/5 hover:to-transparent p-5 rounded-xl transition-all duration-500 cursor-pointer flex flex-col justify-between h-44 group"
            >
              <div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center text-gray-400 group-hover:bg-[#0070f3] group-hover:text-black transition-all duration-300">
                <LogIn className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-xs font-semibold text-white tracking-wide uppercase group-hover:text-[#0070f3]">Join by Invite</h4>
                <p className="text-[10px] text-gray-500 leading-normal font-light">Access an active streaming room via private access codes.</p>
              </div>
            </div>

            {/* Action Card 3: Schedule Movie Night */}
            <div 
              onClick={() => onNavigate('INVITE')}
              className="bg-white/[0.02] border border-white/5 hover:border-white/20 p-5 rounded-xl transition-all duration-500 cursor-pointer flex flex-col justify-between h-44 group"
            >
              <div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center text-gray-400 group-hover:bg-white group-hover:text-black transition-all duration-300">
                <Calendar className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-xs font-semibold text-white tracking-wide uppercase group-hover:text-white">Schedule Movie</h4>
                <p className="text-[10px] text-gray-500 leading-normal font-light">Publish calendar dates, stream options, and guest list rosters.</p>
              </div>
            </div>

            {/* Action Card 4: Invite Friends */}
            <div 
              onClick={() => onNavigate('INVITE')}
              className="bg-white/[0.02] border border-white/5 hover:border-white/20 p-5 rounded-xl transition-all duration-500 cursor-pointer flex flex-col justify-between h-44 group"
            >
              <div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center text-gray-400 group-hover:bg-white group-hover:text-black transition-all duration-300">
                <Share2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-xs font-semibold text-white tracking-wide uppercase group-hover:text-white">Invite Friends</h4>
                <p className="text-[10px] text-gray-500 leading-normal font-light">Generate secure member eligibility codes to expand your circle.</p>
              </div>
            </div>

            {/* Action Card 5: Settings Page */}
            <div 
              onClick={() => onNavigate('SETTINGS')}
              className="bg-white/[0.02] border border-white/5 hover:border-white/20 p-5 rounded-xl transition-all duration-500 cursor-pointer flex flex-col justify-between h-44 group"
            >
              <div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center text-gray-400 group-hover:bg-white group-hover:text-black transition-all duration-300">
                <Users className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-xs font-semibold text-white tracking-wide uppercase group-hover:text-white">Profile Studio</h4>
                <p className="text-[10px] text-gray-500 leading-normal font-light">Configure VIP guest passes, digital avatars, and audio settings.</p>
              </div>
            </div>

          </div>
        </section>


        {/* SECTION 5: Activity Feed Timeline (Elegant & Minimalist) */}
        <section className="space-y-6 pt-4">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#f26419]" />
            <h3 className="font-display text-lg font-medium text-white tracking-wide">Live Timeline Feed</h3>
          </div>

          <div className="bg-white/[0.02] border border-white/5 p-8 rounded-xl text-center text-xs text-gray-500">
            No recent activity yet.
          </div>
        </section>


        {/* SECTION 6: Shared Memories (Apple Photos style) */}
        <section className="space-y-6 pt-4">
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-[#f26419]" />
              <h3 className="font-display text-lg font-medium text-white tracking-wide">Shared Club Memories</h3>
            </div>
            <span className="text-[10px] font-mono text-gray-500 uppercase tracking-widest">{memoriesList.length} captured moments</span>
          </div>

          {memoriesList.length === 0 ? (
            <div className="p-8 text-center bg-white/[0.01] border border-white/5 rounded-xl text-xs text-gray-500">
              No captured memories yet. Share moments inside active rooms!
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {memoriesList.map(mem => (
                <div 
                  key={mem.id} 
                  onClick={() => setSelectedMemory(mem)}
                  className="relative bg-white/[0.02] border border-white/5 overflow-hidden rounded-xl group hover:border-[#f26419]/35 transition-all duration-500 cursor-pointer h-64"
                >
                  {/* Image zoom on hover */}
                  <img 
                    referrerPolicy="no-referrer" 
                    src={mem.imageUrl} 
                    alt={mem.title} 
                    className="w-full h-full object-cover transition-transform duration-[800ms] group-hover:scale-105" 
                  />
                  
                  {/* Dark masking gradient */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black via-black/20 to-transparent opacity-85" />

                  {/* Always visible header label */}
                  <div className="absolute top-4 left-4 bg-black/50 backdrop-blur-md px-2.5 py-1 rounded text-[9px] font-mono tracking-widest uppercase border border-white/5 text-gray-300">
                    {mem.roomName}
                  </div>

                  {/* Reveal details on hover - Apple Photos style */}
                  <div className="absolute inset-x-0 bottom-0 p-5 space-y-2 translate-y-3 group-hover:translate-y-0 transition-transform duration-500">
                    <div className="space-y-1">
                      <span className="text-[9px] font-mono text-[#f26419] uppercase tracking-widest">{mem.date}</span>
                      <h4 className="text-sm font-semibold text-white tracking-wide leading-snug">{mem.title}</h4>
                    </div>
                    
                    {/* Subtle reveal details */}
                    <div className="opacity-0 group-hover:opacity-100 transition-opacity duration-500 flex justify-between items-center pt-2 border-t border-white/10 text-[10px] font-mono text-gray-400">
                      <span>💬 {mem.comments?.length || 0} Comments</span>
                      <button 
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedMemory(mem);
                        }}
                        className="text-[#f26419] hover:text-white uppercase tracking-widest"
                      >
                        Open Lightbox
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>


        {/* Gathering History List */}
        <section className="space-y-6 pt-4">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#f26419]" />
            <h3 className="font-display text-lg font-medium text-white tracking-wide">Historic Gathering Log</h3>
          </div>

          <div className="p-8 text-center bg-white/[0.01] border border-white/5 rounded-xl text-xs text-gray-500">
            No gathering history recorded yet. Join or host rooms to build history!
          </div>
        </section>

      </main>

      {/* FOOTER */}
      <footer className="border-t border-white/5 py-12 mt-16 text-center text-xs text-gray-600 font-light">
        <div className="max-w-7xl mx-auto px-6 space-y-4">
          <div className="flex justify-center items-center gap-2 text-gray-400 font-display text-sm tracking-widest">
            <div className="w-5 h-5 rounded-full bg-[#f26419] flex items-center justify-center font-bold text-black text-[10px]">
              R
            </div>
            <span>ROOM CLUBHOUSE</span>
          </div>
          <p className="max-w-md mx-auto text-[11px] leading-relaxed">
            Synchronize movies, soundscapes, shared ideas, and gaming streams perfectly inside virtual rooms built for comfortable togetherness.
          </p>
          <div className="pt-4 text-[9px] font-mono uppercase tracking-widest text-white/20">
            © 2026 ROOM INC. ALL RIGHTS RESERVED. BRAND PARTNERSHIPS OFFLINE GUEST ACCESS.
          </div>
        </div>
      </footer>


      {/* UNIVERSAL COMMAND PALETTE (⌘K / Ctrl+K) */}
      <AnimatePresence>
        {showCommandPalette && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/90 backdrop-blur-md z-50 flex items-start justify-center pt-[10vh] px-4"
            onClick={() => setShowCommandPalette(false)}
          >
            <motion.div 
              initial={{ y: -20, scale: 0.97 }}
              animate={{ y: 0, scale: 1 }}
              exit={{ y: -20, scale: 0.97 }}
              transition={{ type: "spring", duration: 0.4 }}
              className="bg-[#111111] border border-white/10 max-w-xl w-full rounded-xl overflow-hidden shadow-2xl relative"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header Input Area */}
              <div className="flex items-center px-4 py-3.5 border-b border-white/5 relative">
                <Search className="w-4 h-4 text-gray-500 mr-3" />
                <input 
                  type="text" 
                  autoFocus
                  placeholder="Type a command or search (Rooms, Movies, Friends, Settings, AI)..."
                  value={cmdSearchQuery}
                  onChange={(e) => setCmdSearchQuery(e.target.value)}
                  className="bg-transparent text-sm text-white w-full outline-none placeholder:text-gray-600 font-light"
                />
                <button 
                  onClick={() => setShowCommandPalette(false)}
                  className="p-1 rounded hover:bg-white/5 text-gray-500 hover:text-white transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Suggestions / Results Body */}
              <div className="max-h-[380px] overflow-y-auto p-4 space-y-6 scrollbar-thin scrollbar-thumb-white/10">
                
                {/* If searchQuery is empty, show recent searches & general operations first */}
                {!cmdSearchQuery && (
                  <div className="space-y-4">
                    <div>
                      <span className="text-[10px] font-mono uppercase tracking-widest text-gray-500 block mb-2">Recent Searches</span>
                      <p className="text-xs text-gray-500 font-light italic">Your recent searches will appear here.</p>
                    </div>

                    <div>
                      <span className="text-[10px] font-mono uppercase tracking-widest text-gray-500 block mb-2">Suggested Actions</span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div 
                          onClick={() => { setShowCommandPalette(false); setShowCreateModal(true); }}
                          className="flex items-center justify-between p-2.5 hover:bg-white/5 border border-white/5 hover:border-[#f26419]/30 rounded-lg cursor-pointer transition-all"
                        >
                          <div className="flex items-center gap-2.5 text-xs text-gray-300">
                            <Plus className="w-4 h-4 text-[#f26419]" />
                            <span>Host New Room Tonight</span>
                          </div>
                          <span className="text-[10px] font-mono text-gray-600">CMD + N</span>
                        </div>
                        <div 
                          onClick={() => { setShowCommandPalette(false); onNavigate('SETTINGS'); }}
                          className="flex items-center justify-between p-2.5 hover:bg-white/5 border border-white/5 hover:border-white/10 rounded-lg cursor-pointer transition-all"
                        >
                          <div className="flex items-center gap-2.5 text-xs text-gray-300">
                            <UserIcon className="w-4 h-4 text-[#0070f3]" />
                            <span>Customize Profile Card</span>
                          </div>
                          <span className="text-[10px] font-mono text-gray-600">CMD + S</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Category 1: Streaming Rooms Matches */}
                {filteredCommandRooms.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-[10px] font-mono uppercase tracking-widest text-gray-500 block">Gathering Rooms</span>
                    <div className="space-y-1">
                      {filteredCommandRooms.map(room => (
                        <div 
                          key={room.id}
                          onClick={() => {
                            setShowCommandPalette(false);
                            onSelectRoom(room.id);
                          }}
                          className="flex items-center justify-between p-2 hover:bg-white/5 rounded-lg cursor-pointer group"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-1.5 h-1.5 rounded-full bg-[#f26419] animate-pulse" />
                            <div>
                              <h4 className="text-xs font-semibold text-white group-hover:text-[#f26419] transition-colors">{room.name}</h4>
                              <p className="text-[10px] text-gray-500 font-light">{room.watchingState} • {room.activeUsers.length} online</p>
                            </div>
                          </div>
                          <ChevronRight className="w-3.5 h-3.5 text-gray-600 group-hover:text-white transition-colors" />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Category 2: Movie Catalog Matches */}
                {filteredCommandMovies.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-[10px] font-mono uppercase tracking-widest text-gray-500 block">Movies & Streams</span>
                    <div className="space-y-1">
                      {filteredCommandMovies.map(item => (
                        <div 
                          key={item.id}
                          onClick={() => {
                            setShowCommandPalette(false);
                            if (premiumRoomsList[0]?.id) {
                              onSelectRoom(premiumRoomsList[0].id);
                            } else {
                              setShowCreateModal(true);
                            }
                          }}
                          className="flex items-center justify-between p-2 hover:bg-white/5 rounded-lg cursor-pointer group"
                        >
                          <div className="flex items-center gap-3">
                            <img referrerPolicy="no-referrer" src={item.thumbnail} alt={item.title} className="w-10 h-7 object-cover rounded" />
                            <div>
                              <h4 className="text-xs font-semibold text-white group-hover:text-[#f26419] transition-colors">{item.title}</h4>
                              <p className="text-[10px] text-gray-500 font-light">{item.category} • {item.duration}</p>
                            </div>
                          </div>
                          <ChevronRight className="w-3.5 h-3.5 text-gray-600 group-hover:text-white transition-colors" />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Category 3: Friends Matches */}
                {filteredCommandFriends.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-[10px] font-mono uppercase tracking-widest text-gray-500 block">Friends presence</span>
                    <div className="space-y-1">
                      {filteredCommandFriends.map(friend => (
                        <div 
                          key={friend.id}
                          onClick={() => {
                            setShowCommandPalette(false);
                            setInspectUser(friend);
                          }}
                          className="flex items-center justify-between p-2 hover:bg-white/5 rounded-lg cursor-pointer group"
                        >
                          <div className="flex items-center gap-3">
                            <img referrerPolicy="no-referrer" src={friend.avatar} alt={friend.name} className="w-6 h-6 rounded-full object-cover" />
                            <div>
                              <h4 className="text-xs font-semibold text-white group-hover:text-[#f26419] transition-colors">{friend.name}</h4>
                              <p className="text-[10px] text-gray-500 font-light">Status: {friend.status}</p>
                            </div>
                          </div>
                          <ChevronRight className="w-3.5 h-3.5 text-gray-600 group-hover:text-white transition-colors" />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Category 4: AI Command Option */}
                <div className="space-y-2">
                  <span className="text-[10px] font-mono uppercase tracking-widest text-gray-500 block">Smart AI Vibe Assistant</span>
                  <div 
                    onClick={() => {
                      setShowCommandPalette(false);
                      setShowVibeModal(true);
                    }}
                    className="flex items-center justify-between p-2.5 bg-[#f26419]/10 border border-[#f26419]/30 hover:border-[#f26419] rounded-lg cursor-pointer group transition-all"
                  >
                    <div className="flex items-center gap-2.5">
                      <Wand2 className="w-4 h-4 text-[#f26419] animate-pulse" />
                      <div>
                        <span className="text-xs text-white font-medium group-hover:text-[#f26419] transition-colors">Smart Vibe Recommendations (Gemini AI)...</span>
                        <p className="text-[10px] text-gray-400 font-light mt-0.5">Ask Gemini to suggest movies or soundscapes based on group mood.</p>
                      </div>
                    </div>
                    <ChevronRight className="w-3.5 h-3.5 text-gray-400 group-hover:text-white transition-colors" />
                  </div>
                </div>

                {/* No Results Fallback */}
                {filteredCommandRooms.length === 0 && filteredCommandMovies.length === 0 && filteredCommandFriends.length === 0 && (
                  <div className="text-center py-8 text-gray-600 text-xs font-light">
                    No results found for "{cmdSearchQuery}"
                  </div>
                )}

              </div>

              {/* Command Palette footer helper */}
              <div className="bg-black/60 px-4 py-2.5 border-t border-white/5 flex justify-between items-center text-[9px] font-mono text-gray-500 uppercase tracking-widest">
                <span>↑↓ navigate</span>
                <span>⏎ select</span>
                <span>esc close</span>
              </div>

            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>


      {/* Create Room Modal Overlay */}
      <AnimatePresence>
        {showCreateModal && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          >
            <motion.div 
              initial={{ scale: 0.95 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.95 }}
              className="bg-[#111111] border border-white/10 max-w-md w-full p-6 rounded-xl relative shadow-2xl"
            >
              <button 
                onClick={() => setShowCreateModal(false)}
                className="absolute top-4 right-4 p-1 text-gray-500 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>

              <h3 className="font-display text-xl font-light text-white mb-2" style={{ fontFamily: "'Instrument Serif', serif" }}>Create New Gathering Room</h3>
              <p className="text-xs text-gray-400 font-light mb-4">Set up your premium social room space, invite friends, and begin sharing memories.</p>

              {createError && (
                <div className="mb-4 p-3 rounded-lg bg-red-950/40 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              <form onSubmit={handleCreateRoom} className="space-y-4">
                <div>
                  <label className="block text-[10px] font-mono uppercase tracking-widest text-gray-400 mb-2">Room Name</label>
                  <input 
                    type="text" 
                    required
                    disabled={isCreatingRoom}
                    placeholder="e.g. Amber Loft"
                    value={roomNameInput}
                    onChange={(e) => setRoomNameInput(e.target.value)}
                    className="w-full bg-[#090909] border border-white/10 focus:border-[#f26419] rounded-lg py-3 px-4 text-sm outline-none transition-all disabled:opacity-50"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase tracking-widest text-gray-400 mb-2">Atmosphere / Theme</label>
                  <div className="grid grid-cols-4 gap-2">
                    {(['amber', 'blue', 'warm', 'classic'] as const).map(t => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setRoomThemeInput(t)}
                        className={`py-2 px-2 text-xs font-mono uppercase rounded border transition-all ${roomThemeInput === t ? 'border-[#f26419] bg-[#f26419]/20 text-white font-medium' : 'border-white/10 bg-white/5 text-gray-400 hover:border-white/20'}`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase tracking-widest text-gray-400 mb-2">Room Privacy</label>
                  <select 
                    value={roomPrivacyInput}
                    disabled={isCreatingRoom}
                    onChange={(e) => setRoomPrivacyInput(e.target.value as any)}
                    className="w-full bg-[#090909] border border-white/10 focus:border-[#f26419] rounded-lg py-3 px-4 text-sm outline-none transition-all text-gray-300 disabled:opacity-50"
                  >
                    <option value="public">Public - Friends can see and join organically</option>
                    <option value="private">Private - Only with explicit invite link or code</option>
                  </select>
                </div>

                <button 
                  type="submit"
                  disabled={isCreatingRoom || !roomNameInput.trim()}
                  className="w-full py-3.5 bg-[#f26419] text-black rounded-full text-xs font-display font-medium uppercase tracking-widest hover:bg-white transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isCreatingRoom ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Creating Space...</span>
                    </>
                  ) : (
                    <span>Create and Launch</span>
                  )}
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Join Room Modal Overlay */}
      <AnimatePresence>
        {showJoinModal && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          >
            <motion.div 
              initial={{ scale: 0.95 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.95 }}
              className="bg-[#111111] border border-white/10 max-w-md w-full p-6 rounded-xl relative shadow-2xl"
            >
              <button 
                onClick={() => setShowJoinModal(false)}
                className="absolute top-4 right-4 p-1 text-gray-500 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>

              <h3 className="font-display text-xl font-light text-white mb-2" style={{ fontFamily: "'Instrument Serif', serif" }}>Join Gathering Room</h3>
              <p className="text-xs text-gray-400 font-light mb-4">Enter a 6-digit room code or invite token shared by a host.</p>

              {/* ROOMTEST Developer Helper Tip */}
              <div className="mb-4 py-2 px-3 border border-dashed border-[#f26419]/20 bg-[#f26419]/5 rounded-lg text-[10px] text-gray-400 font-mono flex items-center justify-between">
                <span>Testing Code:</span>
                <span className="text-[#f26419] font-bold">ROOMTEST</span>
              </div>

              {joinError && (
                <div className="mb-4 p-3 rounded-lg bg-red-950/40 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>{joinError}</span>
                </div>
              )}

              <form onSubmit={handleJoinRoom} className="space-y-4">
                <div>
                  <label className="block text-[10px] font-mono uppercase tracking-widest text-gray-400 mb-2">Room Code / Token</label>
                  <input 
                    type="text" 
                    required
                    disabled={isJoiningRoom}
                    placeholder="e.g. ABC123, room ID, or invite link"
                    value={roomIdInput}
                    onChange={(e) => setRoomIdInput(e.target.value)}
                    className="w-full bg-[#090909] border border-white/10 focus:border-[#f26419] rounded-lg py-3 px-4 text-sm font-mono tracking-wide outline-none transition-all placeholder:text-gray-600 disabled:opacity-50"
                  />
                </div>

                <button 
                  type="submit"
                  disabled={isJoiningRoom || !roomIdInput.trim()}
                  className="w-full py-3.5 bg-[#f26419] text-black rounded-full text-xs font-display font-medium uppercase tracking-widest hover:bg-white transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isJoiningRoom ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Verifying Token...</span>
                    </>
                  ) : (
                    <span>Request Entrance</span>
                  )}
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Gemini Vibe Assistant Modal */}
      <VibeAssistantModal 
        isOpen={showVibeModal}
        onClose={() => setShowVibeModal(false)}
        onSelectMedia={() => { const r = premiumRoomsList[0]?.id; if (r) onSelectRoom(r); else setShowCreateModal(true); }}
        onAddToQueue={() => { const r = premiumRoomsList[0]?.id; if (r) onSelectRoom(r); else setShowCreateModal(true); }}
      />

      {/* Photo Lightbox Modal */}
      {selectedMemory && (
        <PhotoLightboxModal 
          memory={selectedMemory}
          memoriesList={memoriesList}
          onClose={() => setSelectedMemory(null)}
          onSelectMemory={(m) => setSelectedMemory(m)}
          onAddMemory={(newM) => setMemoriesList(prev => [newM, ...prev])}
        />
      )}

      {/* Media Library Modal */}
      <MediaLibraryModal 
        isOpen={showMediaLibraryModal}
        onClose={() => setShowMediaLibraryModal(false)}
      />

      {/* Social & Friends Modal */}
      <SocialModal
        isOpen={showSocialModal}
        onClose={() => setShowSocialModal(false)}
        initialTab={socialModalTab}
        onNavigateToRoom={(roomId) => onSelectRoom(roomId)}
      />

      {/* Inspected User Profile Modal */}
      {inspectUser && (
        <UserProfileModal
          user={inspectUser}
          onClose={() => setInspectUser(null)}
        />
      )}

    </div>
  );
}
