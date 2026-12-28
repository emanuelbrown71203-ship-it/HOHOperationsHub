import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { formatDay, formatTime } from '../lib/dates';
import { useExpectations } from '../lib/useExpectations';
import AckList, { useAckCount } from '../components/AckList';
import { Lines } from '../components/ReadFirst';
import Icon from '../components/Icon';

export default function Expectations() {
  const { isAdmin, canSchedule, actorName, isKitchen } = useApp();
  const { exp, everyClose, loading, busy, acks, mine, done, people, forClosers, forLeads, visible, acknowledge } = useExpectations();
  const sections = exp.sections.filter((s) => s.body.trim());
  const { signed, total } = useAckCount(people)(acks);
  if (!visible) return <div className="page narrow"><Link to="/" className="back-link"><Icon name="back" /> Home</Link><div className="empty">Nothing to read here right now.</div></div>;
  return (
    <div className="page narrow sec-checklists">
      <Link to="/" className="back-link"><Icon name="back" /> Home</Link>
      <div className="page-head">
        <h1>{exp.title}</h1>
        {isAdmin && <Link to="/setup?tab=expectations" className="btn btn-ghost btn-sm"><Icon name="edit" size={16} /> Edit</Link>}
      </div>
      {!exp.show && <p className="note-box small"><strong>Only directors and admins see this.</strong> Read it over first. {isAdmin ? <>When it’s right, turn it on in <Link to="/setup?tab=expectations">Setup → Closing expectations</Link>.</> : 'An admin turns it on in Setup → Closing expectations.'}</p>}
      <p className="muted">{forClosers ? 'For every closing lead.' : 'For every HOH Lead who closes.'} Read it all, then acknowledge it at the bottom.</p>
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
            <button type="button" className="btn btn-primary btn-block btn-lg" onClick={() => acknowledge()} disabled={busy}><Icon name="done" size={20} /> {busy ? 'Saving…' : 'I’ve read this and I’ll do it'}</button>
          </section>
        )
      )}

      {canSchedule && (
        <section className="card">
          <div className="row-between wrap"><h2>Who has acknowledged</h2><span className={`pill ${total && signed === total ? 'pill-ok' : ''}`}>{signed} of {total}</span></div>
          <p className="muted small">Only directors and admins see this list.{everyClose ? ' They’re asked every time they close; this shows their latest.' : ''}</p>
          <AckList acks={acks} people={people} />
        </section>
      )}
    </div>
  );
}
