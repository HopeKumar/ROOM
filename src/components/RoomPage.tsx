import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import Hls from 'hls.js';
import { 
  Play, Pause, Volume2, VolumeX, Maximize, ScreenShare, Sparkles, Send, 
  Tv, MessageSquare, Users, Edit3, Pin, HelpCircle, Layers, Settings, LogOut,
  Mic, MicOff, Video, Video as Cam, VideoOff as CamOff, Disc, Gamepad2, ChevronRight, Check,
  Trash2, Plus, ArrowLeft, ArrowRight, Wand2, Sliders, Vote, ListVideo, Link,
  Image as ImageIcon, Smile, Trophy, Music, Radio, ShieldCheck, Wifi, Copy, Share2, Film, AlertCircle, Monitor, Loader2
} from 'lucide-react';
import { 
  Page, User, ChatMessage, StickyNote, Poll, MediaItem, FloatingReaction,
  GroupVote, GroupVoteOption, MemberAudioControl, WatchlistItem, QueueItem, SharedMemory, Room, RoomMember, RoomConnectionStatus
} from '../types';
import { useAuth } from '../contexts/AuthContext';
import PhotoLightboxModal from './PhotoLightboxModal';
import VibeAssistantModal from './VibeAssistantModal';
import FloatingReactions from './FloatingReactions';
import WatchNextVotingWidget from './WatchNextVotingWidget';
import LiveCameraFeed from './LiveCameraFeed';
import SpatialAudioControlPopover from './SpatialAudioControlPopover';
import CustomStreamModal from './CustomStreamModal';
import WatchlistQueueDrawer from './WatchlistQueueDrawer';
import SpotifySoundcloudWidget from './SpotifySoundcloudWidget';
import ScreenShareView, { ScreenSharerInfo } from './ScreenShareView';
import { CollaborativeWhiteboard } from './CollaborativeWhiteboard';
import SocialModal from './SocialModal';
import NotificationCenter from './NotificationCenter';
import { UnifiedMediaPlayer, UnifiedMediaPlayerRef } from './player';
import { formatMediaTime } from '../lib/media';
import { useSynchronizedPlayback } from '../hooks/useSynchronizedPlayback';
import { useLiveKitRoom } from '../hooks/useLiveKitRoom';
import { 
  subscribeToRoom, subscribeToRoomMembers, joinRoom, leaveRoom,
  setMemberOnline, setMemberOffline, updateMemberHeartbeat,
  isMemberActive, formatLastSeen, HEARTBEAT_INTERVAL_MS, STALE_PRESENCE_THRESHOLD_MS,
  subscribeToChat, 
  sendChatMessage, sendChatMessageFirestore, subscribeToReactions, sendRoomReaction,
  subscribeToWatchlist, addToWatchlist, removeFromWatchlist,
  subscribeToQueue, addToQueue, removeFromQueue, moveQueueItemInFirestore, advanceQueue,
  setActiveMediaInFirestore, subscribeToVoteSession, castVoteInFirestore, nominateCandidateOptionInFirestore, initializeRoomVotingSession,
  createNewVotingSessionInFirestore, endVotingSessionInFirestore,
  subscribeToMemories, addMemoryFirestore 
} from '../lib/firebase';

interface RoomPageProps {
  roomId: string;
  onNavigate: (page: Page) => void;
}

