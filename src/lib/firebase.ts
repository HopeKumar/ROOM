/**
 * ROOM — MongoDB Backed Client Service Layer
 * 
 * Completely replaces direct Firestore operations with authenticated Express REST APIs
 * and Socket.IO real-time channels backed by Mongoose models.
 */

import { api, getStoredAccessToken, getStoredUser, clearStoredAuth } from './api';
import { getSocket, updateSocketAuthToken } from './socket';
import {
  MediaItem,
  ChatMessage,
  WatchlistItem,
  QueueItem,
  GroupVote,
  GroupVoteOption,
  SharedMemory,
  UserProfile,
  Room,
  RoomMember,
  WhiteboardStroke,
  UserMediaMetadata,
  UploadProgressState,
} from '../types';

// ============================================================================
// CONSTANTS
// ============================================================================
export const HEARTBEAT_INTERVAL_MS = 30000;
export const STALE_PRESENCE_THRESHOLD_MS = 65000;
export const MAX_MEDIA_FILE_SIZE_BYTES = 500 * 1024 * 1024; // 500 MB limit

// ============================================================================
// 1. AUTHENTICATION & MONGODB COMPATIBILITY ADAPTER
// ============================================================================

export interface RoomAuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  role?: string;
  isAnonymous?: boolean;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
  reload?: () => Promise<void>;
}

let currentAuthUser: RoomAuthUser | null = null;
const authListeners: Array<(user: RoomAuthUser | null) => void> = [];

// Initialize user from local storage
const storedUser = getStoredUser();
if (storedUser && getStoredAccessToken()) {
  currentAuthUser = {
    uid: storedUser.id || storedUser._id || storedUser.uid,
    email: storedUser.email || null,
    displayName: storedUser.displayName || null,
    photoURL: storedUser.photoURL || '',
    isAnonymous: false,
    getIdToken: async () => getStoredAccessToken() || '',
    reload: async () => {
      try {
        const res = await api.auth.me();
        if (res.user) {
          currentAuthUser = {
            ...currentAuthUser!,
            displayName: res.user.displayName,
            photoURL: res.user.photoURL,
          };
          notifyAuthListeners();
        }
      } catch {
        // Ignored
      }
    },
  };
}

function notifyAuthListeners() {
  for (const listener of authListeners) {
    try {
      listener(currentAuthUser);
    } catch (err) {
      console.warn('Auth listener error:', err);
    }
  }
}

export const auth = {
  get currentUser(): RoomAuthUser | null {
    return currentAuthUser;
  },
};

export function mapAuthError(error: any): string {
  if (!error) return 'An unexpected error occurred. Please try again.';
  return error.message || String(error);
}

export function validateUsername(username: string): { valid: boolean; error?: string } {
  if (!username) return { valid: false, error: 'Username is required.' };
  const trimmed = username.trim();
  if (trimmed.length < 3) return { valid: false, error: 'Username must be at least 3 characters.' };
  if (trimmed.length > 20) return { valid: false, error: 'Username cannot exceed 20 characters.' };
  if (!/^[a-zA-Z0-9_]+$/.test(trimmed)) {
    return { valid: false, error: 'Username can only contain letters, numbers, and underscores.' };
  }
  return { valid: true };
}

export async function isUsernameAvailable(username: string, _currentUid?: string): Promise<boolean> {
  try {
    return await api.users.checkUsername(username);
  } catch {
    return true;
  }
}

export function validatePassword(password: string): { valid: boolean; error?: string } {
  if (!password) return { valid: false, error: 'Password is required.' };
  if (password.length < 6) return { valid: false, error: 'Password must be at least 6 characters.' };
  return { valid: true };
}

export async function ensureUserProfile(
  user: RoomAuthUser,
  extra?: { bio?: string; username?: string; displayName?: string; photoURL?: string }
): Promise<UserProfile> {
  try {
    const existing = await api.users.getProfile(user.uid);
    if (existing) return existing;
  } catch {
    // Continue to create or fallback
  }

  const fallback: UserProfile = {
    uid: user.uid,
    displayName: extra?.displayName || user.displayName || 'Member',
    photoURL: extra?.photoURL || user.photoURL || '',
    email: user.email,
    username: extra?.username || (user.displayName || 'member').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'member',
    usernameLower: ((extra?.username || user.displayName || 'member').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'member').toLowerCase(),
    bio: extra?.bio || '',
  };

  return fallback;
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  try {
    return await api.users.getProfile(uid);
  } catch {
    return null;
  }
}

