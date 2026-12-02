import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, Users, UserPlus, Search, UserCheck, Clock, UserX, Send, Loader2, Sparkles, AlertCircle 
} from 'lucide-react';
import { UserProfile, Friendship } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { 
  listenToUserFriends, 
  listenToFriendRequests, 
  searchUsers, 
  sendFriendRequest, 
  respondToFriendRequest, 
  removeFriend, 
  inviteFriendToRoom,
  getRelationshipStatus 
} from '../lib/social';
import UserProfileModal from './UserProfileModal';

interface SocialModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'friends' | 'requests' | 'search';
  activeRoomId?: string;
  activeRoomName?: string;
  activeInviteCode?: string;
  onNavigateToRoom?: (roomId: string) => void;
}

export default function SocialModal({
  isOpen,
  onClose,
  initialTab = 'friends',
  activeRoomId,
  activeRoomName,
  activeInviteCode,
  onNavigateToRoom
}: SocialModalProps) {
  const { currentUser, userProfile } = useAuth();
  const [activeTab, setActiveTab] = useState<'friends' | 'requests' | 'search'>(initialTab);

  // Friends & Requests Realtime State
  const [friends, setFriends] = useState<UserProfile[]>([]);
  const [friendFilter, setFriendFilter] = useState('');
  const [incomingRequests, setIncomingRequests] = useState<{ friendship: Friendship; profile: UserProfile }[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<{ friendship: Friendship; profile: UserProfile }[]>([]);

  // User Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<UserProfile[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [relationshipMap, setRelationshipMap] = useState<Record<string, { status: string; isRequester: boolean; friendshipId: string }>>({});

  // Active Selected User for Modal Detail View
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);

  // Status & Actions Feedback
  const [actionLoading, setActionLoading] = useState<Record<string, boolean>>({});
  const [actionFeedback, setActionFeedback] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Realtime subscriptions for friends and requests
  useEffect(() => {
    if (!currentUser || !isOpen) return;

    const unsubFriends = listenToUserFriends(currentUser.uid, (list) => {
      setFriends(list);
    });

    const unsubRequests = listenToFriendRequests(currentUser.uid, (incoming, outgoing) => {
      setIncomingRequests(incoming);
      setOutgoingRequests(outgoing);
    });

    return () => {
      unsubFriends();
      unsubRequests();
    };
  }, [currentUser, isOpen]);

  // Perform User Search
  useEffect(() => {
    if (!currentUser || !searchQuery.trim()) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const results = await searchUsers(searchQuery, currentUser.uid);
        setSearchResults(results);

        // Fetch relationship statuses for search results
        const statusObj: Record<string, { status: string; isRequester: boolean; friendshipId: string }> = {};
        for (const u of results) {
          const rel = await getRelationshipStatus(currentUser.uid, u.uid);
          statusObj[u.uid] = rel;
        }
        setRelationshipMap(statusObj);
      } catch (err: any) {
        console.warn('Search error:', err);
      } finally {
        setIsSearching(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery, currentUser]);

  if (!isOpen || !currentUser) return null;

  // Filtered friends list
  const filteredFriends = friends.filter((f) => {
    const term = friendFilter.toLowerCase();
    return (
      (f.displayName || '').toLowerCase().includes(term) ||
      (f.username || '').toLowerCase().includes(term)
    );
  });

  // Action Handlers
  const handleSendRequest = async (targetUser: UserProfile) => {
    if (!currentUser) return;
    setActionLoading((prev) => ({ ...prev, [targetUser.uid]: true }));
    setErrorMsg(null);
    try {
      await sendFriendRequest(
        {
          uid: currentUser.uid,
          displayName: currentUser.displayName,
          photoURL: currentUser.photoURL
        },
        targetUser
      );
      setRelationshipMap((prev) => ({
        ...prev,
        [targetUser.uid]: {
          status: 'pending',
          isRequester: true,
          friendshipId: `${currentUser.uid}_${targetUser.uid}`
        }
      }));
      setActionFeedback((prev) => ({ ...prev, [targetUser.uid]: 'Request Sent ✓' }));
    } catch (err: any) {
      setErrorMsg(err.message || 'Could not send friend request.');
    } finally {
      setActionLoading((prev) => ({ ...prev, [targetUser.uid]: false }));
    }
  };

  const handleRespondRequest = async (friendshipId: string, targetUid: string, action: 'accept' | 'reject') => {
    if (!currentUser) return;
    setActionLoading((prev) => ({ ...prev, [targetUid]: true }));
    setErrorMsg(null);
    try {
      await respondToFriendRequest(
        friendshipId,
        action,
        currentUser.uid,
        {
          displayName: currentUser.displayName,
          photoURL: currentUser.photoURL
        }
      );
      if (action === 'accept') {
        setActionFeedback((prev) => ({ ...prev, [targetUid]: 'Accepted ✓' }));
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Action failed.');
    } finally {
      setActionLoading((prev) => ({ ...prev, [targetUid]: false }));
    }
  };

  const handleRemoveFriendAction = async (friend: UserProfile) => {
    if (!currentUser) return;
    if (!confirm(`Are you sure you want to remove ${friend.displayName || 'this friend'}?`)) return;
    setActionLoading((prev) => ({ ...prev, [friend.uid]: true }));
    try {
      await removeFriend(currentUser.uid, friend.uid);
      setFriends((prev) => prev.filter((f) => f.uid !== friend.uid));
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to remove friend.');
    } finally {
      setActionLoading((prev) => ({ ...prev, [friend.uid]: false }));
    }
  };

  const handleInviteToRoomAction = async (friend: UserProfile) => {
    if (!currentUser || !activeRoomId || !activeRoomName) return;
    setActionLoading((prev) => ({ ...prev, [friend.uid]: true }));
    try {
      await inviteFriendToRoom(
        {
          uid: currentUser.uid,
          displayName: currentUser.displayName,
          photoURL: currentUser.photoURL
        },
        friend.uid,
        {
          id: activeRoomId,
          name: activeRoomName,
          inviteCode: activeInviteCode || 'ROOM'
        }
      );
      setActionFeedback((prev) => ({ ...prev, [friend.uid]: 'Invite Sent ✓' }));
      setTimeout(() => {
        setActionFeedback((prev) => {
          const c = { ...prev };
          delete c[friend.uid];
          return c;
        });
      }, 3000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to send room invitation.');
    } finally {
      setActionLoading((prev) => ({ ...prev, [friend.uid]: false }));
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.96 }}
          className="relative w-full max-w-xl bg-[#111111] border border-white/10 rounded-2xl overflow-hidden shadow-2xl text-white flex flex-col max-h-[85vh]"
        >
          {/* Header */}
          <div className="p-6 pb-4 border-b border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-[#f26419]/20 border border-[#f26419]/40 flex items-center justify-center text-[#f26419]">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-semibold tracking-tight text-white">
                  Social Network
                </h2>
                <p className="text-xs text-gray-400 font-light">
                  Connect with friends, gather in rooms, and manage invitations
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 rounded-full bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white transition-all"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Navigation Tabs */}
          <div className="flex border-b border-white/5 bg-black/30 px-6">
            <button
              onClick={() => setActiveTab('friends')}
              className={`py-3.5 px-4 text-xs font-semibold tracking-wider uppercase border-b-2 transition-all flex items-center gap-2 ${
                activeTab === 'friends'
                  ? 'border-[#f26419] text-[#f26419]'
                  : 'border-transparent text-gray-400 hover:text-white'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>Friends ({friends.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('requests')}
              className={`py-3.5 px-4 text-xs font-semibold tracking-wider uppercase border-b-2 transition-all flex items-center gap-2 relative ${
                activeTab === 'requests'
                  ? 'border-[#f26419] text-[#f26419]'
                  : 'border-transparent text-gray-400 hover:text-white'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>Requests</span>
              {incomingRequests.length > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-mono rounded-full bg-[#f26419] text-black font-bold">
                  {incomingRequests.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab('search')}
              className={`py-3.5 px-4 text-xs font-semibold tracking-wider uppercase border-b-2 transition-all flex items-center gap-2 ${
                activeTab === 'search'
                  ? 'border-[#f26419] text-[#f26419]'
                  : 'border-transparent text-gray-400 hover:text-white'
              }`}
            >
              <Search className="w-4 h-4" />
              <span>Find People</span>
            </button>
          </div>

          {/* Error Banner */}
          {errorMsg && (
            <div className="mx-6 mt-4 p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-xs text-red-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span className="flex-1">{errorMsg}</span>
              <button onClick={() => setErrorMsg(null)} className="text-red-400 hover:text-white">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Modal Content Area */}
          <div className="p-6 overflow-y-auto flex-1 space-y-4">
            {/* TAB 1: FRIENDS */}
            {activeTab === 'friends' && (
              <div className="space-y-4">
                {friends.length > 0 && (
                  <div className="relative">
                    <Search className="w-4 h-4 absolute left-3 top-3 text-gray-500" />
                    <input
                      type="text"
                      placeholder="Filter friends by name or @username..."
                      value={friendFilter}
                      onChange={(e) => setFriendFilter(e.target.value)}
                      className="w-full bg-black/60 border border-white/10 rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#f26419]"
                    />
                  </div>
                )}

                {filteredFriends.length === 0 ? (
                  <div className="py-12 text-center space-y-3">
                    <Users className="w-10 h-10 text-gray-600 mx-auto" />
                    <p className="text-sm font-medium text-gray-400">
                      {friends.length === 0 ? 'No friends added yet' : 'No matching friends found'}
                    </p>
                    <p className="text-xs text-gray-500 max-w-xs mx-auto">
                      Use the "Find People" tab to search for other members and send friend requests.
                    </p>
                    {friends.length === 0 && (
                      <button
                        onClick={() => setActiveTab('search')}
                        className="mt-2 px-4 py-2 bg-[#f26419] text-black text-xs font-semibold rounded-lg uppercase tracking-wider hover:bg-white transition-all inline-flex items-center gap-2"
                      >
                        <UserPlus className="w-4 h-4" />
                        <span>Find Friends</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5">
                    {filteredFriends.map((friend) => {
                      const isLoading = actionLoading[friend.uid];
                      const feedback = actionFeedback[friend.uid];

                      return (
                        <div
                          key={friend.uid}
                          className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/5 hover:border-white/10 transition-all"
                        >
                          <div
                            onClick={() => setSelectedUser(friend)}
                            className="flex items-center gap-3 cursor-pointer group flex-1"
                          >
                            {friend.photoURL ? (
                              <img
                                referrerPolicy="no-referrer"
                                src={friend.photoURL}
                                alt={friend.displayName || 'Friend'}
                                className="w-10 h-10 rounded-full object-cover ring-2 ring-white/10 group-hover:ring-[#f26419] transition-all"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-full ring-2 ring-white/10 group-hover:ring-[#f26419] bg-[#1a1a1a] flex items-center justify-center text-xs font-bold text-white uppercase transition-all">
                                {(friend.displayName || 'U').slice(0, 2)}
                              </div>
                            )}
                            <div>
                              <h4 className="text-xs font-semibold text-white group-hover:text-[#f26419] transition-colors flex items-center gap-1.5">
                                {friend.displayName || 'ROOM Member'}
                              </h4>
                              <p className="text-[10px] text-gray-400 font-mono">
                                @{friend.username || friend.usernameLower || 'member'}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {activeRoomId && (
                              <button
                                onClick={() => handleInviteToRoomAction(friend)}
                                disabled={isLoading}
                                className="px-3 py-1.5 bg-[#f26419]/20 border border-[#f26419]/40 hover:bg-[#f26419] hover:text-black text-[#f26419] text-[11px] font-semibold rounded-lg transition-all flex items-center gap-1.5"
                                title={`Invite to ${activeRoomName || 'Room'}`}
                              >
                                {isLoading ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Send className="w-3.5 h-3.5" />
                                )}
                                <span>{feedback || 'Invite'}</span>
                              </button>
                            )}

                            <button
                              onClick={() => setSelectedUser(friend)}
                              className="px-3 py-1.5 bg-white/5 hover:bg-white/10 text-gray-300 text-[11px] font-medium rounded-lg transition-all"
                            >
                              Profile
                            </button>

                            <button
                              onClick={() => handleRemoveFriendAction(friend)}
                              disabled={isLoading}
                              className="p-2 text-gray-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all"
                              title="Remove friend"
                            >
                              <UserX className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: REQUESTS */}
            {activeTab === 'requests' && (
              <div className="space-y-6">
                {/* Incoming Requests */}
                <div className="space-y-3">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-gray-400 flex items-center gap-2">
                    <span>Received Friend Requests</span>
                    <span className="px-2 py-0.5 rounded-full bg-white/5 text-gray-300 text-[10px]">
                      {incomingRequests.length}
                    </span>
                  </h3>

                  {incomingRequests.length === 0 ? (
                    <p className="text-xs text-gray-500 italic p-3 bg-white/[0.02] rounded-lg border border-white/5">
                      No pending incoming friend requests.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {incomingRequests.map(({ friendship, profile }) => {
                        const isLoading = actionLoading[profile.uid];
                        const feedback = actionFeedback[profile.uid];

                        return (
                          <div
                            key={friendship.id}
                            className="flex items-center justify-between p-3 bg-white/[0.03] border border-white/10 rounded-xl"
                          >
                            <div className="flex items-center gap-3">
                              {profile.photoURL ? (
                                <img
                                  referrerPolicy="no-referrer"
                                  src={profile.photoURL}
                                  alt={profile.displayName || 'User'}
                                  className="w-10 h-10 rounded-full object-cover"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-full bg-[#1a1a1a] border border-white/10 flex items-center justify-center text-xs font-bold text-white uppercase">
                                  {(profile.displayName || 'U').slice(0, 2)}
                                </div>
                              )}
                              <div>
                                <h4 className="text-xs font-semibold text-white">
                                  {profile.displayName || 'ROOM Member'}
                                </h4>
                                <p className="text-[10px] text-gray-400 font-mono">
                                  @{profile.username || 'member'}
                                </p>
                              </div>
                            </div>

                            {feedback ? (
                              <span className="text-xs font-semibold text-emerald-400 font-mono">{feedback}</span>
                            ) : (
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={() => handleRespondRequest(friendship.id, profile.uid, 'accept')}
                                  disabled={isLoading}
                                  className="px-3 py-1.5 bg-emerald-500 text-black text-xs font-semibold rounded-lg hover:bg-emerald-400 transition-all flex items-center gap-1"
                                >
                                  {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserCheck className="w-3.5 h-3.5" />}
                                  <span>Accept</span>
                                </button>
                                <button
                                  onClick={() => handleRespondRequest(friendship.id, profile.uid, 'reject')}
                                  disabled={isLoading}
                                  className="px-3 py-1.5 bg-white/5 text-gray-400 hover:text-white hover:bg-white/10 text-xs font-medium rounded-lg transition-all"
                                >
                                  Decline
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Outgoing Requests */}
                <div className="space-y-3 pt-2 border-t border-white/5">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-gray-400 flex items-center gap-2">
                    <span>Sent Pending Requests</span>
                    <span className="px-2 py-0.5 rounded-full bg-white/5 text-gray-300 text-[10px]">
                      {outgoingRequests.length}
                    </span>
                  </h3>

                  {outgoingRequests.length === 0 ? (
                    <p className="text-xs text-gray-500 italic p-3 bg-white/[0.02] rounded-lg border border-white/5">
                      No sent friend requests pending response.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {outgoingRequests.map(({ friendship, profile }) => (
                        <div
                          key={friendship.id}
                          className="flex items-center justify-between p-3 bg-white/[0.02] border border-white/5 rounded-xl"
                        >
                          <div className="flex items-center gap-3">
                            {profile.photoURL ? (
                              <img
                                referrerPolicy="no-referrer"
                                src={profile.photoURL}
                                alt={profile.displayName || 'User'}
                                className="w-9 h-9 rounded-full object-cover"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-full bg-[#1a1a1a] border border-white/10 flex items-center justify-center text-[10px] font-bold text-white uppercase">
                                {(profile.displayName || 'U').slice(0, 2)}
                              </div>
                            )}
                            <div>
                              <h4 className="text-xs font-semibold text-white">
                                {profile.displayName || 'ROOM Member'}
                              </h4>
                              <p className="text-[10px] text-gray-400 font-mono">
                                @{profile.username || 'member'}
                              </p>
                            </div>
                          </div>

                          <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-full border border-amber-500/20 flex items-center gap-1">
                            <Clock className="w-3 h-3" /> Pending
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: FIND PEOPLE */}
            {activeTab === 'search' && (
              <div className="space-y-4">
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-3.5 text-gray-500" />
                  <input
                    type="text"
                    placeholder="Search members by name or @username..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    autoFocus
                    className="w-full bg-black/60 border border-white/10 rounded-xl pl-9 pr-4 py-3 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#f26419]"
                  />
                  {isSearching && (
                    <Loader2 className="w-4 h-4 absolute right-3 top-3.5 text-[#f26419] animate-spin" />
                  )}
                </div>

                {!searchQuery.trim() ? (
                  <div className="py-12 text-center space-y-2 text-gray-500">
                    <Search className="w-8 h-8 mx-auto text-gray-600" />
                    <p className="text-xs font-mono uppercase">Type a name or username to search ROOM members</p>
                  </div>
                ) : searchResults.length === 0 && !isSearching ? (
                  <div className="py-12 text-center text-gray-500 text-xs font-mono">
                    No members matching "{searchQuery}"
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5">
                    {searchResults.map((userItem) => {
                      const rel = relationshipMap[userItem.uid] || { status: 'none', isRequester: false, friendshipId: '' };
                      const isLoading = actionLoading[userItem.uid];
                      const feedback = actionFeedback[userItem.uid];

                      return (
                        <div
                          key={userItem.uid}
                          className="flex items-center justify-between p-3.5 bg-white/[0.03] border border-white/5 rounded-xl hover:border-white/10 transition-all"
                        >
                          <div
                            onClick={() => setSelectedUser(userItem)}
                            className="flex items-center gap-3 cursor-pointer group flex-1"
                          >
                            {userItem.photoURL ? (
                              <img
                                referrerPolicy="no-referrer"
                                src={userItem.photoURL}
                                alt={userItem.displayName || 'User'}
                                className="w-10 h-10 rounded-full object-cover ring-2 ring-white/10 group-hover:ring-[#f26419] transition-all"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-full ring-2 ring-white/10 group-hover:ring-[#f26419] bg-[#1a1a1a] flex items-center justify-center text-xs font-bold text-white uppercase transition-all">
                                {(userItem.displayName || 'U').slice(0, 2)}
                              </div>
                            )}
                            <div>
                              <h4 className="text-xs font-semibold text-white group-hover:text-[#f26419] transition-colors">
                                {userItem.displayName || 'ROOM Member'}
                              </h4>
                              <p className="text-[10px] text-gray-400 font-mono">
                                @{userItem.username || 'member'}
                              </p>
                            </div>
                          </div>

                          <div>
                            {rel.status === 'accepted' ? (
                              <span className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-400 text-xs font-semibold flex items-center gap-1 border border-emerald-500/30">
                                <UserCheck className="w-3.5 h-3.5" /> Friends
                              </span>
                            ) : rel.status === 'pending' && rel.isRequester ? (
                              <span className="px-3 py-1.5 rounded-lg bg-amber-500/20 text-amber-400 text-xs font-semibold flex items-center gap-1 border border-amber-500/30">
                                <Clock className="w-3.5 h-3.5" /> Sent
                              </span>
                            ) : rel.status === 'pending' && !rel.isRequester ? (
                              <button
                                onClick={() => handleRespondRequest(rel.friendshipId, userItem.uid, 'accept')}
                                disabled={isLoading}
                                className="px-3 py-1.5 bg-emerald-500 text-black text-xs font-semibold rounded-lg hover:bg-emerald-400 transition-all"
                              >
                                {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Accept Request'}
                              </button>
                            ) : (
                              <button
                                onClick={() => handleSendRequest(userItem)}
                                disabled={isLoading || Boolean(feedback)}
                                className="px-3 py-1.5 bg-[#f26419] text-black text-xs font-semibold rounded-lg uppercase tracking-wider hover:bg-white transition-all flex items-center gap-1.5"
                              >
                                {isLoading ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <UserPlus className="w-3.5 h-3.5" />
                                )}
                                <span>{feedback || 'Add Friend'}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </motion.div>
      </div>

      {/* Detail User Profile Modal */}
      {selectedUser && (
        <UserProfileModal
          user={selectedUser}
          onClose={() => setSelectedUser(null)}
          activeRoomId={activeRoomId}
          activeRoomName={activeRoomName}
          activeInviteCode={activeInviteCode}
        />
      )}
    </>
  );
}
