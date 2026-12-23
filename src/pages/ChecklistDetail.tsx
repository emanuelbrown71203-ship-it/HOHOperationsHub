import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { startOf, useChecklists } from '../lib/useChecklists';
import { daysLabel } from '../lib/days';
import { supabase, errorMessage } from '../lib/supabase';
import { formatClock, formatDay, formatTime } from '../lib/dates';
import type { ChecklistCheck, ChecklistItem } from '../lib/types';
import { CleaningOnChecklist } from '../components/CleanJobs';
import { cleaningHubName, tonight } from '../lib/useCleaning';
import Ring from '../components/Ring';
import DateNav from '../components/DateNav';
import Icon from '../components/Icon';
import { useConfirm } from '../components/Confirm';
import { PhotoPicker, PhotoThumb } from '../components/Photo';
import { removeFiles, uploadFile } from '../lib/files';

export default function ChecklistDetail() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const { today, ensureActor, actorLeadId, toast, session, isManager, settings, sectionOn, shiftNames } = useApp();
  const date = params.get('date') || today;
  const { progress, crew, otherDays, loading, reload } = useChecklists(date);
  const [busyItem, setBusyItem] = useState<string | null>(null);
  const confirm = useConfirm();

  const p = progress.find((x) => x.template.id === id);

  /** Photo tasks: upload the picture, then check the task off with it attached. */
  async function checkWithPhoto(item: ChecklistItem, file: File) {
    if (busyItem || !ensureActor()) return;
    setBusyItem(item.id);
    try {
      const { path } = await uploadFile(`checklists/${p?.period ?? date}`, file);
      const { error } = await supabase.from('checklist_checks').insert({ template_id: item.template_id, item_id: item.id, check_date: p?.period ?? date, lead_id: actorLeadId, photo_path: path });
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
        check_date: p?.period ?? date,
        lead_id: actorLeadId,
      });
      setBusyItem(null);
      if (error) toast(error.code === '23505' ? 'Already checked off' : errorMessage(error), 'error');
    }
    reload();
  }

  if (loading) return <div className="page sec-checklists"><div className="spinner" /></div>;
  if (!p) {
    const other = otherDays.find((t) => t.id === id);
    if (other) {
      return (
        <div className="page narrow sec-checklists">
          <Link to="/checklists" className="back-link"><Icon name="back" /> Checklists</Link>
          <div className="page-head">
            <h1>{other.name}</h1>
            <DateNav date={date} today={today} onChange={(d) => setParams({ date: d }, { replace: true })} />
          </div>
          <div className="empty">Nothing on this checklist for {date === today ? 'today' : formatDay(date)}.{other.days?.length ? ` It shows on: ${daysLabel(other.days)}.` : ''}</div>
        </div>
      );
    }
    return (
      <div className="page sec-checklists">
        <Link to="/checklists" className="back-link"><Icon name="back" /> Checklists</Link>
        <div className="empty">This checklist was not found.</div>
      </div>
    );
  }

  const complete = p.total > 0 && p.done === p.total;

  // "Do by" headings: consecutive tasks with the same time share one heading (like the store's old app).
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
  // The day's cleaning shows right under the task that is about it (Setup → the task → "Opens the Cleaning Hub"), otherwise at the end.
  const here = { path: `/checklists/${p.template.id}`, name: p.template.name };
  const clean = tonight(p.cleaning, settings.cleaning_monthly_per_night);
  const cleaningUnder = p.cleaningLine?.id;
  const cleaningCard = clean.total > 0 && <CleaningOnChecklist items={p.cleaning} crew={crew} date={date} shift={p.template.shift} underLine={!!cleaningUnder} reload={reload} from={here} />;
  const showCleaning = () => document.getElementById('checklist-cleaning')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const pageButton = (it: ChecklistItem) => {
    if (!it.opens || !sectionOn(it.opens) || date !== today) return null;
    if (it.opens === 'cleaning' && cleaningCard && it.id === cleaningUnder) return null; // the card below has the button
    const at = shiftNames.includes(p.template.shift) ? `?shift=${encodeURIComponent(p.template.shift)}&part=leave` : '';
    const [to, icon, name] = ({ cleaning: ['/cleaning', 'broom', `the ${cleaningHubName(settings)}`], waste: ['/waste', 'trash', 'the Waste Log'], handoff: [`/handoff${at}`, 'swap', 'Shift Handoff'] } as const)[it.opens];
    return <Link className="btn btn-ghost btn-sm task-page" to={to} state={{ from: here }}><Icon name={icon} size={16} /> Open {name}</Link>;
  };
  const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

  return (
    <div className="page narrow sec-checklists">
      <Link to="/checklists" className="back-link"><Icon name="back" /> Checklists</Link>
      <div className="page-head">
        <h1>{p.template.name}</h1>
        <DateNav date={date} today={today} onChange={(d) => setParams({ date: d }, { replace: true })} />
      </div>

      <div className={`summary ${complete ? 'summary-done' : ''}`}>
        <Ring done={p.done} total={p.total} size={72} stroke={8} />
        <div>
          <span className="shift-tag">
            {p.template.shift === 'Any' ? 'Any shift' : `${p.template.shift} shift`}
            {p.template.frequency === 'weekly' ? ` · Weekly (week of ${formatDay(p.period)})` : p.template.days?.length ? ` · ${daysLabel(p.template.days)}` : ''}
          </span>
          {startOf(p.template, settings) && <span className="list-start"><Icon name="clock" size={16} /> Starts {startOf(p.template, settings)}</span>}
          <strong className="summary-title">{complete ? 'All done!' : `${p.done} of ${p.total} complete`}</strong>
          <span className="muted small">{date !== today ? 'Viewing a past day' : complete ? 'Nice work, team.' : 'Tap a task when it’s done.'}</span>
          {cleaningCard && (
            <button type="button" className="link-btn jump-link" onClick={showCleaning}>
              <Icon name="broom" size={16} /> {clean.left ? `Includes cleaning: ${clean.done} of ${clean.total} done. See it` : 'Cleaning is all done. See it'}
            </button>
          )}
        </div>
      </div>

      {p.items.length === 0 ? p.cleaning.length === 0 && (
        <div className="empty">This checklist has no items yet.</div>
      ) : (
        <ul className="checklist">
          {p.items.flatMap((item, i) => {
            const check = p.checks.get(item.id);
            const h = headingAt.get(i);
            const late = !!h?.time && h.left > 0 && nowMin >= minutes(h.time);
            // The cleaning line checks itself off once the cleaning under it is done; until then a tap shows what's left.
            const waits = item.id === cleaningUnder && !item.requires_photo && !check && clean.left > 0;
            const heading = h && (
              <li key={`h-${item.id}`} className={`check-group ${late ? 'late' : ''} ${h.time ? '' : 'anytime'}`}>
                <Icon name="clock" size={15} />
                <span>{h.time ? `By ${formatClock(h.time)}` : 'Any time this shift'}</span>
                <small>{h.left === 0 ? 'Done' : late ? `Late · ${h.left} left` : `${h.count} task${h.count === 1 ? '' : 's'}`}</small>
              </li>
            );
            return [heading, (
              <li key={item.id} className={item.requires_photo ? 'photo-task' : ''}>
                {item.requires_photo && !check ? (
                  <div className="check-row needs-photo">
                    <span className="checkbox"><Icon name="camera" size={16} /></span>
                    <span className="check-text">
                      <span className="check-label">{item.label} {dayTag(item)}</span>
                      {item.details && <span className="check-details">{item.details}</span>}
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
                    {item.details && <span className="check-details">{item.details}</span>}
                    {waits && <span className="check-details">Checks itself off when the cleaning below is done.</span>}
                    {check && (
                      <span className="check-meta">
                        {check.performed_by_name} · {formatTime(check.checked_at)}
                      </span>
                    )}
                  </span>
                </button>
                )}
                {check?.photo_path && <div className="check-photo"><PhotoThumb path={check.photo_path} label={item.label} /></div>}
                {pageButton(item)}
                {item.id === cleaningUnder && cleaningCard}
              </li>
            )];
          })}
        </ul>
      )}
      {!cleaningUnder && cleaningCard}
    </div>
  );
}
