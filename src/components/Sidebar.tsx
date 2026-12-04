import { ZenoxMark } from './ZenoxMark';
import './zenoxWorkspace.css';
import React, { useState } from 'react';
import {
  ExternalLink,
  LayoutDashboard,
  Compass,
  Calendar as CalendarIcon,
  CheckSquare,
  Timer,
  HeartPulse,
  Wallet,
  BarChart3,
  Settings,
  LogOut,
  LogIn,
  ChevronDown,
  ChevronRight,
  Plus,
  X,
  Check,
  CalendarCheck2,
  Apple,
} from 'lucide-react';
import { CalendarCategory, CalendarViewType, EventType } from '../types/calendar';
import { formatDateString, getMonthDays } from '../utils/calendarUtils';

interface SidebarProps {
  currentDate: Date;
  onSelectDate: (date: Date) => void;
  isOpen: boolean;
  onCloseMobile: () => void;
  categories: CalendarCategory[];
  onToggleCategory: (id: string) => void;
  onAddCategory: (name: string, color: string) => void;
  onDeleteCategory: (id: string) => void;
  onOpenCreateModal: (type?: EventType) => void;
  lang: 'vi' | 'en';
  onViewChange?: (view: CalendarViewType) => void;
  currentView?: CalendarViewType;
  onOpenSettings?: () => void;
  onOpenCloudSync?: () => void;
  onGoogleSignIn?: () => Promise<void>;
  onLogout?: () => void;
  userEmail?: string;
  isLoggedInGoogle?: boolean;
}

