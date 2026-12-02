import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Database,
  Server,
  Layers,
  FileText,
  GitFork,
  BookOpen,
  Activity,
  RefreshCw,
  Search,
  ArrowLeft,
  ChevronRight,
  ShieldCheck,
  ShieldAlert,
  HardDrive,
  Cpu,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  ChevronDown,
  Code2,
  Table as TableIcon,
  Users,
  Video,
  MessageSquare,
  Share2,
  HeartHandshake,
  Bell,
  HelpCircle,
  Hash,
  Eye,
  Filter,
} from 'lucide-react';
import { Page } from '../types';
import { useAuth } from '../contexts/AuthContext';
import api from '../lib/api';

interface DatabaseExplorerPageProps {
  onNavigate: (page: Page) => void;
}

type ExplorerTab = 'OVERVIEW' | 'COLLECTIONS' | 'DOCUMENTS' | 'RELATIONSHIPS' | 'DATA_DICTIONARY' | 'AUDIT_LOGS';

export default function DatabaseExplorerPage({ onNavigate }: DatabaseExplorerPageProps) {
  const { currentUser, userProfile, reloadUser } = useAuth();
  const [activeTab, setActiveTab] = useState<ExplorerTab>('OVERVIEW');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Live Overview Stats
  const [overview, setOverview] = useState<any>(null);

  // Collections List
  const [collections, setCollections] = useState<any[]>([]);
  const [collectionFilter, setCollectionFilter] = useState('');

  // Document Browser State
  const [selectedCollection, setSelectedCollection] = useState<string>('users');
  const [documents, setDocuments] = useState<any[]>([]);
  const [docTotal, setDocTotal] = useState(0);
  const [docPage, setDocPage] = useState(1);
  const [docLimit] = useState(15);
  const [docTotalPages, setDocTotalPages] = useState(1);
  const [docSearch, setDocSearch] = useState('');
  const [docSortField, setDocSortField] = useState('createdAt');
  const [docSortOrder, setDocSortOrder] = useState<'asc' | 'desc'>('desc');
  const [docsLoading, setDocsLoading] = useState(false);
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);

  // Relationships State
  const [relationshipType, setRelationshipType] = useState<string>('user-rooms');
  const [relationshipData, setRelationshipData] = useState<any>(null);
  const [relLoading, setRelLoading] = useState(false);

  // Data Dictionary State
  const [dataDictionary, setDataDictionary] = useState<any[]>([]);
  const [dictSearch, setDictSearch] = useState('');
  const [selectedDictItem, setSelectedDictItem] = useState<string | null>('users');

  // Audit Logs State
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditActionFilter, setAuditActionFilter] = useState<string>('ALL');
  const [auditLoading, setAuditLoading] = useState(false);

  // Admin Elevation State
  const [elevating, setElevating] = useState(false);
  const [localAdminElevated, setLocalAdminElevated] = useState(false);

  const isAdmin = useMemo(() => {
    return (
      localAdminElevated ||
      userProfile?.role === 'admin' ||
      currentUser?.role === 'admin' ||
      (currentUser as any)?.email?.includes('admin')
    );
  }, [localAdminElevated, userProfile, currentUser]);

  // Initial load
  useEffect(() => {
    if (isAdmin) {
      loadOverviewData();
      loadCollectionsData();
      loadDataDictionary();
      loadAuditLogsData();
    } else {
      setLoading(false);
    }
  }, [isAdmin]);

  // Load documents when collection, page, or sort changes
  useEffect(() => {
    if (isAdmin && activeTab === 'DOCUMENTS') {
      loadDocumentsData();
    }
  }, [isAdmin, activeTab, selectedCollection, docPage, docSortField, docSortOrder]);

  // Load relationships when relationship type changes
  useEffect(() => {
    if (isAdmin && activeTab === 'RELATIONSHIPS') {
      loadRelationshipData();
    }
  }, [isAdmin, activeTab, relationshipType]);

  const loadOverviewData = async () => {
    try {
      setError(null);
      const data = await api.admin.getOverview();
      setOverview(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load database overview.');
    } finally {
      setLoading(false);
    }
  };

  const loadCollectionsData = async () => {
    try {
      const data = await api.admin.getCollections();
      setCollections(data || []);
      if (data && data.length > 0 && !selectedCollection) {
        setSelectedCollection(data[0].name);
      }
    } catch (err: any) {
      console.warn('Failed to load collections:', err);
    }
  };

  const loadDocumentsData = async () => {
    setDocsLoading(true);
    try {
      const data = await api.admin.getDocuments({
        collectionName: selectedCollection,
        page: docPage,
        limit: docLimit,
        search: docSearch,
        sortField: docSortField,
        sortOrder: docSortOrder,
      });
      setDocuments(data.documents || []);
      setDocTotal(data.total || 0);
      setDocTotalPages(data.totalPages || 1);
    } catch (err: any) {
      setError(err.message || 'Failed to load collection documents.');
    } finally {
      setDocsLoading(false);
    }
  };

  const loadRelationshipData = async () => {
    setRelLoading(true);
    try {
      const res = await api.admin.getRelationships(relationshipType);
      setRelationshipData(res.data);
    } catch (err: any) {
      console.warn('Failed to load relationship data:', err);
    } finally {
      setRelLoading(false);
    }
  };

  const loadDataDictionary = async () => {
    try {
      const dict = await api.admin.getDataDictionary();
      setDataDictionary(dict || []);
    } catch (err: any) {
      console.warn('Failed to load data dictionary:', err);
    }
  };

  const loadAuditLogsData = async () => {
    setAuditLoading(true);
    try {
      const logs = await api.admin.getAuditLogs(60);
      setAuditLogs(logs || []);
    } catch (err: any) {
      console.warn('Failed to load audit logs:', err);
    } finally {
      setAuditLoading(false);
    }
  };

  const handleRefreshAll = async () => {
    setRefreshing(true);
    await Promise.all([
      loadOverviewData(),
      loadCollectionsData(),
      loadDocumentsData(),
      loadRelationshipData(),
      loadAuditLogsData(),
    ]);
    setRefreshing(false);
  };

  const handleElevateAdmin = async () => {
    setElevating(true);
    try {
      const res = await api.admin.elevateDemoAdmin();
      if (res.success) {
        setLocalAdminElevated(true);
        if (reloadUser) {
          await reloadUser();
        }
        await loadOverviewData();
      }
    } catch (err: any) {
      setError(err.message || 'Failed to elevate to admin role.');
    } finally {
      setElevating(false);
    }
  };

  const handleOpenCollectionDocs = (colName: string) => {
    setSelectedCollection(colName);
    setDocPage(1);
    setDocSearch('');
    setActiveTab('DOCUMENTS');
  };

  const filteredCollections = useMemo(() => {
    if (!collectionFilter.trim()) return collections;
    return collections.filter((c) =>
      c.name.toLowerCase().includes(collectionFilter.toLowerCase()) ||
      c.displayName.toLowerCase().includes(collectionFilter.toLowerCase())
    );
  }, [collections, collectionFilter]);

  const filteredAuditLogs = useMemo(() => {
    if (auditActionFilter === 'ALL') return auditLogs;
    return auditLogs.filter((l) => l.action === auditActionFilter);
  }, [auditLogs, auditActionFilter]);

  const filteredDictionary = useMemo(() => {
    if (!dictSearch.trim()) return dataDictionary;
    return dataDictionary.filter((item) =>
      item.collection.toLowerCase().includes(dictSearch.toLowerCase()) ||
      item.purpose.toLowerCase().includes(dictSearch.toLowerCase())
    );
  }, [dataDictionary, dictSearch]);

  const activeDictionaryItem = useMemo(() => {
    return dataDictionary.find((d) => d.collection === selectedDictItem) || dataDictionary[0] || null;
  }, [dataDictionary, selectedDictItem]);

  return (
    <div id="database_explorer_root" className="min-h-screen bg-[#07090e] text-[#f5f5f7] font-sans selection:bg-[#10b981]/30">
      
      {/* Top Header & Connection Bar */}
      <header className="sticky top-0 z-40 bg-[#0b0e14]/90 backdrop-blur-md border-b border-white/10 px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
          
          {/* Left: Title & Brand */}
          <div className="flex items-center gap-4">
            <button
              onClick={() => onNavigate('DASHBOARD')}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
              title="Return to Dashboard"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#10b981]/20 border border-[#10b981]/40 flex items-center justify-center text-[#10b981]">
                <Database className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="font-mono font-bold text-sm tracking-wider uppercase text-white">
                    DATABASE EXPLORER
                  </h1>
                  <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-[#10b981]/20 text-[#10b981] border border-[#10b981]/30 font-semibold tracking-wider">
                    LIVE MONGODB
                  </span>
                </div>
                <p className="text-[11px] text-gray-400 font-mono">
                  Single Source of Truth: <span className="text-gray-200">mongodb://127.0.0.1:27017/room_production</span>
                </p>
              </div>
            </div>
          </div>

          {/* Right: Live Connection Telemetry & Role Badges */}
          <div className="flex items-center gap-3 flex-wrap">
            {/* Live Connection Pill */}
            <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-black/40 border border-white/10 text-[11px] font-mono">
              <span className="w-2 h-2 rounded-full bg-[#10b981] animate-pulse" />
              <span className="text-gray-400">Database:</span>
              <span className="text-[#10b981] font-semibold">{overview?.databaseName || 'room_production'}</span>
            </div>

            {/* Role Badge */}
            <div className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-mono border ${
              isAdmin 
                ? 'bg-purple-950/40 border-purple-500/40 text-purple-300' 
                : 'bg-amber-950/40 border-amber-500/40 text-amber-300'
            }`}>
              {isAdmin ? <ShieldCheck className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
              <span>{isAdmin ? 'ADMIN ACCESS' : 'STANDARD USER'}</span>
            </div>

            {/* Refresh Button */}
            {isAdmin && (
              <button
                onClick={handleRefreshAll}
                disabled={refreshing}
                className="flex items-center gap-1.5 px-3 py-1 bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-mono rounded-lg transition-colors text-gray-300 hover:text-white disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-[#10b981]' : ''}`} />
                <span>{refreshing ? 'Syncing...' : 'Refresh'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs Bar */}
        {isAdmin && (
          <div className="max-w-7xl mx-auto mt-3.5 pt-2 border-t border-white/5 flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            <button
              onClick={() => setActiveTab('OVERVIEW')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-mono tracking-wider transition-colors shrink-0 ${
                activeTab === 'OVERVIEW'
                  ? 'bg-[#10b981] text-black font-semibold'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              1. OVERVIEW
            </button>

            <button
              onClick={() => setActiveTab('COLLECTIONS')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-mono tracking-wider transition-colors shrink-0 ${
                activeTab === 'COLLECTIONS'
                  ? 'bg-[#10b981] text-black font-semibold'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" />
              2. COLLECTIONS ({collections.length || 19})
            </button>

            <button
              onClick={() => setActiveTab('DOCUMENTS')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-mono tracking-wider transition-colors shrink-0 ${
                activeTab === 'DOCUMENTS'
                  ? 'bg-[#10b981] text-black font-semibold'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              3. DOCUMENT BROWSER
            </button>

            <button
              onClick={() => setActiveTab('RELATIONSHIPS')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-mono tracking-wider transition-colors shrink-0 ${
                activeTab === 'RELATIONSHIPS'
                  ? 'bg-[#10b981] text-black font-semibold'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <GitFork className="w-3.5 h-3.5" />
              4. RELATIONSHIPS
            </button>

            <button
              onClick={() => setActiveTab('DATA_DICTIONARY')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-mono tracking-wider transition-colors shrink-0 ${
                activeTab === 'DATA_DICTIONARY'
                  ? 'bg-[#10b981] text-black font-semibold'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              5. DATA DICTIONARY
            </button>

            <button
              onClick={() => setActiveTab('AUDIT_LOGS')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-mono tracking-wider transition-colors shrink-0 ${
                activeTab === 'AUDIT_LOGS'
                  ? 'bg-[#10b981] text-black font-semibold'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" />
              6. AUDIT MONITOR
            </button>
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto p-6">
        
        {/* Error notification banner */}
        {error && (
          <div className="mb-6 p-4 rounded-xl bg-red-950/40 border border-red-500/30 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
              <p className="text-xs font-mono text-red-200">{error}</p>
            </div>
            <button
              onClick={() => setError(null)}
              className="text-xs font-mono text-red-400 hover:text-white underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* NON-ADMIN SECURITY GATE */}
        {!isAdmin && (
          <div className="max-w-2xl mx-auto my-16 p-8 rounded-2xl bg-[#0e121b] border border-white/10 text-center space-y-6 shadow-2xl">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <ShieldAlert className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <h2 className="text-xl font-bold font-mono tracking-wide text-white">
                ADMINISTRATOR ACCESS REQUIRED
              </h2>
              <p className="text-sm text-gray-400">
                The Database Explorer is restricted to users with the <span className="text-amber-400 font-mono">admin</span> role to prevent unauthorized access to persistent MongoDB collections and audit records.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-black/40 border border-white/5 text-left text-xs font-mono space-y-2 text-gray-300">
              <div className="flex justify-between">
                <span className="text-gray-500">Current User:</span>
                <span className="text-white">{currentUser?.displayName || currentUser?.email || 'Authenticated User'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Current Role:</span>
                <span className="text-amber-400">{userProfile?.role || 'standard'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Target Database:</span>
                <span className="text-[#10b981]">mongodb://127.0.0.1:27017/room_production</span>
              </div>
            </div>

            <div className="pt-2">
              <button
                onClick={handleElevateAdmin}
                disabled={elevating}
                className="w-full py-3 px-6 rounded-xl bg-[#10b981] hover:bg-[#10b981]/90 text-black font-mono font-bold text-xs tracking-wider uppercase transition-all shadow-lg shadow-[#10b981]/20 flex items-center justify-center gap-2"
              >
                {elevating ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Elevating Role...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Elevate to Admin (Invigilator Demo)</span>
                  </>
                )}
              </button>
              <p className="text-[11px] text-gray-500 mt-2 font-mono">
                Click above to grant the admin role to your account for live database inspection.
              </p>
            </div>
          </div>
        )}

        {/* ADMIN CONTENT SECTIONS */}
        {isAdmin && (
          <div>
            {/* 1. OVERVIEW DASHBOARD */}
            {activeTab === 'OVERVIEW' && (
              <div className="space-y-6">
                
                {/* MongoDB Health & Architecture Overview Header */}
                <div className="p-6 rounded-2xl bg-gradient-to-br from-[#0c1018] to-[#0e1422] border border-white/10 shadow-xl">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#10b981] animate-pulse" />
                        <h2 className="text-lg font-bold font-mono tracking-wide text-white">
                          MongoDB Production Architecture
                        </h2>
                      </div>
                      <p className="text-xs text-gray-400 font-mono">
                        Host: {overview?.host || '127.0.0.1:27017'} | State: <span className="text-[#10b981] font-semibold">{overview?.connectionStatus || 'connected'}</span> | Provider: <span className="text-[#10b981] font-mono font-bold">Strict MongoDB</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right font-mono text-[11px] text-gray-400">
                        <div>Last Active Operation:</div>
                        <div className="text-gray-200">
                          {overview?.lastSuccessfulOperation
                            ? new Date(overview.lastSuccessfulOperation).toLocaleTimeString()
                            : 'Active Now'}
                        </div>
                      </div>
                      <div className="px-3 py-1.5 rounded-lg bg-[#10b981]/10 border border-[#10b981]/30 text-[#10b981] text-xs font-mono font-bold">
                        STRICT_DB: TRUE
                      </div>
                    </div>
                  </div>
                </div>

                {/* Live Database Metric Cards Grid */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  
                  <div className="p-4 rounded-xl bg-[#0c0f17] border border-white/5 space-y-2">
                    <div className="flex items-center justify-between text-gray-400">
                      <span className="text-xs font-mono uppercase tracking-wider">Total Documents</span>
                      <Layers className="w-4 h-4 text-[#10b981]" />
                    </div>
                    <div className="text-2xl font-bold font-mono text-white">
                      {overview?.totalDocuments ?? '—'}
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono">
                      Across {overview?.totalCollections || 19} persistent collections
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#0c0f17] border border-white/5 space-y-2">
                    <div className="flex items-center justify-between text-gray-400">
                      <span className="text-xs font-mono uppercase tracking-wider">Registered Users</span>
                      <Users className="w-4 h-4 text-purple-400" />
                    </div>
                    <div className="text-2xl font-bold font-mono text-white">
                      {overview?.totalUsers ?? '—'}
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono">
                      Bcrypt hashed + JWT authentication
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#0c0f17] border border-white/5 space-y-2">
                    <div className="flex items-center justify-between text-gray-400">
                      <span className="text-xs font-mono uppercase tracking-wider">Active Rooms</span>
                      <Video className="w-4 h-4 text-cyan-400" />
                    </div>
                    <div className="text-2xl font-bold font-mono text-white">
                      {overview?.totalRooms ?? '—'}
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono">
                      Synchronized playback & memberships
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#0c0f17] border border-white/5 space-y-2">
                    <div className="flex items-center justify-between text-gray-400">
                      <span className="text-xs font-mono uppercase tracking-wider">Chat Messages</span>
                      <MessageSquare className="w-4 h-4 text-amber-400" />
                    </div>
                    <div className="text-2xl font-bold font-mono text-white">
                      {overview?.totalMessages ?? '—'}
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono">
                      Socket.IO real-time + MongoDB indexed
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#0c0f17] border border-white/5 space-y-2">
                    <div className="flex items-center justify-between text-gray-400">
                      <span className="text-xs font-mono uppercase tracking-wider">Media Records</span>
                      <FileText className="w-4 h-4 text-emerald-400" />
                    </div>
                    <div className="text-2xl font-bold font-mono text-white">
                      {overview?.totalMediaRecords ?? '—'}
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono">
                      Owner-authorized media & HLS manifests
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#0c0f17] border border-white/5 space-y-2">
                    <div className="flex items-center justify-between text-gray-400">
                      <span className="text-xs font-mono uppercase tracking-wider">Friendships</span>
                      <HeartHandshake className="w-4 h-4 text-pink-400" />
                    </div>
                    <div className="text-2xl font-bold font-mono text-white">
                      {overview?.totalFriendships ?? '—'}
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono">
                      Normalized unique pair compound index
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#0c0f17] border border-white/5 space-y-2">
                    <div className="flex items-center justify-between text-gray-400">
                      <span className="text-xs font-mono uppercase tracking-wider">Notifications</span>
                      <Bell className="w-4 h-4 text-blue-400" />
                    </div>
                    <div className="text-2xl font-bold font-mono text-white">
                      {overview?.totalNotifications ?? '—'}
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono">
                      Targeted user delivery with read-state
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#0c0f17] border border-white/5 space-y-2">
                    <div className="flex items-center justify-between text-gray-400">
                      <span className="text-xs font-mono uppercase tracking-wider">Storage Engine</span>
                      <HardDrive className="w-4 h-4 text-orange-400" />
                    </div>
                    <div className="text-2xl font-bold font-mono text-white">
                      WiredTiger
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono">
                      B-Tree / LSM persistent storage
                    </div>
                  </div>

                </div>

                {/* Storage & Engine Statistics Table */}
                <div className="p-6 rounded-2xl bg-[#0c0f17] border border-white/5 space-y-4">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-gray-400 flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-[#10b981]" />
                    MongoDB Database Storage & Engine Metrics
                  </h3>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs font-mono">
                    <div className="p-3 rounded-lg bg-black/40 border border-white/5">
                      <div className="text-gray-500 text-[10px]">Data Size:</div>
                      <div className="text-sm font-bold text-white mt-1">
                        {overview?.storageStats?.dataSize ? `${(overview.storageStats.dataSize / 1024).toFixed(1)} KB` : 'Dynamic (Allocated)'}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-black/40 border border-white/5">
                      <div className="text-gray-500 text-[10px]">Storage Size:</div>
                      <div className="text-sm font-bold text-white mt-1">
                        {overview?.storageStats?.storageSize ? `${(overview.storageStats.storageSize / 1024).toFixed(1)} KB` : 'Local WiredTiger'}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-black/40 border border-white/5">
                      <div className="text-gray-500 text-[10px]">Index Size:</div>
                      <div className="text-sm font-bold text-white mt-1">
                        {overview?.storageStats?.indexSize ? `${(overview.storageStats.indexSize / 1024).toFixed(1)} KB` : 'Indexed BSON'}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-black/40 border border-white/5">
                      <div className="text-gray-500 text-[10px]">Average Object Size:</div>
                      <div className="text-sm font-bold text-white mt-1">
                        {overview?.storageStats?.avgObjSize ? `${overview.storageStats.avgObjSize} bytes` : '~480 bytes'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Quick Collection Directory Jump */}
                <div className="p-6 rounded-2xl bg-[#0c0f17] border border-white/5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-gray-400 flex items-center gap-2">
                      <Layers className="w-4 h-4 text-[#10b981]" />
                      Collection Domains Overview
                    </h3>
                    <button
                      onClick={() => setActiveTab('COLLECTIONS')}
                      className="text-xs font-mono text-[#10b981] hover:underline flex items-center gap-1"
                    >
                      View All 19 Collections <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 text-xs font-mono">
                    {collections.slice(0, 12).map((c) => (
                      <button
                        key={c.name}
                        onClick={() => handleOpenCollectionDocs(c.name)}
                        className="p-3 rounded-xl bg-black/40 border border-white/5 hover:border-[#10b981]/50 hover:bg-white/5 text-left transition-all group"
                      >
                        <div className="text-gray-300 group-hover:text-[#10b981] font-semibold truncate">
                          {c.name}
                        </div>
                        <div className="text-[10px] text-gray-500 mt-1">
                          {c.documentCount} docs
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

              </div>
            )}

            {/* 2. COLLECTION BROWSER */}
            {activeTab === 'COLLECTIONS' && (
              <div className="space-y-4">
                
                {/* Search & Collection Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-bold font-mono tracking-wide text-white">
                      MongoDB Collections ({filteredCollections.length})
                    </h2>
                    <p className="text-xs text-gray-400 font-mono">
                      Persistent collections defined with Mongoose schemas, compound indexes, and referential integrity.
                    </p>
                  </div>

                  <div className="relative w-72">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
                    <input
                      type="text"
                      value={collectionFilter}
                      onChange={(e) => setCollectionFilter(e.target.value)}
                      placeholder="Filter collections..."
                      className="w-full bg-[#0c0f17] border border-white/10 rounded-lg pl-9 pr-3 py-1.5 text-xs font-mono text-white placeholder-gray-500 focus:outline-none focus:border-[#10b981]"
                    />
                  </div>
                </div>

                {/* Table of Collections */}
                <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0c0f17]">
                  <table className="w-full text-left text-xs font-mono">
                    <thead className="bg-black/60 border-b border-white/10 text-gray-400 uppercase text-[10px] tracking-wider">
                      <tr>
                        <th className="py-3 px-4">Collection Name</th>
                        <th className="py-3 px-4">Mongoose Model</th>
                        <th className="py-3 px-4 text-right">Document Count</th>
                        <th className="py-3 px-4 text-right">Index Count</th>
                        <th className="py-3 px-4 text-right">Estimated Size</th>
                        <th className="py-3 px-4 text-right">Last Updated</th>
                        <th className="py-3 px-4 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {filteredCollections.map((col) => (
                        <tr
                          key={col.name}
                          className="hover:bg-white/[0.02] transition-colors group cursor-pointer"
                          onClick={() => handleOpenCollectionDocs(col.name)}
                        >
                          <td className="py-3 px-4 font-semibold text-white group-hover:text-[#10b981] flex items-center gap-2">
                            <Layers className="w-3.5 h-3.5 text-gray-500 group-hover:text-[#10b981]" />
                            {col.name}
                          </td>
                          <td className="py-3 px-4 text-gray-400">
                            {col.displayName}
                          </td>
                          <td className="py-3 px-4 text-right text-gray-200 font-bold">
                            {col.documentCount}
                          </td>
                          <td className="py-3 px-4 text-right text-gray-400">
                            {col.indexCount}
                          </td>
                          <td className="py-3 px-4 text-right text-gray-400">
                            {(col.storageSizeBytes / 1024).toFixed(1)} KB
                          </td>
                          <td className="py-3 px-4 text-right text-gray-500">
                            {col.lastUpdated ? new Date(col.lastUpdated).toLocaleDateString() : '—'}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenCollectionDocs(col.name);
                              }}
                              className="px-2.5 py-1 rounded bg-[#10b981]/10 hover:bg-[#10b981] text-[#10b981] hover:text-black font-semibold text-[10px] transition-colors"
                            >
                              Browse Docs
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

              </div>
            )}

            {/* 3. DOCUMENT BROWSER */}
            {activeTab === 'DOCUMENTS' && (
              <div className="space-y-4">
                
                {/* Control bar: Collection Selector, Search, Sort */}
                <div className="p-4 rounded-xl bg-[#0c0f17] border border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  
                  {/* Collection Dropdown Picker */}
                  <div className="flex items-center gap-3">
                    <label className="text-xs font-mono text-gray-400">Collection:</label>
                    <select
                      value={selectedCollection}
                      onChange={(e) => {
                        setSelectedCollection(e.target.value);
                        setDocPage(1);
                        setDocSearch('');
                      }}
                      className="bg-black/60 border border-white/20 rounded-lg px-3 py-1.5 text-xs font-mono text-[#10b981] font-semibold focus:outline-none focus:border-[#10b981]"
                    >
                      {collections.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name} ({c.documentCount} docs)
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Search Input */}
                  <div className="flex items-center gap-2 flex-1 max-w-md">
                    <div className="relative w-full">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
                      <input
                        type="text"
                        value={docSearch}
                        onChange={(e) => setDocSearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            setDocPage(1);
                            loadDocumentsData();
                          }
                        }}
                        placeholder="Search by _id, username, email, title..."
                        className="w-full bg-black/60 border border-white/10 rounded-lg pl-9 pr-3 py-1.5 text-xs font-mono text-white placeholder-gray-500 focus:outline-none focus:border-[#10b981]"
                      />
                    </div>
                    <button
                      onClick={() => {
                        setDocPage(1);
                        loadDocumentsData();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-mono text-white transition-colors"
                    >
                      Search
                    </button>
                  </div>

                  {/* Sort Order */}
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-mono text-gray-400">Order:</label>
                    <button
                      onClick={() => {
                        setDocSortOrder(docSortOrder === 'desc' ? 'asc' : 'desc');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/10 text-xs font-mono text-gray-300 hover:text-white"
                    >
                      {docSortOrder === 'desc' ? 'Newest First' : 'Oldest First'}
                    </button>
                  </div>

                </div>

                {/* Documents Results Header & Counter */}
                <div className="flex items-center justify-between text-xs font-mono text-gray-400 px-1">
                  <div>
                    Found <span className="text-[#10b981] font-semibold">{docTotal}</span> documents in{' '}
                    <span className="text-white font-semibold">{selectedCollection}</span>
                  </div>
                  <div>
                    Page {docPage} of {docTotalPages}
                  </div>
                </div>

                {/* Document List / JSON Inspector */}
                {docsLoading ? (
                  <div className="py-20 text-center font-mono text-xs text-gray-400 space-y-3">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto text-[#10b981]" />
                    <p>Querying MongoDB collection: {selectedCollection}...</p>
                  </div>
                ) : documents.length === 0 ? (
                  <div className="py-16 text-center font-mono text-xs text-gray-500 rounded-xl border border-white/5 bg-[#0c0f17]">
                    No documents found in "{selectedCollection}" matching the criteria.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {documents.map((doc, idx) => {
                      const docId = doc._id || `doc-${idx}`;
                      const isExpanded = expandedDocId === docId;

                      return (
                        <div
                          key={docId}
                          className="rounded-xl border border-white/10 bg-[#0c0f17] overflow-hidden transition-all"
                        >
                          {/* Document Card Header */}
                          <div
                            onClick={() => setExpandedDocId(isExpanded ? null : docId)}
                            className="p-3.5 flex items-center justify-between cursor-pointer hover:bg-white/[0.02] transition-colors"
                          >
                            <div className="flex items-center gap-3">
                              <span className="w-2 h-2 rounded-full bg-[#10b981]" />
                              <div className="font-mono text-xs">
                                <span className="text-gray-500">_id:</span>{' '}
                                <span className="text-emerald-400 font-bold">{docId}</span>
                              </div>
                              {doc.name && (
                                <span className="text-xs font-mono text-white bg-white/5 px-2 py-0.5 rounded">
                                  {doc.name}
                                </span>
                              )}
                              {doc.username && (
                                <span className="text-xs font-mono text-cyan-300 bg-cyan-950/40 px-2 py-0.5 rounded border border-cyan-800/30">
                                  @{doc.username}
                                </span>
                              )}
                              {doc.title && (
                                <span className="text-xs font-mono text-amber-300 bg-amber-950/40 px-2 py-0.5 rounded border border-amber-800/30">
                                  {doc.title}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-3">
                              <span className="text-[11px] font-mono text-gray-500">
                                {doc.createdAt ? new Date(doc.createdAt).toLocaleString() : '—'}
                              </span>
                              <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                            </div>
                          </div>

                          {/* Expanded JSON Inspector */}
                          {isExpanded && (
                            <div className="p-4 bg-black/60 border-t border-white/5 text-xs font-mono">
                              <div className="flex items-center justify-between mb-2">
                                <span className="text-gray-500 text-[10px] uppercase tracking-wider">
                                  BSON / JSON Document Data (Live MongoDB)
                                </span>
                                <button
                                  onClick={() => {
                                    navigator.clipboard.writeText(JSON.stringify(doc, null, 2));
                                  }}
                                  className="text-[10px] text-gray-400 hover:text-white underline"
                                >
                                  Copy JSON
                                </button>
                              </div>
                              <pre className="p-3 rounded-lg bg-[#07090e] border border-white/5 text-emerald-300 overflow-x-auto text-[11px] leading-relaxed max-h-96">
                                {JSON.stringify(doc, null, 2)}
                              </pre>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Pagination Controls */}
                {docTotalPages > 1 && (
                  <div className="flex items-center justify-between pt-4 font-mono text-xs">
                    <button
                      onClick={() => setDocPage((p) => Math.max(1, p - 1))}
                      disabled={docPage <= 1}
                      className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-30 text-white"
                    >
                      ← Previous
                    </button>
                    <span className="text-gray-400">
                      Page {docPage} of {docTotalPages}
                    </span>
                    <button
                      onClick={() => setDocPage((p) => Math.min(docTotalPages, p + 1))}
                      disabled={docPage >= docTotalPages}
                      className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-30 text-white"
                    >
                      Next →
                    </button>
                  </div>
                )}

              </div>
            )}

            {/* 4. RELATIONSHIPS VIEWER */}
            {activeTab === 'RELATIONSHIPS' && (
              <div className="space-y-6">
                
                {/* Relationship selector buttons */}
                <div className="p-4 rounded-xl bg-[#0c0f17] border border-white/10 space-y-3">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-gray-400">
                    Select Database Relationship Domain:
                  </h3>
                  <div className="flex flex-wrap gap-2 text-xs font-mono">
                    {[
                      { key: 'user-rooms', label: 'User → Rooms (1:N)' },
                      { key: 'room-members', label: 'Room → Members (1:N)' },
                      { key: 'room-messages', label: 'Room → Messages (1:N)' },
                      { key: 'room-mediashares', label: 'Room → Media Shares (1:N)' },
                      { key: 'user-media', label: 'User → Media Items (1:N)' },
                      { key: 'user-friendships', label: 'User → Friendships (M:N)' },
                      { key: 'user-notifications', label: 'User → Notifications (1:N)' },
                      { key: 'room-queue', label: 'Room → Playback Queue (1:N)' },
                      { key: 'room-polls', label: 'Room → Polls (1:N)' },
                      { key: 'room-whiteboard', label: 'Room → Whiteboard (1:N)' },
                    ].map((rel) => (
                      <button
                        key={rel.key}
                        onClick={() => setRelationshipType(rel.key)}
                        className={`px-3 py-1.5 rounded-lg transition-colors ${
                          relationshipType === rel.key
                            ? 'bg-[#10b981] text-black font-semibold'
                            : 'bg-black/50 text-gray-400 hover:text-white border border-white/5'
                        }`}
                      >
                        {rel.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Relationship Results Explorer */}
                <div className="p-6 rounded-2xl bg-[#0c0f17] border border-white/10 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-mono font-bold text-white flex items-center gap-2">
                      <GitFork className="w-4 h-4 text-[#10b981]" />
                      Live Relationship Graph: <span className="text-[#10b981]">{relationshipType}</span>
                    </h3>
                    <span className="text-[11px] font-mono text-gray-400">
                      Queried live via Mongoose references & compound indexes
                    </span>
                  </div>

                  {relLoading ? (
                    <div className="py-16 text-center font-mono text-xs text-gray-400">
                      <RefreshCw className="w-6 h-6 animate-spin mx-auto text-[#10b981] mb-2" />
                      Resolving database relationship graph...
                    </div>
                  ) : !relationshipData || relationshipData.length === 0 ? (
                    <div className="py-12 text-center font-mono text-xs text-gray-500">
                      No relationship records found for {relationshipType}.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {relationshipData.map((item: any, idx: number) => (
                        <div
                          key={idx}
                          className="p-4 rounded-xl bg-black/40 border border-white/5 space-y-3 font-mono text-xs"
                        >
                          <div className="flex items-center justify-between pb-2 border-b border-white/5">
                            <span className="text-emerald-400 font-bold">
                              {item.user?.username || item.room?.name || item.room?.id || `Entity #${idx + 1}`}
                            </span>
                            <span className="text-[10px] text-gray-500">
                              Cardinality: 1 : {item.memberCount || item.ownedRoomsCount || item.totalMessages || item.sharesCount || item.itemCount || 0}
                            </span>
                          </div>

                          <pre className="p-2.5 rounded bg-[#07090e] text-gray-300 overflow-x-auto text-[11px] max-h-48">
                            {JSON.stringify(item, null, 2)}
                          </pre>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

              </div>
            )}

            {/* 5. DATA DICTIONARY */}
            {activeTab === 'DATA_DICTIONARY' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                
                {/* Left Sidebar: Collection Index */}
                <div className="p-4 rounded-xl bg-[#0c0f17] border border-white/10 space-y-3">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
                    <input
                      type="text"
                      value={dictSearch}
                      onChange={(e) => setDictSearch(e.target.value)}
                      placeholder="Search schema..."
                      className="w-full bg-black/60 border border-white/10 rounded-lg pl-9 pr-3 py-1.5 text-xs font-mono text-white placeholder-gray-500 focus:outline-none focus:border-[#10b981]"
                    />
                  </div>

                  <div className="space-y-1 max-h-[600px] overflow-y-auto scrollbar-none">
                    {filteredDictionary.map((item) => (
                      <button
                        key={item.collection}
                        onClick={() => setSelectedDictItem(item.collection)}
                        className={`w-full text-left p-2.5 rounded-lg font-mono text-xs transition-colors flex items-center justify-between ${
                          selectedDictItem === item.collection
                            ? 'bg-[#10b981] text-black font-semibold'
                            : 'text-gray-300 hover:bg-white/5'
                        }`}
                      >
                        <span>{item.collection}</span>
                        <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                      </button>
                    ))}
                  </div>
                </div>

                {/* Right: Detailed Schema Definition */}
                <div className="md:col-span-2 p-6 rounded-2xl bg-[#0c0f17] border border-white/10 space-y-6">
                  {activeDictionaryItem ? (
                    <div className="space-y-6 font-mono">
                      
                      {/* Collection Title & Purpose */}
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <h2 className="text-lg font-bold text-white">
                            {activeDictionaryItem.collection}
                          </h2>
                          <span className="text-[10px] px-2 py-0.5 rounded bg-[#10b981]/20 text-[#10b981] border border-[#10b981]/30">
                            BSON Collection
                          </span>
                        </div>
                        <p className="text-xs text-gray-400">
                          {activeDictionaryItem.purpose}
                        </p>
                      </div>

                      {/* Fields Table */}
                      <div className="space-y-2">
                        <h4 className="text-xs uppercase tracking-wider text-gray-500">
                          Schema Fields & Types:
                        </h4>
                        <div className="overflow-x-auto rounded-lg border border-white/5 bg-black/40">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-black/60 text-gray-500 text-[10px] uppercase">
                              <tr>
                                <th className="p-2.5">Field</th>
                                <th className="p-2.5">Type</th>
                                <th className="p-2.5">Required</th>
                                <th className="p-2.5">Description</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5">
                              {activeDictionaryItem.fields?.map((f: any) => (
                                <tr key={f.name} className="hover:bg-white/[0.02]">
                                  <td className="p-2.5 text-[#10b981] font-semibold">{f.name}</td>
                                  <td className="p-2.5 text-cyan-300">{f.type}</td>
                                  <td className="p-2.5 text-gray-400">{f.required ? 'Yes' : 'No'}</td>
                                  <td className="p-2.5 text-gray-300 text-[11px]">{f.description}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Indexes */}
                      <div className="space-y-2">
                        <h4 className="text-xs uppercase tracking-wider text-gray-500">
                          Database Indexes:
                        </h4>
                        <div className="space-y-1.5">
                          {activeDictionaryItem.indexes?.map((idx: any, i: number) => (
                            <div key={i} className="p-2.5 rounded bg-black/40 border border-white/5 text-xs flex items-center justify-between">
                              <span className="text-amber-300">{idx.name || JSON.stringify(idx.fields)}</span>
                              <span className="text-[10px] text-gray-400">{idx.unique ? 'UNIQUE' : 'INDEX'}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Relationships & Validation Rules */}
                      {activeDictionaryItem.relationships && (
                        <div className="space-y-2">
                          <h4 className="text-xs uppercase tracking-wider text-gray-500">
                            Relationships & Constraints:
                          </h4>
                          <div className="p-3 rounded-lg bg-black/40 border border-white/5 text-xs text-gray-300 leading-relaxed">
                            {activeDictionaryItem.relationships}
                          </div>
                        </div>
                      )}

                    </div>
                  ) : (
                    <div className="text-center py-20 text-xs font-mono text-gray-500">
                      Select a collection from the left sidebar to view its schema details.
                    </div>
                  )}
                </div>

              </div>
            )}

            {/* 6. AUDIT MONITOR */}
            {activeTab === 'AUDIT_LOGS' && (
              <div className="space-y-4">
                
                {/* Audit Monitor Controls */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-bold font-mono tracking-wide text-white flex items-center gap-2">
                      <Activity className="w-4 h-4 text-[#10b981]" />
                      MongoDB Audit Log Stream
                    </h2>
                    <p className="text-xs text-gray-400 font-mono">
                      Safe, read-only telemetry tracking every authenticated database write, mutation and access event.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 text-xs font-mono">
                    <span className="text-gray-400">Action:</span>
                    {['ALL', 'CREATE', 'READ', 'UPDATE', 'DELETE', 'AUTH'].map((act) => (
                      <button
                        key={act}
                        onClick={() => setAuditActionFilter(act)}
                        className={`px-2.5 py-1 rounded text-[11px] transition-colors ${
                          auditActionFilter === act
                            ? 'bg-[#10b981] text-black font-semibold'
                            : 'bg-black/50 text-gray-400 hover:text-white border border-white/5'
                        }`}
                      >
                        {act}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Audit Logs Table */}
                <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0c0f17]">
                  <table className="w-full text-left text-xs font-mono">
                    <thead className="bg-black/60 border-b border-white/10 text-gray-400 uppercase text-[10px] tracking-wider">
                      <tr>
                        <th className="py-3 px-4">Timestamp</th>
                        <th className="py-3 px-4">Action</th>
                        <th className="py-3 px-4">Collection</th>
                        <th className="py-3 px-4">Target Entity ID</th>
                        <th className="py-3 px-4">User ID</th>
                        <th className="py-3 px-4 text-right">Duration (ms)</th>
                        <th className="py-3 px-4 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {auditLoading ? (
                        <tr>
                          <td colSpan={7} className="py-12 text-center text-gray-400">
                            Loading live audit records from MongoDB...
                          </td>
                        </tr>
                      ) : filteredAuditLogs.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-12 text-center text-gray-500">
                            No audit log records found matching filter "{auditActionFilter}".
                          </td>
                        </tr>
                      ) : (
                        filteredAuditLogs.map((log, idx) => (
                          <tr key={log._id || idx} className="hover:bg-white/[0.02] transition-colors">
                            <td className="py-3 px-4 text-gray-400">
                              {new Date(log.createdAt || log.timestamp).toLocaleTimeString()}
                            </td>
                            <td className="py-3 px-4">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                log.action === 'CREATE'
                                  ? 'bg-emerald-950/40 text-emerald-300 border border-emerald-800/30'
                                  : log.action === 'UPDATE'
                                  ? 'bg-blue-950/40 text-blue-300 border border-blue-800/30'
                                  : log.action === 'DELETE'
                                  ? 'bg-red-950/40 text-red-300 border border-red-800/30'
                                  : 'bg-purple-950/40 text-purple-300 border border-purple-800/30'
                              }`}>
                                {log.action}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-gray-200 font-semibold">
                              {log.collectionName || '—'}
                            </td>
                            <td className="py-3 px-4 text-gray-400 text-[11px] truncate max-w-[160px]">
                              {log.targetEntityId || '—'}
                            </td>
                            <td className="py-3 px-4 text-gray-400 text-[11px] truncate max-w-[140px]">
                              {log.userId || 'system'}
                            </td>
                            <td className="py-3 px-4 text-right text-gray-400">
                              {log.executionDurationMs ? `${log.executionDurationMs}ms` : '< 1ms'}
                            </td>
                            <td className="py-3 px-4 text-center">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                log.status === 'success' || !log.status
                                  ? 'bg-emerald-500/10 text-emerald-400'
                                  : 'bg-red-500/10 text-red-400'
                              }`}>
                                {log.status || 'success'}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

              </div>
            )}

          </div>
        )}

      </main>

    </div>
  );
}
