import { addDays } from './dates';

export interface ShiftRef {
  date: string;
  shift: string;
}

const dow = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
};

/** Days the store is closed, from Setup (0 = Sunday). */
export const isClosed = (date: string, closedDays: number[] = []) => closedDays.includes(dow(date));

/** The nearest open day before (-1) or after (+1) `date`. */
export function openDay(date: string, step: 1 | -1, closedDays: number[] = []): string {
  let d = addDays(date, step);
  for (let i = 0; i < 6 && isClosed(d, closedDays); i++) d = addDays(d, step);
  return d;
}

/** `date` itself when the store is open, otherwise the nearest open day before (-1) or after (+1) it. */
export const orOpenDay = (date: string, step: 1 | -1, closedDays: number[] = []) => (isClosed(date, closedDays) ? openDay(date, step, closedDays) : date);

/** The open days of the week that starts on `monday`. */
export const openWeek = (monday: string, closedDays: number[] = []) => Array.from({ length: 7 }, (_, i) => addDays(monday, i)).filter((d) => !isClosed(d, closedDays));

/** The shift that came right before `shift` on `date` (the first shift's previous shift is the last open night's). */
export function previousShift(date: string, shift: string, shiftNames: string[], closedDays: number[] = []): ShiftRef {
  const i = shiftNames.indexOf(shift);
  if (shiftNames.length === 0) return { date: openDay(date, -1, closedDays), shift };
  if (i <= 0) return { date: openDay(date, -1, closedDays), shift: shiftNames[shiftNames.length - 1] };
  return { date, shift: shiftNames[i - 1] };
}

/** The shift that comes in right after `shift` on `date`: the one that rates it. */
export function nextShift(date: string, shift: string, shiftNames: string[], closedDays: number[] = []): ShiftRef {
  const i = shiftNames.indexOf(shift);
  if (shiftNames.length === 0) return { date: openDay(date, 1, closedDays), shift };
  if (i < 0 || i === shiftNames.length - 1) return { date: openDay(date, 1, closedDays), shift: shiftNames[0] };
  return { date, shift: shiftNames[i + 1] };
}

/** "Monday PM" (or "Mon PM"): always the day AND the shift, so nobody has to guess which one is meant. */
export function shiftName({ date, shift }: ShiftRef, style: 'long' | 'short' = 'long'): string {
  const [y, m, d] = date.split('-').map(Number);
  return `${new Date(y, m - 1, d).toLocaleDateString([], { weekday: style })} ${shift}`;
}

/** "last night", "this morning", "tonight"… in the words people use for it. */
export function shiftWhen({ date, shift }: ShiftRef, today: string, shiftNames: string[]): string {
  const i = shiftNames.indexOf(shift);
  const first = shiftNames.length > 1 && i === 0;
  const last = shiftNames.length > 1 && i === shiftNames.length - 1;
  if (date === today) return first ? 'this morning' : last ? 'tonight' : 'today';
  if (date === addDays(today, -1)) return first ? 'yesterday morning' : last ? 'last night' : 'yesterday';
  if (date === addDays(today, 1)) return first ? 'tomorrow morning' : last ? 'tomorrow night' : 'tomorrow';
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString([], { month: 'short', day: 'numeric' });
}
