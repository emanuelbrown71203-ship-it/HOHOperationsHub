import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { errorMessage, supabase } from '../lib/supabase';
import { useRealtime } from '../lib/useRealtime';
import { formatDay, formatTime, localDate } from '../lib/dates';
import { areaOf, changeLines, grouped, headline, verbOf, type ChangeEntry } from '../lib/changeLog';
import Fold from './Fold';
import Icon from './Icon';

const PAGE = 100;
const SEEN = 'hoh.changesSeen';
const readSeen = (me: string) => { try { return Number(localStorage.getItem(`${SEEN}.${me}`)) || 0; } catch { return 0; } };

/** How many things others changed since this admin last opened the log on this device (0 until they've opened it once). */
export function useNewChanges(): number {
  const { profile } = useApp();
  const me = profile?.id ?? '';
  const [count, setCount] = useState(0);
  const load = useCallback(async () => {
    const seen = readSeen(me);
    if (!seen) return setCount(0);
    const { data } = await supabase.from('change_log').select('id, actor_id').gte('id', seen + 1).limit(100);
    setCount((data ?? []).filter((e) => e.actor_id !== me).length);
  }, [me]);
  useEffect(() => { load(); }, [load]);
  useRealtime(['change_log'], load);
  return count;
}

function Lines({ e }: { e: ChangeEntry }) {
  const { settings } = useApp();
  const lines = changeLines(e, settings);
  if (!lines.length) return null;
  return (
    <ul className="change-lines">
      {lines.map((l, i) => (
        <li key={i}>
          <b>{l.label}:</b> {l.text ?? <><s>{l.from}</s> <span className="sr-only">changed to</span><span aria-hidden="true">→</span> <strong>{l.to}</strong></>}
        </li>
      ))}
    </ul>
  );
}

function Entry({ rows, isNew, me }: { rows: ChangeEntry[]; isNew: boolean; me?: string }) {
  const { toast } = useApp();
  const e = rows[0];
  const [verb, tone] = verbOf(e);
  const { what, where } = headline(e);
  const many = rows.length > 1;
  async function copy() {
    try {
      await navigator.clipboard.writeText((e.contents ?? []).join('\n'));
      toast('Copied. Paste it into a checklist in Setup to put the tasks back.');
    } catch {
      toast('This device won’t let the app copy. Press and hold the list to copy it.', 'error');
    }
  }
  return (
    <li className="change-entry">
      <span className="kpi-icon"><Icon name={areaOf(e.area).icon} size={18} /></span>
      <div className="grow">
        <p className="change-head">
          <span className={`pill ${tone}`}>{verb}</span> <strong>{many ? `${rows.length} ${areaOf(e.area).nouns}` : what}</strong>{where && <> {e.action === 'reordered' ? 'for' : e.action === 'added' ? 'to' : 'on'} {where}</>}
          {isNew && <> <span className="pill pill-accent">New</span></>}
        </p>
        <p className="muted small">{e.actor_id && e.actor_id === me ? 'You' : e.actor_name} · {formatTime(e.changed_at)}</p>
        {!many && <Lines e={e} />}
        {e.action === 'joined' && <Link className="btn btn-ghost btn-sm" to="/setup?tab=team"><Icon name="users" size={16} /> Change their role</Link>}
        {many && (
          <Fold title="See each one">
            <ul className="change-each">{[...rows].reverse().map((r) => <li key={r.id}>{r.item}<Lines e={r} /></li>)}</ul>
          </Fold>
        )}
        {e.contents && (
          <Fold title={`What was on it (${e.contents.length})`}>
            <ul className="change-each">{e.contents.map((t, i) => <li key={i} className={t.startsWith('> ') ? 'sub' : ''}>{t.replace(/^> /, '')}</li>)}</ul>
            <button type="button" className="btn btn-ghost btn-sm" onClick={copy}><Icon name="copy" size={16} /> Copy the list</button>
          </Fold>
        )}
      </div>
    </li>
  );
}

/** Setup → Change log: who changed what in the app, newest first. Written by the database, so nobody can skip or edit it. */
export default function ChangeLog() {
  const { profile, toast, today } = useApp();
  const me = profile?.id ?? '';
  const [rows, setRows] = useState<ChangeEntry[] | null>(null);
  const [max, setMax] = useState(PAGE);
  const [who, setWho] = useState('');
  const [what, setWhat] = useState('');
  // "New" is what others changed since this person last looked on this device.
  const seen = useRef(readSeen(me));

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('change_log').select('*').order('id', { ascending: false }).limit(max + 1);
    if (error) return toast(errorMessage(error), 'error');
    setRows((data ?? []) as ChangeEntry[]);
  }, [max, toast]);
  useEffect(() => { load(); }, [load]);
  useRealtime(['change_log'], load);
  useEffect(() => {
    if (rows?.length) try { localStorage.setItem(`${SEEN}.${me}`, String(rows[0].id)); } catch { /* private browsing: everything just isn't marked */ }
  }, [rows, me]);

  const all = useMemo(() => (rows ?? []).slice(0, max), [rows, max]);
  const people = [...new Map(all.filter((e) => e.actor_id !== me).map((e) => [e.actor_id ?? e.actor_name, e.actor_name])).entries()];
  const kinds = [...new Set(all.map((e) => areaOf(e.area).group))].sort();
  const shown = all.filter((e) => (!who || (who === 'others' ? e.actor_id !== me : (e.actor_id ?? e.actor_name) === who)) && (!what || areaOf(e.area).group === what));
  const days: { date: string; groups: ChangeEntry[][] }[] = [];
  for (const g of grouped(shown)) {
    const date = localDate(new Date(g[0].changed_at));
    if (days[days.length - 1]?.date === date) days[days.length - 1].groups.push(g); else days.push({ date, groups: [g] });
  }

  if (!rows) return <div className="spinner" />;
  return (
    <div className="stack">
      <section className="card stack-sm">
        <p className="muted">Every change to checklists, tasks, start times, cleaning, the schedule, announcements, people and settings, with who made it, and who made a new account. It fills in by itself, and nobody can edit or erase it. Only admins see it.</p>
        <div className="change-filters">
          <label className="field">
            <span>Who</span>
            <select value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">Everyone</option>
              <option value="others">Everyone but me</option>
              <option value={me}>Only me</option>
              {people.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </select>
          </label>
          <label className="field">
            <span>What</span>
            <select value={what} onChange={(e) => setWhat(e.target.value)}>
              <option value="">Everything</option>
              {kinds.map((k) => <option key={k}>{k}</option>)}
            </select>
          </label>
        </div>
      </section>
      {!days.length && <div className="empty">{all.length ? 'Nothing here for that choice.' : 'No changes yet. The next thing an admin changes shows up here.'}</div>}
      {days.map((d) => (
        <section key={d.date} className="card">
          <h2 className="change-day">{d.date === today ? 'Today' : formatDay(d.date)}</h2>
          <ul className="change-list">
            {d.groups.map((g) => <Entry key={g[g.length - 1].id} rows={g} me={me} isNew={g[0].actor_id !== me && seen.current > 0 && g[0].id > seen.current} />)}
          </ul>
        </section>
      ))}
      {rows.length > max && <button type="button" className="btn btn-ghost" onClick={() => setMax(max + PAGE)}>Show older changes</button>}
      {rows.length <= max && <p className="muted small center">That’s everything. Changes made before the app had this log weren’t written down.</p>}
    </div>
  );
}
