/** Days of the week for checklists and tasks: 0 = Sunday … 6 = Saturday. An empty list means every day. */
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** The order a store week runs in. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0];

export function dayOf(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
}

export const runsOn = (days: number[] | null | undefined, date: string) => !days?.length || days.includes(dayOf(date));

export const inWeekOrder = (days: number[]) => WEEK.filter((d) => days.includes(d));

/** "Mondays", "Mon, Wed", "Mon–Fri" or "Every day". */
export function daysLabel(days: number[] | null | undefined): string {
  if (!days?.length || days.length === 7) return 'Every day';
  const at = WEEK.map((d, i) => (days.includes(d) ? i : -1)).filter((i) => i >= 0);
  const short = (i: number) => WEEKDAYS[WEEK[i]].slice(0, 3);
  if (at.length === 1) return `${WEEKDAYS[WEEK[at[0]]]}s`;
  if (at.length > 2 && at[at.length - 1] - at[0] === at.length - 1) return `${short(at[0])}–${short(at[at.length - 1])}`;
  return at.map(short).join(', ');
}

const DAY = '(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?s?';
const RANGE = new RegExp(`^(${DAY})\\s*(?:-|–|to|through)\\s*(${DAY})\\s*:\\s*`, 'i');
const LIST = new RegExp(`^(${DAY}(?:\\s*(?:,|/|&|\\+|\\band\\b|\\s)\\s*${DAY})*)(?:\\s+only)?(?:\\s*:\\s*|\\s+[-–—]\\s+)`, 'i');
const indexOf = (word: string) => WEEKDAYS.findIndex((d) => d.slice(0, 3).toLowerCase() === word.slice(0, 3).toLowerCase());

/** "Monday: Clean the hoods" or "Mon, Wed: …" or "Mon-Fri: …" → the days, and the text without them. */
export function parseDays(text: string): { days: number[]; rest: string } {
  const r = text.match(RANGE);
  if (r) {
    const a = WEEK.indexOf(indexOf(r[1]));
    const b = WEEK.indexOf(indexOf(r[2]));
    if (a <= b) return { days: WEEK.slice(a, b + 1), rest: text.slice(r[0].length) };
  }
  const l = text.match(LIST);
  if (l) return { days: inWeekOrder((l[1].match(new RegExp(DAY, 'gi')) ?? []).map(indexOf)), rest: text.slice(l[0].length) };
  return { days: [], rest: text };
}
