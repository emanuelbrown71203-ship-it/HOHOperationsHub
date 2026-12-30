import { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from './app';
import { supabase } from './supabase';
import { useRealtime } from './useRealtime';
import { addDays, formatDay } from './dates';
import { WEEKDAYS, dayOf } from './days';
import { hennyName } from './hennyName';
import { isClosed, openDay } from './handoff';
import type { AppSettings, BoilOut, Fryer } from './types';

export { hennyName };

const between = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00Z`) - Date.parse(`${a}T00:00Z`)) / 864e5);
type Rules = Pick<AppSettings, 'boil_outs' | 'closed_days'>;

/** Days from one date to another, the way the store counts them (Setup → Boil outs). */
function daysCounted(from: string, to: string, s: Rules): number {
  const n = between(from, to);
  if (n <= 0 || s.boil_outs.count_closed || !s.closed_days.length) return Math.max(0, n);
  let open = 0;
  for (let i = 1; i <= n; i++) if (!isClosed(addDays(from, i), s.closed_days)) open++;
  return open;
}

/** The date to count from so that `today` is day `n`. */
export function countFrom(n: number, today: string, s: Rules): string {
  let d = addDays(today, -n);
  while (daysCounted(d, today, s) < n) d = addDays(d, -1);
  return d;
}

export const lastBoil = (f: Fryer, logs: BoilOut[], upTo?: string) =>
  logs.filter((l) => l.fryer_id === f.id && (!upTo || l.work_date <= upTo)).reduce<BoilOut | undefined>((m, l) => (!m || l.work_date > m.work_date || (l.work_date === m.work_date && l.done_at > m.done_at) ? l : m), undefined);

/** Which day a Henny is on: since its last boil out, or since the day that was typed in, whichever came later. */
export function dayCount(f: Fryer, logs: BoilOut[], date: string, s: Rules): number {
  const last = lastBoil(f, logs, date);
  return last && last.done_at > f.count_set_at ? s.boil_outs.start_at + daysCounted(last.work_date, date, s) : daysCounted(f.count_from, date, s);
}

/** For a Henny with set days: the latest one on or before `date`. */
function setDay(f: Fryer, date: string): string | null {
  if (!f.every_weeks || !f.next_on || date < f.next_on) return null;
  const step = f.every_weeks * 7;
  return addDays(f.next_on, Math.floor(between(f.next_on, date) / step) * step);
}
/** Its next set day from `date` on. */
export function nextSetDay(f: Fryer, date: string): string | null {
  if (!f.every_weeks || !f.next_on) return null;
  const now = setDay(f, date);
  return !now ? f.next_on : now === date ? now : addDays(now, f.every_weeks * 7);
}
export const everyWeeks = (f: Pick<Fryer, 'every_weeks' | 'next_on'>) => `${f.every_weeks === 1 ? 'every' : f.every_weeks === 2 ? 'every other' : `every ${f.every_weeks} weeks on`} ${WEEKDAYS[dayOf(f.next_on!)]}`;

export interface BoilPick { fryer: Fryer; days: number; /** The set day it's for; empty = it has gone the longest. */ setOn: string | null }

/** The one to boil out on `date`. A set day comes first, and stays first for a week if it was missed; otherwise the one that has gone the longest. */
export function pickFor(fryers: Fryer[], logs: BoilOut[], date: string, s: Rules): BoilPick | null {
  const on = fryers.filter((f) => f.active && !f.out_of_service).map((fryer) => ({ fryer, days: dayCount(fryer, logs, date, s), setOn: setDay(fryer, date) }));
  const due = on.filter((x) => x.setOn && between(x.setOn, date) < 7 && !logs.some((l) => l.fryer_id === x.fryer.id && l.work_date >= x.setOn! && l.work_date <= date));
  if (due.length) return due.sort((a, b) => a.setOn!.localeCompare(b.setOn!) || b.days - a.days)[0];
  const rest = on.filter((x) => !x.fryer.every_weeks).sort((a, b) => b.days - a.days || a.fryer.sort_order - b.fryer.sort_order);
  return rest[0] ? { ...rest[0], setOn: null } : null;
}

export function whyThis(p: BoilPick, date: string): string {
  if (!p.setOn) return `It’s been going the longest: day ${p.days} since its last boil out.`;
  const every = p.fryer.every_weeks === 1 ? 'every week' : `every ${p.fryer.every_weeks} weeks`;
  return p.setOn === date
    ? `We do this one ${every}, and today’s the day. Make sure it’s one that gets done today.`
    : `We do this one ${every}. It was due ${formatDay(p.setOn)} and didn’t get done, so it comes first.`;
}

/** The next open days if every one goes to plan. */
export function comingUp(fryers: Fryer[], logs: BoilOut[], today: string, s: Rules, answered: boolean, n = 6): { date: string; pick: BoilPick }[] {
  const sim = [...logs];
  const mark = (p: BoilPick, date: string) => sim.push({ id: `sim-${date}`, work_date: date, fryer_id: p.fryer.id, done_at: '9999' } as BoilOut);
  if (!answered && !isClosed(today, s.closed_days)) { const p = pickFor(fryers, sim, today, s); if (p) mark(p, today); }
  const out: { date: string; pick: BoilPick }[] = [];
  let date = today;
  for (let i = 0; i < n; i++) {
    date = openDay(date, 1, s.closed_days);
    const pick = pickFor(fryers, sim, date, s);
    if (!pick) break;
    out.push({ date, pick });
    mark(pick, date);
  }
  return out;
}

/** The shift that does it: the first one of the day unless Setup says otherwise. */
export const boilShift = (s: AppSettings, shiftNames: string[]) => (s.boil_outs.shift && shiftNames.includes(s.boil_outs.shift) ? s.boil_outs.shift : shiftNames[0]);

export function useBoilOuts(on = true) {
  const { today, settings } = useApp();
  const [fryers, setFryers] = useState<Fryer[]>([]);
  const [logs, setLogs] = useState<BoilOut[]>([]);
  const [loading, setLoading] = useState(on);
  const load = useCallback(async () => {
    if (!on) return;
    const [f, l] = await Promise.all([
      supabase.from('fryers').select('*').eq('active', true).order('sort_order').order('created_at'),
      supabase.from('boil_outs').select('*').order('work_date', { ascending: false }).order('done_at', { ascending: false }).limit(400),
    ]);
    if (f.error || l.error) return setLoading(false); // offline: keep what was there
    setFryers((f.data as Fryer[] | null) ?? []);
    setLogs((l.data as BoilOut[] | null) ?? []);
    setLoading(false);
  }, [on]);
  useEffect(() => { load(); }, [load]);
  useRealtime(['fryers', 'boil_outs'], load);
  const answer = logs.find((l) => l.work_date === today && l.planned);
  const pick = useMemo(() => pickFor(fryers, logs, today, settings), [fryers, logs, today, settings]);
  return { fryers, logs, answer, pick, loading, reload: load };
}

/** What happened, in a line: "Henny 5 instead of Henny 4: Another Henny’s oil was burnt". */
export function boilLine(l: BoilOut): string {
  const why = [l.reason, l.note].filter(Boolean).join('. ');
  if (!l.fryer_name) return `${l.assigned_name ?? 'The boil out'} wasn’t done${why ? `: ${why}` : ''}`;
  return l.planned && l.assigned_name && l.assigned_name !== l.fryer_name ? `${l.fryer_name} instead of ${l.assigned_name}${why ? `: ${why}` : ''}` : `${l.fryer_name}${why ? `. ${why}` : ''}`;
}
