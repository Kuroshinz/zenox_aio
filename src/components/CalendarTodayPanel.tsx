import { useEffect, useId, useRef } from 'react';
import { Bell, CalendarDays, Plus, HeartPulse, X } from 'lucide-react';
import type { CalendarEvent } from '../types/calendar';
import type { useCalendarNotices } from '../hooks/useCalendarNotices';
import './calendarMobileGlass.css';

type CalendarNotices = ReturnType<typeof useCalendarNotices>;
const button = 'zenox-calendar-touch rounded-xl px-3 text-sm font-semibold hover:bg-slate-500/10 focus-visible:outline-2 focus-visible:outline-rose-400';

export function CalendarMobileActions({ lang, onToday, onAdd, onHealth }: {
  lang: 'vi' | 'en'; onToday: () => void; onAdd: () => void; onHealth: () => void;
}) {
  const vi = lang === 'vi';
  return (
    <nav aria-label={vi ? 'Thao tác lịch' : 'Calendar actions'} className="zenox-calendar-mobile-bar zenox-calendar-glass">
      <button type="button" onClick={onToday}><CalendarDays size={19} />{vi ? 'Hôm nay' : 'Today'}</button>
      <button type="button" onClick={onAdd}><Plus size={19} />{vi ? 'Thêm nhanh' : 'Quick add'}</button>
      <button type="button" onClick={onHealth}><HeartPulse size={19} />{vi ? 'Sức khỏe' : 'Health'}</button>
    </nav>
  );
}

