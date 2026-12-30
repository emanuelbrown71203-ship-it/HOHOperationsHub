import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { errorMessage, supabase } from '../lib/supabase';
import { formatClock, formatDay, formatTime } from '../lib/dates';
import { openDay } from '../lib/handoff';
import { KINDS, boilLine, boilShift, comingUp, dayCount, everyWeeks, fryDates, fryDays, hennyName, isAnswer, lastBoil, nextSetDay, useBoilOuts, whyThis, type BoilPick } from '../lib/useBoilOuts';
import type { Fryer, HennyKind } from '../lib/types';
import Fold from '../components/Fold';
import GrowArea from '../components/GrowArea';
import NoteText from '../components/NoteText';
import Icon from '../components/Icon';
import Modal from '../components/Modal';

/** The boil out rotations (chicken every day, fry on Saturdays): which Henny is up today and why, and how many days each one has been going. */
export default function BoilOuts() {
  const { today, closedToday, shift, shiftNames, settings, isAdmin, isManager, profile, actorName, actorLeadId, ensureActor, toast } = useApp();
  const { fryers, logs, todays, loading, reload } = useBoilOuts();
  const [other, setOther] = useState<BoilPick | null>(null);
  const [extra, setExtra] = useState<Fryer | null>(null);
  const [saving, setSaving] = useState(false);
  const rules = settings.boil_outs;
  const who = boilShift(settings, shiftNames);

  async function undo(id: string) {
    const { error } = await supabase.from('boil_outs').delete().eq('id', id);
    if (error) return toast(errorMessage(error), 'error');
    toast('Taken back. The day count is what it was');
    reload();
  }

  /** `pick` is the one that was asked for; without it, it's an extra boil out. */
  async function save(fryer: Fryer | null, pick: BoilPick | null, reason?: string, note?: string): Promise<boolean> {
    if (!ensureActor()) return false;
    setSaving(true);
    const { data, error } = await supabase.from('boil_outs').insert({
      work_date: today, shift, planned: pick?.fryer.kind === 'chicken', for_fry: pick?.fryer.kind === 'fry', assigned_id: pick?.fryer.id ?? null, fryer_id: fryer?.id ?? null,
      days_at: fryer ? dayCount(fryer, logs, today, settings) : null, reason: reason || null, note: note || null, lead_id: actorLeadId,
    }).select().single();
    setSaving(false);
    if (error) {
      toast((error as { code?: string }).code === '23505' ? 'Someone already answered for today' : errorMessage(error), 'error');
      reload();
      return false;
    }
    toast(fryer ? `${hennyName(fryer)} is boiled out. Its count starts over` : 'Saved', 'ok', { undo: () => undo((data as { id: string }).id) });
    reload();
    return true;
  }

  const list = fryers.map((f) => ({ f, days: dayCount(f, logs, today, settings), last: lastBoil(f, logs, today) })).sort((a, b) => Number(a.f.out_of_service) - Number(b.f.out_of_service) || b.days - a.days);
  const kinds = KINDS.filter((k) => fryers.some((f) => f.kind === k));
  const of = (k: HennyKind) => todays.find((t) => t.kind === k);
  const next = comingUp(fryers, logs, today, settings, todays.filter((t) => t.answer).map((t) => t.kind));
  const fryOn = fryDates(fryers, logs, today, settings, !!of('fry')?.answer);
  const label = (k: HennyKind) => (kinds.length > 1 ? (k === 'fry' ? 'fry Henny' : 'chicken Henny') : 'boil out');
  const nextOnes = next.filter((n) => n.date === next[0]?.date);

  return (
    <div className="page narrow sec-boil">
      <div className="page-title">
        <span className="page-icon"><Icon name="flame" size={22} /></span>
        <h1>Boil Outs</h1>
      </div>
      {loading ? <div className="spinner" /> : !fryers.length ? (
        <div className="empty">
          <p>No Hennies yet.</p>
          {isAdmin ? <Link className="btn btn-primary" to="/setup?tab=boilouts">Add your Hennies</Link> : <p>An admin adds them in Setup → Boil outs.</p>}
        </div>
      ) : (
        <>
          {closedToday ? (
            <section className="card"><p>The store is closed today, so there’s no boil out. Next: {next[0] ? <strong>{nextOnes.map((n) => hennyName(n.pick.fryer)).join(' and ')}, {formatDay(next[0].date)}</strong> : formatDay(openDay(today, 1, settings.closed_days))}.</p></section>
          ) : todays.length ? todays.map(({ kind, answer, pick }) => (answer ? (
            <section key={kind} className="card boil-today is-done">
              <span className="eyebrow">Today’s {label(kind)}</span>
              <h2><Icon name={answer.fryer_id || answer.fryer_name ? 'done' : 'alert'} size={24} /> {boilLine(answer)}</h2>
              <p className="muted">{answer.performed_by_name}, {formatTime(answer.done_at)}{answer.fryer_name && answer.days_at !== null ? `. It was on day ${answer.days_at}` : ''}</p>
              {(isManager || answer.user_id === profile?.id) && <button type="button" className="btn btn-ghost btn-sm" onClick={() => undo(answer.id)}>Undo</button>}
            </section>
          ) : pick && (
            <section key={kind} className="card boil-today">
              <span className="eyebrow">{who} shift: today’s {label(kind)}{rules.start_by ? ` · start by ${formatClock(rules.start_by)}` : ''}</span>
              <div className="boil-head">
                <h2>{hennyName(pick.fryer)}</h2>
                <span className="boil-day"><strong>{pick.days}</strong><small>{pick.days === 1 ? 'day' : 'days'}</small></span>
              </div>
              <p>{whyThis(pick, today, settings)}</p>
              {rules.how && <Fold title="How to do it"><NoteText text={rules.how} /></Fold>}
              <button type="button" className="btn btn-primary btn-block" disabled={saving} onClick={() => save(pick.fryer, pick)}><Icon name="done" size={18} /> We boiled out {hennyName(pick.fryer)}</button>
              <button type="button" className="btn btn-ghost btn-block" onClick={() => setOther(pick)}>We can’t do this one</button>
              <p className="muted small center">{actorName ? `Saved under ${actorName}` : 'Choose the HOH Lead first'}</p>
            </section>
          ))) : <section className="card"><p>No boil out today.{next[0] ? <> Next: <strong>{nextOnes.map((n) => hennyName(n.pick.fryer)).join(' and ')}, {formatDay(next[0].date)}</strong>.</> : ''}</p></section>}

          <section className="card">
            <h2>Your Hennies</h2>
            <p className="muted small">Days since each one’s last boil out, longest first. It goes up by itself every {rules.count_closed ? 'day' : 'day you’re open'}.</p>
            {kinds.map((kind) => <div key={kind}>
            {kinds.length > 1 && <h3 className="boil-kind">{kind === 'fry' ? 'Fry Hennies' : 'Chicken Hennies'} <small className="muted">{[kind === 'fry' ? rules.fry_oil : rules.chicken_oil, kind === 'fry' && fryDays(settings)].filter(Boolean).join(' · ')}</small></h3>}
            <ul className="boil-list">
              {list.filter((x) => x.f.kind === kind).map(({ f, days, last }) => {
                const set = kind === 'fry' ? fryOn.get(f.id) ?? null : nextSetDay(f, today);
                const now = of(kind);
                return (
                  <li key={f.id} className={f.out_of_service ? 'is-off' : ''}>
                    <span className="boil-day"><strong>{days}</strong><small>{days === 1 ? 'day' : 'days'}</small></span>
                    <span className="grow">
                      <strong>{hennyName(f)}</strong>{' '}
                      {!now?.answer && now?.pick?.fryer.id === f.id && !closedToday && <span className="pill pill-accent">Today</span>}{' '}
                      {f.spicy && <span className="pill pill-warn">Spicy</span>}{' '}
                      {f.out_of_service && <span className="pill">Out of service</span>}
                      <small className="muted">
                        {last ? `Last boil out ${last.work_date === today ? 'today' : formatDay(last.work_date)}` : 'No boil out in the app yet'}
                        {set ? ` · ${kind === 'fry' ? '' : `${everyWeeks(f)}, `}next ${set === today ? 'today' : formatDay(set)}` : ''}
                      </small>
                    </span>
                    {(!now?.pick || now.answer || closedToday) && !f.out_of_service && last?.work_date !== today && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setExtra(f)} aria-label={`Boiled out ${hennyName(f)} too`}>{now?.answer ? 'Did it too' : 'Did it today'}</button>}
                  </li>
                );
              })}
            </ul>
            </div>)}
            {isAdmin && <Link to="/setup?tab=boilouts" className="btn btn-ghost btn-sm"><Icon name="gear" size={16} /> Change the Hennies or their days</Link>}
          </section>

          {next.length > 0 && (
            <Fold title="Coming up" summary={`${nextOnes.map((n) => hennyName(n.pick.fryer)).join(' and ')}, ${formatDay(next[0].date)}`}>
              <ul className="boil-next">{next.map((n) => <li key={n.date + n.pick.fryer.id}><span>{formatDay(n.date)}</span> <strong>{hennyName(n.pick.fryer)}</strong> <small className="muted">{n.pick.setOn ? everyWeeks(n.pick.fryer) : `will be on day ${n.pick.days}`}</small></li>)}</ul>
              <p className="muted small">If every boil out goes to plan.</p>
            </Fold>
          )}
          {logs.length > 0 && (
            <Fold title="Past boil outs" summary={`Last: ${boilLine(logs[0])}`}>
              <ul className="boil-past">
                {logs.slice(0, 60).map((l) => (
                  <li key={l.id}>
                    <strong>{boilLine(l)}</strong>{isAnswer(l) && l.assigned_name && l.assigned_name !== l.fryer_name && <> <span className="pill pill-warn">Not the one planned</span></>}
                    <small className="muted">{formatDay(l.work_date)} {l.shift}, {l.performed_by_name}{l.fryer_name && l.days_at !== null ? `, on day ${l.days_at}` : ''}</small>
                  </li>
                ))}
              </ul>
            </Fold>
          )}
        </>
      )}
      {other && <OtherModal pick={other} choices={list.filter((x) => x.f.kind === other.fryer.kind && x.f.id !== other.fryer.id && !x.f.out_of_service)} saving={saving} onClose={() => setOther(null)} onSave={async (f, reason, note) => { if (await save(f, other, reason, note)) setOther(null); }} />}
      {extra && (
        <Modal title={`Did you boil out ${hennyName(extra)} today?`} onClose={() => setExtra(null)}>
          <p>Its count starts over, and the rotation picks up from there.</p>
          <button type="button" className="btn btn-primary btn-block" disabled={saving} onClick={async () => { if (await save(extra, null)) setExtra(null); }}>Yes, {hennyName(extra)} is boiled out</button>
        </Modal>
      )}
    </div>
  );
}

