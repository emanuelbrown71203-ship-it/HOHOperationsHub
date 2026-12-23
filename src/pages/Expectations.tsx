import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { formatDay, formatTime } from '../lib/dates';
import { useExpectations } from '../lib/useExpectations';
import Icon from '../components/Icon';

/** One line per point. "7:00 PM: Clean 1st Grill" shows the part before the colon in bold. */
function Lines({ text }: { text: string }) {
  return (
    <ul className="expect-lines">
      {text.split('\n').map((l) => l.trim()).filter(Boolean).map((l, i) => {
        const m = l.match(/^(.{1,70}?):\s+(.+)$/);
        return <li key={i}>{m ? <><strong>{m[1]}:</strong> {m[2]}</> : l}</li>;
      })}
    </ul>
  );
}

export default function Expectations() {
  const { isAdmin, canSchedule, actorName, isKitchen, leads } = useApp();
  const { exp, everyClose, loading, busy, ackOf, mine, done, forLeads, visible, acknowledge } = useExpectations();
  const sections = exp.sections.filter((s) => s.body.trim());
  const team = leads.filter((l) => l.active);
  const signed = team.filter((l) => ackOf(l)).length;
  if (!visible) return <div className="page narrow"><Link to="/" className="back-link"><Icon name="back" /> Home</Link><div className="empty">Nothing to read here right now.</div></div>;
  return (
    <div className="page narrow sec-checklists">
      <Link to="/" className="back-link"><Icon name="back" /> Home</Link>
      <div className="page-head">
        <h1>{exp.title}</h1>
        {isAdmin && <Link to="/setup?tab=expectations" className="btn btn-ghost btn-sm"><Icon name="edit" size={16} /> Edit</Link>}
      </div>
      {!exp.show && <p className="note-box small"><strong>Only directors and admins see this.</strong> Read it over first. {isAdmin ? <>When it’s right, turn it on in <Link to="/setup?tab=expectations">Setup → Closing expectations</Link>.</> : 'An admin turns it on in Setup → Closing expectations.'}</p>}
      <p className="muted">For every HOH Lead who closes. Read it all, then acknowledge it at the bottom.</p>
      {sections.length === 0 && <div className="empty">Nothing written yet.</div>}
      {sections.map((s, i) => (
        <section key={i} className="card expect-part">
          <h2><b>{i + 1}</b> {s.title}</h2>
          <Lines text={s.body} />
        </section>
      ))}

      {exp.show && forLeads && !loading && sections.length > 0 && (
        done && mine ? (
          <div className="all-clear big"><Icon name="done" size={20} /> {mine.performed_by_name} acknowledged this on {formatDay(mine.work_date)} at {formatTime(mine.acknowledged_at)}.</div>
        ) : (
          <section className="card stack-sm">
            <p>{actorName ? <>Signing as <strong>{actorName}</strong>.</> : isKitchen ? 'Pick your name at the top of the screen first.' : 'Add your name in Account first.'}</p>
            <button type="button" className="btn btn-primary btn-block btn-lg" onClick={acknowledge} disabled={busy}><Icon name="done" size={20} /> {busy ? 'Saving…' : 'I’ve read this and I’ll do it'}</button>
          </section>
        )
      )}

      {canSchedule && (
        <section className="card">
          <div className="row-between wrap"><h2>Who has acknowledged</h2><span className={`pill ${team.length && signed === team.length ? 'pill-ok' : ''}`}>{signed} of {team.length}</span></div>
          <p className="muted small">Only directors and admins see this list.{everyClose ? ' Leads are asked every time they close; this shows their latest.' : ''}</p>
          <ul className="ack-list">
            {team.map((l) => {
              const a = ackOf(l);
              return <li key={l.id}><strong>{l.name}</strong> <span className={a ? 'text-ok small' : 'text-warn small'}>{a ? `${formatDay(a.work_date)}, ${formatTime(a.acknowledged_at)}` : 'Not yet'}</span></li>;
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
