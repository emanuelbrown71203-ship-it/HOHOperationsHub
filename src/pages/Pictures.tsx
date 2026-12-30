import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import BackLink from '../components/BackLink';
import { celebrate } from '../components/Celebrate';
import { ClosedToday } from '../components/ClosedToday';
import DateNav from '../components/DateNav';
import { EditButton, PrintButton } from '../components/EditInPlace';
import Fold from '../components/Fold';
import Icon from '../components/Icon';
import NoteText, { DoneBy } from '../components/NoteText';
import { PhotoPicker, PhotoThumb } from '../components/Photo';
import Ring from '../components/Ring';
import { useApp } from '../lib/app';
import { formatClock, formatDay } from '../lib/dates';
import { removeFiles, uploadFile } from '../lib/files';
import { isClosed } from '../lib/handoff';
import { picturesIn, picturesPath, storedName, storeName, type PaperKind } from '../lib/paper';
import { supabase, errorMessage } from '../lib/supabase';
import { periodFor, useChecklists } from '../lib/useChecklists';
import { usePictures, type PictureTask } from '../lib/usePictures';

/**
 * What the QR code on a printed checklist opens: your name at the top, then only the tasks that need a picture.
 * On a phone that isn't signed in, each picture goes under the name typed here; with an account, under the account's name.
 */
