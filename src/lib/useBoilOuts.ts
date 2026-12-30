import { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from './app';
import { supabase } from './supabase';
import { useRealtime } from './useRealtime';
import { addDays, formatDay } from './dates';
import { WEEK, WEEKDAYS, dayOf } from './days';
import { hennyName } from './hennyName';
import { isClosed, openDay } from './handoff';
import type { AppSettings, BoilOut, Fryer, HennyKind } from './types';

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

export interface BoilPick { fryer: Fryer; days: number; /** The set day it's for; empty = it has gone the longest. */ setOn: string | null; /** The only one in its rotation, so there's nothing to compare it with. */ only: boolean }

export const KINDS: HennyKind[] = ['chicken', 'fry'];
/** Whether an entry is the answer to that day's boil out of this kind (the rest are extras). */
export const answers = (l: BoilOut, kind: HennyKind) => (kind === 'fry' ? l.for_fry : l.planned);
export const isAnswer = (l: BoilOut) => l.planned || l.for_fry;
/** "Saturdays", "Tuesdays and Saturdays" */
export const fryDays = (s: Rules) => WEEK.filter((d) => s.boil_outs.fry_days.includes(d)).map((d) => `${WEEKDAYS[d]}s`).join(' and ');

/**
 * The one to boil out on `date`. Chicken: a set day comes first, and stays first for a week if it was missed; otherwise the one that has gone the longest.
 * Fry: only on the fry days, the one that has gone the longest. A missed one waits for the next fry day.
 */
export function pickFor(fryers: Fryer[], logs: BoilOut[], date: string, s: Rules, kind: HennyKind = 'chicken'): BoilPick | null {
  if (kind === 'fry' && !s.boil_outs.fry_days.includes(dayOf(date))) return null;
  const on = fryers.filter((f) => f.kind === kind && f.active && !f.out_of_service).map((fryer) => ({ fryer, days: dayCount(fryer, logs, date, s), setOn: kind === 'fry' ? null : setDay(fryer, date) }));
  const due = on.filter((x) => x.setOn && between(x.setOn, date) < 7 && !logs.some((l) => l.fryer_id === x.fryer.id && l.work_date >= x.setOn! && l.work_date <= date));
  if (due.length) return { ...due.sort((a, b) => a.setOn!.localeCompare(b.setOn!) || b.days - a.days)[0], only: false };
  const rest = on.filter((x) => kind === 'fry' || !x.fryer.every_weeks).sort((a, b) => b.days - a.days || a.fryer.sort_order - b.fryer.sort_order);
  return rest[0] ? { ...rest[0], setOn: null, only: rest.length === 1 } : null;
}

export function whyThis(p: BoilPick, date: string, s: Rules): string {
  const long = p.only ? `It’s on day ${p.days} since its last boil out.` : `It’s been going the longest: day ${p.days} since its last boil out.`;
  if (p.fryer.kind === 'fry') return `Fry Hennies are done on ${fryDays(s)}. ${long}`;
  if (!p.setOn) return long;
  const every = p.fryer.every_weeks === 1 ? 'every week' : `every ${p.fryer.every_weeks} weeks`;
  return p.setOn === date
    ? `We do this one ${every}, and today’s the day. Make sure it’s one that gets done today.`
    : `We do this one ${every}. It was due ${formatDay(p.setOn)} and didn’t get done, so it comes first.`;
}

/** The boil outs of the next open days if every one goes to plan. `answered` = the kinds already answered for today. */
export function comingUp(fryers: Fryer[], logs: BoilOut[], today: string, s: Rules, answered: HennyKind[], n = 6): { date: string; pick: BoilPick }[] {
  const sim = [...logs];
  const day = (date: string, kinds: HennyKind[]) => kinds.flatMap((kind) => {
    const pick = pickFor(fryers, sim, date, s, kind);
    if (pick) sim.push({ id: `sim-${date}`, work_date: date, fryer_id: pick.fryer.id, done_at: '9999' } as BoilOut);
    return pick ? [{ date, pick }] : [];
  });
  if (!isClosed(today, s.closed_days)) day(today, KINDS.filter((k) => !answered.includes(k)));
  const out: { date: string; pick: BoilPick }[] = [];
  let date = today;
  for (let i = 0; i < n; i++) {
    date = openDay(date, 1, s.closed_days);
    out.push(...day(date, KINDS));
  }
  return out;
}

/** The day each fry Henny is due, if every one goes to plan: today counts while it isn't answered. */
export function fryDates(fryers: Fryer[], logs: BoilOut[], today: string, s: Rules, answered: boolean): Map<string, string> {
  const fry = fryers.filter((f) => f.kind === 'fry' && f.active && !f.out_of_service);
  const out = new Map<string, string>();
  const sim = [...logs];
  let date = answered || isClosed(today, s.closed_days) ? openDay(today, 1, s.closed_days) : today;
  for (let i = 0; i < 400 && out.size < fry.length; i++, date = openDay(date, 1, s.closed_days)) {
    const pick = pickFor(fry, sim, date, s, 'fry');
    if (!pick) continue;
    if (!out.has(pick.fryer.id)) out.set(pick.fryer.id, date);
    sim.push({ id: `sim-${date}`, work_date: date, fryer_id: pick.fryer.id, done_at: '9999' } as BoilOut);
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
  /** Today's boil outs: one per kind that is due today or already answered. */
  const todays = useMemo(() => KINDS.flatMap((kind) => {
    const answer = logs.find((l) => l.work_date === today && answers(l, kind));
    const pick = pickFor(fryers, logs, today, settings, kind);
    return answer || pick ? [{ kind, answer, pick }] : [];
  }), [fryers, logs, today, settings]);
  return { fryers, logs, todays, loading, reload: load };
}

/** What happened, in a line: "Henny 5 instead of Henny 4: Another Henny’s oil was burnt". */
export function boilLine(l: BoilOut): string {
  const why = [l.reason, l.note].filter(Boolean).join('. ');
  if (!l.fryer_name) return `${l.assigned_name ?? 'The boil out'} wasn’t done${why ? `: ${why}` : ''}`;
  return isAnswer(l) && l.assigned_name && l.assigned_name !== l.fryer_name ? `${l.fryer_name} instead of ${l.assigned_name}${why ? `: ${why}` : ''}` : `${l.fryer_name}${why ? `. ${why}` : ''}`;
}
