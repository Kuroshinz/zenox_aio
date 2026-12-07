import React, { useEffect, useRef, useState } from 'react';
import { X, Download, Upload, RotateCcw, Volume2, CheckCircle2 } from 'lucide-react';
import { CalendarEvent } from '../types/calendar';
import { exportToIcs, parseIcsContent } from '../utils/calendarUtils';
import {
  buildProductivityBackup,
  parseProductivityBackup,
  prepareProductivityRestore,
  ProductivityBackup,
  ProductivitySnapshotData,
} from '../utils/productivityBackup';
import { playNotificationSound } from '../utils/sound';
import { FitnessCsvExport } from './FitnessCsvExport';

function downloadFile(content: string, filename: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface ExportImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  events: CalendarEvent[];
  onImportEvents: (newEvents: CalendarEvent[]) => void;
  onResetEvents: () => void;
  onExportProductivityBackup?: () => ProductivitySnapshotData;
  onImportProductivityBackup?: (data: ProductivitySnapshotData) => void;
  lang: 'vi' | 'en';
}

export const ExportImportModal: React.FC<ExportImportModalProps> = ({
  isOpen,
  onClose,
  events,
  onImportEvents,
  onResetEvents,
  onExportProductivityBackup,
  onImportProductivityBackup,
  lang,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const productivityInputRef = useRef<HTMLInputElement>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [pendingBackup, setPendingBackup] = useState<{ fileName: string; data: ProductivityBackup } | null>(null);
  const [backupError, setBackupError] = useState('');
  const [confirmResetSample, setConfirmResetSample] = useState(false);
  const fileRead = useRef(0);
  useEffect(() => {
    if (!isOpen) {
      fileRead.current++;
      setPendingBackup(null);
      setBackupError('');
      setConfirmResetSample(false);
    }
    return () => { fileRead.current++; };
  }, [isOpen]);

  if (!isOpen) return null;

  const restoreData = pendingBackup ? prepareProductivityRestore(pendingBackup.data, onExportProductivityBackup?.()) : null;
  const skippedRecords = pendingBackup && restoreData
    ? (['tasks', 'goals', 'plannedSessions', 'workoutSessions', 'meals', 'bodyPoints'] as const).reduce((sum, key) =>
      sum + (pendingBackup.data[key]?.length ?? 0) - (restoreData[key]?.length ?? 0), 0)
    : 0;

  const showNotification = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  const handleExportIcs = () => {
    downloadFile(exportToIcs(events), `google-calendar-export-${new Date().toISOString().split('T')[0]}.ics`, 'text/calendar;charset=utf-8');
    showNotification(lang === 'vi' ? 'Đã tải xuống tệp .ics thành công!' : 'ICS file downloaded successfully!');
  };

  const handleExportProductivity = () => {
    if (!onExportProductivityBackup) return;
    const backup = buildProductivityBackup(onExportProductivityBackup());
    downloadFile(JSON.stringify(backup, null, 2), `productivity-backup-${new Date().toISOString().split('T')[0]}.json`, 'application/json');
    showNotification(
      lang === 'vi' ? 'Đã tải xuống bản sao lưu năng suất!' : 'Productivity backup downloaded!'
    );
  };

  const stageBackup = (data: ProductivityBackup | null, fileName: string) => {
    if (!data || !onImportProductivityBackup) {
      setBackupError(lang === 'vi' ? 'Tệp sao lưu không hợp lệ hoặc chưa được hỗ trợ.' : 'The backup is invalid or unsupported.');
      return;
    }
    setPendingBackup({ fileName, data });
  };

  const handleProductivityFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const current = ++fileRead.current;
    setPendingBackup(null);
    setBackupError('');
    try {
      const backup = parseProductivityBackup(JSON.parse(await file.text()));
      if (current === fileRead.current) stageBackup(backup, file.name);
    } catch {
      if (current === fileRead.current) setBackupError(lang === 'vi' ? 'Không đọc được tệp JSON.' : 'Could not read the JSON file.');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const current = ++fileRead.current;
    setPendingBackup(null);
    setBackupError('');
    const reader = new FileReader();
    reader.onload = (event) => {
      if (current !== fileRead.current) return;
      const content = event.target?.result as string;
      if (!content) return;

      try {
        if (file.name.toLowerCase().endsWith('.json')) {
          const parsed = JSON.parse(content);
          const productivityBackup = parseProductivityBackup(parsed);
          if (productivityBackup || parsed?.kind === 'productivity-backup') {
            stageBackup(productivityBackup, file.name);
            return;
          }
          if (Array.isArray(parsed)) {
            onImportEvents(parsed);
            showNotification(lang === 'vi' ? `Đã nhập ${parsed.length} sự kiện từ JSON!` : `Imported ${parsed.length} events from JSON!`);
          }
        } else {
          // Assume .ics
          const parsedPartial = parseIcsContent(content);
          if (parsedPartial.length > 0) {
            const completedEvents: CalendarEvent[] = parsedPartial.map((p, idx) => ({
              id: p.id || `imported-${Date.now()}-${idx}`,
              title: p.title || 'Sự kiện nhập',
              description: p.description,
              location: p.location,
              startDate: p.startDate || new Date().toISOString().split('T')[0],
              startTime: p.startTime || '09:00',
              endDate: p.endDate || p.startDate || new Date().toISOString().split('T')[0],
              endTime: p.endTime || '10:00',
              allDay: p.allDay || false,
              calendarId: 'personal',
              color: '#039BE5',
              meetUrl: p.meetUrl,
              type: 'event',
              createdAt: Date.now(),
            }));
            onImportEvents(completedEvents);
            showNotification(lang === 'vi' ? `Đã nhập ${completedEvents.length} sự kiện từ .ics!` : `Imported ${completedEvents.length} events from .ics!`);
          } else {
            setBackupError(lang === 'vi' ? 'Không thể đọc dữ liệu sự kiện từ tệp này.' : 'Could not parse events from this file.');
          }
        }
      } catch (err) {
        setBackupError(lang === 'vi' ? 'Lỗi khi đọc tệp.' : 'Error reading file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/45 backdrop-blur-2xs">
      <div role="dialog" aria-modal="true" aria-labelledby="data-settings-title" className="bg-white dark:bg-[#1a1e24] rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-700 w-full max-w-md max-h-[94dvh] overflow-y-auto animate-in fade-in zoom-in-95">
        <div className="px-5 py-3.5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
          <h3 id="data-settings-title" className="text-base font-bold text-gray-800 dark:text-gray-100">
            {lang === 'vi' ? 'Dữ liệu & Cài đặt' : 'Data & Settings'}
          </h3>
          <button
            onClick={onClose}
            aria-label={lang === 'vi' ? 'Đóng cài đặt dữ liệu' : 'Close data settings'}
            className="p-1 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-400 hover:text-gray-600 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {successMsg && (
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Export to .ICS */}
          <div className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/40 flex items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-semibold text-gray-800 dark:text-gray-200">
                {lang === 'vi' ? 'Xuất tệp iCalendar (.ics)' : 'Export iCalendar (.ics)'}
              </h4>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                {lang === 'vi'
                  ? 'Đồng bộ với Google Calendar thực, Outlook, Apple Calendar'
                  : 'Compatible with Google Calendar, Outlook, Apple Calendar'}
              </p>
            </div>
            <button
              onClick={handleExportIcs}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-medium shadow-xs transition-colors cursor-pointer shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{lang === 'vi' ? 'Xuất' : 'Export'}</span>
            </button>
          </div>

          {/* Import .ICS or JSON */}
          <div className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/40 flex items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-semibold text-gray-800 dark:text-gray-200">
                {lang === 'vi' ? 'Nhập tệp (.ics hoặc .json)' : 'Import (.ics or .json)'}
              </h4>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                {lang === 'vi' ? 'Thêm lịch từ tệp đã xuất từ trước' : 'Add events from existing backup'}
              </p>
            </div>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept=".ics,.json"
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-gray-700 hover:bg-gray-50 dark:hover:bg-gray-650 text-gray-700 dark:text-gray-200 border border-gray-300 dark:border-gray-600 rounded-lg text-xs font-medium shadow-xs transition-colors cursor-pointer shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{lang === 'vi' ? 'Nhập' : 'Import'}</span>
            </button>
          </div>

          {/* Test Sound Reminder Chime */}
          <div className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/40 flex items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-semibold text-gray-800 dark:text-gray-200">
                {lang === 'vi' ? 'Kiểm tra chuông báo' : 'Test Reminder Chime'}
              </h4>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                {lang === 'vi' ? 'Âm thanh thông báo khi đến giờ sự kiện' : 'Pleasant audio notification chime'}
              </p>
            </div>
            <button
              onClick={() => playNotificationSound()}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium shadow-xs transition-colors cursor-pointer shrink-0"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>{lang === 'vi' ? 'Thử' : 'Test'}</span>
            </button>
          </div>

          {/* Productivity JSON backup */}
          <div className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/40">
            <h4 className="text-xs font-semibold text-gray-800 dark:text-gray-200">
              {lang === 'vi' ? 'Sao lưu dữ liệu năng suất (.json)' : 'Productivity backup (.json)'}
            </h4>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
              {lang === 'vi'
                ? 'Công việc, mục tiêu, phiên tập trung, giao dịch, sức khỏe và ngân sách'
                : 'Tasks, goals, focus sessions, transactions, health and budget'}
            </p>
            <div className="flex items-center gap-2 mt-2.5">
              <button
                onClick={handleExportProductivity}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-medium shadow-xs transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{lang === 'vi' ? 'Xuất' : 'Export'}</span>
              </button>
              <input
                type="file"
                ref={productivityInputRef}
                onChange={handleProductivityFileChange}
                accept=".json"
                className="hidden"
              />
              <button
                onClick={() => productivityInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-gray-700 hover:bg-gray-50 dark:hover:bg-gray-650 text-gray-700 dark:text-gray-200 border border-gray-300 dark:border-gray-600 rounded-lg text-xs font-medium shadow-xs transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{lang === 'vi' ? 'Chọn bản sao lưu' : 'Choose backup'}</span>
              </button>
            </div>
          </div>

          {onExportProductivityBackup && <FitnessCsvExport lang={lang} getData={onExportProductivityBackup} onDownload={downloadFile} />}

          {backupError && <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">{backupError}</p>}
          {pendingBackup && restoreData && <section aria-labelledby="backup-preview-title" className="space-y-2 rounded-xl border border-amber-200 p-3 dark:border-amber-700/60">
            <h4 id="backup-preview-title" className="text-sm font-semibold">{lang === 'vi' ? 'Xem trước khôi phục' : 'Restore preview'}</h4>
            <p className="break-all text-xs text-slate-500 dark:text-slate-300">{pendingBackup.fileName}</p>
            <details open className="text-xs">
              <summary className="cursor-pointer font-semibold">{lang === 'vi' ? 'Nhóm dữ liệu sẽ được khôi phục' : 'Collections to restore'}</summary>
              <ul className="mt-2 grid grid-cols-2 gap-1">
                {[
                  [restoreData.tasks.length, 'công việc', 'tasks'], [restoreData.goals.length, 'mục tiêu', 'goals'],
                  [restoreData.sessions.length, 'phiên tập trung', 'focus sessions'], [restoreData.transactions.length, 'giao dịch', 'transactions'],
                  [restoreData.healthLogs.length, 'ngày sức khỏe', 'health days'], [restoreData.wellness.length, 'lần check-in', 'wellness check-ins'],
                  [restoreData.workouts.length, 'hoạt động sức khỏe', 'health activities'], [restoreData.habits?.length, 'thói quen', 'habits'],
                  [restoreData.workoutSessions?.length, 'buổi tập đã ghi', 'logged workouts'], [restoreData.plannedSessions?.length, 'buổi trong giáo án', 'workout plans'],
                  [restoreData.meals?.length, 'bữa ăn', 'meals'], [restoreData.bodyPoints?.length, 'lần đo', 'measurements'],
                  [restoreData.sportSessions?.length, 'buổi thể thao', 'sport sessions'], [restoreData.customExercises?.length, 'bài tập tự tạo', 'custom exercises'],
                  [restoreData.savedRoadmaps?.length, 'lộ trình cá nhân', 'saved roadmaps'], [restoreData.savedCtgRoadmaps?.length, 'lộ trình chu kỳ', 'periodized roadmaps'],
                  [restoreData.weeklyCheckins?.length, 'check-in tuần', 'weekly check-ins'],
                ].map(([count, viLabel, enLabel]) => count === undefined ? null : <li key={enLabel}>{count} {lang === 'vi' ? viLabel : enLabel}</li>)}
                <li>{lang === 'vi' ? 'Ngân sách và hồ sơ sức khỏe' : 'Budget and health profile'}</li>
                {restoreData.ctgProfile && <li>{lang === 'vi' ? 'Hồ sơ thể hình' : 'Fitness profile'}</li>}
                {restoreData.nutritionSettings && <li>{lang === 'vi' ? 'Cài đặt dinh dưỡng' : 'Nutrition settings'}</li>}
                {restoreData.ctgPeriodizedRoadmap !== undefined && <li>{lang === 'vi' ? 'Lộ trình hiện tại' : 'Current roadmap'}</li>}
              </ul>
            </details>
            {skippedRecords > 0 && <p className="text-xs text-amber-800 dark:text-amber-300">{lang === 'vi'
              ? `Bỏ qua ${skippedRecords} bản ghi đã xóa hoặc mục mẫu cũ.`
              : `Skipping ${skippedRecords} deleted records or legacy samples.`}</p>}
            <p className="text-xs text-amber-800 dark:text-amber-300">{lang === 'vi'
              ? 'Khôi phục sẽ thay dữ liệu hiện tại của các nhóm có trong tệp.'
              : 'Restore replaces your current data in collections included in this file.'}</p>
            <div className="flex justify-end gap-2">
              <button type="button" className="rounded-lg px-3 py-2 text-xs" onClick={() => setPendingBackup(null)}>{lang === 'vi' ? 'Hủy' : 'Cancel'}</button>
              <button type="button" className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white" onClick={() => {
                onImportProductivityBackup?.(restoreData);
                setPendingBackup(null);
                showNotification(lang === 'vi' ? 'Đã khôi phục bản sao lưu.' : 'Backup restored.');
              }}>{lang === 'vi' ? 'Xác nhận khôi phục' : 'Confirm restore'}</button>
            </div>
          </section>}

          {/* Reset to sample events */}
          <div className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/40 flex items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-semibold text-gray-800 dark:text-gray-200">
                {lang === 'vi' ? 'Khôi phục dữ liệu mẫu' : 'Reset to Sample Data'}
              </h4>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                {lang === 'vi'
                  ? 'Tải lại sự kiện, lịch và dữ liệu năng suất ban đầu'
                  : 'Reload sample events, calendars and productivity data'}
              </p>
            </div>
            {confirmResetSample ? (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onResetEvents();
                    setConfirmResetSample(false);
                    showNotification(lang === 'vi' ? 'Đã khôi phục dữ liệu mẫu!' : 'Sample data restored!');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                >
                  {lang === 'vi' ? 'Xác nhận' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetSample(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 text-xs font-semibold cursor-pointer"
                >
                  {lang === 'vi' ? 'Hủy' : 'Cancel'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmResetSample(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-lg text-xs font-medium transition-colors cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{lang === 'vi' ? 'Đặt lại' : 'Reset'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

