import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../lib/app';
import { supabase, errorMessage } from '../lib/supabase';
import { useRealtime } from '../lib/useRealtime';
import { formatClock } from '../lib/dates';
import { WEEKDAYS, dayOf } from '../lib/days';
import type { Position, PositionCheck, PositionTask } from '../lib/types';
import { byPart } from '../lib/usePositions';
import { ClosedToday } from './ClosedToday';
import Icon from './Icon';
import { inStartOrder, taskStart } from './PositionStarts';
import { DoneBy } from './NoteText';
import PartTimes from './PartTimes';
import SubTasks from './SubTasks';
import { PhotoPicker, PhotoThumb } from './Photo';
import { removeFiles, uploadFile } from '../lib/files';
import { useConfirm } from './Confirm';

/**
 * The typed to-do list of one position, under the parts of the day. A to-do in a part of the day is done once that day, whichever shift
 * did it; one without a part starts fresh every shift. On a closing position there are no parts: every to-do is done once a night, and says when to start it, earliest first.
 */
export default function PositionTodo({ tasks, subtasks, position }: { tasks: PositionTask[]; subtasks: PositionTask[]; position: Position }) {
  const { today, closedToday, shift, settings, ensureActor, actorName, actorLeadId, toast, session, isManager } = useApp();
  const closing = !!position.closing;
  const confirm = useConfirm();
  const [rows, setRows] = useState<PositionCheck[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from('position_checks').select('*').eq('check_date', today);
    setRows((data as PositionCheck[]) ?? []);
    setLoading(false);
  }, [today]);
  useEffect(() => {
    load();
  }, [load]);
  useRealtime(['position_checks'], load);

  const subsOf = (id: string) => subtasks.filter((s) => s.parent_id === id);
  const placedKeys = new Set(settings.day_parts.map((p) => p.key));
  // A subtask goes by the part of the day its big task is in.
  const inPart = (t: PositionTask) => {
    if (closing) return true;
    const part = t.parent_id ? tasks.find((x) => x.id === t.parent_id)?.part : t.part;
    return !!part && placedKeys.has(part);
  };
  const checks = new Map<string, PositionCheck>();
  for (const t of [...tasks, ...subtasks]) {
    const c = rows.find((r) => r.task_id === t.id && r.shift === shift) ?? (inPart(t) ? rows.find((r) => r.task_id === t.id) : undefined);
    if (c) checks.set(t.id, c);
  }

  /** Photo to-dos: the picture first, then it's checked off with it. */
  async function addPhoto(task: PositionTask, file: File) {
    if (busy || !ensureActor()) return;
    setBusy(task.id);
    try {
      const { path } = await uploadFile(`checklists/${today}`, file);
      if (!(await add(task, path))) await removeFiles([path]);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
    setBusy(null);
  }

  async function add(task: PositionTask, photo: string | null = null) {
    const { error } = await supabase.from('position_checks').insert({ task_id: task.id, check_date: today, shift, lead_id: actorLeadId, photo_path: photo });
    if (error) toast(error.code === '23505' ? 'Already checked off' : errorMessage(error), 'error');
    await load();
    return !error;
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
    else toast(`Unchecked “${task.label}”`, 'ok', mine ? { undo: () => { add(task, check.photo_path ?? null); } } : undefined);
    load();
  }

  /** Ticking off the last subtask finishes the big one too. */
  async function toggleSub(parent: PositionTask, sub: PositionTask) {
    if (busy) return;
    const last = !checks.has(sub.id) && !checks.has(parent.id) && !!actorName && !parent.requires_photo && subsOf(parent.id).every((x) => x.id === sub.id || checks.has(x.id));
    await toggle(sub);
    if (last) await add(parent);
  }

  const done = tasks.filter((t) => checks.has(t.id)).length;
  const groups = closing ? [{ part: null, tasks: inStartOrder(tasks, position, settings) }] : byPart(tasks, settings.day_parts);
  const placed = groups.some((g) => g.part);
  if (closedToday) return <ClosedToday />;
  return (
    <section className="stack">
      <div>
        <h2 className="section-title"><Icon name="check" size={16} /> To-do list</h2>
        <p className="muted small">{WEEKDAYS[dayOf(today)]}{closing ? ' closing' : placed ? '' : ` ${shift}`} · {loading ? 'Loading…' : done === tasks.length ? 'All done!' : `${done} of ${tasks.length} done`} · starts fresh every {closing ? 'night' : placed ? 'day' : 'shift'}</p>
      </div>
      {groups.map((g) => {
        const left = g.tasks.filter((t) => !checks.has(t.id)).length;
        return (
          <section key={g.part?.key ?? 'any'} className="stack-sm" aria-label={g.part?.name ?? 'Any time'}>
            {placed && (
              <div className="day-part-head">
                <h3>{g.part?.name ?? `Any time this shift (${shift})`}</h3>
                {g.part && <PartTimes part={g.part} />}
                <small className="muted">{left === 0 ? 'Done' : `${g.tasks.length - left} of ${g.tasks.length}`}</small>
              </div>
            )}
            <ul className="checklist">
              {g.tasks.map((task) => {
                const check = checks.get(task.id);
                const subs = subsOf(task.id);
                return (
                  <li key={task.id}>
                    {task.requires_photo && !check ? (
                      <div className="check-row needs-photo">
                        <span className="checkbox"><Icon name="camera" size={16} /></span>
                        <span className="check-text">
                          {closing && <span className="todo-start"><Icon name="clock" size={14} /> Start at {formatClock(taskStart(task, position, settings))}</span>}
                          <span className="check-label">{task.label}</span>
                          <span className="check-meta photo-note">Photo required</span>
                        </span>
                        <PhotoPicker multiple={false} before={ensureActor} busy={busy === task.id} onFiles={(f) => addPhoto(task, f[0])} className="btn btn-primary btn-sm">Take photo</PhotoPicker>
                      </div>
                    ) : <button className={`check-row ${check ? 'checked' : ''}`} onClick={() => toggle(task)} disabled={loading || busy === task.id} aria-pressed={!!check}>
                      <span className="checkbox">{check && <Icon name="done" size={18} />}</span>
                      <span className="check-text">
                        {closing && <span className="todo-start"><Icon name="clock" size={14} /> Start at {formatClock(taskStart(task, position, settings))}</span>}
                        <span className="check-label">{task.label}</span>
                        {check && <DoneBy name={check.performed_by_name} at={check.checked_at} />}
                      </span>
                    </button>}
                    {check?.photo_path && <div className="check-photo"><PhotoThumb path={check.photo_path} label={task.label} /></div>}
                    {subs.length > 0 && <SubTasks label={task.label} subs={subs} isDone={(id) => checks.has(id)} busy={busy} onToggle={(sub) => toggleSub(task, sub)} />}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </section>
  );
}