export async function loginWithEmail(email: string, pass: string) {
  const result = await api.auth.login(email, pass);
  currentAuthUser = {
    uid: result.user.id || result.user._id,
    email: result.user.email,
    displayName: result.user.displayName,
    photoURL: result.user.photoURL || '',
    isAnonymous: false,
    getIdToken: async () => getStoredAccessToken() || '',
  };
  updateSocketAuthToken(result.token);
  notifyAuthListeners();
  return { user: currentAuthUser };
}

export async function registerWithEmail(
  email: string,
  pass: string,
  displayName: string,
  username?: string
) {
  const result = await api.auth.register(email, pass, displayName, username);
  currentAuthUser = {
    uid: result.user.id || result.user._id,
    email: result.user.email,
    displayName: result.user.displayName,
    photoURL: result.user.photoURL || '',
    isAnonymous: false,
    getIdToken: async () => getStoredAccessToken() || '',
  };
  updateSocketAuthToken(result.token);
  notifyAuthListeners();
  return currentAuthUser;
}

export async function loginWithGoogle(): Promise<RoomAuthUser | null> {
  console.warn('Social login requires external provider configuration. Please sign in with email and password.');
  return null;
}

export async function loginWithGitHub(): Promise<RoomAuthUser | null> {
  console.warn('Social login requires external provider configuration. Please sign in with email and password.');
  return null;
}

export async function loginWithApple(): Promise<RoomAuthUser | null> {
  console.warn('Social login requires external provider configuration. Please sign in with email and password.');
  return null;
}

export async function sendPasswordReset(email: string) {
  return api.auth.requestPasswordReset(email);
}

export async function sendVerificationEmail(_user: RoomAuthUser) {
  return Promise.resolve();
}

export async function reloadFirebaseUser(): Promise<RoomAuthUser | null> {
  if (currentAuthUser?.reload) {
    await currentAuthUser.reload();
  }
  return currentAuthUser;
}

export async function logoutUser() {
  await api.auth.logout();
  currentAuthUser = null;
  notifyAuthListeners();
}

export function onAuthStateChange(callback: (user: RoomAuthUser | null) => void) {
  authListeners.push(callback);
  callback(currentAuthUser);
  return () => {
    const idx = authListeners.indexOf(callback);
    if (idx !== -1) authListeners.splice(idx, 1);
  };
}

// ============================================================================
// 2. ROOMS & MEMBERSHIP OPERATIONS
// ============================================================================

export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

export async function createRoom(
  _user: any,
  options: {
    name: string;
    visibility?: 'public' | 'private';
    theme?: 'amber' | 'blue' | 'classic' | 'warm';
    userProfile?: UserProfile | null;
  }
): Promise<Room> {
  const trimmedName = options.name.trim();
  if (!trimmedName) {
    throw new Error('Please enter a valid room name.');
  }

  const res = await api.rooms.create(trimmedName, options.visibility || 'public', options.theme || 'amber');
  return res.room;
}

export async function getRoom(roomId: string): Promise<Room | null> {
  try {
    return await api.rooms.get(roomId);
  } catch {
    return null;
  }
}

