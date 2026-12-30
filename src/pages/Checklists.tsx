import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { startOf, useChecklists, type ChecklistProgress } from '../lib/useChecklists';
import { daysLabel } from '../lib/days';
import { positionSummary, usePositionDone, usePositions } from '../lib/usePositions';
import Ring from '../components/Ring';
import DateNav from '../components/DateNav';
import { ClosedToday } from '../components/ClosedToday';
import { isClosed } from '../lib/handoff';
import { closingLists } from '../lib/closing';
import Icon from '../components/Icon';
import PositionStarts from '../components/PositionStarts';
import { listPath, picturesIn, positionPath } from '../lib/paper';
import PartTimes from '../components/PartTimes';

export default function Checklists() {
  const { today, shift, shiftNames, settings, isAdmin, offForTeam } = useApp();
  const [date, setDate] = useState(today);
  const { progress: all, otherDays: allOther, cleaningLists, loading } = useChecklists(date);
  const { positions, filesFor, tasksFor, loading: loadingPositions } = usePositions();

  const positionDone = usePositionDone(today);

  // The closing lead's own list lives on the Closing Lead page, not here (unless that page is off for the team).
  const moved = offForTeam('closing') ? undefined : closingLists(all, settings.closing_page.list_id, shiftNames[shiftNames.length - 1]).main;
  const progress = all.filter((p) => p !== moved);
  const otherDays = allOther.filter((t) => offForTeam('closing') || (t.id !== settings.closing_page.list_id && !(cleaningLists.has(t.id) && t.shift === shiftNames[shiftNames.length - 1])));

  const movedNote = <>The closing lead’s checklist is on the <Link to="/closing">{settings.closing_page.name} page</Link>.</>;

  // The parts of the day, each with its lists; a list whose place was removed goes under "Other checklists".
  const parts = settings.day_parts.map((part) => ({ part, lists: progress.filter((p) => p.template.part === part.key) }));
  const rest = progress.filter((p) => !settings.day_parts.some((x) => x.key === p.template.part));

  const hasPictures = all.some((p) => p.whole.some((i) => i.requires_photo)) || positions.some((p) => tasksFor(p.id).some((t) => t.requires_photo));

  const card = (p: ChecklistProgress) => {
    const starts = startOf(p.template, settings);
    const current = p.template.shift === shift;
    return (
      <Link key={p.template.id} to={`${listPath(p.template)}?date=${date}`} className={`card card-link list-card ${current ? 'card-current' : ''}`}>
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
          {starts ? <span className="list-start"><Icon name="clock" size={16} /> {starts}</span> : isAdmin && <span className="text-warn small">No start time yet</span>}
          <span className="muted small">
            {p.template.on_paper ? <><Icon name="camera" size={14} /> On paper · {picturesIn(p.done, p.total)}</> : p.total === 0 ? 'No tasks yet' : p.done === p.total ? 'All tasks done' : `${p.total - p.done} of ${p.total} tasks left`}
          </span>
        </div>
        <Icon name="chevron" />
      </Link>
    );
  };

  const positionGrid = (closing: boolean) => {
    const list = positions.filter((p) => !!p.closing === closing);
    if (loadingPositions) return <div className="spinner" />;
    if (!list.length) return <div className="empty">No {closing ? 'closing ' : ''}positions yet. An admin can add them in Setup → {closing ? 'Closing position checklists' : 'Position checklists'}.</div>;
    return (
      <div className="position-grid">
        {list.map((p) => {
          const tasks = tasksFor(p.id);
          const summary = positionSummary(tasks.length, filesFor(p.id).length);
          const done = tasks.filter((t) => positionDone.has(t.id)).length;
          const photos = tasks.filter((t) => t.requires_photo);
          return (
            <Link key={p.id} to={positionPath(p)} className="position-card">
              <span className="position-initial" aria-hidden="true">{p.name.slice(0, 1)}</span>
              <strong>{p.name}</strong>
              <PositionStarts position={p} tasks={tasks} />
              <span className={`small ${summary ? 'muted' : 'text-warn'}`}>{p.on_paper ? `On paper · ${picturesIn(photos.filter((t) => positionDone.has(t.id)).length, photos.length)}` : closing && tasks.length > 0 ? (done === tasks.length ? 'All done tonight' : `${done} of ${tasks.length} done tonight`) : summary ?? 'Nothing here yet'}</span>
            </Link>
          );
        })}
      </div>
    );
  };

  return (
    <div className="page sec-checklists">
      <div className="page-title">
        <span className="page-icon"><Icon name="check" size={22} /></span>
        <h1>Checklists</h1>
      </div>
      {hasPictures && (
        <Link to="/pictures" className="todo-row pictures-link">
          <span className="todo-icon" aria-hidden="true"><Icon name="camera" size={18} /></span>
          <span className="todo-text"><strong>Checklist pictures</strong><small>Every picture by day, who took it, and what’s missing</small></span>
          <Icon name="chevron" size={18} />
        </Link>
      )}

      <section className="stack">
        <div className="row-between wrap">
          <div>
            <h2 className="section-title"><Icon name="star" size={16} /> HOH Lead checklists</h2>
            <p className="muted small">Required. The HOH Lead checks these off in the app.</p>
          </div>
          <DateNav date={date} today={today} onChange={setDate} />
        </div>
        {isClosed(date, settings.closed_days) ? <ClosedToday /> : loading ? (
          <div className="spinner" />
        ) : (
          <>
            {parts.map(({ part, lists }) => (
              <section key={part.key} className="day-part" aria-label={part.name}>
                <div className="day-part-head">
                  <h3>{part.name}</h3>
                  <PartTimes part={part} />
                </div>
                {lists.length ? <div className="card-list">{lists.map(card)}</div> : (
                  <p className="day-part-empty">{moved?.template.part === part.key ? movedNote : otherDays.some((t) => t.part === part.key) ? 'No checklist here on this day.' : isAdmin ? <>No checklist here yet. <Link to="/setup?tab=checklists">Put one here in Setup → Checklists.</Link></> : 'No checklist here yet.'}</p>
                )}
                {lists.length > 0 && moved?.template.part === part.key && <p className="muted small">{movedNote}</p>}
              </section>
            ))}
            {rest.length > 0 && (
              <section className="day-part" aria-label="Other checklists">
                {parts.length > 0 && <div className="day-part-head"><h3>Other checklists</h3></div>}
                <div className="card-list">{rest.map(card)}</div>
              </section>
            )}
            {parts.length === 0 && rest.length === 0 && <div className="empty">{otherDays.length ? 'No HOH Lead checklists on this day.' : 'No HOH Lead checklists yet. An admin can add them in Setup → Checklists.'}</div>}
          </>
        )}
        {!loading && !isClosed(date, settings.closed_days) && otherDays.length > 0 && (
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
        {positionGrid(false)}
      </section>

      <section className="stack sec-closing">
        <div>
          <h2 className="section-title"><Icon name="moon" size={16} /> Closing position checklists</h2>
          <p className="muted small">What each position does to close. Checked off once a night.</p>
        </div>
        {positionGrid(true)}
      </section>
    </div>
  );
}
