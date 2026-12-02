import { UserProfile, Room, RoomMember, ChatMessage, Friendship, UserNotification, RoomInvite, MediaItem, WatchlistItem, QueueItem, GroupVote, WhiteboardStroke, StickyNote, SharedMemory } from '../types';

const TOKEN_KEY = 'room_access_token';
const REFRESH_TOKEN_KEY = 'room_refresh_token';
const USER_KEY = 'room_current_user';

const memoryStorage: Record<string, string> = {};

function safeGetItem(key: string): string | null {
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    return window.localStorage.getItem(key);
  }
  return memoryStorage[key] ?? null;
}

function safeSetItem(key: string, value: string): void {
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    window.localStorage.setItem(key, value);
  } else {
    memoryStorage[key] = value;
  }
}

function safeRemoveItem(key: string): void {
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    window.localStorage.removeItem(key);
  } else {
    delete memoryStorage[key];
  }
}

export function getStoredAccessToken(): string | null {
  return safeGetItem(TOKEN_KEY);
}

export function getStoredRefreshToken(): string | null {
  return safeGetItem(REFRESH_TOKEN_KEY);
}

export function setStoredTokens(accessToken: string, refreshToken?: string, user?: any) {
  safeSetItem(TOKEN_KEY, accessToken);
  if (refreshToken) {
    safeSetItem(REFRESH_TOKEN_KEY, refreshToken);
  }
  if (user) {
    safeSetItem(USER_KEY, JSON.stringify(user));
  }
}

export function clearStoredAuth() {
  safeRemoveItem(TOKEN_KEY);
  safeRemoveItem(REFRESH_TOKEN_KEY);
  safeRemoveItem(USER_KEY);
}

export function getStoredUser(): any | null {
  const raw = safeGetItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredAccessToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  };

  if (token && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(endpoint, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    // Try refreshing token
    const refreshToken = getStoredRefreshToken();
    if (refreshToken && endpoint !== '/api/auth/refresh') {
      try {
        const refreshRes = await fetch('/api/auth/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        if (refreshRes.ok) {
          const refreshData = await refreshRes.json();
          setStoredTokens(refreshData.accessToken);
          headers['Authorization'] = `Bearer ${refreshData.accessToken}`;
          const retryRes = await fetch(endpoint, { ...options, headers });
          if (retryRes.ok) {
            return retryRes.json();
          }
        }
      } catch {
        clearStoredAuth();
      }
    }
  }

  if (!response.ok) {
    let errorMsg = `HTTP Error ${response.status}`;
    try {
      const errorData = await response.json();
      if (errorData.error) errorMsg = errorData.error;
    } catch {
      // Keep default errorMsg
    }
    throw new Error(errorMsg);
  }

  return response.json();
}