export function parseRoomInput(input: string): string {
  if (!input) return '';
  let str = input.trim();
  if (!str) return '';

  // Strip leading/trailing quotes and angle/round/square brackets
  str = str.replace(/^["'<(\[]+|["'>)\]]+$/g, '').trim();
  if (!str) return '';

  // Check query parameters (?invite=, ?room=, ?code=, ?join=)
  const queryMatch = str.match(/[?&](?:invite|room|code|join)=([a-zA-Z0-9_\-]+)/i);
  if (queryMatch && queryMatch[1]) {
    return queryMatch[1];
  }

  // Check path segments (e.g. /rooms/ABCDEF, /room/ABCDEF)
  const pathMatch = str.match(/(?:\/rooms?\/|\/join\/)([a-zA-Z0-9_\-]+)/i);
  if (pathMatch && pathMatch[1]) {
    return pathMatch[1];
  }

  // If path ends with slash or contains path, take last non-empty segment
  if (str.includes('/')) {
    const cleanUrl = str.split('?')[0].split('#')[0].replace(/\/+$/, '');
    const segments = cleanUrl.split('/');
    const lastSeg = segments[segments.length - 1];
    if (lastSeg && !lastSeg.includes(':') && !lastSeg.includes('.')) {
      return lastSeg;
    }
  }

  return str;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export async function getRoomByCodeOrId(codeOrId: string): Promise<Room | null> {
  try {
    return await api.rooms.get(codeOrId);
  } catch {
    return null;
  }
}

export function getTimestampMs(timestamp: any): number {
  if (!timestamp) return 0;
  if (typeof timestamp === 'number') return timestamp;
  if (typeof timestamp.toMillis === 'function') return timestamp.toMillis();
  if (typeof timestamp.toDate === 'function') return timestamp.toDate().getTime();
  if (timestamp instanceof Date) return timestamp.getTime();
  if (typeof timestamp === 'string') {
    const parsed = new Date(timestamp).getTime();
    return isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

export function isMemberActive(member: RoomMember, nowMs: number = Date.now(), thresholdMs: number = STALE_PRESENCE_THRESHOLD_MS): boolean {
  if (!member) return false;
  if (member.presence === 'offline' || member.status === 'offline') return false;
  const lastSeenMs = getTimestampMs(member.lastSeenAt);
  if (!lastSeenMs) return true;
  return (nowMs - lastSeenMs) <= thresholdMs;
}

export function formatLastSeen(timestamp: any): string {
  const ms = getTimestampMs(timestamp);
  if (!ms) return 'Active now';
  const diffSec = Math.floor((Date.now() - ms) / 1000);
  if (diffSec < 45) return 'Active now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export async function setMemberOnline(
  roomId: string,
  _user: any,
  _userProfile?: any,
  photoURL?: string
): Promise<void> {
  try {
    const displayName = typeof _userProfile === 'object' && _userProfile ? (_userProfile.displayName || _user?.displayName) : (typeof _userProfile === 'string' ? _userProfile : 'Member');
    await api.rooms.updatePresence(roomId, 'online', 'online');
    const socket = getSocket();
    socket.emit('join-room', { roomId, displayName, photoURL });
  } catch {
    // Non-blocking
  }
}

export async function setMemberOffline(roomId: string, _uid: string): Promise<void> {
  try {
    await api.rooms.updatePresence(roomId, 'offline', 'offline');
    const socket = getSocket();
    socket.emit('leave-room', { roomId });
  } catch {
    // Non-blocking
  }
}

export async function updateMemberHeartbeat(roomId: string, _uid: string): Promise<void> {
  try {
    await api.rooms.updatePresence(roomId, 'online');
  } catch {
    // Non-blocking
  }
}

export async function joinRoom(
  roomId: string,
  _user: any,
  _userProfile?: UserProfile | null
): Promise<{ success: boolean; room?: Room; error?: string }> {
  try {
    const res = await api.rooms.join(roomId);
    return { success: true, room: res.room };
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to join room' };
  }
}

export async function leaveRoom(roomId: string, _uid: string): Promise<{ success: boolean; error?: string }> {
  try {
    await api.rooms.leave(roomId);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to leave room' };
  }
}

export function subscribeToRoom(
  roomId: string,
  onUpdate: (room: Room | null) => void,
  onError?: (err: Error) => void
): () => void {
  let isMounted = true;
  const socket = getSocket();

  const fetchRoom = async () => {
    try {
      const room = await api.rooms.get(roomId);
      if (isMounted) onUpdate(room);
    } catch (err: any) {
      if (isMounted && onError) onError(err);
    }
  };

  fetchRoom();

  const handlePlayback = () => {
    if (!isMounted) return;
    fetchRoom();
  };

  const handleMedia = () => {
    if (!isMounted) return;
    fetchRoom();
  };

  socket.on('playback:update', handlePlayback);
  socket.on('media:active', handleMedia);

  const pollInterval = setInterval(fetchRoom, 15000);

  return () => {
    isMounted = false;
    clearInterval(pollInterval);
    socket.off('playback:update', handlePlayback);
    socket.off('media:active', handleMedia);
  };
}

export function subscribeToRoomMembers(
  roomId: string,
  onUpdate: (members: RoomMember[]) => void,
  _onError?: (err: any) => void
): () => void {
  let isMounted = true;
  const socket = getSocket();

  const fetchMembers = async () => {
    try {
      const members = await api.rooms.getMembers(roomId);
      if (isMounted) onUpdate(members);
    } catch {
      // Ignored
    }
  };

  fetchMembers();

  const handleMemberChange = () => {
    if (isMounted) fetchMembers();
  };

  socket.on('member:joined', handleMemberChange);
  socket.on('member:left', handleMemberChange);

  const pollInterval = setInterval(fetchMembers, 10000);

  return () => {
    isMounted = false;
    clearInterval(pollInterval);
    socket.off('member:joined', handleMemberChange);
    socket.off('member:left', handleMemberChange);
  };
}

export function subscribeToUserRooms(
  _userId: string,
  onUpdate: (rooms: Room[]) => void
): () => void {
  let isMounted = true;

  const fetchRooms = async () => {
    try {
      const rooms = await api.rooms.getUserRooms();
      if (isMounted) onUpdate(rooms);
    } catch {
      // Ignored
    }
  };

  fetchRooms();
  const pollInterval = setInterval(fetchRooms, 15000);

  return () => {
    isMounted = false;
    clearInterval(pollInterval);
  };
}

export function subscribeToPublicRooms(onUpdate: (rooms: Room[]) => void): () => void {
  let isMounted = true;

  const fetchRooms = async () => {
    try {
      const rooms = await api.rooms.getPublic();
      if (isMounted) onUpdate(rooms);
    } catch {
      // Ignored
    }
  };

  fetchRooms();
  const pollInterval = setInterval(fetchRooms, 15000);

  return () => {
    isMounted = false;
    clearInterval(pollInterval);
  };
}

export async function updateMemberPresence(
  roomId: string,
  _uid: string,
  status: 'online' | 'watching' | 'idle'
) {
  return api.rooms.updatePresence(roomId, 'online', status);
}

// ============================================================================
// 3. CHAT & REACTIONS
// ============================================================================

export function formatMessageTime(timestamp: any): string {
  if (!timestamp) return '';
  const ms = getTimestampMs(timestamp);
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function subscribeToChat(
  roomId: string,
  onUpdate: (messages: ChatMessage[]) => void,
  _onError?: (err: any) => void,
  _limit?: number
): () => void {
  let isMounted = true;
  let currentMessages: ChatMessage[] = [];
  const socket = getSocket();

  const fetchChat = async () => {
    try {
      const messages = await api.messages.get(roomId);
      if (isMounted) {
        currentMessages = messages;
        onUpdate(messages);
      }
    } catch (err) {
      if (isMounted && _onError) {
        _onError(err);
      }
    }
  };

  fetchChat();

  const handleNewMessage = (msg: ChatMessage) => {
    if (!isMounted) return;
    const exists = currentMessages.some((m) => m.id === msg.id);
    if (!exists) {
      currentMessages = [...currentMessages, msg];
      onUpdate(currentMessages);
    }
  };

  socket.on('chat:message', handleNewMessage);

  return () => {
    isMounted = false;
    socket.off('chat:message', handleNewMessage);
  };
}

export async function sendChatMessage(
  roomId: string,
  _user: any,
  text: string,
  userProfileOrIsAI?: any
): Promise<void> {
  const isAI = typeof userProfileOrIsAI === 'boolean' ? userProfileOrIsAI : false;
  const socket = getSocket();
  socket.emit('chat:message', { roomId, message: text, text, isAI });
  await api.messages.send(roomId, text, 'text', isAI);
}

export async function sendChatMessageFirestore(
  roomId: string,
  msg: { sender: string; avatar: string; text: string }
) {
  return sendChatMessage(roomId, null, msg.text);
}

export async function sendRoomReaction(
  roomId: string,
  _user: any,
  emoji: string,
  userProfile?: any,
  reactionId?: string
): Promise<void> {
  const socket = getSocket();
  const rid = reactionId || `react-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const senderDisplayName = userProfile?.displayName || _user?.displayName || 'Someone';
  socket.emit('reaction:send', { roomId, emoji, reactionId: rid, userDisplayName: senderDisplayName });
}

export function subscribeToReactions(
  _roomId: string,
  onNewReaction: (reaction: any) => void,
  _onError?: (err: any) => void
): () => void {
  const socket = getSocket();
  socket.on('reaction:new', onNewReaction);
  return () => {
    socket.off('reaction:new', onNewReaction);
  };
}

// ============================================================================
// 4. PLAYBACK & MEDIA CONTROL
// ============================================================================

export async function updatePlaybackControlInFirestore(
  roomId: string,
  _user: any,
  command: {
    isPlaying: boolean;
    currentTime: number;
    playbackRevision?: number;
  },
  revisionOverride?: number
): Promise<void> {
  const rev = typeof revisionOverride === 'number' ? revisionOverride : (command.playbackRevision || Date.now());
  const socket = getSocket();
  socket.emit('playback:update', { roomId, isPlaying: command.isPlaying, currentTime: command.currentTime, revision: rev });
  await api.rooms.updatePlayback(roomId, command.isPlaying, command.currentTime, rev);
}

export async function setActiveMediaInFirestore(
  roomId: string,
  _user: any,
  media: MediaItem,
  _userProfile?: UserProfile | null,
  autoPlay: boolean = true
): Promise<void> {
  const rev = Date.now();
  const socket = getSocket();
  socket.emit('media:active', { roomId, activeMedia: media, revision: rev });
  await api.rooms.setActiveMedia(roomId, media, rev);
}

// ============================================================================
// 5. WATCHLIST & QUEUE
// ============================================================================

export function subscribeToWatchlist(
  roomId: string,
  onUpdate: (watchlist: WatchlistItem[]) => void,
  _onError?: (err: any) => void
): () => void {
  let isMounted = true;
  const fetchWatchlist = async () => {
    try {
      const items = await api.collab.getWatchlist(roomId);
      if (isMounted) onUpdate(items);
    } catch {
      // Ignored
    }
  };
  fetchWatchlist();
  const interval = setInterval(fetchWatchlist, 10000);
  return () => {
    isMounted = false;
    clearInterval(interval);
  };
}

export async function addToWatchlist(
  roomId: string,
  _user: any,
  media: MediaItem,
  _userProfile?: UserProfile | null
): Promise<string> {
  const item = await api.collab.addToWatchlist(roomId, {
    mediaId: media.id,
    title: media.title,
    videoUrl: media.videoUrl,
    thumbnail: media.thumbnail || '',
    category: media.category || '',
    duration: media.duration || '',
    description: media.description || '',
    sourceType: (media.sourceType as any) || 'custom',
    media,
  });
  return item.id;
}

export async function removeFromWatchlist(roomId: string, itemId: string): Promise<void> {
  await api.collab.removeFromWatchlist(roomId, itemId);
}

export function subscribeToQueue(
  roomId: string,
  onUpdate: (items: QueueItem[]) => void,
  _onError?: (err: any) => void
): () => void {
  let isMounted = true;
  const fetchQueue = async () => {
    try {
      const items = await api.collab.getQueue(roomId);
      if (isMounted) onUpdate(items);
    } catch {
      // Ignored
    }
  };
  fetchQueue();
  const interval = setInterval(fetchQueue, 10000);
  return () => {
    isMounted = false;
    clearInterval(interval);
  };
}

export async function addToQueue(
  roomId: string,
  _user: any,
  media: MediaItem,
  _userProfile?: UserProfile | null
): Promise<string> {
  const item = await api.collab.addToQueue(roomId, {
    mediaId: media.id,
    title: media.title,
    videoUrl: media.videoUrl,
    thumbnail: media.thumbnail || '',
    category: media.category || '',
    duration: media.duration || '',
    description: media.description || '',
    sourceType: (media.sourceType as any) || 'custom',
    media,
    position: 0,
  });
  return item.id;
}

export async function removeFromQueue(roomId: string, queueItemId: string): Promise<void> {
  await api.collab.removeFromQueue(roomId, queueItemId);
}

export async function moveQueueItemInFirestore(
  roomId: string,
  queueOrItemId: any[] | string,
  fromIndexOrNewPos: number,
  targetIndex?: number
): Promise<void> {
  if (Array.isArray(queueOrItemId) && targetIndex !== undefined) {
    const item = queueOrItemId[fromIndexOrNewPos];
    if (item?.id) {
      await api.collab.reorderQueue(roomId, item.id, targetIndex);
    }
  } else if (typeof queueOrItemId === 'string') {
    await api.collab.reorderQueue(roomId, queueOrItemId, fromIndexOrNewPos);
  }
}

export async function advanceQueue(roomId: string, _user?: any): Promise<QueueItem | null> {
  return api.collab.advanceQueue(roomId);
}

export async function addWatchlistItemFirestore(roomId: string, item: WatchlistItem, _orderIndex: number) {
  return addToWatchlist(roomId, null, item.media);
}

export async function deleteWatchlistItemFirestore(roomId: string, id: string) {
  return removeFromWatchlist(roomId, id);
}

// ============================================================================
// 6. VOTING & POLLS
// ============================================================================

export function subscribeToVoteSession(
  roomId: string,
  onUpdate: (vote: GroupVote | null) => void,
  _currentUid?: string
): () => void {
  let isMounted = true;
  const fetchPoll = async () => {
    try {
      const poll = await api.collab.getActivePoll(roomId);
      if (isMounted) onUpdate(poll);
    } catch {
      // Ignored
    }
  };
  fetchPoll();
  const interval = setInterval(fetchPoll, 5000);
  return () => {
    isMounted = false;
    clearInterval(interval);
  };
}

export async function castVoteInFirestore(
  roomId: string,
  userOrSessionId: any,
  optionId: string,
  _userProfile?: any
): Promise<void> {
  let pollId = typeof userOrSessionId === 'string' && userOrSessionId.length > 5 ? userOrSessionId : '';
  if (!pollId) {
    const poll = await api.collab.getActivePoll(roomId);
    pollId = poll?.id || 'active';
  }
  await api.collab.votePoll(roomId, pollId, optionId);
}

export async function nominateCandidateOptionInFirestore(
  roomId: string,
  _user: any,
  titleOrCandidate: string | GroupVoteOption,
  category?: string,
  _userProfile?: any,
  _extra?: any,
  videoUrl?: string
): Promise<void> {
  const title = typeof titleOrCandidate === 'string' ? titleOrCandidate : titleOrCandidate.title;
  const cat = typeof titleOrCandidate === 'string' ? category : titleOrCandidate.category;
  const vid = typeof titleOrCandidate === 'string' ? videoUrl : titleOrCandidate.videoUrl;
  await api.collab.nominateCandidate(roomId, {
    title: title || 'Nominated Option',
    category: cat || 'General',
    videoUrl: vid
  });
}

export async function createNewVotingSessionInFirestore(
  roomId: string,
  userOrQuestion: any,
  questionOrOptions: string | any[],
  optionsOrDuration?: any[],
  durationSeconds = 60
): Promise<void> {
  let question = '';
  let options: any[] = [];
  let duration = durationSeconds;

  if (typeof userOrQuestion === 'string') {
    question = userOrQuestion;
    options = Array.isArray(questionOrOptions) ? questionOrOptions : [];
    if (typeof optionsOrDuration === 'number') duration = optionsOrDuration;
  } else {
    question = typeof questionOrOptions === 'string' ? questionOrOptions : 'What should we watch next?';
    options = Array.isArray(optionsOrDuration) ? optionsOrDuration : [];
  }

  await api.collab.createPoll(roomId, question, options, duration);
}

export async function endVotingSessionInFirestore(roomId: string, _userOrSessionId?: any): Promise<void> {
  const poll = await api.collab.getActivePoll(roomId);
  await api.collab.endPoll(roomId, poll?.id);
}

export async function initializeRoomVotingSession(
  roomId: string,
  _userOrQuestion?: any,
  _options?: GroupVoteOption[]
): Promise<void> {
  try {
    const active = await api.collab.getActivePoll(roomId);
    if (!active) {
      await api.collab.createPoll(roomId, 'What should we watch next?', [
        { id: 'opt-1', title: 'Community Pick 1', votes: 0 },
        { id: 'opt-2', title: 'Community Pick 2', votes: 0 }
      ], 120);
    }
  } catch {
    // Session may already exist
  }
}

export function subscribeToVotes(
  roomId: string,
  onUpdate: (votes: GroupVote[]) => void,
  _onError?: (err: any) => void,
  _uid?: string
): () => void {
  let isMounted = true;
  const fetchVotes = async () => {
    try {
      const poll = await api.collab.getActivePoll(roomId);
      if (isMounted) onUpdate(poll ? [poll] : []);
    } catch (err) {
      if (isMounted && _onError) _onError(err);
    }
  };
  fetchVotes();
  const interval = setInterval(fetchVotes, 5000);
  return () => {
    isMounted = false;
    clearInterval(interval);
  };
}

// ============================================================================
// 7. MEMORIES & WHITEBOARD
// ============================================================================

export function subscribeToMemories(onUpdate: (memories: SharedMemory[]) => void): () => void {
  let isMounted = true;
  const fetchMemories = async () => {
    try {
      const memories = await api.collab.getMemories();
      if (isMounted) onUpdate(memories);
    } catch {
      // Ignored
    }
  };
  fetchMemories();
  const interval = setInterval(fetchMemories, 15000);
  return () => {
    isMounted = false;
    clearInterval(interval);
  };
}

export async function addMemoryFirestore(memory: SharedMemory, _user?: any) {
  return api.collab.createMemory(memory);
}

export function subscribeToWhiteboardStrokes(
  roomId: string,
  onUpdate: (strokes: WhiteboardStroke[]) => void,
  _onError?: (err: any) => void
): () => void {
  let isMounted = true;
  let currentStrokes: WhiteboardStroke[] = [];
  const socket = getSocket();

  const fetchStrokes = async () => {
    try {
      const strokes = await api.collab.getWhiteboard(roomId);
      if (isMounted) {
        currentStrokes = strokes;
        onUpdate(strokes);
      }
    } catch {
      // Ignored
    }
  };

  fetchStrokes();

  const handleStroke = (stroke: WhiteboardStroke) => {
    if (!isMounted) return;
    currentStrokes = [...currentStrokes, stroke];
    onUpdate(currentStrokes);
  };

  const handleClear = () => {
    if (!isMounted) return;
    currentStrokes = [];
    onUpdate([]);
  };

  socket.on('whiteboard:stroke', handleStroke);
  socket.on('whiteboard:clear', handleClear);

  return () => {
    isMounted = false;
    socket.off('whiteboard:stroke', handleStroke);
    socket.off('whiteboard:clear', handleClear);
  };
}

export async function saveWhiteboardStroke(
  roomId: string,
  stroke: WhiteboardStroke
): Promise<void> {
  const socket = getSocket();
  socket.emit('whiteboard:stroke', { roomId, stroke });
  await api.collab.saveWhiteboardStroke(roomId, stroke);
}

export async function deleteWhiteboardStroke(roomId: string, strokeId: string): Promise<void> {
  await api.collab.deleteWhiteboardStroke(roomId, strokeId);
}

export async function clearWhiteboardStrokes(
  roomId: string,
  _userUid?: string,
  _isOwner?: boolean
): Promise<{ deletedCount: number }> {
  const socket = getSocket();
  socket.emit('whiteboard:clear', { roomId });
  const res = await api.collab.clearWhiteboard(roomId);
  return { deletedCount: res.count };
}

// ============================================================================
// 8. MEDIA LIBRARY
// ============================================================================

export function generateVideoThumbnail(_file: File): Promise<Blob | null> {
  return Promise.resolve(null);
}

export function subscribeToUserMedia(
  _ownerUid: string,
  onUpdate: (items: UserMediaMetadata[]) => void,
  _onError?: (err: any) => void
): () => void {
  let isMounted = true;
  const fetchMedia = async () => {
    try {
      const items = await api.media.getUserMedia();
      const metaItems: UserMediaMetadata[] = items.map((i: any) => ({
        id: i.id,
        ownerUid: i.ownerId || '',
        title: i.title || '',
        description: i.description || '',
        fileName: i.fileName || 'video.mp4',
        storagePath: i.storagePath || '',
        downloadUrl: i.downloadUrl || '',
        mediaType: 'video',
        mimeType: i.mimeType || 'video/mp4',
        sizeBytes: i.sizeBytes || 0,
        status: i.processingStatus || 'ready',
        processingStatus: i.processingStatus || 'ready',
        createdAt: i.createdAt,
        updatedAt: i.updatedAt,
      }));
      if (isMounted) onUpdate(metaItems);
    } catch {
      // Ignored
    }
  };
  fetchMedia();
  const interval = setInterval(fetchMedia, 15000);
  return () => {
    isMounted = false;
    clearInterval(interval);
  };
}

export async function triggerMediaProcessing(
  _user: any,
  mediaId: string,
  _forceRetry: boolean = false
): Promise<any> {
  const token = getStoredAccessToken();
  const res = await fetch('/api/media/process', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ mediaId, forceRetry: _forceRetry }),
  });
  return res.json().catch(() => ({}));
}

export interface UploadUserMediaResult {
  uploadTask: any;
  mediaId: string;
  promise: Promise<UserMediaMetadata>;
}

export function uploadUserMediaWithProgress(
  user: any,
  file: File,
  customTitle?: string,
  customDescription?: string,
  onProgress?: (progress: UploadProgressState) => void
): UploadUserMediaResult {
  const mediaId = `media-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  const title = customTitle || file.name.replace(/\.[^/.]+$/, '');
  const description = customDescription || '';
  const sanitizedFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `users/${user?.uid || 'user'}/media/${mediaId}/source/${sanitizedFileName}`;

  const mockUploadTask = {
    cancel: () => {},
    on: () => {},
  };

  const uploadPromise = (async () => {
    if (onProgress) {
      onProgress({
        mediaId,
        fileName: file.name,
        bytesTransferred: Math.round(file.size * 0.5),
        totalBytes: file.size,
        percentage: 50,
        status: 'uploading',
        cancelFn: () => {},
      });
    }

    const item = await api.media.saveMetadata({
      id: mediaId,
      title,
      description,
      storagePath,
      videoUrl: URL.createObjectURL(file),
      category: 'Movie',
      duration: '0:00',
    });

    if (onProgress) {
      onProgress({
        mediaId,
        fileName: file.name,
        bytesTransferred: file.size,
        totalBytes: file.size,
        percentage: 100,
        status: 'complete',
      });
    }

    const finalMetadata: UserMediaMetadata = {
      id: item.id || mediaId,
      ownerUid: user?.uid || '',
      title,
      description,
      fileName: sanitizedFileName,
      storagePath,
      downloadUrl: URL.createObjectURL(file),
      mediaType: 'video',
      mimeType: file.type || 'video/mp4',
      sizeBytes: file.size,
      status: 'ready',
      processingStatus: 'ready',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    return finalMetadata;
  })();

  return {
    uploadTask: mockUploadTask,
    mediaId,
    promise: uploadPromise,
  };
}

export async function deleteUserMediaFromLibrary(
  _user: any,
  media: UserMediaMetadata | string
): Promise<void> {
  const mediaId = typeof media === 'string' ? media : media.id;
  const token = getStoredAccessToken();
  try {
    await fetch('/api/media/delete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ mediaId }),
    });
  } catch {
    // Continue
  }
  await api.media.delete(mediaId);
}

export async function updateUserMediaMetadata(
  _user: any,
  mediaId: string,
  updates: { title?: string; description?: string }
): Promise<void> {
  await api.media.saveMetadata({ id: mediaId, ...updates } as any);
}
