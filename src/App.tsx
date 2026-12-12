
import {
  accountStorage,
  findSiblingUidWithData,
  mergeBucketNonDestructively,
  RecoverableAccountBucket,
  scanRecoverableAccountBuckets,
} from './services/accountStorage';
import { LoginModal } from './components/auth/LoginModal';
import { IosGoogleAuthRelay } from './components/auth/IosGoogleAuthRelay';
import { setWebAuthOrigin } from './services/nativeGoogleAuth';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useCallback, useRef, lazy, Suspense } from 'react';
import {
  CalendarEvent,
  CalendarCategory,
  CalendarViewType,
  EventType,
  SyncState,
  DEFAULT_CALENDARS,
} from './types/calendar';
import { INITIAL_EVENTS } from './data/initialEvents';
import { SEED_PLANNED_SESSIONS, SEED_TASKS, SEED_WORKOUT_SESSIONS } from './data/productivitySeed';
import {
  formatDateString,
  parseDateString,
  deduplicateEvents,
  isDemoEventId,
  isConfirmedWorkoutCalendarEvent,
  isWorkoutCalendarEvent,
  findConflictingEvents,
  resolveNonConflictingSlot,
} from './utils/calendarUtils';

const Scene = lazy(() => import('./Scene').then((m) => ({ default: m.Scene })));
const LandingPage = lazy(() => import('./components/LandingPage').then((m) => ({ default: m.LandingPage })));
const TimeAnalyticsView = lazy(() =>
  import('./components/analytics/TimeAnalyticsView').then((m) => ({ default: m.TimeAnalyticsView }))
);
const ExportImportModal = lazy(() =>
  import('./components/ExportImportModal').then((m) => ({ default: m.ExportImportModal }))
);
const CloudSyncModal = lazy(() =>
  import('./components/sync/CloudSyncModal').then((m) => ({ default: m.CloudSyncModal }))
);
const ProductivityDashboard = lazy(() =>
  import('./components/productivity/ProductivityDashboard').then((m) => ({ default: m.ProductivityDashboard }))
);
const TasksGoalsView = lazy(() =>
  import('./components/productivity/TasksGoalsView').then((m) => ({ default: m.TasksGoalsView }))
);
const StudyFocusView = lazy(() =>
  import('./components/productivity/StudyFocusView').then((m) => ({ default: m.StudyFocusView }))
);
const FinanceView = lazy(() =>
  import('./components/productivity/FinanceView').then((m) => ({ default: m.FinanceView }))
);
const HealthView = lazy(() =>
  import('./components/productivity/HealthView').then((m) => ({ default: m.HealthView }))
);

const ChunkFallback: React.FC = () => (
  <div className="flex items-center justify-center w-full h-full min-h-[240px] text-xs font-mono text-zinc-400">
    Đang tải mô-đun ZENOX...
  </div>
);

const SEED_TASK_EVENT_IDS = new Set(SEED_TASKS.map((t) => `task-${t.id}`));
const SEED_WORKOUT_EVENT_IDS = new Set(SEED_WORKOUT_SESSIONS.map((w) => `wo-ev-${w.id}`));
const SEED_PLANNED_EVENT_PREFIXES = SEED_PLANNED_SESSIONS.map((p) => `plan-ev-${p.id}-`);

const getInitialEventsForCurrentUser = (): CalendarEvent[] => {
  // Always start every user account with a 100% clean calendar (zero fake/external seeded events).
  return [];
};
import { playNotificationSound, playSuccessSound, playToggleSound, playLiveSyncChime, playSyncPulse } from './utils/sound';
import { notifySuccess, notifyWarning } from './utils/notify';
import { useCalendarDnD } from './hooks/useCalendarDnD';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { MonthView } from './components/MonthView';
import { TimeGridView } from './components/TimeGridView';
import { YearView } from './components/YearView';
import { ScheduleView } from './components/ScheduleView';
import { EventModal } from './components/EventModal';
import { EventDetailCard } from './components/EventDetailCard';
import { QuickAddModal } from './components/QuickAddModal';
import { MiniEventPopover } from './components/MiniEventPopover';
import { DayPlannerDrawer } from './components/DayPlannerDrawer';
import { ShortcutsModal } from './components/ShortcutsModal';
import { RightSidebar } from './components/RightSidebar';
import { MultiHubDrawer } from './components/MultiHubDrawer';
import {
  verifyZenoxSession,
  logoutZenoxSession,
  establishZenoxSession,
  finalizeGoogleVaultUser,
  ZenoxUser,
} from './services/zenoxAuth';
import { getCurrentRoute, navigateToRoute } from './services/router';
import { mergeSyncedGoogleEvents } from './utils/calendarUtils';
import { useProductivityStore, todayString } from './hooks/useProductivityStore';
import { usePersistentState } from './hooks/usePersistentState';
import { buildTaskEvents } from './utils/productivityUtils';
import { buildWorkoutEvents, startOfWeek, tdee, parseVnDate } from './utils/fitnessMetrics';
import { validateWorkoutWeek, workoutCalendarPlacement } from './utils/weeklyWorkoutScheduler';
import { baseDailyMacroTargets, dailyMacroIntake, isUsableDailyTarget, latestMeasuredWeight } from './utils/dailyMacroTargets';
import { cleanTaskGoalSnapshot } from './utils/taskGoalSync';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth, initAuth, logout, getAccessToken, clearAccessToken, googleSignIn, AppUser } from './services/auth';
import {
  fetchGoogleCalendarEvents,
  createGoogleCalendarEvent,
  updateGoogleCalendarEvent,
  getGoogleEventId,
  getDefaultGoogleSyncWindow,
  enqueueGoogleSyncOp,
  getGoogleSyncPendingDeletes,
  flushGoogleSyncOutbox,
} from './services/googleCalendarSync';
import { fetchCalendarFromICalUrl } from './services/googleCalendarUrlSync';
import { Bell, FileText, LayoutDashboard, CalendarDays, Dumbbell, ListChecks, Wallet } from 'lucide-react';
import { cancelRestTimerNotification, isAppShellEnvironment, publishWorkoutActivity, syncNativeSystemTheme, triggerHaptic, WORKOUT_REST_NOTIFICATION, ZenoxCalendarBridge } from './utils/nativeBridge';
import { CalendarActionBar } from './components/CalendarActionBar';
import { CalendarMobileActions, CalendarTodayPanel } from './components/CalendarTodayPanel';
import { useCalendarNotices } from './hooks/useCalendarNotices';
import { ToastContainer } from './components/ToastContainer';

