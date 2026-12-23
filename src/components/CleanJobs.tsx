import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { supabase, errorMessage } from '../lib/supabase';
import { formatDay, formatTime, timeAgo } from '../lib/dates';
import { removeFiles, uploadFile } from '../lib/files';
import { WEEKDAYS, dayOf, runsOn } from '../lib/days';
import { blockLabel, cleaningFor, closingCleaningName, tonight, whenLabel, type CleanItem } from '../lib/useCleaning';
import type { ChecklistItem, ChecklistTemplate, CleaningCrewMember } from '../lib/types';
import { PersonTag, useCleaningPeople } from './CleaningCrew';
import Fold from './Fold';
import Icon from './Icon';
import Modal from './Modal';
import { PhotoThumb } from './Photo';
import { useConfirm } from './Confirm';

/**
 * Keeps each checklist's cleaning line ("Today's PM Cleaning and 1 Monthly Cleaning") in step with the cleaning itself:
 * checked off when the last of the night's cleaning is done, unchecked when something is undone.
 */
async function syncCleaningLines(date: string, items: CleanItem[], perNight: number, lead_id: string | null, undone: boolean) {
  const { data: lines } = await supabase.from('checklist_items').select('*').eq('active', true).eq('opens', 'cleaning');
  if (!lines?.length) return;
  const { data: lists } = await supabase.from('checklist_templates').select('*').eq('active', true).eq('frequency', 'daily');
  for (const list of (lists as ChecklistTemplate[] | null) ?? []) {
    const line = (lines as ChecklistItem[]).filter((l) => l.template_id === list.id && !l.parent_id && runsOn(l.days, date)).sort((a, b) => a.sort_order - b.sort_order)[0];
    if (!line || line.requires_photo || !runsOn(list.days, date)) continue;
    const n = tonight(cleaningFor(items, list, true), perNight);
    // An error here only means the line was already checked, or belongs to someone else: it can still be tapped by hand.
    if (n.total > 0 && n.left === 0) await supabase.from('checklist_checks').insert({ template_id: list.id, item_id: line.id, check_date: date, lead_id });
    else if (undone && n.left > 0) await supabase.from('checklist_checks').delete().eq('item_id', line.id).eq('check_date', date);
  }
}

/** Checking cleaning tasks off and on, the same way in the Cleaning Hub, on the Closing Lead page and on a checklist. Render `photoInput` once. */
export function useCleanActions(date: string, allItems: CleanItem[], reload: () => void, onDone?: (after: CleanItem[]) => void) {
  const { shift, isManager, session, ensureActor, actorLeadId, toast, settings } = useApp();
  const latest = useRef(allItems);
  latest.current = allItems;
  /** The night's cleaning once `id` is done, or not done. */
  const withTask = (id: string, done: boolean) => latest.current.map((i): CleanItem => (i.task.id === id ? { ...i, status: done ? 'done' : i.task.monthly ? 'choose' : 'due' } : i));
  const sync = (after: CleanItem[], undone = false) => syncCleaningLines(date, after, settings.cleaning_monthly_per_night, actorLeadId, undone);
  const confirm = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  const photoFor = useRef<CleanItem | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function markDone(item: CleanItem, file?: File) {
    if (busy || !ensureActor()) return;
    if (item.task.requires_photo && !file) {
      photoFor.current = item;
      fileInput.current?.click();
      return;
    }
    setBusy(item.task.id);
    let photo_path: string | null = null;
    try {
      if (file) photo_path = (await uploadFile(`cleaning/${date}`, file)).path;
      const { data, error } = await supabase.from('cleaning_logs').insert({ task_id: item.task.id, done_on: date, shift, lead_id: actorLeadId, photo_path }).select().single();
      if (error) throw error;
      const logId = (data as { id: string }).id;
      toast(`Done: ${item.task.name}`, 'ok', {
        undo: async () => {
          await supabase.from('cleaning_logs').delete().eq('id', logId);
          if (photo_path) await removeFiles([photo_path]);
          await sync(withTask(item.task.id, false), true);
          reload();
        },
      });
      const after = withTask(item.task.id, true);
      onDone?.(after);
      await sync(after);
    } catch (e) {
      if (photo_path) await removeFiles([photo_path]);
      toast((e as { code?: string }).code === '23505' ? 'Already checked off' : errorMessage(e), 'error');
    } finally {
      setBusy(null);
      reload();
    }
  }

  async function undoDone(item: CleanItem) {
    const log = item.today;
    if (!log || busy) return;
    const mine = log.user_id === session?.user.id;
    if (!mine && !isManager) return toast(`Only ${log.performed_by_name}'s account or a lead can uncheck this.`, 'error');
    if (!mine && !(await confirm({ title: 'Uncheck this cleaning task?', body: `“${item.task.name}” was checked off by ${log.performed_by_name}.`, confirmLabel: 'Uncheck' }))) return;
    setBusy(item.task.id);
    const { error } = await supabase.from('cleaning_logs').delete().eq('id', log.id);
    setBusy(null);
    if (error) return toast(errorMessage(error), 'error');
    await sync(withTask(item.task.id, false), true);
    if (mine) {
      toast(`Unchecked “${item.task.name}”`, 'ok', {
        undo: async () => {
          const { error: e } = await supabase.from('cleaning_logs').insert({ task_id: item.task.id, done_on: log.done_on, shift: log.shift, lead_id: actorLeadId, photo_path: log.photo_path });
          if (e) toast(errorMessage(e), 'error');
          else await sync(withTask(item.task.id, true));
          reload();
        },
      });
    } else if (log.photo_path) await removeFiles([log.photo_path]);
    reload();
  }

  const photoInput = (
    <input
      ref={fileInput}
      type="file"
      accept="image/*"
      capture="environment"
      hidden
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        const item = photoFor.current;
        photoFor.current = null;
        if (f && item) markDone(item, f);
      }}
    />
  );
  return { busy, markDone, undoDone, photoInput };
}

