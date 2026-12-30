import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../lib/app';
import { supabase } from '../lib/supabase';
import { useRealtime } from '../lib/useRealtime';
import { addDays, formatDay } from '../lib/dates';
import { WEEK, WEEKDAYS, daysLabel } from '../lib/days';
import type { CleaningCrewMember, CleaningLog, CleaningTask } from '../lib/types';
import { blockLabel } from '../lib/useCleaning';
import Icon from './Icon';
import Fold from './Fold';
import { Meter } from './ScoreCharts';
import { PhotoThumb } from './Photo';

/** Who is on which cleaning task that day (task id → name). Worked out by the database so every screen agrees. */
export function useCleaningPeople(date: string, crew: CleaningCrewMember[]) {
  const [people, setPeople] = useState<Map<string, string>>(new Map());
  const any = crew.length > 0;
  const byArea = useApp().settings.cleaning_split === 'area';
  const load = useCallback(async () => {
    if (!any) return setPeople(new Map());
    const { data } = await supabase.rpc('cleaning_people', { p_date: date });
    setPeople(new Map(((data as { task_id: string; crew_name: string }[]) ?? []).map((r) => [r.task_id, r.crew_name])));
    // byArea: the answer changes with that setting.
  }, [date, any, byArea]);
  useEffect(() => {
    load();
  }, [load]);
  useRealtime(['cleaning_crew', 'cleaning_tasks', 'cleaning_logs'], load);
  /** A late task may belong to someone who isn't on tonight. */
  return (t: CleaningTask) => people.get(t.id) ?? (byArea ? crew.find((c) => c.id === t.crew_id)?.name : undefined);
}

/** The two parts of the night, what's expected, and what happens otherwise. */
export function CrewExpectations({ crew }: { crew: CleaningCrewMember[] }) {
  const { settings: s } = useApp();
  const week = WEEK.filter((d) => !s.closed_days.includes(d)).map((d) => ({ d, names: crew.filter((c) => c.days.includes(d)).map((c) => c.name) })).filter((x) => x.names.length);
  return (
    <Fold title="Closing leads" summary="Who, when and what’s expected">
      <div className="stack-sm">
        {week.length > 0 && (
          <ul className="crew-week">{week.map(({ d, names }) => <li key={d}><strong>{WEEKDAYS[d]}</strong> <span>{names.join(', ')}</span></li>)}</ul>
        )}
        <p><strong>When:</strong> cleaning from {blockLabel(s, 1)}, then closing from {blockLabel(s, 2)}.</p>
        {s.cleaning_expectations.trim() && <p className="clean-instructions"><strong>What’s expected with the cleaning.</strong> {s.cleaning_expectations}</p>}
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
  // A night without its monthly cleaning: which one it would have been doesn't matter.
  const jobName = (r: PlanRow) => { const t = tasks.find((x) => x.id === r.task_id); return !t ? 'A removed task' : t.monthly && !wasDone(r) ? 'Monthly cleaning' : t.name; };
  return (
    <section className="card">
      <div className="row-between wrap">
        <h2>Closing leads’ cleaning record</h2>
        <div className="chips" role="group" aria-label="How far back">
          {[[1, 'Last 7 days'], [4, 'Last 4 weeks']].map(([w, label]) => (
            <button key={w} type="button" className={`chip ${weeks === w ? 'on' : ''}`} aria-pressed={weeks === w} onClick={() => setWeeks(w as number)}>{label}</button>
          ))}
        </div>
      </div>
      <p className="muted small">Only directors and admins see this. Tonight’s tasks count once they’re done or the night is over. A task counts for the person it was given to that night, whoever tapped it done.</p>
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
                <strong>{c.name} <span className="muted small">· {c.days.length ? daysLabel(c.days) : 'no day picked'}</span></strong>
                <span className={`pill ${pct === null ? '' : ok ? 'pill-ok' : 'pill-warn'}`}>{pct === null ? 'Nothing recorded yet' : ok ? `Meeting the goal · ${pct}%` : `Below the ${settings.cleaning_goal}% goal · ${pct}%`}</span>
              </div>
              {pct !== null && (
                <>
                  <Meter value={pct} max={100} label={`${c.name}: ${done} of ${mine.length} tasks done`} />
                  <span className="muted small">{done} of {mine.length} tasks done</span>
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
