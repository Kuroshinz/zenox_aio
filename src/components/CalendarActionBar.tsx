import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Filter,
  Check,
  Undo,
  Redo,
  Calendar as CalIcon,
  Sparkles,
  RotateCcw,
} from 'lucide-react';
import { CalendarCategory, CalendarViewType, EventType } from '../types/calendar';

interface CalendarActionBarProps {
  currentDate: Date;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  onTodayPanel?: () => void;
  view: CalendarViewType;
  onViewChange: (view: CalendarViewType) => void;
  lang: 'vi' | 'en';
  categories: CalendarCategory[];
  onToggleCategory: (id: string) => void;
  onAddCategory?: (name: string, color: string) => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onOpenCreateModal: (type?: EventType) => void;
  onCleanData?: () => void;
  onResetCalendar?: () => void;
  weekStartsOnMonday?: boolean;
  onToggleWeekStart?: () => void;
  eventTypeFilter?: EventType | 'all';
  onChangeEventTypeFilter?: (type: EventType | 'all') => void;
}

export const CalendarActionBar: React.FC<CalendarActionBarProps> = ({
  currentDate,
  onPrev,
  onNext,
  onToday,
  onTodayPanel,
  view,
  onViewChange,
  lang,
  categories,
  onToggleCategory,
  onAddCategory,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onOpenCreateModal,
  onCleanData,
  onResetCalendar,
  weekStartsOnMonday = false,
  onToggleWeekStart,
  eventTypeFilter = 'all',
  onChangeEventTypeFilter,
}) => {
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#2563EB');

  const monthNamesVi = [
    'Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6',
    'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12',
  ];
  const monthNamesEn = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  const currentMonthName =
    lang === 'vi'
      ? monthNamesVi[currentDate.getMonth()]
      : monthNamesEn[currentDate.getMonth()];
  const currentYear = currentDate.getFullYear();

  const calViewOptions: { id: CalendarViewType; labelVi: string; labelEn: string }[] = [
    { id: 'month', labelVi: 'Tháng', labelEn: 'Month' },
    { id: 'week', labelVi: 'Tuần', labelEn: 'Week' },
    { id: 'day', labelVi: 'Ngày', labelEn: 'Day' },
    { id: 'schedule', labelVi: 'Lịch biểu', labelEn: 'Schedule' },
    { id: 'year', labelVi: 'Năm', labelEn: 'Year' },
  ];

  const handleAddCategorySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim() || !onAddCategory) return;
    onAddCategory(newCatName.trim(), newCatColor);
    setNewCatName('');
    setShowNewCategory(false);
  };

  return (
    <div className="zenox-calendar-action-bar zenox-calendar-glass flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5 sm:gap-3 px-3 sm:px-6 py-2.5 sm:py-3.5 border-b rounded-t-2xl shadow-sm">
      {/* Left: Date navigation */}
      <div className="flex items-center justify-between sm:justify-start gap-2 sm:gap-3 flex-wrap">
        <h2 className="text-base sm:text-xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <CalIcon className="w-4 h-4 sm:w-5 sm:h-5 text-rose-500 dark:text-rose-400 shrink-0" />
          <span>{currentMonthName} {currentYear}</span>
        </h2>

        <div className="flex items-center gap-1 bg-white/[0.04] dark:bg-white/[0.04] p-1 rounded-full border border-white/[0.12] shadow-[0_4px_20px_rgba(0,0,0,0.25)] backdrop-blur-2xl">
          <button
            onClick={onToday}
            className="px-3 py-1 text-xs font-bold text-slate-800 dark:text-white hover:bg-slate-500/10 rounded-full transition-colors cursor-pointer"
          >
            {lang === 'vi' ? 'Hôm nay' : 'Today'}
          </button>
          <button
            onClick={onPrev}
            title={lang === 'vi' ? 'Thời gian trước' : 'Previous'}
            className="p-1.5 text-slate-300 hover:text-white hover:bg-white/[0.1] rounded-full transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={onNext}
            title={lang === 'vi' ? 'Thời gian tới' : 'Next'}
            className="p-1.5 text-slate-300 hover:text-white hover:bg-white/[0.1] rounded-full transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        {onTodayPanel && <button type="button" onClick={onTodayPanel}
          className="hidden md:inline-flex rounded-xl border border-slate-500/25 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-white">
          {lang === 'vi' ? 'Lịch hôm nay & nhắc lịch' : 'Today & reminders'}
        </button>}

        {/* Week Start Toggle (Monday vs Sunday) */}
        {onToggleWeekStart && (view === 'month' || view === 'week') && (
          <button
            onClick={onToggleWeekStart}
            title={
              lang === 'vi'
                ? weekStartsOnMonday
                  ? 'Tuần bắt đầu từ Thứ 2 (bấm để đổi sang Chủ Nhật)'
                  : 'Tuần bắt đầu từ Chủ Nhật (bấm để đổi sang Thứ 2)'
                : weekStartsOnMonday
                  ? 'Week starts Monday (click for Sunday)'
                  : 'Week starts Sunday (click for Monday)'
            }
            className="px-2.5 py-1 text-[11px] font-mono font-bold rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.12] text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            {weekStartsOnMonday ? (lang === 'vi' ? 'T2–CN' : 'Mon–Sun') : (lang === 'vi' ? 'CN–T7' : 'Sun–Sat')}
          </button>
        )}

        {/* Undo / Redo */}
        {(canUndo || canRedo) && (
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700/60">
            {canUndo && (
              <button
                onClick={onUndo}
                title={lang === 'vi' ? 'Hoàn tác (Ctrl+Z)' : 'Undo (Ctrl+Z)'}
                className="p-1 text-rose-600 dark:text-rose-400 hover:bg-white dark:hover:bg-slate-700 rounded-md transition-colors cursor-pointer"
              >
                <Undo className="w-3.5 h-3.5" />
              </button>
            )}
            {canRedo && (
              <button
                onClick={onRedo}
                title={lang === 'vi' ? 'Làm lại (Ctrl+Shift+Z)' : 'Redo (Ctrl+Shift+Z)'}
                className="p-1 text-rose-600 dark:text-rose-400 hover:bg-white dark:hover:bg-slate-700 rounded-md transition-colors cursor-pointer"
              >
                <Redo className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Right: View Pills + Category Filter + Add Event */}
      <div className="flex items-center gap-2 flex-wrap justify-between lg:justify-end">
        {/* View Switcher segment */}
        <div className="flex items-center bg-white/[0.04] dark:bg-white/[0.04] p-1 sm:p-1.5 rounded-full border border-white/[0.12] shadow-[0_8px_24px_rgba(0,0,0,0.35)] backdrop-blur-2xl gap-0.5 sm:gap-1 overflow-x-auto max-w-full scrollbar-none">
          {calViewOptions.map((opt) => (
            <button
              key={opt.id}
              onClick={() => onViewChange(opt.id)}
              className={`px-2.5 sm:px-3.5 py-1 sm:py-1.5 text-[11px] sm:text-xs font-bold rounded-full transition-all duration-200 cursor-pointer whitespace-nowrap shrink-0 ${
                view === opt.id
                  ? 'bg-white text-slate-950 shadow-[0_2px_12px_rgba(255,255,255,0.4)] font-extrabold'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              {lang === 'vi' ? opt.labelVi : opt.labelEn}
            </button>
          ))}
        </div>

        {/* Filter Categories Popover */}
        <div className="relative">
          <button
            onClick={() => setShowFilterDropdown(!showFilterDropdown)}
            title={lang === 'vi' ? 'Bộ lọc lịch' : 'Filter calendars'}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
              showFilterDropdown
                ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border-rose-300 dark:border-rose-800 shadow-xs'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{lang === 'vi' ? 'Bộ lọc lịch' : 'Filter'}</span>
          </button>

          {showFilterDropdown && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={() => setShowFilterDropdown(false)}
              />
              <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-3 z-40">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-700/60">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    {lang === 'vi' ? 'Lịch của tôi' : 'My Calendars'}
                  </span>
                  {onAddCategory && (
                    <button
                      onClick={() => setShowNewCategory(!showNewCategory)}
                      className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer flex items-center gap-0.5"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{lang === 'vi' ? 'Thêm' : 'Add'}</span>
                    </button>
                  )}
                </div>

                {showNewCategory && (
                  <form onSubmit={handleAddCategorySubmit} className="mb-2 p-2 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-700">
                    <input
                      type="text"
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder={lang === 'vi' ? 'Tên danh mục mới...' : 'New calendar name...'}
                      className="w-full text-xs px-2 py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md mb-2 text-slate-800 dark:text-slate-100 focus:outline-hidden focus:ring-1 focus:ring-rose-500"
                      autoFocus
                    />
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="color"
                        value={newCatColor}
                        onChange={(e) => setNewCatColor(e.target.value)}
                        className="w-6 h-6 rounded cursor-pointer border-0 p-0"
                      />
                      <button
                        type="submit"
                        className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-md text-xs font-semibold cursor-pointer"
                      >
                        {lang === 'vi' ? 'Lưu' : 'Save'}
                      </button>
                    </div>
                  </form>
                )}

                <div className="space-y-1 max-h-48 overflow-y-auto">
                  {categories.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => onToggleCategory(c.id)}
                      className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700/60 transition-colors text-left cursor-pointer"
                    >
                      <div
                        className="w-4 h-4 rounded-md flex items-center justify-center transition-colors border"
                        style={{
                          backgroundColor: c.visible ? c.color : 'transparent',
                          borderColor: c.color,
                        }}
                      >
                        {c.visible && <Check className="w-3 h-3 text-white stroke-[3]" />}
                      </div>
                      <span className="text-xs text-slate-700 dark:text-slate-200 font-medium truncate">
                        {lang === 'vi' ? c.nameVi : c.name}
                      </span>
                    </button>
                  ))}
                </div>

                {onChangeEventTypeFilter && (
                  <div className="pt-2.5 mt-2.5 border-t border-slate-100 dark:border-slate-700/60">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                      {lang === 'vi' ? 'Loại mục' : 'Item Type'}
                    </span>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          { id: 'all', vi: 'Tất cả', en: 'All' },
                          { id: 'event', vi: 'Sự kiện', en: 'Events' },
                          { id: 'task', vi: 'Công việc', en: 'Tasks' },
                          { id: 'reminder', vi: 'Nhắc nhở', en: 'Reminders' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onChangeEventTypeFilter(opt.id)}
                          className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                            eventTypeFilter === opt.id
                              ? 'bg-rose-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-700/60 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {lang === 'vi' ? opt.vi : opt.en}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Nút lọc sạch dữ liệu ảo & trùng lặp */}
        {onCleanData && (
          <button
            onClick={onCleanData}
            title={lang === 'vi' ? 'Lọc sạch dữ liệu ảo & gộp sự kiện trùng lặp' : 'Clean fake data & duplicate events'}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/10 text-amber-700 dark:text-amber-400 hover:bg-amber-500/20 rounded-xl text-xs font-semibold border border-amber-500/30 transition-all cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span className="hidden sm:inline">{lang === 'vi' ? 'Lọc sạch lịch' : 'Clean Calendar'}</span>
          </button>
        )}

        {/* Nút Reset lịch lại từ đầu (2 bước xác nhận an toàn trên mobile & desktop) */}
        {onResetCalendar && (
          confirmReset ? (
            <div className="flex items-center gap-1 px-2 py-1 rounded-xl bg-rose-500/15 border border-rose-500/40">
              <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-300 px-1">
                {lang === 'vi' ? 'Reset lịch?' : 'Reset all?'}
              </span>
              <button
                type="button"
                onClick={() => {
                  onResetCalendar();
                  setConfirmReset(false);
                }}
                className="px-2 py-0.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
              >
                {lang === 'vi' ? 'Xác nhận' : 'Confirm'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2 py-0.5 rounded-lg bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer"
              >
                {lang === 'vi' ? 'Hủy' : 'Cancel'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              title={lang === 'vi' ? 'Xóa toàn bộ sự kiện để đặt lịch lại từ đầu' : 'Reset calendar from scratch'}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-500/10 text-rose-600 dark:text-rose-300 hover:bg-rose-500/20 rounded-xl text-xs font-semibold border border-rose-500/30 transition-all cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{lang === 'vi' ? 'Reset lịch' : 'Reset'}</span>
            </button>
          )
        )}

        {/* + Thêm sự kiện */}
        <button
          onClick={() => onOpenCreateModal('event')}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-all cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{lang === 'vi' ? 'Thêm sự kiện' : 'Add Event'}</span>
        </button>
      </div>
    </div>
  );
};