export function PictureList() {
  const { kind: k, id } = useParams();
  const kind: PaperKind = k === 'position' ? 'position' : 'list';
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const { today, settings, shift, isKitchen, isAdmin, actorName, actorLeadId, session, isManager, toast } = useApp();
  const date = params.get('date') || today;
  const { all, loading, reload } = usePictures(date);
  const { otherDays } = useChecklists(date);
  const [name, setName] = useState(() => storedName(today));
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const box = useRef<HTMLInputElement>(null);

  const list = all.find((l) => l.kind === kind && l.id === id);
  // A to-do that starts fresh every shift: only this shift's picture is asked for here.
  const tasks = (list?.tasks ?? []).filter((t) => !t.shift || t.shift === shift);
  const done = tasks.filter((t) => t.check?.photo).length;
  const past = date !== today;
  const who = isKitchen ? name.trim() : actorName ?? '';

  /** Before the camera opens, so nobody takes a picture for nothing. */
  function named() {
    if (who.length >= 2) return true;
    if (!isKitchen) toast('Add your name in Account first.', 'error');
    else {
      setMissing(true);
      box.current?.focus();
      box.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      toast('Put your name at the top first', 'error');
    }
    return false;
  }

  async function take(task: PictureTask, file: File) {
    if (busy || !list) return;
    setBusy(task.key);
    const table = kind === 'list' ? 'checklist_checks' : 'position_checks';
    const by = { lead_id: isKitchen ? null : actorLeadId, taken_by: isKitchen ? who : null };
    try {
      const { path } = await uploadFile(`checklists/${date}`, file);
      const old = task.check;
      if (old) await supabase.from(table).delete().eq('id', old.id);
      const row = old?.row ?? (kind === 'list' ? { template_id: list.id, item_id: task.id, check_date: await periodOf(list.id) } : { task_id: task.id, check_date: date, shift });
      const { error } = await supabase.from(table).insert({ ...row, ...by, photo_path: path });
      if (error) {
        await removeFiles([path]);
        // The first picture is still good, so it goes back.
        if (old) await supabase.from(table).insert({ ...old.row, ...by, taken_by: isKitchen ? old.name : null, photo_path: old.photo });
        throw error;
      }
      if (old?.photo) await removeFiles([old.photo]);
      else if (done + 1 === tasks.length) celebrate(tasks.length === 1 ? 'The picture is in' : 'All pictures are in', `${list.name} is done. Thank you, ${who}.`);
    } catch (e) {
      toast((e as { code?: string }).code === '23505' ? 'Someone just took this one' : errorMessage(e), 'error');
    }
    setBusy(null);
    reload();
  }

  /** Weekly lists keep their check-offs under the Monday of the week. */
  async function periodOf(template: string) {
    const { data } = await supabase.from('checklist_templates').select('frequency').eq('id', template).single();
    return periodFor((data as { frequency: string } | null)?.frequency ?? 'daily', date);
  }

  const other = otherDays.find((t) => t.id === id);
  const title = list?.name ?? other?.name ?? 'Checklist pictures';
  const setDate = (d: string) => setParams(d === today ? {} : { date: d }, { replace: true, state });

  return (
    <div className="page narrow sec-checklists">
      <BackLink to="/checklists" name="Checklists" />
      <div className="page-head">
        <div>
          <span className="shift-tag">Pictures for this checklist</span>
          <h1>{title}</h1>
        </div>
        {past && <DateNav date={date} today={today} onChange={setDate} />}
      </div>
      {isClosed(date, settings.closed_days) ? <ClosedToday /> : loading ? <div className="spinner" /> : !list ? (
        <div className="empty">{other ? `Nothing on this checklist ${past ? `for ${formatDay(date)}` : 'today'}.` : 'This checklist isn’t in use anymore.'}</div>
      ) : (
        <>
          {!past && tasks.length > 0 && (isKitchen ? (
            <label className={`card name-first ${missing && who.length < 2 ? 'needs-name' : ''}`}>
              <strong><span className="step-dot">1</span> Your name</strong>
              <input
                ref={box}
                value={name}
                maxLength={40}
                autoComplete="given-name"
                autoCapitalize="words"
                enterKeyHint="done"
                placeholder="Type your name"
                onChange={(e) => {
                  setName(e.target.value);
                  storeName(today, e.target.value.trim());
                }}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              />
              <small className="muted">{who.length >= 2 ? <>Your pictures go under <b>{who}</b>. Someone else? Type over it.</> : 'It goes on every picture you take.'}</small>
            </label>
          ) : (
            <p className="muted small">Your pictures go under <strong>{actorName}</strong>.</p>
          ))}

          {tasks.length === 0 ? (
            <div className="empty">Nothing on this checklist needs a picture{isAdmin ? ' yet. Tap “Edit this checklist”, then “Ask for a photo” on a task.' : '. Work from the paper.'}</div>
          ) : (
            <>
              <div className={`summary pictures-summary ${done === tasks.length ? 'summary-done' : ''}`}>
                <Ring done={done} total={tasks.length} size={60} stroke={7} />
                <div>
                  <strong className="summary-title">{!past && isKitchen && <span className="step-dot">2</span>}{done === tasks.length ? (done === 1 ? 'All done!' : 'All pictures are in!') : past ? `${tasks.length - done} missing` : `Take ${tasks.length - done} picture${tasks.length - done === 1 ? '' : 's'}`}</strong>
                  <span className="muted small">{picturesIn(done, tasks.length)}{list.paper && !past && done < tasks.length ? ' · the rest is on your paper' : ''}</span>
                </div>
              </div>
              <ul className="checklist picture-tasks">
                {tasks.map((t) => {
                  // Someone else's picture stays theirs, unless a lead changes it.
                  const mine = t.check && (t.check.user === session?.user.id || isManager);
                  return (
                    <li key={t.key} className={t.check ? 'done' : ''}>
                      <div className={`check-row needs-photo ${t.check ? 'checked' : ''}`}>
                        <span className="checkbox"><Icon name={t.check ? 'done' : 'camera'} size={18} /></span>
                        <span className="check-text">
                          {t.start && <span className="todo-start"><Icon name="clock" size={14} /> Start by {formatClock(t.start)}</span>}
                          <span className="check-label">{t.label}</span>
                          {t.details && <NoteText className="check-details" text={t.details} />}
                          {t.subs.length > 0 && !t.check && <NoteText className="check-details" text={t.subs.map((s) => `- ${s}`).join('\n')} />}
                          {t.check ? <DoneBy name={t.check.name} at={t.check.at} /> : past && <span className="text-warn small">No picture</span>}
                        </span>
                      </div>
                      {t.check?.photo && <div className="check-photo"><PhotoThumb path={t.check.photo} label={t.label} /></div>}
                      {!past && (!t.check || mine) && (
                        <PhotoPicker multiple={false} before={named} busy={busy === t.key} onFiles={(f) => take(t, f[0])} className={t.check ? 'btn btn-ghost btn-sm again' : 'btn btn-primary btn-block'}>
                          {t.check ? (t.check.photo ? 'Take it again' : 'Add the picture') : 'Take photo'}
                        </PhotoPicker>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {list.whole.length > tasks.length && (
            <Fold title="See the whole checklist" summary={`${list.whole.length} tasks`}>
              <ul className="read-list">
                {list.whole.map((w, i) => (
                  <li key={i}>{w.start && w.start !== list.whole[i - 1]?.start && <span className="todo-start"><Icon name="clock" size={14} /> {formatClock(w.start)}</span>}<span>{w.label}{w.photo && <Icon name="camera" size={14} />}</span></li>
                ))}
              </ul>
            </Fold>
          )}
        </>
      )}
      {isAdmin && id && (
        <div className="admin-tools">
          <EditButton label="Edit this checklist" onClick={() => navigate(kind === 'list' ? `/checklists/${id}?edit=1` : `/positions/${id}?edit=1`)} />
          <PrintButton kind={kind} id={id} />
          <Link to="/pictures" className="btn btn-ghost btn-sm"><Icon name="camera" size={16} /> Pictures of all checklists</Link>
        </div>
      )}
    </div>
  );
}

/** Every checklist picture of a day, by checklist: who took it, when, and what's missing. */
export default function Pictures() {
  const { today, settings } = useApp();
  const [params, setParams] = useSearchParams();
  const date = params.get('date') || today;
  const { all, loading } = usePictures(date);
  const lists = all.filter((l) => l.tasks.length > 0);
  const total = lists.reduce((n, l) => n + l.tasks.length, 0);
  const done = lists.reduce((n, l) => n + l.done, 0);
  const past = date < today;
  const link = (l: { kind: PaperKind; id: string }) => `${picturesPath(l.kind, l.id)}${date === today ? '' : `?date=${date}`}`;

  return (
    <div className="page sec-checklists">
      <BackLink to="/checklists" name="Checklists" />
      <div className="page-head">
        <h1>Checklist pictures</h1>
        <DateNav date={date} today={today} onChange={(d) => setParams(d === today ? {} : { date: d }, { replace: true })} />
      </div>
      {isClosed(date, settings.closed_days) ? <ClosedToday /> : loading ? <div className="spinner" /> : lists.length === 0 ? (
        <div className="empty">No checklist asks for a picture on this day.</div>
      ) : (
        <>
          <p className="muted">{done === total ? 'All pictures are in.' : `${done} of ${total} pictures are in${past ? `, ${total - done} missing` : ' so far'}.`}</p>
          <div className="picture-lists">
            {lists.map((l) => {
              const left = l.tasks.filter((t) => !t.check);
              const checked = l.tasks.filter((t) => t.check);
              return (
                <section key={`${l.kind}${l.id}`} className={`card picture-list ${l.done === l.tasks.length ? 'done' : past ? 'missing' : ''}`}>
                  <Link to={link(l)} className="picture-list-head">
                    <div><h2>{l.name}</h2><span className="muted small">{l.paper ? 'On paper' : 'In the app'} · {picturesIn(l.done, l.tasks.length)}</span></div>
                    <Icon name={l.done === l.tasks.length ? 'done' : 'chevron'} size={20} />
                  </Link>
                  {checked.length > 0 && (
                    <ul className="picture-grid">
                      {checked.map((t) => (
                        <li key={t.key}>
                          {t.check!.photo ? <PhotoThumb path={t.check!.photo} label={`${t.label}${t.shift ? ` (${t.shift})` : ''}`} /> : <span className="no-picture">{t.label}<small className="text-warn">Checked off without a picture</small></span>}
                          <DoneBy name={t.check!.name} at={t.check!.at} />
                        </li>
                      ))}
                    </ul>
                  )}
                  {left.length > 0 && (
                    <div className={`picture-left ${past ? 'missing' : ''}`}>
                      <strong>{past ? <><Icon name="alert" size={16} /> No picture of</> : 'Not in yet'}</strong>
                      <ul>{left.map((t) => <li key={t.key}>{t.label}{t.shift ? ` (${t.shift})` : ''}</li>)}</ul>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
