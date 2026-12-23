import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../lib/app';
import { supabase } from '../lib/supabase';
import { useRealtime } from '../lib/useRealtime';
import { addDays, formatDay } from '../lib/dates';
import { daysLabel } from '../lib/days';
import type { CleaningCrewMember, CleaningLog, CleaningTask } from '../lib/types';
import { blockLabel } from '../lib/useCleaning';
import Icon from './Icon';
import Fold from './Fold';
import { Meter } from './ScoreCharts';
import { PhotoThumb } from './Photo';

/** Who is on which cleaning job that day (task id → name). Worked out by the database so every screen agrees. */
export function useCleaningPeople(date: string, crew: CleaningCrewMember[]) {
  const [people, setPeople] = useState<Map<string, string>>(new Map());
  const any = crew.length > 0;
  const load = useCallback(async () => {
    if (!any) return setPeople(new Map());
    const { data } = await supabase.rpc('cleaning_people', { p_date: date });
    setPeople(new Map(((data as { task_id: string; crew_name: string }[]) ?? []).map((r) => [r.task_id, r.crew_name])));
  }, [date, any]);
  useEffect(() => {
    load();
  }, [load]);
  useRealtime(['cleaning_crew', 'cleaning_tasks', 'cleaning_logs'], load);
  /** A late job may belong to someone who isn't on tonight. */
  return (t: CleaningTask) => people.get(t.id) ?? crew.find((c) => c.id === t.crew_id)?.name;
}

/** The two parts of the night, what's expected, and what happens otherwise. */
export function CrewExpectations() {
  const { settings: s } = useApp();
  if (!s.cleaning_expectations.trim() && !s.cleaning_consequences.trim()) return null;
  return (
    <Fold title="Cleaning crew: what’s expected" summary={`${blockLabel(s, 1)}, then ${blockLabel(s, 2)}`}>
      <div className="stack-sm">
        <p><strong>When:</strong> cleaning from {blockLabel(s, 1)}. {blockLabel(s, 2)} is the main focus.</p>
        {s.cleaning_expectations.trim() && <p className="clean-instructions"><strong>What’s expected.</strong> {s.cleaning_expectations}</p>}
        {s.cleaning_consequences.trim() && <p className="clean-instructions"><strong>If it doesn’t get done.</strong> {s.cleaning_consequences}</p>}
      </div>
    </Fold>
  );
}

interface PlanRow { work_date: string; task_id: string; crew_id: string | null; crew_name: string }

/** Directors and admins only: how many of their jobs each person got done, and what was missed. */
export function CrewRecord({ crew, logs, tasks, today }: { crew: CleaningCrewMember[]; logs: CleaningLog[]; tasks: CleaningTask[]; today: string }) {
  const { settings } = useApp();
  const [weeks, setWeeks] = useState(4);
  const [plan, setPlan] = useState<PlanRow[]>([]);
  const from = addDays(today, -7 * weeks);
  const load = useCallback(async () => {
    const { data } = await supabase.from('cleaning_plan').select('*').gte('work_date', from).lte('work_date', today).order('work_date', { ascending: false }).limit(2000);
    setPlan((data as PlanRow[]) ?? []);
  }, [from, today]);
  useEffect(() => {
    load();
  }, [load]);
  useRealtime(['cleaning_plan'], load);
  const logFor = (r: PlanRow) => logs.find((l) => l.task_id === r.task_id && l.done_on === r.work_date);
  const wasDone = (r: PlanRow) => !!logFor(r);
  const jobName = (r: PlanRow) => tasks.find((t) => t.id === r.task_id)?.name ?? 'A removed job';
  return (
    <section className="card">
      <div className="row-between wrap">
        <h2>Cleaning crew record</h2>
        <div className="chips" role="group" aria-label="How far back">
          {[[1, 'Last 7 days'], [4, 'Last 4 weeks']].map(([w, label]) => (
            <button key={w} type="button" className={`chip ${weeks === w ? 'on' : ''}`} aria-pressed={weeks === w} onClick={() => setWeeks(w as number)}>{label}</button>
          ))}
        </div>
      </div>
      <p className="muted small">Only directors and admins see this. Tonight’s jobs count once they’re done or the night is over. A job counts for the person it was given to that night, whoever tapped it done.</p>
      <ul className="crew-record">
        {crew.map((c) => {
          const mine = plan.filter((r) => r.crew_id === c.id && (r.work_date < today || wasDone(r)));
          const missed = mine.filter((r) => !wasDone(r));
          const done = mine.length - missed.length;
          const photos = mine.map((r) => ({ r, path: logFor(r)?.photo_path })).filter((x) => x.path).slice(0, 4);
          const pct = mine.length ? Math.round((done / mine.length) * 100) : null;
          const ok = pct !== null && pct >= settings.cleaning_goal;
          return (
            <li key={c.id}>
              <div className="row-between wrap">
                <strong>{c.name} <span className="muted small">· {c.days.length ? daysLabel(c.days) : 'no nights picked'}</span></strong>
                <span className={`pill ${pct === null ? '' : ok ? 'pill-ok' : 'pill-warn'}`}>{pct === null ? 'Nothing recorded yet' : ok ? `Meeting the goal · ${pct}%` : `Below the ${settings.cleaning_goal}% goal · ${pct}%`}</span>
              </div>
              {pct !== null && (
                <>
                  <Meter value={pct} max={100} label={`${c.name}: ${done} of ${mine.length} jobs done`} />
                  <span className="muted small">{done} of {mine.length} jobs done</span>
                  {missed.length > 0 && (
                    <span className="small"><strong>Missed:</strong> {missed.slice(0, 6).map((r) => `${jobName(r)} (${formatDay(r.work_date)})`).join(' · ')}{missed.length > 6 ? ` · and ${missed.length - 6} more` : ''}</span>
                  )}
                  {photos.length > 0 && (
                    <div className="crew-photos">{photos.map(({ r, path }) => <PhotoThumb key={`${r.work_date}${r.task_id}`} path={path!} label={`${jobName(r)}, ${formatDay(r.work_date)}`} />)}</div>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function PersonTag({ name }: { name: string }) {
  return <span className="person-tag"><Icon name="user" size={12} /> {name}</span>;
}
