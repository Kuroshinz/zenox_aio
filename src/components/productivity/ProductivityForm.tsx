import { useEffect, useRef, type ReactNode } from 'react';
import { CalendarDays } from 'lucide-react';
import { parseProductivityDate } from '../../utils/productivityUtils';

export function ProductivityDialog({
  children,
  onClose,
  titleId,
}: {
  children: ReactNode;
  onClose: () => void;
  titleId: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-lg max-h-[92dvh] overflow-auto rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl backdrop:bg-black/60 dark:border-white/10 dark:bg-[#1b161f] dark:text-slate-100"
    >
      {children}
    </dialog>
  );
}

const inputClass = 'w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-base text-gray-900 sm:text-sm dark:border-gray-600 dark:bg-black/40 dark:text-gray-100';
const labelClass = 'mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300';

export function ProductivityDateField({
  id,
  label,
  value,
  onChange,
  error,
  lang,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  lang: 'vi' | 'en';
}) {
  const picker = useRef<HTMLInputElement>(null);
  const hasPicker = typeof HTMLInputElement !== 'undefined' && typeof HTMLInputElement.prototype.showPicker === 'function';

  return (
    <div className="min-w-0">
      <label className={labelClass} htmlFor={id}>{label}</label>
      <div className="relative flex items-center gap-1">
        <input
          id={id}
          type="text"
          autoComplete="off"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={lang === 'vi' ? 'DD/MM/YYYY' : 'YYYY-MM-DD'}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? id + '-error' : undefined}
          className={inputClass}
        />
        {hasPicker && (
          <>
            <input
              ref={picker}
              type="date"
              tabIndex={-1}
              aria-hidden="true"
              value={parseProductivityDate(value) || ''}
              onChange={(event) => onChange(event.target.value)}
              className="pointer-events-none absolute right-0 bottom-0 h-0 w-0 opacity-0"
            />
            <button
              type="button"
              aria-label={lang === 'vi' ? 'Mở lịch chọn ngày' : 'Open date picker'}
              onClick={() => {
                try {
                  picker.current?.showPicker();
                } catch {
                  document.getElementById(id)?.focus();
                }
              }}
              className="shrink-0 cursor-pointer rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/10"
            >
              <CalendarDays className="h-4 w-4" />
            </button>
          </>
        )}
      </div>
      {error && <p id={id + '-error'} role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
    </div>
  );
}

export function ProductivityTimeField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="min-w-0">
      <label className={labelClass} htmlFor={id}>{label}</label>
      <input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="HH:mm"
        className={inputClass}
      />
    </div>
  );
}