export function CalendarTodayPanel({ lang, notices, reduceEffects, onReduceEffects, onClose, onEvent, onReview }: {
  lang: 'vi' | 'en'; notices: CalendarNotices; reduceEffects: boolean;
  onReduceEffects: (value: boolean) => void; onClose: () => void;
  onEvent: (date: string, event: CalendarEvent) => void;
  onReview: (date: string, event: CalendarEvent) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const vi = lang === 'vi';
  const { settings, setSettings, setEnabled } = notices;
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  const describe = (event?: CalendarEvent) => event ? `${event.startDate}${event.allDay ? '' : ` · ${event.startTime}`}` : vi ? 'Đã hủy' : 'Canceled';

  return (
    <dialog ref={ref} className="zenox-calendar-today zenox-calendar-glass text-slate-900 dark:text-white"
      aria-labelledby={heading} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <header className="flex items-start justify-between gap-2 border-b border-slate-500/20 px-4 py-3">
        <div><h2 id={heading} className="text-lg font-bold">{vi ? 'Lịch hôm nay' : 'Today’s schedule'}</h2>
          <p className="text-sm opacity-75">{notices.date}</p></div>
        <button type="button" className={button} aria-label={vi ? 'Đóng' : 'Close'} onClick={onClose}><X size={19} /></button>
      </header>
      <div className="space-y-5 p-4">
        {notices.changes.length > 0 && <section className="space-y-2" aria-label={vi ? 'Thay đổi lịch' : 'Schedule changes'}>
          <h3 className="font-bold">{vi ? 'Lịch đã thay đổi. Bạn có muốn sửa?' : 'Your schedule changed. Review it?'}</h3>
          {notices.changes.map((change) => {
            const item = change.after ?? change.before;
            if (!item) return null;
            const target = change.after ?? change.conflicts[0];
            return <div key={item.id} className="rounded-xl border border-amber-500/40 p-3">
              <p className="break-words font-semibold">{item.title}</p>
              <p className="text-sm opacity-75">{change.before ? `${describe(change.before)} → ` : ''}{describe(change.after)}</p>
              {change.conflicts.length > 0 && <p className="mt-1 break-words text-sm">
                {vi ? 'Trùng với' : 'Overlaps'} {change.conflicts.map((event) => event.title).join(', ')}
              </p>}
              <div className="mt-2 flex flex-wrap gap-x-1">
                {target && <button type="button" className={button} onClick={() => onReview(target.startDate, target)}>
                  {vi ? 'Xem và sửa' : 'Review and edit'}
                </button>}
                <button type="button" className={button} onClick={() =>
                  notices.setChanges((list) => list.filter((changeItem) => (changeItem.after ?? changeItem.before)?.id !== item.id))}>
                  {vi ? 'Giữ lịch hiện tại' : 'Keep current schedule'}
                </button>
              </div>
            </div>;
          })}
        </section>}
        <section aria-label={vi ? 'Các mục hôm nay' : 'Today’s items'}>
          {notices.next && <p className="mb-2 text-sm font-semibold">{vi ? 'Tiếp theo lúc' : 'Next at'} {notices.next.startTime}</p>}
          {notices.items.length ? <ul className="divide-y divide-slate-500/20">
            {notices.items.map((event) => <li key={event.id}>
              <button type="button" className={`${button} grid w-full grid-cols-[auto_1fr] items-center gap-3 py-2 text-left`}
                onClick={() => onEvent(notices.date, event)}>
                <span className="text-xs tabular-nums">{event.allDay ? (vi ? 'Cả ngày' : 'All day') : event.startTime}</span>
                <span className="min-w-0 break-words">{event.title}</span>
              </button>
            </li>)}
          </ul> : <p className="text-sm opacity-75">{vi ? 'Hôm nay không có mục nào trong lịch.' : 'Nothing is scheduled today.'}</p>}
        </section>
        <fieldset className="grid gap-3 border-t border-slate-500/20 pt-3 text-sm">
          <legend className="flex items-center gap-1 font-bold"><Bell size={15} />{vi ? 'Thông báo và hiển thị' : 'Notifications and display'}</legend>
          <label className="flex items-center gap-2"><input type="checkbox" checked={settings.changes}
            onChange={(e) => setSettings({ ...settings, changes: e.target.checked })} />
            {vi ? 'Hỏi khi lịch thay đổi' : 'Ask when the schedule changes'}
          </label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={settings.enabled} disabled={!notices.native}
            onChange={(e) => void setEnabled(e.target.checked)} />{vi ? 'Nhắc lịch trên thiết bị' : 'Device reminders'}</label>
          {!notices.native && <p className="opacity-75">{vi ? 'Nhắc khi khóa máy hiện hỗ trợ trong app iOS.' : 'Lock Screen reminders are currently available in the iOS app.'}</p>}
          {notices.deviceStatus === 'denied' && <p role="status">{vi ? 'Cho phép thông báo Zenox trong Cài đặt iOS.' : 'Allow Zenox notifications in iOS Settings.'}</p>}
          {notices.deviceStatus === 'error' && <p role="status">{vi ? 'Chưa lên lịch được lời nhắc. Mở lại app để thử lại.' : 'Reminders could not be scheduled. Reopen the app to retry.'}</p>}
          <label className="flex flex-wrap items-center gap-2">
            <input type="checkbox" checked={settings.digest} onChange={(e) => setSettings({ ...settings, digest: e.target.checked })} />
            {vi ? 'Bản tin hôm nay lúc' : 'Daily summary at'}
            <input type="time" aria-label={vi ? 'Giờ bản tin' : 'Summary time'} value={settings.digestTime}
              className="rounded-lg border border-slate-500/30 bg-transparent px-2 py-1"
              onChange={(e) => { if (e.target.value) setSettings({ ...settings, digestTime: e.target.value }); }} />
          </label>
          <label className="flex flex-wrap items-center gap-2">{vi ? 'Nhắc mặc định' : 'Default reminder'}
            <select value={settings.leadMinutes} className="rounded-lg border border-slate-500/30 bg-transparent px-2 py-1"
              onChange={(e) => setSettings({ ...settings, leadMinutes: Number(e.target.value) })}>
              {[0, 5, 10, 15, 30, 60, 120].map((minutes) => <option key={minutes} value={minutes}>
                {minutes === 0 ? (vi ? 'Đúng giờ' : 'At start') : vi ? `Trước ${minutes} phút` : `${minutes} min before`}
              </option>)}
            </select>
          </label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={settings.privatePreview}
            onChange={(e) => setSettings({ ...settings, privatePreview: e.target.checked })} />
            {vi ? 'Ẩn tên sự kiện trên màn hình khóa' : 'Hide event names on the Lock Screen'}
          </label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={reduceEffects}
            onChange={(e) => onReduceEffects(e.target.checked)} />
            {vi ? 'Giảm hiệu ứng kính và chuyển động' : 'Reduce glass and motion'}
          </label>
        </fieldset>
      </div>
    </dialog>
  );
}
