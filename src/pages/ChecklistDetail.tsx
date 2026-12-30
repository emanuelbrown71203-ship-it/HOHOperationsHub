import { useParams, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { startOf, useChecklists } from '../lib/useChecklists';
import { daysLabel } from '../lib/days';
import { formatDay } from '../lib/dates';
import ChecklistTasks, { showCleaning } from '../components/ChecklistTasks';
import { tonight } from '../lib/useCleaning';
import Ring from '../components/Ring';
import DateNav from '../components/DateNav';
import BackLink from '../components/BackLink';
import { ClosedToday } from '../components/ClosedToday';
import { isClosed } from '../lib/handoff';
import Icon from '../components/Icon';

export default function ChecklistDetail() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const { today, settings } = useApp();
  const date = params.get('date') || today;
  const { progress, crew, otherDays, loading, reload } = useChecklists(date);

  const p = progress.find((x) => x.template.id === id);

  if (loading) return <div className="page sec-checklists"><div className="spinner" /></div>;
  if (isClosed(date, settings.closed_days)) {
    return (
      <div className="page narrow sec-checklists">
        <BackLink to="/checklists" name="Checklists" />
        <div className="page-head">
          <h1>{p?.template.name ?? otherDays.find((t) => t.id === id)?.name ?? 'Checklist'}</h1>
          <DateNav date={date} today={today} onChange={(d) => setParams({ date: d }, { replace: true })} />
        </div>
        <ClosedToday />
      </div>
    );
  }
  if (!p) {
    const other = otherDays.find((t) => t.id === id);
    if (other) {
      return (
        <div className="page narrow sec-checklists">
          <BackLink to="/checklists" name="Checklists" />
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
        <BackLink to="/checklists" name="Checklists" />
        <div className="empty">This checklist was not found.</div>
      </div>
    );
  }

  const complete = p.total > 0 && p.done === p.total;

  const here = { path: `/checklists/${p.template.id}`, name: p.template.name };
  const clean = tonight(p.cleaning, settings.cleaning_monthly_per_night);

  return (
    <div className="page narrow sec-checklists">
      <BackLink to="/checklists" name="Checklists" />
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
          {clean.total > 0 && (
            <button type="button" className="link-btn jump-link" onClick={showCleaning}>
              <Icon name="broom" size={16} /> {clean.left ? `Includes cleaning: ${clean.done} of ${clean.total} done. See it` : 'Cleaning is all done. See it'}
            </button>
          )}
        </div>
      </div>

      <ChecklistTasks p={p} crew={crew} date={date} here={here} reload={reload} />
    </div>
  );
}
