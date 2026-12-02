import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Mail, Lock, User, AtSign, ArrowRight, ArrowLeft, CheckCircle2, ShieldAlert, Check, X, Sparkles } from 'lucide-react';
import { Page } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { validateUsername, validatePassword, isUsernameAvailable } from '../lib/firebase';

interface AuthPageProps {
  initialTab?: 'LOGIN' | 'REGISTER' | 'FORGOT';
  onNavigate: (page: Page) => void;
  onLoginSuccess: () => void;
  invitedTarget?: string | null;
}

export default function AuthPage({ initialTab = 'LOGIN', onNavigate, onLoginSuccess, invitedTarget }: AuthPageProps) {
  const [tab, setTab] = useState<'LOGIN' | 'REGISTER' | 'FORGOT'>(initialTab === 'FORGOT' || initialTab === 'REGISTER' ? initialTab : 'LOGIN');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const [usernameError, setUsernameError] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  // Sync external tab navigation changes
  React.useEffect(() => {
    if (initialTab === 'FORGOT' || initialTab === 'REGISTER' || initialTab === 'LOGIN') {
      setTab(initialTab);
    }
  }, [initialTab]);

  const passwordRequirements = useMemo(() => {
    return {
      length: password.length >= 6,
      uppercase: /[A-Z]/.test(password),
      lowercase: /[a-z]/.test(password),
      number: /[0-9]/.test(password),
      match: confirmPassword.length > 0 && password === confirmPassword,
    };
  }, [password, confirmPassword]);

  const isPasswordValid = passwordRequirements.length &&
    passwordRequirements.uppercase &&
    passwordRequirements.lowercase &&
    passwordRequirements.number;

  // Realtime debounce check for username
  React.useEffect(() => {
    const cleanUser = username.trim();
    if (!cleanUser) {
      setUsernameStatus('idle');
      setUsernameError('');
      return;
    }

    const validation = validateUsername(cleanUser);
    if (!validation.valid) {
      setUsernameStatus('invalid');
      setUsernameError(validation.error || 'Invalid username');
      return;
    }

    setUsernameStatus('checking');
    setUsernameError('');
    const timer = setTimeout(async () => {
      try {
        const available = await isUsernameAvailable(cleanUser);
        if (available) {
          setUsernameStatus('available');
          setUsernameError('');
        } else {
          setUsernameStatus('taken');
          setUsernameError(`@${cleanUser} is already taken`);
        }
      } catch {
        setUsernameStatus('idle');
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [username]);

  const { 
    login, 
    register, 
    loginGoogle, 
    loginGitHub, 
    loginApple, 
    resetPassword 
  } = useAuth();

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      const user = await loginGoogle();
      setLoading(false);
      if (user) {
        onLoginSuccess();
      }
    } catch (err: any) {
      setLoading(false);
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        return;
      }
      if (err?.code === 'auth/account-exists-with-different-credential') {
        setError('An account already exists with this email address. Please sign in using your original provider.');
      } else if (err?.code === 'auth/popup-blocked') {
        setError('Popup was blocked by your browser. Please allow popups for this site and try again.');
      } else {
        setError(err?.message || 'Google sign-in could not be completed. Please try again.');
      }
    }
  };

  const handleGitHubLogin = async () => {
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      const user = await loginGitHub();
      setLoading(false);
      if (user) {
        onLoginSuccess();
      }
    } catch (err: any) {
      setLoading(false);
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        return;
      }
      if (err?.code === 'auth/account-exists-with-different-credential') {
        setError('An account already exists with this email address. Please sign in using your original provider.');
      } else if (err?.code === 'auth/popup-blocked') {
        setError('Popup was blocked by your browser. Please allow popups for this site and try again.');
      } else if (err?.code === 'auth/operation-not-allowed') {
        setError('GitHub sign-in is not configured for this Firebase project. Please sign in using Google or Email.');
      } else {
        setError(err?.message || 'GitHub sign-in could not be completed. Please try again.');
      }
    }
  };

  const handleAppleLogin = async () => {
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      const user = await loginApple();
      setLoading(false);
      if (user) {
        onLoginSuccess();
      }
    } catch (err: any) {
      setLoading(false);
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        return;
      }
      if (err?.code === 'auth/account-exists-with-different-credential') {
        setError('An account already exists with this email address. Please sign in using your original provider.');
      } else if (err?.code === 'auth/popup-blocked') {
        setError('Popup was blocked by your browser. Please allow popups for this site and try again.');
      } else if (err?.code === 'auth/operation-not-allowed') {
        setError('Apple sign-in is not configured for this Firebase project. Please sign in using Google or Email.');
      } else {
        setError(err?.message || 'Apple sign-in could not be completed. Please try again.');
      }
    }
  };

  const handleDiscordClick = () => {
    setError("Discord sign-in is not configured for this Firebase project. Please sign in using Google or Email.");
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError('Please provide your email and password.');
      return;
    }
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      await login(email, password);
      setLoading(false);
      onLoginSuccess();
    } catch (err: any) {
      setLoading(false);
      setError(err?.message || 'Failed to sign in. Please verify your email and password.');
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanFullName = fullName.trim();
    const cleanEmail = email.trim();
    const cleanUsername = username.trim();

    if (!cleanFullName) {
      setError('Please provide your display name.');
      return;
    }
    if (!cleanUsername) {
      setError('Please choose a username.');
      return;
    }
    const usernameValidation = validateUsername(cleanUsername);
    if (!usernameValidation.valid) {
      setError(usernameValidation.error || 'Invalid username.');
      return;
    }
    if (!cleanEmail) {
      setError('Please provide your email address.');
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      setError('Please provide a valid email address.');
      return;
    }
    const passwordValidation = validatePassword(password);
    if (!passwordValidation.valid) {
      setError(passwordValidation.error || 'Password does not meet complexity requirements.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setError('');
    setSuccess('');
    setLoading(true);

    try {
      const isAvailable = await isUsernameAvailable(cleanUsername);
      if (!isAvailable) {
        setLoading(false);
        setError(`@${cleanUsername} is already taken. Please choose another username.`);
        return;
      }

      await register(cleanEmail, password, cleanFullName, cleanUsername);
      setLoading(false);
      onLoginSuccess();
    } catch (err: any) {
      setLoading(false);
      setError(err?.message || 'Could not create account. Please try again.');
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError('Email address is required to reset password.');
      return;
    }
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      await resetPassword(cleanEmail);
      setLoading(false);
      setSuccess('If an account exists with this email, a password reset link has been sent.');
    } catch (err: any) {
      setLoading(false);
      setError(err?.message || 'Failed to send password reset email.');
    }
  };

  return (
    <div id="auth_page_root" className="min-h-screen bg-transparent text-[#f5f5f7] flex font-sans overflow-hidden">
      
      {/* Left side: Premium Animated Brand Panel with vibrant cinematic backdrop */}
      <div id="auth_brand_panel" className="hidden lg:flex lg:w-1/2 bg-black relative overflow-hidden flex-col justify-between p-16 border-r border-[#1b1b1b]">
        
        {/* Cinematic Backdrop Image */}
        <div className="absolute inset-0 z-0 opacity-25">
          <img 
            referrerPolicy="no-referrer"
            src="https://images.unsplash.com/photo-1536440136628-849c177e76a1?auto=format&fit=crop&w=1200&q=80" 
            alt="Cinematic atmosphere" 
            className="w-full h-full object-cover filter brightness-[0.7] saturate-[1.2]"
          />
        </div>

        {/* Ambient warm glows over image */}
        <div className="absolute inset-0 z-0 opacity-50">
          <div className="absolute top-[20%] left-[30%] w-96 h-96 rounded-full bg-[#f26419]/20 blur-[120px]" />
          <div className="absolute bottom-[20%] right-[10%] w-80 h-80 rounded-full bg-[#0070f3]/10 blur-[100px]" />
        </div>

        {/* Brand Header */}
        <div 
          onClick={() => onNavigate('LANDING')}
          className="relative z-10 flex items-center gap-3 cursor-pointer group"
        >
          <div className="w-8 h-8 rounded-full bg-[#f26419] flex items-center justify-center font-display font-bold text-black text-sm tracking-wider group-hover:scale-105 transition-transform">
            R
          </div>
          <span className="font-display text-lg font-medium tracking-widest text-[#f5f5f7] group-hover:text-[#f26419] transition-colors">ROOM</span>
        </div>

        {/* Ambient Moving Center Circle (Luxurious warm light table representation) */}
        <div className="relative z-10 flex flex-col justify-center items-center my-auto text-center px-8">
          <div className="relative w-72 h-72 rounded-full border border-dashed border-[#262626] flex items-center justify-center animate-[spin_100s_linear_infinite] mb-12">
            <div className="absolute w-48 h-48 rounded-full border border-[#1b1b1b] flex items-center justify-center" />
            <div className="absolute w-12 h-12 rounded-full bg-[#f26419] blur-md opacity-75 animate-pulse" />
            {/* Friends orbiting table points */}
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white border border-[#090909]" />
            <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-[#f26419] border border-[#090909]" />
            <div className="absolute left-0 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-gray-400 border border-[#090909]" />
            <div className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white border border-[#090909]" />
          </div>

          <h2 className="font-display text-4xl font-light tracking-tight text-white mb-4 leading-tight">
            Step into the <br />
            <span className="font-semibold text-transparent bg-clip-text bg-gradient-to-r from-white via-gray-300 to-gray-500">Digital Clubhouse.</span>
          </h2>
          <p className="text-gray-400 font-light text-sm max-w-sm leading-relaxed">
            Synchronize movies, soundscapes, shared ideas and gaming streams perfectly inside rooms built for comfortable togetherness.
          </p>
        </div>

        {/* Brand Footer */}
        <div className="relative z-10 flex items-center justify-between text-xs font-mono text-gray-500 uppercase tracking-widest">
          <span>Be together, anywhere.</span>
          <span>ROOM VERSION 1.4.0</span>
        </div>
      </div>

      {/* Right side: Elegant Auth Form Container */}
      <div id="auth_form_panel" className="w-full lg:w-1/2 flex flex-col justify-center px-6 sm:px-12 md:px-24 py-12 relative">
        
        {/* Mobile Header */}
        <div className="absolute top-8 left-8 flex items-center gap-2 lg:hidden" onClick={() => onNavigate('LANDING')}>
          <div className="w-6 h-6 rounded-full bg-[#f26419] flex items-center justify-center font-display font-semibold text-black text-[10px] tracking-wider">
            R
          </div>
          <span className="font-display text-sm font-medium tracking-widest text-[#f5f5f7]">ROOM</span>
        </div>

        <div className="max-w-md w-full mx-auto">
          {invitedTarget && (
            <div className="mb-6 p-3.5 bg-[#f26419]/10 border border-[#f26419]/30 rounded-lg flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-[#f26419]/20 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-[#f26419]" />
              </div>
              <div>
                <p className="text-xs font-medium text-white">You've been invited to join a Room (#{invitedTarget})</p>
                <p className="text-[11px] text-gray-400 font-light">Sign in or create an account to enter the space automatically.</p>
              </div>
            </div>
          )}
          
          <AnimatePresence mode="wait">
            {tab === 'LOGIN' && (
              <motion.div
                key="login"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.3 }}
              >
                <div className="mb-8">
                  <h1 className="font-display text-3xl font-light tracking-tight text-white mb-2">Welcome Back</h1>
                  <p className="text-sm text-gray-400 font-light">Select a service or use your email to enter.</p>
                </div>

                {/* Social logins */}
                <div className="grid grid-cols-2 gap-3 mb-6">
                  <button 
                    type="button"
                    onClick={handleGoogleLogin}
                    disabled={loading}
                    className="flex items-center justify-center gap-2 py-2.5 bg-[#111111] border border-[#1b1b1b] hover:border-gray-500 rounded-sm text-xs font-mono text-gray-300 uppercase tracking-wider transition-all disabled:opacity-50"
                  >
                    Google
                  </button>
                  <button 
                    type="button"
                    onClick={handleGitHubLogin}
                    disabled={loading}
                    className="flex items-center justify-center gap-2 py-2.5 bg-[#111111] border border-[#1b1b1b] hover:border-gray-500 rounded-sm text-xs font-mono text-gray-300 uppercase tracking-wider transition-all disabled:opacity-50"
                  >
                    GitHub
                  </button>
                  <button 
                    type="button"
                    onClick={handleDiscordClick}
                    disabled={loading}
                    className="flex items-center justify-center gap-2 py-2.5 bg-[#111111] border border-[#1b1b1b] hover:border-gray-500 rounded-sm text-xs font-mono text-gray-300 uppercase tracking-wider transition-all disabled:opacity-50"
                  >
                    Discord
                  </button>
                  <button 
                    type="button"
                    onClick={handleAppleLogin}
                    disabled={loading}
                    className="flex items-center justify-center gap-2 py-2.5 bg-[#111111] border border-[#1b1b1b] hover:border-gray-500 rounded-sm text-xs font-mono text-gray-300 uppercase tracking-wider transition-all disabled:opacity-50"
                  >
                    Apple
                  </button>
                </div>

                <div className="relative flex py-4 items-center mb-6">
                  <div className="flex-grow border-t border-[#1b1b1b]"></div>
                  <span className="flex-shrink mx-4 text-xs font-mono uppercase text-gray-500 tracking-widest">or email</span>
                  <div className="flex-grow border-t border-[#1b1b1b]"></div>
                </div>

                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-mono uppercase tracking-widest text-gray-400 mb-2">Email Address</label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                      <input 
                        type="email" 
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@domain.com"
                        className="w-full bg-[#111111] border border-[#1b1b1b] focus:border-[#f26419] rounded-sm py-3 pl-10 pr-4 text-sm outline-none transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-2">
                      <label className="block text-xs font-mono uppercase tracking-widest text-gray-400">Password</label>
                      <button 
                        type="button"
                        onClick={() => {
                          setError('');
                          setSuccess('');
                          setTab('FORGOT');
                        }}
                        className="text-xs text-gray-500 hover:text-[#f26419] transition-colors"
                      >
                        Forgot?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                      <input 
                        type="password" 
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full bg-[#111111] border border-[#1b1b1b] focus:border-[#f26419] rounded-sm py-3 pl-10 pr-4 text-sm outline-none transition-all"
                      />
                    </div>
                  </div>

                  {error && (
                    <div className="flex items-center gap-2 p-3 bg-red-950/20 border border-red-900/50 text-red-400 text-xs">
                      <ShieldAlert className="w-4 h-4 flex-shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  <button 
                    type="submit" 
                    disabled={loading}
                    className="w-full py-4 bg-[#f26419] text-[#090909] hover:bg-white hover:text-black transition-colors rounded-sm text-xs font-display font-medium uppercase tracking-widest flex items-center justify-center gap-2 mt-6 disabled:opacity-50"
                  >
                    {loading ? 'Authenticating...' : 'Sign In'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>

                <div className="mt-8 text-center text-sm text-gray-400 font-light">
                  Don't have an account?{' '}
                  <button 
                    onClick={() => {
                      setError('');
                      setSuccess('');
                      setTab('REGISTER');
                    }}
                    className="text-[#f26419] hover:underline"
                  >
                    Sign Up
                  </button>
                </div>
              </motion.div>
            )}

            {tab === 'REGISTER' && (
              <motion.div
                key="register"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.3 }}
              >
                <div className="mb-8">
                  <button 
                    onClick={() => {
                      setError('');
                      setSuccess('');
                      setTab('LOGIN');
                    }}
                    className="inline-flex items-center gap-2 text-xs text-gray-400 hover:text-[#f26419] transition-colors mb-4"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back to Login
                  </button>
                  <h1 className="font-display text-3xl font-light tracking-tight text-white mb-2">Create Account</h1>
                  <p className="text-sm text-gray-400 font-light">Join the premium private social sanctuary.</p>
                </div>

                <form onSubmit={handleRegisterSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-mono uppercase tracking-widest text-gray-400 mb-2">Display Name</label>
                    <div className="relative">
                      <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                      <input 
                        type="text" 
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="John Doe"
                        className="w-full bg-[#111111] border border-[#1b1b1b] focus:border-[#f26419] rounded-sm py-3 pl-10 pr-4 text-sm outline-none transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-2">
                      <label className="block text-xs font-mono uppercase tracking-widest text-gray-400">Username</label>
                      {usernameStatus === 'checking' && (
                        <span className="text-[10px] font-mono text-gray-400">Checking...</span>
                      )}
                      {usernameStatus === 'available' && (
                        <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
                          <Check className="w-3 h-3" /> Available
                        </span>
                      )}
                      {usernameStatus === 'taken' && (
                        <span className="text-[10px] font-mono text-red-400 flex items-center gap-1">
                          <X className="w-3 h-3" /> Taken
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <AtSign className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                      <input 
                        type="text" 
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                        placeholder="username"
                        className="w-full bg-[#111111] border border-[#1b1b1b] focus:border-[#f26419] rounded-sm py-3 pl-10 pr-4 text-sm outline-none transition-all"
                      />
                    </div>
                    {usernameError ? (
                      <p className="text-[11px] text-red-400 mt-1 font-mono">{usernameError}</p>
                    ) : (
                      <p className="text-[10px] text-gray-500 mt-1 font-mono">3–20 alphanumeric characters or underscores.</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-mono uppercase tracking-widest text-gray-400 mb-2">Email Address</label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                      <input 
                        type="email" 
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@domain.com"
                        className="w-full bg-[#111111] border border-[#1b1b1b] focus:border-[#f26419] rounded-sm py-3 pl-10 pr-4 text-sm outline-none transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-mono uppercase tracking-widest text-gray-400 mb-2">Password</label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                      <input 
                        type="password" 
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full bg-[#111111] border border-[#1b1b1b] focus:border-[#f26419] rounded-sm py-3 pl-10 pr-4 text-sm outline-none transition-all"
                      />
                    </div>

                    {/* Password Requirements Checklist */}
                    <div className="grid grid-cols-2 gap-1.5 mt-2 text-[10px] font-mono text-gray-400">
                      <div className={`flex items-center gap-1 ${passwordRequirements.length ? 'text-emerald-400' : 'text-gray-500'}`}>
                        {passwordRequirements.length ? <Check className="w-3 h-3" /> : <span className="w-3 h-3 rounded-full border border-gray-600 inline-block" />}
                        <span>Min 6 characters</span>
                      </div>
                      <div className={`flex items-center gap-1 ${passwordRequirements.uppercase ? 'text-emerald-400' : 'text-gray-500'}`}>
                        {passwordRequirements.uppercase ? <Check className="w-3 h-3" /> : <span className="w-3 h-3 rounded-full border border-gray-600 inline-block" />}
                        <span>1 uppercase letter</span>
                      </div>
                      <div className={`flex items-center gap-1 ${passwordRequirements.lowercase ? 'text-emerald-400' : 'text-gray-500'}`}>
                        {passwordRequirements.lowercase ? <Check className="w-3 h-3" /> : <span className="w-3 h-3 rounded-full border border-gray-600 inline-block" />}
                        <span>1 lowercase letter</span>
                      </div>
                      <div className={`flex items-center gap-1 ${passwordRequirements.number ? 'text-emerald-400' : 'text-gray-500'}`}>
                        {passwordRequirements.number ? <Check className="w-3 h-3" /> : <span className="w-3 h-3 rounded-full border border-gray-600 inline-block" />}
                        <span>1 number</span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-mono uppercase tracking-widest text-gray-400 mb-2">Confirm Password</label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                      <input 
                        type="password" 
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full bg-[#111111] border border-[#1b1b1b] focus:border-[#f26419] rounded-sm py-3 pl-10 pr-4 text-sm outline-none transition-all"
                      />
                    </div>
                    {confirmPassword && password !== confirmPassword && (
                      <p className="text-[10px] font-mono text-red-400 mt-1">Passwords do not match.</p>
                    )}
                  </div>

                  {error && (
                    <div className="flex items-center gap-2 p-3 bg-red-950/20 border border-red-900/50 text-red-400 text-xs">
                      <ShieldAlert className="w-4 h-4 flex-shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  <button 
                    type="submit" 
                    disabled={loading}
                    className="w-full py-4 bg-[#f26419] text-[#090909] hover:bg-white hover:text-black transition-colors rounded-sm text-xs font-display font-medium uppercase tracking-widest flex items-center justify-center gap-2 mt-6"
                  >
                    {loading ? 'Creating Account...' : 'Create Account'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              </motion.div>
            )}

            {tab === 'FORGOT' && (
              <motion.div
                key="forgot"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.3 }}
              >
                <div className="mb-8">
                  <button 
                    onClick={() => {
                      setError('');
                      setSuccess('');
                      setTab('LOGIN');
                    }}
                    className="inline-flex items-center gap-2 text-xs text-gray-400 hover:text-[#f26419] transition-colors mb-4"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back to Login
                  </button>
                  <h1 className="font-display text-3xl font-light tracking-tight text-white mb-2">Reset Password</h1>
                  <p className="text-sm text-gray-400 font-light">Enter your email and Firebase will send password reset instructions.</p>
                </div>

                <form onSubmit={handleForgotSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-mono uppercase tracking-widest text-gray-400 mb-2">Email Address</label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                      <input 
                        type="email" 
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@domain.com"
                        className="w-full bg-[#111111] border border-[#1b1b1b] focus:border-[#f26419] rounded-sm py-3 pl-10 pr-4 text-sm outline-none transition-all"
                      />
                    </div>
                  </div>

                  {error && (
                    <div className="flex items-center gap-2 p-3 bg-red-950/20 border border-red-900/50 text-red-400 text-xs">
                      <ShieldAlert className="w-4 h-4 flex-shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  {success && (
                    <div className="flex items-center gap-2 p-3 bg-green-950/20 border border-green-900/50 text-green-400 text-xs">
                      <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                      <span>{success}</span>
                    </div>
                  )}

                  <button 
                    type="submit" 
                    disabled={loading}
                    className="w-full py-4 bg-[#f26419] text-[#090909] hover:bg-white hover:text-black transition-colors rounded-sm text-xs font-display font-medium uppercase tracking-widest flex items-center justify-center gap-2 mt-6"
                  >
                    {loading ? 'Sending Request...' : 'Send Reset Link'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              </motion.div>
            )}
          </AnimatePresence>

        </div>
      </div>
    </div>
  );
}