export const api = {
  // ================= AUTH =================
  auth: {
    async register(email: string, pass: string, displayName: string, username?: string) {
      const data = await request<{ user: any; token: string; refreshToken: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, password: pass, displayName, username }),
      });
      setStoredTokens(data.token, data.refreshToken, data.user);
      return data;
    },

    async login(email: string, pass: string) {
      const data = await request<{ user: any; token: string; refreshToken: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password: pass }),
      });
      setStoredTokens(data.token, data.refreshToken, data.user);
      return data;
    },

    async logout() {
      try {
        const refreshToken = getStoredRefreshToken();
        await request('/api/auth/logout', {
          method: 'POST',
          body: JSON.stringify({ refreshToken }),
        });
      } finally {
        clearStoredAuth();
      }
    },

    async me() {
      return request<{ user: any }>('/api/auth/me');
    },

    async requestPasswordReset(email: string) {
      return request<{ success: boolean; message: string; token?: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
    },

    async confirmPasswordReset(token: string, newPass: string) {
      return request<{ success: boolean }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, newPassword: newPass }),
      });
    },
  },

  // ================= USERS =================
  users: {
    async getProfile(userId: string) {
      const data = await request<{ profile: UserProfile }>(`/api/users/profile/${userId}`);
      return data.profile;
    },

    async updateProfile(updates: Partial<UserProfile>) {
      const data = await request<{ profile: UserProfile }>('/api/users/profile', {
        method: 'PUT',
        body: JSON.stringify(updates),
      });
      return data.profile;
    },

    async searchUsers(query: string) {
      const data = await request<{ users: UserProfile[] }>(`/api/users/search?q=${encodeURIComponent(query)}`);
      return data.users;
    },

    async checkUsername(username: string) {
      const data = await request<{ available: boolean }>(`/api/users/check-username/${encodeURIComponent(username)}`);
      return data.available;
    },

    async getSettings() {
      const data = await request<{ settings: any }>('/api/users/settings');
      return data.settings;
    },

    async updateSettings(settings: any) {
      const data = await request<{ settings: any }>('/api/users/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      return data.settings;
    },

    async grantAdmin() {
      return request<{ success: boolean; user: any }>('/api/users/grant-admin', {
        method: 'POST',
      });
    },
  },

  // ================= ROOMS =================
  rooms: {
    async create(name: string, visibility: 'public' | 'private' = 'public', theme: 'amber' | 'blue' | 'classic' | 'warm' = 'amber') {
      const data = await request<{ room: Room; member: RoomMember }>('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({ name, visibility, theme }),
      });
      return data;
    },

    async get(roomIdOrCode: string) {
      const data = await request<{ room: Room }>(`/api/rooms/${roomIdOrCode}`);
      return data.room;
    },

    async update(roomId: string, updates: Partial<Room>) {
      const data = await request<{ room: Room }>(`/api/rooms/${roomId}`, {
        method: 'PUT',
        body: JSON.stringify(updates),
      });
      return data.room;
    },

    async join(roomId: string) {
      return request<{ room: Room; member: RoomMember }>(`/api/rooms/${roomId}/join`, {
        method: 'POST',
      });
    },

    async leave(roomId: string) {
      return request<{ success: boolean }>(`/api/rooms/${roomId}/leave`, {
        method: 'POST',
      });
    },

    async getPublic() {
      const data = await request<{ rooms: Room[] }>('/api/rooms/public');
      return data.rooms;
    },

    async getUserRooms() {
      const data = await request<{ rooms: Room[] }>('/api/rooms/user');
      return data.rooms;
    },

    async getMembers(roomId: string) {
      const data = await request<{ members: RoomMember[] }>(`/api/rooms/${roomId}/members`);
      return data.members;
    },

    async updatePresence(roomId: string, presence: 'online' | 'offline', status?: string) {
      return request<{ member: RoomMember }>(`/api/rooms/${roomId}/presence`, {
        method: 'PUT',
        body: JSON.stringify({ presence, status }),
      });
    },

    async updatePlayback(roomId: string, isPlaying: boolean, currentTime: number, revision: number) {
      return request<{ room: Room }>(`/api/rooms/${roomId}/playback`, {
        method: 'POST',
        body: JSON.stringify({ isPlaying, currentTime, revision }),
      });
    },

    async setActiveMedia(roomId: string, activeMedia: any, revision: number) {
      return request<{ room: Room }>(`/api/rooms/${roomId}/active-media`, {
        method: 'POST',
        body: JSON.stringify({ activeMedia, revision }),
      });
    },
  },

  // ================= MESSAGES =================
  messages: {
    async get(roomId: string, limit = 100) {
      const data = await request<{ messages: ChatMessage[] }>(`/api/messages/${roomId}?limit=${limit}`);
      return data.messages;
    },

    async send(roomId: string, message: string, messageType: 'text' | 'system' = 'text', isAI = false) {
      const data = await request<{ message: ChatMessage }>(`/api/messages/${roomId}`, {
        method: 'POST',
        body: JSON.stringify({ message, messageType, isAI }),
      });
      return data.message;
    },

    async delete(messageId: string) {
      return request<{ success: boolean }>(`/api/messages/${messageId}`, {
        method: 'DELETE',
      });
    },
  },

  // ================= SOCIAL =================
  social: {
    async getFriends() {
      const data = await request<{ friends: UserProfile[] }>('/api/social/friends');
      return data.friends;
    },

    async getRequests() {
      const data = await request<{ requests: Friendship[] }>('/api/social/friends/requests');
      return data.requests;
    },

    async sendFriendRequest(targetUserId: string) {
      const data = await request<{ friendship: Friendship }>('/api/social/friends/request', {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      return data.friendship;
    },

    async respondFriendRequest(friendshipId: string, action: 'accept' | 'reject') {
      const data = await request<{ friendship: Friendship }>('/api/social/friends/respond', {
        method: 'POST',
        body: JSON.stringify({ friendshipId, action }),
      });
      return data.friendship;
    },

    async removeFriend(friendId: string) {
      return request<{ success: boolean }>(`/api/social/friends/${friendId}`, {
        method: 'DELETE',
      });
    },

    async getRoomInvites() {
      const data = await request<{ invites: RoomInvite[] }>('/api/social/invites');
      return data.invites;
    },

    async sendRoomInvite(recipientId: string, roomId: string, roomName: string, inviteCode: string) {
      const data = await request<{ invite: RoomInvite }>('/api/social/invites', {
        method: 'POST',
        body: JSON.stringify({ recipientId, roomId, roomName, inviteCode }),
      });
      return data.invite;
    },

    async respondRoomInvite(inviteId: string, action: 'accept' | 'decline') {
      const data = await request<{ invite: RoomInvite }>(`/api/social/invites/${inviteId}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      return data.invite;
    },

    async getNotifications() {
      const data = await request<{ notifications: UserNotification[] }>('/api/social/notifications');
      return data.notifications;
    },

    async markNotificationRead(id: string) {
      return request<{ success: boolean }>(`/api/social/notifications/${id}/read`, {
        method: 'PUT',
      });
    },

    async markAllNotificationsRead() {
      return request<{ count: number }>('/api/social/notifications/read-all', {
        method: 'PUT',
      });
    },
  },

  // ================= MEDIA =================
  media: {
    async getUserMedia() {
      const data = await request<{ items: MediaItem[] }>('/api/media/user');
      return data.items;
    },

    async get(mediaId: string) {
      const data = await request<{ item: MediaItem }>(`/api/media/${mediaId}`);
      return data.item;
    },

    async saveMetadata(metadata: Partial<MediaItem>) {
      const data = await request<{ item: MediaItem }>('/api/media/metadata', {
        method: 'POST',
        body: JSON.stringify(metadata),
      });
      return data.item;
    },

    async delete(mediaId: string) {
      return request<{ success: boolean }>(`/api/media/${mediaId}`, {
        method: 'DELETE',
      });
    },

    async shareToRoom(roomId: string, mediaId: string) {
      return request<{ success: boolean }>('/api/media/share-to-room', {
        method: 'POST',
        body: JSON.stringify({ roomId, mediaId }),
      });
    },

    async unshareFromRoom(roomId: string, mediaId: string) {
      return request<{ success: boolean }>('/api/media/unshare-from-room', {
        method: 'POST',
        body: JSON.stringify({ roomId, mediaId }),
      });
    },
  },

  // ================= COLLABORATION =================
  collab: {
    // Watchlist
    async getWatchlist(roomId: string) {
      const data = await request<{ items: WatchlistItem[] }>(`/api/collab/watchlists/${roomId}`);
      return data.items;
    },
    async addToWatchlist(roomId: string, item: Partial<WatchlistItem>) {
      const data = await request<{ item: WatchlistItem }>(`/api/collab/watchlists/${roomId}`, {
        method: 'POST',
        body: JSON.stringify(item),
      });
      return data.item;
    },
    async removeFromWatchlist(roomId: string, itemId: string) {
      return request<{ success: boolean }>(`/api/collab/watchlists/${roomId}/${itemId}`, {
        method: 'DELETE',
      });
    },

    // Playback Queue
    async getQueue(roomId: string) {
      const data = await request<{ items: QueueItem[] }>(`/api/collab/queues/${roomId}`);
      return data.items;
    },
    async addToQueue(roomId: string, item: Partial<QueueItem>) {
      const data = await request<{ item: QueueItem }>(`/api/collab/queues/${roomId}`, {
        method: 'POST',
        body: JSON.stringify(item),
      });
      return data.item;
    },
    async removeFromQueue(roomId: string, itemId: string) {
      return request<{ success: boolean }>(`/api/collab/queues/${roomId}/${itemId}`, {
        method: 'DELETE',
      });
    },
    async advanceQueue(roomId: string) {
      const data = await request<{ nextItem: QueueItem | null }>(`/api/collab/queues/${roomId}/advance`, {
        method: 'POST',
      });
      return data.nextItem;
    },
    async reorderQueue(roomId: string, itemId: string, position: number) {
      return request<{ success: boolean }>(`/api/collab/queues/${roomId}/${itemId}/position`, {
        method: 'PUT',
        body: JSON.stringify({ position }),
      });
    },

    // Polls & Voting
    async getActivePoll(roomId: string) {
      const data = await request<{ session: GroupVote | null }>(`/api/collab/polls/${roomId}`);
      return data.session;
    },
    async createPoll(roomId: string, question: string, options: any[], endsInSeconds = 60) {
      const data = await request<{ session: GroupVote }>(`/api/collab/polls/${roomId}`, {
        method: 'POST',
        body: JSON.stringify({ question, options, endsInSeconds }),
      });
      return data.session;
    },
    async nominateCandidate(roomId: string, candidate: { title: string; category?: string; videoUrl?: string }) {
      const data = await request<{ session: GroupVote }>(`/api/collab/polls/${roomId}/nominate`, {
        method: 'POST',
        body: JSON.stringify(candidate),
      });
      return data.session;
    },
    async votePoll(roomId: string, sessionId: string, optionId: string) {
      const data = await request<{ session: GroupVote | null }>(`/api/collab/polls/${roomId}/vote`, {
        method: 'POST',
        body: JSON.stringify({ sessionId, optionId }),
      });
      return data.session;
    },
    async endPoll(roomId: string, sessionId?: string) {
      return request<{ success: boolean }>(`/api/collab/polls/${roomId}/end`, {
        method: 'POST',
        body: JSON.stringify({ sessionId }),
      });
    },

    // Whiteboard
    async getWhiteboard(roomId: string) {
      const data = await request<{ strokes: WhiteboardStroke[] }>(`/api/collab/whiteboard/${roomId}`);
      return data.strokes;
    },
    async saveWhiteboardStroke(roomId: string, stroke: Partial<WhiteboardStroke>) {
      const data = await request<{ stroke: WhiteboardStroke }>(`/api/collab/whiteboard/${roomId}/stroke`, {
        method: 'POST',
        body: JSON.stringify(stroke),
      });
      return data.stroke;
    },
    async deleteWhiteboardStroke(roomId: string, strokeId: string) {
      return request<{ success: boolean }>(`/api/collab/whiteboard/${roomId}/stroke/${strokeId}`, {
        method: 'DELETE',
      });
    },
    async clearWhiteboard(roomId: string) {
      return request<{ count: number }>(`/api/collab/whiteboard/${roomId}/clear`, {
        method: 'DELETE',
      });
    },

    // Sticky Notes
    async getStickyNotes(roomId: string) {
      const data = await request<{ notes: StickyNote[] }>(`/api/collab/sticky-notes/${roomId}`);
      return data.notes;
    },
    async createStickyNote(roomId: string, note: Partial<StickyNote>) {
      const data = await request<{ note: StickyNote }>(`/api/collab/sticky-notes/${roomId}`, {
        method: 'POST',
        body: JSON.stringify(note),
      });
      return data.note;
    },
    async updateStickyNote(roomId: string, noteId: string, updates: Partial<StickyNote>) {
      const data = await request<{ note: StickyNote }>(`/api/collab/sticky-notes/${roomId}/${noteId}`, {
        method: 'PUT',
        body: JSON.stringify(updates),
      });
      return data.note;
    },
    async deleteStickyNote(roomId: string, noteId: string) {
      return request<{ success: boolean }>(`/api/collab/sticky-notes/${roomId}/${noteId}`, {
        method: 'DELETE',
      });
    },

    // Memories
    async getMemories() {
      const data = await request<{ memories: SharedMemory[] }>('/api/collab/memories');
      return data.memories;
    },
    async createMemory(memory: Partial<SharedMemory>) {
      const data = await request<{ memory: SharedMemory }>('/api/collab/memories', {
        method: 'POST',
        body: JSON.stringify(memory),
      });
      return data.memory;
    },
    async addMemoryComment(memoryId: string, text: string) {
      const data = await request<{ memory: SharedMemory }>(`/api/collab/memories/${memoryId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ text }),
      });
      return data.memory;
    },
    async likeMemory(memoryId: string) {
      const data = await request<{ memory: SharedMemory }>(`/api/collab/memories/${memoryId}/like`, {
        method: 'POST',
      });
      return data.memory;
    },
  },

  // ================= DATABASE EXPLORER =================
  admin: {
    async elevateDemoAdmin() {
      return request<{ success: boolean; message: string; user?: any }>('/api/admin/database/elevate-demo-admin', {
        method: 'POST',
      });
    },

    async getOverview() {
      return request<any>('/api/admin/database/overview');
    },

    async getCollections() {
      const data = await request<{ collections: any[] }>('/api/admin/database/collections');
      return data.collections;
    },

    async getDocuments(params: {
      collectionName: string;
      page?: number;
      limit?: number;
      search?: string;
      sortField?: string;
      sortOrder?: 'asc' | 'desc';
    }) {
      const query = new URLSearchParams({
        collectionName: params.collectionName,
        page: String(params.page || 1),
        limit: String(params.limit || 20),
        search: params.search || '',
        sortField: params.sortField || 'createdAt',
        sortOrder: params.sortOrder || 'desc',
      });
      return request<any>(`/api/admin/database/documents?${query.toString()}`);
    },

    async getRelationships(type: string, entityId?: string) {
      const query = new URLSearchParams({ type });
      if (entityId) query.set('entityId', entityId);
      return request<any>(`/api/admin/database/relationships?${query.toString()}`);
    },

    async getDataDictionary() {
      const data = await request<{ dictionary: any[] }>('/api/admin/database/data-dictionary');
      return data.dictionary;
    },

    async getAuditLogs(limit = 50, skip = 0) {
      const data = await request<{ logs: any[] }>(`/api/admin/database/audit-logs?limit=${limit}&skip=${skip}`);
      return data.logs;
    },
  },
};

export default api;