type CleanActions = ReturnType<typeof useCleanActions>;

/**
 * The night's cleaning in the two parts of the closing lead's list: 1 today's cleaning, 2 one monthly cleaning.
 * The same on the Closing Lead page and under the cleaning line of a checklist.
 */
export function NightCleaning({ items, crew, date, shiftLabel, picked, actions, onOpen }: { items: CleanItem[]; crew: CleaningCrewMember[]; date: string; shiftLabel?: string; picked?: string | null; actions: CleanActions; onOpen: (i: CleanItem) => void }) {
  const { settings, today } = useApp();
  const personFor = useCleaningPeople(date, crew);
  const n = tonight(items, settings.cleaning_monthly_per_night);
  const day = WEEKDAYS[dayOf(date)];
  const onDuty = crew.filter((c) => c.days.includes(dayOf(date)));
  // One person on: their name goes in the heading. More than one: a name on each task.
  const onlyOne = onDuty.length === 1 && settings.cleaning_split === 'day' ? onDuty[0].name : undefined;
  const crewOrder = (i: CleanItem) => { const at = crew.findIndex((c) => c.name === personFor(i.task)); return at < 0 ? 99 : at; };
  const daily = [...n.daily].sort((a, b) => crewOrder(a) - crewOrder(b) || (a.task.time_block ?? 3) - (b.task.time_block ?? 3));
  const row = (i: CleanItem) => (
    <CleanRow key={i.task.id} item={i} picked={picked === i.task.id} person={onlyOne || i.status === 'choose' ? undefined : personFor(i.task)} busy={actions.busy === i.task.id} onCheck={() => (i.status === 'done' ? actions.undoDone(i) : actions.markDone(i))} onOpen={() => onOpen(i)} />
  );
  const howMany = n.need > 1 ? `${n.need} monthly cleanings` : 'One monthly cleaning';
  const otherPicks = n.picks.map(row);
  return (
    <div className="night-cleaning">
      <h2 className="check-group night-part">
        {n.monthly.length > 0 && <b>1</b>}
        <span>{date === today ? 'Today’s' : `${day}’s`}{shiftLabel ? ` ${shiftLabel}` : ''} cleaning</span>
        {onlyOne && <PersonTag name={onlyOne} />}
        <small>{daily.length === 0 ? '' : n.dailyDone === daily.length ? 'Done' : `${n.dailyDone} of ${daily.length} done`}</small>
      </h2>
      {daily.length === 0 ? <p className="muted small night-note">Nothing is set for {day}.</p> : <ul className="checklist">{daily.map(row)}</ul>}
      {n.monthly.length > 0 && (
        <>
          <h2 className="check-group night-part">
            <b>2</b>
            <span>{howMany}</span>
            <small>{n.stillToPick === 0 ? 'Done' : n.monthlyDone.length ? `${n.monthlyDone.length} of ${n.need} done` : ''}</small>
          </h2>
          {n.need === 0
            ? <p className="muted small night-note">Every monthly task is done. They come back on the 1st.</p>
            : <p className="muted small night-note">{n.stillToPick > 0 ? `Pick ${n.stillToPick === 1 ? (n.monthlyDone.length ? 'one more' : 'one') : n.stillToPick} to do ${date === today ? 'tonight' : 'that night'}. Once it’s done, it’s off this list until next month. ` : ''}Done this month: {n.monthly.length - n.picks.length} of {n.monthly.length}.</p>}
          {n.monthlyDone.length > 0 && <ul className="checklist">{n.monthlyDone.map(row)}</ul>}
          {n.picks.length > 0 && (n.stillToPick > 0
            ? <ul className="checklist">{otherPicks}</ul>
            : <Fold title="Do another one" summary={`${n.picks.length} left this month`}><ul className="checklist">{otherPicks}</ul></Fold>)}
        </>
      )}
    </div>
  );
}

