export type Page =
  | 'LANDING'
  | 'AUTH_LOGIN'
  | 'AUTH_REGISTER'
  | 'AUTH_FORGOT'
  | 'AUTH_VERIFICATION'
  | 'DASHBOARD'
  | 'ROOM_VIEW'
  | 'SETTINGS'
  | 'INVITE'
  | 'NOT_FOUND'
  | 'DESIGN_SYSTEM'
  | 'DATABASE_EXPLORER';

export interface UserProfile {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  username?: string;
  usernameLower?: string;
  bio?: string;
  role?: 'admin' | 'standard' | string;
  accountStatus?: string;
  createdAt?: any;
  updatedAt?: any;
  lastActiveAt?: any;
}

export type FriendshipStatus = 'pending' | 'accepted' | 'rejected' | 'blocked';

export interface Friendship {
  id: string;
  users: string[];
  requesterUid: string;
  recipientUid: string;
  status: FriendshipStatus;
  createdAt?: any;
  updatedAt?: any;
}

export type NotificationType = 
  | 'friend_request' 
  | 'friend_request_accepted' 
  | 'room_invite' 
  | 'friend_joined_room';

export interface UserNotification {
  id: string;
  type: NotificationType;
  actorUid: string;
  actorName: string;
  actorAvatar: string;
  targetUid: string;
  roomId?: string;
  roomName?: string;
  inviteCode?: string;
  entityId?: string;
  title: string;
  body: string;
  createdAt: any;
  readAt?: any;
  read: boolean;
  expiresAt?: string | number;
}

export interface RoomInvite {
  id: string;
  roomId: string;
  roomName: string;
  inviteCode: string;
  inviterUid: string;
  inviterName: string;
  inviterAvatar: string;
  recipientUid: string;
  createdAt: any;
  expiresAt?: string | number;
  status: 'pending' | 'accepted' | 'expired' | 'declined';
}

export * from './lib/media/types';

export interface ActiveMediaState {
  id: string;
  mediaId?: string;
  title: string;
  category: 'Movie' | 'Show' | 'Music' | 'Game Stream' | string;
  duration: string;
  thumbnail: string;
  videoUrl: string;
  description?: string;
  sourceType?: 'room-media' | 'direct' | 'hls' | 'youtube' | 'embed' | 'mp4' | 'twitch' | 'custom' | 'uploaded';
  addedBy?: string;
  addedByUid?: string;
  addedAt?: string;
}

export interface Room {
  id: string;
  name: string;
  ownerId: string;
  ownerDisplayName: string;
  ownerPhotoURL?: string;
  inviteCode: string;
  visibility: 'public' | 'private';
  theme: 'amber' | 'blue' | 'classic' | 'warm';
  activeMedia?: ActiveMediaState | null;
  activeMediaId?: string | null;
  activeMediaTitle?: string | null;
  activeMediaCategory?: 'Movie' | 'Show' | 'Music' | 'Game Stream' | null;
  activeMediaVideoUrl?: string | null;
  activeMediaThumbnail?: string | null;
  activeMediaDuration?: string | null;
  activeMediaDescription?: string | null;
  activeMediaAddedBy?: string | null;
  activeMediaAddedByUid?: string | null;
  isPlaying?: boolean;
  currentTime?: number;
  playbackUpdatedAt?: any;
  playbackRevision?: number;
  queueCounter?: number;
  createdAt?: any;
  updatedAt?: any;
  memberCount?: number;
  watchingState?: string;
  progress?: number;
}

export type RoomConnectionStatus = 'connected' | 'reconnecting' | 'offline';

export interface RoomMember {
  uid: string;
  userId?: string;
  displayName: string;
  photoURL: string;
  role: 'owner' | 'member';
  joinedAt?: any;
  lastSeenAt?: any;
  presence?: 'online' | 'offline';
  status?: 'online' | 'watching' | 'idle' | 'offline';
}

export interface User {
  id: string;
  name: string;
  avatar: string;
  status: 'online' | 'watching' | 'idle' | 'offline';
  currentRoom?: string;
  isMicMuted?: boolean;
  isCamOn?: boolean;
}

export interface ChatMessage {
  id: string;
  roomId?: string;
  senderId?: string;
  senderDisplayName?: string;
  senderPhotoURL?: string;
  sender: string;
  avatar: string;
  text: string;
  timestamp: string;
  createdAt?: any;
  type?: 'text' | 'system';
  isAI?: boolean;
}

export interface RoomReaction {
  id: string;
  roomId: string;
  userId: string;
  userDisplayName: string;
  emoji: string;
  createdAt?: any;
}

export interface StickyNote {
  id: string;
  text: string;
  color: string; // Tailwind bg- class
  x: number;
  y: number;
}

export interface Poll {
  question: string;
  options: { text: string; votes: number }[];
  voted?: number; // Index of the user's vote
}

export interface MediaItem {
  id: string;
  title: string;
  category: 'Movie' | 'Show' | 'Music' | 'Game Stream' | string;
  duration: string;
  thumbnail: string;
  videoUrl: string;
  description: string;
  sourceType?: 'room-media' | 'direct' | 'hls' | 'youtube' | 'embed' | 'mp4' | 'twitch' | 'custom' | 'uploaded';
  addedBy?: string;
  addedByUid?: string;
  addedAt?: string;
  storagePath?: string;
  manifestUrl?: string;
  streamingProtocol?: 'hls' | 'direct';
  availableQualities?: string[];
  processingStatus?: MediaProcessingStatus;
}

