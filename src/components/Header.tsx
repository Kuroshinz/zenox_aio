import React, { Suspense, lazy, useState, useEffect, useMemo } from 'react';
import { CalendarViewType, SyncState } from '../types/calendar';
import { issueRecoveryCodeForActiveAccount } from '../services/zenoxAuth';
import {
  Menu,
  Search,
  Sun,
  Moon,
  Plus,
  Bell,
  Globe,
  Sparkles,
  Smartphone,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  FileSpreadsheet,
  Cloud,
  LogOut,
  RefreshCw,
  FolderSync,
  FileText,
  Compass,
  Check,
  Trash2,
  Clock,
  ArrowRight,
  AlertTriangle,
  ShieldCheck,
  KeyRound,
  Copy,
  X,
  Info,
  Radio,
} from 'lucide-react';
import {
  getStoredNotifications,
  markAllNotificationsRead,
  deleteNotification,
  clearAllNotifications,
  notifySuccess,
  SystemNotification,
} from '../utils/notify';

const LazySkeuomorphicToggle = lazy(async () => {
  await import('@designcodeio/threeui/style.css');
  const mod = await import('@designcodeio/threeui');
  return { default: mod.SkeuomorphicToggleCollection };
});

export interface HeaderNutritionSummary {
  consumedKcal: number;
  targetKcal: number;
  consumedProtein: number;
  targetProtein: number;
}

export interface HeaderRoadmapSummary {
  roadmapTitle: string;
  phaseName: string;
  remainingDays: number;
  startWeightKg: number;
  targetWeightKg: number;
  startDate: string;
  endDate: string;
}

export interface HeaderTaskAlerts {
  overdue: number;
  dueToday: number;
}

export interface HeaderWeightTrendAlert {
  type: 'warning' | 'info';
  title: string;
  message: string;
}

function formatRelativeTime(timestamp: number, lang: 'vi' | 'en'): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return lang === 'vi' ? 'Vừa xong' : 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return lang === 'vi' ? `${diffMin} phút trước` : `${diffMin}m ago`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return lang === 'vi' ? `${diffHour} giờ trước` : `${diffHour}h ago`;
  const diffDays = Math.floor(diffHour / 24);
  return lang === 'vi' ? `${diffDays} ngày trước` : `${diffDays}d ago`;
}

