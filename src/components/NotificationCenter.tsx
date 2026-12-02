import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Bell, UserPlus, UserCheck, Send, CheckCheck, Clock, X, Tv, Sparkles, AlertCircle 
} from 'lucide-react';
import { UserNotification } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { listenToNotifications, markNotificationAsRead, markAllNotificationsAsRead } from '../lib/social';

interface NotificationCenterProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateToRoom?: (roomId: string, inviteCode?: string) => void;
  onOpenSocialModal?: (tab: 'friends' | 'requests' | 'search') => void;
}

export default function NotificationCenter({
  isOpen,
  onClose,
  onNavigateToRoom,
  onOpenSocialModal
}: NotificationCenterProps) {
  const { currentUser } = useAuth();
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!currentUser || !isOpen) return;

    const unsub = listenToNotifications(currentUser.uid, (list, count) => {
      setNotifications(list);
      setUnreadCount(count);
    });

    return () => unsub();
  }, [currentUser, isOpen]);

  if (!isOpen || !currentUser) return null;

  const handleNotificationClick = async (notif: UserNotification) => {
    if (!notif.read) {
      await markNotificationAsRead(currentUser.uid, notif.id);
    }

    onClose();

    if (notif.type === 'friend_request') {
      if (onOpenSocialModal) onOpenSocialModal('requests');
    } else if (notif.type === 'friend_request_accepted') {
      if (onOpenSocialModal) onOpenSocialModal('friends');
    } else if (notif.type === 'room_invite' || notif.type === 'friend_joined_room') {
      if (notif.roomId && onNavigateToRoom) {
        onNavigateToRoom(notif.roomId, notif.inviteCode);
      }
    }
  };

  const handleMarkAllRead = async () => {
    if (!currentUser || unreadCount === 0) return;
    await markAllNotificationsAsRead(currentUser.uid);
  };

  const formatRelativeTime = (timestamp: any) => {
    if (!timestamp) return 'Just now';
    const date = timestamp.seconds ? new Date(timestamp.seconds * 1000) : new Date(timestamp);
    if (isNaN(date.getTime())) return 'Recently';

    const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
    if (diffSec < 60) return 'Just now';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return `${Math.floor(diffSec / 86400)}d ago`;
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: 10, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 10, scale: 0.95 }}
        className="absolute right-0 top-12 w-80 sm:w-96 bg-[#111111] border border-white/10 shadow-2xl p-4 z-50 rounded-xl max-h-[500px] flex flex-col text-white"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 mb-2 border-b border-white/10">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#f26419]" />
            <span className="text-xs font-mono uppercase tracking-wider text-white font-semibold">
              Notifications
            </span>
            {unreadCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#f26419] text-black text-[10px] font-mono font-bold">
                {unreadCount}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {unreadCount > 0 && (
              <button
                onClick={handleMarkAllRead}
                className="text-[10px] text-[#f26419] hover:underline uppercase font-mono flex items-center gap-1"
              >
                <CheckCheck className="w-3 h-3" /> Mark all read
              </button>
            )}
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-white p-1 rounded hover:bg-white/5 transition-all"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Notifications List */}
        <div className="overflow-y-auto flex-1 space-y-2 pr-1">
          {notifications.length === 0 ? (
            <div className="py-8 text-center text-gray-500 space-y-1">
              <Bell className="w-8 h-8 mx-auto text-gray-600 opacity-50" />
              <p className="text-xs font-mono uppercase">No notifications yet</p>
              <p className="text-[11px] font-light text-gray-500">You're all caught up!</p>
            </div>
          ) : (
            notifications.map((notif) => {
              const isExpired = notif.expiresAt && Number(notif.expiresAt) < Date.now();

              return (
                <div
                  key={notif.id}
                  onClick={() => handleNotificationClick(notif)}
                  className={`p-3 rounded-lg transition-all cursor-pointer border flex items-start gap-3 ${
                    notif.read
                      ? 'bg-white/[0.01] border-white/5 hover:bg-white/[0.04]'
                      : 'bg-white/[0.05] border-[#f26419]/30 hover:bg-white/[0.08]'
                  }`}
                >
                  {/* Actor Avatar with Icon Overlay */}
                  <div className="relative shrink-0 mt-0.5">
                    {notif.actorAvatar ? (
                      <img
                        referrerPolicy="no-referrer"
                        src={notif.actorAvatar}
                        alt={notif.actorName}
                        className="w-8 h-8 rounded-full object-cover"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-[#1a1a1a] border border-white/10 flex items-center justify-center text-[10px] font-bold text-white uppercase">
                        {(notif.actorName || 'U').slice(0, 2)}
                      </div>
                    )}
                    <div className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[#111111] flex items-center justify-center text-[10px] border border-white/20">
                      {notif.type === 'friend_request' && <UserPlus className="w-2.5 h-2.5 text-amber-400" />}
                      {notif.type === 'friend_request_accepted' && <UserCheck className="w-2.5 h-2.5 text-emerald-400" />}
                      {notif.type === 'room_invite' && <Send className="w-2.5 h-2.5 text-[#f26419]" />}
                      {notif.type === 'friend_joined_room' && <Tv className="w-2.5 h-2.5 text-blue-400" />}
                    </div>
                  </div>

                  {/* Body & Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white truncate">{notif.title}</span>
                      <span className="text-[10px] text-gray-500 font-mono shrink-0">
                        {formatRelativeTime(notif.createdAt)}
                      </span>
                    </div>

                    <p className="text-xs text-gray-300 font-light mt-0.5 leading-snug">
                      {notif.body}
                    </p>

                    {/* Expiration or CTA */}
                    {notif.type === 'room_invite' && (
                      <div className="mt-2 flex items-center justify-between">
                        {isExpired ? (
                          <span className="text-[10px] text-red-400 font-mono">Expired</span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-[#f26419]/20 text-[#f26419] text-[10px] font-mono uppercase font-bold hover:bg-[#f26419] hover:text-black transition-all">
                            Join Room →
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {!notif.read && (
                    <span className="w-2 h-2 rounded-full bg-[#f26419] shrink-0 mt-2" />
                  )}
                </div>
              );
            })
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