/** A checklist's cleaning. Checking one off here checks it off in the Cleaning Hub too. */
export function CleaningOnChecklist({ items, crew, date, shift, underLine, reload, from }: { items: CleanItem[]; crew: CleaningCrewMember[]; date: string; shift: string; underLine: boolean; reload: () => void; from: { path: string; name: string } }) {
  const { settings, offForTeam, today } = useApp();
  // No way over to the Cleaning Hub while it's off, or from a past day (it only shows today).
  const hub = !offForTeam('cleaning') && date === today;
  const n = tonight(items, settings.cleaning_monthly_per_night);
  const actions = useCleanActions(date, items, reload);
  const [open, setOpen] = useState<CleanItem | null>(null);
  return (
    <section id="checklist-cleaning" className="card sec-cleaning">
      <div className="row-between wrap">
        <h2 className="clean-group-title"><span className="dot" />{closingCleaningName(settings)}</h2>
        {n.total > 0 && <span className={`pill ${n.left ? '' : 'pill-ok'}`}>{n.left ? `${n.done} of ${n.total} done` : 'All done'}</span>}
      </div>
      {n.total > 0 && <p className="muted small">Check each one off right here{underLine ? '. The task above checks itself off when it’s all done' : ''}.</p>}
      <NightCleaning items={items} crew={crew} date={date} shiftLabel={shift === 'Any' ? undefined : shift} actions={actions} onOpen={setOpen} />
      {hub && <Link className="btn btn-ghost btn-block" to="/cleaning" state={{ from }}><Icon name="broom" size={18} /> See all cleaning in the Cleaning Hub</Link>}
      {actions.photoInput}
      {open && <CleanSheet hub={hub ? { job: open.task.id, from } : undefined} item={items.find((i) => i.task.id === open.task.id) ?? open} busy={actions.busy === open.task.id} onDone={actions.markDone} onUndo={actions.undoDone} onClose={() => setOpen(null)} />}
    </section>
  );
}

function statusLine(i: CleanItem) {
  if (i.status === 'done') return <><Icon name="done" size={14} /> {i.today?.performed_by_name} · {i.today ? formatTime(i.today.done_at) : ''}</>;
  if (i.status === 'overdue') return <>{i.overdueDays} day{i.overdueDays === 1 ? '' : 's'} overdue{i.last ? ` · last done ${formatDay(i.last.done_on)}` : ''}</>;
  if (i.status === 'later' && i.task.monthly) return <>Done {i.last && formatDay(i.last.done_on)} by {i.last?.performed_by_name} · back {formatDay(i.dueOn)}</>;
  if (i.status === 'later') return <>Next: {formatDay(i.dueOn)}</>;
  return i.last ? <>Last done {formatDay(i.last.done_on)} by {i.last.performed_by_name}</> : <>Not done yet</>;
}

