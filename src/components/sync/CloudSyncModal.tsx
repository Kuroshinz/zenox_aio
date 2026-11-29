import React, { useState, useEffect } from 'react';
import { User } from 'firebase/auth';
import { CalendarEvent, CalendarCategory, SyncState } from '../../types/calendar';
import {
  AppUser,
  clearCustomFirebaseConfig,
  getActiveFirebaseProjectInfo,
  getStoredAccessTokenSync,
  saveCustomFirebaseConfig,
} from '../../services/auth';
import type { RecoverableAccountBucket } from '../../services/accountStorage';
import { executeRealGoogleSync } from '../../services/realGoogleAuth';
import {
  establishZenoxSession,
  finalizeGoogleVaultUser,
  loginWithGoogleAccount,
} from '../../services/zenoxAuth';
import { playSuccessSound } from '../../utils/sound';
import { notifySuccess } from '../../utils/notify';
import {
  X,
  LogIn,
  LogOut,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Key,
  Copy,
  Download,
  Upload,
  Smartphone,
  Database,
} from 'lucide-react';

interface CloudSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: AppUser | User | null;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  events: CalendarEvent[];
  categories: CalendarCategory[];
  onImportEvents: (newEvents: CalendarEvent[]) => void;
  syncState: SyncState;
  lastSyncedTime: string | null;
  lang: 'vi' | 'en';
  onSyncGoogleCalendar?: (token?: string) => Promise<void>;
  onCreateNewAccount?: (name: string, email: string, clearData: boolean) => void;
  hasCloudSync?: boolean;
  cloudSyncError?: string | null;
  onSyncCloudNow?: () => Promise<void>;
  onExportSyncBundle?: () => Promise<{ bundle: unknown; token: string }>;
  onImportSyncBundle?: (rawInput: string) => Promise<{
    eventsCount: number;
    tasksCount: number;
    workoutsCount: number;
  }>;
  onRefreshUserFromSession?: () => void;
  onScanRecoverableBuckets?: () => RecoverableAccountBucket[];
  onRecoverAccountBucket?: (sourceUid: string) => {
    addedOrUpdatedEvents: number;
    tasksCount: number;
    bodyPointsCount: number;
    workoutsCount: number;
  };
}

