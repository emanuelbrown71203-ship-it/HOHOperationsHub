import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { supabase, errorMessage } from '../lib/supabase';
import { formatDay, formatTime, timeAgo } from '../lib/dates';
import { removeFiles, uploadFile } from '../lib/files';
import { blockLabel, cleaningHubName, whenLabel, type CleanItem } from '../lib/useCleaning';
import type { CleaningCrewMember } from '../lib/types';
import { PersonTag, useCleaningPeople } from './CleaningCrew';
import Icon from './Icon';
import Modal from './Modal';
import { PhotoThumb } from './Photo';
import { useConfirm } from './Confirm';

/** Checking cleaning tasks off and on, the same way in the Cleaning Hub and on a checklist. Render `photoInput` once. */
export function useCleanActions(date: string, reload: () => void, onDone?: (item: CleanItem) => void) {
  const { shift, isManager, session, ensureActor, actorLeadId, toast } = useApp();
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
          reload();
        },
      });
      onDone?.(item);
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
    if (mine) {
      toast(`Unchecked “${item.task.name}”`, 'ok', {
        undo: async () => {
          const { error: e } = await supabase.from('cleaning_logs').insert({ task_id: item.task.id, done_on: log.done_on, shift: log.shift, lead_id: actorLeadId, photo_path: log.photo_path });
          if (e) toast(errorMessage(e), 'error');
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

/** The cleaning tasks that sit on a checklist. Checking one off here checks it off in the Cleaning Hub too. */
export function CleaningOnChecklist({ items, crew, date, reload, from }: { items: CleanItem[]; crew: CleaningCrewMember[]; date: string; reload: () => void; from: { path: string; name: string } }) {
  const { settings, sectionOn, today } = useApp();
  // The hub only shows today, so there's nothing to jump to from a past day.
  const hub = sectionOn('cleaning') && date === today;
  const left = items.filter((i) => i.status !== 'done').length;
  const { busy, markDone, undoDone, photoInput } = useCleanActions(date, reload);
  const personFor = useCleaningPeople(date, crew);
  const [open, setOpen] = useState<CleanItem | null>(null);
  return (
    <section id="checklist-cleaning" className="card clean-group sec-cleaning">
      <div className="row-between wrap">
        <h2 className="clean-group-title"><span className="dot" />{cleaningHubName(settings)}</h2>
        <span className={`pill ${left ? '' : 'pill-ok'}`}>{left ? `${left} of ${items.length} left` : 'All done'}</span>
      </div>
      <p className="muted small">{date === today ? 'Today’s cleaning. ' : ''}Check each one off here or on the cleaning page. It counts in both places.</p>
      <ul className="clean-list">
        {items.map((i) => (
          <CleanRow key={i.task.id} item={i} person={personFor(i.task)} busy={busy === i.task.id} onCheck={() => (i.status === 'done' ? undoDone(i) : markDone(i))} onOpen={() => setOpen(i)} />
        ))}
      </ul>
      {hub && <Link className="btn btn-ghost btn-block" to="/cleaning" state={{ from }}><Icon name="broom" size={18} /> Open the {cleaningHubName(settings)}</Link>}
      {photoInput}
      {open && <CleanSheet hub={hub ? { job: open.task.id, from } : undefined} item={items.find((i) => i.task.id === open.task.id) ?? open} busy={busy === open.task.id} onDone={markDone} onUndo={undoDone} onClose={() => setOpen(null)} />}
    </section>
  );
}

function statusLine(i: CleanItem) {
  if (i.status === 'done') return <><Icon name="done" size={14} /> {i.today?.performed_by_name} · {i.today ? formatTime(i.today.done_at) : ''}</>;
  if (i.status === 'overdue') return <>{i.overdueDays} day{i.overdueDays === 1 ? '' : 's'} overdue{i.last ? ` · last done ${formatDay(i.last.done_on)}` : ''}</>;
  if (i.status === 'later') return <>Next: {formatDay(i.dueOn)}</>;
  return i.last ? <>Last done {formatDay(i.last.done_on)} by {i.last.performed_by_name}</> : <>Not done yet</>;
}

export function CleanRow({ item: i, person, picked, busy, onCheck, onOpen }: { item: CleanItem; person?: string; picked?: boolean; busy: boolean; onCheck: () => void; onOpen: () => void }) {
  const done = i.status === 'done';
  const { settings } = useApp();
  // The job someone tapped on a checklist: bring it into view when the page opens, scrolling only if it has to so the title stays visible.
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (picked) row.current?.scrollIntoView({ block: 'nearest' });
  }, [picked]);
  return (
    <li className={`clean-row clean-${i.status} ${picked ? 'clean-picked' : ''}`} ref={row}>
      <button
        className={`clean-check ${done ? 'on' : ''}`}
        onClick={onCheck}
        disabled={busy || i.status === 'later'}
        aria-label={done ? `Uncheck ${i.task.name}` : i.task.requires_photo ? `Take a photo to finish ${i.task.name}` : `Mark ${i.task.name} done`}
      >
        {busy ? <span className="mini-spinner" /> : <Icon name={done ? 'done' : i.task.requires_photo ? 'camera' : 'done'} size={20} />}
      </button>
      <button className="clean-text" onClick={onOpen}>
        <strong>{i.task.name}</strong>
        <small className="clean-meta">
          {whenLabel(i.task)} · {i.task.shift === 'Any' ? 'Any shift' : `${i.task.shift} shift`}
          {person && <PersonTag name={person} />}
          {i.task.time_block && <span>{blockLabel(settings, i.task.time_block)}</span>}
          {i.task.requires_photo && !done && <span className="photo-need"><Icon name="camera" size={12} /> Photo</span>}
        </small>
        <small className={`clean-status ${i.status}`}>{statusLine(i)}</small>
      </button>
    </li>
  );
}

export function CleanSheet({ item: i, history, hub, busy, onDone, onUndo, onClose }: { item: CleanItem; hub?: { job: string; from: { path: string; name: string } }; history?: CleanItem['last'][]; busy: boolean; onDone: (i: CleanItem) => void; onUndo: (i: CleanItem) => void; onClose: () => void }) {
  const { settings } = useApp();
  return (
    <Modal title={i.task.name} onClose={onClose}>
      <div className="stack">
        <p className="muted">
          {i.task.area} · {whenLabel(i.task)} · {i.task.shift === 'Any' ? 'any shift' : `${i.task.shift} shift`}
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
        {hub && <Link className="btn btn-ghost btn-block" to={`/cleaning?job=${hub.job}`} state={{ from: hub.from }}><Icon name="broom" size={18} /> See it in the {cleaningHubName(settings)}</Link>}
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
