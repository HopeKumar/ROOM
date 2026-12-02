import React, { createContext, useContext, useState, useEffect } from 'react';
import { RoomAuthUser as FirebaseUser } from '../lib/firebase';
import { 
  auth,
  onAuthStateChange, 
  loginWithEmail, 
  registerWithEmail, 
  loginWithGoogle,
  loginWithGitHub,
  loginWithApple,
  sendPasswordReset, 
  logoutUser, 
  getUserProfile, 
  ensureUserProfile,
  mapAuthError 
} from '../lib/firebase';
import { UserProfile } from '../types';

export interface AuthContextType {
  currentUser: FirebaseUser | null;
  userProfile: UserProfile | null;
  loading: boolean;
  authLoading: boolean;
  isAuthenticated: boolean;
  requiresEmailVerification: boolean; // Retained for backward-compatibility but always false
  isAnonymous: boolean;
  isGuest: boolean;
  authError: string | null;
  login: (email: string, pass: string) => Promise<FirebaseUser>;
  register: (email: string, pass: string, displayName: string, username?: string) => Promise<FirebaseUser>;
  loginGoogle: () => Promise<FirebaseUser | null>;
  loginGitHub: () => Promise<FirebaseUser | null>;
  loginApple: () => Promise<FirebaseUser | null>;
  resetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>; // Retained for backward-compatibility as a no-op
  reloadUser: () => Promise<FirebaseUser | null>;
  enterAsGuest: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isAnonymous, setIsAnonymous] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChange(async (firebaseUser) => {
      setCurrentUser(firebaseUser);
      setAuthError(null);
      if (firebaseUser) {
        setIsAnonymous(!!firebaseUser.isAnonymous);
        try {
          const profile = await getUserProfile(firebaseUser.uid);
          if (profile) {
            setUserProfile(profile);
            setIsAuthenticated(true);
          } else {
            // Profile does not exist yet, ensure it is created
            const newProfile = await ensureUserProfile(firebaseUser);
            setUserProfile(newProfile);
            setIsAuthenticated(true);
          }
        } catch (err: any) {
          console.warn('onAuthStateChanged: Profile setup fallback used:', err);
          const fallbackProfile: UserProfile = {
            uid: firebaseUser.uid,
            displayName: firebaseUser.displayName || (firebaseUser.email ? firebaseUser.email.split('@')[0] : 'Member'),
            photoURL: firebaseUser.photoURL || '',
            bio: '',
            username: (firebaseUser.displayName || 'member').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'member',
            usernameLower: ((firebaseUser.displayName || 'member').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'member').toLowerCase(),
            email: firebaseUser.email,
          };
          setUserProfile(fallbackProfile);
          setIsAuthenticated(true);
        }
      } else {
        setIsAuthenticated(false);
        setIsAnonymous(false);
        setUserProfile(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const login = async (email: string, pass: string): Promise<FirebaseUser> => {
    setAuthError(null);
    try {
      const userCred = await loginWithEmail(email, pass);
      const user = userCred.user;
      setCurrentUser(user);
      setIsAnonymous(!!user.isAnonymous);

      try {
        const profile = await ensureUserProfile(user);
        setUserProfile(profile);
      } catch (profileErr: any) {
        console.warn('Login profile creation fallback used:', profileErr);
        const fallbackProfile: UserProfile = {
          uid: user.uid,
          displayName: user.displayName || (user.email ? user.email.split('@')[0] : 'Member'),
          photoURL: user.photoURL || '',
          bio: '',
          username: (user.displayName || 'member').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'member',
          usernameLower: ((user.displayName || 'member').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'member').toLowerCase(),
          email: user.email,
        };
        setUserProfile(fallbackProfile);
      }
      setIsAuthenticated(true);
      return user;
    } catch (err: any) {
      const mappedMsg = mapAuthError(err);
      setAuthError(mappedMsg);
      throw new Error(mappedMsg);
    }
  };

  const register = async (email: string, pass: string, displayName: string, username?: string): Promise<FirebaseUser> => {
    setAuthError(null);
    try {
      const user = await registerWithEmail(email, pass, displayName, username);
      setCurrentUser(user);
      setIsAnonymous(false);

      const profile = await getUserProfile(user.uid);
      if (profile) {
        setUserProfile(profile);
      } else {
        setUserProfile({
          uid: user.uid,
          displayName: displayName || user.displayName || 'Member',
          photoURL: user.photoURL || '',
          bio: '',
          username: username || 'member',
          usernameLower: (username || 'member').toLowerCase(),
          email: user.email,
        });
      }
      setIsAuthenticated(true);
      return user;
    } catch (err: any) {
      setIsAuthenticated(false);
      setCurrentUser(null);
      setUserProfile(null);
      const mappedMsg = mapAuthError(err);
      setAuthError(mappedMsg);
      throw new Error(mappedMsg);
    }
  };

  const loginGoogle = async (): Promise<FirebaseUser | null> => {
    setAuthError(null);
    try {
      const user = await loginWithGoogle();
      if (user) {
        setCurrentUser(user);
        setIsAnonymous(false);
        try {
          const profile = await ensureUserProfile(user);
          setUserProfile(profile);
        } catch (profileErr: any) {
          console.warn('Google login profile setup fallback:', profileErr);
          const fallbackProfile: UserProfile = {
            uid: user.uid,
            displayName: user.displayName || (user.email ? user.email.split('@')[0] : 'Member'),
            photoURL: user.photoURL || '',
            bio: '',
            username: (user.displayName || 'member').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'member',
            usernameLower: ((user.displayName || 'member').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'member').toLowerCase(),
            email: user.email,
          };
          setUserProfile(fallbackProfile);
        }
        setIsAuthenticated(true);
      }
      return user;
    } catch (err: any) {
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        return null;
      }
      const mappedMsg = mapAuthError(err);
      setAuthError(mappedMsg);
      throw new Error(mappedMsg);
    }
  };

  const loginGitHub = async (): Promise<FirebaseUser | null> => {
    setAuthError(null);
    try {
      const user = await loginWithGitHub();
      if (user) {
        setCurrentUser(user);
        setIsAnonymous(false);
        try {
          const profile = await ensureUserProfile(user);
          setUserProfile(profile);
        } catch (profileErr: any) {
          console.warn('GitHub login profile setup fallback:', profileErr);
          const fallbackProfile: UserProfile = {
            uid: user.uid,
            displayName: user.displayName || (user.email ? user.email.split('@')[0] : 'Member'),
            photoURL: user.photoURL || '',
            bio: '',
            username: (user.displayName || 'member').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'member',
            usernameLower: ((user.displayName || 'member').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'member').toLowerCase(),
            email: user.email,
          };
          setUserProfile(fallbackProfile);
        }
        setIsAuthenticated(true);
      }
      return user;
    } catch (err: any) {
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        return null;
      }
      const mappedMsg = mapAuthError(err);
      setAuthError(mappedMsg);
      throw new Error(mappedMsg);
    }
  };

  const loginApple = async (): Promise<FirebaseUser | null> => {
    setAuthError(null);
    try {
      const user = await loginWithApple();
      if (user) {
        setCurrentUser(user);
        setIsAnonymous(false);
        try {
          const profile = await ensureUserProfile(user);
          setUserProfile(profile);
        } catch (profileErr: any) {
          console.warn('Apple login profile setup fallback:', profileErr);
          const fallbackProfile: UserProfile = {
            uid: user.uid,
            displayName: user.displayName || (user.email ? user.email.split('@')[0] : 'Member'),
            photoURL: user.photoURL || '',
            bio: '',
            username: (user.displayName || 'member').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'member',
            usernameLower: ((user.displayName || 'member').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'member').toLowerCase(),
            email: user.email,
          };
          setUserProfile(fallbackProfile);
        }
        setIsAuthenticated(true);
      }
      return user;
    } catch (err: any) {
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        return null;
      }
      const mappedMsg = mapAuthError(err);
      setAuthError(mappedMsg);
      throw new Error(mappedMsg);
    }
  };

  const resetPassword = async (email: string): Promise<void> => {
    setAuthError(null);
    try {
      await sendPasswordReset(email);
    } catch (err: any) {
      const mappedMsg = mapAuthError(err);
      setAuthError(mappedMsg);
      throw new Error(mappedMsg);
    }
  };

  const resendVerification = async (): Promise<void> => {
    // No-op since email verification is disabled
    return Promise.resolve();
  };

  const reloadUser = async (): Promise<FirebaseUser | null> => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      const updated = auth.currentUser;
      setCurrentUser(updated);
      setIsAnonymous(!!updated.isAnonymous);

      if (updated) {
        const profile = await getUserProfile(updated.uid);
        if (profile) setUserProfile(profile);
      }
      return updated;
    }
    return null;
  };

  const enterAsGuest = async (): Promise<void> => {
    throw new Error('Guest sign-in is not enabled for this ROOM environment. Please sign in with email or social login.');
  };

  const logout = async (): Promise<void> => {
    setAuthError(null);
    setIsAuthenticated(false);
    setIsAnonymous(false);
    await logoutUser();
    setCurrentUser(null);
    setUserProfile(null);
  };

  const value: AuthContextType = {
    currentUser,
    userProfile,
    loading,
    authLoading: loading,
    isAuthenticated,
    requiresEmailVerification: false,
    isAnonymous,
    isGuest: false,
    authError,
    login,
    register,
    loginGoogle,
    loginGitHub,
    loginApple,
    resetPassword,
    resendVerification,
    reloadUser,
    enterAsGuest,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
