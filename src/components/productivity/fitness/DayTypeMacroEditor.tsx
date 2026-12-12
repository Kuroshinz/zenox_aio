import { useState } from 'react';
import type { DailyMacroValues, DayTypeMacroTemplate, Goal } from '../../../types/productivity';
import { isUsableDailyTarget } from '../../../utils/dailyMacroTargets';

interface Props {
  lang: 'vi' | 'en';
  goal: Goal;
  targets: Record<DayTypeMacroTemplate, DailyMacroValues>;
  custom: Record<DayTypeMacroTemplate, boolean>;
  revisions: Record<DayTypeMacroTemplate, number>;
  onSave: (template: DayTypeMacroTemplate, values: DailyMacroValues | null) => void;
}

export function DayTypeMacroEditor({ lang, goal, targets, custom, revisions, onSave }: Props) {
  const [template, setTemplate] = useState<DayTypeMacroTemplate>('training');
  const vi = lang === 'vi';
  const fields = [
    { key: 'kcal', label: 'Calories (kcal)' },
    { key: 'protein', label: vi ? 'Đạm (g)' : 'Protein (g)' },
    { key: 'carbs', label: 'Carbs (g)' },
    { key: 'fat', label: vi ? 'Chất béo (g)' : 'Fat (g)' },
  ] as const;

  return <details className="rounded-xl border border-slate-200 p-3 dark:border-white/10">
    <summary className="cursor-pointer py-1 text-sm font-bold">{vi ? 'Tùy chỉnh mẫu ngày tập / nghỉ' : 'Customize training / rest targets'}</summary>
    <p className="my-2 text-xs text-slate-600 dark:text-slate-300">
      {vi ? 'Nhập các mục tiêu đã chọn cho giai đoạn hiện tại. Sau khi lưu mẫu, chọn thẻ ngày ở trên để áp dụng vào ngày đang xem.' : 'Enter your chosen targets for the current goal. After saving the preset, select its day card above to apply it to the selected date.'}
    </p>
    <div className="grid grid-cols-2 gap-2">
      {(['training', 'rest'] as const).map(type => <button key={type} type="button" aria-pressed={template === type}
        onClick={() => setTemplate(type)} className="min-h-11 rounded-lg border border-slate-200 text-xs font-bold aria-pressed:border-rose-500 aria-pressed:bg-rose-50 dark:border-white/10 dark:aria-pressed:bg-rose-950/40">
        {type === 'training' ? (vi ? 'Ngày tập' : 'Training day') : (vi ? 'Ngày nghỉ' : 'Rest day')}
      </button>)}
    </div>
    <form key={goal + ':' + template + ':' + revisions[template]} className="mt-3 space-y-3" onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const values = { kcal: Number(form.get('kcal')), protein: Number(form.get('protein')), carbs: Number(form.get('carbs')), fat: Number(form.get('fat')) };
      if (isUsableDailyTarget(values)) onSave(template, values);
    }}>
      <div className="grid grid-cols-2 gap-2">
        {fields.map(({ key, label }) => <label key={key} className="grid min-w-0 gap-1 text-xs">
          {label}
          <input type="number" inputMode="decimal" name={key} min={key === 'kcal' ? 1 : 0} step="any" required
            defaultValue={targets[template][key]}
            className="min-h-11 min-w-0 w-full rounded-lg border border-slate-200 bg-transparent p-2 text-base dark:border-white/10 dark:[color-scheme:dark]" />
        </label>)}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="min-h-11 flex-1 rounded-lg bg-rose-600 px-3 text-xs font-bold text-white">
          {vi ? 'Lưu mẫu' : 'Save preset'}
        </button>
        {custom[template] && <button type="button" onClick={() => onSave(template, null)} className="min-h-11 rounded-lg border border-slate-200 px-3 text-xs font-semibold dark:border-white/10">
          {vi ? 'Về mẫu mặc định' : 'Reset preset'}
        </button>}
      </div>
    </form>
  </details>;
}
