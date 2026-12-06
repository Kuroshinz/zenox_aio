import { useId, useRef } from 'react';
import { CalendarDays } from 'lucide-react';
import { parseTaskDate } from '../../utils/taskScheduleInput';

export function TaskDateField({ label, value, onChange, lang, invalid }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  lang: 'vi' | 'en';
  invalid?: boolean;
}) {
  const id = useId();
  const text = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-xs font-semibold text-gray-700 dark:text-gray-200">{label}</label>
      <div className="relative">
        <input id={id} ref={text} type="text" value={value} onChange={(event) => onChange(event.target.value)}
          placeholder={lang === 'vi' ? 'DD/MM/YYYY' : 'YYYY-MM-DD'} autoComplete="off" aria-invalid={invalid || undefined}
          className="min-h-11 w-full min-w-0 rounded-lg border border-gray-300 bg-white py-2 pl-3 pr-11 font-mono text-sm dark:border-gray-600 dark:bg-black/30" />
        <input type="date" ref={picker} tabIndex={-1} aria-hidden="true" value={parseTaskDate(value) ?? ''}
          onChange={(event) => onChange(event.target.value)}
          className="pointer-events-none absolute bottom-0 right-0 h-1 w-1 opacity-0" />
        <button type="button" title={lang === 'vi' ? 'Mở lịch chọn ngày' : 'Open date picker'}
          aria-label={lang === 'vi' ? `Chọn ngày cho ${label.toLowerCase()}` : `Pick ${label.toLowerCase()}`}
          onClick={() => {
            try {
              if (picker.current?.showPicker) {
                picker.current.showPicker();
                return;
              }
            } catch {
              // Cross-origin embeds and some mobile browsers require text entry.
            }
            text.current?.focus();
          }}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-lg text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/10">
          <CalendarDays size={17} aria-hidden />
        </button>
      </div>
    </div>
  );
}
