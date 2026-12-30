import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { supabase, errorMessage } from '../lib/supabase';
import { formatDay, formatTime, localDate } from '../lib/dates';
import { useAnnouncements } from '../lib/useAnnouncements';
import { useExpectations } from '../lib/useExpectations';
import type { Announcement } from '../lib/types';
import AckList, { useAckCount } from '../components/AckList';
import { Lines, READ_EVENT } from '../components/ReadFirst';
import Fold from '../components/Fold';
import GrowArea from '../components/GrowArea';
import Icon from '../components/Icon';
import Modal from '../components/Modal';

const AUDIENCE: Record<Announcement['audience'], string> = { leads: 'HOH Leads', team: 'HOH Leads and team members' };

export default function Announcements() {
  const { canSchedule, toast } = useApp();
  const { items, acksFor, mine, forMe, loading, reload } = useAnnouncements();
  const { exp, acks: expAcks, visible: showExpectations } = useExpectations();
  const count = useAckCount();
  const [editing, setEditing] = useState<Announcement | 'new' | null>(null);
  const up = items.filter((a) => a.active && (canSchedule || forMe(a)));
  const down = items.filter((a) => !a.active);

  async function setActive(a: Announcement, active: boolean) {
    const { error } = await supabase.from('announcements').update({ active }).eq('id', a.id);
    if (error) return toast(errorMessage(error), 'error');
    reload();
    toast(active ? `“${a.title}” is back up` : `Took down “${a.title}”`, 'ok', active ? undefined : { undo: () => setActive(a, true) });
  }
  const expCount = count(expAcks);

  return (
    <div className="page narrow sec-checklists">
      <div className="page-title">
        <span className="page-icon"><Icon name="megaphone" size={22} /></span>
        <h1>Announcements</h1>
      </div>
      <p className="muted lede">
        {canSchedule
          ? 'Post something your team needs to know. It pops up as soon as a HOH Lead picks their name or someone signs in, and they acknowledge it under their name.'
          : 'What your directors need you to know. Read each one and acknowledge it under your name.'}
      </p>
      {canSchedule && <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}><Icon name="plus" size={18} /> Post an announcement</button>}

      {showExpectations && (
        <Link to="/expectations" className="card card-link ack-line">
          <Icon name="file" size={18} />
          <span className="grow"><strong>{exp.title}</strong> <span className="muted small">{!exp.show ? 'Not shown to HOH Leads yet' : canSchedule ? `${expCount.signed} of ${expCount.total} HOH Leads have acknowledged` : 'What’s expected of every HOH Lead who closes'}</span></span>
          <Icon name="chevron" size={18} />
        </Link>
      )}

      {loading ? <div className="spinner" /> : up.length === 0 ? (
        <div className="empty">{canSchedule ? 'Nothing posted right now.' : 'No announcements right now.'}</div>
      ) : up.map((a) => {
        const signed = mine(a);
        const c = count(acksFor(a));
        return (
          <article key={a.id} className="card stack-sm">
            <div className="row-between wrap">
              <h2>{a.title}</h2>
              {canSchedule && <span className={`pill ${c.total && c.signed === c.total ? 'pill-ok' : ''}`}>{c.signed} of {c.total}</span>}
            </div>
            <p className="muted small">{a.created_by_name}, {formatDay(localDate(new Date(a.created_at)))}, {formatTime(a.created_at)}{canSchedule && ` · For ${AUDIENCE[a.audience]}`}</p>
            {a.body.trim() && <Lines text={a.body} />}
            {forMe(a) && (signed
              ? <p className="text-ok"><Icon name="done" size={16} /> {signed.performed_by_name} acknowledged this on {formatDay(signed.work_date)}</p>
              : <button type="button" className="btn btn-primary" onClick={() => window.dispatchEvent(new Event(READ_EVENT))}>Read and acknowledge</button>)}
            {canSchedule && (
              <>
                <Fold title="Who has acknowledged" summary={c.signed === c.total ? 'Every HOH Lead' : `${c.total - c.signed} HOH ${c.total - c.signed === 1 ? 'Lead hasn’t' : 'Leads haven’t'} yet`}>
                  <p className="muted small">Only directors and admins see this list.</p>
                  <AckList acks={acksFor(a)} />
                </Fold>
                <div className="row-gap wrap">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(a)}><Icon name="edit" size={16} /> Edit</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActive(a, false)}><Icon name="x" size={16} /> Take down</button>
                </div>
              </>
            )}
          </article>
        );
      })}

      {canSchedule && down.length > 0 && (
        <Fold title={`Taken down (${down.length})`} summary={`Last: ${down[0].title}`}>
          <ul className="ack-list">
            {down.map((a) => {
              const c = count(acksFor(a));
              return <li key={a.id}><span><strong>{a.title}</strong> <span className="muted small">{c.signed} of {c.total} acknowledged</span></span><button type="button" className="btn btn-ghost btn-sm" onClick={() => setActive(a, true)}>Put back up</button></li>;
            })}
          </ul>
        </Fold>
      )}
      {editing && <AnnouncementSheet item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </div>
  );
}

