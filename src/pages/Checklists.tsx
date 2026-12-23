import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useChecklists } from '../lib/useChecklists';
import { daysLabel } from '../lib/days';
import { positionSummary, usePositions } from '../lib/usePositions';
import Ring from '../components/Ring';
import DateNav from '../components/DateNav';
import Icon from '../components/Icon';

export default function Checklists() {
  const { today, shift } = useApp();
  const [date, setDate] = useState(today);
  const { progress, otherDays, loading } = useChecklists(date);
  const { positions, filesFor, tasksFor, loading: loadingPositions } = usePositions();

  return (
    <div className="page sec-checklists">
      <div className="page-title">
        <span className="page-icon"><Icon name="check" size={22} /></span>
        <h1>Checklists</h1>
      </div>

      <section className="stack">
        <div className="row-between wrap">
          <div>
            <h2 className="section-title"><Icon name="star" size={16} /> HOH Lead checklists</h2>
            <p className="muted small">Required. The HOH Lead checks these off in the app.</p>
          </div>
          <DateNav date={date} today={today} onChange={setDate} />
        </div>
        {loading ? (
          <div className="spinner" />
        ) : progress.length === 0 ? (
          <div className="empty">{otherDays.length ? 'No HOH Lead checklists on this day.' : 'No HOH Lead checklists yet. An admin can add them in Setup → Checklists.'}</div>
        ) : (
          <div className="card-list">
            {progress.map((p) => {
              const current = p.template.shift === shift;
              return (
                <Link key={p.template.id} to={`/checklists/${p.template.id}?date=${date}`} className={`card card-link list-card ${current ? 'card-current' : ''}`}>
                  <Ring done={p.done} total={p.total} size={64} stroke={7} />
                  <div className="list-card-body">
                    <div className="list-card-top">
                      <span className="shift-tag">
                        {p.template.shift === 'Any' ? 'Any shift' : `${p.template.shift} shift`}
                        {p.template.frequency === 'weekly' ? ' · Weekly' : p.template.days?.length ? ` · ${daysLabel(p.template.days)}` : ''}
                      </span>
                      {current && date === today && <span className="pill pill-accent">Now</span>}
                    </div>
                    <h2>{p.template.name}</h2>
                    <span className="muted small">
                      {p.total === 0 ? 'No tasks yet' : p.done === p.total ? 'All tasks done' : `${p.total - p.done} of ${p.total} tasks left`}
                    </span>
                  </div>
                  <Icon name="chevron" />
                </Link>
              );
            })}
          </div>
        )}
        {!loading && otherDays.length > 0 && (
          <p className="other-days">
            <Icon name="calendar" size={16} />
            <span><strong>On other days:</strong> {otherDays.map((t) => `${t.name}${t.days?.length ? ` (${daysLabel(t.days)})` : ''}`).join(' · ')}</span>
          </p>
        )}
      </section>

      <section className="stack sec-positions">
        <div>
          <h2 className="section-title"><Icon name="file" size={16} /> Position checklists</h2>
          <p className="muted small">The to-do list for each position, with a photo of the printed checklist next to it.</p>
        </div>
        {loadingPositions ? (
          <div className="spinner" />
        ) : positions.length === 0 ? (
          <div className="empty">No positions yet. An admin can add them in Setup → Position checklists.</div>
        ) : (
          <div className="position-grid">
            {positions.map((p) => {
              const summary = positionSummary(tasksFor(p.id).length, filesFor(p.id).length);
              return (
                <Link key={p.id} to={`/positions/${p.id}`} className="position-card">
                  <span className="position-initial" aria-hidden="true">{p.name.slice(0, 1)}</span>
                  <strong>{p.name}</strong>
                  <span className={`small ${summary ? 'muted' : 'text-warn'}`}>{summary ?? 'Nothing here yet'}</span>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