export default function RoomPage({ roomId, onNavigate }: RoomPageProps) {
  const { currentUser, userProfile, isGuest, loading } = useAuth();
  const [isMembershipConfirmed, setIsMembershipConfirmed] = useState(false);

  // Real Room Document metadata & presence
  const [roomData, setRoomData] = useState<Room | null>(null);
  const [initStatus, setInitStatus] = useState<'LOADING' | 'READY' | 'NOT_FOUND' | 'ACCESS_DENIED' | 'ERROR'>('LOADING');
  const [initErrorMsg, setInitErrorMsg] = useState<string | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<RoomConnectionStatus>('connected');
  const [now, setNow] = useState<number>(Date.now());

  // Unified Media Player Reference & Authoritative Synchronized Playback
  const unifiedPlayerRef = useRef<UnifiedMediaPlayerRef>(null);

  const [authToken, setAuthToken] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (currentUser) {
      currentUser.getIdToken().then(t => setAuthToken(t)).catch(() => {});
    }
  }, [currentUser]);

  // Open host/admin access: Everyone in the room has host controls for testing playback & features
  const isHost = true;

  const {
    activeMedia,
    universalSource,
    playerStatus,
    isPlaying,
    currentTime,
    duration,
    playbackError,
    setPlaybackError,
    setPlayerStatus,
    handlePlayerPlay,
    handlePlayerPause,
    handlePlayerTimeUpdate,
    handlePlayerDurationChange,
    handlePlayerBuffering,
    handlePlayerReady,
    handlePlayerEnded,
    handlePlayerError,
    handlePlay,
    handlePause,
    handleSeek,
    handleSelectMedia,
    handleAdvanceQueueMedia
  } = useSynchronizedPlayback({
    roomId,
    roomData,
    currentUser,
    userProfile,
    isHost,
    playerRef: unifiedPlayerRef
  });

  const [activeMediaError, setActiveMediaError] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [theme, setTheme] = useState<'amber' | 'blue' | 'classic' | 'warm'>('amber');
  const [cinemaMode, setCinemaMode] = useState(false);

  // Set active media using synchronized playback hook
  const handleSelectActiveMedia = async (media: MediaItem, autoPlay = true) => {
    setActiveMediaError(null);
    await handleSelectMedia(media, autoPlay);
  };

  // Users presence state for video and audio
  const [users, setUsers] = useState<User[]>([
    currentUser ? {
      id: currentUser.uid,
      name: userProfile?.displayName || currentUser.displayName || 'You',
      avatar: userProfile?.photoURL || currentUser.photoURL || '',
      role: 'host',
      status: 'watching',
      color: '#f26419',
      bio: 'In room'
    } : {
      id: 'guest',
      name: 'Guest Member',
      avatar: '',
      role: 'member',
      status: 'watching',
      color: '#f26419',
      bio: 'Guest'
    }
  ]);

  const {
    connectionState: mediaConnectionState,
    isConfigured: isLiveKitConfigured,
    configurationError: liveKitConfigError,
    deviceError: liveKitDeviceError,
    participants: liveKitParticipants,
    localMicOn,
    localCamOn,
    localScreenShareOn,
    toggleMicrophone,
    toggleCamera,
    toggleScreenShare,
    setDeviceError: setLiveKitDeviceError
  } = useLiveKitRoom({
    roomId,
    user: currentUser,
    displayName: userProfile?.displayName || currentUser?.displayName || 'Room Member',
    initialMicOn: false,
    initialCamOn: false
  });

  // Active screen sharers derived from LiveKit SFU participant state
  const activeScreenSharers: ScreenSharerInfo[] = React.useMemo(() => {
    return liveKitParticipants
      .filter(p => p.isScreenSharing && p.screenShareTrack)
      .map(p => ({
        identity: p.identity,
        displayName: p.displayName,
        isLocal: p.isLocal,
        videoTrack: p.screenShareTrack,
        audioTrack: p.screenShareAudioTrack,
      }));
  }, [liveKitParticipants]);

  const [selectedSharerId, setSelectedSharerId] = useState<string | null>(null);

  const activeSharerId = React.useMemo(() => {
    if (selectedSharerId && activeScreenSharers.some(s => s.identity === selectedSharerId)) {
      return selectedSharerId;
    }
    return activeScreenSharers.length > 0 ? activeScreenSharers[0].identity : null;
  }, [selectedSharerId, activeScreenSharers]);

  const [activeStageTab, setActiveStageTab] = useState<'screen' | 'media'>('screen');

  // Automatically switch to screen share view when screen share starts
  useEffect(() => {
    if (activeScreenSharers.length > 0) {
      setActiveStageTab('screen');
    }
  }, [activeScreenSharers.length]);

  // Real-time Chat message feed state
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isChatLoading, setIsChatLoading] = useState(true);
  const [chatError, setChatError] = useState<string | null>(null);
  const [isSendingChat, setIsSendingChat] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const isAtBottomRef = useRef(true);
  const [hasNewMessagesBelow, setHasNewMessagesBelow] = useState(false);

  // Whiteboard drawing variables
  const [whiteboardMode, setWhiteboardMode] = useState(false);

  // Sticky Notes states
  const [stickies, setStickies] = useState<StickyNote[]>([]);
  const [newStickyText, setNewStickyText] = useState('');

  // Floating screen reactions state & throttler
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const lastReactionSentAt = useRef<number>(0);
  const sentReactionIdsRef = useRef<Set<string>>(new Set());

  const triggerLocalReaction = (emoji: string, senderName?: string, reactionId?: string) => {
    const id = reactionId || `react-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const newReaction: FloatingReaction = {
      id,
      emoji,
      x: Math.random() * 70 + 15,
      y: 100,
      scale: Math.random() * 0.4 + 0.9,
      rotation: (Math.random() - 0.5) * 30,
      senderName: senderName || userProfile?.displayName || currentUser?.displayName || 'Member',
    };
    
    setReactions(prev => [...prev.slice(-18), newReaction]);

    // Auto-cleanup after animation completes (3.2 seconds)
    setTimeout(() => {
      setReactions(prev => prev.filter(r => r.id !== id));
    }, 3200);
  };

  const handleSendReaction = (emoji: string) => {
    const now = Date.now();
    // Client-side throttle (max 1 reaction per 300ms)
    if (now - lastReactionSentAt.current < 300) return;
    lastReactionSentAt.current = now;

    const reactionId = `react-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    sentReactionIdsRef.current.add(reactionId);

    const senderDisplayName = userProfile?.displayName || currentUser?.displayName || 'You';

    // Show local animation immediately
    triggerLocalReaction(emoji, senderDisplayName, reactionId);

    // Broadcast reaction through Firestore to room members
    if (currentUser && !isGuest) {
      sendRoomReaction(roomId, currentUser, emoji, userProfile, reactionId).catch((err) => {
        console.warn('Error sending reaction:', err);
      });
    }
  };

  // Watch Next Group Vote state (realtime from Firestore)
  const [groupVote, setGroupVote] = useState<GroupVote>({
    id: 'active-session',
    question: 'What video should we stream next?',
    totalVotes: 0,
    options: [],
    endsInSeconds: 120,
  });

  const handleCastVote = async (optionId: string) => {
    // Optimistic local state update
    setGroupVote(prev => {
      const isRemoving = prev.userVotedOptionId === optionId;
      const updatedOpts = prev.options.map(opt => {
        if (opt.id === optionId) {
          return {
            ...opt,
            votes: isRemoving ? Math.max(0, opt.votes - 1) : opt.votes + 1,
            voters: isRemoving 
              ? opt.voters.filter(v => v !== (userProfile?.displayName || currentUser?.displayName || 'You'))
              : [...opt.voters, (userProfile?.displayName || currentUser?.displayName || 'You')]
          };
        } else if (opt.id === prev.userVotedOptionId) {
          return {
            ...opt,
            votes: Math.max(0, opt.votes - 1),
            voters: opt.voters.filter(v => v !== (userProfile?.displayName || currentUser?.displayName || 'You'))
          };
        }
        return opt;
      });

      return {
        ...prev,
        userVotedOptionId: isRemoving ? undefined : optionId,
        totalVotes: isRemoving ? Math.max(0, prev.totalVotes - 1) : (prev.userVotedOptionId ? prev.totalVotes : prev.totalVotes + 1),
        options: updatedOpts
      };
    });

    if (currentUser && !isGuest) {
      try {
        await castVoteInFirestore(roomId, currentUser, optionId, userProfile);
      } catch (err) {
        console.warn('Could not cast vote in Firestore:', err);
      }
    }
  };

  const handleSelectOptionToPlay = (option: GroupVoteOption) => {
    const media: MediaItem = {
      id: option.id,
      title: option.title,
      category: option.category as any,
      duration: option.duration,
      thumbnail: option.thumbnail || '',
      videoUrl: option.videoUrl || '',
      description: 'Voted option'
    };
    handleSelectActiveMedia(media, true);
  };

  const handleAddCandidateOption = async (title: string, category: string, videoUrl?: string) => {
    if (currentUser && !isGuest) {
      await nominateCandidateOptionInFirestore(roomId, currentUser, title, category, userProfile, undefined, videoUrl);
    }
  };

  const handleCreateNewPoll = async (question: string, options: { title: string; category: string; videoUrl?: string }[]) => {
    if (currentUser && !isGuest) {
      await createNewVotingSessionInFirestore(roomId, currentUser, question, options);
    }
  };

  const handleEndPoll = async () => {
    if (currentUser && !isGuest) {
      await endVotingSessionInFirestore(roomId, currentUser);
    }
  };

  // Watchlist & Playback Queue States (realtime from Firestore)
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [queue, setQueue] = useState<QueueItem[]>([]);

  const handleAddToWatchlist = async (media: MediaItem) => {
    if (currentUser && !isGuest) {
      try {
        await addToWatchlist(roomId, currentUser, media, userProfile);
      } catch (err) {
        console.warn('Could not add to watchlist in Firestore:', err);
      }
    } else {
      const newItem: WatchlistItem = {
        id: `w-${Date.now()}`,
        mediaId: media.id,
        media,
        title: media.title,
        category: media.category,
        duration: media.duration,
        thumbnail: media.thumbnail,
        videoUrl: media.videoUrl,
        addedBy: currentUser?.displayName || 'Guest',
        addedByAvatar: currentUser?.photoURL || '',
        addedAt: 'Just now'
      };
      setWatchlist(prev => [...prev, newItem]);
    }
  };

  const handleRemoveFromWatchlist = async (mediaId: string) => {
    if (currentUser && !isGuest) {
      try {
        await removeFromWatchlist(roomId, mediaId);
      } catch (err) {
        console.warn('Could not remove from watchlist in Firestore:', err);
      }
    } else {
      setWatchlist(prev => prev.filter(w => (w.mediaId || w.id) !== mediaId));
    }
  };

  const handleAddToQueue = async (media: MediaItem) => {
    if (currentUser && !isGuest) {
      try {
        await addToQueue(roomId, currentUser, media, userProfile);
      } catch (err) {
        console.warn('Could not add to queue in Firestore:', err);
      }
    } else {
      const newItem: QueueItem = {
        id: `q-${Date.now()}`,
        mediaId: media.id,
        media,
        title: media.title,
        category: media.category,
        duration: media.duration,
        thumbnail: media.thumbnail,
        videoUrl: media.videoUrl,
        position: queue.length + 1,
        addedBy: currentUser?.displayName || 'Guest',
        addedByUid: currentUser?.uid || 'guest',
        addedByAvatar: currentUser?.photoURL || '',
        addedAt: 'Just now'
      };
      setQueue(prev => [...prev, newItem]);
    }
  };

  const handleRemoveFromQueue = async (queueItemId: string) => {
    if (currentUser && !isGuest) {
      try {
        await removeFromQueue(roomId, queueItemId);
      } catch (err) {
        console.warn('Could not remove from queue in Firestore:', err);
      }
    } else {
      setQueue(prev => prev.filter(q => q.id !== queueItemId));
    }
  };

  const handleMoveQueueItem = async (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= queue.length) return;

    if (currentUser && !isGuest) {
      try {
        await moveQueueItemInFirestore(roomId, queue, index, targetIndex);
      } catch (err) {
        console.warn('Could not reorder queue in Firestore:', err);
      }
    } else {
      const copy = [...queue];
      const temp = copy[index];
      copy[index] = copy[targetIndex];
      copy[targetIndex] = temp;
      setQueue(copy);
    }
  };

  const handleAdvanceQueue = async () => {
    setActiveMediaError(null);
    await handleAdvanceQueueMedia();
  };

  const handlePlayQueueItemNow = async (item: QueueItem) => {
    await handleSelectActiveMedia(item.media, true);
    // Remove the played item from queue
    await handleRemoveFromQueue(item.id);
  };

  const handlePlayWatchlistItemNow = async (item: WatchlistItem) => {
    await handleSelectActiveMedia(item.media, true);
  };

  // Spatial Audio Member Controls state
  const [activeAudioMemberId, setActiveAudioMemberId] = useState<string | null>(null);
  const [audioControls, setAudioControls] = useState<Record<string, MemberAudioControl>>({
    'user-0': { userId: 'user-0', volume: 100, isMuted: false, spatialPan: 0, noiseSuppression: true, isSpeaking: false },
    'friend-1': { userId: 'friend-1', volume: 85, isMuted: false, spatialPan: -60, noiseSuppression: true, isSpeaking: true },
    'friend-2': { userId: 'friend-2', volume: 90, isMuted: false, spatialPan: 60, noiseSuppression: false, isSpeaking: false }
  });

  const handleUpdateMemberAudio = (userId: string, updated: Partial<MemberAudioControl>) => {
    setAudioControls(prev => ({
      ...prev,
      [userId]: { ...prev[userId], ...updated }
    }));
  };

  // Lightbox Memory & Gemini Vibe & Custom Stream & Social Modal toggles
  const [selectedMemory, setSelectedMemory] = useState<SharedMemory | null>(null);
  const [memoriesList, setMemoriesList] = useState<SharedMemory[]>([]);
  const [showVibeAssistantModal, setShowVibeAssistantModal] = useState(false);
  const [showCustomStreamModal, setShowCustomStreamModal] = useState(false);
  const [showSpotifyWidget, setShowSpotifyWidget] = useState(false);
  const [showSocialModal, setShowSocialModal] = useState(false);
  const [socialModalTab, setSocialModalTab] = useState<'friends' | 'requests' | 'search'>('friends');
  const [activeSidebarTab, setActiveSidebarTab] = useState<'chat' | 'voting' | 'queue' | 'memories'>('chat');

  // 1. Client-side Stale Presence Tick (Evaluates every 10s without writing to Firestore)
  useEffect(() => {
    const tick = setInterval(() => {
      setNow(Date.now());
    }, 10000);
    return () => clearInterval(tick);
  }, []);

  // 2. Network Online/Offline Listeners
  useEffect(() => {
    const handleOnline = () => {
      setConnectionStatus('connected');
      if (currentUser?.uid && !isGuest) {
        updateMemberHeartbeat(roomId, currentUser.uid).catch(() => {});
      }
    };
    const handleOffline = () => {
      setConnectionStatus('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [roomId, currentUser?.uid, isGuest]);

  // 2.5 Secure Room Joining & Membership Confirmation Flow
  useEffect(() => {
    if (loading) return;

    if (!currentUser) {
      setInitStatus('ACCESS_DENIED');
      setInitErrorMsg('You must be signed in to enter this room.');
      return;
    }

    let active = true;
    joinRoom(roomId, currentUser, userProfile)
      .then((res) => {
        if (!active) return;
        if (res.success) {
          setIsMembershipConfirmed(true);
          if (res.room) {
            setRoomData(res.room);
            setInitStatus('READY');
          }
        } else {
          const msg = res.error || '';
          if (msg.includes('not found') || msg.includes('unavailable')) {
            setInitStatus('NOT_FOUND');
          } else if (msg.includes('permission-denied') || msg.includes('access')) {
            setInitStatus('ACCESS_DENIED');
          } else {
            setInitStatus('ERROR');
            setInitErrorMsg(msg || 'An error occurred while joining the room.');
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        console.error('Failed to join room:', err);
        setInitStatus('ERROR');
        setInitErrorMsg(err?.message || 'Failed to join the room.');
      });

    return () => {
      active = false;
    };
  }, [roomId, currentUser, userProfile, loading]);

  // 3. Robust Presence Lifecycle & Heartbeat
  useEffect(() => {
    if (!currentUser?.uid || isGuest || !isMembershipConfirmed) return;

    // Set member online on entering room (idempotent)
    setMemberOnline(roomId, currentUser, userProfile).catch(() => {});

    // Periodic heartbeat (30 seconds) while tab is visible
    const heartbeatTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        updateMemberHeartbeat(roomId, currentUser.uid).catch(() => {});
      }
    }, HEARTBEAT_INTERVAL_MS);

    // Tab visibility recovery
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        updateMemberHeartbeat(roomId, currentUser.uid).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Pagehide / beforeunload fallback to mark offline
    const handlePageHide = () => {
      setMemberOffline(roomId, currentUser.uid).catch(() => {});
    };
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      clearInterval(heartbeatTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      // Mark member offline on unmount/navigation
      setMemberOffline(roomId, currentUser.uid).catch(() => {});
    };
  }, [roomId, currentUser?.uid, isGuest, userProfile]);

  // 4. Real-time Firestore Subscriptions
  useEffect(() => {
    if (!isMembershipConfirmed) return;

    // A. Room Document & Metadata
    const unsubRoomDoc = subscribeToRoom(
      roomId, 
      (remoteRoom) => {
        setConnectionStatus('connected');
        if (remoteRoom) {
          setRoomData(remoteRoom);
          setInitStatus('READY');
          if (remoteRoom.theme && remoteRoom.theme !== theme) {
            setTheme(remoteRoom.theme);
          }
        } else {
          setInitStatus('NOT_FOUND');
        }
      },
      (err: any) => {
        console.warn('Room subscription error:', err);
        setConnectionStatus('reconnecting');
        const msg = err?.message || '';
        if (msg.includes('permission-denied') || msg.includes('insufficient permissions')) {
          setInitStatus('ACCESS_DENIED');
        } else {
          setInitStatus('ERROR');
          setInitErrorMsg(msg || 'Failed to establish a secure connection with the room database.');
        }
      }
    );

    // B. Room Members Subcollection
    const unsubMembers = subscribeToRoomMembers(
      roomId, 
      (roomMembers) => {
        setConnectionStatus('connected');
        setMembers(roomMembers);
        if (roomMembers.length > 0) {
          const mappedUsers: User[] = roomMembers.map(m => {
            const isOwner = (roomData?.ownerId === m.uid) || (m.role === 'owner');
            const active = isMemberActive(m, Date.now());
            return {
              id: m.uid || m.userId || 'unknown',
              name: m.displayName || 'Member',
              avatar: m.photoURL || `https://api.dicebear.com/7.x/bottts/svg?seed=${m.uid || 'member'}`,
              role: isOwner ? 'host' : 'member',
              status: active ? 'watching' : 'offline',
              color: '#f26419',
              bio: active ? 'Active in room' : formatLastSeen(m.lastSeenAt)
            };
          });
          setUsers(mappedUsers);
        }
      },
      (err) => {
        console.warn('Members subscription error:', err);
        setConnectionStatus('reconnecting');
      }
    );

    // C. Room Subcollections (Chat, Reactions, Watchlist, Votes, Memories)
    const unsubChat = subscribeToChat(
      roomId, 
      (remoteMsgs) => {
        setMessages(remoteMsgs);
        setIsChatLoading(false);
        setChatError(null);
      },
      (err) => {
        console.warn('Chat subscription error:', err);
        setIsChatLoading(false);
        setChatError('Could not sync chat messages.');
      },
      75
    );

    const unsubReactions = subscribeToReactions(
      roomId,
      (remoteReact) => {
        // If this reaction was triggered locally by us, skip duplicate echo
        if (sentReactionIdsRef.current.has(remoteReact.id)) {
          sentReactionIdsRef.current.delete(remoteReact.id);
          return;
        }
        triggerLocalReaction(remoteReact.emoji, remoteReact.userDisplayName, remoteReact.id);
      },
      (err) => {
        console.warn('Reactions subscription error:', err);
      }
    );

    const unsubQueue = subscribeToQueue(roomId, (remoteQueue) => {
      setQueue(remoteQueue);
    });

    const unsubWatchlist = subscribeToWatchlist(roomId, (remoteWatchlist) => {
      setWatchlist(remoteWatchlist);
    });

    // Auto-initialize room voting session if it doesn't exist
    if (currentUser && !isGuest) {
      initializeRoomVotingSession(roomId, currentUser).catch((err) => {
        console.warn('Voting session initialization error:', err);
      });
    }

    const unsubVotes = subscribeToVoteSession(roomId, (remoteVote) => {
      if (remoteVote) {
        setGroupVote(remoteVote);
      }
    }, currentUser?.uid);

    const unsubMemories = subscribeToMemories((remoteMemories) => {
      setMemoriesList(remoteMemories);
    });

    return () => {
      unsubRoomDoc();
      unsubMembers();
      unsubChat();
      unsubReactions();
      unsubQueue();
      unsubWatchlist();
      unsubVotes();
      unsubMemories();
    };
  }, [roomId, roomData?.ownerId, currentUser?.uid, isMembershipConfirmed]);

  // Chat scroll observer & auto-scroll on new incoming messages
  const handleChatScroll = () => {
    if (!chatScrollRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = chatScrollRef.current;
    const isBottom = scrollHeight - scrollTop - clientHeight < 45;
    isAtBottomRef.current = isBottom;
    if (isBottom) {
      setHasNewMessagesBelow(false);
    }
  };

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTo({
        top: chatScrollRef.current.scrollHeight,
        behavior
      });
      isAtBottomRef.current = true;
      setHasNewMessagesBelow(false);
    }
  };

  useEffect(() => {
    if (isAtBottomRef.current) {
      scrollToBottom('smooth');
    } else if (messages.length > 0) {
      setHasNewMessagesBelow(true);
    }
  }, [messages]);

  const handleLeaveRoom = () => {
    // Navigate first
    onNavigate('DASHBOARD');

    // Cleanup second
    if (currentUser?.uid) {
      leaveRoom(roomId, currentUser.uid).catch((err) => {
        console.warn('Background leaveRoom cleanup error:', err);
      });
    }
  };

  const handleCopyInviteLink = () => {
    const code = roomData?.inviteCode || roomId;
    const link = `${window.location.origin}?invite=${code}`;
    navigator.clipboard.writeText(link);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  // Mini Games / Trivia widget
  const [triviaStep, setTriviaStep] = useState(0);
  const [selectedTriviaOption, setSelectedTriviaOption] = useState<number | null>(null);
  const [triviaScore, setTriviaScore] = useState(0);
  const triviaQuestions = [
    {
      q: "Which classic space film features the spacecraft 'Discovery One'?",
      options: ['Interstellar', '2001: A Space Odyssey', 'Solaris', 'Alien'],
      answer: 1,
    },
    {
      q: 'What type of cloud represents dense towering formations?',
      options: ['Cumulonimbus', 'Cirrus', 'Stratus', 'Altocumulus'],
      answer: 0,
    }
  ];

  // Floating AI companion state
  const [showAiCompanion, setShowAiCompanion] = useState(false);
  const [aiResponse, setAiResponse] = useState<string>('');
  const [isAiTyping, setIsAiTyping] = useState(false);

  // Subtitles sequence syncing
  const movieSubtitles = activeMedia?.subtitles || [];
  const [activeSubText, setActiveSubText] = useState('');

  // Subtitle matching based on synchronized video time
  useEffect(() => {
    const matchedSub = movieSubtitles.find(sub => currentTime >= sub.time && currentTime < sub.time + 8);
    setActiveSubText(matchedSub ? matchedSub.text : '');
  }, [currentTime, movieSubtitles]);



  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const textToSend = chatInput.trim();
    if (!textToSend || isSendingChat) return;

    if (!currentUser || isGuest) {
      setChatError('Please sign in with a registered account to chat.');
      return;
    }

    if (textToSend.length > 1000) {
      setChatError('Message cannot exceed 1,000 characters.');
      return;
    }

    setIsSendingChat(true);
    setChatError(null);
    setChatInput('');

    try {
      await sendChatMessage(roomId, currentUser, textToSend, userProfile);
      setTimeout(() => scrollToBottom('smooth'), 50);
    } catch (err: any) {
      console.error('Error sending chat message:', err);
      setChatError(err.message || 'Failed to send message. Please try again.');
      setChatInput(textToSend); // Restore unsent message
    } finally {
      setIsSendingChat(false);
    }
  };

  const getProgressPercent = () => (duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0);

  const getThemeShadow = () => {
    switch (theme) {
      case 'amber': return 'ambient-glow-orange';
      case 'blue': return 'ambient-glow-blue';
      case 'warm': return 'ambient-glow-orange';
      default: return 'ambient-glow-white';
    }
  };

  if ((initStatus === 'LOADING' && !isMembershipConfirmed) || loading || (currentUser && !isMembershipConfirmed && initStatus !== 'NOT_FOUND' && initStatus !== 'ACCESS_DENIED' && initStatus !== 'ERROR')) {
    const isJoining = !isMembershipConfirmed && currentUser;
    return (
      <div id="room_loading_stage" className="min-h-screen bg-[#07080d] text-[#f5f5f7] font-sans flex flex-col items-center justify-center p-6 relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(242,100,25,0.05)_0%,transparent_70%)] pointer-events-none" />
        <div className="flex flex-col items-center space-y-6 max-w-sm text-center relative z-10">
          <div className="relative">
            <div className="w-12 h-12 rounded-full border border-[#f26419]/20 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-[#f26419] animate-pulse" />
            </div>
            <div className="absolute inset-0 rounded-full border-2 border-t-[#f26419] border-r-transparent border-b-transparent border-l-transparent animate-spin" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xs font-mono uppercase tracking-widest text-[#f26419] font-bold">
              {isJoining ? 'Joining Room...' : 'Synchronizing Secure Beams'}
            </h2>
            <p className="text-xs text-gray-400 font-light leading-relaxed">
              {isJoining ? 'Establishing secure room membership credentials...' : 'Verifying your clubhouse credentials and establishing a real-time room connection...'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (initStatus === 'NOT_FOUND') {
    return (
      <div id="room_not_found_stage" className="min-h-screen bg-[#07080d] text-[#f5f5f7] font-sans flex flex-col items-center justify-center p-6 relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(239,68,68,0.03)_0%,transparent_70%)] pointer-events-none" />
        <div className="bg-[#111111]/80 border border-white/5 p-8 rounded-xl max-w-md w-full text-center space-y-6 relative z-10 shadow-2xl">
          <div className="w-12 h-12 rounded-full bg-red-950/40 border border-red-500/30 flex items-center justify-center text-red-400 mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h2 className="text-sm font-mono uppercase tracking-widest text-red-400 font-bold">Room Not Found</h2>
            <p className="text-xs text-gray-400 font-light leading-relaxed">This gathering room does not exist, has expired, or was archived by the host.</p>
          </div>
          <button
            onClick={handleLeaveRoom}
            className="w-full py-3.5 bg-white/5 hover:bg-white/10 border border-white/10 text-white rounded-full text-xs font-display font-medium uppercase tracking-widest transition-colors flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Clubhouse</span>
          </button>
        </div>
      </div>
    );
  }

  if (initStatus === 'ACCESS_DENIED') {
    return (
      <div id="room_access_denied_stage" className="min-h-screen bg-[#07080d] text-[#f5f5f7] font-sans flex flex-col items-center justify-center p-6 relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(242,100,25,0.03)_0%,transparent_70%)] pointer-events-none" />
        <div className="bg-[#111111]/80 border border-white/5 p-8 rounded-xl max-w-md w-full text-center space-y-6 relative z-10 shadow-2xl">
          <div className="w-12 h-12 rounded-full bg-orange-950/40 border border-orange-500/30 flex items-center justify-center text-orange-400 mx-auto">
            <AlertCircle className="w-6 h-6 text-[#f26419]" />
          </div>
          <div className="space-y-2">
            <h2 className="text-sm font-mono uppercase tracking-widest text-[#f26419] font-bold">Access Denied</h2>
            <p className="text-xs text-gray-400 font-light leading-relaxed">You do not have the required permissions to enter this space. Ensure your host has added you as a member or make sure you are logged in.</p>
          </div>
          <button
            onClick={handleLeaveRoom}
            className="w-full py-3.5 bg-[#f26419] hover:bg-orange-500 text-black rounded-full text-xs font-display font-medium uppercase tracking-widest transition-colors flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Clubhouse</span>
          </button>
        </div>
      </div>
    );
  }

  if (initStatus === 'ERROR') {
    return (
      <div id="room_error_stage" className="min-h-screen bg-[#07080d] text-[#f5f5f7] font-sans flex flex-col items-center justify-center p-6 relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(239,68,68,0.03)_0%,transparent_70%)] pointer-events-none" />
        <div className="bg-[#111111]/80 border border-white/5 p-8 rounded-xl max-w-md w-full text-center space-y-6 relative z-10 shadow-2xl">
          <div className="w-12 h-12 rounded-full bg-red-950/40 border border-red-500/30 flex items-center justify-center text-red-400 mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h2 className="text-sm font-mono uppercase tracking-widest text-red-400 font-bold">Connection Failed</h2>
            <p className="text-xs text-gray-500 font-light leading-relaxed font-mono bg-black/30 p-3 rounded-lg border border-white/5 select-all overflow-x-auto text-left">
              {initErrorMsg || 'A secure channel could not be established with Firestore.'}
            </p>
          </div>
          <button
            onClick={handleLeaveRoom}
            className="w-full py-3.5 bg-white/5 hover:bg-white/10 border border-white/10 text-white rounded-full text-xs font-display font-medium uppercase tracking-widest transition-colors flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Clubhouse</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div id="room_layout_root" className="min-h-screen bg-transparent text-[#f5f5f7] font-sans overflow-x-hidden flex flex-col">
      
      {/* Header */}
      <header id="room_header" className="px-6 py-4 bg-[#0d0f17]/70 backdrop-blur-md border-b border-white/5 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <button 
            onClick={handleLeaveRoom}
            className="p-1.5 hover:bg-[#111111] rounded-sm text-gray-400 hover:text-white transition-all"
            title="Back to Clubhouse"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-full bg-[#f26419] flex items-center justify-center font-display font-bold text-black text-xs tracking-wider">
              R
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[9px] uppercase tracking-widest text-[#f26419]">Active Room</span>
                {roomData?.inviteCode && (
                  <button
                    onClick={handleCopyInviteLink}
                    title="Click to copy invite link"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#f26419]/10 border border-[#f26419]/30 text-[9px] font-mono text-[#f26419] hover:bg-[#f26419]/20 transition-all"
                  >
                    <span>#{roomData.inviteCode}</span>
                    {copiedCode ? <Check className="w-2.5 h-2.5 text-green-400" /> : <Copy className="w-2.5 h-2.5" />}
                  </button>
                )}
              </div>
              <h2 className="font-display text-sm font-medium tracking-wide text-white leading-none">
                {roomData?.name || 'Loading Room...'}
              </h2>
            </div>
          </div>
        </div>

        {/* Mid room info & Gemini Smart Vibe Launcher */}
        <div className="hidden lg:flex items-center gap-3">
          {/* Real Connection Status Indicator */}
          <div 
            id="room_connection_indicator"
            className={`px-3 py-1.5 rounded-full text-xs font-mono flex items-center gap-2 transition-all ${
              connectionStatus === 'connected' 
                ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400'
                : connectionStatus === 'reconnecting'
                ? 'bg-amber-500/10 border border-amber-500/30 text-amber-400'
                : 'bg-red-500/10 border border-red-500/30 text-red-400'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${
              connectionStatus === 'connected' 
                ? 'bg-emerald-400 animate-pulse' 
                : connectionStatus === 'reconnecting' 
                ? 'bg-amber-400 animate-ping' 
                : 'bg-red-400'
            }`} />
            <span className="uppercase font-semibold tracking-wider text-[10px]">
              {connectionStatus === 'connected' ? 'Connected' : connectionStatus === 'reconnecting' ? 'Reconnecting...' : 'Offline'}
            </span>
          </div>

          <button 
            onClick={() => {
              setSocialModalTab('friends');
              setShowSocialModal(true);
            }}
            className="px-3.5 py-1.5 rounded-full bg-[#f26419]/10 hover:bg-[#f26419] hover:text-black text-[#f26419] border border-[#f26419]/30 text-xs font-semibold flex items-center gap-2 transition-all"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Invite Friends</span>
          </button>

          <button 
            onClick={() => setShowSpotifyWidget(!showSpotifyWidget)}
            className="px-3.5 py-1.5 rounded-full bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 border border-orange-500/30 text-xs font-semibold flex items-center gap-2 transition-all"
          >
            <Music className="w-3.5 h-3.5 text-[#f26419] animate-spin" />
            <span>Spotify & SoundCloud</span>
          </button>

          <button 
            onClick={() => setShowVibeAssistantModal(true)}
            className="px-3.5 py-1.5 rounded-full bg-[#f26419]/20 hover:bg-[#f26419] border border-[#f26419]/40 text-[#f26419] hover:text-white text-xs font-semibold flex items-center gap-2 transition-all shadow-lg"
          >
            <Wand2 className="w-3.5 h-3.5 animate-pulse" />
            <span>Gemini Vibe Assistant</span>
          </button>

          <button
            onClick={() => setShowCustomStreamModal(true)}
            className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-medium flex items-center gap-2 transition-all border border-white/10"
          >
            <Link className="w-3.5 h-3.5 text-[#f26419]" />
            <span>Custom Stream Input</span>
          </button>
        </div>

        {/* Right Header Options */}
        <div className="flex items-center gap-4">
          {/* Theme Selector */}
          <div className="flex items-center gap-2 px-2.5 py-1.5 bg-[#111111] border border-[#1b1b1b] rounded-sm">
            <Layers className="w-3.5 h-3.5 text-gray-500" />
            <span className="text-[10px] font-mono uppercase text-gray-400">Theme:</span>
            <div className="flex gap-1.5">
              <button onClick={() => setTheme('amber')} className={`w-3 h-3 rounded-full bg-[#f26419] ${theme === 'amber' ? 'ring-2 ring-white scale-110' : ''}`} title="Amber" />
              <button onClick={() => setTheme('blue')} className={`w-3 h-3 rounded-full bg-[#0070f3] ${theme === 'blue' ? 'ring-2 ring-white scale-110' : ''}`} title="Blue" />
              <button onClick={() => setTheme('warm')} className={`w-3 h-3 rounded-full bg-orange-400 ${theme === 'warm' ? 'ring-2 ring-white scale-110' : ''}`} title="Warm" />
              <button onClick={() => setTheme('classic')} className={`w-3 h-3 rounded-full bg-gray-500 ${theme === 'classic' ? 'ring-2 ring-white scale-110' : ''}`} title="Classic" />
            </div>
          </div>

          <button 
            onClick={handleLeaveRoom}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-red-950/20 border border-red-900/40 text-red-400 hover:bg-red-900 hover:text-white transition-all rounded-sm text-xs"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Leave</span>
          </button>
        </div>
      </header>

      {/* Main Grid Layout */}
      <div className={`flex-grow grid ${cinemaMode ? 'grid-cols-1 lg:grid-cols-4' : 'grid-cols-1 lg:grid-cols-5'} p-4 md:p-6 gap-6 items-stretch`}>
        
        {/* LEFT COLUMN: Participants with Live Webcams & Spatial Audio */}
        {!cinemaMode && (
          <div id="room_participants_col" className="lg:col-span-1 flex flex-col gap-4">
            
            <div className="bg-[#111111] border border-[#1b1b1b] p-4 rounded-sm space-y-4 flex-grow flex flex-col">
              <div className="flex justify-between items-center border-b border-[#1b1b1b] pb-3">
                <span className="text-xs font-mono uppercase tracking-widest text-gray-400">
                  Members ({members.length > 0 ? members.length : users.length})
                </span>
                <span className="text-[10px] bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 px-1.5 py-0.5 rounded-sm uppercase tracking-wider font-mono">
                  {members.length > 0 ? members.filter(m => isMemberActive(m, now)).length : users.length} Active
                </span>
              </div>

              {/* Roster with Live Camera Feeds, Presence Badges, and Spatial Audio popovers */}
              <div className="space-y-4 overflow-y-auto max-h-[calc(100vh-280px)] pr-1">
                {users.map(user => {
                  const isSelf = user.id === currentUser?.uid || user.id === 'user-0';
                  const liveKitParticipant = liveKitParticipants.find(p => p.identity === user.id) || (isSelf ? liveKitParticipants.find(p => p.isLocal) : undefined);
                  const audioCtrl = audioControls[user.id] || { userId: user.id, volume: 100, isMuted: false, spatialPan: 0, noiseSuppression: true, isSpeaking: false };
                  const memberDoc = members.find(m => m.uid === user.id);
                  const active = memberDoc ? isMemberActive(memberDoc, now) : (user.status === 'watching');
                  const isHost = (roomData?.ownerId === user.id) || (memberDoc?.role === 'owner') || (user.role === 'host');
                  const lastSeenText = memberDoc ? formatLastSeen(memberDoc.lastSeenAt) : 'Online';

                  const isCamOn = isSelf 
                    ? localCamOn 
                    : (liveKitParticipant ? liveKitParticipant.isCamOn : true);
                  
                  const isMicMuted = isSelf 
                    ? !localMicOn 
                    : (liveKitParticipant ? !liveKitParticipant.isMicOn : audioCtrl.isMuted);

                  const isScreenSharing = liveKitParticipant ? liveKitParticipant.isScreenSharing : (isSelf && localScreenShareOn);

                  return (
                    <div key={user.id} className="relative group rounded-xl overflow-hidden aspect-video border border-[#1b1b1b] bg-[#0d0f17]">
                      <LiveCameraFeed 
                        userName={user.name}
                        userAvatar={user.avatar}
                        isLocalUser={isSelf}
                        isCamOn={isCamOn}
                        isMicMuted={isMicMuted}
                        isScreenSharing={isScreenSharing}
                        videoTrack={liveKitParticipant?.videoTrack || null}
                        deviceError={isSelf ? liveKitDeviceError : null}
                        onToggleCam={toggleCamera}
                        onToggleMic={toggleMicrophone}
                      />

                      {/* Participant Status Bar Overlay */}
                      <div className="absolute bottom-2 left-2 z-20 flex items-center gap-1.5 pointer-events-none">
                        {isHost && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[9px] font-mono uppercase font-bold tracking-wider">
                            Host
                          </span>
                        )}
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-mono flex items-center gap-1 ${
                          active 
                            ? 'bg-emerald-950/60 border border-emerald-500/40 text-emerald-400' 
                            : 'bg-gray-900/70 border border-gray-700 text-gray-400'
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-emerald-400 animate-pulse' : 'bg-gray-500'}`} />
                          <span>{active ? 'Active' : lastSeenText}</span>
                        </span>
                      </div>

                      {/* Spatial Audio Toggler Button on Member Overlay */}
                      <div className="absolute top-2 right-2 z-20">
                        <button 
                          onClick={() => setActiveAudioMemberId(activeAudioMemberId === user.id ? null : user.id)}
                          className="p-1 rounded-lg bg-black/60 hover:bg-black/90 text-gray-300 hover:text-white border border-white/10 backdrop-blur-md"
                          title="Spatial Audio & Mute Controls"
                        >
                          <Sliders className="w-3.5 h-3.5" />
                        </button>

                        {/* Spatial Audio Popover */}
                        {activeAudioMemberId === user.id && (
                          <SpatialAudioControlPopover 
                            userName={user.name}
                            userAvatar={user.avatar}
                            audioControl={audioCtrl}
                            onUpdateControl={(updated) => handleUpdateMemberAudio(user.id, updated)}
                            onClose={() => setActiveAudioMemberId(null)}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Quick Peer Toggles */}
            <div className="bg-[#111111] border border-[#1b1b1b] p-3 rounded-sm flex justify-around">
              <button 
                onClick={toggleMicrophone}
                className={`p-2.5 rounded-sm transition-colors ${localMicOn ? 'bg-[#1b1b1b] text-white hover:bg-white hover:text-black' : 'bg-red-950/30 border border-red-900/50 text-red-500 hover:bg-red-900/40'}`}
                title={localMicOn ? "Mute Microphone" : "Unmute Microphone"}
              >
                {localMicOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
              </button>
              <button 
                onClick={toggleCamera}
                className={`p-2.5 rounded-sm transition-colors ${localCamOn ? 'bg-[#1b1b1b] text-white hover:bg-white hover:text-black' : 'bg-red-950/30 border border-red-900/50 text-red-500 hover:bg-red-900/40'}`}
                title={localCamOn ? "Disable Camera" : "Enable Camera"}
              >
                {localCamOn ? <Cam className="w-4 h-4" /> : <CamOff className="w-4 h-4" />}
              </button>
              <button 
                onClick={() => {
                  if (isGuest) {
                    setLiveKitDeviceError('Sign in with a user account to share your screen.');
                    return;
                  }
                  toggleScreenShare();
                }}
                className={`p-2.5 rounded-sm transition-all flex items-center gap-1.5 ${
                  localScreenShareOn 
                    ? 'bg-red-500/20 border border-red-500/50 text-red-400 animate-pulse' 
                    : 'bg-[#1b1b1b] text-gray-400 hover:text-white border border-transparent'
                }`}
                title={localScreenShareOn ? "Stop Sharing Screen" : "Share Screen"}
              >
                <ScreenShare className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* CENTER COLUMN: Interactive Cinema Player Canvas */}
        <div className="lg:col-span-3 flex flex-col gap-4">
          
          {/* LiveKit Configuration & Device Status Banners */}
          {!isLiveKitConfigured && liveKitConfigError && (
            <div className="bg-amber-950/80 border border-amber-500/40 text-amber-200 px-3.5 py-2.5 rounded-sm text-xs flex items-center justify-between shadow-xl backdrop-blur-md">
              <div className="flex items-center gap-2">
                <Wifi className="w-4 h-4 text-amber-400 shrink-0 animate-pulse" />
                <span><strong>Voice & Video SFU Status:</strong> {liveKitConfigError}</span>
              </div>
            </div>
          )}

          {liveKitDeviceError && (
            <div className="bg-red-950/80 border border-red-500/40 text-red-200 px-3.5 py-2.5 rounded-sm text-xs flex items-center justify-between shadow-xl backdrop-blur-md">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{liveKitDeviceError}</span>
              </div>
              <button onClick={() => setLiveKitDeviceError(null)} className="text-red-400 hover:text-white text-xs font-bold">✕</button>
            </div>
          )}
          
          <div 
            id="cinema_player_container" 
            className={`bg-[#111111] border border-[#1b1b1b] rounded-sm relative overflow-hidden flex flex-col justify-between flex-grow transition-all duration-300 ${getThemeShadow()}`}
          >
            {/* Active Media Host Permission & Playback Error Banner */}
            {(activeMediaError || playbackError) && (
              <div className="absolute top-14 left-4 right-4 z-40 bg-red-950/90 border border-red-500/50 text-red-300 px-3.5 py-2 rounded-xl text-xs flex items-center justify-between shadow-2xl backdrop-blur-md">
                <span className="font-medium">{activeMediaError || playbackError}</span>
                <button onClick={() => { setActiveMediaError(null); setPlaybackError(null); }} className="text-red-400 hover:text-white ml-2 text-xs font-bold">✕</button>
              </div>
            )}

            {/* Stage Mode Toggle Tabs (When Screen Share is Active alongside Cinema Reels) */}
            {activeScreenSharers.length > 0 && activeMedia && (
              <div className="absolute top-4 left-4 z-40 flex items-center gap-1.5 p-1 rounded-lg bg-black/80 backdrop-blur-md border border-white/10 shadow-xl">
                <button
                  onClick={() => setActiveStageTab('screen')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 ${
                    activeStageTab === 'screen'
                      ? 'bg-[#f26419] text-white shadow'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Screen Share ({activeScreenSharers.length})</span>
                </button>
                <button
                  onClick={() => setActiveStageTab('media')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 ${
                    activeStageTab === 'media'
                      ? 'bg-[#f26419] text-white shadow'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <Tv className="w-3.5 h-3.5" />
                  <span>Cinema Reel</span>
                </button>
              </div>
            )}

            {/* Top player panel info (when not in screen share view or mode tab is media) */}
            {(activeScreenSharers.length === 0 || activeStageTab === 'media') && (
              <div className="absolute top-4 left-4 right-4 z-30 flex justify-between items-center pointer-events-none">
                <div className="flex items-center gap-2">
                  <div className="bg-[#090909]/75 backdrop-blur-md border border-[#1b1b1b] px-3 py-1.5 rounded-sm flex items-center gap-2">
                    <Disc className="w-3.5 h-3.5 text-[#f26419] animate-spin" />
                    <span className="text-[10px] font-mono tracking-widest text-white uppercase">
                      {activeMedia?.category || 'LOBBY'} MODE
                    </span>
                  </div>

                  {activeMedia && (
                    <div className="bg-black/60 backdrop-blur-md border border-white/10 px-2.5 py-1 rounded-sm flex items-center gap-1.5">
                      {playerStatus === 'loading' && (
                        <span className="text-[10px] font-mono text-amber-400 flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Loading player...</span>
                        </span>
                      )}
                      {playerStatus === 'playing' && (
                        <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                          <span>Playing</span>
                        </span>
                      )}
                      {playerStatus === 'paused' && (
                        <span className="text-[10px] font-mono text-gray-400">
                          Paused
                        </span>
                      )}
                      {playerStatus === 'buffering' && (
                        <span className="text-[10px] font-mono text-amber-400 flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Buffering...</span>
                        </span>
                      )}
                      {playerStatus === 'ready' && (
                        <span className="text-[10px] font-mono text-blue-400">
                          Ready
                        </span>
                      )}
                      {playerStatus === 'error' && (
                        <span className="text-[10px] font-mono text-red-400">
                          Player Error
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pointer-events-auto">
                  {activeScreenSharers.length > 0 && (
                    <div className="bg-[#f26419]/20 border border-[#f26419] px-3 py-1 rounded-full text-[9px] font-mono text-[#f26419] tracking-widest uppercase flex items-center gap-1.5 animate-pulse">
                      <Monitor className="w-3.5 h-3.5" />
                      <span>
                        {activeScreenSharers.some(s => s.isLocal) 
                          ? 'You are sharing screen' 
                          : `${activeScreenSharers[0].displayName} sharing screen`}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Video Stage or Empty Stage Lobby or Screen Share View */}
            <div className="relative flex-grow flex items-center justify-center min-h-[340px]">
              {activeScreenSharers.length > 0 && activeStageTab === 'screen' ? (
                <ScreenShareView 
                  sharers={activeScreenSharers}
                  activeSharerId={activeSharerId}
                  onSelectSharer={setSelectedSharerId}
                  onStopSharing={toggleScreenShare}
                />
              ) : activeMedia && activeMedia.videoUrl ? (
                <UnifiedMediaPlayer
                  ref={unifiedPlayerRef}
                  source={universalSource}
                  isHost={isHost}
                  initialTime={currentTime}
                  autoPlay={roomData ? Boolean(roomData.isPlaying) : isPlaying}
                  isMuted={isMuted}
                  authToken={authToken}
                  roomId={roomId}
                  onPlay={handlePlayerPlay}
                  onPause={handlePlayerPause}
                  onTimeUpdate={handlePlayerTimeUpdate}
                  onDurationChange={handlePlayerDurationChange}
                  onBuffering={handlePlayerBuffering}
                  onReady={handlePlayerReady}
                  onEnded={handleAdvanceQueue}
                  onError={handlePlayerError}
                  onPlayerStatusChange={setPlayerStatus}
                />
              ) : (
                <div id="room_ready_empty_state" className="flex flex-col items-center justify-center text-center p-8 space-y-5 max-w-md my-auto bg-[#111111]/80 border border-white/5 rounded-lg">
                  <div className="w-14 h-14 rounded-full bg-[#f26419]/10 border border-[#f26419]/30 flex items-center justify-center text-[#f26419] mb-1">
                    <Sparkles className="w-6 h-6 animate-pulse" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-white font-display uppercase tracking-wider">YOUR ROOM IS READY</h3>
                    <p className="text-xs text-gray-400">Invite friends and add something to watch.</p>
                  </div>
                  <div className="grid grid-cols-2 gap-3.5 w-full pt-3">
                    <button
                      onClick={() => setShowVibeAssistantModal(true)}
                      className="px-4 py-2.5 bg-[#f26419] hover:bg-orange-500 text-black rounded-lg text-xs font-display font-medium uppercase tracking-widest transition-colors flex items-center justify-center gap-1.5"
                    >
                      <Film className="w-3.5 h-3.5" />
                      <span>Add Media</span>
                    </button>
                    <button
                      onClick={() => setShowCustomStreamModal(true)}
                      className="px-4 py-2.5 bg-[#111111] hover:bg-white/5 border border-white/10 text-white rounded-lg text-xs font-display font-medium uppercase tracking-widest transition-colors flex items-center justify-center gap-1.5"
                    >
                      <Link className="w-3.5 h-3.5 text-[#f26419]" />
                      <span>Add Stream</span>
                    </button>
                    <button
                      onClick={() => {
                        setSocialModalTab('friends');
                        setShowSocialModal(true);
                      }}
                      className="px-4 py-2.5 bg-[#111111] hover:bg-white/5 border border-white/10 text-white rounded-lg text-xs font-display font-medium uppercase tracking-widest transition-colors flex items-center justify-center gap-1.5"
                    >
                      <Users className="w-3.5 h-3.5 text-[#f26419]" />
                      <span>Invite Friends</span>
                    </button>
                    <button
                      onClick={handleLeaveRoom}
                      className="px-4 py-2.5 bg-[#111111] hover:bg-red-950/20 border border-red-900/30 text-red-400 rounded-lg text-xs font-display font-medium uppercase tracking-widest transition-colors flex items-center justify-center gap-1.5"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Clubhouse</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Real-time Flying Screen Reactions Overlay */}
              <FloatingReactions reactions={reactions} />

              {/* Collaborative Real-time Whiteboard Overlay Layer */}
              {whiteboardMode && roomId && (
                <div className="absolute inset-0 z-30 p-2 bg-[#07080d]/85 backdrop-blur-sm">
                  <CollaborativeWhiteboard 
                    roomId={roomId}
                    currentUser={currentUser}
                    isOwner={isHost}
                    isGuest={isGuest}
                    onClose={() => setWhiteboardMode(false)}
                  />
                </div>
              )}

              {/* Draggable Sticky Notes */}
              <div className="absolute inset-0 pointer-events-none z-20">
                {stickies.map(sticky => (
                  <div 
                    key={sticky.id}
                    style={{ left: `${sticky.x}%`, top: `${sticky.y}%` }}
                    className={`absolute p-2 rounded-sm border ${sticky.color} pointer-events-auto max-w-[120px] shadow-lg flex flex-col gap-1 cursor-move`}
                  >
                    <span className="text-[10px] font-sans text-white leading-tight font-light">{sticky.text}</span>
                    <button 
                      onClick={() => setStickies(stickies.filter(s => s.id !== sticky.id))}
                      className="text-[9px] font-mono text-gray-500 hover:text-red-400 self-end"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>



              {/* Subtitles */}
              {activeSubText && (
                <div className="absolute bottom-16 left-1/2 -translate-x-1/2 bg-black/80 px-4 py-2 border border-[#1b1b1b] rounded-sm text-xs text-white max-w-lg text-center z-10 font-display tracking-wide shadow-2xl">
                  {activeSubText}
                </div>
              )}

              {/* Real-time Emoji Reactions Bar over Video Stage */}
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/70 backdrop-blur-md border border-white/10 shadow-2xl">
                {['🔥', '❤️', '😮', '😂', '🎉', '🍿', '🎵', '✨', '👏'].map((emoji) => (
                  <button
                    key={emoji}
                    onClick={() => handleSendReaction(emoji)}
                    className="text-lg hover:scale-130 hover:-translate-y-1 transition-all p-1 active:scale-95"
                    title={`Send ${emoji} reaction`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>

            {/* Bottom Controls Bar */}
            <div className="bg-[#090909]/95 backdrop-blur-md border-t border-[#1b1b1b] p-4 flex flex-col gap-3 relative z-30">
              
              {/* Timeline Track bar */}
              <div className="relative group">
                <div className="h-1.5 w-full bg-[#1b1b1b] rounded-full cursor-pointer overflow-hidden" onClick={(e) => {
                  if (duration <= 0) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  const targetTime = Math.floor(pct * duration);
                  handleSeek(targetTime);
                }}>
                  <div 
                    style={{ width: `${getProgressPercent()}%` }}
                    className="h-full bg-[#f26419] rounded-full transition-all" 
                  />
                </div>
                <span className="absolute right-0 -top-5 text-[9px] font-mono text-gray-500">
                  {formatMediaTime(currentTime)} / {formatMediaTime(duration)}
                </span>
              </div>

              {/* Button controllers */}
              <div className="flex justify-between items-center flex-wrap gap-2">
                <div className="flex items-center gap-3">
                  <button 
                    onClick={() => isPlaying ? handlePause() : handlePlay()}
                    className="w-8 h-8 rounded-full bg-[#f26419] hover:bg-white flex items-center justify-center text-black hover:scale-105 transition-all"
                    title={isPlaying ? "Pause" : "Play"}
                  >
                    {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
                  </button>

                  <button 
                    onClick={() => setIsMuted(!isMuted)}
                    className="text-gray-400 hover:text-white transition-colors"
                  >
                    {isMuted ? <VolumeX className="w-4 h-4 text-red-500" /> : <Volume2 className="w-4 h-4" />}
                  </button>

                  <div className="h-4 w-[1px] bg-gray-800" />

                  <button 
                    onClick={() => setWhiteboardMode(!whiteboardMode)}
                    className={`flex items-center gap-1.5 px-2 py-1 border text-[10px] font-mono tracking-wider rounded-sm transition-all uppercase ${whiteboardMode ? 'bg-[#f26419]/20 border-[#f26419] text-[#f26419]' : 'border-[#262626] text-gray-400 hover:text-white'}`}
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>Whiteboard</span>
                  </button>

                  <button 
                    onClick={() => setCinemaMode(!cinemaMode)}
                    className={`flex items-center gap-1.5 px-2 py-1 border text-[10px] font-mono tracking-wider rounded-sm transition-all uppercase ${cinemaMode ? 'bg-[#0070f3]/20 border-[#0070f3] text-[#0070f3]' : 'border-[#262626] text-gray-400 hover:text-white'}`}
                  >
                    <span>Cinema Mode</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => setShowCustomStreamModal(true)}
                    className="px-2.5 py-1 rounded bg-[#111111] hover:bg-white/10 border border-[#1b1b1b] text-xs text-gray-300 hover:text-white flex items-center gap-1.5 transition-all"
                  >
                    <Link className="w-3.5 h-3.5 text-[#f26419]" />
                    <span>Custom URL</span>
                  </button>

                  <select 
                    value={activeMedia?.id || ''}
                    onChange={(e) => {
                      const selected = watchlist.find(w => w.media.id === e.target.value)?.media || queue.find(q => q.media.id === e.target.value)?.media;
                      if (selected) {
                        handleSelectActiveMedia(selected, true);
                      }
                    }}
                    className="bg-[#111111] border border-[#1b1b1b] text-xs py-1 px-2.5 rounded-sm text-gray-300 outline-none cursor-pointer"
                  >
                    <option value="" disabled>Choose from queue...</option>
                    {watchlist.map(item => (
                      <option key={item.id} value={item.media.id}>{item.media.title}</option>
                    ))}
                    {queue.map(item => (
                      <option key={item.id} value={item.media.id}>{item.media.title}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* Cinema Reels Catalog Row */}
          <div className="bg-[#111111] border border-[#1b1b1b] p-4 rounded-sm space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-[10px] font-mono uppercase tracking-widest text-[#0070f3] flex items-center gap-1.5">
                <Tv className="w-3 h-3 text-[#0070f3]" />
                <span>Queue & Watchlist Streams</span>
              </span>
              <span className="text-[10px] font-mono text-gray-500">{watchlist.length + queue.length} items</span>
            </div>
            
            {watchlist.length === 0 && queue.length === 0 ? (
              <div className="text-center py-6 text-xs text-gray-500">No streams in queue. Add items or use Custom URL.</div>
            ) : (
              <div className="flex gap-4 overflow-x-auto pb-1.5 scrollbar-thin scrollbar-thumb-gray-800 scrollbar-track-transparent">
                {watchlist.map(item => {
                  const mediaObj = item.media || ({} as Partial<MediaItem>);
                  const itemThumbnail = mediaObj.thumbnail || item.thumbnail || '';
                  const itemTitle = mediaObj.title || item.title || 'Untitled Stream';
                  const itemCategory = mediaObj.category || item.category || 'Media';
                  const itemId = mediaObj.id || item.mediaId || item.id;
                  const isActive = activeMedia?.id === itemId;
                  return (
                    <div 
                      key={item.id}
                      onClick={() => {
                        const targetMedia: MediaItem = item.media || {
                          id: itemId,
                          title: itemTitle,
                          category: itemCategory as any,
                          duration: item.duration || 'Stream',
                          thumbnail: itemThumbnail,
                          videoUrl: item.videoUrl || '',
                          description: item.description || ''
                        };
                        handleSelectActiveMedia(targetMedia, true);
                      }}
                      className={`flex-shrink-0 w-44 rounded-sm overflow-hidden border cursor-pointer transition-all duration-300 relative group ${isActive ? 'border-[#f26419] shadow-[0_0_12px_rgba(242,100,25,0.2)]' : 'border-[#1b1b1b] hover:border-gray-600'}`}
                    >
                      <div className="aspect-[16/9] relative w-full overflow-hidden bg-black/40 flex items-center justify-center">
                        {itemThumbnail ? (
                          <img 
                            referrerPolicy="no-referrer" 
                            src={itemThumbnail} 
                            alt={itemTitle} 
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" 
                          />
                        ) : (
                          <Video className="w-8 h-8 text-gray-600" />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent opacity-85" />
                        {isActive && (
                          <div className="absolute top-2 right-2 bg-[#f26419] p-0.5 rounded-full text-black flex items-center justify-center">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </div>
                        )}
                      </div>
                      <div className="p-2 bg-[#090909]">
                        <h5 className="text-[11px] font-medium text-white truncate leading-tight group-hover:text-[#f26419] transition-colors">{itemTitle}</h5>
                        <span className="text-[8px] font-mono text-gray-500 uppercase tracking-widest block mt-0.5">{itemCategory}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Interactive Feature Widgets (Whiteboard / Sticky Board) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {whiteboardMode ? (
              <div className="bg-[#111111] border border-[#f26419]/30 p-4 rounded-sm space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#f26419] animate-pulse" />
                    <span className="text-xs font-mono uppercase tracking-widest text-[#f26419] font-semibold">Whiteboard Active On Stage</span>
                  </div>
                  <button 
                    onClick={() => setWhiteboardMode(false)}
                    className="px-2.5 py-1 bg-[#1b1b1b] hover:bg-[#262626] text-gray-300 hover:text-white border border-[#262626] rounded-sm text-[10px] font-mono uppercase tracking-wider transition-all"
                  >
                    Minimize Board
                  </button>
                </div>
                <p className="text-xs text-gray-400">
                  Collaborative drawing is active. Real-time strokes synchronize instantly across all room participants.
                </p>
              </div>
            ) : (
              <div className="bg-[#111111] border border-[#1b1b1b] p-4 rounded-sm space-y-3">
                <span className="text-[10px] font-mono uppercase tracking-widest text-[#f26419] block">Interactive Sticky Board</span>
                <form onSubmit={(e) => {
                  e.preventDefault();
                  if (!newStickyText.trim()) return;
                  const newNote: StickyNote = {
                    id: Math.random().toString(),
                    text: newStickyText,
                    color: 'bg-amber-900/30 border-amber-500/50',
                    x: Math.random() * 50 + 15,
                    y: Math.random() * 40 + 15
                  };
                  setStickies([...stickies, newNote]);
                  setNewStickyText('');
                }} className="flex gap-2">
                  <input 
                    type="text"
                    required
                    placeholder="Type a sticky note and pin it..."
                    value={newStickyText}
                    onChange={(e) => setNewStickyText(e.target.value)}
                    className="flex-grow bg-[#090909] border border-[#1b1b1b] text-xs py-2 px-3 rounded-sm outline-none text-gray-300"
                  />
                  <button 
                    type="submit"
                    className="px-3 py-2 bg-[#f26419] text-black text-xs font-mono uppercase tracking-widest hover:bg-white transition-all rounded-sm"
                  >
                    Pin note
                  </button>
                </form>
              </div>
            )}

            {/* Quick Memory Lightbox Trigger Card */}
            <div className="bg-[#111111] border border-[#1b1b1b] p-4 rounded-sm flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-bold text-xs text-white">Event Lightbox Gallery</h4>
                  <p className="text-[11px] text-gray-400">{memoriesList.length} shared memory snapshots</p>
                </div>
              </div>
              <button 
                onClick={() => setSelectedMemory(memoriesList[0])}
                className="px-3 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-all shadow-lg shadow-purple-600/20"
              >
                <span>Open Memory</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Sidebar with Tabs (Chat, Voting Poll, Queue, Memories) */}
        <div id="room_chat_col" className="lg:col-span-1 flex flex-col gap-4">
          
          {/* Sidebar Tab Navigation Bar */}
          <div className="bg-[#111111] border border-[#1b1b1b] p-1 rounded-sm flex items-center justify-between text-[11px] font-semibold">
            <button 
              onClick={() => setActiveSidebarTab('chat')}
              className={`flex-1 py-1.5 rounded text-center transition-all flex items-center justify-center gap-1 ${
                activeSidebarTab === 'chat' ? 'bg-[#f26419] text-white' : 'text-gray-400 hover:text-white'
              }`}
            >
              <MessageSquare className="w-3 h-3" /> Chat
            </button>
            <button 
              onClick={() => setActiveSidebarTab('voting')}
              className={`flex-1 py-1.5 rounded text-center transition-all flex items-center justify-center gap-1 ${
                activeSidebarTab === 'voting' ? 'bg-[#f26419] text-white' : 'text-gray-400 hover:text-white'
              }`}
            >
              <Vote className="w-3 h-3" /> Voting
            </button>
            <button 
              onClick={() => setActiveSidebarTab('queue')}
              className={`flex-1 py-1.5 rounded text-center transition-all flex items-center justify-center gap-1 ${
                activeSidebarTab === 'queue' ? 'bg-[#f26419] text-white' : 'text-gray-400 hover:text-white'
              }`}
            >
              <ListVideo className="w-3 h-3" /> Queue
            </button>
          </div>

          {/* Active Tab Content */}
          {activeSidebarTab === 'voting' && (
            <WatchNextVotingWidget 
              currentVote={groupVote}
              isHost={isHost}
              onCastVote={handleCastVote}
              onSelectOptionToPlay={handleSelectOptionToPlay}
              onAddCandidateOption={handleAddCandidateOption}
              onCreateNewPoll={handleCreateNewPoll}
              onEndPoll={handleEndPoll}
              onAddOptionToQueue={(option) => {
                const media: MediaItem = {
                  id: option.id,
                  title: option.title,
                  category: option.category as any,
                  duration: option.duration,
                  thumbnail: option.thumbnail || '',
                  videoUrl: option.videoUrl || '',
                  description: 'Voted option'
                };
                handleAddToQueue(media);
              }}
            />
          )}

          {activeSidebarTab === 'queue' && (
            <WatchlistQueueDrawer 
              queue={queue}
              watchlist={watchlist}
              activeMedia={activeMedia}
              isHost={isHost}
              onPlayItemNow={(media) => handleSelectActiveMedia(media, true)}
              onRemoveQueueItem={handleRemoveFromQueue}
              onRemoveWatchlistItem={handleRemoveFromWatchlist}
              onMoveUp={(index) => handleMoveQueueItem(index, 'up')}
              onMoveDown={(index) => handleMoveQueueItem(index, 'down')}
              onAddWatchlistToQueue={(item) => handleAddToQueue(item.media)}
              onAdvanceQueue={handleAdvanceQueue}
              onOpenCustomStream={() => setShowCustomStreamModal(true)}
            />
          )}

          {activeSidebarTab === 'chat' && (
            <>
              {/* Smart AI Companion */}
              <div className="bg-[#111111] border border-[#1b1b1b] p-4 rounded-sm">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#f26419] animate-pulse" />
                    <span className="text-xs font-display font-medium text-white tracking-wide">ROOM AI Companion</span>
                  </div>
                  <button 
                    onClick={() => setShowAiCompanion(!showAiCompanion)}
                    className="text-[10px] text-gray-500 hover:text-white uppercase font-mono"
                  >
                    {showAiCompanion ? 'Close' : 'Ask'}
                  </button>
                </div>

                <AnimatePresence>
                  {showAiCompanion ? (
                    <motion.div 
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="space-y-3"
                    >
                      <div className="p-3 bg-[#090909] border border-[#1b1b1b] text-[11px] text-gray-300 rounded-sm leading-relaxed">
                        {isAiTyping ? (
                          <span className="animate-pulse">Thinking & matching cues...</span>
                        ) : aiResponse ? (
                          aiResponse
                        ) : (
                          "Hi! I can generate custom trivia, suggest the next video track, or give you stats about current members."
                        )}
                      </div>
                    </motion.div>
                  ) : (
                    <p className="text-[11px] text-gray-500 font-light leading-relaxed">Ask our AI companion to generate cinematic recommendations or interactive movie trivia instantly.</p>
                  )}
                </AnimatePresence>
              </div>

              {/* Social Active Chat Feed */}
              <div className="bg-[#111111] border border-[#1b1b1b] rounded-sm flex-grow flex flex-col justify-between overflow-hidden min-h-[350px] relative">
                
                {/* Chat Header */}
                <div className="p-3 border-b border-[#1b1b1b] flex items-center justify-between bg-[#111111]">
                  <div className="flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-[#f26419]" />
                    <span className="text-xs font-mono uppercase tracking-widest text-white">Live Room Chat</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {connectionStatus === 'connected' ? (
                      <span className="text-[9px] font-mono text-emerald-400 flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        Live
                      </span>
                    ) : (
                      <span className="text-[9px] font-mono text-amber-400 flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                        {connectionStatus === 'offline' ? 'Offline' : 'Reconnecting'}
                      </span>
                    )}
                    <span className="text-[10px] font-mono text-gray-500">
                      {messages.length} msg{messages.length === 1 ? '' : 's'}
                    </span>
                  </div>
                </div>

                {/* Error Banner */}
                {chatError && (
                  <div className="px-3 py-1.5 bg-red-950/40 border-b border-red-900/50 text-red-400 text-[10px] font-mono flex items-center justify-between">
                    <span>{chatError}</span>
                    <button 
                      onClick={() => setChatError(null)} 
                      className="text-red-400 hover:text-white px-1 text-xs"
                      title="Dismiss error"
                    >
                      ×
                    </button>
                  </div>
                )}

                {/* Messages Stream Container */}
                <div 
                  ref={chatScrollRef}
                  onScroll={handleChatScroll}
                  className="p-3 space-y-3 flex-grow overflow-y-auto max-h-[360px] relative scrollbar-thin scrollbar-thumb-gray-800 scrollbar-track-transparent"
                >
                  {isChatLoading ? (
                    <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center p-4 text-gray-500">
                      <div className="w-5 h-5 border-2 border-[#f26419] border-t-transparent rounded-full animate-spin mb-2" />
                      <span className="text-xs font-mono text-gray-400">Connecting to room chat...</span>
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center p-6 text-gray-500">
                      <MessageSquare className="w-8 h-8 stroke-[1.2] text-[#f26419]/40 mb-2" />
                      <p className="text-xs font-medium text-gray-300">No messages yet</p>
                      <p className="text-[11px] text-gray-500 mt-1 max-w-[200px]">
                        Send a message to kick off the conversation with everyone watching!
                      </p>
                    </div>
                  ) : (
                    messages.map((msg) => {
                      const isOwn = currentUser && (msg.senderId === currentUser.uid || msg.sender === (userProfile?.displayName || currentUser.displayName));
                      return (
                        <div 
                          key={msg.id} 
                          className={`space-y-1 transition-colors rounded p-1.5 ${
                            isOwn ? 'bg-white/[0.03] border-l-2 border-[#f26419]/60 pl-2' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <img 
                                referrerPolicy="no-referrer" 
                                src={msg.avatar} 
                                alt={msg.sender} 
                                className="w-5 h-5 rounded-full object-cover border border-white/10" 
                              />
                              <span className={`text-xs font-medium ${isOwn ? 'text-[#f26419]' : 'text-white'}`}>
                                {msg.sender}
                              </span>
                              {isOwn && (
                                <span className="text-[9px] font-mono text-gray-500 bg-[#1b1b1b] px-1 rounded-xs">
                                  You
                                </span>
                              )}
                            </div>
                            <span className="text-[9px] font-mono text-gray-500">{msg.timestamp}</span>
                          </div>
                          <p className="text-xs text-gray-300 font-light pl-7 leading-relaxed break-words whitespace-pre-wrap">
                            {msg.text}
                          </p>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Floating "New Messages" Jump Pill */}
                {hasNewMessagesBelow && (
                  <button
                    onClick={() => scrollToBottom('smooth')}
                    className="absolute bottom-16 left-1/2 -translate-x-1/2 px-3 py-1 bg-[#f26419] text-black text-[10px] font-mono font-bold rounded-full shadow-lg flex items-center gap-1 hover:bg-white hover:scale-105 transition-all z-20 cursor-pointer"
                  >
                    <span>New messages ↓</span>
                  </button>
                )}

                {/* Chat Composer Form */}
                <form onSubmit={handleSendChat} className="p-3 border-t border-[#1b1b1b] bg-[#090909] flex gap-2">
                  <input 
                    type="text"
                    required
                    maxLength={1000}
                    disabled={isSendingChat || connectionStatus === 'offline'}
                    placeholder={
                      connectionStatus === 'offline' 
                        ? 'Chat unavailable while offline...' 
                        : isGuest 
                          ? 'Sign in with an account to chat...' 
                          : 'Say something to the room...'
                    }
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    className="flex-grow bg-[#111111] border border-[#1b1b1b] text-xs py-2 px-3 rounded-sm outline-none text-gray-300 focus:border-[#f26419] disabled:opacity-50"
                  />
                  <button 
                    type="submit"
                    disabled={isSendingChat || !chatInput.trim() || connectionStatus === 'offline' || isGuest}
                    className="p-2 bg-[#f26419] text-black rounded-sm hover:bg-white transition-all disabled:opacity-40 disabled:hover:bg-[#f26419]"
                    title="Send message"
                  >
                    {isSendingChat ? (
                      <div className="w-3.5 h-3.5 border-2 border-black border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                  </button>
                </form>
              </div>
            </>
          )}

        </div>
      </div>

      {/* Lightbox Modal */}
      {selectedMemory && (
        <PhotoLightboxModal 
          memory={selectedMemory}
          memoriesList={memoriesList}
          onClose={() => setSelectedMemory(null)}
          onSelectMemory={(m) => setSelectedMemory(m)}
          onAddMemory={(newM) => setMemoriesList(prev => [newM, ...prev])}
        />
      )}

      {/* Gemini Vibe Assistant Modal */}
      <VibeAssistantModal 
        isOpen={showVibeAssistantModal}
        onClose={() => setShowVibeAssistantModal(false)}
        onSelectMedia={(media) => handleSelectActiveMedia(media, true)}
        onAddToQueue={(media) => handleAddToQueue(media)}
      />

      {/* Custom Stream Input Modal */}
      <CustomStreamModal 
        isOpen={showCustomStreamModal}
        onClose={() => setShowCustomStreamModal(false)}
        onSelectMedia={(media) => handleSelectActiveMedia(media, true)}
        onAddToQueue={(media) => handleAddToQueue(media)}
        onAddToWatchlist={(media) => handleAddToWatchlist(media)}
      />

      {/* Spotify & SoundCloud Audio Widget */}
      <SpotifySoundcloudWidget 
        isOpen={showSpotifyWidget}
        onClose={() => setShowSpotifyWidget(false)}
      />

      {/* Social & Friends Modal (With Active Room Context for One-Click Invites) */}
      <SocialModal
        isOpen={showSocialModal}
        onClose={() => setShowSocialModal(false)}
        initialTab={socialModalTab}
        activeRoomId={roomId}
        activeRoomName={roomData?.name || 'Room'}
        activeInviteCode={roomData?.inviteCode}
      />

    </div>
  );
}
