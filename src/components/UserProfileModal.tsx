import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, UserPlus, UserCheck, UserX, Clock, Send, Sparkles, Tv, ShieldCheck } from 'lucide-react';
import { UserProfile, FriendshipStatus } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { getRelationshipStatus, sendFriendRequest, removeFriend, respondToFriendRequest, inviteFriendToRoom } from '../lib/social';

interface UserProfileModalProps {
  user: UserProfile | null;
  onClose: () => void;
  activeRoomId?: string;
  activeRoomName?: string;
  activeInviteCode?: string;
}

export default function UserProfileModal({
  user,
  onClose,
  activeRoomId,
  activeRoomName,
  activeInviteCode
}: UserProfileModalProps) {
  const { currentUser } = useAuth();
  const [relationship, setRelationship] = useState<{
    status: FriendshipStatus | 'none';
    friendshipId: string;
    isRequester: boolean;
  }>({ status: 'none', friendshipId: '', isRequester: false });
  const [loadingAction, setLoadingAction] = useState(false);
  const [invited, setInvited] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !currentUser) return;
    let isMounted = true;

    const checkRelationship = async () => {
      try {
        const res = await getRelationshipStatus(currentUser.uid, user.uid);
        if (isMounted) setRelationship(res);
      } catch (err: any) {
        if (isMounted) console.warn('Error checking relationship:', err);
      }
    };

    checkRelationship();
    return () => {
      isMounted = false;
    };
  }, [user, currentUser]);

  if (!user) return null;

  const isSelf = currentUser?.uid === user.uid;

  const handleAddFriend = async () => {
    if (!currentUser || isSelf) return;
    setLoadingAction(true);
    setError(null);
    try {
      await sendFriendRequest(
        {
          uid: currentUser.uid,
          displayName: currentUser.displayName,
          photoURL: currentUser.photoURL
        },
        user
      );
      setRelationship({
        status: 'pending',
        friendshipId: `${currentUser.uid}_${user.uid}`,
        isRequester: true
      });
    } catch (err: any) {
      setError(err.message || 'Failed to send friend request.');
    } finally {
      setLoadingAction(false);
    }
  };

  const handleAcceptRequest = async () => {
    if (!currentUser || !relationship.friendshipId) return;
    setLoadingAction(true);
    setError(null);
    try {
      await respondToFriendRequest(
        relationship.friendshipId,
        'accept',
        currentUser.uid,
        {
          displayName: currentUser.displayName,
          photoURL: currentUser.photoURL
        }
      );
      setRelationship(prev => ({ ...prev, status: 'accepted' }));
    } catch (err: any) {
      setError(err.message || 'Failed to accept friend request.');
    } finally {
      setLoadingAction(false);
    }
  };

  const handleRemoveFriend = async () => {
    if (!currentUser) return;
    if (!confirm(`Are you sure you want to remove ${user.displayName || 'this friend'}?`)) return;
    setLoadingAction(true);
    setError(null);
    try {
      await removeFriend(currentUser.uid, user.uid);
      setRelationship({ status: 'none', friendshipId: '', isRequester: false });
    } catch (err: any) {
      setError(err.message || 'Failed to remove friend.');
    } finally {
      setLoadingAction(false);
    }
  };

  const handleInviteToRoom = async () => {
    if (!currentUser || !activeRoomId || !activeRoomName) return;
    setLoadingAction(true);
    setError(null);
    try {
      await inviteFriendToRoom(
        {
          uid: currentUser.uid,
          displayName: currentUser.displayName,
          photoURL: currentUser.photoURL
        },
        user.uid,
        {
          id: activeRoomId,
          name: activeRoomName,
          inviteCode: activeInviteCode || 'ROOM'
        }
      );
      setInvited(true);
      setTimeout(() => setInvited(false), 3000);
    } catch (err: any) {
      setError(err.message || 'Failed to send room invite.');
    } finally {
      setLoadingAction(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          className="relative w-full max-w-sm bg-[#111111] border border-white/10 rounded-xl overflow-hidden shadow-2xl text-white"
        >
          {/* Cover Header */}
          <div className="h-28 bg-gradient-to-r from-[#f26419]/20 via-purple-900/20 to-black relative">
            <button
              onClick={onClose}
              className="absolute top-3 right-3 p-1.5 rounded-full bg-black/50 hover:bg-black text-gray-400 hover:text-white transition-all z-10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Profile Content */}
          <div className="px-6 pb-6 pt-0 relative">
            {/* Avatar */}
            <div className="-mt-12 mb-4 flex justify-between items-end">
              {user.photoURL ? (
                <img
                  referrerPolicy="no-referrer"
                  src={user.photoURL}
                  alt={user.displayName || 'User'}
                  className="w-20 h-20 rounded-full object-cover ring-4 ring-[#111111] bg-black"
                />
              ) : (
                <div className="w-20 h-20 rounded-full ring-4 ring-[#111111] bg-[#1a1a1a] flex items-center justify-center text-xl font-bold text-white uppercase border border-white/10">
                  {(user.displayName || 'U').slice(0, 2)}
                </div>
              )}
              {!isSelf && (
                <div className="mb-1">
                  {relationship.status === 'accepted' ? (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 text-[10px] font-mono tracking-wider uppercase flex items-center gap-1">
                      <UserCheck className="w-3 h-3" /> Friends
                    </span>
                  ) : relationship.status === 'pending' ? (
                    <span className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-400 text-[10px] font-mono tracking-wider uppercase flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Pending
                    </span>
                  ) : null}
                </div>
              )}
            </div>

            {/* Display Name & Username */}
            <div className="space-y-1">
              <h3 className="text-xl font-display font-semibold text-white tracking-tight flex items-center gap-2">
                {user.displayName || 'ROOM Member'}
                <ShieldCheck className="w-4 h-4 text-[#f26419]" />
              </h3>
              <p className="text-xs font-mono text-[#f26419]">
                @{user.username || user.usernameLower || 'member'}
              </p>
            </div>

            {/* Bio */}
            {user.bio ? (
              <p className="text-xs text-gray-300 font-light mt-3 leading-relaxed bg-white/[0.03] p-3 rounded-lg border border-white/5">
                "{user.bio}"
              </p>
            ) : (
              <p className="text-xs text-gray-500 italic font-light mt-3">
                No bio provided yet.
              </p>
            )}

            {error && (
              <p className="text-xs text-red-400 mt-3 p-2 bg-red-500/10 border border-red-500/20 rounded">
                {error}
              </p>
            )}

            {/* Action Buttons */}
            {!isSelf && (
              <div className="mt-6 space-y-2">
                {relationship.status === 'none' && (
                  <button
                    onClick={handleAddFriend}
                    disabled={loadingAction}
                    className="w-full py-2.5 bg-[#f26419] text-[#090909] rounded-lg text-xs font-semibold uppercase tracking-wider hover:bg-white hover:text-black transition-all flex items-center justify-center gap-2"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{loadingAction ? 'Sending Request...' : 'Add Friend'}</span>
                  </button>
                )}

                {relationship.status === 'pending' && !relationship.isRequester && (
                  <button
                    onClick={handleAcceptRequest}
                    disabled={loadingAction}
                    className="w-full py-2.5 bg-emerald-500 text-black rounded-lg text-xs font-semibold uppercase tracking-wider hover:bg-emerald-400 transition-all flex items-center justify-center gap-2"
                  >
                    <UserCheck className="w-4 h-4" />
                    <span>{loadingAction ? 'Accepting...' : 'Accept Friend Request'}</span>
                  </button>
                )}

                {relationship.status === 'accepted' && (
                  <div className="space-y-2">
                    {activeRoomId && (
                      <button
                        onClick={handleInviteToRoom}
                        disabled={loadingAction || invited}
                        className="w-full py-2.5 bg-white/10 hover:bg-[#f26419] hover:text-black text-white rounded-lg text-xs font-semibold uppercase tracking-wider transition-all flex items-center justify-center gap-2 border border-white/10"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{invited ? 'Invite Sent ✓' : `Invite to ${activeRoomName || 'Room'}`}</span>
                      </button>
                    )}

                    <button
                      onClick={handleRemoveFriend}
                      disabled={loadingAction}
                      className="w-full py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-lg text-xs font-medium transition-all flex items-center justify-center gap-2 border border-red-500/20"
                    >
                      <UserX className="w-3.5 h-3.5" />
                      <span>{loadingAction ? 'Removing...' : 'Remove Friend'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