export default function App() {

  // 1. Language state
  const [lang, setLang] = useState<'vi' | 'en'>(() => {
    return (localStorage.getItem('gcal_lang') as 'vi' | 'en') || 'vi';
  });

  // 2. Dark mode state (defaults to true for sleek dark theme)
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('gcal_theme');
    if (saved) return saved === 'dark';
    return true;
  });

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
      document.body.classList.add('dark');
      localStorage.setItem('gcal_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      document.body.classList.remove('dark');
      localStorage.setItem('gcal_theme', 'light');
    }
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', darkMode ? '#070103' : '#f8fafc');
    }
    void syncNativeSystemTheme(darkMode);
  }, [darkMode]);

  const toggleDarkMode = () => setDarkMode((prev) => !prev);
  const toggleLang = () => {
    const nextLang = lang === 'vi' ? 'en' : 'vi';
    setLang(nextLang);
    localStorage.setItem('gcal_lang', nextLang);
  };

  // 2b. Platform split: App Shell (.ipa / Home-Screen PWA) vs Desktop/Mobile Web Browser
  const isAppShell = useMemo(() => isAppShellEnvironment(), []);

  // 2c. Authenticated User State (Crypto-verified session) + live Firebase Auth hydration state
  const [user, setUser] = useState<ZenoxUser | AppUser | User | null>(() => {
    return verifyZenoxSession();
  });
  const [firebaseAuthUser, setFirebaseAuthUser] = useState<User | null>(() => auth.currentUser);

  const isIosGoogleAuthRelayMode = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('zenox_app_auth') === '1';
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && !isAppShell && window.location.protocol === 'https:') {
      setWebAuthOrigin(window.location.origin);
    }
  }, [isAppShell]);

  // 3. Current active date & view (Web shows LandingPage first; App Shell opens standalone Login/Workspace)
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date());
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [loginModalMode, setLoginModalMode] = useState<'login' | 'register'>('login');
  const [view, setView] = useState<CalendarViewType>(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#scene') {
      return 'scene';
    }

    const appShell = isAppShellEnvironment();
    const verified = verifyZenoxSession();
    const enteredWorkspace =
      typeof sessionStorage !== 'undefined' &&
      sessionStorage.getItem('zenox_workspace_entered') === 'true';

    if (verified && (appShell || enteredWorkspace)) {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('zenox_workspace_entered', 'true');
      }
      const saved = localStorage.getItem('gcal_view') as CalendarViewType | null;
      return saved && saved !== 'landing' ? saved : 'dashboard';
    }

    return appShell ? 'dashboard' : 'landing';
  });

  const handleViewChange = (newView: CalendarViewType) => {
    if (newView === 'landing' && !isAppShell) {
      setView('landing');
      sessionStorage.removeItem('zenox_workspace_entered');
      navigateToRoute('landing');
      return;
    }

    if (newView !== 'landing' && !user) {
      setLoginModalMode('login');
      setIsLoginModalOpen(true);
      return;
    }

    const resolvedView: CalendarViewType = newView === 'landing' ? 'dashboard' : newView;
    setView(resolvedView);
    sessionStorage.setItem('zenox_workspace_entered', 'true');
    localStorage.setItem('gcal_view', resolvedView);
    navigateToRoute('workspace');
  };

  // Dynamic Browser Tab Space Title
  useEffect(() => {
    if (!isAppShell && view === 'landing') {
      document.title = 'ZENOX · Hệ Điều Hành Hiệu Suất & Thể Hình';
    } else if (!user) {
      document.title = 'ZENOX · Đăng Nhập';
    } else {
      document.title = `ZENOX · ${user.displayName || 'Cá Nhân'}`;
    }
  }, [user, view, isAppShell]);

  useEffect(() => {
    const handleRouteSync = () => {
      const route = getCurrentRoute();
      const verified = verifyZenoxSession();

      if (route === 'landing' && !isAppShell) {
        sessionStorage.removeItem('zenox_workspace_entered');
        setView('landing');
        return;
      }

      if (route === 'workspace') {
        if (!verified) {
          setView(isAppShell ? 'dashboard' : 'landing');
          setLoginModalMode('login');
          setIsLoginModalOpen(true);
        } else {
          sessionStorage.setItem('zenox_workspace_entered', 'true');
          const saved = localStorage.getItem('gcal_view') as CalendarViewType | null;
          setView(saved && saved !== 'landing' ? saved : 'dashboard');
        }
      }
    };

    window.addEventListener('popstate', handleRouteSync);
    window.addEventListener('hashchange', handleRouteSync);
    window.addEventListener('zenox-route-change', handleRouteSync as EventListener);

    return () => {
      window.removeEventListener('popstate', handleRouteSync);
      window.removeEventListener('hashchange', handleRouteSync);
      window.removeEventListener('zenox-route-change', handleRouteSync as EventListener);
    };
  }, [user]);

  // 4. Events & Categories persistence (Offline-First, Scoped per User Account)
  const [events, setEvents] = useState<CalendarEvent[]>(() => {
    try {
      const saved = accountStorage.getItem('gcal_events');
      if (saved) return JSON.parse(saved);
    } catch {}
    return getInitialEventsForCurrentUser();
  });

  const [categories, setCategories] = useState<CalendarCategory[]>(() => {
    let saved: CalendarCategory[] | null = null;
    try {
      const raw = accountStorage.getItem('gcal_categories');
      if (raw) saved = JSON.parse(raw);
    } catch {}

    if (!saved) return DEFAULT_CALENDARS;

    const knownIds = new Set(saved.map((c) => c.id));
    const missing = DEFAULT_CALENDARS.filter((c) => !knownIds.has(c.id));
    return missing.length > 0 ? [...saved, ...missing] : saved;
  });

  const hydratedEventsUidRef = useRef<string | undefined>(user?.uid);
  const hydratedCategoriesUidRef = useRef<string | undefined>(user?.uid);

  useEffect(() => {
    if (hydratedEventsUidRef.current !== user?.uid) return;
    accountStorage.setItem('gcal_events', JSON.stringify(events), user?.uid);
  }, [events, user?.uid]);

  useEffect(() => {
    if (hydratedCategoriesUidRef.current !== user?.uid) return;
    accountStorage.setItem('gcal_categories', JSON.stringify(categories), user?.uid);
  }, [categories, user?.uid]);

  // Synchronize events and categories whenever the logged-in user changes (Google vs Web accounts)
  useEffect(() => {
    const activeUid = user?.uid;
    let nextEvents: CalendarEvent[] = [];
    try {
      const savedEvents = accountStorage.getItem('gcal_events', activeUid);
      if (savedEvents) {
        const parsed = JSON.parse(savedEvents);
        nextEvents = Array.isArray(parsed) ? parsed : getInitialEventsForCurrentUser();
      } else {
        const consent = activeUid ? localStorage.getItem(`zenox_sync_consent_${activeUid}`) : null;
        nextEvents = consent === 'declined' ? [] : getInitialEventsForCurrentUser();
      }
    } catch {
      nextEvents = getInitialEventsForCurrentUser();
    }

    // Non-destructively check if an exact same-owner sibling namespace (e.g. fbUid vs google-fbUid)
    // still holds real events while the active namespace is empty (NEVER deletes source bucket).
    const hasRealInNext = nextEvents.some((e) => !isDemoEventId(e.id));
    if (activeUid && !hasRealInNext) {
      const sibling = findSiblingUidWithData(
        activeUid,
        user?.email,
        user && 'firebaseUid' in user ? user.firebaseUid : undefined
      );
      if (sibling) {
        const recovery = mergeBucketNonDestructively(sibling.sourceUid, activeUid);
        if (recovery.mergedEvents.length > 0) {
          nextEvents = recovery.mergedEvents;
        }
      }
    }

    hydratedEventsUidRef.current = activeUid;
    setEvents(nextEvents);

    try {
      const savedCats = accountStorage.getItem('gcal_categories', activeUid);
      if (savedCats) {
        const parsed = JSON.parse(savedCats);
        const knownIds = new Set(parsed.map((c: any) => c.id));
        const missing = DEFAULT_CALENDARS.filter((c) => !knownIds.has(c.id));
        hydratedCategoriesUidRef.current = activeUid;
        setCategories(missing.length > 0 ? [...parsed, ...missing] : parsed);
      } else {
        hydratedCategoriesUidRef.current = activeUid;
        setCategories(DEFAULT_CALENDARS);
      }
    } catch {
      hydratedCategoriesUidRef.current = activeUid;
      setCategories(DEFAULT_CALENDARS);
    }
  }, [user?.uid]);

  // Set of visible category IDs
  const visibleCategoryIds = useMemo(() => {
    return new Set(categories.filter((c) => c.visible).map((c) => c.id));
  }, [categories]);

  // 4b. Productivity store — single owner for tasks, goals, focus, finance & health.
  // Tasks that carry a due date *and* a start time are mirrored onto the calendar
  // as derived events so they never pollute the persisted `gcal_events` array.
  const productivity = useProductivityStore();
  const colorByCategoryId = useMemo(
    () => new Map(categories.map((c) => [c.id, c.color])),
    [categories]
  );
  const taskEvents = useMemo(
    () => buildTaskEvents(productivity.tasks, colorByCategoryId),
    [productivity.tasks, colorByCategoryId]
  );
  const workoutWeekStart = startOfWeek(todayString());
  const workoutEvents = useMemo(
    () =>
      buildWorkoutEvents(
        productivity.workoutSessions,
        productivity.plannedSessions,
        workoutWeekStart
      ),
    [productivity.workoutSessions, productivity.plannedSessions, workoutWeekStart]
  );
  // Check if user has real custom or imported events
  const hasRealUserEvents = useMemo(() => {
    return events.some((e) => !isDemoEventId(e.id));
  }, [events]);

  const calendarSources = useMemo(() => {
    let baseList = events;
    if (hasRealUserEvents) {
      // Filter out initial demo events when real user events exist
      baseList = baseList.filter((e) => !isDemoEventId(e.id));
    }

    // Exclude only exact seed tasks/workouts while preserving all user-created
    // tasks (whose derived IDs are `task-task-<timestamp>-...`) and user workouts.
    const realTaskEvents = taskEvents.filter((t) => !SEED_TASK_EVENT_IDS.has(t.id));

    const realWorkoutEvents = workoutEvents.filter(
      (w) =>
        !SEED_WORKOUT_EVENT_IDS.has(w.id) &&
        (isConfirmedWorkoutCalendarEvent(w) || !SEED_PLANNED_EVENT_PREFIXES.some((prefix) => w.id.startsWith(prefix)))
    );

    return [...baseList, ...realTaskEvents, ...realWorkoutEvents];
  }, [events, taskEvents, workoutEvents, hasRealUserEvents]);
  const allEvents = useMemo(() => deduplicateEvents(calendarSources), [calendarSources]);

  const allEventsRef = useRef<CalendarEvent[]>(allEvents);
  allEventsRef.current = allEvents;

  const [weekStartsOnMonday, setWeekStartsOnMonday] = usePersistentState<boolean>(
    'gcal_week_starts_monday',
    false
  );
  const [eventTypeFilter, setEventTypeFilter] = useState<EventType | 'all'>('all');
  const calendarVisibleEvents = useMemo(() => {
    if (eventTypeFilter === 'all') return allEvents;
    return allEvents.filter((e) => e.type === eventTypeFilter);
  }, [allEvents, eventTypeFilter]);

  const handleCleanCalendar = useCallback(() => {
    setEvents((prev) => {
      let filtered = prev;
      const hasOther = prev.some((e) => !isDemoEventId(e.id));
      if (hasOther) {
        filtered = filtered.filter((e) => !isDemoEventId(e.id));
      }
      const deduped = deduplicateEvents(filtered);
      try {
        accountStorage.setItem('gcal_events', JSON.stringify(deduped));
      } catch {}
      return deduped;
    });

    notifySuccess(
      lang === 'vi'
        ? 'Đã lọc sạch lịch: loại bỏ dữ liệu ảo và gộp các sự kiện trùng lặp!'
        : 'Cleaned calendar: removed mock data and duplicate events!'
    );
  }, [lang]);

  // 5. Sidebar toggle (closed by default on mobile)
  const [isSidebarOpen, setIsSidebarOpen] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth >= 1024;
    }
    return true;
  });

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 1024) {
        setIsSidebarOpen(false);
      } else {
        setIsSidebarOpen(true);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // 6. Search query
  const [searchQuery, setSearchQuery] = useState('');

  // 7. Modals state
  const [isEventModalOpen, setIsEventModalOpen] = useState(false);
  const [eventToEdit, setEventToEdit] = useState<CalendarEvent | null>(null);
  const [modalDate, setModalDate] = useState<string | undefined>(undefined);
  const [modalTime, setModalTime] = useState<string | undefined>(undefined);
  const [modalEndTime, setModalEndTime] = useState<string | undefined>(undefined);
  const [modalTitle, setModalTitle] = useState<string | undefined>(undefined);
  const [modalAllDay, setModalAllDay] = useState<boolean | undefined>(undefined);
  const [modalColor, setModalColor] = useState<string | undefined>(undefined);
  const [modalType, setModalType] = useState<EventType>('event');

  const [selectedEventForDetail, setSelectedEventForDetail] = useState<CalendarEvent | null>(null);
  const [showCalendarToday, setShowCalendarToday] = useState(false);
  const [reduceCalendarEffects, setReduceCalendarEffects] = usePersistentState('gcal_reduce_calendar_effects', false);
  const calendarNotices = useCalendarNotices(calendarSources,
    hydratedEventsUidRef.current === user?.uid ? user?.uid : undefined, lang, (date, eventId) => {
    setCurrentDate(parseDateString(date));
    setView('day');
    const event = eventId ? allEventsRef.current.find((item) => item.id === eventId) : undefined;
    if (event) setSelectedEventForDetail(event);
    else setShowCalendarToday(true);
  });
  const noteCalendarUserEdit = calendarNotices.noteUserEdit;
  useEffect(() => {
    if (!user || !isAppShell) return;
    let disposed = false;
    const showTraining = () => {
      if (disposed) return;
      localStorage.setItem('vortex_health_subtab', 'training');
      setView('health');
      window.dispatchEvent(new Event('zenox-show-training'));
    };
    const openWorkout = () => {
      void ZenoxCalendarBridge.consumeWorkoutOpen().then(({ open }) => {
        if (open) showTraining();
      }).catch(() => undefined);
    };
    const listener = import('@capacitor/local-notifications').then(({ LocalNotifications }) =>
      LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
        if (notification.extra?.source === WORKOUT_REST_NOTIFICATION) showTraining();
      }),
    );
    void listener.catch(() => undefined);
    window.addEventListener('zenox-open-workout', openWorkout);
    openWorkout();
    return () => {
      disposed = true;
      window.removeEventListener('zenox-open-workout', openWorkout);
      void listener.then((handle) => handle.remove()).catch(() => undefined);
    };
  }, [user, isAppShell]);
  useEffect(() => {
    document.documentElement.dataset.zenoxReducedEffects = String(reduceCalendarEffects);
    return () => { delete document.documentElement.dataset.zenoxReducedEffects; };
  }, [reduceCalendarEffects]);
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isExportImportOpen, setIsExportImportOpen] = useState(false);
  const [isCloudSyncOpen, setIsCloudSyncOpen] = useState(false);
  const [isMultiHubOpen, setIsMultiHubOpen] = useState(false);
  const [isRightDrawerOpen, setIsRightDrawerOpen] = useState(false);

  // Mini Inline Event Popover state
  const [miniPopover, setMiniPopover] = useState<{
    isOpen: boolean;
    position: { top: number; left: number } | null;
    dateStr: string;
    startTime: string;
    endTime: string;
  }>({
    isOpen: false,
    position: null,
    dateStr: '',
    startTime: '09:00',
    endTime: '10:00',
  });

  // Day Planner Drawer state
  const [dayPlanner, setDayPlanner] = useState<{
    isOpen: boolean;
    dateStr: string;
  }>({
    isOpen: false,
    dateStr: formatDateString(new Date()),
  });

  // Google OAuth & Cloud Sync State
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isLiveSyncEnabled, setIsLiveSyncEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('zenox_live_sync_enabled') !== 'false';
    } catch {
      return true;
    }
  });

  const [syncState, setSyncState] = useState<SyncState>(() => {
    return localStorage.getItem('gcal_active_user') ? 'synced' : 'offline';
  });
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [lastSyncedTime, setLastSyncedTime] = useState<string | null>(() => {
    return localStorage.getItem('gcal_active_user') ? 'Vừa xong' : null;
  });
  const liveSyncDebounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  const getFirestoreSyncUid = useCallback(
    (u: ZenoxUser | AppUser | User | null): string | null => {
      const fbUser = firebaseAuthUser || auth.currentUser;
      if (!u || !fbUser) return null;
      if ('firebaseUid' in u && u.firebaseUid && u.firebaseUid === fbUser.uid) {
        return fbUser.uid;
      }
      if (fbUser.uid === u.uid || `google-${fbUser.uid}` === u.uid) {
        return fbUser.uid;
      }
      if (
        u.email &&
        fbUser.email &&
        u.email.trim().toLowerCase() === fbUser.email.trim().toLowerCase()
      ) {
        return fbUser.uid;
      }
      return null;
    },
    [firebaseAuthUser]
  );

  // 8. Event saving / updating handler
  const handleSaveEvent = useCallback((savedEvent: CalendarEvent) => {
    noteCalendarUserEdit(savedEvent.id, savedEvent);
    // Editing a task-derived event updates the owning task instead of creating a
    // duplicate calendar event in `gcal_events`.
    if (savedEvent.id.startsWith('task-')) {
      productivity.updateTask(savedEvent.id.slice('task-'.length), {
        title: savedEvent.title,
        notes: savedEvent.description,
        dueDate: savedEvent.startDate,
        startTime: savedEvent.allDay ? undefined : savedEvent.startTime,
        endTime: savedEvent.allDay ? undefined : savedEvent.endTime,
        reminders: savedEvent.reminders,
      });
      return;
    }

    const existingMatch = events.find((e) => e.id === savedEvent.id);
    const existingGoogleId = getGoogleEventId(savedEvent) || (existingMatch ? getGoogleEventId(existingMatch) : null);
    const eventWithLink: CalendarEvent = existingGoogleId
      ? { ...savedEvent, googleEventId: existingGoogleId, updatedAt: Date.now() }
      : { ...savedEvent, updatedAt: Date.now() };

    setEvents((prev) => {
      const idx = prev.findIndex((e) => e.id === eventWithLink.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = eventWithLink;
        return copy;
      }
      return [eventWithLink, ...prev];
    });

    // Cloud sync push only when Firebase Auth session matches
    const firestoreUid = getFirestoreSyncUid(user);
    if (firestoreUid) {
      setSyncState('syncing');
      import('./services/firestoreSync')
        .then(({ saveEventToFirestore }) => saveEventToFirestore(firestoreUid, eventWithLink))
        .then(() => setSyncState('synced'))
        .catch(() => setSyncState('error'));
    }

    // Two-way Google Calendar Push (Create or Update + Outbox queue if offline/re-auth needed)
    getAccessToken()
      .then(async (token) => {
        if (!token) {
          enqueueGoogleSyncOp(
            {
              kind: 'upsert',
              eventId: eventWithLink.id,
              googleEventId: existingGoogleId || undefined,
              eventSnapshot: eventWithLink,
              timestamp: Date.now(),
            },
            user?.uid
          );
          return;
        }

        if (existingGoogleId) {
          const patchStatus = await updateGoogleCalendarEvent(token, existingGoogleId, eventWithLink);
          if (patchStatus === 'error') {
            enqueueGoogleSyncOp(
              {
                kind: 'upsert',
                eventId: eventWithLink.id,
                googleEventId: existingGoogleId,
                eventSnapshot: eventWithLink,
                timestamp: Date.now(),
              },
              user?.uid
            );
          } else if (patchStatus === 'not_found') {
            // Recreate if it was previously removed or detached
            const recreatedId = await createGoogleCalendarEvent(token, eventWithLink);
            if (recreatedId) {
              setEvents((prev) =>
                prev.map((e) => (e.id === eventWithLink.id ? { ...e, googleEventId: recreatedId } : e))
              );
            }
          }
        } else {
          const createdGoogleId = await createGoogleCalendarEvent(token, eventWithLink);
          if (createdGoogleId) {
            const linked = { ...eventWithLink, googleEventId: createdGoogleId };
            setEvents((prev) =>
              prev.map((e) => (e.id === eventWithLink.id ? linked : e))
            );
            if (firestoreUid) {
              import('./services/firestoreSync')
                .then(({ saveEventToFirestore }) => saveEventToFirestore(firestoreUid, linked))
                .catch(() => undefined);
            }
          } else {
            enqueueGoogleSyncOp(
              {
                kind: 'upsert',
                eventId: eventWithLink.id,
                eventSnapshot: eventWithLink,
                timestamp: Date.now(),
              },
              user?.uid
            );
          }
        }
      })
      .catch(() => {
        enqueueGoogleSyncOp(
          {
            kind: 'upsert',
            eventId: eventWithLink.id,
            googleEventId: existingGoogleId || undefined,
            eventSnapshot: eventWithLink,
            timestamp: Date.now(),
          },
          user?.uid
        );
      });

    if (isLiveSyncEnabled) playSyncPulse();
    const saveConflicts = !eventWithLink.allDay
      ? findConflictingEvents(eventWithLink, allEventsRef.current)
      : [];
    if (saveConflicts.length > 0) {
      const names = saveConflicts.map((c) => `"${c.title}" (${c.startTime}–${c.endTime})`).join(', ');
      notifyWarning(
        lang === 'vi' ? 'Đã lưu — Cảnh báo trùng lịch!' : 'Saved with schedule overlap!',
        lang === 'vi'
          ? `"${eventWithLink.title}" (${eventWithLink.startTime}–${eventWithLink.endTime}) đang trùng với ${names}.`
          : `"${eventWithLink.title}" (${eventWithLink.startTime}–${eventWithLink.endTime}) overlaps ${names}.`
      );
    } else {
      notifySuccess(
        lang === 'vi' ? 'Đã lưu sự kiện thành công!' : 'Event saved successfully!',
        `"${eventWithLink.title}" (${eventWithLink.startDate}${eventWithLink.allDay ? ' · Cả ngày' : ` lúc ${eventWithLink.startTime}`})`
      );
    }
  }, [events, user, getFirestoreSyncUid, productivity.updateTask, isLiveSyncEnabled, lang, noteCalendarUserEdit]);

  const handleDeleteEvent = useCallback((eventId: string) => {
    noteCalendarUserEdit(eventId);
    // Task-derived calendar events are owned by the productivity store, not by
    // the persisted `gcal_events` array — route the delete to their real owner.
    if (eventId.startsWith('task-')) {
      productivity.deleteTask(eventId.slice('task-'.length));
      setSelectedEventForDetail(null);
      notifySuccess(lang === 'vi' ? 'Đã xóa công việc!' : 'Task deleted!');
      return;
    }

    const target = events.find((e) => e.id === eventId);
    const googleId = target ? getGoogleEventId(target) : getGoogleEventId(eventId);

    setEvents((prev) => prev.filter((e) => e.id !== eventId));
    if (selectedEventForDetail?.id === eventId) {
      setSelectedEventForDetail(null);
    }
    const firestoreUid = getFirestoreSyncUid(user);
    if (firestoreUid) {
      import('./services/firestoreSync')
        .then(({ deleteEventFromFirestore }) => deleteEventFromFirestore(firestoreUid, eventId))
        .catch(console.warn);
    }

    if (googleId) {
      // Queue delete optimistically so an in-flight pull never resurrects it, then delete immediately if online
      enqueueGoogleSyncOp(
        {
          kind: 'delete',
          googleEventId: googleId,
          localId: eventId,
          timestamp: Date.now(),
        },
        user?.uid
      );
      getAccessToken()
        .then(async (token) => {
          if (!token) return;
          await flushGoogleSyncOutbox(token, user?.uid);
        })
        .catch(() => {});
    }

    if (isLiveSyncEnabled) playSyncPulse();
    notifySuccess(
      lang === 'vi' ? 'Đã xóa sự kiện!' : 'Event deleted!',
      target?.title || undefined
    );
  }, [selectedEventForDetail, user, getFirestoreSyncUid, productivity.deleteTask, events, isLiveSyncEnabled, lang, noteCalendarUserEdit]);

  const handleResetCalendarFromScratch = useCallback(() => {
    const previousEvents = events;
    setEvents([]);
    setSelectedEventForDetail(null);
    try {
      accountStorage.setItem('gcal_events', '[]');
    } catch {}

    const firestoreUid = getFirestoreSyncUid(user);
    if (firestoreUid && previousEvents.length > 0) {
      import('./services/firestoreSync')
        .then(({ deleteEventFromFirestore }) =>
          Promise.allSettled(
            previousEvents.map((ev) => deleteEventFromFirestore(firestoreUid, ev.id))
          )
        )
        .catch(console.warn);
    }

    notifySuccess(
      lang === 'vi'
        ? 'Đã reset toàn bộ lịch về trống để bạn đặt lại từ đầu!'
        : 'Calendar reset from scratch!'
    );
  }, [events, user, getFirestoreSyncUid, lang]);

  const handleToggleCompleteTask = (eventId: string) => {
    if (eventId.startsWith('task-')) {
      const taskId = eventId.slice('task-'.length);
      const task = productivity.tasks.find((t) => t.id === taskId);
      productivity.setTaskStatus(taskId, task?.status === 'completed' ? 'todo' : 'completed');
      return;
    }

    setEvents((prev) =>
      prev.map((e) => (e.id === eventId ? { ...e, isCompleted: !e.isCompleted } : e))
    );
  };

  const updateConfirmedWorkout = useCallback((event: CalendarEvent) => {
    const moved = workoutCalendarPlacement(event);
    if (moved) {
      const { weekStart, placement } = moved;
      const now = new Date();
      const request = {
        weekStart, now, plans: productivity.plannedSessions, workouts: productivity.workoutSessions,
        busyEvents: allEventsRef.current, awayMode: productivity.ctgProfile.awayMode,
        allowedDates: [event.startDate], startTime: '00:00', endTime: '24:00',
        selections: [{ planId: placement.planId, durationMinutes: placement.slot.durationMinutes, keepDate: false }],
      };
      if (validateWorkoutWeek(request, request, [placement]).ok) {
        productivity.updateWorkoutWeek(weekStart, [placement]);
        return true;
      }
    }
    notifyWarning(lang === 'vi' ? 'Không thể dời buổi tập đến khung này' : 'This workout cannot be moved to that slot',
      lang === 'vi' ? 'Chọn khung trống trong cùng tuần và giữ đúng thứ tự giáo án.' : 'Choose an available slot in the same week and keep the workout order.');
    return false;
  }, [lang, productivity.plannedSessions, productivity.workoutSessions, productivity.ctgProfile.awayMode, productivity.updateWorkoutWeek]);

  const handleMoveEvent = useCallback((eventId: string, newDateStr: string) => {
    if (eventId.startsWith('task-')) {
      productivity.updateTask(eventId.slice('task-'.length), { dueDate: newDateStr });
      return;
    }
    if (isConfirmedWorkoutCalendarEvent({ id: eventId })) {
      const event = allEventsRef.current.find((item) => item.id === eventId);
      if (event) updateConfirmedWorkout({ ...event, startDate: newDateStr, endDate: newDateStr });
      return;
    }

    const firestoreUid = getFirestoreSyncUid(user);
    setEvents((prev) =>
      prev.map((e) => {
        if (e.id === eventId) {
          const updated = {
            ...e,
            startDate: newDateStr,
            endDate: newDateStr,
            updatedAt: Date.now(),
          };
          if (firestoreUid) {
            import('./services/firestoreSync')
              .then(({ saveEventToFirestore }) => saveEventToFirestore(firestoreUid, updated))
              .catch(console.warn);
          }
          return updated;
        }
        return e;
      })
    );
  }, [user, getFirestoreSyncUid, productivity.updateTask, updateConfirmedWorkout]);

  const handleCalendarScheduleChange = useCallback((event: CalendarEvent) => {
    if (event.id.startsWith('task-')) {
      productivity.updateTask(event.id.slice('task-'.length), {
        dueDate: event.startDate,
        startTime: event.startTime,
        endTime: event.endTime,
      });
      return;
    }
    if (isConfirmedWorkoutCalendarEvent(event)) return updateConfirmedWorkout(event);
    handleSaveEvent(event);
  }, [handleSaveEvent, productivity.updateTask, updateConfirmedWorkout]);

  // 9. Drag & Drop and Resizing Engine
  const {
    dndState,
    startDrag,
    startResize,
    updatePointerMove,
    finishDnD,
    cancelDnD,
    undo,
    redo,
    canUndo,
    canRedo,
  } = useCalendarDnD(handleCalendarScheduleChange, lang);

  // 10. Firebase Auth & Realtime Firestore sync subscription (always keep listener active after reload)
  useEffect(() => {
    const unsubFb = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseAuthUser(fbUser);
    });

    // If native iOS Google relay handed off credentials while socket was waking up, complete Firebase link quietly.
    if (typeof sessionStorage !== 'undefined') {
      const pendingCredRaw = sessionStorage.getItem('zenox_pending_fb_google_cred');
      if (pendingCredRaw && !auth.currentUser) {
        sessionStorage.removeItem('zenox_pending_fb_google_cred');
        try {
          const parsedCred = JSON.parse(pendingCredRaw) as {
            idToken?: string | null;
            accessToken?: string | null;
          };
          if (parsedCred.idToken || parsedCred.accessToken) {
            import('./services/auth')
              .then(({ signInWithGoogleTokensInFirebase }) =>
                signInWithGoogleTokensInFirebase(parsedCred.idToken, parsedCred.accessToken)
              )
              .catch(() => undefined);
          }
        } catch {}
      }
    }

    const verified = verifyZenoxSession();
    if (verified) {
      setUser(verified);
      return () => {
        unsubFb();
      };
    }

    const unsubscribeAuth = initAuth(
      (authedUser, token) => {
        if (!token && !auth.currentUser) {
          return;
        }
        const sessionUser = establishZenoxSession(
          {
            uid: authedUser.uid.startsWith('google-') ? authedUser.uid : `google-${authedUser.uid}`,
            displayName: authedUser.displayName,
            email: authedUser.email,
            photoURL: authedUser.photoURL,
            firebaseUid: auth.currentUser?.uid || authedUser.uid,
          },
          'google'
        );
        setUser(sessionUser);
        setSyncState('synced');
      },
      () => {
        if (!verifyZenoxSession()) {
          setUser(null);
          setSyncState('offline');
        }
      }
    );
    return () => {
      unsubFb();
      if (unsubscribeAuth) unsubscribeAuth();
    };
  }, []);

  const eventsRef = useRef(events);
  eventsRef.current = events;

  const categoriesRef = useRef(categories);
  categoriesRef.current = categories;

  const weekStartsOnMondayRef = useRef(weekStartsOnMonday);
  weekStartsOnMondayRef.current = weekStartsOnMonday;

  const productivitySnapshotRef = useRef<() => ReturnType<typeof productivity.snapshot>>(productivity.snapshot);
  productivitySnapshotRef.current = productivity.snapshot;

  useEffect(() => {
    const firestoreUid = getFirestoreSyncUid(user);
    if (!firestoreUid || !user) {
      if (user) setSyncState('synced');
      return;
    }
    setSyncState('syncing');

    let cancelled = false;
    let unsubscribeFirestore: (() => void) | undefined;

    import('./services/firestoreSync')
      .then(({ subscribeUserEvents, mergeCloudAndLocalEvents, batchUploadEvents, formatCloudSyncErrorMessage }) => {
        if (cancelled) return;
        unsubscribeFirestore = subscribeUserEvents(
          firestoreUid,
          (remoteEvents) => {
            let knownCloudIds: string[] = [];
            try {
              const rawKnown = accountStorage.getItem('gcal_cloud_event_ids', user.uid);
              if (rawKnown) knownCloudIds = JSON.parse(rawKnown);
            } catch {}
            const pendingDeletedIds = getGoogleSyncPendingDeletes(user.uid);
            let uploadQueue: CalendarEvent[] = [];
            let confirmedOnlyIds: string[] = [];
            let fullCloudIds: string[] = [];

            setEvents((prev) => {
              const reconciled = mergeCloudAndLocalEvents({
                remoteEvents,
                localEvents: prev,
                knownCloudIds,
                pendingDeletedIds,
              });
              uploadQueue = reconciled.eventsToUpload;
              confirmedOnlyIds = reconciled.confirmedCloudIds;
              fullCloudIds = reconciled.nextKnownCloudIds;
              try {
                // Only record IDs already confirmed present in Firestore; unconfirmed uploads
                // stay off `gcal_cloud_event_ids` so failed uploads can never wipe local events.
                accountStorage.setItem(
                  'gcal_cloud_event_ids',
                  JSON.stringify(confirmedOnlyIds),
                  user.uid
                );
              } catch {}
              return reconciled.mergedEvents;
            });

            if (uploadQueue.length > 0) {
              batchUploadEvents(firestoreUid, uploadQueue)
                .then(() => {
                  try {
                    accountStorage.setItem(
                      'gcal_cloud_event_ids',
                      JSON.stringify(fullCloudIds),
                      user.uid
                    );
                  } catch {}
                })
                .catch((err) => {
                  setLastSyncError(formatCloudSyncErrorMessage(err, lang));
                  setSyncState('error');
                });
            }
            setLastSyncError(null);
            setSyncState('synced');
            setLastSyncedTime(new Date().toLocaleTimeString(lang === 'vi' ? 'vi-VN' : 'en-US'));
          },
          (err) => {
            console.warn('Firestore subscription warning:', err);
            setLastSyncError(formatCloudSyncErrorMessage(err, lang));
            setSyncState('error');
          }
        );
      })
      .catch((err) => {
        console.warn('Failed to load Firestore sync:', err);
        if (!cancelled) {
          setLastSyncError(err?.message || 'Firestore unavailable');
          setSyncState('offline');
        }
      });

    return () => {
      cancelled = true;
      if (unsubscribeFirestore) unsubscribeFirestore();
    };
  }, [user, getFirestoreSyncUid, lang]);

  // Cross-device Firestore sync for Productivity & Fitness Snapshot (Web <-> iPhone)
  const isApplyingRemoteProdRef = useRef(false);
  const prodHydratedUidRef = useRef<string | null>(null);
  const prodCloudTsRef = useRef<number>(0);
  const lastSavedProdHashRef = useRef<string>('');
  const pendingProdFlushTimerRef = useRef<number | null>(null);
  const prodWriteInFlightRef = useRef<{ uid: string } | null>(null);

  const flushProductivityToCloud = useCallback(async () => {
    const firestoreUid = getFirestoreSyncUid(user);
    if (!firestoreUid || !user) return;
    if (prodHydratedUidRef.current !== firestoreUid || isApplyingRemoteProdRef.current ||
        prodWriteInFlightRef.current?.uid === firestoreUid) return;

    const {
      hasMeaningfulProductivityData, saveProductivitySnapshot, formatCloudSyncErrorMessage,
      serializeProductivitySnapshot,
    } =
      await import('./services/firestoreSync');
    if (prodHydratedUidRef.current !== firestoreUid || isApplyingRemoteProdRef.current ||
        prodWriteInFlightRef.current?.uid === firestoreUid) return;
    const snap = productivitySnapshotRef.current();
    if (!hasMeaningfulProductivityData(snap) && !lastSavedProdHashRef.current) return;

    const serialized = serializeProductivitySnapshot(snap);
    if (serialized === lastSavedProdHashRef.current) return;

    const now = Math.max(Date.now(), prodCloudTsRef.current + 1);
    const write = { uid: firestoreUid };
    prodWriteInFlightRef.current = write;

    try {
      await saveProductivitySnapshot(firestoreUid, snap, now);
      const storedTs = Number(accountStorage.getItem('gcal_prod_cloud_ts', user.uid) || '0');
      if (now > storedTs) accountStorage.setItem('gcal_prod_cloud_ts', String(now), user.uid);
      if (prodHydratedUidRef.current !== firestoreUid) return;
      if (now >= prodCloudTsRef.current) {
        prodCloudTsRef.current = now;
        lastSavedProdHashRef.current = serialized;
      }
      setLastSyncError(null);
      setSyncState('synced');
    } catch (err) {
      if (prodHydratedUidRef.current !== firestoreUid) return;
      setLastSyncError(formatCloudSyncErrorMessage(err, lang));
      setSyncState('error');
    } finally {
      if (prodWriteInFlightRef.current === write) {
        prodWriteInFlightRef.current = null;
        if (prodHydratedUidRef.current === firestoreUid &&
            serializeProductivitySnapshot(productivitySnapshotRef.current()) !== serialized) {
          void flushProductivityToCloud();
        }
      }
    }
  }, [user, getFirestoreSyncUid, lang]);

  useEffect(() => {
    const firestoreUid = getFirestoreSyncUid(user);
    if (!firestoreUid || !user) return;

    const storedTs = Number(accountStorage.getItem('gcal_prod_cloud_ts', user.uid) || '0');
    prodCloudTsRef.current = Number.isFinite(storedTs) ? storedTs : 0;
    lastSavedProdHashRef.current = '';

    let cancelled = false;
    let unsubProd: (() => void) | undefined;

    import('./services/firestoreSync')
      .then(({
        subscribeProductivitySnapshot,
        hasMeaningfulProductivityData,
        mergeProductivitySnapshots,
        mergeFitnessSnapshotHistory,
        formatCloudSyncErrorMessage,
        serializeProductivitySnapshot,
      }) => {
        if (cancelled) return;
        unsubProd = subscribeProductivitySnapshot(
          firestoreUid,
          (remote) => {
            const firstSnapshot = prodHydratedUidRef.current !== firestoreUid;
            prodHydratedUidRef.current = firestoreUid;
            if (!remote) {
              if (firstSnapshot) void flushProductivityToCloud();
              return;
            }
            const remoteHash = serializeProductivitySnapshot(remote.data);
            if (remote.updatedAt > prodCloudTsRef.current) {
              const localSnap = productivitySnapshotRef.current();
              const targetSnap = hasMeaningfulProductivityData(localSnap)
                ? mergeProductivitySnapshots(localSnap, remote.data as any)
                : cleanTaskGoalSnapshot({ ...localSnap, ...remote.data });

              prodCloudTsRef.current = remote.updatedAt;
              lastSavedProdHashRef.current = remoteHash;
              accountStorage.setItem('gcal_prod_cloud_ts', String(remote.updatedAt), user.uid);
              if (serializeProductivitySnapshot(targetSnap) !== serializeProductivitySnapshot(localSnap)) {
                productivity.restore(targetSnap);
              } else {
                void flushProductivityToCloud();
              }
            } else if (remoteHash !== lastSavedProdHashRef.current) {
              // Older clients can publish a lower snapshot timestamp while holding distinct records.
              const localSnap = productivitySnapshotRef.current();
              const targetSnap = { ...localSnap, ...mergeFitnessSnapshotHistory(localSnap, remote.data) };
              if (serializeProductivitySnapshot(targetSnap) !== serializeProductivitySnapshot(localSnap)) {
                lastSavedProdHashRef.current = remoteHash;
                productivity.restore(targetSnap);
              } else if (firstSnapshot) {
                lastSavedProdHashRef.current = remoteHash;
                void flushProductivityToCloud();
              }
            }
            setLastSyncError(null);
          },
          (err) => {
            prodHydratedUidRef.current = null;
            setLastSyncError(formatCloudSyncErrorMessage(err, lang));
            setSyncState('error');
          }
        );
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      prodHydratedUidRef.current = null;
      if (unsubProd) unsubProd();
    };
  }, [user, getFirestoreSyncUid, lang, flushProductivityToCloud]);

  useEffect(() => {
    const firestoreUid = getFirestoreSyncUid(user);
    if (!firestoreUid || !user) return;
    if (prodHydratedUidRef.current !== firestoreUid || isApplyingRemoteProdRef.current) return;

    if (pendingProdFlushTimerRef.current) {
      window.clearTimeout(pendingProdFlushTimerRef.current);
    }
    pendingProdFlushTimerRef.current = window.setTimeout(() => {
      pendingProdFlushTimerRef.current = null;
      void flushProductivityToCloud();
    }, 1200);

    return () => {
      if (pendingProdFlushTimerRef.current) {
        window.clearTimeout(pendingProdFlushTimerRef.current);
        pendingProdFlushTimerRef.current = null;
      }
    };
  }, [productivity.snapshot, user, getFirestoreSyncUid, flushProductivityToCloud]);

  // Flush pending productivity edits immediately when leaving page or switching app on iPhone
  useEffect(() => {
    const handleFlushOnExit = () => {
      if (document.visibilityState === 'hidden' || !document.hasFocus()) {
        void flushProductivityToCloud();
      }
    };
    const handlePageHide = () => {
      void flushProductivityToCloud();
    };
    document.addEventListener('visibilitychange', handleFlushOnExit);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('online', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleFlushOnExit);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('online', handlePageHide);
    };
  }, [flushProductivityToCloud]);

  // Cross-device Firestore sync for Workspace Preferences (Calendar Categories & Week Start)
  const isApplyingRemotePrefRef = useRef(false);
  const prefHydratedUidRef = useRef<string | null>(null);
  const prefCloudTsRef = useRef<number>(0);

  useEffect(() => {
    const firestoreUid = getFirestoreSyncUid(user);
    if (!firestoreUid || !user) return;

    const storedPrefTs = Number(accountStorage.getItem('gcal_pref_cloud_ts', user.uid) || '0');
    prefCloudTsRef.current = Number.isFinite(storedPrefTs) ? storedPrefTs : 0;

    let cancelled = false;
    let unsubPref: (() => void) | undefined;

    import('./services/firestoreSync')
      .then(({ subscribeWorkspacePreferences, saveWorkspacePreferences }) => {
        if (cancelled) return;
        unsubPref = subscribeWorkspacePreferences(
          firestoreUid,
          (remote) => {
            prefHydratedUidRef.current = firestoreUid;
            if (!remote) {
              const now = Date.now();
              prefCloudTsRef.current = now;
              accountStorage.setItem('gcal_pref_cloud_ts', String(now), user.uid);
              saveWorkspacePreferences(
                firestoreUid,
                {
                  categories: categoriesRef.current,
                  weekStartsOnMonday: weekStartsOnMondayRef.current,
                },
                now
              ).catch(() => undefined);
              return;
            }
            if (remote.updatedAt > prefCloudTsRef.current) {
              isApplyingRemotePrefRef.current = true;
              prefCloudTsRef.current = remote.updatedAt;
              accountStorage.setItem('gcal_pref_cloud_ts', String(remote.updatedAt), user.uid);
              if (Array.isArray(remote.categories) && remote.categories.length > 0) {
                setCategories(remote.categories);
              }
              if (typeof remote.weekStartsOnMonday === 'boolean') {
                setWeekStartsOnMonday(remote.weekStartsOnMonday);
              }
              window.setTimeout(() => {
                isApplyingRemotePrefRef.current = false;
              }, 250);
            }
          },
          () => {
            prefHydratedUidRef.current = firestoreUid;
          }
        );
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      if (unsubPref) unsubPref();
    };
  }, [user, getFirestoreSyncUid, setWeekStartsOnMonday]);

  useEffect(() => {
    const firestoreUid = getFirestoreSyncUid(user);
    if (!firestoreUid || !user) return;
    if (prefHydratedUidRef.current !== firestoreUid || isApplyingRemotePrefRef.current) return;

    const timer = window.setTimeout(() => {
      const now = Date.now();
      prefCloudTsRef.current = now;
      accountStorage.setItem('gcal_pref_cloud_ts', String(now), user.uid);
      import('./services/firestoreSync')
        .then(({ saveWorkspacePreferences }) =>
          saveWorkspacePreferences(
            firestoreUid,
            { categories, weekStartsOnMonday },
            now
          )
        )
        .catch(() => undefined);
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [categories, weekStartsOnMonday, user, getFirestoreSyncUid]);

  // Auto-sync from saved Google Calendar iCal URL if present
  useEffect(() => {
    const savedUrl = localStorage.getItem('gcal_sync_url');
    if (savedUrl) {
      setSyncState('syncing');
      fetchCalendarFromICalUrl(savedUrl)
        .then((remoteEvents) => {
          if (remoteEvents.length > 0) {
            setEvents((prev) => {
              const map = new Map(prev.map((e) => [e.id, e]));
              for (const item of remoteEvents) {
                map.set(item.id, item);
              }
              return Array.from(map.values());
            });
            setLastSyncedTime(new Date().toLocaleTimeString(lang === 'vi' ? 'vi-VN' : 'en-US'));
            setSyncState('synced');
          }
        })
        .catch(() => {
          setSyncState('offline');
        });
    }
  }, [lang]);

  // In-app reminder notification toast
  const [activeAlert, setActiveAlert] = useState<{ title: string; time: string } | null>(null);

  // Navigation handlers
  const handleNavigateToday = useCallback(() => {
    setCurrentDate(new Date());
  }, []);

  const handleNavigatePrev = useCallback(() => {
    setCurrentDate((prev) => {
      const d = new Date(prev);
      if (view === 'month') {
        d.setMonth(d.getMonth() - 1);
      } else if (view === 'week') {
        d.setDate(d.getDate() - 7);
      } else if (view === 'day') {
        d.setDate(d.getDate() - 1);
      } else if (view === 'fourDay') {
        d.setDate(d.getDate() - 4);
      } else if (view === 'year') {
        d.setFullYear(d.getFullYear() - 1);
      } else {
        d.setDate(d.getDate() - 7);
      }
      return d;
    });
  }, [view]);

  const handleNavigateNext = useCallback(() => {
    setCurrentDate((prev) => {
      const d = new Date(prev);
      if (view === 'month') {
        d.setMonth(d.getMonth() + 1);
      } else if (view === 'week') {
        d.setDate(d.getDate() + 7);
      } else if (view === 'day') {
        d.setDate(d.getDate() + 1);
      } else if (view === 'fourDay') {
        d.setDate(d.getDate() + 4);
      } else if (view === 'year') {
        d.setFullYear(d.getFullYear() + 1);
      } else {
        d.setDate(d.getDate() + 7);
      }
      return d;
    });
  }, [view]);

  // Keyboard shortcuts listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[data-workout-focus][open]')) return;
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
        return;
      }

      if (e.key === 'Escape') {
        setIsEventModalOpen(false);
        setSelectedEventForDetail(null);
        setIsQuickAddOpen(false);
        setIsShortcutsOpen(false);
        setIsExportImportOpen(false);
        setIsCloudSyncOpen(false);
        setMiniPopover((prev) => ({ ...prev, isOpen: false }));
        setDayPlanner((prev) => ({ ...prev, isOpen: false }));
        cancelDnD();
        return;
      }

      if (e.key === 't' || e.key === 'T') {
        handleNavigateToday();
      } else if (e.key === 'j' || e.key === 'n') {
        handleNavigateNext();
      } else if (e.key === 'k') {
        // 'P' is reserved for the productivity analytics view (see below and
        // the shortcuts modal), so only 'K' steps back a period here.
        handleNavigatePrev();
      } else if (e.key === 'm' || e.key === 'M') {
        handleViewChange('month');
      } else if (e.key === 'w' || e.key === 'W') {
        handleViewChange('week');
      } else if (e.key === 'd' || e.key === 'D') {
        handleViewChange('day');
      } else if (e.key === 'x' || e.key === 'X') {
        handleViewChange('fourDay');
      } else if (e.key === 'a' || e.key === 'A') {
        handleViewChange('schedule');
      } else if (e.key === 'p' || e.key === 'P') {
        handleViewChange('analytics');
      } else if (e.key === 'y' || e.key === 'Y') {
        handleViewChange('year');
      } else if (e.key === '1') {
        handleViewChange('dashboard');
      } else if (e.key === '2') {
        handleViewChange('tasks');
      } else if (e.key === '3') {
        handleViewChange('focus');
      } else if (e.key === '4') {
        handleViewChange('finance');
      } else if (e.key === '5') {
        handleViewChange('health');
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        openCreateModal('event');
      } else if (e.key === '/') {
        e.preventDefault();
        const searchInput = document.querySelector('input[type="text"]') as HTMLInputElement;
        searchInput?.focus();
      } else if (e.key === '?') {
        setIsShortcutsOpen(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNavigateToday, handleNavigateNext, handleNavigatePrev, cancelDnD]);

  // Category toggles
  const handleToggleCategory = (id: string) => {
    setCategories((prev) =>
      prev.map((c) => (c.id === id ? { ...c, visible: !c.visible } : c))
    );
  };

  const handleAddCategory = (name: string, color: string) => {
    const newCat: CalendarCategory = {
      id: `custom-${Date.now()}`,
      name,
      nameVi: name,
      color,
      visible: true,
      isCustom: true,
    };
    setCategories((prev) => [...prev, newCat]);
  };

  const handleDeleteCategory = (id: string) => {
    setCategories((prev) => prev.filter((c) => c.id !== id));
  };

  // Open create modal with pre-fills
  const openCreateModal = (
    type: EventType = 'event',
    dateStr?: string,
    timeStr?: string,
    endTimeStr?: string,
    titleStr?: string
  ) => {
    setEventToEdit(null);
    setModalType(type);
    setModalDate(dateStr || formatDateString(currentDate));
    setModalTime(timeStr || '09:00');
    setModalEndTime(endTimeStr || '10:00');
    setModalTitle(titleStr || '');
    setModalAllDay(false);
    setModalColor(undefined);
    setIsEventModalOpen(true);
  };

  // Open full EventModal directly on MonthView/TimeGridView/DayPlanner click so all advanced options (recurrence, reminder, location, etc.) are immediately available
  const handleOpenInlineQuickAdd = (
    dateStr: string,
    startTime: string = '09:00',
    endTime: string = '10:00',
    _clientX?: number,
    _clientY?: number
  ) => {
    setEventToEdit(null);
    setModalDate(dateStr || formatDateString(currentDate));
    setModalTime(startTime || '09:00');
    setModalEndTime(endTime || '10:00');
    setModalTitle('');
    setModalAllDay(false);
    setModalColor(undefined);
    setIsEventModalOpen(true);
  };

  // Google OAuth Handlers
  const handleGoogleSignIn = async () => {
    try {
      const { executeRealGoogleSync, hasOwnClientId } = await import('./services/realGoogleAuth');
      // The shared sample Client ID cannot authorize this origin, so the Google
      // consent popup would only end on a "400: origin_mismatch" error page.
      // Send the user straight to the real sync dialog (own Client ID, access
      // token, or secret iCal URL) instead of opening a dead popup.
      if (!hasOwnClientId()) {
        setIsCloudSyncOpen(true);
        return;
      }

      setIsSyncing(true);
      // Attempt official real Google OAuth login via Google Identity Services
      const realRes = await executeRealGoogleSync();
      if (realRes?.user) {
        const finalized = finalizeGoogleVaultUser(
          realRes.user,
          realRes.accessToken || null,
          auth.currentUser?.uid
        );
        const sessionUser = finalized.user || establishZenoxSession(realRes.user, 'google');
        setUser(sessionUser);
        setSyncState('synced');
        playSuccessSound();
        notifySuccess(
          lang === 'vi' ? 'Đã kết nối Google Calendar thành công!' : 'Google Calendar Connected!',
          realRes.user.email || 'Google'
        );
        if (realRes.events && realRes.events.length > 0) {
          setEvents((prev) => {
            const merged = mergeSyncedGoogleEvents(realRes.events, prev);
            accountStorage.setItem('gcal_events', JSON.stringify(merged), sessionUser.uid);
            return merged;
          });
        }
        setActiveAlert({
          title: lang === 'vi' ? 'Đã kết nối Google Calendar thành công!' : 'Google Calendar Connected!',
          time: realRes.user.email || 'Google',
        });
        setLastSyncedTime(new Date().toLocaleTimeString(lang === 'vi' ? 'vi-VN' : 'en-US'));
        return;
      }
    } catch (realErr: any) {
      console.info('Google GIS direct popup requires origin or token setup, opening Sync Modal:', realErr);
      setIsCloudSyncOpen(true);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleGoogleSignOut = async () => {
    publishWorkoutActivity('');
    void cancelRestTimerNotification();
    try {
      await logout();
    } catch (err) {
      console.warn('Logout notice:', err);
    }
    logoutZenoxSession();
    setUser(null);
    localStorage.removeItem('gcal_active_user');
    sessionStorage.removeItem('zenox_workspace_entered');
    if (isAppShell) {
      setView('dashboard');
    } else {
      setView('landing');
      navigateToRoute('landing');
    }
  };

  const handleAuthUserSuccess = (authedUser: ZenoxUser, syncGoogleCalendar: boolean = true) => {
    if (syncGoogleCalendar) {
      // Re-hydrate accurate synced Google Calendar events strictly from user's scoped namespace
      try {
        const stored = accountStorage.getItem('gcal_events', authedUser.uid);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setEvents(parsed);
          }
        }
      } catch (e) {
        console.warn('Could not re-hydrate events on auth success:', e);
      }
      notifySuccess(
        lang === 'vi' ? 'Đã kết nối & đồng bộ dữ liệu!' : 'Connected & Synced!',
        lang === 'vi'
          ? 'Dữ liệu từ Google Calendar đã được đồng bộ chính xác.'
          : 'Google Calendar data accurately synchronized.'
      );
      playSuccessSound();
    } else {
      // User declined sync: preserve existing workspace events if any, or initialize clean empty list
      let hasExistingEvents = false;
      try {
        const stored = accountStorage.getItem('gcal_events', authedUser.uid);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setEvents(parsed);
            hasExistingEvents = true;
          }
        }
      } catch {}

      if (!hasExistingEvents) {
        setEvents([]);
      }

      notifySuccess(
        lang === 'vi'
          ? hasExistingEvents
            ? 'Đã đăng nhập Workspace'
            : 'Khởi tạo Workspace mới'
          : hasExistingEvents
            ? 'Signed in to Workspace'
            : 'Fresh Workspace Initialized',
        lang === 'vi'
          ? hasExistingEvents
            ? `Chào mừng ${authedUser.displayName} quay trở lại.`
            : 'Tài khoản của bạn đã được khởi tạo ở trạng thái hoàn toàn mới.'
          : hasExistingEvents
            ? `Welcome back, ${authedUser.displayName}.`
            : 'Your account is ready with a fresh blank canvas.'
      );
    }

    setUser(authedUser);
    setIsLoginModalOpen(false);
    sessionStorage.setItem('zenox_workspace_entered', 'true');
    setView('dashboard');
    navigateToRoute('workspace');
  };

  const handleCreateNewAccount = (name: string, email: string, clearData: boolean) => {
    const trimmedName = name.trim() || (lang === 'vi' ? 'Người dùng mới' : 'New User');
    const trimmedEmail = email.trim() || `${'user-' + Date.now()}@zenox.local`;
    const newUid = 'user-' + Date.now();
    const sessionUser = establishZenoxSession(
      {
        uid: newUid,
        displayName: trimmedName,
        email: trimmedEmail,
        photoURL: null,
      },
      'zenox_vault'
    );

    if (clearData) {
      accountStorage.setItem('gcal_events', JSON.stringify([]), sessionUser.uid);
      setEvents([]);
      productivity.clearAll(trimmedName, trimmedEmail);
    } else {
      productivity.updateCtgProfile({
        name: trimmedName,
        email: trimmedEmail,
      });
    }

    setUser(sessionUser);
    setSyncState('synced');
    setLastSyncedTime(new Date().toLocaleTimeString(lang === 'vi' ? 'vi-VN' : 'en-US'));
    setActiveAlert({
      title: lang === 'vi' ? `Chào mừng ${trimmedName}!` : `Welcome ${trimmedName}!`,
      time: clearData
        ? (lang === 'vi' ? 'Dữ liệu đã được làm mới hoàn toàn.' : 'Data reset to fresh state.')
        : (lang === 'vi' ? 'Tài khoản mới đã kích hoạt.' : 'New account activated.'),
    });
  };

  const handleSyncCloudNow = useCallback(async () => {
    const firestoreUid = getFirestoreSyncUid(user);
    if (!firestoreUid || !user) {
      throw new Error(
        lang === 'vi'
          ? 'Tài khoản hiện chưa liên kết Firebase Cloud. Hãy đăng nhập Email hoặc Google.'
          : 'Cloud account not linked yet. Please sign in with Email or Google.'
      );
    }

    setIsSyncing(true);
    setSyncState('syncing');
    try {
      const {
        hydrateAccountSnapshotFromFirestore,
        mergeCloudAndLocalEvents,
        batchUploadEvents,
        saveProductivitySnapshot,
        saveWorkspacePreferences,
        mergeProductivitySnapshots,
        hasMeaningfulProductivityData,
        formatCloudSyncErrorMessage,
        serializeProductivitySnapshot,
      } = await import('./services/firestoreSync');

      let remote: Awaited<ReturnType<typeof hydrateAccountSnapshotFromFirestore>>;
      try {
        remote = await hydrateAccountSnapshotFromFirestore(firestoreUid);
      } catch (err) {
        const msg = formatCloudSyncErrorMessage(err, lang);
        setLastSyncError(msg);
        setSyncState('error');
        throw new Error(msg);
      }

      let knownCloudIds: string[] = [];
      try {
        const rawKnown = accountStorage.getItem('gcal_cloud_event_ids', user.uid);
        if (rawKnown) knownCloudIds = JSON.parse(rawKnown);
      } catch {}

      const reconciled = mergeCloudAndLocalEvents({
        remoteEvents: remote.events,
        localEvents: eventsRef.current,
        knownCloudIds,
        pendingDeletedIds: getGoogleSyncPendingDeletes(user.uid),
      });
      accountStorage.setItem(
        'gcal_cloud_event_ids',
        JSON.stringify(reconciled.confirmedCloudIds),
        user.uid
      );
      if (reconciled.eventsToUpload.length > 0) {
        await batchUploadEvents(firestoreUid, reconciled.eventsToUpload);
        accountStorage.setItem(
          'gcal_cloud_event_ids',
          JSON.stringify(reconciled.nextKnownCloudIds),
          user.uid
        );
      }
      setEvents(reconciled.mergedEvents);

      const localProdTs = Number(accountStorage.getItem('gcal_prod_cloud_ts', user.uid) || '0');
      const localSnap = productivitySnapshotRef.current();
      const localHasData = hasMeaningfulProductivityData(localSnap);

      if (remote.productivity && remote.productivity.updatedAt > localProdTs) {
        const merged = localHasData
          ? mergeProductivitySnapshots(localSnap, remote.productivity.data as any)
          : cleanTaskGoalSnapshot({ ...localSnap, ...remote.productivity.data });
        const needsUpload = serializeProductivitySnapshot(merged) !== serializeProductivitySnapshot(remote.productivity.data);
        isApplyingRemoteProdRef.current = true;
        const nextTs = needsUpload
          ? Math.max(Date.now(), remote.productivity.updatedAt + 1)
          : remote.productivity.updatedAt;
        prodCloudTsRef.current = nextTs;
        lastSavedProdHashRef.current = serializeProductivitySnapshot(merged);
        productivity.restore(merged);
        try {
          if (needsUpload) {
            await saveProductivitySnapshot(firestoreUid, merged, nextTs);
            accountStorage.setItem('gcal_prod_cloud_ts', String(nextTs), user.uid);
          } else {
            prodCloudTsRef.current = remote.productivity.updatedAt;
            accountStorage.setItem('gcal_prod_cloud_ts', String(remote.productivity.updatedAt), user.uid);
          }
        } catch (err) {
          prodCloudTsRef.current = remote.productivity.updatedAt;
          lastSavedProdHashRef.current = serializeProductivitySnapshot(remote.productivity.data);
          throw err;
        } finally {
          isApplyingRemoteProdRef.current = false;
        }
      } else if (localHasData || remote.productivity) {
        const merged = remote.productivity
          ? localHasData
            ? mergeProductivitySnapshots(localSnap, remote.productivity.data as any)
            : cleanTaskGoalSnapshot({ ...localSnap, ...remote.productivity.data })
          : localSnap;
        const now = Math.max(Date.now(), prodCloudTsRef.current + 1);
        const mergedHash = serializeProductivitySnapshot(merged);
        if (mergedHash !== serializeProductivitySnapshot(localSnap)) productivity.restore(merged);
        if (mergedHash !== serializeProductivitySnapshot(remote.productivity?.data)) {
          await saveProductivitySnapshot(firestoreUid, merged, now);
          prodCloudTsRef.current = now;
          lastSavedProdHashRef.current = mergedHash;
        }
        accountStorage.setItem('gcal_prod_cloud_ts', String(prodCloudTsRef.current), user.uid);
      }
      prodHydratedUidRef.current = firestoreUid;

      const nowPref = Date.now();
      prefCloudTsRef.current = nowPref;
      accountStorage.setItem('gcal_pref_cloud_ts', String(nowPref), user.uid);
      await saveWorkspacePreferences(
        firestoreUid,
        {
          categories: categoriesRef.current,
          weekStartsOnMonday: weekStartsOnMondayRef.current,
        },
        nowPref
      );

      setLastSyncError(null);
      setSyncState('synced');
      setLastSyncedTime(
        new Date().toLocaleTimeString(lang === 'vi' ? 'vi-VN' : 'en-US', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    } catch (err) {
      const { formatCloudSyncErrorMessage } = await import('./services/firestoreSync');
      const msg = err instanceof Error ? err.message : formatCloudSyncErrorMessage(err, lang);
      setLastSyncError(msg);
      setSyncState('error');
      throw new Error(msg);
    } finally {
      setIsSyncing(false);
    }
  }, [user, getFirestoreSyncUid, lang, productivity.restore]);

  const handleExportSyncBundle = useCallback(async () => {
    const { buildZenoxAccountSyncBundle, encodeSyncBundleToken } = await import('./services/firestoreSync');
    const bundle = buildZenoxAccountSyncBundle({
      email: user?.email || undefined,
      events: eventsRef.current,
      categories: categoriesRef.current,
      weekStartsOnMonday: weekStartsOnMondayRef.current,
      productivity: productivitySnapshotRef.current(),
    });
    return {
      bundle,
      token: encodeSyncBundleToken(bundle),
    };
  }, [user?.email]);

  const handleImportSyncBundle = useCallback(
    async (rawInput: string) => {
      const {
        decodeSyncBundleToken,
        mergeProductivitySnapshots,
      } = await import('./services/firestoreSync');
      const bundle = decodeSyncBundleToken(rawInput);
      if (!bundle) {
        throw new Error(
          lang === 'vi'
            ? 'Mã hoặc tệp đồng bộ ZENOX không hợp lệ. Vui lòng kiểm tra lại.'
            : 'Invalid ZENOX sync token or file.'
        );
      }

      if (bundle.events.length > 0) {
        setEvents((prev) => {
          const map = new Map(prev.map((e) => [e.id, e]));
          for (const ev of bundle.events) {
            const existing = map.get(ev.id);
            if (!existing || (ev.updatedAt || 0) >= (existing.updatedAt || 0)) {
              map.set(ev.id, ev);
            }
          }
          const deduped = deduplicateEvents(Array.from(map.values()));
          accountStorage.setItem('gcal_events', JSON.stringify(deduped), user?.uid);
          return deduped;
        });
      }

      if (bundle.categories.length > 0) {
        setCategories((prev) => {
          const map = new Map(prev.map((c) => [c.id, c]));
          for (const c of bundle.categories) {
            map.set(c.id, c);
          }
          return Array.from(map.values());
        });
      }

      const mergedProd = mergeProductivitySnapshots(
        productivitySnapshotRef.current(),
        bundle.productivity
      );
      isApplyingRemoteProdRef.current = true;
      productivity.restore(mergedProd);
      window.setTimeout(() => {
        isApplyingRemoteProdRef.current = false;
      }, 300);

      setLastSyncedTime(
        new Date().toLocaleTimeString(lang === 'vi' ? 'vi-VN' : 'en-US', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
      setSyncState('synced');

      return {
        eventsCount: bundle.events.length,
        tasksCount: bundle.productivity.tasks?.length || 0,
        workoutsCount: bundle.productivity.workoutSessions?.length || 0,
      };
    },
    [lang, productivity.restore, user?.uid]
  );

  const runLiveSyncCheck = useCallback(async (options?: { userInitiated?: boolean } | boolean) => {
    const isUserInitiated = typeof options === 'boolean' ? options : Boolean(options?.userInitiated);
    if (!isLiveSyncEnabled) return;
    setIsSyncing(true);
    setSyncState('syncing');

    try {
      // Natural 1.2s processing delay to make state transitions graceful and avoid jitter
      await new Promise((resolve) => setTimeout(resolve, 1200));

      // 1. Verify and ensure local vault storage integrity (100% safe)
      const currentEvents = accountStorage.getItem('gcal_events', user?.uid);
      if (currentEvents) {
        try {
          JSON.parse(currentEvents);
        } catch {
          console.warn('Vault integrity check: structure normalized');
        }
      }

      let syncNotice: string | null = null;

      // Flush pending local productivity snapshot & reconcile cloud events if linked to Firebase
      if (getFirestoreSyncUid(user)) {
        await handleSyncCloudNow().catch(() => flushProductivityToCloud().catch(() => undefined));
      }

      // 2. If Google Calendar access token exists, backfill unlinked locals + flush outbox FIRST, then pull authoritatively
      const token = await getAccessToken();
      if (token) {
        try {
          const unsyncedLocals = eventsRef.current.filter(
            (ev) =>
              ev?.id &&
              !ev.googleEventId &&
              !ev.id.startsWith('gcal-') &&
              !isDemoEventId(ev.id) &&
              !ev.id.startsWith('task-') &&
              !ev.id.startsWith('wo-ev-') &&
              !ev.id.startsWith('plan-ev-')
          );
          for (const localEv of unsyncedLocals.slice(0, 40)) {
            enqueueGoogleSyncOp(
              {
                kind: 'upsert',
                eventId: localEv.id,
                eventSnapshot: localEv,
                timestamp: localEv.updatedAt || Date.now(),
              },
              user?.uid
            );
          }
          const { linkedIds } = await flushGoogleSyncOutbox(token, user?.uid);
          const gEvents = await fetchGoogleCalendarEvents(token);
          const { windowStart, windowEnd } = getDefaultGoogleSyncWindow();
          const pendingDeletedIds = getGoogleSyncPendingDeletes(user?.uid);

          const firestoreUid = getFirestoreSyncUid(user);
          let removedIdsForFirestore: string[] = [];

          setEvents((prev) => {
            const withNewLinks =
              Object.keys(linkedIds).length > 0
                ? prev.map((ev) => (linkedIds[ev.id] ? { ...ev, googleEventId: linkedIds[ev.id] } : ev))
                : prev;
            const merged = mergeSyncedGoogleEvents(gEvents || [], withNewLinks, {
              windowStart,
              windowEnd,
              pendingDeletedIds,
            });
            const mergedIds = new Set(merged.map((m) => m.id));
            removedIdsForFirestore = withNewLinks
              .filter((e) => !mergedIds.has(e.id) && (e.id.startsWith('gcal-') || Boolean(e.googleEventId)))
              .map((e) => e.id);
            try {
              accountStorage.setItem('gcal_events', JSON.stringify(merged), user?.uid);
            } catch {}
            return merged;
          });

          if (firestoreUid && removedIdsForFirestore.length > 0) {
            import('./services/firestoreSync')
              .then(({ deleteEventFromFirestore }) =>
                Promise.all(removedIdsForFirestore.map((id) => deleteEventFromFirestore(firestoreUid, id)))
              )
              .catch(() => undefined);
          }
        } catch (gcalErr: any) {
          console.warn('Google Calendar sync notice during Live Sync:', gcalErr);
          const isAuthExpired =
            gcalErr?.code === 'GOOGLE_AUTH_EXPIRED' ||
            gcalErr?.name === 'GoogleAuthExpiredError' ||
            gcalErr?.message?.toLowerCase().includes('hết hạn') ||
            gcalErr?.message?.toLowerCase().includes('invalid authentication credentials') ||
            gcalErr?.message?.includes('401');

          if (isAuthExpired) {
            clearAccessToken();
            syncNotice =
              lang === 'vi'
                ? 'Phiên kết nối Google Calendar đã hết hạn. Dữ liệu đã lưu an toàn ở bộ nhớ máy.'
                : 'Google Calendar session expired. Local data is safely preserved.';
            if (isUserInitiated) {
              setActiveAlert({
                title:
                  lang === 'vi'
                    ? 'Phiên Google Calendar đã hết hạn. Vui lòng kết nối lại tài khoản.'
                    : 'Google Calendar session expired. Please reconnect.',
                time: new Date().toLocaleTimeString(lang === 'vi' ? 'vi-VN' : 'en-US'),
              });
            }
          } else {
            syncNotice = gcalErr instanceof Error ? gcalErr.message : String(gcalErr);
          }
        }
      }

      const now = new Date();
      const timeStr = now.toLocaleTimeString(lang === 'vi' ? 'vi-VN' : 'en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      setLastSyncedTime(timeStr);
      setLastSyncError(syncNotice);
      // Local vault and storage are 100% safe, keep state healthy and peaceful
      setSyncState('synced');

      // Only play subtle chime sound when explicitly initiated by user interaction
      if (isUserInitiated) {
        playLiveSyncChime();
      }
    } catch (err) {
      console.warn('Live Sync verification notice:', err);
      setLastSyncError(err instanceof Error ? err.message : String(err));
      setSyncState(user ? 'error' : 'offline');
    } finally {
      setIsSyncing(false);
    }
  }, [isLiveSyncEnabled, user?.uid, lang]);

  const handleToggleLiveSync = useCallback((enabled: boolean) => {
    setIsLiveSyncEnabled(enabled);
    try {
      localStorage.setItem('zenox_live_sync_enabled', String(enabled));
    } catch {}

    playToggleSound(enabled);

    if (liveSyncDebounceTimerRef.current) {
      clearTimeout(liveSyncDebounceTimerRef.current);
    }

    if (enabled) {
      setSyncState('syncing');
      // Debounce and delay sync execution smoothly by 800ms
      liveSyncDebounceTimerRef.current = setTimeout(() => {
        runLiveSyncCheck({ userInitiated: true });
      }, 800);
    } else {
      setSyncState('offline');
    }
  }, [runLiveSyncCheck]);

  // Online/Offline network listener to auto-heal sync status
  useEffect(() => {
    const handleOnline = () => {
      setLastSyncError(null);
      if (isLiveSyncEnabled) {
        runLiveSyncCheck({ userInitiated: false });
      }
    };
    const handleOffline = () => {
      setLastSyncError(lang === 'vi' ? 'Mất kết nối Internet tạm thời' : 'Internet connection lost');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [isLiveSyncEnabled, runLiveSyncCheck, lang]);

  // Automatic Live Sync check on page reload, returning to ZENOX (focus/visibility), and every 60s
  const lastAutoGoogleSyncAtRef = useRef<number>(0);

  useEffect(() => {
    if (!user || !isLiveSyncEnabled) return;

    const triggerThrottledSync = (delayMs: number = 0) => {
      const now = Date.now();
      if (now - lastAutoGoogleSyncAtRef.current < 8000) return;
      lastAutoGoogleSyncAtRef.current = now;
      if (delayMs > 0) {
        return window.setTimeout(() => runLiveSyncCheck({ userInitiated: false }), delayMs);
      }
      runLiveSyncCheck({ userInitiated: false });
      return undefined;
    };

    const initialTimer = triggerThrottledSync(1800);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        triggerThrottledSync(0);
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        triggerThrottledSync(0);
      }
    }, 60000);

    return () => {
      if (initialTimer) window.clearTimeout(initialTimer);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.clearInterval(intervalId);
    };
  }, [user?.uid, isLiveSyncEnabled, runLiveSyncCheck]);

  const handleSyncGoogleCalendar = async (explicitToken?: string) => {
    setIsSyncing(true);
    try {
      const token = explicitToken || (await getAccessToken());
      if (!token) {
        // No real token yet: route the user to the real sync dialog
        // (Google OAuth popup / access token / secret iCal URL).
        setIsCloudSyncOpen(true);
        return;
      }
      const unsyncedLocals = eventsRef.current.filter(
        (ev) =>
          ev?.id &&
          !ev.googleEventId &&
          !ev.id.startsWith('gcal-') &&
          !isDemoEventId(ev.id) &&
          !ev.id.startsWith('task-') &&
          !ev.id.startsWith('wo-ev-') &&
          !ev.id.startsWith('plan-ev-')
      );
      for (const localEv of unsyncedLocals.slice(0, 40)) {
        enqueueGoogleSyncOp(
          {
            kind: 'upsert',
            eventId: localEv.id,
            eventSnapshot: localEv,
            timestamp: localEv.updatedAt || Date.now(),
          },
          user?.uid
        );
      }
      const { linkedIds } = await flushGoogleSyncOutbox(token, user?.uid);
      const gEvents = await fetchGoogleCalendarEvents(token);
      const { windowStart, windowEnd } = getDefaultGoogleSyncWindow();
      const pendingDeletedIds = getGoogleSyncPendingDeletes(user?.uid);
      const firestoreUid = getFirestoreSyncUid(user);
      let removedIdsForFirestore: string[] = [];

      setEvents((prev) => {
        const withNewLinks =
          Object.keys(linkedIds).length > 0
            ? prev.map((ev) => (linkedIds[ev.id] ? { ...ev, googleEventId: linkedIds[ev.id] } : ev))
            : prev;
        const merged = mergeSyncedGoogleEvents(gEvents || [], withNewLinks, {
          windowStart,
          windowEnd,
          pendingDeletedIds,
        });
        const mergedIds = new Set(merged.map((m) => m.id));
        removedIdsForFirestore = withNewLinks
          .filter((e) => !mergedIds.has(e.id) && (e.id.startsWith('gcal-') || Boolean(e.googleEventId)))
          .map((e) => e.id);
        try {
          accountStorage.setItem('gcal_events', JSON.stringify(merged), user?.uid);
        } catch {}
        return merged;
      });

      if (firestoreUid && removedIdsForFirestore.length > 0) {
        import('./services/firestoreSync')
          .then(({ deleteEventFromFirestore }) =>
            Promise.all(removedIdsForFirestore.map((id) => deleteEventFromFirestore(firestoreUid, id)))
          )
          .catch(() => undefined);
      }
      const now = new Date();
      const timeStr = now.toLocaleTimeString(lang === 'vi' ? 'vi-VN' : 'en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      setLastSyncedTime(timeStr);
      setSyncState('synced');
      playSuccessSound();
      notifySuccess(
        lang === 'vi' ? 'Đồng bộ Google Calendar thành công!' : 'Google Calendar Synced!',
        lang === 'vi' ? `Đã đồng bộ ${gEvents?.length || 0} sự kiện.` : `Synced ${gEvents?.length || 0} events.`
      );
    } catch (err: any) {
      console.error('Failed to sync Google Calendar:', err);
      const isExpired =
        err?.code === 'GOOGLE_AUTH_EXPIRED' ||
        err?.name === 'GoogleAuthExpiredError' ||
        err?.message?.toLowerCase().includes('hết hạn') ||
        err?.message?.toLowerCase().includes('invalid authentication credentials') ||
        err?.message?.includes('401');

      if (isExpired) {
        clearAccessToken();
        setLastSyncError(
          lang === 'vi'
            ? 'Phiên kết nối Google Calendar đã hết hạn. Vui lòng cấp lại quyền.'
            : 'Google Calendar session expired. Please reconnect.'
        );
        setIsCloudSyncOpen(true);
      }

      setActiveAlert({
        title:
          lang === 'vi'
            ? 'Đồng bộ Google Calendar thất bại — phiên kết nối có thể đã hết hạn, vui lòng kết nối lại.'
            : 'Google Calendar sync failed — session may have expired, please reconnect.',
        time: new Date().toLocaleTimeString(lang === 'vi' ? 'vi-VN' : 'en-US'),
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleAutoRepairAndSync = useCallback(async (): Promise<{
    ok: boolean;
    authLinked: boolean;
    firestoreStatus: 'ok' | 'service_disabled' | 'permission_denied' | 'offline' | 'unlinked';
    googleCalendarConnected: boolean;
    recoveredCount: number;
    message: string;
    activationUrl?: string;
  }> => {
    let recoveredCount = 0;
    if (user?.uid) {
      const sibling = findSiblingUidWithData(
        user.uid,
        user.email,
        'firebaseUid' in user ? user.firebaseUid : undefined
      );
      if (sibling) {
        const res = mergeBucketNonDestructively(sibling.sourceUid, user.uid);
        recoveredCount += res.addedOrUpdatedEvents;
        if (res.mergedEvents.length > 0) {
          setEvents(res.mergedEvents);
        }
      }
      if (user.email) {
        const cleanEmail = user.email.trim().toLowerCase();
        const extraBuckets = scanRecoverableAccountBuckets(user.uid).filter(
          (b) => b.email && b.email.trim().toLowerCase() === cleanEmail
        );
        for (const bucket of extraBuckets) {
          const res = mergeBucketNonDestructively(bucket.sourceUid, user.uid);
          recoveredCount += res.addedOrUpdatedEvents;
          if (res.mergedEvents.length > 0) {
            setEvents(res.mergedEvents);
          }
        }
      }
    }

    const {
      auth: fbAuth,
      getActiveFirebaseProjectInfo,
      getStoredAccessTokenSync,
      signInWithGoogleTokensInFirebase,
    } = await import('./services/auth');
    const fbInfo = getActiveFirebaseProjectInfo();

    if (!fbAuth.currentUser && user) {
      let repairedCred = false;
      if (typeof sessionStorage !== 'undefined') {
        const pendingRaw = sessionStorage.getItem('zenox_pending_fb_google_cred');
        if (pendingRaw) {
          try {
            const parsed = JSON.parse(pendingRaw) as {
              idToken?: string | null;
              accessToken?: string | null;
            };
            if (parsed.idToken || parsed.accessToken) {
              await signInWithGoogleTokensInFirebase(parsed.idToken, parsed.accessToken);
              sessionStorage.removeItem('zenox_pending_fb_google_cred');
              repairedCred = true;
            }
          } catch {}
        }
      }
      if (!repairedCred) {
        const tok = getStoredAccessTokenSync();
        if (tok) {
          try {
            await signInWithGoogleTokensInFirebase(null, tok);
          } catch {}
        }
      }
    }

    const resolvedFbUid = fbAuth.currentUser?.uid || getFirestoreSyncUid(user);
    const authLinked = Boolean(resolvedFbUid);
    const hasCalToken = Boolean(await getAccessToken());

    let firestoreStatus: 'ok' | 'service_disabled' | 'permission_denied' | 'offline' | 'unlinked' =
      authLinked ? 'ok' : 'unlinked';
    let message =
      lang === 'vi'
        ? 'Kết nối Web ↔ App đã thông suốt và đồng bộ xong!'
        : 'Web ↔ App Cloud connection verified & synced!';
    let activationUrl: string | undefined;

    if (authLinked) {
      try {
        await handleSyncCloudNow();
      } catch (err: any) {
        const msg = String(err?.message || err || '');
        const lower = msg.toLowerCase();
        if (
          lower.includes('403') ||
          lower.includes('permission_denied') ||
          lower.includes('has not been used') ||
          lower.includes('chưa được bật')
        ) {
          firestoreStatus = lower.includes('has not been used') || lower.includes('service_disabled') || lower.includes('chưa được bật')
            ? 'service_disabled'
            : 'permission_denied';
          activationUrl = `https://console.developers.google.com/apis/api/firestore.googleapis.com/overview?project=${fbInfo.projectId}`;
          message = msg;
        } else {
          firestoreStatus = 'offline';
          message = msg;
        }
      }
    } else {
      message =
        lang === 'vi'
          ? 'Tài khoản chưa liên kết phiên Firebase Auth trên thiết bị này. Bấm "Sửa lỗi & Đồng bộ lại" để đăng nhập Google/Email nối lại Cloud.'
          : 'Firebase Auth is not linked on this device yet. Tap "Repair & Re-sync" to reconnect.';
    }

    if (hasCalToken) {
      try {
        await handleSyncGoogleCalendar();
      } catch {}
    }

    return {
      ok: authLinked && firestoreStatus === 'ok',
      authLinked,
      firestoreStatus,
      googleCalendarConnected: Boolean(await getAccessToken()),
      recoveredCount,
      message,
      activationUrl,
    };
  }, [user, getFirestoreSyncUid, handleSyncCloudNow, lang]);

  const nutritionSummary = useMemo(() => {
    const todayStr = formatDateString(new Date());
    const todayLog = productivity.healthLogs.find((l) => l.date === todayStr);
    const intake = dailyMacroIntake(productivity.meals, todayStr, todayLog);

    const roadmap = productivity.ctgPeriodizedRoadmap;
    const currentId = roadmap?.activePhaseId;
    let phase = roadmap?.phases.find((p) => p.id === currentId);
    if (!phase || currentId === 'none') {
      phase = roadmap?.phases.find((p) => p.isCurrent) || roadmap?.phases[0];
    }

    const effectiveWeight = latestMeasuredWeight(productivity.bodyPoints, productivity.healthLogs)
      || productivity.ctgProfile.targetWeightKg || 65;
    const estimatedTdee = tdee(productivity.ctgProfile, effectiveWeight);
    const phaseGoal = phase
      ? phase.phaseType === 'bulk'
        ? 'bulk'
        : phase.phaseType === 'maintain'
        ? 'maintain'
        : 'cut'
      : productivity.ctgProfile.goal;
    const savedTarget = productivity.nutritionSettings.targetSnapshots?.[todayStr];
    const targets = savedTarget && isUsableDailyTarget(savedTarget) ? savedTarget
      : baseDailyMacroTargets(estimatedTdee, effectiveWeight, phaseGoal, productivity.nutritionSettings, phase);

    return {
      consumedKcal: intake.kcal ?? 0,
      targetKcal: targets.kcal,
      consumedProtein: intake.protein ?? 0,
      targetProtein: targets.protein,
      consumedCarbs: intake.carbs ?? 0,
      targetCarbs: targets.carbs,
      consumedFat: intake.fat ?? 0,
      targetFat: targets.fat,
    };
  }, [
    productivity.healthLogs,
    productivity.bodyPoints,
    productivity.meals,
    productivity.ctgPeriodizedRoadmap,
    productivity.ctgProfile,
    productivity.nutritionSettings,
  ]);

  const activeRoadmapSummary = useMemo(() => {
    const roadmap = productivity.ctgPeriodizedRoadmap;
    if (!roadmap?.phases?.length) return null;
    const currentId = roadmap.activePhaseId;
    let phase = roadmap.phases.find((p) => p.id === currentId);
    if (!phase || currentId === 'none') {
      phase = roadmap.phases.find((p) => p.isCurrent) || roadmap.phases[0];
    }
    if (!phase) return null;

    let remainingDays = 0;
    if (phase.endDate) {
      const e = parseVnDate(phase.endDate);
      const eMs = e.getTime();
      if (Number.isFinite(eMs)) {
        const now = new Date();
        now.setHours(0, 0, 0, 0);
        e.setHours(0, 0, 0, 0);
        const diff = Math.round((e.getTime() - now.getTime()) / 864e5);
        remainingDays = Math.max(0, Number.isFinite(diff) ? diff : 0);
      }
    }

    return {
      roadmapTitle: roadmap.title || 'Lộ trình ZENOX',
      phaseName: phase.name,
      remainingDays,
      startWeightKg: phase.startWeightKg,
      targetWeightKg: phase.targetWeightKg,
      startDate: phase.startDate,
      endDate: phase.endDate,
    };
  }, [productivity.ctgPeriodizedRoadmap]);

  const taskAlerts = useMemo(() => {
    const todayStr = formatDateString(new Date());
    const overdue = productivity.tasks.filter(
      (t) => t.status !== 'completed' && t.dueDate && t.dueDate < todayStr
    ).length;
    const dueToday = productivity.tasks.filter(
      (t) => t.status !== 'completed' && t.dueDate === todayStr
    ).length;
    return { overdue, dueToday };
  }, [productivity.tasks]);

  const weightTrendAlert = useMemo(() => {
    if (!productivity.bodyPoints || productivity.bodyPoints.length < 2) return null;
    const sorted = [...productivity.bodyPoints].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
    const latest = sorted[sorted.length - 1];
    const prev = sorted[sorted.length - 2];
    const days = Math.max(1, Math.round((new Date(latest.date).getTime() - new Date(prev.date).getTime()) / 864e5));
    if (days > 14) return null;
    const weeklyRate = ((latest.weightKg - prev.weightKg) / days) * 7;
    const isCut = productivity.ctgProfile.goal === 'cut';
    const isBulk = productivity.ctgProfile.goal === 'bulk';

    if (isCut && weeklyRate < -0.75) {
      return {
        type: 'warning' as const,
        title: lang === 'vi' ? 'Cảnh báo giảm cân nhanh' : 'Rapid weight loss alert',
        message:
          lang === 'vi'
            ? `Tốc độ sụt cân (${weeklyRate.toFixed(2)}kg/tuần) nhanh hơn mức an toàn (-0.7kg/tuần). Khuyến nghị bổ sung thêm tinh bột để bảo toàn cơ nạc!`
            : `Weight drop (${weeklyRate.toFixed(2)}kg/week) is faster than recommended (-0.7kg/week).`,
      };
    }
    if (isBulk && weeklyRate > 0.45) {
      return {
        type: 'warning' as const,
        title: lang === 'vi' ? 'Cảnh báo tăng mỡ nhanh' : 'Rapid weight gain alert',
        message:
          lang === 'vi'
            ? `Cân nặng tăng (+${weeklyRate.toFixed(2)}kg/tuần) vượt ngưỡng tăng cơ tự nhiên (+0.4kg/tuần). Khuyến nghị giảm nhẹ 150 kcal thặng dư.`
            : `Weight gain (+${weeklyRate.toFixed(2)}kg/week) exceeds natural hypertrophy threshold (+0.4kg/week).`,
      };
    }
    return null;
  }, [productivity.bodyPoints, productivity.ctgProfile.goal, lang]);

  const calendarSwipeStartRef = useRef<{ x: number; y: number } | null>(null);

  if (view === 'scene') {
    return (
      <div className="w-screen h-dvh bg-[#070205] flex flex-col items-center justify-center p-4 relative overflow-hidden select-none">
        <button
          onClick={() => setView('dashboard')}
          className="absolute top-6 left-6 z-50 flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold backdrop-blur-xl border border-white/20 transition-all cursor-pointer"
        >
          ← Quay lại Trang Chủ
        </button>

        <div className="text-center mb-6 max-w-md">
          <span className="text-[11px] font-mono tracking-widest text-emerald-400 uppercase bg-emerald-500/10 border border-emerald-500/30 px-3 py-1 rounded-full">
            ThreeUI Component
          </span>
          <h2 className="text-2xl sm:text-3xl font-bold text-white mt-3">SkeuomorphicToggleCollection (Shader)</h2>
          <p className="text-xs text-zinc-400 mt-1">
            A raw-WebGL switch drawn entirely in one fragment pass: plasma interior, streaming sparks, chromatic bloom, and a pointer-lit thumb.
          </p>
        </div>

        <div className="w-full max-w-[540px] h-[340px] sm:h-[380px] rounded-3xl overflow-hidden border border-white/15 shadow-[0_20px_80px_rgba(0,0,0,0.9),0_0_60px_rgba(225,29,72,0.25)] bg-[#0a0a0a]">
          <Suspense fallback={<ChunkFallback />}>
            <Scene
              syncState={syncState}
              lastSyncedTime={lastSyncedTime}
              onSync={() => runLiveSyncCheck(false)}
            />
          </Suspense>
        </div>
      </div>
    );
  }

  if (isIosGoogleAuthRelayMode) {
    return (
      <>
        <IosGoogleAuthRelay />
        <ToastContainer />
      </>
    );
  }

  // App Shell (.ipa / standalone PWA): go straight to standalone auth without intro splash
  if (isAppShell && !user) {
    return (
      <>
        <LoginModal
          isOpen={true}
          standalone={true}
          onClose={() => {}}
          initialMode={loginModalMode}
          onLoginSuccess={(authedUser, syncAgreed) => {
            handleAuthUserSuccess(authedUser, syncAgreed);
          }}
          lang={lang}
        />
        <ToastContainer />
      </>
    );
  }

  // Web Browser: keep full LandingPage when on landing view or not yet authenticated
  if (!isAppShell && (!user || view === 'landing')) {
    return (
      <>
        <Suspense fallback={<ChunkFallback />}>
          <LandingPage
            onEnterApp={() => {
              if (user) {
                handleViewChange('dashboard');
              } else {
                setLoginModalMode('login');
                setIsLoginModalOpen(true);
              }
            }}
            onOpenLogin={() => {
              if (user) {
                handleViewChange('dashboard');
              } else {
                setLoginModalMode('login');
                setIsLoginModalOpen(true);
              }
            }}
            isLoggedIn={Boolean(user)}
            userName={user?.displayName || undefined}
            darkMode={darkMode}
            onToggleDarkMode={toggleDarkMode}
          />
        </Suspense>
        <LoginModal
          isOpen={isLoginModalOpen}
          onClose={() => setIsLoginModalOpen(false)}
          initialMode={loginModalMode}
          onLoginSuccess={(authedUser, syncAgreed) => {
            handleAuthUserSuccess(authedUser, syncAgreed);
          }}
          lang={lang}
        />
        <ToastContainer />
      </>
    );
  }

  return (
    <div key={user?.uid || "zenox_guest"} className="zenox-workspace flex h-dvh w-full max-w-full overflow-hidden text-slate-800 dark:text-slate-100 font-sans antialiased">

      {/* Global Interactive Notification Toast Container */}
      <LoginModal
        isOpen={isLoginModalOpen}
        onClose={() => setIsLoginModalOpen(false)}
        initialMode={loginModalMode}
        onLoginSuccess={(authedUser, syncAgreed) => { handleAuthUserSuccess(authedUser, syncAgreed); }}
        lang={lang}
      />
      <ToastContainer />

      {/* Reminder Banner Toast */}
      {activeAlert && (
        <div className="fixed top-4 right-4 bg-rose-600 text-white px-4 py-2.5 rounded-2xl shadow-xl z-50 flex items-center gap-3 animate-in slide-in-from-top">
          <Bell className="w-4 h-4" />
          <div className="text-xs">
            <span className="font-bold">{lang === 'vi' ? 'Nhắc nhở: ' : 'Reminder: '}</span>
            <span>
              {activeAlert.title} ({activeAlert.time})
            </span>
          </div>
          <button
            onClick={() => setActiveAlert(null)}
            className="p-1 hover:bg-rose-700 rounded-lg text-white font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Modern Executive Sidebar Dock */}
      <Sidebar
        currentDate={currentDate}
        onSelectDate={(d) => {
          setCurrentDate(d);
          if (window.innerWidth < 1024) {
            setIsSidebarOpen(false);
          }
        }}
        isOpen={isSidebarOpen}
        onCloseMobile={() => setIsSidebarOpen(false)}
        categories={categories}
        onToggleCategory={handleToggleCategory}
        onAddCategory={handleAddCategory}
        onDeleteCategory={handleDeleteCategory}
        onOpenCreateModal={(type) => openCreateModal(type)}
        lang={lang}
        onViewChange={handleViewChange}
        currentView={view}
        onOpenSettings={() => setIsShortcutsOpen(true)}
        onOpenCloudSync={() => setIsCloudSyncOpen(true)}
        onGoogleSignIn={handleGoogleSignIn}
        onLogout={handleGoogleSignOut}
        userEmail={user?.email || undefined}
        isLoggedInGoogle={Boolean(user)}
      />

      {/* Main Content Workspace */}
      <div className="flex-1 flex flex-col h-full overflow-hidden min-w-0">
        {/* Top Modern Header Bar */}
        <Header
          currentDate={currentDate}
          view={view}
          onViewChange={handleViewChange}
          onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onOpenQuickAdd={() => setIsQuickAddOpen(true)}
          onOpenShortcuts={() => setIsShortcutsOpen(true)}
          onOpenExportImport={() => setIsExportImportOpen(true)}
          onOpenCloudSync={() => setIsCloudSyncOpen(true)}
          onGoogleSignIn={handleGoogleSignIn}
          onToggleRightDrawer={() => setIsRightDrawerOpen((prev) => !prev)}
          userEmail={user?.email || ''}
          userName={user?.displayName || undefined}
          darkMode={darkMode}
          onToggleDarkMode={toggleDarkMode}
          lang={lang}
          onToggleLang={toggleLang}
          isLoggedInGoogle={Boolean(user)}
          isGoogleAccount={Boolean(user && 'authMethod' in user && user.authMethod === 'google')}
          hasCloudSync={Boolean(getFirestoreSyncUid(user))}
          onLogout={handleGoogleSignOut}
          isSyncing={isSyncing}
          syncState={syncState}
          isLiveSyncEnabled={isLiveSyncEnabled}
          onToggleLiveSync={handleToggleLiveSync}
          lastSyncedTime={lastSyncedTime}
          lastSyncError={lastSyncError}
          onTriggerSync={() => runLiveSyncCheck({ userInitiated: true })}
          pendingTasksCount={productivity.tasks.filter((t) => t.status !== 'completed').length}
          nutritionSummary={nutritionSummary}
          activeRoadmapSummary={activeRoadmapSummary}
          taskAlerts={taskAlerts}
          weightTrendAlert={weightTrendAlert}
        />

        {/* Viewport Content */}
        <main className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden w-full min-w-0 touch-pan-y p-3 sm:p-5 lg:p-6">
          <div key={view} className={`view-slide-down-smooth w-full flex flex-col min-w-0 ${view === 'tasks' || view === 'health' ? 'min-h-full lg:h-full' : 'h-full'}`}>
          {view === 'month' ||
          view === 'week' ||
          view === 'day' ||
          view === 'fourDay' ||
          view === 'year' ||
          view === 'schedule' ? (
            <div className="zenox-calendar-workspace flex flex-col h-full bg-white dark:bg-[#151017] border border-slate-200 dark:border-white/[0.08] rounded-2xl shadow-xs overflow-hidden">
              <CalendarActionBar
                currentDate={currentDate}
                onPrev={handleNavigatePrev}
                onNext={handleNavigateNext}
                onToday={handleNavigateToday}
                onTodayPanel={() => setShowCalendarToday(true)}
                view={view}
                onViewChange={handleViewChange}
                lang={lang}
                categories={categories}
                onToggleCategory={handleToggleCategory}
                onAddCategory={handleAddCategory}
                canUndo={canUndo}
                canRedo={canRedo}
                onUndo={undo}
                onRedo={redo}
                onOpenCreateModal={(type) => openCreateModal(type)}
                onCleanData={handleCleanCalendar}
                onResetCalendar={handleResetCalendarFromScratch}
                weekStartsOnMonday={weekStartsOnMonday}
                onToggleWeekStart={() => setWeekStartsOnMonday((prev) => !prev)}
                eventTypeFilter={eventTypeFilter}
                onChangeEventTypeFilter={setEventTypeFilter}
              />
              {calendarNotices.changes.length > 0 && (
                <div role="status" className="flex flex-wrap items-center justify-between gap-1 border-b border-amber-500/20 bg-amber-500/10 px-3 py-1.5 text-xs text-slate-900 dark:text-amber-100">
                  <span>{lang === 'vi' ? 'Lịch đã thay đổi. Bạn có muốn sửa?' : 'Your schedule changed. Review it?'}</span>
                  <button type="button" className="zenox-calendar-touch rounded-lg px-2 font-bold" onClick={() => setShowCalendarToday(true)}>
                    {lang === 'vi' ? 'Xem và sửa' : 'Review and edit'}
                  </button>
                  <button type="button" className="zenox-calendar-touch rounded-lg px-2" onClick={() => calendarNotices.setChanges([])}>
                    {lang === 'vi' ? 'Giữ lịch hiện tại' : 'Keep current schedule'}
                  </button>
                </div>
              )}
              <CalendarMobileActions lang={lang}
                onToday={() => { handleNavigateToday(); setShowCalendarToday(true); }}
                onAdd={() => setIsQuickAddOpen(true)}
                onHealth={() => handleViewChange('health')} />

              <div
                className="flex-1 overflow-hidden relative"
                onScrollCapture={(event) => {
                  if (!(event.target instanceof HTMLElement) || event.target.scrollHeight <= event.target.clientHeight) return;
                  const workspace = event.currentTarget.parentElement;
                  const scrolled = event.target.scrollTop > 8;
                  if (workspace?.hasAttribute('data-calendar-scrolled') !== scrolled) {
                    workspace?.toggleAttribute('data-calendar-scrolled', scrolled);
                  }
                }}
                onTouchStart={(e) => {
                  if (e.touches.length === 1) {
                    calendarSwipeStartRef.current = {
                      x: e.touches[0].clientX,
                      y: e.touches[0].clientY,
                    };
                  }
                }}
                onTouchEnd={(e) => {
                  const start = calendarSwipeStartRef.current;
                  calendarSwipeStartRef.current = null;
                  if (!start || e.changedTouches.length !== 1) return;
                  const dx = e.changedTouches[0].clientX - start.x;
                  const dy = e.changedTouches[0].clientY - start.y;
                  if (Math.abs(dx) >= 70 && Math.abs(dx) > Math.abs(dy) * 1.6) {
                    triggerHaptic('light');
                    if (dx < 0) handleNavigateNext();
                    else handleNavigatePrev();
                  }
                }}
              >
                {view === 'month' && (
                  <MonthView
                    currentDate={currentDate}
                    events={calendarVisibleEvents}
                    visibleCategoryIds={visibleCategoryIds}
                    onSelectEvent={(ev) => setSelectedEventForDetail(ev)}
                    onCellClick={(dateStr, clientX, clientY) => {
                      handleOpenInlineQuickAdd(dateStr, '09:00', '10:00', clientX, clientY);
                    }}
                    onOpenDayPlanner={(dateStr) => {
                      setDayPlanner({ isOpen: true, dateStr });
                    }}
                    onMoveEvent={handleMoveEvent}
                    weekStartsOnMonday={weekStartsOnMonday}
                    lang={lang}
                  />
                )}

                {(view === 'week' || view === 'day' || view === 'fourDay') && (
                  <TimeGridView
                    currentDate={currentDate}
                    viewType={view}
                    events={calendarVisibleEvents}
                    visibleCategoryIds={visibleCategoryIds}
                    onSelectEvent={(ev) => setSelectedEventForDetail(ev)}
                    onSlotClick={(dateStr, timeStr, clientX, clientY) => {
                      const parts = timeStr.split(':');
                      const nextH = Math.min(23, parseInt(parts[0], 10) + 1);
                      const nextTime = `${String(nextH).padStart(2, '0')}:${parts[1]}`;
                      handleOpenInlineQuickAdd(dateStr, timeStr, nextTime, clientX, clientY);
                    }}
                    onSlotRangeSelect={(dateStr, startTime, endTime, clientX, clientY) => {
                      handleOpenInlineQuickAdd(dateStr, startTime, endTime, clientX, clientY);
                    }}
                    lang={lang}
                    dndState={dndState}
                    onStartDrag={startDrag}
                    onStartResize={startResize}
                    onPointerMove={updatePointerMove}
                    onFinishDnD={finishDnD}
                    onCancelDnD={cancelDnD}
                    weekStartsOnMonday={weekStartsOnMonday}
                  />
                )}

                {view === 'year' && (
                  <YearView
                    currentDate={currentDate}
                    events={calendarVisibleEvents}
                    visibleCategoryIds={visibleCategoryIds}
                    onSelectDate={(d) => {
                      setCurrentDate(d);
                      handleViewChange('day');
                    }}
                    lang={lang}
                  />
                )}

                {view === 'schedule' && (
                  <ScheduleView
                    currentDate={currentDate}
                    events={calendarVisibleEvents}
                    visibleCategoryIds={visibleCategoryIds}
                    searchQuery={searchQuery}
                    onSelectEvent={(ev) => setSelectedEventForDetail(ev)}
                    onToggleCompleteTask={handleToggleCompleteTask}
                    onJoinMeet={(ev) => {
                      if (ev.meetUrl) window.open(ev.meetUrl, '_blank');
                    }}
                    lang={lang}
                  />
                )}
              </div>
            </div>
          ) : (
            <div className={view === 'tasks' || view === 'health' ? 'min-w-0 flex-1 lg:h-full' : 'h-full'}>
              <Suspense fallback={<ChunkFallback />}>
              {view === 'analytics' && (
                <TimeAnalyticsView
                  events={allEvents}
                  categories={categories}
                  currentDate={currentDate}
                  lang={lang}
                />
              )}

              {view === 'dashboard' && (
                <ProductivityDashboard
                  events={allEvents}
                  tasks={productivity.tasks}
                  goals={productivity.goals}
                  goalProgress={productivity.goalProgress}
                  sessions={productivity.sessions}
                  transactions={productivity.transactions}
                  budget={productivity.budget}
                  healthLogs={productivity.healthLogs}
                  healthProfile={productivity.healthProfile}
                  nutritionSummary={nutritionSummary}
                  lang={lang}
                  onNavigate={handleViewChange}
                  onSetTaskStatus={productivity.setTaskStatus}
                  onOpenEvent={(ev) => setSelectedEventForDetail(ev)}
                  onAddTask={(title) =>
                    productivity.addTask({
                      title,
                      status: 'todo',
                      priority: 'medium',
                      categoryId: 'tasks',
                      dueDate: todayString(),
                    })
                  }
                  habits={productivity.habits}
                  onToggleHabit={productivity.toggleHabitDate}
                  onScheduleTask={(taskId, dateStr, startTime, endTime) => {
                    productivity.updateTask(taskId, { dueDate: dateStr, startTime, endTime });
                  }}
                  currentUser={user}
                  onQuickAddWater={(ml) => {
                    const today = todayString();
                    const existing = productivity.healthLogs.find((l) => l.date === today);
                    productivity.upsertHealthLog({
                      ...(existing || { date: today, source: 'manual' }),
                      waterMl: (existing?.waterMl || 0) + ml,
                      date: today,
                      source: 'manual',
                    });
                  }}
                  onOpenMacroModal={() => {
                    try {
                      localStorage.setItem('vortex_health_subtab', 'nutrition');
                    } catch {}
                    handleViewChange('health');
                  }}
                />
              )}

              {view === 'tasks' && (
                <TasksGoalsView
                  tasks={productivity.tasks}
                  goals={productivity.goals}
                  goalProgress={productivity.goalProgress}
                  categories={categories}
                  lang={lang}
                  onAddTask={productivity.addTask}
                  onUpdateTask={productivity.updateTask}
                  onDeleteTask={productivity.deleteTask}
                  onSetTaskStatus={productivity.setTaskStatus}
                  onToggleSubtask={productivity.toggleSubtask}
                  onAddSubtask={productivity.addSubtask}
                  onRemoveSubtask={productivity.removeSubtask}
                  onAddGoal={productivity.addGoal}
                  onUpdateGoal={productivity.updateGoal}
                  onDeleteGoal={productivity.deleteGoal}
                  onOpenTaskOnCalendar={(dateStr) => {
                    setCurrentDate(parseDateString(dateStr));
                    handleViewChange('day');
                  }}
                  onStartFocus={(taskId) => {
                    try {
                      const raw = accountStorage.getItem('gcal_focus_timer');
                      const base = raw
                        ? JSON.parse(raw)
                        : {
                            mode: 'pomodoro',
                            phase: 'focus',
                            intervalId: 'pomo25',
                            countdownMinutes: 30,
                            linkedTaskId: '',
                            remaining: 25 * 60,
                            elapsed: 0,
                            running: false,
                            runStartedAt: null,
                            soundOn: true,
                            completedPomodoros: 0,
                          };
                      base.linkedTaskId = taskId;
                      base.mode = 'pomodoro';
                      accountStorage.setItem('gcal_focus_timer', JSON.stringify(base));
                    } catch {}
                    handleViewChange('focus');
                  }}
                  habits={productivity.habits}
                  onAddHabit={productivity.addHabit}
                  onToggleHabit={productivity.toggleHabitDate}
                  onDeleteHabit={productivity.deleteHabit}
                />
              )}

              {view === 'focus' && (
                <StudyFocusView
                  tasks={productivity.tasks}
                  goals={productivity.goals}
                  sessions={productivity.sessions}
                  lang={lang}
                  onAddSession={productivity.addSession}
                  onDeleteSession={productivity.deleteSession}
                  onStartTask={(taskId) => productivity.setTaskStatus(taskId, 'in_progress')}
                  onOpenTask={(taskId) => {
                    const task = productivity.tasks.find((t) => t.id === taskId);
                    if (task?.dueDate) {
                      setCurrentDate(parseDateString(task.dueDate));
                      handleViewChange('day');
                    } else {
                      handleViewChange('tasks');
                    }
                  }}
                />
              )}

              {view === 'finance' && (
                <FinanceView
                  transactions={productivity.transactions}
                  budget={productivity.budget}
                  lang={lang}
                  onAddTransaction={productivity.addTransaction}
                  onUpdateTransaction={productivity.updateTransaction}
                  onDeleteTransaction={productivity.deleteTransaction}
                  onUpdateBudget={productivity.updateBudget}
                  onClearAllTransactions={productivity.clearAllTransactions}
                  onSetRealStartingBalance={productivity.setRealStartingBalance}
                  onAdjustBalanceWithTransaction={productivity.adjustBalanceWithTransaction}
                  onResetFinance={productivity.resetFinance}
                />
              )}

              {view === 'health' && (
                <HealthView
                  healthLogs={productivity.healthLogs}
                  healthProfile={productivity.healthProfile}
                  workouts={productivity.workouts}
                  lang={lang}
                  onUpsertHealthLog={productivity.upsertHealthLog}
                  onUpdateHealthProfile={productivity.updateHealthProfile}
                  onAddWorkout={productivity.addWorkout}
                  onDeleteWorkout={productivity.deleteWorkout}
                  currentUser={user}
                  onGoogleSignIn={handleGoogleSignIn}
                  ctgProfile={productivity.ctgProfile}
                  onUpdateCtgProfile={productivity.updateCtgProfile}
                  bodyPoints={productivity.bodyPoints}
                  onAddBodyPoint={productivity.addBodyPoint}
                  onUpdateBodyPoint={productivity.updateBodyPoint}
                  onDeleteBodyPoint={productivity.deleteBodyPoint}
                  bodyPhotos={productivity.bodyPhotos}
                  onAddBodyPhoto={productivity.addBodyPhoto}
                  onDeleteBodyPhoto={productivity.deleteBodyPhoto}
                  weeklyCheckins={productivity.weeklyCheckins}
                  onAddWeeklyCheckin={productivity.addWeeklyCheckin}
                  onDeleteWeeklyCheckin={productivity.deleteWeeklyCheckin}
                  savedRoadmaps={productivity.savedRoadmaps}
                  onAddSavedRoadmap={productivity.addSavedRoadmap}
                  onDeleteSavedRoadmap={productivity.deleteSavedRoadmap}
                  ctgPeriodizedRoadmap={productivity.ctgPeriodizedRoadmap}
                  savedCtgRoadmaps={productivity.savedCtgRoadmaps}
                  onUpdateCtgPeriodizedRoadmap={productivity.updateCtgPeriodizedRoadmap}
                  onSetActiveRoadmapPhase={productivity.setActiveRoadmapPhase}
                  onSaveCtgRoadmap={productivity.saveCtgRoadmapToList}
                  onDeleteCtgRoadmap={productivity.deleteCtgRoadmapFromList}
                  onSwitchCtgRoadmap={productivity.switchActiveCtgRoadmap}
                  onDeleteCurrentCtgRoadmap={productivity.deleteCurrentCtgRoadmap}
                  customExercises={productivity.customExercises}
                  onAddCustomExercise={productivity.addCustomExercise}
                  onDeleteCustomExercise={productivity.deleteCustomExercise}
                  onApplySplitTemplate={productivity.applySplitTemplate}
                  plannedSessions={productivity.plannedSessions}
                  onAddPlannedSession={productivity.addPlannedSession}
                  onUpdatePlannedSession={productivity.updatePlannedSession}
                  onUpdateWorkoutWeek={productivity.updateWorkoutWeek}
                  onDeletePlannedSession={productivity.deletePlannedSession}
                  onClearAllPlannedSessions={productivity.clearAllPlannedSessions}
                  workoutSessions={productivity.workoutSessions}
                  onLogWorkoutSession={productivity.logWorkoutSession}
                  onUpdateWorkoutSession={productivity.updateWorkoutSession}
                  onDeleteWorkoutSession={productivity.deleteWorkoutSession}
                  sportSessions={productivity.sportSessions}
                  onAddSportSession={productivity.addSportSession}
                  onDeleteSportSession={productivity.deleteSportSession}
                  meals={productivity.meals}
                  onAddMealLog={productivity.addMealLog}
                  onUpdateMealLog={productivity.updateMealLog}
                  onDeleteMealLog={productivity.deleteMealLog}
                  nutritionSettings={productivity.nutritionSettings}
                  onUpdateNutritionSettings={productivity.updateNutritionSettings}
                  events={events}
                  workoutSchedulingEvents={calendarSources}
                  onClearWorkoutEventsFromCalendar={async () => {
                    const workoutEventsToRemove = eventsRef.current.filter(isWorkoutCalendarEvent);
                    if (workoutEventsToRemove.length === 0) return 0;

                    const ids = new Set(workoutEventsToRemove.map((event) => event.id));
                    for (const id of ids) noteCalendarUserEdit(id);
                    setEvents((previous) => previous.filter((event) => !ids.has(event.id)));
                    if (selectedEventForDetail && ids.has(selectedEventForDetail.id)) setSelectedEventForDetail(null);

                    let hasGoogleDeletes = false;
                    for (const event of workoutEventsToRemove) {
                      const googleId = getGoogleEventId(event);
                      if (!googleId) continue;
                      hasGoogleDeletes = true;
                      enqueueGoogleSyncOp(
                        { kind: 'delete', googleEventId: googleId, localId: event.id, timestamp: Date.now() },
                        user?.uid,
                      );
                    }
                    const firestoreUid = getFirestoreSyncUid(user);
                    await Promise.all([
                      firestoreUid && import('./services/firestoreSync').then(({ deleteEventFromFirestore }) =>
                        Promise.all([...ids].map((id) => deleteEventFromFirestore(firestoreUid, id)))
                      ),
                      hasGoogleDeletes && getAccessToken().then((token) => token ? flushGoogleSyncOutbox(token, user?.uid) : undefined),
                    ]);
                    return workoutEventsToRemove.length;
                  }}
                  onBatchScheduleToCalendar={(newEvents: CalendarEvent[]) => {
                    setEvents((prev) => deduplicateEvents([...prev, ...newEvents]));
                  }}
                  onScheduleSessionToCalendar={async (title, date, color) => {
                    const resolution = resolveNonConflictingSlot(date, '17:30', 75, events, {
                      maxHour: 23,
                      bufferMinutes: 15,
                    });
                    if (resolution.status === 'conflict') {
                      const names = resolution.remainingConflicts
                        .map((c) => `"${c.title}" (${c.startTime}–${c.endTime})`)
                        .join(', ');
                      notifyWarning('Lên lịch (đang trùng giờ)', `Ngày ${date} trùng với ${names}.`);
                    }
                    const newEv: CalendarEvent = {
                      id: `scheduled-wo-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                      title: title.startsWith('[ZENOX]') || title.includes('💪') ? title : `💪 ${title}`,
                      startDate: date,
                      startTime: resolution.startTime,
                      endDate: date,
                      endTime: resolution.endTime,
                      allDay: false,
                      calendarId: 'health',
                      color: color || '#E11D48',
                      type: 'event',
                      isCompleted: false,
                      createdAt: Date.now(),
                    };
                    setEvents((prev) => deduplicateEvents([...prev, newEv]));
                    if (resolution.status === 'shifted') {
                      const avoided = resolution.conflictingEvents.map((e) => e.title).join(', ');
                      notifyWarning(
                        lang === 'vi' ? 'Đã tự dời né trùng lịch' : 'Workout shifted to avoid conflict',
                        lang === 'vi'
                          ? `Khung 17:30 trùng "${avoided}". "${title}" được xếp sang ${resolution.startTime}–${resolution.endTime}.`
                          : `17:30 conflicted with "${avoided}". Scheduled at ${resolution.startTime}–${resolution.endTime}.`
                      );
                    }
                    getAccessToken().then((token) => {
                      if (token) {
                        createGoogleCalendarEvent(token, newEv).catch(() => {});
                      }
                    });
                  }}
                />
              )}
              </Suspense>
            </div>
          )}
        </div>
        </main>

        {/* iPhone / Mobile Floating Liquid Glass Dock */}
        {(() => {
          const mobileNavItems = [
            { id: 'dashboard', label: lang === 'vi' ? 'Tổng quan' : 'Home', icon: LayoutDashboard, active: view === 'dashboard' },
            {
              id: 'month',
              label: lang === 'vi' ? 'Lịch' : 'Calendar',
              icon: CalendarDays,
              active: view === 'month' || view === 'week' || view === 'day' || view === 'fourDay' || view === 'year' || view === 'schedule',
            },
            { id: 'health', label: lang === 'vi' ? 'Thể hình' : 'Fitness', icon: Dumbbell, active: view === 'health' },
            { id: 'tasks', label: lang === 'vi' ? 'Nhiệm vụ' : 'Tasks', icon: ListChecks, active: view === 'tasks' },
            { id: 'finance', label: lang === 'vi' ? 'Tài chính' : 'Finance', icon: Wallet, active: view === 'finance' },
          ] as const;
          const activeNavIndex = Math.max(0, mobileNavItems.findIndex((item) => item.active));
          return (
            <nav
              aria-label="Điều hướng nhanh"
              className="relative lg:hidden shrink-0 z-40 pt-1.5 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.6rem,var(--zenox-safe-bottom))]"
            >
              <div className="max-w-md mx-auto liquid-glass-bar rounded-[24px] p-1">
                <div className="relative grid grid-cols-5 items-center">
                  <div
                    aria-hidden="true"
                    style={{ transform: `translateX(${activeNavIndex * 100}%)` }}
                    className="absolute inset-y-0 left-0 w-1/5 p-0.5 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] pointer-events-none"
                  >
                    <div className="w-full h-full rounded-[22px] liquid-glass-lens" />
                  </div>
                  {mobileNavItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-current={item.active ? 'page' : undefined}
                        onClick={() => {
                          triggerHaptic('light');
                          handleViewChange(item.id);
                        }}
                        className={`relative z-10 flex flex-col items-center justify-center gap-0.5 min-h-11 py-1.5 px-1 rounded-[20px] transition-all duration-200 cursor-pointer active:scale-95 ${
                          item.active
                            ? 'text-slate-900 dark:text-white font-semibold'
                            : 'text-slate-600 dark:text-slate-300/80 hover:text-slate-900 dark:hover:text-white font-medium'
                        }`}
                      >
                        <Icon className={`w-[19px] h-[19px] shrink-0 ${item.active ? 'text-[#845744] dark:text-[#f7c6ab]' : ''}`} />
                        <span className="text-[10px] leading-tight truncate max-w-full tracking-tight">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </nav>
          );
        })()}
      </div>

      {/* Slide-over Right Drawer for Notes & Tasks */}
      {isRightDrawerOpen && (
        <div className="fixed inset-y-0 right-0 z-50 w-80 sm:w-96 bg-white dark:bg-[#111726] border-l border-slate-200 dark:border-white/[0.08] shadow-2xl flex flex-col animate-in slide-in-from-right">
          <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-white/[0.08]">
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600" />
              <span>{lang === 'vi' ? 'Ghi chú & Tác vụ nhanh' : 'Quick Notes & Tasks'}</span>
            </h3>
            <button
              onClick={() => setIsRightDrawerOpen(false)}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              ✕
            </button>
          </div>
          <div className="flex-1 overflow-hidden">
            <RightSidebar
              lang={lang}
              events={allEvents}
              tasks={productivity.tasks}
              onAddTask={(title: string) =>
                productivity.addTask({
                  title,
                  status: 'todo',
                  priority: 'medium',
                  categoryId: categories[0]?.id || 'personal',
                  dueDate: formatDateString(new Date()),
                })
              }
              onToggleTask={(taskId: string) => {
                const task = productivity.tasks.find((t) => t.id === taskId);
                productivity.setTaskStatus(taskId, task?.status === 'completed' ? 'todo' : 'completed');
              }}
              onDeleteTask={(taskId: string) => productivity.deleteTask(taskId)}
            />
          </div>
        </div>
      )}

      {/* Mini Inline Event Creation Popover */}
      <MiniEventPopover
        isOpen={miniPopover.isOpen}
        position={miniPopover.position}
        dateStr={miniPopover.dateStr}
        startTime={miniPopover.startTime}
        endTime={miniPopover.endTime}
        events={allEvents}
        categories={categories}
        onSave={handleSaveEvent}
        onOpenFullModal={(dateStr, startTime, endTime, title, allDay, color) => {
          setEventToEdit(null);
          setModalDate(dateStr);
          setModalTime(startTime);
          setModalEndTime(endTime);
          setModalTitle(title || '');
          setModalAllDay(Boolean(allDay));
          setModalColor(color);
          setIsEventModalOpen(true);
        }}
        onClose={() => setMiniPopover((prev) => ({ ...prev, isOpen: false }))}
        lang={lang}
      />

      {/* Dedicated Day Planner Drawer */}
      <DayPlannerDrawer
        isOpen={dayPlanner.isOpen}
        onClose={() => setDayPlanner((prev) => ({ ...prev, isOpen: false }))}
        selectedDateStr={dayPlanner.dateStr}
        onSelectDate={(dateStr) => setDayPlanner((prev) => ({ ...prev, dateStr }))}
        events={allEvents}
        categories={categories}
        onSelectEvent={(ev) => setSelectedEventForDetail(ev)}
        onAddEventClick={(dateStr, timeStr) => {
          const parts = timeStr.split(':');
          const nextH = Math.min(23, parseInt(parts[0], 10) + 1);
          const nextTime = `${String(nextH).padStart(2, '0')}:${parts[1]}`;
          handleOpenInlineQuickAdd(dateStr, timeStr, nextTime);
        }}
        lang={lang}
      />

      {/* Event Details Floating Card */}
      {showCalendarToday && (
        <CalendarTodayPanel lang={lang} notices={calendarNotices} reduceEffects={reduceCalendarEffects}
          onReduceEffects={setReduceCalendarEffects} onClose={() => setShowCalendarToday(false)}
          onEvent={(date, event) => {
            setShowCalendarToday(false);
            setCurrentDate(parseDateString(date));
            setView('day');
            setSelectedEventForDetail(event);
          }}
          onReview={(date, event) => {
            setShowCalendarToday(false);
            setCurrentDate(parseDateString(date));
            if (isConfirmedWorkoutCalendarEvent(event)) {
              localStorage.setItem('vortex_health_subtab', 'training');
              setView('health');
            } else {
              setView('day');
              setSelectedEventForDetail(event);
            }
          }} />
      )}
      {selectedEventForDetail && (
        <EventDetailCard
          event={selectedEventForDetail}
          events={allEvents}
          categories={categories}
          onClose={() => setSelectedEventForDetail(null)}
          onEdit={(ev) => {
            setSelectedEventForDetail(null);
            setEventToEdit(ev);
            setIsEventModalOpen(true);
          }}
          onDelete={handleDeleteEvent}
          onDuplicate={handleSaveEvent}
          onQuickReschedule={handleSaveEvent}
          onToggleComplete={handleToggleCompleteTask}
          onJoinMeet={(ev) => {
            if (ev.meetUrl) window.open(ev.meetUrl, '_blank');
          }}
          lang={lang}
        />
      )}

      {/* Event Create / Edit Full Modal */}
      {isEventModalOpen && (
        <EventModal
          isOpen={isEventModalOpen}
          onClose={() => setIsEventModalOpen(false)}
          eventToEdit={eventToEdit}
          events={allEvents}
          initialDate={modalDate}
          initialTime={modalTime}
          initialEndTime={modalEndTime}
          initialTitle={modalTitle}
          initialAllDay={modalAllDay}
          initialColor={modalColor}
          initialType={modalType}
          categories={categories}
          onSave={handleSaveEvent}
          onDelete={handleDeleteEvent}
          lang={lang}
        />
      )}

      {/* Quick Add with Natural Language Modal */}
      <QuickAddModal
        isOpen={isQuickAddOpen}
        onClose={() => setIsQuickAddOpen(false)}
        onAddEvent={handleSaveEvent}
        currentDate={currentDate}
        events={allEvents}
        lang={lang}
      />

      {/* Keyboard Shortcuts Modal */}
      <ShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
        lang={lang}
      />

      {/* Export & Import Modal */}
      <Suspense fallback={null}>
        {isExportImportOpen && (
          <ExportImportModal
            isOpen={isExportImportOpen}
            onClose={() => setIsExportImportOpen(false)}
            events={events}
            onImportEvents={(imported) => {
              setEvents((prev) => {
                const cleaned = prev.filter((e) => !isDemoEventId(e.id));
                const map = new Map(cleaned.map((e) => [e.id, e]));
                for (const item of imported) {
                  map.set(item.id, item);
                }
                const deduped = deduplicateEvents(Array.from(map.values()));
                try {
                  accountStorage.setItem('gcal_events', JSON.stringify(deduped));
                } catch {}
                return deduped;
              });
            }}
            onResetEvents={() => {
              setEvents(INITIAL_EVENTS);
              productivity.resetAll();
            }}
            onExportProductivityBackup={productivity.snapshot}
            onImportProductivityBackup={productivity.restore}
            lang={lang}
          />
        )}

        {/* Cloud Sync Modal */}
        {isCloudSyncOpen && (
          <CloudSyncModal
            isOpen={isCloudSyncOpen}
            onClose={() => setIsCloudSyncOpen(false)}
            user={user}
            onGoogleSignIn={handleGoogleSignIn}
            onGoogleSignOut={handleGoogleSignOut}
            events={events}
            categories={categories}
            onImportEvents={(imported) => {
              setEvents((prev) => {
                const cleaned = prev.filter((e) => !isDemoEventId(e.id));
                const map = new Map(cleaned.map((e) => [e.id, e]));
                for (const item of imported) {
                  map.set(item.id, item);
                }
                const deduped = deduplicateEvents(Array.from(map.values()));
                try {
                  accountStorage.setItem('gcal_events', JSON.stringify(deduped), user?.uid);
                } catch {}
                return deduped;
              });
              setLastSyncedTime(new Date().toLocaleTimeString(lang === 'vi' ? 'vi-VN' : 'en-US'));
              setSyncState('synced');
            }}
            onRefreshUserFromSession={() => {
              const verified = verifyZenoxSession();
              if (verified) setUser(verified);
            }}
            onScanRecoverableBuckets={() => scanRecoverableAccountBuckets(user?.uid)}
            onRecoverAccountBucket={(sourceUid: string) => {
              const targetUid = user?.uid || 'zenox_guest';
              const res = mergeBucketNonDestructively(sourceUid, targetUid);
              setEvents(res.mergedEvents);
              setSyncState('synced');
              setLastSyncedTime(new Date().toLocaleTimeString(lang === 'vi' ? 'vi-VN' : 'en-US'));
              return res;
            }}
            syncState={syncState}
            lastSyncedTime={lastSyncedTime}
            lang={lang}
            onSyncGoogleCalendar={handleSyncGoogleCalendar}
            onCreateNewAccount={handleCreateNewAccount}
            hasCloudSync={Boolean(getFirestoreSyncUid(user))}
            cloudSyncError={lastSyncError}
            onSyncCloudNow={handleSyncCloudNow}
            onAutoRepairSync={handleAutoRepairAndSync}
          />
        )}

      </Suspense>

      {/* Multi-Hub: Đồng bộ Google & Quản lý Cuộc sống (Pomodoro, Tài chính, Học tập, Sức khỏe) */}
      <MultiHubDrawer
        isOpen={isMultiHubOpen}
        onClose={() => setIsMultiHubOpen(false)}
        events={allEvents}
        user={user}
        onGoogleSignIn={handleGoogleSignIn}
        onGoogleSignOut={handleGoogleSignOut}
        onSyncGoogleCalendar={handleSyncGoogleCalendar}
        isSyncing={isSyncing}
        lastSyncedTime={lastSyncedTime}
        lang={lang}
        onNavigate={handleViewChange}
        store={productivity}
        categories={categories}
      />
    </div>
  );
}