const OTHER = 'Something else';

/** Not the one it asked for: which one instead, and why. */
function OtherModal({ pick, choices, saving, onClose, onSave }: { pick: BoilPick; choices: { f: Fryer; days: number }[]; saving: boolean; onClose: () => void; onSave: (f: Fryer | null, reason: string, note: string) => void }) {
  const { settings, toast } = useApp();
  const [did, setDid] = useState<string | null>(null); // a Henny's id, or 'none'
  const [why, setWhy] = useState('');
  const [note, setNote] = useState('');
  const name = hennyName(pick.fryer);
  function save() {
    if (!did) return toast('Pick which one you boiled out, or “None today”', 'error');
    if (!why) return toast(`Say why it wasn’t ${name}`, 'error');
    if (why === OTHER && !note.trim()) return toast('Write what happened', 'error');
    onSave(choices.find((c) => c.f.id === did)?.f ?? null, why === OTHER ? note.trim() : why, why === OTHER ? '' : note.trim());
  }
  return (
    <Modal title={`Not ${name} today`} onClose={onClose}>
      <div className="stack">
        <div className="field">
          <span>Which one did you boil out instead?</span>
          <div className="chips" role="group" aria-label="Which one instead">
            {choices.map(({ f, days }) => <button key={f.id} type="button" className={`chip ${did === f.id ? 'on' : ''}`} aria-pressed={did === f.id} onClick={() => setDid(f.id)}>{hennyName(f)} · day {days}</button>)}
            <button type="button" className={`chip chip-danger ${did === 'none' ? 'on' : ''}`} aria-pressed={did === 'none'} onClick={() => setDid('none')}>None today</button>
          </div>
        </div>
        <div className="field">
          <span>Why not {name}?</span>
          <div className="chips" role="group" aria-label="Why">
            {[...settings.boil_outs.reasons, OTHER].map((r) => <button key={r} type="button" className={`chip ${why === r ? 'on' : ''}`} aria-pressed={why === r} onClick={() => setWhy(r)}>{r}</button>)}
          </div>
        </div>
        <label className="field">
          <span>{why === OTHER ? 'What happened?' : 'Anything to add? (optional)'}</span>
          <GrowArea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <button type="button" className="btn btn-primary btn-block" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
        <p className="muted small center">{name} stays first in line for {pick.fryer.kind === 'fry' ? 'the next fry Henny day' : 'the next boil out'}.</p>
      </div>
    </Modal>
  );
}