function AnnouncementSheet({ item, onClose, onSaved }: { item: Announcement | null; onClose: () => void; onSaved: () => void }) {
  const { toast, ensureActor } = useApp();
  const [title, setTitle] = useState(item?.title ?? '');
  const [body, setBody] = useState(item?.body ?? '');
  const [audience, setAudience] = useState<Announcement['audience']>(item?.audience ?? 'leads');
  const [again, setAgain] = useState(false);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!title.trim()) return toast('Give it a title', 'error');
    if (saving || !ensureActor()) return;
    setSaving(true);
    const words = { title: title.trim(), body: body.trim(), audience };
    const { error } = item
      ? await supabase.from('announcements').update(again ? { ...words, version: item.version + 1 } : words).eq('id', item.id)
      : await supabase.from('announcements').insert(words);
    setSaving(false);
    if (error) return toast(errorMessage(error), 'error');
    toast(item ? (again ? 'Saved. Everyone will be asked again' : 'Saved') : 'Posted. It pops up when they pick their name');
    onSaved();
  }

  return (
    <Modal title={item ? 'Edit announcement' : 'Post an announcement'} onClose={onClose}>
      <div className="stack">
        <label className="field"><span>Title</span><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New glove rule" /></label>
        <label className="field">
          <span>What it says</span>
          <GrowArea rows={6} value={body} onChange={(e) => setBody(e.target.value)} placeholder="One point per line" />
          <small className="muted">One point per line. Anything before a colon shows in bold.</small>
        </label>
        <div className="field">
          <span>Who acknowledges it</span>
          <div className="segmented" role="group" aria-label="Who acknowledges it">
            {(Object.keys(AUDIENCE) as Announcement['audience'][]).map((k) => (
              <button key={k} type="button" className={audience === k ? 'on' : ''} aria-pressed={audience === k} onClick={() => setAudience(k)}>{k === 'leads' ? 'HOH Leads' : 'Leads and team members'}</button>
            ))}
          </div>
          <small className="muted">{audience === 'leads' ? 'Leads are asked when they pick their name on the tablet, in the team link, or sign in.' : 'Team members are asked only when they sign in with their own account.'}</small>
        </div>
        {item && (
          <label className={`toggle ${again ? 'toggle-on' : ''}`}>
            <input type="checkbox" checked={again} onChange={(e) => setAgain(e.target.checked)} />
            <span className="toggle-track" aria-hidden="true"><span /></span>
            <span>{again ? 'Everyone is asked to acknowledge it again' : 'Keep who has already acknowledged it'}</span>
          </label>
        )}
        <button type="button" className="btn btn-primary btn-block" onClick={save} disabled={saving}>{saving ? 'Saving…' : item ? 'Save' : 'Post it'}</button>
      </div>
    </Modal>
  );
}