interface NavItemConfig {
  id: CalendarViewType;
  icon: React.ElementType;
  labelVi: string;
  labelEn: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentDate,
  onSelectDate,
  isOpen,
  onCloseMobile,
  categories,
  onToggleCategory,
  onAddCategory,
  onDeleteCategory,
  onOpenCreateModal,
  lang,
  onViewChange,
  currentView = 'dashboard',
  onOpenSettings,
  onOpenCloudSync,
  onGoogleSignIn,
  onLogout,
  userEmail,
  isLoggedInGoogle = false,
}) => {
  const [showCalendarCategories, setShowCalendarCategories] = useState(true);
  const [showMiniCalendar, setShowMiniCalendar] = useState(false);
  const [miniYear, setMiniYear] = useState<number>(currentDate.getFullYear());
  const [miniMonth, setMiniMonth] = useState<number>(currentDate.getMonth());

  const isCalendarActive =
    currentView === 'month' ||
    currentView === 'week' ||
    currentView === 'day' ||
    currentView === 'fourDay' ||
    currentView === 'year' ||
    currentView === 'schedule';

  const navItems: NavItemConfig[] = [
    {
      id: 'dashboard',
      icon: LayoutDashboard,
      labelVi: 'Tổng quan',
      labelEn: 'Dashboard',
    },
    {
      id: 'month',
      icon: CalendarIcon,
      labelVi: 'Lịch trình',
      labelEn: 'Calendar',
    },
    {
      id: 'tasks',
      icon: CheckSquare,
      labelVi: 'Công việc & Mục tiêu',
      labelEn: 'Tasks & Goals',
    },
    {
      id: 'focus',
      icon: Timer,
      labelVi: 'Đồng hồ tập trung',
      labelEn: 'Focus & Timer',
    },
    {
      id: 'health',
      icon: HeartPulse,
      labelVi: 'Sức khỏe & Macro',
      labelEn: 'Health & Macro',
    },
    {
      id: 'finance',
      icon: Wallet,
      labelVi: 'Quản lý Tài chính',
      labelEn: 'Finance',
    },
    {
      id: 'analytics',
      icon: BarChart3,
      labelVi: 'Báo cáo & Phân tích',
      labelEn: 'Analytics',
    },
  ];

  const handlePrevMiniMonth = () => {
    if (miniMonth === 0) {
      setMiniMonth(11);
      setMiniYear(miniYear - 1);
    } else {
      setMiniMonth(miniMonth - 1);
    }
  };

  const handleNextMiniMonth = () => {
    if (miniMonth === 11) {
      setMiniMonth(0);
      setMiniYear(miniYear + 1);
    } else {
      setMiniMonth(miniMonth + 1);
    }
  };

  const miniMonthDays = getMonthDays(miniYear, miniMonth, false);
  const selectedDateStr = formatDateString(currentDate);

  const monthNamesVi = [
    'Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6',
    'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12'
  ];
  const monthNamesEn = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  if (!isOpen) return null;

  return (
    <>
      {/* Mobile backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-40 lg:hidden"
        onClick={onCloseMobile}
        aria-hidden="true"
      />

      <aside className="fixed lg:static top-0 bottom-0 left-0 w-64 zenox-workspace-sidebar z-50 lg:z-auto flex flex-col justify-between p-4 sm:p-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] lg:pt-5 lg:pb-5 shrink-0 select-none shadow-lg lg:shadow-none overflow-y-auto">
        {/* Top: Brand Header & Primary Navigation */}
        <div className="space-y-6">
          {/* Brand header */}
          <div className="space-y-2.5 px-1">
            <div className="flex items-center justify-between">
              <button type="button" className="zenox-workspace-brand cursor-pointer"
                aria-label={lang === 'vi' ? 'Zenox · Tổng quan' : 'Zenox · Dashboard'}
                onClick={() => {
                  onViewChange?.('dashboard');
                  if (window.innerWidth < 1024) onCloseMobile();
                }}>
                <ZenoxMark />
                <span>ZENOX</span>
              </button>

              <button
                onClick={onCloseMobile}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 lg:hidden cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Primary Navigation List */}
          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.id === 'month' ? isCalendarActive : currentView === item.id;

              return (
                <button
                  key={item.id}
                  onClick={() => {
                    if (onViewChange) {
                      onViewChange(item.id);
                    }
                    if (window.innerWidth < 1024) {
                      onCloseMobile();
                    }
                  }}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  className="zenox-workspace-link flex w-full items-center gap-3 px-3 text-left text-sm font-medium transition-colors cursor-pointer"
                >
                  <Icon size={17} className="shrink-0" aria-hidden="true" />
                  <span className="truncate">{lang === 'vi' ? item.labelVi : item.labelEn}</span>
                </button>
              );
            })}
          </nav>

          {/* Calendar Categories Sub-list when calendar view is active */}
          {isCalendarActive && (
            <div className="pt-2 border-t border-white/[0.08] space-y-2">
              <div
                onClick={() => setShowCalendarCategories(!showCalendarCategories)}
                className="flex items-center justify-between px-2 text-xs font-bold uppercase tracking-wider text-slate-400 hover:text-slate-300 cursor-pointer"
              >
                <span>{lang === 'vi' ? 'Lịch của tôi' : 'My Calendars'}</span>
                {showCalendarCategories ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </div>

              {showCalendarCategories && (
                <div className="space-y-1 max-h-36 overflow-y-auto px-1">
                  {categories.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => onToggleCategory(c.id)}
                      className="w-full flex items-center gap-2 px-2 py-1 rounded-lg text-xs font-medium text-slate-300 hover:bg-white/[0.05] transition-colors text-left cursor-pointer"
                    >
                      <div
                        className="w-3.5 h-3.5 rounded flex items-center justify-center transition-colors border"
                        style={{
                          backgroundColor: c.visible ? c.color : 'transparent',
                          borderColor: c.color,
                        }}
                      >
                        {c.visible && <Check className="w-2.5 h-2.5 text-white stroke-[3]" />}
                      </div>
                      <span className="truncate">{lang === 'vi' ? c.nameVi : c.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom: Settings & Logout */}
        <div className="space-y-1.5 pt-3 border-t border-white/[0.08]">
          {isLoggedInGoogle && userEmail && (
            <div className="px-3 py-2.5 rounded-xl bg-gradient-to-r from-white/[0.04] to-white/[0.02] border border-white/[0.08] hover:border-white/15 flex items-center gap-2.5 mb-2 transition-all duration-300 group shadow-[0_2px_12px_rgba(0,0,0,0.3)]">
              <div className="relative">
                <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-rose-600 via-rose-500 to-pink-500 flex items-center justify-center text-[11px] font-bold text-white shadow-[0_0_12px_rgba(244,63,94,0.45)] group-hover:scale-105 transition-transform duration-200 shrink-0">
                  {userEmail[0].toUpperCase()}
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-[#080205] shadow-[0_0_6px_#10b981]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-medium text-slate-200 truncate font-mono" title={userEmail}>
                  {userEmail}
                </div>
                <div className="text-[9px] text-emerald-400/90 font-mono flex items-center gap-1">
                  <span className="w-1 h-1 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Active Session</span>
                </div>
              </div>
            </div>
          )}

          <button
            onClick={() => onOpenSettings && onOpenSettings()}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-white/[0.04] border border-transparent hover:border-white/[0.06] hover:translate-x-1 transition-all duration-200 cursor-pointer group"
          >
            <div className="flex items-center gap-3">
              <div className="w-7 h-7 rounded-lg bg-white/[0.03] border border-white/[0.05] group-hover:border-white/10 group-hover:bg-white/[0.08] flex items-center justify-center text-slate-400 group-hover:text-white transition-all">
                <Settings className="w-3.5 h-3.5 group-hover:rotate-45 transition-transform duration-300" />
              </div>
              <span>{lang === 'vi' ? 'Cài đặt' : 'Settings'}</span>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-slate-500 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200" />
          </button>

          <button
            onClick={() => {
              if (onLogout) {
                onLogout();
              } else if (onOpenCloudSync) {
                onOpenCloudSync();
              }
            }}
            title={lang === 'vi' ? 'Đăng xuất khỏi hệ thống' : 'Logout from workspace'}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 hover:translate-x-1 transition-all duration-200 cursor-pointer group"
          >
            <div className="flex items-center gap-3">
              <div className="w-7 h-7 rounded-lg bg-white/[0.03] border border-white/[0.05] group-hover:border-rose-500/30 group-hover:bg-rose-500/15 flex items-center justify-center text-slate-400 group-hover:text-rose-400 transition-all">
                <LogOut className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform duration-200" />
              </div>
              <span>{lang === 'vi' ? 'Đăng xuất' : 'Logout'}</span>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-rose-500/50 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200" />
          </button>

          {/* Dev Attribution */}
          <div className="pt-2 px-1 text-center select-none">
            <div className="text-[10px] font-mono font-semibold text-rose-400/90 tracking-wider flex items-center justify-center gap-1.5">
              <span className="w-1 h-1 rounded-full bg-rose-500 animate-pulse shadow-[0_0_6px_#f43f5e]" />
              <span>Dev By Zenox Development</span>
            </div>
            <div className="text-[9px] font-mono text-zinc-500 mt-0.5">
              ZENOX OS Core · Vault Encrypted
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};