export const CloudSyncModal: React.FC<CloudSyncModalProps> = ({
  isOpen,
  onClose,
  user,
  onGoogleSignIn,
  onGoogleSignOut,
  events,
  categories,
  onImportEvents,
  syncState,
  lastSyncedTime,
  lang,
  onSyncGoogleCalendar,
  hasCloudSync = false,
  cloudSyncError = null,
  onSyncCloudNow,
  onExportSyncBundle,
  onImportSyncBundle,
  onRefreshUserFromSession,
  onScanRecoverableBuckets,
  onRecoverAccountBucket,
}) => {
  const [customClientId, setCustomClientId] = useState('');
  const [manualToken, setManualToken] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [bundleTokenInput, setBundleTokenInput] = useState('');
  const [generatedBundleToken, setGeneratedBundleToken] = useState<string | null>(null);
  const [showFirebaseConfigPanel, setShowFirebaseConfigPanel] = useState(false);
  const [customFirebaseJsonInput, setCustomFirebaseJsonInput] = useState('');
  const [activeTab, setActiveTab] = useState<'sync' | 'transfer'>('sync');
  const [recoverableBuckets, setRecoverableBuckets] = useState<RecoverableAccountBucket[]>([]);

  const firebaseInfo = getActiveFirebaseProjectInfo();

  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null);
      setSuccessMsg(null);
      setActiveTab('sync');
      const savedClientId = localStorage.getItem('gcal_custom_client_id') || '';
      setCustomClientId(savedClientId);
      setRecoverableBuckets(onScanRecoverableBuckets ? onScanRecoverableBuckets() : []);
    }
  }, [isOpen, onScanRecoverableBuckets]);

  if (!isOpen) return null;

  const currentDomain = typeof window !== 'undefined' ? window.location.origin : 'https://zenoxyz.vercel.app';

  const isNativeIosApp =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() ||
        window.location.protocol === 'capacitor:'
    );

  const handleDirectGoogleLogin = async (overrideClientId?: string) => {
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const activeClientId = (overrideClientId !== undefined ? overrideClientId : customClientId).trim();

    try {
      if (activeClientId) {
        localStorage.setItem('gcal_custom_client_id', activeClientId);
      }

      if (isNativeIosApp) {
        const res = await loginWithGoogleAccount(activeClientId || undefined);
        if (!res.success || !res.user) {
          throw new Error(res.error || 'Không thể đăng nhập Google trên App iOS.');
        }
        playSuccessSound();
        notifySuccess(
          lang === 'vi' ? 'Đã kết nối Google qua App!' : 'Google Connected in App!',
          res.user.email
        );
        if (onSyncCloudNow) {
          await onSyncCloudNow().catch(() => undefined);
        }
        setSuccessMsg(
          lang === 'vi'
            ? `Đã đăng nhập Google (${res.user.email}) & bật đồng bộ Web ↔ App!`
            : `Signed in with Google (${res.user.email}) & enabled Web ↔ App sync!`
        );
        setTimeout(() => {
          onClose();
        }, 1200);
        return;
      }

      let resUser: AppUser | null = null;
      let resEvents: CalendarEvent[] = [];

      // 1. If user didn't enter a custom client ID, attempt Firebase OAuth popup WITH Calendar scopes
      let handled = false;
      if (!activeClientId) {
        try {
          const { googleSignIn } = await import('../../services/auth');
          const fbRes = await googleSignIn(true);
          if (fbRes?.user?.email && fbRes.accessToken) {
            resUser = fbRes.user;
            const { fetchGoogleCalendarEvents } = await import('../../services/googleCalendarSync');
            resEvents = await fetchGoogleCalendarEvents(fbRes.accessToken);
            handled = true;
          }
        } catch (fbErr: any) {
          console.warn('Firebase popup encounter, falling back to GIS:', fbErr?.code || fbErr?.message);
          if (fbErr?.code === 'auth/popup-closed-by-user' || fbErr?.message?.includes('closed-by-user')) {
            throw new Error(lang === 'vi' ? 'Bạn đã đóng cửa sổ đăng nhập Google.' : 'Sign-in popup closed.');
          }
        }
      }

      // 2. Fallback to GIS Google Identity Services
      if (!handled) {
        const res = await executeRealGoogleSync(activeClientId || undefined);
        resUser = res.user;
        resEvents = res.events;
      }

      if (resUser) {
        const fbUid =
          resUser.uid && !resUser.uid.startsWith('google-') ? resUser.uid : undefined;
        let resolvedFbUid = fbUid;
        try {
          const { auth, getStoredAccessTokenSync: getTok, signInWithGoogleTokensInFirebase } = await import(
            '../../services/auth'
          );
          if (!auth.currentUser) {
            const token = getTok();
            if (token) {
              const fbRes = await signInWithGoogleTokensInFirebase(null, token);
              resolvedFbUid = fbRes.uid;
            }
          } else {
            resolvedFbUid = auth.currentUser.uid;
          }
        } catch {}

        const finalized = finalizeGoogleVaultUser(
          resUser,
          getStoredAccessTokenSync() || null,
          resolvedFbUid
        );
        if (!finalized.success) {
          establishZenoxSession(
            {
              ...resUser,
              firebaseUid: resolvedFbUid,
            },
            'google'
          );
        }
        onRefreshUserFromSession?.();
        playSuccessSound();
        notifySuccess(
          lang === 'vi' ? 'Đã kết nối Google Calendar!' : 'Google Calendar Connected!',
          lang === 'vi'
            ? `Tài khoản ${resUser.email} đã đồng bộ thành công ${resEvents?.length || 0} sự kiện.`
            : `Synced ${resEvents?.length || 0} events for ${resUser.email}.`
        );
        if (resEvents && resEvents.length > 0) {
          onImportEvents(resEvents);
        }
        setSuccessMsg(
          lang === 'vi'
            ? `Đã đăng nhập thành công tài khoản ${resUser.email || resUser.displayName} và đồng bộ ${resEvents?.length || 0} sự kiện!`
            : `Logged in as ${resUser.email} and synced ${resEvents?.length || 0} events!`
        );
        setTimeout(() => {
          onClose();
        }, 1200);
      }
    } catch (err: any) {
      console.error('Google Sign In failed:', err);
      let msg = err?.message || String(err);
      if (msg.includes('origin_mismatch') || msg.includes('400')) {
        msg = lang === 'vi'
          ? `Lỗi 400: origin_mismatch - Domain "${currentDomain}" chưa được thêm vào Authorized JavaScript origins trên Google Cloud Console.`
          : `Error 400: origin_mismatch - Domain "${currentDomain}" is not in Authorized JavaScript origins.`;
      }
      setErrorMsg(msg);
      setShowAdvanced(true);
    } finally {
      setIsLoading(false);
    }
  };

  const handleManualTokenLogin = async () => {
    if (!manualToken.trim()) return;
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await executeRealGoogleSync(undefined, manualToken.trim());
      if (res?.user) {
        establishZenoxSession(res.user, 'google');
        if (res.events && res.events.length > 0) {
          onImportEvents(res.events);
        }
        setSuccessMsg(
          lang === 'vi'
            ? `Đã xác thực Access Token thành công (${res.user.email})!`
            : `Token verified successfully (${res.user.email})!`
        );
        setTimeout(() => {
          onClose();
        }, 1200);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Access Token không hợp lệ hoặc đã hết hạn.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSyncNow = async () => {
    if (!onSyncGoogleCalendar) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      await onSyncGoogleCalendar();
      playSuccessSound();
      notifySuccess(
        lang === 'vi' ? 'Làm mới lịch Google thành công!' : 'Google Calendar refreshed!',
        lang === 'vi' ? 'Dữ liệu sự kiện đã được cập nhật mới nhất.' : 'Events up to date.'
      );
      setSuccessMsg(lang === 'vi' ? 'Đã làm mới dữ liệu lịch Google!' : 'Google Calendar refreshed!');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Lỗi làm mới lịch Google.');
    } finally {
      setIsLoading(false);
    }
  };

  const isOriginMismatch =
    Boolean(errorMsg) &&
    (errorMsg!.includes('origin') ||
      errorMsg!.includes('400') ||
      errorMsg!.includes('401') ||
      errorMsg!.includes('invalid_client') ||
      errorMsg!.includes('unauthorized') ||
      errorMsg!.includes('redirect_uri_mismatch') ||
      errorMsg!.includes('closed'));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-50 dark:bg-blue-950/40 flex items-center justify-center border border-blue-100 dark:border-blue-900/50 shadow-xs">
              <svg className="w-5 h-5" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {lang === 'vi' ? 'Đăng nhập Google' : 'Google Sign-In'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'vi'
                  ? 'Đồng bộ trực tiếp với Google Calendar của bạn'
                  : 'Direct sync with your real Google Calendar'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* Notifications */}
          {errorMsg && (
            <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-2xl flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
              <div className="text-xs text-rose-700 dark:text-rose-300 space-y-1">
                <p className="font-semibold">{lang === 'vi' ? 'Trạng thái đăng nhập Google:' : 'Google Login Status:'}</p>
                <p className="break-all">{errorMsg}</p>
              </div>
            </div>
          )}

          {successMsg && (
            <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 rounded-2xl flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                {successMsg}
              </p>
            </div>
          )}

          {/* User state: Already logged in */}
          {user ? (
            <div className="space-y-4">
              {/* Compact User Card */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl flex items-center gap-3.5">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Google'}
                    className="w-11 h-11 rounded-full border border-slate-200 dark:border-slate-700 object-cover"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-blue-600 text-white font-bold text-sm flex items-center justify-center">
                    {(user.displayName || user.email || 'G')[0].toUpperCase()}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {user.displayName || 'Google User'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {user.email}
                  </p>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        cloudSyncError ? 'bg-rose-500' : hasCloudSync ? 'bg-emerald-500' : 'bg-amber-400'
                      }`}
                    />
                    <span
                      className={`text-[11px] font-medium ${
                        cloudSyncError
                          ? 'text-rose-600 dark:text-rose-400'
                          : hasCloudSync
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {cloudSyncError
                        ? (lang === 'vi' ? 'Cloud Firestore đang bị chặn' : 'Cloud Firestore Blocked')
                        : hasCloudSync
                          ? (lang === 'vi' ? 'Đồng bộ Web ↔ App đang bật' : 'Web ↔ App Cloud Sync Active')
                          : (lang === 'vi' ? 'Chưa liên kết Cloud (cục bộ)' : 'Local only')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Minimal 2-tab switcher */}
              <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.07]">
                <button
                  type="button"
                  onClick={() => setActiveTab('sync')}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'sync'
                      ? 'bg-white dark:bg-white/[0.1] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                  }`}
                >
                  {lang === 'vi' ? 'Đồng bộ chính' : 'Primary Sync'}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('transfer')}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'transfer'
                      ? 'bg-white dark:bg-white/[0.1] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                  }`}
                >
                  {lang === 'vi' ? 'Chuyển máy / Nâng cao' : 'Transfer / Advanced'}
                </button>
              </div>

              {activeTab === 'sync' ? (
                <div className="space-y-3.5">
                  {cloudSyncError && (
                    <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/60 space-y-1.5 text-xs">
                      <div className="flex items-start gap-2 text-amber-800 dark:text-amber-200 font-semibold">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                        <span>{cloudSyncError}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('transfer')}
                        className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 underline cursor-pointer"
                      >
                        {lang === 'vi'
                          ? 'Mở "Chuyển máy / Nâng cao" để chép gói dữ liệu hoặc đổi Firebase →'
                          : 'Open "Transfer / Advanced" for instant bundle or custom Firebase →'}
                      </button>
                    </div>
                  )}

                  {onSyncCloudNow && (
                    <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                          {lang === 'vi' ? 'Đồng bộ Cloud 2 chiều Web ↔ App' : 'Web ↔ App Cloud Sync'}
                        </p>
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-300/80 truncate">
                          {hasCloudSync
                            ? (lang === 'vi'
                                ? 'Lịch, Việc làm, Tài chính & Thể hình tự gộp.'
                                : 'Calendar, Tasks, Finance & Fitness merge.')
                            : (lang === 'vi'
                                ? 'Đăng nhập Google/Cloud để bật đồng bộ.'
                                : 'Sign in to enable cloud sync.')}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isLoading || !hasCloudSync}
                        onClick={async () => {
                          setIsLoading(true);
                          setErrorMsg(null);
                          try {
                            await onSyncCloudNow();
                            playSuccessSound();
                            setSuccessMsg(
                              lang === 'vi'
                                ? 'Đã đồng bộ xong toàn bộ dữ liệu tài khoản Web ↔ App!'
                                : 'All Web ↔ App account data synced!'
                            );
                          } catch (err: any) {
                            setErrorMsg(err?.message || 'Lỗi đồng bộ Cloud.');
                          } finally {
                            setIsLoading(false);
                          }
                        }}
                        className="shrink-0 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                        <span>{lang === 'vi' ? 'Đồng bộ' : 'Sync'}</span>
                      </button>
                    </div>
                  )}

                  {recoverableBuckets.length > 0 && (
                    <div className="p-3 rounded-2xl bg-sky-50 dark:bg-sky-950/35 border border-sky-200 dark:border-sky-800/60 flex items-center justify-between gap-3">
                      <p className="text-[11px] text-sky-900 dark:text-sky-200 font-medium">
                        {lang === 'vi'
                          ? `Tìm thấy ${recoverableBuckets.length} kho dữ liệu khác trên máy này (không tự xóa).`
                          : `Found ${recoverableBuckets.length} other local data namespace(s) on this device.`}
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('transfer')}
                        className="shrink-0 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer"
                      >
                        {lang === 'vi' ? 'Kiểm tra / Khôi phục' : 'Inspect & Recover'}
                      </button>
                    </div>
                  )}

                  {lastSyncedTime && (
                    <p className="text-center text-xs text-slate-500 dark:text-slate-400">
                      {lang === 'vi' ? `Lần đồng bộ gần nhất: ${lastSyncedTime}` : `Last synced: ${lastSyncedTime}`}
                    </p>
                  )}

                  <div className="space-y-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handleDirectGoogleLogin()}
                      disabled={isLoading}
                      className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
                      <span>
                        {isLoading
                          ? (lang === 'vi' ? 'Đang cấp lại quyền...' : 'Re-authorizing...')
                          : (lang === 'vi' ? 'Cấp Lại Quyền Google' : 'Re-Authorize Google')}
                      </span>
                    </button>

                    <div className="flex gap-2.5">
                      <button
                        type="button"
                        onClick={handleSyncNow}
                        disabled={isLoading}
                        className="flex-1 flex items-center justify-center gap-2 py-2.5 px-3 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl border border-slate-200 dark:border-white/10 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                        <span>{lang === 'vi' ? 'Làm mới lịch' : 'Sync Calendar'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await onGoogleSignOut();
                          onClose();
                        }}
                        className="flex items-center justify-center gap-2 py-2.5 px-4 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 text-rose-600 dark:text-rose-400 text-xs font-semibold rounded-xl transition-colors cursor-pointer border border-rose-200 dark:border-rose-900/40"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>{lang === 'vi' ? 'Đăng xuất' : 'Sign Out'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {/* Instant Zero-Server Portable Web <-> iPhone Sync Bundle */}
                  {(onExportSyncBundle || onImportSyncBundle) && (
                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/70 space-y-3">
                      <div className="flex items-start gap-2.5">
                        <Smartphone className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                        <div className="space-y-0.5">
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            {lang === 'vi'
                              ? 'Chuyển / Gộp dữ liệu tức thì Web ↔ iPhone'
                              : 'Instant Web ↔ iPhone Sync Bundle'}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                            {lang === 'vi'
                              ? 'Xuất mã hoặc file .json từ máy đang có dữ liệu rồi dán vào máy kia.'
                              : 'Export code or .json from source device and paste/import on target device.'}
                          </p>
                        </div>
                      </div>

                      {onExportSyncBundle && (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              setErrorMsg(null);
                              try {
                                const { token } = await onExportSyncBundle();
                                setGeneratedBundleToken(token);
                                await navigator.clipboard?.writeText(token).catch(() => undefined);
                                playSuccessSound();
                                notifySuccess(
                                  lang === 'vi' ? 'Đã sao chép mã đồng bộ tài khoản' : 'Sync bundle copied',
                                  lang === 'vi' ? 'Dán mã này trên thiết bị kia' : 'Paste on target device'
                                );
                                setSuccessMsg(
                                  lang === 'vi'
                                    ? 'Đã sao chép mã đồng bộ! Sang máy kia dán vào ô "Nhập từ máy kia".'
                                    : 'Sync code copied! Paste on your other device.'
                                );
                              } catch (err: any) {
                                setErrorMsg(err?.message || 'Không thể tạo mã đồng bộ.');
                              }
                            }}
                            className="flex-1 min-w-[140px] py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>{lang === 'vi' ? 'Sao chép mã' : 'Copy Code'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              setErrorMsg(null);
                              try {
                                const { bundle } = await onExportSyncBundle();
                                const blob = new Blob([JSON.stringify(bundle, null, 2)], {
                                  type: 'application/json',
                                });
                                const url = URL.createObjectURL(blob);
                                const a = document.createElement('a');
                                a.href = url;
                                a.download = `zenox-sync-${new Date().toISOString().slice(0, 10)}.json`;
                                document.body.appendChild(a);
                                a.click();
                                a.remove();
                                URL.revokeObjectURL(url);
                                playSuccessSound();
                                setSuccessMsg(
                                  lang === 'vi'
                                    ? 'Đã tải file đồng bộ .json!'
                                    : 'Downloaded .json sync file!'
                                );
                              } catch (err: any) {
                                setErrorMsg(err?.message || 'Không thể tải file đồng bộ.');
                              }
                            }}
                            className="py-2 px-3 rounded-xl bg-slate-200 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/15 text-slate-800 dark:text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>{lang === 'vi' ? 'Tải .json' : 'Export .json'}</span>
                          </button>
                        </div>
                      )}

                      {generatedBundleToken && (
                        <textarea
                          readOnly
                          value={generatedBundleToken}
                          onFocus={(e) => e.currentTarget.select()}
                          rows={2}
                          className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono text-[10px] text-slate-700 dark:text-zinc-300"
                        />
                      )}

                      {onImportSyncBundle && (
                        <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-700/60">
                          <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                            {lang === 'vi' ? 'Nhập từ máy kia (Dán ZNXSYNC1:... hoặc chọn file):' : 'Import from other device:'}
                          </label>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={bundleTokenInput}
                              onChange={(e) => setBundleTokenInput(e.target.value)}
                              placeholder="ZNXSYNC1:..."
                              className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-slate-800 dark:text-white"
                            />
                            <button
                              type="button"
                              disabled={!bundleTokenInput.trim() || isLoading}
                              onClick={async () => {
                                setIsLoading(true);
                                setErrorMsg(null);
                                try {
                                  const res = await onImportSyncBundle(bundleTokenInput);
                                  setBundleTokenInput('');
                                  playSuccessSound();
                                  setSuccessMsg(
                                    lang === 'vi'
                                      ? `Đã gộp đồng bộ (${res.eventsCount} lịch, ${res.tasksCount} việc, ${res.workoutsCount} buổi tập)!`
                                      : `Merged ${res.eventsCount} events, ${res.tasksCount} tasks, ${res.workoutsCount} workouts!`
                                  );
                                } catch (err: any) {
                                  setErrorMsg(err?.message || 'Mã đồng bộ không hợp lệ.');
                                } finally {
                                  setIsLoading(false);
                                }
                              }}
                              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer shrink-0"
                            >
                              {lang === 'vi' ? 'Gộp' : 'Merge'}
                            </button>
                          </div>
                          <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer">
                            <Upload className="w-3.5 h-3.5" />
                            <span>{lang === 'vi' ? 'Chọn file zenox-sync.json' : 'Choose zenox-sync.json'}</span>
                            <input
                              type="file"
                              accept=".json,application/json,text/plain"
                              className="hidden"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                setIsLoading(true);
                                setErrorMsg(null);
                                try {
                                  const text = await file.text();
                                  const res = await onImportSyncBundle(text);
                                  playSuccessSound();
                                  setSuccessMsg(
                                    lang === 'vi'
                                      ? `Đã nhập file đồng bộ (${res.eventsCount} lịch, ${res.tasksCount} việc, ${res.workoutsCount} buổi tập)!`
                                      : `Imported ${res.eventsCount} events, ${res.tasksCount} tasks, ${res.workoutsCount} workouts!`
                                  );
                                } catch (err: any) {
                                  setErrorMsg(err?.message || 'File đồng bộ không hợp lệ.');
                                } finally {
                                  setIsLoading(false);
                                  e.target.value = '';
                                }
                              }}
                            />
                          </label>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Non-destructive local storage recovery across UID prefixes */}
                  {onRecoverAccountBucket && (
                    <div className="p-3.5 rounded-2xl bg-sky-50/70 dark:bg-sky-950/25 border border-sky-200 dark:border-sky-800/50 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          {lang === 'vi'
                            ? 'Kiểm tra & Khôi phục dữ liệu cũ trên máy (Không xóa bản gốc)'
                            : 'Inspect & Recover Local Data (Non-Destructive)'}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            setRecoverableBuckets(onScanRecoverableBuckets ? onScanRecoverableBuckets() : [])
                          }
                          className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                        >
                          {lang === 'vi' ? 'Quét lại' : 'Rescan'}
                        </button>
                      </div>
                      {recoverableBuckets.length === 0 ? (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {lang === 'vi'
                            ? 'Không có kho dữ liệu ẩn hoặc UID khác nằm ngoài tài khoản hiện tại trên trình duyệt/máy này.'
                            : 'No stranded local namespaces found on this device.'}
                        </p>
                      ) : (
                        <div className="space-y-2 max-h-48 overflow-y-auto">
                          {recoverableBuckets.map((b) => (
                            <div
                              key={b.sourceUid}
                              className="p-2.5 rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                  {b.label}
                                </p>
                                <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                                  {b.email ? `${b.email} · ` : ''}
                                  {b.sourceUid}
                                </p>
                                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                                  {lang === 'vi'
                                    ? `${b.eventsCount} lịch · ${b.tasksCount} việc · ${b.transactionsCount} giao dịch · ${b.bodyPointsCount} InBody · ${b.workoutsCount} buổi tập`
                                    : `${b.eventsCount} events · ${b.tasksCount} tasks · ${b.transactionsCount} tx · ${b.bodyPointsCount} InBody`}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  const res = onRecoverAccountBucket(b.sourceUid);
                                  playSuccessSound();
                                  setSuccessMsg(
                                    lang === 'vi'
                                      ? `Đã gộp an toàn từ "${b.label}" (${res.addedOrUpdatedEvents} lịch, ${res.tasksCount} việc, ${res.bodyPointsCount} InBody) mà không xóa bản gốc!`
                                      : `Safely merged from "${b.label}" without deleting original!`
                                  );
                                }}
                                className="shrink-0 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer"
                              >
                                {lang === 'vi' ? 'Gộp vào' : 'Recover'}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Custom Firebase Project Config for Realtime Cloud Sync */}
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/60">
                    <button
                      type="button"
                      onClick={() => setShowFirebaseConfigPanel((v) => !v)}
                      className="w-full flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Database className="w-3.5 h-3.5 text-sky-500" />
                        <span>
                          {lang === 'vi'
                            ? `Firebase Cloud (${firebaseInfo.projectId})`
                            : `Firebase Cloud (${firebaseInfo.projectId})`}
                        </span>
                      </span>
                      {showFirebaseConfigPanel ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                    {showFirebaseConfigPanel && (
                      <div className="mt-2.5 pt-2.5 border-t border-slate-200 dark:border-slate-700/60 space-y-2">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          {lang === 'vi'
                            ? 'Dán firebaseConfig JSON từ project Firebase của bạn (giống nhau trên Web & iPhone) để đồng bộ thời gian thực.'
                            : 'Paste your Firebase project config JSON on Web & iPhone for realtime sync.'}
                        </p>
                        <textarea
                          value={customFirebaseJsonInput}
                          onChange={(e) => setCustomFirebaseJsonInput(e.target.value)}
                          placeholder='{"apiKey":"...","authDomain":"...","projectId":"...","appId":"..."}'
                          rows={3}
                          className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono text-[11px] text-slate-800 dark:text-white"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const res = saveCustomFirebaseConfig(customFirebaseJsonInput);
                              if (!res.ok) {
                                setErrorMsg(res.error || 'JSON không hợp lệ');
                                return;
                              }
                              setSuccessMsg(
                                lang === 'vi'
                                  ? `Đã lưu Firebase project "${res.projectId}". Đang tải lại...`
                                  : `Saved "${res.projectId}". Reloading...`
                              );
                              window.setTimeout(() => window.location.reload(), 800);
                            }}
                            disabled={!customFirebaseJsonInput.trim()}
                            className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                          >
                            {lang === 'vi' ? 'Lưu & Áp dụng' : 'Save & Apply'}
                          </button>
                          {firebaseInfo.isCustom && (
                            <button
                              type="button"
                              onClick={() => {
                                clearCustomFirebaseConfig();
                                window.location.reload();
                              }}
                              className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-200 text-[11px] font-medium cursor-pointer"
                            >
                              {lang === 'vi' ? 'Khôi phục mặc định' : 'Reset Default'}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* User state: Not logged in */
            <div className="space-y-4">
              {/* Main One-Click Google Login Button */}
              <button
                type="button"
                onClick={() => handleDirectGoogleLogin()}
                disabled={isLoading}
                className="w-full flex items-center justify-center gap-3 py-3.5 px-6 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-white font-bold text-sm rounded-2xl border-2 border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 shadow-md transition-all cursor-pointer disabled:opacity-50 group"
              >
                {isLoading ? (
                  <RefreshCw className="w-5 h-5 text-blue-600 animate-spin" />
                ) : (
                  <svg className="w-5 h-5" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                )}
                <span>
                  {isLoading
                    ? lang === 'vi'
                      ? 'Đang kết nối Google...'
                      : 'Connecting Google...'
                    : lang === 'vi'
                    ? 'Đăng nhập bằng tài khoản Google'
                    : 'Sign in with Google'}
                </span>
              </button>

              {/* Explanatory Origin Mismatch / 401 Invalid Client Card */}
              {isOriginMismatch && (
                <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-2xl text-xs space-y-2.5">
                  <div className="flex items-center gap-2 font-bold text-amber-800 dark:text-amber-300">
                    <ShieldCheck className="w-4 h-4 text-amber-600" />
                    <span>
                      {lang === 'vi'
                        ? 'Cách khắc phục trong tab Clients – Google Auth Platform bạn đang mở:'
                        : 'How to fix in your open Google Auth Platform tab:'}
                    </span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-amber-800 dark:text-amber-300 pl-1 leading-relaxed">
                    <li>
                      {lang === 'vi' ? (
                        <>
                          Trong tab <b>Clients – Google Auth Platform</b>, bấm vào tên <b>OAuth 2.0 Client ID</b> của bạn.
                        </>
                      ) : (
                        'In your Google Auth Platform tab, click on your OAuth 2.0 Client ID.'
                      )}
                    </li>
                    <li>
                      {lang === 'vi' ? (
                        <>
                          Kéo đến <b>Authorized JavaScript origins</b>, bấm <b>+ ADD URI</b> và dán:
                          <div className="mt-1 flex items-center justify-between p-2 bg-amber-100 dark:bg-amber-900/60 rounded-xl font-mono text-[11px] text-amber-900 dark:text-amber-100 font-bold border border-amber-300 dark:border-amber-700">
                            <span>{currentDomain}</span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(currentDomain);
                                notifySuccess(
                                  lang === 'vi' ? 'Đã sao chép URI' : 'URI copied',
                                  currentDomain
                                );
                              }}
                              className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg transition-colors cursor-pointer text-[10px]"
                            >
                              {lang === 'vi' ? 'Sao chép URI' : 'Copy URI'}
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          Add <code className="px-1 py-0.5 bg-amber-100 font-mono">{currentDomain}</code> to <b>Authorized JavaScript origins</b>
                        </>
                      )}
                    </li>
                    <li>
                      {lang === 'vi'
                        ? 'Bấm Lưu (SAVE). Sau đó copy Client ID của bạn dán vào ô bên dưới:'
                        : 'Click Save, copy your Client ID and paste below:'}
                    </li>
                  </ol>
                </div>
              )}

              {/* Client ID / Token Input Section */}
              <div className="space-y-3 p-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700/60 animate-in fade-in duration-200">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span>{lang === 'vi' ? 'Google OAuth Client ID của bạn:' : 'Your Google OAuth Client ID:'}</span>
                    {customClientId && (
                      <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-normal">
                        ✓ {lang === 'vi' ? 'Đã lưu' : 'Saved'}
                      </span>
                    )}
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customClientId}
                      onChange={(e) => setCustomClientId(e.target.value)}
                      placeholder="...apps.googleusercontent.com"
                      className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 font-mono text-slate-800 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => handleDirectGoogleLogin(customClientId)}
                      disabled={!customClientId.trim() || isLoading}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition-all disabled:opacity-50 cursor-pointer shadow-xs"
                    >
                      {lang === 'vi' ? 'Lưu & Đăng nhập' : 'Save & Login'}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {lang === 'vi'
                      ? `Dán Client ID từ tab Google Cloud đã thêm domain ${currentDomain} để đăng nhập ngay.`
                      : `Paste your Client ID with ${currentDomain} whitelisted to login.`}
                  </p>
                </div>

                {/* Collapsible OAuth Playground token input */}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setShowAdvanced(!showAdvanced)}
                    className="w-full flex items-center justify-between py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-300 transition-colors cursor-pointer"
                  >
                    <span>
                      {lang === 'vi'
                        ? 'Hoặc đăng nhập tức thì bằng Access Token (Google OAuth Playground)'
                        : 'Or login instantly with Access Token'}
                    </span>
                    {showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  {showAdvanced && (
                    <div className="mt-2 space-y-2 pt-2 animate-in fade-in duration-150">
                      <div className="flex gap-2">
                        <input
                          type="password"
                          value={manualToken}
                          onChange={(e) => setManualToken(e.target.value)}
                          placeholder="ya29.a0AfH6S..."
                          className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 font-mono text-slate-800 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={handleManualTokenLogin}
                          disabled={!manualToken.trim() || isLoading}
                          className="px-4 py-2 bg-slate-700 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition-all disabled:opacity-50 cursor-pointer"
                        >
                          {lang === 'vi' ? 'Xác thực' : 'Verify'}
                        </button>
                      </div>
                      <a
                        href="https://developers.google.com/oauthplayground"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-blue-500 hover:underline"
                      >
                        <span>{lang === 'vi' ? 'Mở Google OAuth Playground để lấy token' : 'Open OAuth Playground to get token'}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
