import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  GraduationCap,
  HeartPulse,
  RefreshCw,
  CheckCircle2,
  Plus,
  AlertCircle,
  Sparkles,
  LogOut,
  User as UserIcon,
  ArrowRight,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { AppUser } from '../services/auth';
import { CalendarCategory, CalendarEvent, CalendarViewType } from '../types/calendar';
import { ProductivityStore, todayString } from '../hooks/useProductivityStore';

interface MultiHubDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  events: CalendarEvent[];
  user: AppUser | User | null;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onSyncGoogleCalendar: () => Promise<void>;
  isSyncing: boolean;
  lastSyncedTime: string | null;
  lang: 'vi' | 'en';
  /** Jumps to the full-page module for the current tab. */
  onNavigate?: (view: CalendarViewType) => void;
  /** Real data owner, so a task added here is the same record the full views show. */
  store: ProductivityStore;
  /** Category metadata used to label the weekly time breakdown. */
  categories: CalendarCategory[];
}

export const MultiHubDrawer: React.FC<MultiHubDrawerProps> = ({
  isOpen,
  onClose,
  events,
  user,
  onGoogleSignIn,
  onGoogleSignOut,
  onSyncGoogleCalendar,
  isSyncing,
  lastSyncedTime,
  lang,
  onNavigate,
  store,
  categories,
}) => {
  const [activeTab, setActiveTab] = useState<'sync' | 'study' | 'stress'>('sync');

  // --- 3. Study: tasks with a deadline from the shared store ---
  const [newCourseName, setNewCourseName] = useState('');
  const [newCourseTask, setNewCourseTask] = useState('');

  const goalTitleById = useMemo(
    () => new Map(store.goals.map((g) => [g.id, g.title])),
    [store.goals]
  );

  const studyItems = useMemo(
    () =>
      [...store.tasks]
        .filter((t) => Boolean(t.dueDate))
        .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''))
        .slice(0, 8)
        .map((t) => ({
          id: t.id,
          courseName:
            (t.goalId ? goalTitleById.get(t.goalId) : undefined) ||
            (lang === 'vi' ? 'Chưa gắn mục tiêu' : 'No goal'),
          taskTitle: t.title,
          dueDate: t.dueDate as string,
          status: t.status,
        })),
    [store.tasks, goalTitleById, lang]
  );

  const handleAddStudyItem = (e: React.FormEvent) => {
    e.preventDefault();
    const course = newCourseName.trim();
    const title = newCourseTask.trim();
    if (!course || !title) return;
    const goal = store.goals.find((g) => g.title.toLowerCase() === course.toLowerCase());
    store.addTask({
      title,
      status: 'todo',
      priority: 'medium',
      categoryId: goal?.categoryId || 'study',
      goalId: goal?.id,
      dueDate: todayString(),
      notes: goal ? undefined : course,
    });
    setNewCourseName('');
    setNewCourseTask('');
  };

  // --- 4. Stress: today's check-in is the one the Health view reads ---
  const today = todayString();
  const todayWellness = store.wellness.find((w) => w.date === today);
  const stressLevel = todayWellness?.stressLevel ?? 3;

  const setStressLevel = (level: number) => {
    store.upsertWellness({
      date: today,
      stressLevel: level,
      energyLevel: todayWellness?.energyLevel ?? 3,
      sleepHours: todayWellness?.sleepHours ?? 7,
      note: todayWellness?.note,
    });
  };

  const [isBreathing, setIsBreathing] = useState(false);
  const [breathPhase, setBreathPhase] = useState<'Hít vào...' | 'Giữ hơi...' | 'Thở ra...'>('Hít vào...');

  useEffect(() => {
    let breathTimer: NodeJS.Timeout | null = null;
    if (isBreathing) {
      const phases: Array<'Hít vào...' | 'Giữ hơi...' | 'Thở ra...'> = ['Hít vào...', 'Giữ hơi...', 'Thở ra...'];
      let idx = 0;
      breathTimer = setInterval(() => {
        idx = (idx + 1) % 3;
        setBreathPhase(phases[idx]);
      }, 4000);
    }
    return () => {
      if (breathTimer) clearInterval(breathTimer);
    };
  }, [isBreathing]);

  if (!isOpen) return null;


  /**
   * Each tab here is a compact summary. The full module lives in a dedicated
   * view, so the drawer only links to it instead of duplicating the UI.
   */
  const renderFullModuleLink = (
    target: CalendarViewType,
    labelVi: string,
    labelEn: string
  ) => {
    if (!onNavigate) return null;
    return (
      <button
        onClick={() => {
          onNavigate(target);
          onClose();
        }}
        className="w-full flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/60 transition-colors cursor-pointer"
      >
        <span className="text-xs font-semibold">{lang === 'vi' ? labelVi : labelEn}</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/45 backdrop-blur-2xs select-none">
      <div className="bg-white dark:bg-[#1a1e24] rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-700 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Drawer Header with Multi-Hub Navigation Tabs */}
        <div className="px-5 py-3.5 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between bg-gray-50/70 dark:bg-gray-900/50">
          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 scrollbar-none">
            {[
              { id: 'sync', icon: RefreshCw, labelVi: 'Đồng bộ Google', labelEn: 'Google Sync' },
              { id: 'study', icon: GraduationCap, labelVi: 'Việc học tập', labelEn: 'Study' },
              { id: 'stress', icon: HeartPulse, labelVi: 'Chỉ số Stress', labelEn: 'Stress & Zen' },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as typeof activeTab)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-gray-600 dark:text-gray-300 hover:bg-gray-200/60 dark:hover:bg-gray-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{lang === 'vi' ? tab.labelVi : tab.labelEn}</span>
                </button>
              );
            })}
          </div>

          <button
            onClick={onClose}
            className="p-1 rounded-full hover:bg-gray-200 dark:hover:bg-[#242931] text-gray-400 hover:text-gray-600 cursor-pointer ml-2 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* TAB 1: GOOGLE SYNC */}
          {activeTab === 'sync' && (
            <div className="space-y-4">
              <div className="p-4 bg-blue-50/60 dark:bg-blue-950/30 rounded-2xl border border-blue-200 dark:border-blue-800 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-lg shadow-sm">
                    {user ? user.displayName?.[0] || user.email?.[0]?.toUpperCase() : 'G'}
                  </div>
                  <div>
                    <h4 className="font-semibold text-sm text-gray-900 dark:text-gray-100">
                      {user ? user.displayName || user.email : (lang === 'vi' ? 'Chưa kết nối tài khoản Google' : 'No Google account linked')}
                    </h4>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {user ? user.email : (lang === 'vi' ? 'Đăng nhập để đồng bộ trực tiếp với Google Calendar' : 'Sign in to sync with Google Calendar')}
                    </p>
                  </div>
                </div>

                {user ? (
                  <button
                    onClick={onGoogleSignOut}
                    className="flex items-center gap-1.5 px-3.5 py-2 border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg text-xs font-medium text-gray-700 dark:text-gray-200 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{lang === 'vi' ? 'Đăng xuất' : 'Sign out'}</span>
                  </button>
                ) : (
                  <button
                    onClick={onGoogleSignIn}
                    className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-[#242931] text-gray-800 dark:text-gray-100 font-medium text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 48 48">
                      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                    </svg>
                    <span>{lang === 'vi' ? 'Đăng nhập bằng Google' : 'Sign in with Google'}</span>
                  </button>
                )}
              </div>

              {/* Sync Action Bar */}
              <div className="p-4 rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-semibold text-gray-800 dark:text-gray-100">
                      {lang === 'vi' ? 'Đồng bộ hóa 2 chiều với Google Calendar' : '2-Way Google Calendar Synchronization'}
                    </h4>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                      {lang === 'vi'
                        ? 'Tải các sự kiện từ Google Lịch và tự động đẩy sự kiện mới lên đám mây.'
                        : 'Pull latest events from Google Calendar and push new changes to the cloud.'}
                    </p>
                  </div>
                  <button
                    onClick={onSyncGoogleCalendar}
                    disabled={isSyncing}
                    className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors cursor-pointer shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                    <span>{isSyncing ? (lang === 'vi' ? 'Đang đồng bộ...' : 'Syncing...') : (lang === 'vi' ? 'Đồng bộ ngay' : 'Sync now')}</span>
                  </button>
                </div>

                {lastSyncedTime && (
                  <div className="flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium pt-2 border-t border-gray-100 dark:border-gray-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{lang === 'vi' ? `Lần đồng bộ gần nhất: ${lastSyncedTime}` : `Last synced: ${lastSyncedTime}`}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: STUDY & ACADEMIC TRACKER */}
          {activeTab === 'study' && (
            <div className="space-y-4">
              {renderFullModuleLink(
                'tasks',
                'Mở công việc & mục tiêu đầy đủ (deadline, ưu tiên, tiến độ)',
                'Open the full tasks & goals board (deadlines, priority, progress)'
              )}
              <form onSubmit={handleAddStudyItem} className="p-3 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 flex gap-2">
                <input
                  type="text"
                  value={newCourseName}
                  onChange={(e) => setNewCourseName(e.target.value)}
                  placeholder={lang === 'vi' ? 'Môn học (VD: Trí tuệ Nhân tạo)' : 'Course...'}
                  className="w-1/3 text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900"
                />
                <input
                  type="text"
                  value={newCourseTask}
                  onChange={(e) => setNewCourseTask(e.target.value)}
                  placeholder={lang === 'vi' ? 'Nội dung bài tập / ôn thi...' : 'Assignment...'}
                  className="flex-1 text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </form>

              <div className="space-y-2.5">
                {studyItems.map((st) => (
                  <div key={st.id} className="p-3 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-purple-600 dark:text-purple-400 uppercase">
                        {st.courseName}
                      </span>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                        st.status === 'completed'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                      }`}>
                        {st.status === 'completed' ? (lang === 'vi' ? 'Đã hoàn thành' : 'Done') : (lang === 'vi' ? 'Đang thực hiện' : 'In progress')}
                      </span>
                    </div>

                    <h5 className="text-xs font-semibold text-gray-800 dark:text-gray-100">
                      {st.taskTitle}
                    </h5>

                    <div className="flex items-center justify-between text-[11px] text-gray-400">
                      <span>{lang === 'vi' ? `Hạn chót: ${st.dueDate}` : `Due: ${st.dueDate}`}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 5: STRESS & MENTAL WELLNESS */}
          {activeTab === 'stress' && (
            <div className="space-y-4">
              {renderFullModuleLink(
                'health',
                'Mở bảng sức khỏe đầy đủ (cân nặng, calo, macros, tập luyện, Google Health)',
                'Open the full health dashboard (weight, calories, macros, workouts, Google Health)'
              )}
              {/* Daily Stress Check-in */}
              <div className="p-4 bg-linear-to-br from-rose-50 to-orange-50 dark:from-rose-950/40 dark:to-orange-950/40 rounded-2xl border border-rose-200 dark:border-rose-900 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-rose-800 dark:text-rose-300 uppercase">
                    {lang === 'vi' ? 'Đánh giá mức độ áp lực hôm nay' : 'Daily Stress Level'}
                  </span>
                  <span className="text-sm font-bold font-mono">
                    {stressLevel === 1 ? '🌿 Thư thái (1/5)' : stressLevel === 2 ? '😊 Nhẹ nhàng (2/5)' : stressLevel === 3 ? '😐 Bình thường (3/5)' : stressLevel === 4 ? '⚡ Áp lực (4/5)' : '🔥 Quá tải (5/5)'}
                  </span>
                </div>

                {/* Level selector buttons */}
                <div className="grid grid-cols-5 gap-2">
                  {[1, 2, 3, 4, 5].map((lvl) => (
                    <button
                      key={lvl}
                      onClick={() => setStressLevel(lvl)}
                      className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        stressLevel === lvl
                          ? 'bg-rose-600 text-white shadow-md scale-105'
                          : 'bg-white/80 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-white'
                      }`}
                    >
                      {lvl === 1 ? '🌿 1' : lvl === 2 ? '😊 2' : lvl === 3 ? '😐 3' : lvl === 4 ? '⚡ 4' : '🔥 5'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Guided Breathing Box */}
              <div className="p-5 bg-teal-50/60 dark:bg-teal-950/40 rounded-2xl border border-teal-200 dark:border-teal-800 text-center space-y-3">
                <span className="text-xs font-bold text-teal-800 dark:text-teal-300 uppercase">
                  {lang === 'vi' ? 'Bài tập thở thư giãn 4-4-4 (Box Breathing)' : '4-4-4 Box Breathing Exercise'}
                </span>

                <div className="h-28 flex items-center justify-center">
                  <div
                    className={`w-20 h-20 rounded-full bg-teal-500 text-white font-bold text-xs flex items-center justify-center shadow-lg transition-transform duration-1000 ${
                      isBreathing ? 'scale-125 animate-pulse' : 'scale-100'
                    }`}
                  >
                    {isBreathing ? breathPhase : 'Bắt đầu'}
                  </div>
                </div>

                <button
                  onClick={() => setIsBreathing(!isBreathing)}
                  className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-semibold cursor-pointer shadow-xs"
                >
                  {isBreathing ? (lang === 'vi' ? 'Dừng bài tập' : 'Stop') : (lang === 'vi' ? 'Bắt đầu thư giãn 2 phút' : 'Start 2-min Breath')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