/** One cleaning task, in the same row a checklist task has. */
export function CleanRow({ item: i, person, picked, busy, onCheck, onOpen }: { item: CleanItem; person?: string; picked?: boolean; busy: boolean; onCheck: () => void; onOpen: () => void }) {
  const done = i.status === 'done';
  const { settings } = useApp();
  // The task someone tapped on a checklist: bring it into view when the page opens, scrolling only if it has to so the title stays visible.
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (picked) row.current?.scrollIntoView({ block: 'nearest' });
  }, [picked]);
  const tags = [i.task.area !== 'Kitchen' && i.task.area, i.status === 'later' && !i.task.monthly && whenLabel(i.task), i.task.time_block && blockLabel(settings, i.task.time_block)].filter(Boolean).join(' · ');
  const text = (
    <span className="check-text">
      <span className="check-label">{i.task.name}</span>
      {i.task.instructions && <span className="check-details">{i.task.instructions}</span>}
      {(tags || person) && <span className="clean-meta">{person && <PersonTag name={person} />}{tags}</span>}
      <span className={`clean-status ${i.status}`}>{statusLine(i)}</span>
    </span>
  );
  return (
    <li className={`clean-line ${picked ? 'clean-picked' : ''}`} ref={row}>
      {i.status === 'later' ? (
        <div className="check-row is-later">{text}</div>
      ) : i.task.requires_photo && !done ? (
        <div className="check-row needs-photo">
          <span className="checkbox"><Icon name="camera" size={16} /></span>
          {text}
          <button type="button" className="btn btn-primary btn-sm" onClick={onCheck} disabled={busy} aria-label={`Take a photo to finish ${i.task.name}`}><Icon name="camera" size={16} /> {busy ? 'Saving…' : 'Take photo'}</button>
        </div>
      ) : (
        <button type="button" className={`check-row ${done ? 'checked' : ''}`} onClick={onCheck} disabled={busy} aria-pressed={done}>
          <span className="checkbox">{done && <Icon name="done" size={18} />}</span>
          {text}
        </button>
      )}
      <button type="button" className="icon-btn clean-more" onClick={onOpen} aria-label={`More about ${i.task.name}`}><Icon name="chevron" size={18} /></button>
      {done && i.today?.photo_path && <div className="check-photo"><PhotoThumb path={i.today.photo_path} label={i.task.name} /></div>}
    </li>
  );
}

export function CleanSheet({ item: i, history, hub, busy, onDone, onUndo, onClose }: { item: CleanItem; hub?: { job: string; from: { path: string; name: string } }; history?: CleanItem['last'][]; busy: boolean; onDone: (i: CleanItem) => void; onUndo: (i: CleanItem) => void; onClose: () => void }) {
  return (
    <Modal title={i.task.name} onClose={onClose}>
      <div className="stack">
        <p className="muted">
          {[i.task.area !== 'Kitchen' && i.task.area, whenLabel(i.task), i.task.shift === 'Any' ? 'any shift' : `${i.task.shift} shift`].filter(Boolean).join(' · ')}
          {i.task.requires_photo && ' · photo required'}
        </p>
        {i.task.instructions && <p className="clean-instructions">{i.task.instructions}</p>}
        <p className={`clean-status big ${i.status}`}>{statusLine(i)}</p>
        {i.status === 'done' ? (
          <button className="btn btn-ghost btn-block" onClick={() => onUndo(i)} disabled={busy}>Uncheck</button>
        ) : i.status !== 'later' ? (
          <button className="btn btn-primary btn-block" onClick={() => { onDone(i); onClose(); }} disabled={busy}>
            <Icon name={i.task.requires_photo ? 'camera' : 'done'} size={18} /> {i.task.requires_photo ? 'Take a photo and mark done' : 'Mark done'}
          </button>
        ) : null}
        {hub && <Link className="btn btn-ghost btn-block" to={`/cleaning?job=${hub.job}`} state={{ from: hub.from }}><Icon name="broom" size={18} /> See it in the Cleaning Hub</Link>}
        {history && <h3>Recent</h3>}
        {!history ? null : history.length === 0 ? (
          <p className="muted small">Not done in the last year.</p>
        ) : (
          <ul className="clean-history">
            {history.map((h) => h && (
              <li key={h.id}>
                <span><strong>{formatDay(h.done_on)}</strong> · {h.performed_by_name}{h.shift ? ` · ${h.shift}` : ''} <span className="muted small">({timeAgo(h.done_at)})</span></span>
                {h.photo_path && <PhotoThumb path={h.photo_path} label={`${i.task.name}, ${formatDay(h.done_on)}`} />}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
