import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { 
  User, Bell, History, Image as ImageIcon, Check, ArrowLeft, Save, 
  Trash2, Shield, Lock, Volume2, Globe, Heart
} from 'lucide-react';
import { Page, User as UserType, RoomHistoryItem, SharedMemory } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { ensureUserProfile, auth } from '../lib/firebase';
import { api } from '../lib/api';

interface SettingsPageProps {
  onNavigate: (page: Page) => void;
}

export default function SettingsPage({ onNavigate }: SettingsPageProps) {
  const { currentUser, userProfile: authProfile, isGuest, reloadUser } = useAuth();
  const [activeTab, setActiveTab] = useState<'profile' | 'notifications' | 'history' | 'memories'>('profile');
  const [displayName, setDisplayName] = useState(authProfile?.displayName || currentUser?.displayName || 'Room Member');
  const [avatar, setAvatar] = useState(authProfile?.photoURL || currentUser?.photoURL || '');
  const [bio, setBio] = useState(authProfile?.bio || '');
  const [historyList, setHistoryList] = useState<RoomHistoryItem[]>([]);
  const [memories, setMemories] = useState<SharedMemory[]>([]);
  const [successMsg, setSuccessMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (authProfile) {
      if (authProfile.displayName) setDisplayName(authProfile.displayName);
      if (authProfile.photoURL !== undefined) setAvatar(authProfile.photoURL || '');
      if (authProfile.bio) setBio(authProfile.bio);
    }
  }, [authProfile]);

  // Toggles for notifications
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [roomAlerts, setRoomAlerts] = useState(true);
  const [statusAlerts, setStatusAlerts] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      if (auth.currentUser) {
        await api.users.updateProfile({
          displayName,
          photoURL: avatar,
          bio,
        });
        await reloadUser();
      }
      setSuccessMsg('Settings saved successfully.');
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (err: any) {
      console.error('Failed to update profile:', err);
      setSuccessMsg('Settings saved locally.');
      setTimeout(() => setSuccessMsg(''), 3000);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteHistory = (id: string) => {
    setHistoryList(historyList.filter(item => item.id !== id));
  };

  const handleDeleteMemory = (id: string) => {
    setMemories(memories.filter(item => item.id !== id));
  };

  const userEmail = currentUser?.email || 'Email unavailable';

  return (
    <div id="settings_page_root" className="relative min-h-screen bg-transparent text-[#f5f5f7] font-sans selection:bg-[#f26419]/30 overflow-hidden">
      
      {/* Immersive background glowing highlights to brighten the static dark layout */}
      <div className="absolute top-[10%] right-[-5%] w-[500px] h-[500px] rounded-full bg-[#f26419]/5 blur-[120px] pointer-events-none z-0" />
      <div className="absolute bottom-[10%] left-[-5%] w-[400px] h-[400px] rounded-full bg-[#0070f3]/5 blur-[100px] pointer-events-none z-0" />

      {/* Settings Top Bar */}
      <header className="relative z-10 sticky top-0 bg-[#0d0f17]/80 backdrop-blur-md border-b border-white/5 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <button 
            onClick={() => onNavigate('DASHBOARD')}
            className="p-1.5 hover:bg-[#111111] rounded-sm text-gray-400 hover:text-white transition-all"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-3">
            <span className="font-display text-lg font-medium tracking-widest text-[#f5f5f7]">ROOM</span>
            <span className="text-[10px] font-mono text-gray-600 uppercase">/ Settings</span>
          </div>
        </div>

        <button 
          onClick={() => onNavigate('DASHBOARD')}
          className="px-4 py-2 bg-[#111111] border border-[#1b1b1b] hover:border-gray-500 rounded-sm text-xs font-mono uppercase tracking-widest text-gray-400 hover:text-white transition-colors"
        >
          Clubhouse Dashboard
        </button>
      </header>

      {/* Main Container Grid */}
      <main className="relative z-10 max-w-5xl mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-4 gap-8">
        
        {/* Left vertical tabs menu */}
        <div className="md:col-span-1 space-y-2">
          <span className="text-[10px] font-mono uppercase tracking-widest text-gray-500 block mb-3 px-3">Preference Sectors</span>
          <button 
            onClick={() => setActiveTab('profile')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-sm text-xs font-medium tracking-wider uppercase transition-all text-left ${activeTab === 'profile' ? 'bg-[#f26419] text-[#090909]' : 'text-gray-400 hover:bg-[#111111] hover:text-white'}`}
          >
            <User className="w-4 h-4" />
            <span>Profile Studio</span>
          </button>
          <button 
            onClick={() => setActiveTab('notifications')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-sm text-xs font-medium tracking-wider uppercase transition-all text-left ${activeTab === 'notifications' ? 'bg-[#f26419] text-[#090909]' : 'text-gray-400 hover:bg-[#111111] hover:text-white'}`}
          >
            <Bell className="w-4 h-4" />
            <span>Notifications</span>
          </button>
          <button 
            onClick={() => setActiveTab('history')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-sm text-xs font-medium tracking-wider uppercase transition-all text-left ${activeTab === 'history' ? 'bg-[#f26419] text-[#090909]' : 'text-gray-400 hover:bg-[#111111] hover:text-white'}`}
          >
            <History className="w-4 h-4" />
            <span>Past Gatherings</span>
          </button>
          <button 
            onClick={() => setActiveTab('memories')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-sm text-xs font-medium tracking-wider uppercase transition-all text-left ${activeTab === 'memories' ? 'bg-[#f26419] text-[#090909]' : 'text-gray-400 hover:bg-[#111111] hover:text-white'}`}
          >
            <ImageIcon className="w-4 h-4" />
            <span>Club Memories</span>
          </button>
        </div>

        {/* Right Active Tab detail panel */}
        <div className="md:col-span-3 bg-[#111111] border border-[#1b1b1b] p-8 rounded-sm">
          
          {activeTab === 'profile' && (
            <div className="space-y-8">
              <div>
                <h3 className="font-display text-xl font-light text-white mb-1">Profile Studio</h3>
                <p className="text-xs text-gray-400 font-light">Configure your unique digital clubhouse card identity.</p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-5 gap-8 items-start">
                
                {/* Form configuration - Left Side (3 of 5 columns) */}
                <form onSubmit={handleSaveProfile} className="lg:col-span-3 space-y-6">
                  
                  {/* Avatar changer */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-6">
                      {avatar ? (
                        <img referrerPolicy="no-referrer" src={avatar} alt="Avatar" className="w-16 h-16 rounded-full object-cover ring-2 ring-[#f26419]" />
                      ) : (
                        <div className="w-16 h-16 rounded-full bg-[#1b1b1b] border border-white/10 ring-2 ring-[#f26419] flex items-center justify-center text-lg font-bold text-white uppercase">
                          {(displayName || 'U').slice(0, 2)}
                        </div>
                      )}
                      <div className="space-y-1.5 flex-1">
                        <span className="text-xs font-mono uppercase tracking-widest text-gray-400 block">Avatar Image URL</span>
                        <div className="flex gap-2">
                          <input 
                            type="url"
                            placeholder="https://... (or leave blank for initials)"
                            value={avatar ?? ''}
                            onChange={(e) => setAvatar(e.target.value)}
                            className="flex-1 bg-[#090909] border border-[#1b1b1b] focus:border-[#f26419] rounded-sm py-2 px-3 text-xs outline-none text-gray-300"
                          />
                          {avatar && (
                            <button
                              type="button"
                              onClick={() => setAvatar('')}
                              className="text-[10px] bg-[#1b1b1b] px-2.5 py-1.5 rounded-sm border border-gray-800 text-gray-400 hover:text-white transition-colors"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[10px] font-mono uppercase tracking-widest text-gray-400 mb-2">Display Name</label>
                      <input 
                        type="text" 
                        required
                        value={displayName ?? ''}
                        onChange={(e) => setDisplayName(e.target.value)}
                        className="w-full bg-[#090909] border border-[#1b1b1b] focus:border-[#f26419] rounded-sm py-3 px-4 text-sm outline-none transition-all text-gray-300"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-mono uppercase tracking-widest text-gray-400 mb-2">Primary Email</label>
                      <input 
                        type="email" 
                        disabled
                        value={userEmail ?? ''}
                        className="w-full bg-[#090909]/40 border border-[#1b1b1b] rounded-sm py-3 px-4 text-sm outline-none text-gray-500 cursor-not-allowed"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono uppercase tracking-widest text-gray-400 mb-2">Short Bio</label>
                    <textarea 
                      placeholder="Tell your friends something about you..."
                      value={bio ?? ''}
                      onChange={(e) => setBio(e.target.value)}
                      className="w-full bg-[#090909] border border-[#1b1b1b] focus:border-[#f26419] rounded-sm py-3 px-4 text-sm outline-none transition-all text-gray-300 h-24 resize-none"
                    />
                  </div>

                  {successMsg && (
                    <div className="p-3 bg-green-950/20 border border-green-900/50 text-green-400 text-xs flex items-center gap-2">
                      <Check className="w-4 h-4" />
                      {successMsg}
                    </div>
                  )}

                  <button 
                    type="submit"
                    disabled={isSaving}
                    className="px-6 py-3.5 bg-[#f26419] text-[#090909] rounded-sm text-xs font-display font-medium uppercase tracking-widest hover:bg-white hover:text-black transition-colors flex items-center gap-2"
                  >
                    <Save className="w-4 h-4" />
                    <span>{isSaving ? 'Saving...' : 'Save Profile'}</span>
                  </button>
                </form>

                {/* VIP Clubhouse pass graphic mockup - Right Side (2 of 5 columns) */}
                <div className="lg:col-span-2 space-y-3">
                  <span className="text-[10px] font-mono uppercase tracking-widest text-gray-500 block">Your VIP Clubhouse Pass</span>
                  <div className="relative aspect-[1.58/1] rounded-lg overflow-hidden border border-[#f26419]/30 bg-black p-5 shadow-2xl flex flex-col justify-between group select-none">
                    {/* Background visual cover with live interaction glow */}
                    <div className="absolute inset-0 z-0 opacity-15 group-hover:opacity-25 transition-all duration-500">
                      <img 
                        referrerPolicy="no-referrer" 
                        src="https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=400&q=80" 
                        alt="" 
                        className="w-full h-full object-cover filter saturate-[1.2] blur-[1px]" 
                      />
                    </div>
                    {/* Card tint gradient */}
                    <div className="absolute inset-0 bg-gradient-to-tr from-black via-black/90 to-[#f26419]/15 z-0" />

                    {/* Card Content Header */}
                    <div className="relative z-10 flex justify-between items-start">
                      <div className="flex items-center gap-2">
                        <div className="w-5 h-5 rounded-full bg-[#f26419] flex items-center justify-center font-display font-bold text-black text-[9px] tracking-wider">
                          R
                        </div>
                        <span className="text-[9px] font-display font-medium tracking-widest text-white uppercase">ROOM CLUBHOUSE</span>
                      </div>
                      <span className="text-[8px] font-mono tracking-widest text-[#f26419] bg-[#f26419]/10 border border-[#f26419]/30 px-2 py-0.5 rounded-sm uppercase">
                        {isGuest ? 'DEMO GUEST' : 'FOUNDER'}
                      </span>
                    </div>

                    {/* Card Content Identity */}
                    <div className="relative z-10 flex items-center gap-3.5 py-1">
                      {avatar ? (
                        <img referrerPolicy="no-referrer" src={avatar} alt="" className="w-11 h-11 rounded-full object-cover ring-2 ring-[#f26419] shadow-lg" />
                      ) : (
                        <div className="w-11 h-11 rounded-full bg-[#1b1b1b] border border-white/10 ring-2 ring-[#f26419] shadow-lg flex items-center justify-center text-xs font-bold text-white uppercase">
                          {(displayName || 'U').slice(0, 2)}
                        </div>
                      )}
                      <div>
                        <h4 className="text-sm font-semibold tracking-wide text-white leading-tight truncate max-w-[130px]">{displayName || "Member"}</h4>
                        <span className="text-[9px] font-mono text-gray-400 tracking-wider uppercase block">
                          {isGuest ? 'GUEST PASS' : 'OFFICIAL MEMBER'}
                        </span>
                      </div>
                    </div>

                    {/* Card Content Footer info */}
                    <div className="relative z-10 border-t border-white/10 pt-2 flex justify-between items-end text-[8px] font-mono text-gray-500">
                      <div>
                        <span className="block text-[6px] uppercase tracking-widest text-gray-600">MEMBER ID</span>
                        <span className="text-white/80 font-mono truncate max-w-[90px] block">
                          {currentUser?.uid ? currentUser.uid.substring(0, 10).toUpperCase() : 'GUEST-001'}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[6px] uppercase tracking-widest text-gray-600">STATUS</span>
                        <span className="text-[#f26419] font-mono">{isGuest ? 'GUEST' : 'ACTIVE'}</span>
                      </div>
                      <div className="w-8 h-4 bg-white/5 rounded-sm flex items-center justify-center border border-white/10">
                        <span className="text-[6px] font-bold text-white/30 tracking-widest uppercase">RFID</span>
                      </div>
                    </div>
                  </div>
                </div>

              </div>
            </div>
          )}

          {activeTab === 'notifications' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-xl font-light text-white mb-1">Notification Settings</h3>
                <p className="text-xs text-gray-400 font-light">Determine when you want to receive invitations and sync-activity alerts.</p>
              </div>

              <div className="space-y-4 pt-4">
                <div className="flex items-center justify-between p-4 bg-[#090909] border border-[#1b1b1b] rounded-sm">
                  <div>
                    <h4 className="text-sm font-medium text-white mb-1">Email Invitations Alert</h4>
                    <p className="text-xs text-gray-500 font-light">Receive secure digest summaries when friends schedule movie nights.</p>
                  </div>
                  <input 
                    type="checkbox" 
                    checked={emailAlerts}
                    onChange={() => setEmailAlerts(!emailAlerts)}
                    className="w-4 h-4 accent-[#f26419] cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between p-4 bg-[#090909] border border-[#1b1b1b] rounded-sm">
                  <div>
                    <h4 className="text-sm font-medium text-white mb-1">Active Room Pings</h4>
                    <p className="text-xs text-gray-500 font-light">Notify me when a room I am a member of starts streaming.</p>
                  </div>
                  <input 
                    type="checkbox" 
                    checked={roomAlerts}
                    onChange={() => setRoomAlerts(!roomAlerts)}
                    className="w-4 h-4 accent-[#f26419] cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between p-4 bg-[#090909] border border-[#1b1b1b] rounded-sm">
                  <div>
                    <h4 className="text-sm font-medium text-white mb-1">Friend Status Shift</h4>
                    <p className="text-xs text-gray-500 font-light">Send native desktop notifications when close friends log in.</p>
                  </div>
                  <input 
                    type="checkbox" 
                    checked={statusAlerts}
                    onChange={() => setStatusAlerts(!statusAlerts)}
                    className="w-4 h-4 accent-[#f26419] cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'history' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-xl font-light text-white mb-1">Past Gatherings Log</h3>
                <p className="text-xs text-gray-400 font-light">Historical records of social streams you joined.</p>
              </div>

              {historyList.length > 0 ? (
                <div className="space-y-3 pt-4">
                  {historyList.map(hist => (
                    <div key={hist.id} className="p-4 bg-[#090909] border border-[#1b1b1b] rounded-sm flex justify-between items-center">
                      <div>
                        <h4 className="text-xs font-semibold text-white tracking-wide uppercase mb-1">{hist.roomName}</h4>
                        <p className="text-xs text-gray-400 font-light">{hist.mediaWatched} • <span className="text-gray-500">{hist.duration}</span></p>
                        <span className="text-[10px] font-mono text-gray-500">{hist.date}</span>
                      </div>
                      <button 
                        onClick={() => handleDeleteHistory(hist.id)}
                        className="p-1.5 text-gray-600 hover:text-red-500 transition-colors"
                        title="Delete record"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-12 text-gray-500 text-xs">No past history found.</div>
              )}
            </div>
          )}

          {activeTab === 'memories' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-xl font-light text-white mb-1">Club Memories</h3>
                <p className="text-xs text-gray-400 font-light">Securely saved moments and visual milestones pinned by your group.</p>
              </div>

              {memories.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4">
                  {memories.map(mem => (
                    <div key={mem.id} className="p-4 bg-[#090909] border border-[#1b1b1b] rounded-sm flex gap-4">
                      <img referrerPolicy="no-referrer" src={mem.imageUrl} alt={mem.title} className="w-16 h-12 object-cover rounded-sm filter grayscale hover:grayscale-0 transition-all" />
                      <div className="flex-grow min-w-0">
                        <h4 className="text-xs font-medium text-white truncate mb-0.5">{mem.title}</h4>
                        <p className="text-[11px] text-gray-400 font-light">{mem.roomName}</p>
                        <span className="text-[10px] font-mono text-gray-500 block">{mem.date}</span>
                      </div>
                      <button 
                        onClick={() => handleDeleteMemory(mem.id)}
                        className="text-gray-600 hover:text-red-400 transition-colors self-start"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-12 text-gray-500 text-xs">No club memories found.</div>
              )}
            </div>
          )}

        </div>
      </main>
    </div>
  );
}