export type MediaProcessingStatus = 'uploading' | 'uploaded' | 'processing' | 'ready' | 'failed' | 'cancelled';

export interface UserMediaStreamingInfo {
  protocol: 'hls' | 'direct';
  manifestPath?: string;
  manifestUrl?: string;
  availableQualities?: string[];
}

export interface UserMediaMetadata {
  id: string;
  ownerUid: string;
  title: string;
  description?: string;
  fileName: string;
  storagePath: string;
  downloadUrl: string;
  mediaType: 'video' | 'audio' | 'image' | 'other';
  mimeType: string;
  sizeBytes: number;
  durationSeconds?: number;
  width?: number;
  height?: number;
  audioPresence?: boolean;
  thumbnailUrl?: string;
  status: MediaProcessingStatus;
  processingStatus: MediaProcessingStatus;
  processingVersion?: number;
  sourceMimeType?: string;
  sourceSizeBytes?: number;
  streaming?: UserMediaStreamingInfo;
  processingStartedAt?: any;
  processingCompletedAt?: any;
  processingError?: string;
  createdAt: any;
  updatedAt: any;
}

export interface UploadProgressState {
  mediaId: string;
  fileName: string;
  bytesTransferred: number;
  totalBytes: number;
  percentage: number;
  status: 'idle' | 'preparing' | 'uploading' | 'finalizing' | 'complete' | 'failed' | 'cancelled';
  errorMessage?: string;
  cancelFn?: () => void;
  retryFn?: () => void;
}

export interface WatchlistItem {
  id: string;
  mediaId: string;
  media: MediaItem;
  title?: string;
  category?: 'Movie' | 'Show' | 'Music' | 'Game Stream' | string;
  duration?: string;
  thumbnail?: string;
  videoUrl?: string;
  description?: string;
  sourceType?: 'mp4' | 'youtube' | 'twitch' | 'custom' | 'uploaded';
  addedBy: string;
  addedByUid?: string;
  addedByAvatar: string;
  addedAt: string;
  createdAt?: any;
}

export interface QueueItem {
  id: string;
  mediaId: string;
  position: number;
  media: MediaItem;
  title: string;
  category: 'Movie' | 'Show' | 'Music' | 'Game Stream' | string;
  duration: string;
  thumbnail: string;
  videoUrl: string;
  description?: string;
  sourceType?: 'mp4' | 'youtube' | 'twitch' | 'custom' | 'uploaded';
  addedBy: string;
  addedByUid: string;
  addedByAvatar: string;
  addedAt: string;
  createdAt?: any;
}

export interface VoteBallot {
  userId: string;
  userDisplayName: string;
  optionId: string;
  sessionId: string;
  createdAt?: any;
}

export interface RoomState {
  id: string;
  name: string;
  activeUsers: User[];
  currentMedia: MediaItem;
  isPlaying: boolean;
  currentTime: number;
  isMuted: boolean;
  theme: 'amber' | 'blue' | 'classic' | 'warm';
}

export interface SharedMemory {
  id: string;
  imageUrl: string;
  title: string;
  date: string;
  roomName: string;
  location?: string;
  cameraDetails?: string;
  tags?: string[];
  likesCount?: number;
  comments?: {
    id: string;
    author: string;
    avatar: string;
    text: string;
    timestamp: string;
  }[];
}

export interface RoomHistoryItem {
  id: string;
  roomName: string;
  date: string;
  mediaWatched: string;
  duration: string;
  friendsCount: number;
}

export interface VibeRecommendation {
  title: string;
  category: 'Movie' | 'Show' | 'Music' | 'Game Stream';
  duration: string;
  description: string;
  whyItFits: string;
  videoUrl?: string | null;
  thumbnail?: string | null;
  moodTags: string[];
}

export interface FloatingReaction {
  id: string;
  emoji: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  senderName?: string;
}

export interface GroupVoteOption {
  id: string;
  title: string;
  category: string;
  duration: string;
  votes: number;
  voters?: string[];
  voterUids?: string[];
  voterNames?: string[];
  thumbnail?: string;
  videoUrl?: string;
  addedBy?: string;
  addedByUid?: string;
}

export interface GroupVote {
  id: string;
  sessionId?: string;
  question: string;
  totalVotes: number;
  userVotedOptionId?: string;
  options: GroupVoteOption[];
  endsInSeconds: number;
  status?: 'active' | 'closed' | 'ended';
  createdAt?: any;
  endsAt?: any;
}

export interface MemberAudioControl {
  userId: string;
  volume: number; // 0 to 100
  isMuted: boolean;
  spatialPan: number; // -100 (left) to 100 (right)
  noiseSuppression: boolean;
  isSpeaking: boolean;
}

export interface WhiteboardPoint {
  x: number; // Normalized 0..1
  y: number; // Normalized 0..1
}

export interface WhiteboardStroke {
  id: string;
  userId: string;
  displayName: string;
  color: string;
  width: number;
  tool: 'pen' | 'eraser';
  points: WhiteboardPoint[];
  createdAt: number;
}
