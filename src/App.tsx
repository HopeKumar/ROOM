import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Page } from './types';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import LandingPage from './components/LandingPage';
import AuthPage from './components/AuthPage';
import DashboardPage from './components/DashboardPage';
import RoomPage from './components/RoomPage';
import SettingsPage from './components/SettingsPage';
import InvitePage from './components/InvitePage';
import NotFoundPage from './components/NotFoundPage';
import DatabaseExplorerPage from './components/DatabaseExplorerPage';
import LoadingOverlay from './components/LoadingOverlay';
import { Layers, Compass, ExternalLink, Settings, Sparkles, LogIn, ShieldAlert, Database } from 'lucide-react';

import { getRoomByCodeOrId, parseRoomInput } from './lib/firebase';

const PROTECTED_PAGES: Page[] = ['DASHBOARD', 'ROOM_VIEW', 'SETTINGS', 'DATABASE_EXPLORER'];

function AppContent() {
  const { currentUser, loading: authLoading, isAuthenticated, requiresEmailVerification, logout } = useAuth();
  const [currentPage, setCurrentPage] = useState<Page>('LANDING');
  const [transitioning, setTransitioning] = useState(false);
  const [selectedRoomId, setSelectedRoomId] = useState<string>('');
  const [selectedInviteCode, setSelectedInviteCode] = useState<string>('');
  const [pendingRoomId, setPendingRoomId] = useState<string | null>(null);
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(null);
  const [showDevNavigator, setShowDevNavigator] = useState(true);

  // Check URL params or path for invite or room links on launch and preserve intended destination
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const inviteParam = params.get('invite') || params.get('code');
      const roomParam = params.get('room') || params.get('join') || params.get('id');
      if (inviteParam) {
        setSelectedInviteCode(inviteParam.trim());
        setPendingInviteCode(inviteParam.trim());
        setCurrentPage('INVITE');
      } else if (roomParam) {
        setSelectedRoomId(roomParam.trim());
        setPendingRoomId(roomParam.trim());
        setCurrentPage('ROOM_VIEW');
      } else {
        const parsed = parseRoomInput(window.location.href);
        if (parsed) {
          const path = window.location.pathname.toLowerCase();
          if (path.includes('invite')) {
            setSelectedInviteCode(parsed);
            setPendingInviteCode(parsed);
            setCurrentPage('INVITE');
          } else {
            setSelectedRoomId(parsed);
            setPendingRoomId(parsed);
            setCurrentPage('ROOM_VIEW');
          }
        }
      }
    } catch (_) {}
  }, []);

  // Smooth loading transition simulator when pages are switched
  const navigateWithTransition = (page: Page) => {
    setTransitioning(true);
    setTimeout(() => {
      setCurrentPage(page);
      setTransitioning(false);
    }, 400);
  };

  const handleJoinRoomDirect = async (codeOrUrl: string) => {
    const raw = (codeOrUrl || '').trim();
    if (!raw) return;
    try {
      const resolved = await getRoomByCodeOrId(raw);
      if (resolved) {
        setSelectedRoomId(resolved.id);
        setSelectedInviteCode(resolved.inviteCode || '');
        if (isAuthenticated) {
          navigateWithTransition('ROOM_VIEW');
        } else {
          setPendingRoomId(resolved.id);
          setPendingInviteCode(resolved.inviteCode || raw);
          setSelectedInviteCode(resolved.inviteCode || '');
          navigateWithTransition('INVITE');
        }
      } else {
        setSelectedInviteCode(raw);
        setPendingInviteCode(raw);
        navigateWithTransition('INVITE');
      }
    } catch {
      setSelectedInviteCode(raw);
      setPendingInviteCode(raw);
      navigateWithTransition('INVITE');
    }
  };

  // Redirect logic: Send authenticated users to intended destination or Dashboard
  useEffect(() => {
    if (authLoading) return;

    if (isAuthenticated) {
      if (['AUTH_LOGIN', 'AUTH_REGISTER', 'AUTH_FORGOT', 'AUTH_VERIFICATION'].includes(currentPage)) {
        if (pendingRoomId) {
          const target = pendingRoomId;
          setPendingRoomId(null);
          setPendingInviteCode(null);
          setSelectedRoomId(target);
          setCurrentPage('ROOM_VIEW');
        } else if (pendingInviteCode) {
          const code = pendingInviteCode;
          setPendingInviteCode(null);
          getRoomByCodeOrId(code).then((resolved) => {
            if (resolved) {
              setSelectedRoomId(resolved.id);
              setCurrentPage('ROOM_VIEW');
            } else {
              setSelectedInviteCode(code);
              setCurrentPage('INVITE');
            }
          }).catch(() => {
            setSelectedInviteCode(code);
            setCurrentPage('INVITE');
          });
        } else {
          setCurrentPage('DASHBOARD');
        }
      }
    }
  }, [isAuthenticated, authLoading, currentPage, pendingRoomId, pendingInviteCode]);

  // Pre-load intended state if logged in directly (Google Meet style auto-entry)
  const handleLoginSuccess = async () => {
    let targetRoomId = pendingRoomId;
    if (!targetRoomId && pendingInviteCode) {
      try {
        const resolved = await getRoomByCodeOrId(pendingInviteCode);
        if (resolved) {
          targetRoomId = resolved.id;
        }
      } catch (_) {}
    }
    if (targetRoomId) {
      setPendingRoomId(null);
      setPendingInviteCode(null);
      setSelectedRoomId(targetRoomId);
      navigateWithTransition('ROOM_VIEW');
    } else if (pendingInviteCode) {
      const target = pendingInviteCode;
      setPendingInviteCode(null);
      setSelectedInviteCode(target);
      navigateWithTransition('INVITE');
    } else {
      navigateWithTransition('DASHBOARD');
    }
  };

  const handleLogout = async () => {
    await logout();
    navigateWithTransition('LANDING');
  };

  // Check if current page is protected
  const isProtected = PROTECTED_PAGES.includes(currentPage);
  const canAccessProtected = isAuthenticated;

  // Render initial loading screen while Firebase verifies authoritative auth state
  if (authLoading) {
    return (
      <div id="app_loading_initial" className="min-h-screen premium-bg-gradient text-[#f5f5f7] flex items-center justify-center">
        <LoadingOverlay />
      </div>
    );
  }

  // Active page to render (guards protected routes)
  let activePageToRender: Page = currentPage;
  if (isProtected && !canAccessProtected) {
    activePageToRender = 'AUTH_LOGIN';
  }

  return (
    <div id="app_frame" className="min-h-screen premium-bg-gradient text-[#f5f5f7] relative">
      
      {/* Immersive Loading Screen simulator */}
      <AnimatePresence>
        {transitioning && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 pointer-events-auto"
          >
            <LoadingOverlay />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Pages Canvas Router */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activePageToRender}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="min-h-screen"
        >
          {activePageToRender === 'LANDING' && (
            <LandingPage 
              onNavigate={navigateWithTransition} 
              onJoinRoomDirect={handleJoinRoomDirect}
            />
          )}

          {activePageToRender === 'AUTH_LOGIN' && (
            <AuthPage 
              initialTab="LOGIN" 
              onNavigate={navigateWithTransition} 
              onLoginSuccess={handleLoginSuccess} 
              invitedTarget={pendingInviteCode || selectedInviteCode || pendingRoomId || selectedRoomId}
            />
          )}

          {activePageToRender === 'AUTH_REGISTER' && (
            <AuthPage 
              initialTab="REGISTER" 
              onNavigate={navigateWithTransition} 
              onLoginSuccess={handleLoginSuccess} 
              invitedTarget={pendingInviteCode || selectedInviteCode || pendingRoomId || selectedRoomId}
            />
          )}

          {activePageToRender === 'AUTH_FORGOT' && (
            <AuthPage 
              initialTab="FORGOT" 
              onNavigate={navigateWithTransition} 
              onLoginSuccess={handleLoginSuccess} 
              invitedTarget={pendingInviteCode || selectedInviteCode || pendingRoomId || selectedRoomId}
            />
          )}

          {activePageToRender === 'DASHBOARD' && (
            <DashboardPage 
              onNavigate={navigateWithTransition} 
              onSelectRoom={(roomId) => {
                setSelectedRoomId(roomId);
                navigateWithTransition('ROOM_VIEW');
              }}
              onLogout={handleLogout}
            />
          )}

          {activePageToRender === 'ROOM_VIEW' && (
            <RoomPage 
              roomId={selectedRoomId} 
              onNavigate={navigateWithTransition} 
            />
          )}

          {activePageToRender === 'SETTINGS' && (
            <SettingsPage onNavigate={navigateWithTransition} />
          )}

          {activePageToRender === 'INVITE' && (
            <InvitePage 
              roomId={selectedRoomId}
              inviteCode={selectedInviteCode}
              onNavigate={navigateWithTransition}
              onSelectRoom={(roomId) => {
                setSelectedRoomId(roomId);
                navigateWithTransition('ROOM_VIEW');
              }}
            />
          )}

          {activePageToRender === 'NOT_FOUND' && (
            <NotFoundPage onNavigate={navigateWithTransition} />
          )}

          {activePageToRender === 'DESIGN_SYSTEM' && (
            <NotFoundPage onNavigate={navigateWithTransition} />
          )}

          {activePageToRender === 'DATABASE_EXPLORER' && (
            <DatabaseExplorerPage onNavigate={navigateWithTransition} />
          )}
        </motion.div>
      </AnimatePresence>

      {/* Premium Floating Quick Navigation Portal for reviewers (Development Only) */}
      {((import.meta as any).env.DEV) && (
      <div 
        id="dev_navigation_capsule" 
        className="fixed bottom-6 right-6 z-50 bg-[#111111]/95 backdrop-blur-md border border-[#262626] p-4 rounded-sm shadow-2xl max-w-sm w-80 space-y-3 transition-all duration-300"
      >
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#f26419] animate-pulse" />
            <span className="text-[10px] font-mono uppercase tracking-widest text-white font-semibold">ROOM Screen Navigator</span>
          </div>
          <button 
            onClick={() => setShowDevNavigator(!showDevNavigator)}
            className="text-[9px] font-mono text-gray-500 hover:text-white uppercase"
          >
            {showDevNavigator ? 'Hide' : 'Show'}
          </button>
        </div>

        {showDevNavigator && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[9px] font-mono text-gray-400 bg-black/40 px-2 py-1 rounded">
              <span>Auth: {isAuthenticated ? 'Firebase User' : 'Logged Out'}</span>
              {isAuthenticated && currentUser?.email && (
                <span className="text-[#f26419] truncate max-w-[120px]">{currentUser.email}</span>
              )}
            </div>
            
            <div className="grid grid-cols-2 gap-1.5 text-[9px] font-mono uppercase tracking-wider">
              <button 
                onClick={() => navigateWithTransition('LANDING')}
                className={`py-1 px-2 rounded-sm text-left truncate transition-colors ${currentPage === 'LANDING' ? 'bg-[#f26419]/20 text-[#f26419]' : 'bg-[#090909] text-gray-400 hover:text-white'}`}
              >
                1. Landing
              </button>
              <button 
                onClick={() => navigateWithTransition('AUTH_LOGIN')}
                className={`py-1 px-2 rounded-sm text-left truncate transition-colors ${currentPage === 'AUTH_LOGIN' ? 'bg-[#f26419]/20 text-[#f26419]' : 'bg-[#090909] text-gray-400 hover:text-white'}`}
              >
                2. Auth Login
              </button>
              <button 
                onClick={() => navigateWithTransition('AUTH_REGISTER')}
                className={`py-1 px-2 rounded-sm text-left truncate transition-colors ${currentPage === 'AUTH_REGISTER' ? 'bg-[#f26419]/20 text-[#f26419]' : 'bg-[#090909] text-gray-400 hover:text-white'}`}
              >
                3. Auth Register
              </button>
              <button 
                onClick={() => navigateWithTransition('AUTH_VERIFICATION')}
                className={`py-1 px-2 rounded-sm text-left truncate transition-colors ${currentPage === 'AUTH_VERIFICATION' ? 'bg-[#f26419]/20 text-[#f26419]' : 'bg-[#090909] text-gray-400 hover:text-white'}`}
              >
                4. Verify Code
              </button>
              <button 
                onClick={() => navigateWithTransition('DASHBOARD')}
                className={`py-1 px-2 rounded-sm text-left truncate transition-colors ${currentPage === 'DASHBOARD' ? 'bg-[#f26419]/20 text-[#f26419]' : 'bg-[#090909] text-gray-400 hover:text-white'}`}
              >
                5. Clubhouse
              </button>
              <button 
                onClick={() => navigateWithTransition('ROOM_VIEW')}
                className={`py-1 px-2 rounded-sm text-left truncate transition-colors ${currentPage === 'ROOM_VIEW' ? 'bg-[#f26419]/20 text-[#f26419]' : 'bg-[#090909] text-gray-400 hover:text-white'}`}
              >
                6. Room View
              </button>
              <button 
                onClick={() => navigateWithTransition('SETTINGS')}
                className={`py-1 px-2 rounded-sm text-left truncate transition-colors ${currentPage === 'SETTINGS' ? 'bg-[#f26419]/20 text-[#f26419]' : 'bg-[#090909] text-gray-400 hover:text-white'}`}
              >
                7. Settings
              </button>
              <button 
                onClick={() => navigateWithTransition('INVITE')}
                className={`py-1 px-2 rounded-sm text-left truncate transition-colors ${currentPage === 'INVITE' ? 'bg-[#f26419]/20 text-[#f26419]' : 'bg-[#090909] text-gray-400 hover:text-white'}`}
              >
                8. Invite Page
              </button>
              <button 
                onClick={() => navigateWithTransition('DATABASE_EXPLORER')}
                className={`py-1 px-2 rounded-sm text-left truncate transition-colors font-bold ${currentPage === 'DATABASE_EXPLORER' ? 'bg-[#10b981]/30 text-[#10b981]' : 'bg-[#10b981]/10 text-[#10b981] hover:bg-[#10b981]/20'}`}
              >
                9. DB Explorer
              </button>
              <button 
                onClick={() => navigateWithTransition('NOT_FOUND')}
                className={`py-1 px-2 rounded-sm text-left truncate transition-colors ${currentPage === 'NOT_FOUND' ? 'bg-[#f26419]/20 text-[#f26419]' : 'bg-[#090909] text-gray-400 hover:text-white'}`}
              >
                10. 404 Error
              </button>
            </div>
          </div>
        )}
      </div>
      )}

    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