interface HeaderProps {
  currentDate: Date;
  view: CalendarViewType;
  onViewChange: (view: CalendarViewType) => void;
  onToggleSidebar: () => void;
  onOpenQuickAdd: () => void;
  onOpenShortcuts: () => void;
  onOpenExportImport: () => void;
  onOpenCloudSync?: () => void;
  onGoogleSignIn?: () => Promise<void>;
  onOpenLifeCopilot?: () => void;
  onToggleRightDrawer?: () => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  userEmail?: string;
  userName?: string;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  lang: 'vi' | 'en';
  onToggleLang: () => void;
  isLoggedInGoogle?: boolean;
  isGoogleAccount?: boolean;
  hasCloudSync?: boolean;
  onLogout?: () => void;
  isSyncing?: boolean;
  syncState?: SyncState;
  pendingTasksCount?: number;
  nutritionSummary?: HeaderNutritionSummary | null;
  activeRoadmapSummary?: HeaderRoadmapSummary | null;
  taskAlerts?: HeaderTaskAlerts | null;
  weightTrendAlert?: HeaderWeightTrendAlert | null;
  isLiveSyncEnabled?: boolean;
  onToggleLiveSync?: (enabled: boolean) => void;
  lastSyncedTime?: string | null;
  lastSyncError?: string | null;
  onTriggerSync?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentDate,
  view,
  onViewChange,
  onToggleSidebar,
  onOpenQuickAdd,
  onOpenShortcuts,
  onOpenExportImport,
  onOpenCloudSync,
  onGoogleSignIn,
  onOpenLifeCopilot,
  onToggleRightDrawer,
  searchQuery,
  onSearchChange,
  userEmail = 'Admin',
  userName,
  darkMode,
  onToggleDarkMode,
  lang,
  onToggleLang,
  isLoggedInGoogle = false,
  isGoogleAccount = false,
  hasCloudSync = false,
  onLogout,
  isSyncing = false,
  syncState = 'offline',
  pendingTasksCount = 0,
  nutritionSummary,
  activeRoadmapSummary,
  taskAlerts,
  weightTrendAlert,
  isLiveSyncEnabled = true,
  onToggleLiveSync,
  lastSyncedTime,
  lastSyncError,
  onTriggerSync,
}) => {
  const [showSyncDetailsPopup, setShowSyncDetailsPopup] = useState(false);
  const [showNotificationPopup, setShowNotificationPopup] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [storedNotifs, setStoredNotifs] = useState<SystemNotification[]>(() => getStoredNotifications());
  const [generatedRecoveryKey, setGeneratedRecoveryKey] = useState<string | null>(null);
  const [recoveryKeyError, setRecoveryKeyError] = useState<string | null>(null);

  // Smart Sync Status Mapping (No more false alarm red errors when offline or in local vault mode)
  const syncStatus = useMemo(() => {
    // 1. If Live Sync is completely disabled by user
    if (!isLiveSyncEnabled) {
      return {
        type: 'paused' as const,
        label: lang === 'vi' ? 'ĐÃ TẮT SYNC' : 'SYNC PAUSED',
        badgeClass: 'bg-slate-100/70 dark:bg-white/[0.03] border-slate-200 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/20',
        dotClass: 'bg-zinc-400',
        textClass: 'text-slate-500 dark:text-zinc-400',
        hue: 0,
        saturation: 0.1,
        brightness: 0.7,
        description: lang === 'vi'
          ? 'Chế độ tự động đồng bộ Live Sync đang tạm dừng. Dữ liệu vẫn được lưu an toàn 100% trong bộ nhớ máy.'
          : 'Live Sync is paused. All data is safely stored in your local storage.',
      };
    }

    // 2. If actively syncing
    if (isSyncing || syncState === 'syncing') {
      return {
        type: 'syncing' as const,
        label: lang === 'vi' ? 'ĐANG LƯU...' : 'SYNCING...',
        badgeClass: 'bg-amber-500/[0.06] dark:bg-amber-500/[0.08] border-amber-500/25 dark:border-amber-500/35 hover:border-amber-500/50 shadow-[0_0_16px_rgba(245,158,11,0.12)] animate-pulse',
        dotClass: 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)] animate-pulse',
        textClass: 'text-amber-500 dark:text-amber-400',
        hue: 45,
        saturation: 1.2,
        brightness: 1.1,
        description: lang === 'vi'
          ? 'Đang kiểm tra và đồng bộ hai chiều dữ liệu lên đám mây...'
          : 'Syncing your schedule and health logs to cloud...',
      };
    }

    // 3. If real error occurred (network down or auth failure when user requested sync)
    if (syncState === 'error') {
      const isAuthExpired =
        lastSyncError?.toLowerCase().includes('hết hạn') ||
        lastSyncError?.toLowerCase().includes('expired') ||
        lastSyncError?.toLowerCase().includes('invalid authentication credentials');

      if (isAuthExpired) {
        return {
          type: 'error' as const,
          label: lang === 'vi' ? 'CẦN XÁC THỰC' : 'RE-AUTH NEEDED',
          badgeClass: 'bg-amber-500/[0.08] dark:bg-amber-500/[0.1] border-amber-500/30 dark:border-amber-500/40 hover:border-amber-500/60 shadow-[0_0_12px_rgba(245,158,11,0.15)]',
          dotClass: 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.8)] animate-pulse',
          textClass: 'text-amber-600 dark:text-amber-400',
          hue: 45,
          saturation: 1.2,
          brightness: 1.0,
          description: lang === 'vi'
            ? 'Phiên đăng nhập Google Calendar đã hết hạn. Dữ liệu vẫn được lưu an toàn 100% trong bộ nhớ máy. Bấm vào đây để kết nối lại.'
            : 'Google Calendar session expired. Local data is safely preserved. Click to reconnect.',
        };
      }

      return {
        type: 'error' as const,
        label: lang === 'vi' ? 'LỖI KẾT NỐI' : 'SYNC ERROR',
        badgeClass: 'bg-rose-500/[0.06] dark:bg-rose-500/[0.08] border-rose-500/25 dark:border-rose-500/35 hover:border-rose-500/50 shadow-[0_0_12px_rgba(244,63,94,0.15)]',
        dotClass: 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.8)] animate-pulse',
        textClass: 'text-rose-500 dark:text-rose-400',
        hue: 140,
        saturation: 1.3,
        brightness: 1.0,
        description: lastSyncError || (lang === 'vi'
          ? 'Không thể liên lạc với máy chủ Google Calendar. Mọi dữ liệu đã được bảo lưu an toàn ở bộ nhớ máy tính này.'
          : 'Cannot reach cloud server. Local data is 100% safe. Click to retry.'),
      };
    }

    // 4. If logged in with Google and successfully synced
    if (syncState === 'synced' && isLoggedInGoogle) {
      return {
        type: 'synced' as const,
        label: lang === 'vi' ? 'ĐÃ ĐỒNG BỘ' : 'CLOUD SYNCED',
        badgeClass: 'bg-emerald-500/[0.06] dark:bg-emerald-500/[0.08] border-emerald-500/25 dark:border-emerald-500/35 hover:border-emerald-500/50 shadow-[0_0_16px_rgba(16,185,129,0.12)]',
        dotClass: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)] animate-pulse',
        textClass: 'text-emerald-500 dark:text-emerald-400',
        hue: -85,
        saturation: 1.3,
        brightness: 1.1,
        description: lang === 'vi'
          ? 'Đã đồng bộ thời gian thực với tài khoản Google Calendar của bạn.'
          : 'Real-time synchronized with your Google Calendar account.',
      };
    }

    // 5. Default: Local Vault Mode (Offline or No Google login yet) -> NEUTRAL, PEACEFUL, NOT RED!
    return {
      type: 'local' as const,
      label: lang === 'vi' ? 'LƯU CỤC BỘ' : 'LOCAL VAULT',
      badgeClass: 'bg-cyan-500/[0.05] dark:bg-white/[0.03] border-cyan-500/20 dark:border-white/[0.1] hover:border-cyan-500/40 shadow-xs',
      dotClass: 'bg-cyan-400 dark:bg-cyan-300 shadow-[0_0_6px_rgba(34,211,238,0.5)]',
      textClass: 'text-cyan-600 dark:text-cyan-300',
      hue: -120, // Cyan/Blue hue for peaceful local safety
      saturation: 0.8,
      brightness: 0.9,
      description: lang === 'vi'
        ? 'Dữ liệu được lưu trữ an toàn 100% trên thiết bị này (Local Storage / IndexedDB). Không lo mất dữ liệu.'
        : 'All data is 100% safely persisted locally. Zero data loss.',
    };
  }, [isLiveSyncEnabled, isSyncing, syncState, isLoggedInGoogle, lastSyncError, lang]);


  const [isDesktopShaderEligible, setIsDesktopShaderEligible] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return (
      window.matchMedia('(min-width: 768px)').matches &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mqWidth = window.matchMedia('(min-width: 768px)');
    const mqMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setIsDesktopShaderEligible(mqWidth.matches && !mqMotion.matches);
    mqWidth.addEventListener('change', update);
    mqMotion.addEventListener('change', update);
    return () => {
      mqWidth.removeEventListener('change', update);
      mqMotion.removeEventListener('change', update);
    };
  }, []);

  useEffect(() => {
    const handler = () => {
      setStoredNotifs(getStoredNotifications());
    };
    window.addEventListener('app:notification-updated', handler);
    return () => window.removeEventListener('app:notification-updated', handler);
  }, []);

  const unreadStoredCount = useMemo(() => storedNotifs.filter((n) => !n.read).length, [storedNotifs]);
  const smartAlertsCount = useMemo(() => {
    let count = 0;
    if (nutritionSummary && nutritionSummary.consumedKcal < nutritionSummary.targetKcal) count++;
    if (activeRoadmapSummary) count++;
    if (weightTrendAlert) count++;
    if (taskAlerts && taskAlerts.overdue > 0) count++;
    return count;
  }, [nutritionSummary, activeRoadmapSummary, weightTrendAlert, taskAlerts]);

  const totalNotificationBadge = unreadStoredCount + smartAlertsCount;

  // Derive friendly greeting based on current time
  const hour = new Date().getHours();
  const timeGreetingVi =
    hour < 12 ? 'Chào buổi sáng' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
  const timeGreetingEn =
    hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const displayName = userName || (userEmail ? userEmail.split('@')[0] : 'Admin');

  return (
    <header className="h-14 sm:h-16 px-3 sm:px-6 lg:px-8 border-b border-slate-200/70 dark:border-white/[0.12] bg-white/75 dark:bg-[#0b0306]/65 backdrop-blur-2xl backdrop-saturate-150 shadow-[0_4px_24px_-8px_rgba(15,23,42,0.08)] dark:shadow-[0_6px_28px_-8px_rgba(0,0,0,0.6)] flex items-center justify-between gap-2 sm:gap-5 shrink-0 select-none z-30 transition-colors">
      {/* Left: Hamburger (Desktop Web only — mobile uses floating Liquid Glass bar) & Greeting */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
        <button
          onClick={onToggleSidebar}
          title={lang === 'vi' ? 'Ẩn/hiện thanh bên' : 'Toggle sidebar'}
          className="hidden lg:inline-flex p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex flex-col min-w-0">
          <div className="sm:hidden flex items-center">
            <img
              src="/zenox-logo.png"
              alt="ZENOX"
              className="h-5 w-auto object-contain drop-shadow-[0_0_8px_rgba(244,63,94,0.28)]"
            />
          </div>
          <h1 className="hidden sm:flex text-base font-bold tracking-tight text-slate-900 dark:text-white items-center gap-1 leading-none truncate">
            <span className="truncate">
              <span>{lang === 'vi' ? `${timeGreetingVi}, ` : `${timeGreetingEn}, `}</span>
              <span className="text-rose-500 font-extrabold capitalize">{displayName}</span>
            </span>
          </h1>
        </div>
      </div>

      {/* Center: Search pill bar (clean, no overlapping Ctrl+K badge) */}
      <div className="flex-1 max-w-xs md:max-w-md lg:max-w-lg mx-2 hidden sm:block min-w-0">
        <div className="relative w-full">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
            <Search className="w-4 h-4" />
          </div>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={
              lang === 'vi'
                ? 'Tìm kiếm sự kiện, công việc, dinh dưỡng, chi tiêu...'
                : 'Search events, tasks, macros, transactions...'
            }
            className="w-full pl-10 pr-4 py-2 bg-slate-100 dark:bg-white/[0.05] text-sm text-slate-800 dark:text-slate-100 rounded-full border border-slate-200 dark:border-white/[0.12] focus:outline-none focus:border-rose-500/60 placeholder-slate-400 transition-all shadow-sm backdrop-blur-md"
          />
        </div>
      </div>

      {/* Right: Quick actions, Sync, Notification, Theme, Profile */}
      <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
        {/* + Tạo mới pill button */}
        <button
          onClick={onOpenQuickAdd}
          title={lang === 'vi' ? 'Tạo nhanh bằng câu lệnh tự nhiên' : 'Quick add'}
          className="flex items-center gap-1.5 p-2 sm:px-3.5 sm:py-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-md shadow-rose-600/25 transition-all cursor-pointer hover:scale-[1.02] active:scale-[0.98]"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden md:inline">{lang === 'vi' ? 'Tạo mới' : 'Create'}</span>
        </button>

        

        {/* Unified ThreeUI Live Sync Control Capsule with Diagnostic Popover */}
        <div className="relative">
          <div
            onClick={() => setShowSyncDetailsPopup(!showSyncDetailsPopup)}
            title={lang === 'vi' ? 'Bấm để xem chi tiết tình trạng đồng bộ & lưu trữ' : 'Click to view sync & storage status'}
            className={`group flex items-center gap-1.5 sm:gap-2 p-1 sm:pl-1 sm:pr-3 sm:py-1 rounded-full border backdrop-blur-xl transition-all duration-300 cursor-pointer select-none header-threeui-sync-control ${syncStatus.badgeClass}`}
          >
            {/* Desktop WebGL Shader Toggle Switch (unmounted on mobile/reduced-motion to save battery & GPU) */}
            {isDesktopShaderEligible && (
              <div
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleLiveSync?.(!isLiveSyncEnabled);
                }}
                className="hidden md:flex w-[58px] h-[28px] rounded-full overflow-hidden bg-transparent shrink-0 relative items-center justify-center transition-transform group-hover:scale-[1.02]"
                title={lang === 'vi' ? 'Bật/tắt chế độ Live Sync' : 'Toggle Live Sync'}
              >
                <Suspense fallback={null}>
                  <LazySkeuomorphicToggle
                    variant="shader"
                    mode="auto"
                    speed={1.00}
                    size={2.5}
                    opacity={1.00}
                    hue={syncStatus.hue}
                    saturation={syncStatus.saturation}
                    brightness={syncStatus.brightness}
                    defaultOn={isLiveSyncEnabled}
                    label={syncStatus.label}
                    onChange={onToggleLiveSync}
                  />
                </Suspense>
              </div>
            )}

            {/* Lightweight sync indicator on mobile/reduced-motion */}
            <div className={`flex ${isDesktopShaderEligible ? 'md:hidden' : ''} items-center gap-1.5 px-1.5 py-0.5 whitespace-nowrap`}>
              <span className={`w-2 h-2 rounded-full transition-all shrink-0 ${syncStatus.dotClass}`} />
              <span className={`hidden sm:inline text-[11px] font-mono font-bold tracking-tight ${syncStatus.textClass}`}>
                {syncStatus.label}
              </span>
            </div>

            {/* Desktop Connected Dynamic Status Indicator & Label */}
            {isDesktopShaderEligible && (
              <div className="hidden md:flex items-center gap-1.5 whitespace-nowrap">
                <span className={`w-1.5 h-1.5 rounded-full transition-all shrink-0 ${syncStatus.dotClass}`} />
                <span className={`text-[11px] font-mono font-bold tracking-tight transition-colors ${syncStatus.textClass}`}>
                  {syncStatus.label}
                </span>
              </div>
            )}
          </div>

          {/* Sync Diagnostics & Status Popover */}
          {showSyncDetailsPopup && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setShowSyncDetailsPopup(false)}
              />
              <div className="fixed sm:absolute right-3 sm:right-0 top-16 sm:top-auto sm:mt-2 w-[min(22rem,calc(100vw-24px))] sm:w-96 bg-white dark:bg-[#0c1424] border border-slate-200 dark:border-white/[0.08] rounded-3xl shadow-2xl p-4 sm:p-5 z-50 backdrop-blur-xl animate-fadeIn space-y-4">
                {/* Header */}
                <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-500 dark:text-cyan-400">
                      <Cloud className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-800 dark:text-white">
                        {lang === 'vi' ? 'Trạng Thái Lưu Trữ & Đồng Bộ' : 'Sync & Storage Status'}
                      </h4>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        {syncStatus.label}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSyncDetailsPopup(false)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Status Explanation Card */}
                <div className={`p-3.5 rounded-2xl border text-xs leading-relaxed space-y-1.5 ${
                  syncStatus.type === 'synced'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
                    : syncStatus.type === 'syncing'
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-200'
                    : syncStatus.type === 'error'
                    ? (lastSyncError?.toLowerCase().includes('hết hạn') || lastSyncError?.toLowerCase().includes('expired')
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-200'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-200')
                    : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-800 dark:text-cyan-200'
                }`}>
                  <div className="flex items-center gap-2 font-bold text-[13px]">
                    {syncStatus.type === 'synced' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : syncStatus.type === 'syncing' ? (
                      <RefreshCw className="w-4 h-4 text-amber-500 animate-spin shrink-0" />
                    ) : syncStatus.type === 'error' ? (
                      <AlertTriangle className={`w-4 h-4 ${lastSyncError?.toLowerCase().includes('hết hạn') || lastSyncError?.toLowerCase().includes('expired') ? 'text-amber-500' : 'text-rose-500'} shrink-0`} />
                    ) : (
                      <ShieldCheck className="w-4 h-4 text-cyan-500 shrink-0" />
                    )}
                    <span>
                      {syncStatus.type === 'synced'
                        ? (lang === 'vi' ? 'Đồng bộ đám mây thành công' : 'Cloud Sync Active')
                        : syncStatus.type === 'syncing'
                        ? (lang === 'vi' ? 'Đang đồng bộ...' : 'Syncing...')
                        : syncStatus.type === 'error'
                        ? (lastSyncError?.toLowerCase().includes('hết hạn') || lastSyncError?.toLowerCase().includes('expired')
                            ? (lang === 'vi' ? 'Phiên kết nối Google đã hết hạn' : 'Google Session Expired')
                            : (lang === 'vi' ? 'Lỗi kết nối máy chủ' : 'Connection Error'))
                        : (lang === 'vi' ? 'Kho lưu trữ an toàn (Local Vault)' : 'Safe Local Vault')}
                    </span>
                  </div>
                  <p className="text-[11px] opacity-90">
                    {syncStatus.description}
                  </p>
                </div>

                {/* Diagnostic Checklist */}
                <div className="space-y-2 text-xs">
                  {/* 1. Local storage */}
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-100 dark:border-white/[0.05] flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span className="text-slate-600 dark:text-slate-300 font-medium">
                        {lang === 'vi' ? 'Bộ nhớ máy (Local Storage)' : 'Local Vault Storage'}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 font-bold">
                      {lang === 'vi' ? '100% An toàn' : '100% Safe'}
                    </span>
                  </div>

                  {/* 2. Google Cloud */}
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-100 dark:border-white/[0.05] flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Cloud className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                      <span className="text-slate-600 dark:text-slate-300 font-medium">
                        Google Calendar Cloud
                      </span>
                    </div>
                    <span className={`font-mono text-[11px] font-bold truncate max-w-[140px] ${
                      isLoggedInGoogle
                        ? (lastSyncError?.toLowerCase().includes('hết hạn') || lastSyncError?.toLowerCase().includes('expired')
                            ? 'text-amber-500 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400')
                        : 'text-slate-400 dark:text-zinc-500'
                    }`}>
                      {isLoggedInGoogle
                        ? (lastSyncError?.toLowerCase().includes('hết hạn') || lastSyncError?.toLowerCase().includes('expired')
                            ? (lang === 'vi' ? 'Cần kết nối lại' : 'Re-auth needed')
                            : userEmail || 'Đã liên kết')
                        : (lang === 'vi' ? 'Chưa liên kết' : 'Not linked')}
                    </span>
                  </div>

                  {/* 3. Last sync time */}
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-100 dark:border-white/[0.05] flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span className="text-slate-600 dark:text-slate-300 font-medium">
                        {lang === 'vi' ? 'Đồng bộ lần cuối' : 'Last synchronized'}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300 font-bold">
                      {lastSyncedTime || (lang === 'vi' ? 'Vừa xong' : 'Just now')}
                    </span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => {
                      if (onTriggerSync) {
                        onTriggerSync();
                      } else if (onToggleLiveSync) {
                        onToggleLiveSync(true);
                      }
                    }}
                    disabled={isSyncing}
                    className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-bold text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                    <span>
                      {isSyncing
                        ? (lang === 'vi' ? 'Đang đồng bộ...' : 'Syncing...')
                        : (lang === 'vi' ? 'Kiểm Tra & Đồng Bộ Ngay' : 'Check & Sync Now')}
                    </span>
                  </button>

                  {onOpenCloudSync && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowSyncDetailsPopup(false);
                        onOpenCloudSync();
                      }}
                      className={`w-full py-2 px-3 rounded-xl font-bold text-xs border transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                        !isLoggedInGoogle || lastSyncError?.toLowerCase().includes('hết hạn') || lastSyncError?.toLowerCase().includes('expired')
                          ? 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-300 border-amber-500/30 shadow-xs'
                          : 'bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/10'
                      }`}
                    >
                      <Cloud className="w-3.5 h-3.5 text-blue-500" />
                      <span>
                        {!isLoggedInGoogle
                          ? (lang === 'vi' ? 'Đăng Nhập Google Để Sao Lưu Đám Mây' : 'Sign In With Google For Cloud Sync')
                          : (lastSyncError?.toLowerCase().includes('hết hạn') || lastSyncError?.toLowerCase().includes('expired'))
                          ? (lang === 'vi' ? 'Đăng Nhập Lại Google Calendar' : 'Reconnect Google Calendar')
                          : (lang === 'vi' ? 'Quản Lý Kết Nối Google' : 'Manage Google Sync')}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Notification Bell with Badge */}
        <div className="relative">
          <button
            onClick={() => setShowNotificationPopup(!showNotificationPopup)}
            title={lang === 'vi' ? 'Thông báo hệ thống' : 'Notifications'}
            className="p-2 rounded-full bg-slate-100 dark:bg-white/[0.08] hover:bg-slate-200 dark:hover:bg-white/[0.16] text-slate-700 dark:text-slate-200 border border-transparent dark:border-white/[0.15] backdrop-blur-md transition-all cursor-pointer relative"
          >
            <Bell className="w-4 h-4" />
            {totalNotificationBadge > 0 && (
              <span className="absolute top-0 right-0 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center leading-none animate-pulse">
                {totalNotificationBadge}
              </span>
            )}
          </button>

          {showNotificationPopup && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setShowNotificationPopup(false)}
              />
              <div className="fixed sm:absolute right-3 sm:right-0 top-16 sm:top-auto sm:mt-2 w-[min(22rem,calc(100vw-24px))] sm:w-96 bg-white dark:bg-[#0c1424] border border-slate-200 dark:border-white/[0.08] rounded-3xl shadow-2xl p-4 z-50 max-h-[80dvh] flex flex-col backdrop-blur-xl animate-fadeIn">
                {/* Header */}
                <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]/80 shrink-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">
                      {lang === 'vi' ? 'Thông báo hệ thống' : 'Notifications'}
                    </h3>
                    {totalNotificationBadge > 0 && (
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                        {totalNotificationBadge} mới
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        markAllNotificationsRead();
                        setStoredNotifs(getStoredNotifications());
                      }}
                      title={lang === 'vi' ? 'Đánh dấu đã đọc tất cả' : 'Mark all as read'}
                      className="px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors text-xs flex items-center gap-1 cursor-pointer font-medium"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span className="text-[10px]">{lang === 'vi' ? 'Đã đọc' : 'Read'}</span>
                    </button>
                    {storedNotifs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          clearAllNotifications();
                          setStoredNotifs([]);
                        }}
                        title={lang === 'vi' ? 'Xóa toàn bộ lịch sử' : 'Clear all'}
                        className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-rose-500 transition-colors text-xs flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Scrollable Items Container */}
                <div className="mt-3 space-y-2.5 overflow-y-auto pr-1 flex-1 text-xs">
                  {/* Real Nutrition Alert */}
                  {nutritionSummary && (
                    <div
                      onClick={() => {
                        onViewChange('health');
                        setShowNotificationPopup(false);
                      }}
                      className="p-3 rounded-2xl bg-amber-500/10 dark:bg-amber-950/25 border border-amber-500/25 hover:border-amber-500/50 transition-all cursor-pointer group space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 font-bold text-amber-600 dark:text-amber-400">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          <span>{lang === 'vi' ? 'Mục tiêu dinh dưỡng hôm nay' : 'Daily Nutrition Target'}</span>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-amber-500 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                        {nutritionSummary.consumedKcal < nutritionSummary.targetKcal
                          ? (lang === 'vi'
                              ? `Bạn còn thiếu ${(nutritionSummary.targetKcal - nutritionSummary.consumedKcal).toLocaleString('vi-VN')} kcal & ${Math.max(0, nutritionSummary.targetProtein - nutritionSummary.consumedProtein)}g đạm cho ngày hôm nay (Đã nạp ${nutritionSummary.consumedKcal.toLocaleString('vi-VN')} / ${nutritionSummary.targetKcal.toLocaleString('vi-VN')} kcal).`
                              : `Remaining ${(nutritionSummary.targetKcal - nutritionSummary.consumedKcal)} kcal & ${Math.max(0, nutritionSummary.targetProtein - nutritionSummary.consumedProtein)}g protein today.`)
                          : (lang === 'vi'
                              ? `Đã đạt mục tiêu dinh dưỡng hôm nay (${nutritionSummary.consumedKcal.toLocaleString('vi-VN')} / ${nutritionSummary.targetKcal.toLocaleString('vi-VN')} kcal & ${nutritionSummary.consumedProtein}g đạm)!`
                              : `Daily nutrition goal achieved!`)}
                      </p>
                    </div>
                  )}

                  {/* Active CTG Wave Roadmap Alert */}
                  {activeRoadmapSummary && (
                    <div
                      onClick={() => {
                        onViewChange('health');
                        setShowNotificationPopup(false);
                      }}
                      className="p-3 rounded-2xl bg-rose-500/10 dark:bg-rose-950/25 border border-rose-500/25 hover:border-rose-500/50 transition-all cursor-pointer group space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 font-bold text-rose-600 dark:text-rose-400">
                          <Compass className="w-4 h-4 shrink-0" />
                          <span>Lộ trình ZENOX: {activeRoadmapSummary.phaseName}</span>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-rose-500 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                        {lang === 'vi'
                          ? `${activeRoadmapSummary.startDate} – ${activeRoadmapSummary.endDate} (Còn ~${activeRoadmapSummary.remainingDays} ngày). Mục tiêu: ${activeRoadmapSummary.startWeightKg}kg ➔ ${activeRoadmapSummary.targetWeightKg}kg.`
                          : `${activeRoadmapSummary.startDate} – ${activeRoadmapSummary.endDate} (~${activeRoadmapSummary.remainingDays} days left). Target: ${activeRoadmapSummary.startWeightKg}kg -> ${activeRoadmapSummary.targetWeightKg}kg.`}
                      </p>
                    </div>
                  )}

                  {/* Weight Trend Alert */}
                  {weightTrendAlert && (
                    <div
                      onClick={() => {
                        onViewChange('health');
                        setShowNotificationPopup(false);
                      }}
                      className="p-3 rounded-2xl bg-rose-500/10 dark:bg-rose-950/25 border border-rose-500/25 hover:border-rose-500/50 transition-all cursor-pointer group space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 font-bold text-rose-600 dark:text-rose-400">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>{weightTrendAlert.title}</span>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-rose-500 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                        {weightTrendAlert.message}
                      </p>
                    </div>
                  )}

                  {/* Task Alerts */}
                  {taskAlerts && taskAlerts.overdue > 0 && (
                    <div
                      onClick={() => {
                        onViewChange('tasks');
                        setShowNotificationPopup(false);
                      }}
                      className="p-3 rounded-2xl bg-rose-500/10 dark:bg-rose-950/25 border border-rose-500/25 hover:border-rose-500/50 transition-all cursor-pointer group space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 font-bold text-rose-600 dark:text-rose-400">
                          <Clock className="w-4 h-4 shrink-0" />
                          <span>{lang === 'vi' ? 'Công việc quá hạn' : 'Overdue Tasks'}</span>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-rose-500 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                        {lang === 'vi'
                          ? `Bạn có ${taskAlerts.overdue} công việc quá hạn cần hoàn thành.`
                          : `You have ${taskAlerts.overdue} overdue tasks.`}
                      </p>
                    </div>
                  )}

                  {/* Real Cloud & Google Sync Status */}
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-white/[0.08] text-xs space-y-1">
                    <div className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300">
                      <Cloud className="w-4 h-4 text-rose-500 shrink-0" />
                      <span>
                        {isLoggedInGoogle
                          ? (lang === 'vi' ? 'Đồng bộ Google Calendar' : 'Google Calendar')
                          : (lang === 'vi' ? 'Lưu trữ cục bộ an toàn' : 'Local Storage')}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      {isLoggedInGoogle
                        ? (lang === 'vi'
                            ? `Tài khoản: ${userEmail}. Trạng thái: ${syncState === 'synced' ? 'Đã đồng bộ' : syncState === 'syncing' ? 'Đang cập nhật...' : syncState === 'error' ? 'Lỗi kết nối' : 'Ngoại tuyến'}.`
                            : `Account: ${userEmail}. Sync: ${syncState}.`)
                        : (lang === 'vi'
                            ? 'Dữ liệu được lưu trữ an toàn trên trình duyệt của bạn (Offline Mode).'
                            : 'All data saved securely on your browser.')}
                    </p>
                  </div>

                  {/* Stored Recent Activity / Notifications */}
                  {storedNotifs.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 dark:border-white/[0.08]/80 space-y-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block px-1">
                        {lang === 'vi' ? 'Hoạt động & Thông báo gần đây' : 'Recent Activity'}
                      </span>
                      {storedNotifs.slice(0, 10).map((n) => {
                        const isSuccess = n.type === 'success';
                        const isWarning = n.type === 'warning';
                        const isError = n.type === 'error';

                        return (
                          <div
                            key={n.id}
                            onClick={() => {
                              if (n.targetView) {
                                onViewChange(n.targetView as CalendarViewType);
                                setShowNotificationPopup(false);
                              }
                            }}
                            className={`p-2.5 rounded-xl border text-xs flex items-start justify-between gap-2.5 transition-colors ${
                              n.targetView ? 'cursor-pointer hover:bg-slate-100/80 dark:hover:bg-slate-800/80' : ''
                            } ${
                              n.read
                                ? 'bg-slate-50/50 dark:bg-slate-900/40 border-slate-100 dark:border-white/[0.08]/60 opacity-80'
                                : 'bg-slate-50 dark:bg-slate-900/80 border-slate-200 dark:border-slate-700/80'
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <div className="shrink-0 mt-0.5">
                                {isSuccess && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
                                {isWarning && <AlertTriangle className="w-4 h-4 text-amber-500" />}
                                {isError && <AlertCircle className="w-4 h-4 text-rose-500" />}
                                {!isSuccess && !isWarning && !isError && <Info className="w-4 h-4 text-rose-500" />}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                    {n.title}
                                  </p>
                                  <span className="text-[9px] text-slate-400 shrink-0">
                                    {formatRelativeTime(n.createdAt, lang)}
                                  </span>
                                </div>
                                {n.message && (
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed line-clamp-2">
                                    {n.message}
                                  </p>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                deleteNotification(n.id);
                                setStoredNotifs(getStoredNotifications());
                              }}
                              className="text-slate-400 hover:text-rose-500 p-1 rounded-md transition-colors shrink-0"
                              title="Xóa thông báo này"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Life Copilot AI Button */}
        {onOpenLifeCopilot && (
          <button
            onClick={onOpenLifeCopilot}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-50 dark:bg-white/5 hover:bg-rose-100 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-300 hover:text-rose-700 dark:hover:text-white border border-rose-200 dark:border-rose-500/30 hover:border-rose-300 dark:hover:border-rose-500/60 font-semibold text-xs shadow-xs cursor-pointer transition-all hover:scale-[1.02] active:scale-[0.98] backdrop-blur-md"
            title={lang === 'vi' ? 'Trợ Lý AI (⌘K / Ctrl + K)' : 'AI Copilot (⌘K / Ctrl + K)'}
          >
            <Sparkles className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400 animate-pulse" />
            <span className="hidden sm:inline">{lang === 'vi' ? 'Trợ Lý AI' : 'AI Copilot'}</span>
          </button>
        )}

        {/* Consolidated Utility Capsule: Lang + Theme (desktop; mobile in profile menu) */}
        <div className="hidden sm:flex items-center p-0.5 rounded-full bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 backdrop-blur-md">
          <button
            onClick={onToggleLang}
            title={lang === 'vi' ? 'Đổi sang English' : 'Chuyển sang Tiếng Việt'}
            className="px-2 py-1 rounded-full text-[11px] font-bold text-slate-700 dark:text-white/75 hover:text-slate-950 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer flex items-center gap-1"
          >
            <Globe className="w-3 h-3 text-rose-500 dark:text-rose-400" />
            <span>{lang === 'vi' ? 'VI' : 'EN'}</span>
          </button>

          <div className="w-px h-3 bg-slate-300 dark:bg-white/15 mx-0.5" />

          <button
            onClick={onToggleDarkMode}
            title={darkMode ? 'Chuyển giao diện sáng' : 'Chuyển giao diện tối'}
            className="p-1 rounded-full text-slate-700 dark:text-white/75 hover:text-slate-950 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            {darkMode ? (
              <Sun className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
            )}
          </button>
        </div>

        {/* User Profile Avatar with dropdown (ShipNexus style) */}
        <div className="relative ml-1">
          <button
            onClick={() => setShowProfileMenu(!showProfileMenu)}
            className="flex items-center gap-2 p-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer group"
          >
            <div className="relative">
              <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-rose-600 to-indigo-600 text-white font-bold text-xs flex items-center justify-center ring-2 ring-slate-200 dark:ring-slate-700 group-hover:ring-rose-400 transition-all shadow-xs">
                {(displayName && displayName.length > 0 ? displayName[0] : 'A').toUpperCase()}
              </div>
              <span
                className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-[#111726] ${
                  lastSyncError
                    ? 'bg-rose-500'
                    : isGoogleAccount || hasCloudSync
                      ? 'bg-emerald-500'
                      : 'bg-amber-400'
                }`}
              />
            </div>
          </button>

          {showProfileMenu && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowProfileMenu(false)} />
              <div className="fixed sm:absolute right-3 sm:right-0 top-16 sm:top-auto sm:mt-2 w-[min(17.5rem,calc(100vw-24px))] bg-white/95 dark:bg-[#111726]/95 backdrop-blur-2xl border border-slate-200 dark:border-white/[0.12] rounded-2xl shadow-2xl p-3 z-50">
                <div className="px-3 py-2 border-b border-slate-100 dark:border-white/[0.08] mb-2">
                  <p className="font-bold text-sm text-slate-900 dark:text-white capitalize truncate">
                    {displayName}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {userEmail || (lang === 'vi' ? 'Tài khoản ZENOX' : 'ZENOX Account')}
                  </p>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        lastSyncError
                          ? 'bg-rose-500'
                          : isGoogleAccount || hasCloudSync
                            ? 'bg-emerald-500'
                            : 'bg-cyan-400'
                      }`}
                    />
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      {lastSyncError
                        ? (lang === 'vi' ? 'Cloud Sync cần kiểm tra' : 'Cloud Sync Error')
                        : isGoogleAccount
                          ? 'Google Synced'
                          : hasCloudSync
                            ? (lang === 'vi' ? 'Cloud Synced (Email)' : 'Cloud Synced')
                            : (lang === 'vi' ? 'Lưu cục bộ trên máy' : 'Local Vault')}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  {onOpenCloudSync && (
                    <button
                      onClick={() => {
                        setShowProfileMenu(false);
                        onOpenCloudSync();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors text-left cursor-pointer"
                    >
                      <Cloud className="w-4 h-4 text-rose-500 shrink-0" />
                      <span>{lang === 'vi' ? 'Đồng bộ đám mây & Google' : 'Cloud & Google Sync'}</span>
                    </button>
                  )}

                  <button
                    onClick={() => {
                      setShowProfileMenu(false);
                      onOpenShortcuts();
                    }}
                    className="hidden lg:flex w-full items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors text-left cursor-pointer"
                  >
                    <HelpCircle className="w-4 h-4 text-rose-500 shrink-0" />
                    <span>{lang === 'vi' ? 'Phím tắt bàn phím' : 'Keyboard Shortcuts'}</span>
                  </button>

                  {!isGoogleAccount && userEmail && userEmail !== 'Admin' && (
                    <div className="space-y-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={async () => {
                          setRecoveryKeyError(null);
                          const res = await issueRecoveryCodeForActiveAccount(userEmail);
                          if (res.success && res.recoveryCode) {
                            setGeneratedRecoveryKey(res.recoveryCode);
                          } else {
                            setRecoveryKeyError(res.error || 'Không thể tạo mã khôi phục.');
                          }
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/20 border border-amber-200 dark:border-amber-500/25 transition-colors text-left cursor-pointer"
                      >
                        <KeyRound className="w-4 h-4 text-amber-500 shrink-0" />
                        <span>
                          {generatedRecoveryKey
                            ? (lang === 'vi' ? 'Đổi mã khôi phục mới' : 'Rotate recovery key')
                            : (lang === 'vi' ? 'Tạo mã khôi phục tài khoản' : 'Create recovery key')}
                        </span>
                      </button>

                      {generatedRecoveryKey && (
                        <div className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-bold text-slate-900 dark:text-amber-200 select-all">
                            {generatedRecoveryKey}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(generatedRecoveryKey).catch(() => undefined);
                              notifySuccess(
                                lang === 'vi' ? 'Đã sao chép mã khôi phục' : 'Copied recovery key',
                                generatedRecoveryKey
                              );
                            }}
                            className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                            title={lang === 'vi' ? 'Sao chép' : 'Copy'}
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {recoveryKeyError && (
                        <p className="px-2 text-[10px] text-rose-500 dark:text-rose-400 leading-snug">
                          {recoveryKeyError}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="sm:hidden grid grid-cols-2 gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => onToggleLang()}
                      className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <Globe className="w-3.5 h-3.5 text-rose-500" />
                      <span>{lang === 'vi' ? 'VI' : 'EN'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleDarkMode()}
                      className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      {darkMode ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
                      <span>{darkMode ? 'Sáng' : 'Tối'}</span>
                    </button>
                  </div>

                  <div className="pt-2 mt-1 border-t border-slate-100 dark:border-white/[0.08]">
                    {onLogout ? (
                      <button
                        type="button"
                        onClick={() => {
                          setShowProfileMenu(false);
                          onLogout();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors text-left cursor-pointer"
                      >
                        <LogOut className="w-4 h-4 shrink-0" />
                        <span>{lang === 'vi' ? 'Đăng xuất' : 'Sign Out'}</span>
                      </button>
                    ) : !isLoggedInGoogle && onGoogleSignIn ? (
                      <button
                        type="button"
                        onClick={() => {
                          setShowProfileMenu(false);
                          onGoogleSignIn();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors text-left cursor-pointer"
                      >
                        <FolderSync className="w-4 h-4 shrink-0" />
                        <span>{lang === 'vi' ? 'Đăng nhập Google' : 'Sign in Google'}</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
