import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../lib/app';
import { supabase, errorMessage } from '../lib/supabase';
import { useRealtime } from '../lib/useRealtime';
import { formatTime } from '../lib/dates';
import { WEEKDAYS, dayOf } from '../lib/days';
import type { PositionCheck, PositionTask } from '../lib/types';
import Icon from './Icon';
import { useConfirm } from './Confirm';

/** The typed to-do list of one position, checked off for the shift picked at the top. Starts fresh every shift. */
export default function PositionTodo({ tasks }: { tasks: PositionTask[] }) {
  const { today, shift, ensureActor, actorLeadId, toast, session, isManager } = useApp();
  const confirm = useConfirm();
  const [checks, setChecks] = useState<Map<string, PositionCheck>>(new Map());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from('position_checks').select('*').eq('check_date', today).eq('shift', shift);
    setChecks(new Map(((data as PositionCheck[]) ?? []).map((c) => [c.task_id, c])));
    setLoading(false);
  }, [today, shift]);
  useEffect(() => {
    load();
  }, [load]);
  useRealtime(['position_checks'], load);

  async function add(task: PositionTask) {
    const { error } = await supabase.from('position_checks').insert({ task_id: task.id, check_date: today, shift, lead_id: actorLeadId });
    if (error) toast(error.code === '23505' ? 'Already checked off' : errorMessage(error), 'error');
    await load();
  }

  async function toggle(task: PositionTask) {
    if (busy) return;
    const check = checks.get(task.id);
    if (!check) {
      if (!ensureActor()) return;
      setBusy(task.id);
      await add(task);
      setBusy(null);
      return;
    }
    const mine = check.user_id === session?.user.id;
    if (!mine && !isManager) return toast(`Only ${check.performed_by_name}'s account or a lead can uncheck this.`, 'error');
    if (!mine && !(await confirm({ title: 'Uncheck this task?', body: `"${task.label}" was checked off by ${check.performed_by_name}.`, confirmLabel: 'Uncheck' }))) return;
    if (!ensureActor()) return;
    setBusy(task.id);
    const { error } = await supabase.from('position_checks').delete().eq('id', check.id);
    setBusy(null);
    if (error) toast(errorMessage(error), 'error');
    else toast(`Unchecked “${task.label}”`, 'ok', mine ? { undo: () => add(task) } : undefined);
    load();
  }

  const done = tasks.filter((t) => checks.has(t.id)).length;
  return (
    <section className="stack">
      <div>
        <h2 className="section-title"><Icon name="check" size={16} /> To-do list</h2>
        <p className="muted small">{WEEKDAYS[dayOf(today)]} {shift} · {loading ? 'Loading…' : done === tasks.length ? 'All done!' : `${done} of ${tasks.length} done`} · starts fresh every shift</p>
      </div>
      <ul className="checklist">
        {tasks.map((task) => {
          const check = checks.get(task.id);
          return (
            <li key={task.id}>
              <button className={`check-row ${check ? 'checked' : ''}`} onClick={() => toggle(task)} disabled={loading || busy === task.id} aria-pressed={!!check}>
                <span className="checkbox">{check && <Icon name="done" size={18} />}</span>
                <span className="check-text">
                  <span className="check-label">{task.label}</span>
                  {check && <span className="check-meta">{check.performed_by_name} · {formatTime(check.checked_at)}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
