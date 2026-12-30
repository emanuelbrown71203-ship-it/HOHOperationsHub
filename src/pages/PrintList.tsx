import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import BackLink from '../components/BackLink';
import Icon from '../components/Icon';
import NoteText from '../components/NoteText';
import { inStartOrder, positionStart, taskStart } from '../components/PositionStarts';
import QrCode, { qrPicture } from '../components/QrCode';
import { useApp } from '../lib/app';
import { formatClock } from '../lib/dates';
import { daysLabel, WEEKDAYS } from '../lib/days';
import { teamLink } from '../lib/guest';
import { picturesPath, type PaperKind } from '../lib/paper';
import { accountAction } from '../lib/passkeys';
import { supabase } from '../lib/supabase';
import type { ChecklistItem, ChecklistTemplate } from '../lib/types';
import { inTimeOrder, startOf } from '../lib/useChecklists';
import { byPart, usePositions } from '../lib/usePositions';

interface Row { id: string; label: string; note?: string | null; photo: boolean; days: number[]; subs: string[]; heading: string | null }
type What = 'all' | 'photos' | 'qr';

/** Admins: the paper version of a checklist, with the QR code that opens only its pictures. The code is drawn on this device. */
export default function PrintList() {
  const { kind: k, id } = useParams();
  const kind: PaperKind = k === 'position' ? 'position' : 'list';
  const { settings, toast } = useApp();
  const pos = usePositions(true);
  const [list, setList] = useState<{ template: ChecklistTemplate; items: ChecklistItem[] } | null>(null);
  const [loading, setLoading] = useState(kind === 'list');
  const [link, setLink] = useState('');
  const [failed, setFailed] = useState<string | null>(null);
  const [what, setWhat] = useState<What>('all');
  const [notes, setNotes] = useState(true);
  const [day, setDay] = useState<number | null>(null);

  useEffect(() => {
    accountAction<{ key: string }>({ action: 'guest-link' }).then(({ data, error }) => {
      if (data?.key) setLink(`${teamLink(data.key)}#${picturesPath(kind, id ?? '')}`);
      else setFailed(error ?? 'The QR code could not be made.');
    });
  }, [kind, id]);
  useEffect(() => {
    if (kind !== 'list') return;
    Promise.all([
      supabase.from('checklist_templates').select('*').eq('id', id!).maybeSingle(),
      supabase.from('checklist_items').select('*').eq('template_id', id!).eq('active', true).order('sort_order').order('created_at'),
    ]).then(([t, i]) => {
      if (t.data) setList({ template: t.data as ChecklistTemplate, items: (i.data as ChecklistItem[]) ?? [] });
      setLoading(false);
    });
  }, [kind, id]);

  const position = kind === 'position' ? pos.positions.find((p) => p.id === id) : undefined;
  let rows: Row[] = [];
  let name = '';
  let starts: string | null = null;
  if (list) {
    name = list.template.name;
    starts = startOf(list.template, settings);
    rows = inTimeOrder(list.items.filter((i) => !i.parent_id)).map((i) => ({
      id: i.id, label: i.label, note: i.details, photo: !!i.requires_photo, days: i.days ?? [], subs: list.items.filter((s) => s.parent_id === i.id).map((s) => s.label),
      heading: i.due_time ? `Start by ${formatClock(i.due_time)}` : null,
    }));
  } else if (position) {
    const tasks = pos.tasksFor(position.id);
    name = position.closing ? `${position.name} closing` : position.name;
    starts = positionStart(position, settings, tasks);
    const groups = position.closing
      ? inStartOrder(tasks, position, settings).map((t) => ({ t, heading: `Start at ${formatClock(taskStart(t, position, settings))}` }))
      : byPart(tasks, settings.day_parts).flatMap((g) => g.tasks.map((t) => ({ t, heading: g.part?.name ?? 'Any time, every shift' })));
    rows = groups.map(({ t, heading }) => ({ id: t.id, label: t.label, photo: !!t.requires_photo, days: [], subs: pos.subtasksFor(position.id).filter((s) => s.parent_id === t.id).map((s) => s.label), heading }));
  }
  const byDay = rows.some((r) => r.days.length > 0);
  const hasNotes = rows.some((r) => r.note);
  const onDay = (r: Row) => day === null || !r.days.length || r.days.includes(day);
  const shown = rows.filter((r) => (what !== 'photos' || r.photo) && onDay(r));
  const photos = rows.filter((r) => r.photo && onDay(r)).length;
  const off = (settings.guest_access ?? 'off') === 'off';
  const back = kind === 'list' ? `/checklists/${id}` : `/positions/${id}`;

  async function save() {
    const blob = await qrPicture(link);
    if (!blob) return toast('The picture could not be made', 'error');
    const file = new File([blob], `${name.replace(/[^\w ]+/g, '').trim() || 'Checklist'} QR code.png`, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
      } catch {
        // Closed without saving it.
      }
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }

  const qr = failed ? <span className="form-error">{failed}</span> : link ? <QrCode text={link} label={`QR code that opens the pictures of ${name}`} /> : <div className="spinner" />;

  return (
    <div className="page narrow sec-checklists print-page">
      <div className="no-print"><BackLink to={back} name="Checklist" /></div>
      {loading || (kind === 'position' && pos.loading) ? <div className="spinner" /> : !name ? <div className="empty">This checklist was not found.</div> : (
        <>
          <div className="stack no-print">
            <h1>Print {name}</h1>
            {photos === 0 && <div className="note-box"><span className="small">No task on this list asks for a picture yet, so the QR code would open an empty page. <Link to={`${back}?edit=1`}>Edit the checklist</Link> and tap “Ask for a photo” on the tasks that need one.</span></div>}
            {off && <div className="note-box"><span className="small"><strong>Everyone has to sign in right now</strong>, so the QR code asks for a sign-in too. Change it in <Link to="/setup?tab=open">Setup → Open without signing in</Link>.</span></div>}
            <section className="card stack">
              <div className="field">
                <span>What to print</span>
                <div className="segmented segmented-tall" role="radiogroup" aria-label="What to print">
                  {([['all', 'Whole checklist'], ['photos', 'Only picture tasks'], ['qr', 'Just the QR code']] as [What, string][]).map(([v, text]) => (
                    <button key={v} type="button" role="radio" aria-checked={what === v} className={what === v ? 'on' : ''} onClick={() => setWhat(v)}>{text}</button>
                  ))}
                </div>
                {what === 'qr' && <small className="muted">For a printout you already have: cut it out and tape it on, or save it as a picture and put it in your own file.</small>}
              </div>
              {what !== 'qr' && byDay && (
                <label className="field">
                  <span>For which day</span>
                  <select value={day ?? ''} onChange={(e) => setDay(e.target.value === '' ? null : Number(e.target.value))}>
                    <option value="">Every day (the days are written next to a task)</option>
                    {[1, 2, 3, 4, 5, 6, 0].filter((d) => !settings.closed_days.includes(d)).map((d) => <option key={d} value={d}>Only {WEEKDAYS[d]}</option>)}
                  </select>
                </label>
              )}
              {what !== 'qr' && hasNotes && (
                <label className={`toggle ${notes ? 'toggle-on' : ''}`}>
                  <input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} />
                  <span className="toggle-track" aria-hidden="true"><span /></span>
                  <span>Print the how-to notes too</span>
                </label>
              )}
              <div className="row-gap wrap">
                <button type="button" className="btn btn-primary" disabled={!link} onClick={() => window.print()}><Icon name="print" size={18} /> Print</button>
                <button type="button" className="btn btn-ghost" disabled={!link} onClick={save}><Icon name="download" size={18} /> Save the QR code as a picture</button>
              </div>
              <small className="muted">Whoever scans the code gets into the app without signing in, so keep the printout in the kitchen. If you ever make a new team link, print this again.</small>
            </section>
            <h2 className="section-title">What prints</h2>
          </div>

          {what === 'qr' ? (
            <div className="sheet sheet-qr">
              <strong>{name}</strong>
              {qr}
              <span>Scan with your phone’s camera, put in your name, and take the pictures.</span>
            </div>
          ) : (
            <div className="sheet">
              <header>
                <div>
                  <small>{settings.store_name}</small>
                  <h2>{name}</h2>
                  <p>{[starts, day !== null && WEEKDAYS[day]].filter(Boolean).join(' · ')}</p>
                  <p className="sheet-lines"><span>Name</span><span>Date</span></p>
                </div>
                {photos > 0 && (
                  <div className="sheet-code">
                    {qr}
                    <b>Scan to take the {photos === 1 ? 'picture' : `${photos} pictures`}</b>
                  </div>
                )}
              </header>
              <ul>
                {shown.map((r, i) => (
                  <li key={r.id}>
                    {r.heading !== (shown[i - 1]?.heading ?? null) && <h3>{r.heading ?? 'No set time'}</h3>}
                    <div className={`sheet-row ${r.photo ? 'photo' : ''}`}>
                      <i aria-hidden="true" />
                      <div>
                        <span>{r.label}{day === null && r.days.length > 0 && <em> ({daysLabel(r.days)})</em>}</span>
                        {notes && r.note && <NoteText className="sheet-note" text={r.note} />}
                        {r.subs.length > 0 && <NoteText className="sheet-note" text={r.subs.map((s) => `- ${s}`).join('\n')} />}
                      </div>
                      {r.photo && <b><Icon name="camera" size={18} /> Take a picture in the app</b>}
                    </div>
                  </li>
                ))}
              </ul>
              {shown.length === 0 && <p>Nothing on this list {what === 'photos' ? 'needs a picture' : 'yet'}.</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
