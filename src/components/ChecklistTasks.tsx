import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import type { ChecklistProgress } from '../lib/useChecklists';
import { daysLabel } from '../lib/days';
import { supabase, errorMessage } from '../lib/supabase';
import { formatClock } from '../lib/dates';
import type { ChecklistCheck, ChecklistItem } from '../lib/types';
import { tonight } from '../lib/useCleaning';
import { removeFiles, uploadFile } from '../lib/files';
import { CleaningOnChecklist } from './CleanJobs';
import { useConfirm } from './Confirm';
import Icon from './Icon';
import NoteText, { DoneBy } from './NoteText';
import { PhotoPicker, PhotoThumb } from './Photo';
import SubTasks from './SubTasks';

/** Goes to the cleaning on this page: under its task on a checklist, in its own place on the Closing Lead page. */
export const showCleaning = () => document.getElementById('checklist-cleaning')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

/** A checklist's tasks, checked off in place. The same on the checklist's own page and on the Closing Lead page. */
export default function ChecklistTasks({ p, date, here, reload, cleaningApart = false }: { p: ChecklistProgress; date: string; here: { path: string; name: string }; reload: () => void; cleaningApart?: boolean }) {
  const { today, ensureActor, actorName, actorLeadId, toast, session, isManager, sectionOn, shiftNames } = useApp();
  const [busyItem, setBusyItem] = useState<string | null>(null);
  const confirm = useConfirm();

  /** Photo tasks: upload the picture, then check the task off with it attached. */
  async function checkWithPhoto(item: ChecklistItem, file: File) {
    if (busyItem || !ensureActor()) return;
    setBusyItem(item.id);
    try {
      const { path } = await uploadFile(`checklists/${p.period}`, file);
      const { error } = await supabase.from('checklist_checks').insert({ template_id: item.template_id, item_id: item.id, check_date: p.period, lead_id: actorLeadId, photo_path: path });
      if (error) {
        await removeFiles([path]);
        throw error;
      }
    } catch (e) {
      toast((e as { code?: string }).code === '23505' ? 'Already checked off' : errorMessage(e), 'error');
    }
    setBusyItem(null);
    reload();
  }

  /** Ticking off the last subtask finishes the big task too, unless that one needs a photo or waits for the cleaning. */
  async function toggleSub(parent: ChecklistItem, sub: ChecklistItem, waits: boolean) {
    const check = p.checks.get(sub.id);
    const last = !check && !p.checks.get(parent.id) && !parent.requires_photo && !waits && (p.subtasks.get(parent.id) ?? []).every((x) => x.id === sub.id || p.checks.has(x.id));
    const before = busyItem;
    await toggle(sub, check);
    if (last && !before && actorName) {
      await supabase.from('checklist_checks').insert({ template_id: parent.template_id, item_id: parent.id, check_date: p.period, lead_id: actorLeadId });
      reload();
    }
  }

  async function toggle(item: ChecklistItem, check: ChecklistCheck | undefined) {
    if (busyItem) return;
    if (check) {
      const mine = check.user_id === session?.user.id;
      if (!mine && !isManager) {
        toast(`Only ${check.performed_by_name}'s account or a lead can uncheck this.`, 'error');
        return;
      }
      // Someone else's check-off: ask first (Undo would put your name on it). Your own: Undo instead.
      if (!mine && !(await confirm({ title: 'Uncheck this task?', body: `"${item.label}" was checked off by ${check.performed_by_name}.${check.photo_path ? ' Its photo is removed too.' : ''}`, confirmLabel: 'Uncheck' }))) return;
      setBusyItem(item.id);
      const { error } = await supabase.from('checklist_checks').delete().eq('id', check.id);
      setBusyItem(null);
      if (error) toast(errorMessage(error), 'error');
      else if (mine) {
        toast(`Unchecked “${item.label}”`, 'ok', {
          undo: async () => {
            const { error: e } = await supabase.from('checklist_checks').insert({ template_id: item.template_id, item_id: item.id, check_date: check.check_date, lead_id: actorLeadId, photo_path: check.photo_path });
            if (e) toast(errorMessage(e), 'error');
            reload();
          },
        });
      } else if (check.photo_path) removeFiles([check.photo_path]);
    } else {
      if (!ensureActor()) return;
      setBusyItem(item.id);
      const { error } = await supabase.from('checklist_checks').insert({
        template_id: item.template_id,
        item_id: item.id,
        check_date: p.period,
        lead_id: actorLeadId,
      });
      setBusyItem(null);
      if (error) toast(error.code === '23505' ? 'Already checked off' : errorMessage(error), 'error');
    }
    reload();
  }

  // "Start by" headings: consecutive tasks with the same time share one heading (like the store's old app).
  const now = new Date();
  const nowMin = date < today ? Infinity : date > today ? -1 : now.getHours() * 60 + now.getMinutes();
  const timeOf = (it: ChecklistItem) => it.due_time?.slice(0, 5) ?? null;
  const headingAt = new Map<number, { time: string | null; count: number; left: number }>();
  p.items.forEach((it, i) => {
    const t = timeOf(it);
    const prev = i > 0 ? timeOf(p.items[i - 1]) : null;
    if (t === prev) return;
    if (!t && i === 0) return; // untimed tasks at the very top need no heading
    let count = 0;
    let left = 0;
    for (let j = i; j < p.items.length && timeOf(p.items[j]) === t; j++) {
      count++;
      if (!p.checks.get(p.items[j].id)) left++;
    }
    headingAt.set(i, { time: t, count, left });
  });
  const dayTag = (it: ChecklistItem) => p.template.frequency !== 'weekly' && !!it.days?.length && <span className="day-tag"><Icon name="calendar" size={13} /> {daysLabel(it.days)}</span>;
  // The day's cleaning shows right under the task that is about it (Setup → the task → "Shows tonight's cleaning"), otherwise at the end.
  const clean = tonight(p.cleaning);
  const cleaningUnder = p.cleaningLine?.id;
  // On the Closing Lead page the cleaning has its own place, so it isn't repeated here.
  const cleaningCard = !cleaningApart && (clean.total > 0 || !!cleaningUnder) && <CleaningOnChecklist items={p.cleaning} date={date} underLine={!!cleaningUnder} reload={reload} from={here} />;
  const pageButton = (it: ChecklistItem) => {
    const page = it.opens ?? it.opens_photos;
    if (!page || page === 'cleaning' || !sectionOn(page === 'closing' ? 'handoff' : page) || date !== today) return null; // the cleaning itself is on the page
    const at = shiftNames.includes(p.template.shift) ? `?shift=${encodeURIComponent(p.template.shift)}&part=leave` : '';
    const [to, icon, name] = ({ waste: ['/waste', 'trash', 'the Waste Log'], handoff: [`/handoff${at}`, 'swap', 'Shift Handoff'], shared: ['/shared-table', 'heart', 'Shared Table'], closing: [`/handoff${at}`, 'camera', 'the closing pictures'] } as const)[page];
    return <Link className="btn btn-ghost btn-sm task-page" to={to} state={{ from: here }}><Icon name={icon} size={16} /> Open {name}</Link>;
  };
  const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

  return (
    <>
      {p.template.on_paper && <p className="muted small"><Icon name="file" size={14} /> This list is done on paper. {p.items.length ? 'Only the tasks that need a picture are here.' : 'Nothing on it needs a picture.'}</p>}
      {p.items.length === 0 ? !cleaningCard && !p.template.on_paper && (
        <div className="empty">This checklist has no items yet.</div>
      ) : (
        <ul className="checklist">
          {p.items.flatMap((item, i) => {
            const check = p.checks.get(item.id);
            const h = headingAt.get(i);
            // These are start times, not deadlines, so nothing here is ever called late.
            const started = !!h?.time && h.left > 0 && nowMin >= minutes(h.time);
            // The cleaning line checks itself off once the cleaning under it is done; until then a tap shows what's left.
            const waits = item.id === cleaningUnder && !item.requires_photo && !check && clean.left > 0;
            const heading = h && (
              <li key={`h-${item.id}`} className={`check-group ${started ? 'started' : ''} ${h.time ? '' : 'anytime'}`}>
                <Icon name="clock" size={15} />
                <span>{h.time ? `Start by ${formatClock(h.time)}` : 'No set time'}</span>
                <small>{h.left === 0 ? 'Done' : date < today ? `${h.left} not done` : started ? `Time to start · ${h.left} left` : `${h.count} task${h.count === 1 ? '' : 's'}`}</small>
              </li>
            );
            return [heading, (
              <li key={item.id} className={item.requires_photo ? 'photo-task' : ''}>
                {item.requires_photo && !check ? (
                  <div className="check-row needs-photo">
                    <span className="checkbox"><Icon name="camera" size={16} /></span>
                    <span className="check-text">
                      <span className="check-label">{item.label} {dayTag(item)}</span>
                      {item.details && <NoteText className="check-details" text={item.details} />}
                      <span className="check-meta photo-note">Photo required</span>
                    </span>
                    <PhotoPicker multiple={false} busy={busyItem === item.id} onFiles={(f) => checkWithPhoto(item, f[0])} className="btn btn-primary btn-sm">Take photo</PhotoPicker>
                  </div>
                ) : (
                <button
                  className={`check-row ${check ? 'checked' : ''}`}
                  onClick={() => (waits ? showCleaning() : toggle(item, check))}
                  disabled={busyItem === item.id}
                  aria-pressed={!!check}
                >
                  <span className="checkbox">{check && <Icon name="done" size={18} />}</span>
                  <span className="check-text">
                    <span className="check-label">{item.label} {dayTag(item)}</span>
                    {item.details && <NoteText className="check-details" text={item.details} />}
                    {waits && <span className="check-details">{cleaningApart ? 'Checks itself off when tonight’s cleaning is done. Tap to see it.' : 'Checks itself off when the cleaning below is done.'}</span>}
                    {check && <DoneBy name={check.performed_by_name} at={check.checked_at} />}
                  </span>
                </button>
                )}
                {check?.photo_path && <div className="check-photo"><PhotoThumb path={check.photo_path} label={item.label} /></div>}
                {!!p.subtasks.get(item.id)?.length && <SubTasks label={item.label} subs={p.subtasks.get(item.id)!} isDone={(id) => p.checks.has(id)} busy={busyItem} onToggle={(sub) => toggleSub(item, sub, waits)} />}
                {pageButton(item)}
                {item.id === cleaningUnder && cleaningCard}
              </li>
            )];
          })}
        </ul>
      )}
      {!cleaningUnder && cleaningCard}
    </>
  );
}
