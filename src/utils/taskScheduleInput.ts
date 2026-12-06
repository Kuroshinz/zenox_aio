export function parseTaskDate(value: string): string | undefined {
  const input = value.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(input);
  const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(input);
  if (!iso && !local) return undefined;
  const [year, month, day] = (iso ? iso.slice(1) : [local![3], local![2], local![1]]).map(Number);
  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined;
  return date.toISOString().slice(0, 10);
}

function parseClock(value: string): string | undefined {
  const input = value.trim();
  const match = /^(\d{1,2}):?(\d{2})$/.exec(input);
  if (!match) return undefined;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return undefined;
  return String(hours).padStart(2, '0') + ':' + match[2];
}

export function parseTaskSchedule(due: string, start: string, end: string) {
  const dueDate = parseTaskDate(due);
  const startTime = parseClock(start);
  const endTime = parseClock(end);
  if (due.trim() && !dueDate) return { error: 'date' } as const;
  if (start.trim() && (!startTime || startTime === '23:59')) return { error: 'start' } as const;
  if (end.trim() && !endTime) return { error: 'end' } as const;
  if ((startTime || endTime) && !dueDate) return { error: 'missingDate' } as const;
  if (endTime && !startTime) return { error: 'missingStart' } as const;
  if (startTime && endTime && endTime <= startTime) return { error: 'order' } as const;
  return { schedule: { dueDate, startTime, endTime } } as const;
}
