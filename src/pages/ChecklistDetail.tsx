import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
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
import { closingLists } from '../lib/closing';
import Icon from '../components/Icon';
import { picturesPath } from '../lib/paper';
import { EditBar, EditButton, PrintButton } from '../components/EditInPlace';
import { ChecklistEdit } from './Setup';

export default function ChecklistDetail() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const { today, settings, isAdmin, shiftNames, offForTeam } = useApp();
  const navigate = useNavigate();
  const { state } = useLocation();
  const date = params.get('date') || today;
  const { progress, otherDays, loading, reload } = useChecklists(date);

  const p = progress.find((x) => x.template.id === id);

  // The closing lead's list belongs to the Closing Lead page, so that's the way back.
  const main = closingLists(progress, settings.closing_page.list_id, shiftNames[shiftNames.length - 1]).main;
  const back = !offForTeam('closing') && (id === settings.closing_page.list_id || (main && main.template.id === id)) ? <BackLink to="/closing" name={settings.closing_page.name} /> : <BackLink to="/checklists" name="Checklists" />;

  const setDate = (d: string) => setParams({ date: d }, { replace: true, state });
  // Admins change the checklist right here: the same editor as in Setup, in the checklist's place.
  const editing = isAdmin && params.get('edit') === '1';
  const setEditing = (on: boolean) => {
    const next = new URLSearchParams(params);
    if (on) next.set('edit', '1');
    else next.delete('edit');
    setParams(next, { replace: true, state });
    window.scrollTo(0, 0);
    if (!on) reload();
  };
  if (editing && id) {
    return (
      <div className="page narrow sec-checklists">
        <EditBar title="Editing this checklist" hint="Changes save as you go, and the team sees them right away." onDone={() => setEditing(false)} />
        <ChecklistEdit key={id} id={id} onCopied={(copy) => navigate(`/checklists/${copy}?edit=1`, { replace: true })} onGone={() => navigate('/checklists', { replace: true })} />
        <EditBar bottom onDone={() => setEditing(false)} />
      </div>
    );
  }
  const editButton = isAdmin && id && <div className="admin-tools"><EditButton label="Edit this checklist" onClick={() => setEditing(true)} /><PrintButton kind="list" id={id} /></div>;

  if (loading) return <div className="page sec-checklists"><div className="spinner" /></div>;
  // Printed: the team doesn't go through the list here, only its pictures.
  if (p?.template.on_paper) return <Navigate to={`${picturesPath('list', p.template.id)}${date === today ? '' : `?date=${date}`}`} replace state={state} />;
  if (isClosed(date, settings.closed_days)) {
    return (
      <div className="page narrow sec-checklists">
        {back}
        <div className="page-head">
          <h1>{p?.template.name ?? otherDays.find((t) => t.id === id)?.name ?? 'Checklist'}</h1>
          <DateNav date={date} today={today} onChange={setDate} />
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
          {back}
          <div className="page-head">
            <h1>{other.name}</h1>
            <DateNav date={date} today={today} onChange={setDate} />
          </div>
          <div className="empty">Nothing on this checklist for {date === today ? 'today' : formatDay(date)}.{other.days?.length ? ` It shows on: ${daysLabel(other.days)}.` : ''}</div>
          {editButton}
        </div>
      );
    }
    return (
      <div className="page sec-checklists">
        {back}
        <div className="empty">This checklist was not found.</div>
      </div>
    );
  }

  const complete = p.total > 0 && p.done === p.total;

  const here = { path: `/checklists/${p.template.id}`, name: p.template.name };
  const clean = tonight(p.cleaning);

  return (
    <div className="page narrow sec-checklists">
      {back}
      <div className="page-head">
        <h1>{p.template.name}</h1>
        <DateNav date={date} today={today} onChange={setDate} />
      </div>

      <div className={`summary ${complete ? 'summary-done' : ''}`}>
        <Ring done={p.done} total={p.total} size={72} stroke={8} />
        <div>
          <span className="shift-tag">
            {p.template.shift === 'Any' ? 'Any shift' : `${p.template.shift} shift`}
            {p.template.frequency === 'weekly' ? ` · Weekly (week of ${formatDay(p.period)})` : p.template.days?.length ? ` · ${daysLabel(p.template.days)}` : ''}
          </span>
          {startOf(p.template, settings) && <span className="list-start"><Icon name="clock" size={16} /> {startOf(p.template, settings)}</span>}
          <strong className="summary-title">{complete ? 'All done!' : `${p.done} of ${p.total} complete`}</strong>
          <span className="muted small">{date !== today ? 'Viewing a past day' : complete ? 'Nice work, team.' : 'Tap a task when it’s done.'}</span>
          {clean.total > 0 && (
            <button type="button" className="link-btn jump-link" onClick={showCleaning}>
              <Icon name="broom" size={16} /> {clean.left ? `Includes cleaning: ${clean.done} of ${clean.total} done. See it` : 'Cleaning is all done. See it'}
            </button>
          )}
        </div>
      </div>

      {editButton}
      <ChecklistTasks p={p} date={date} here={here} reload={reload} />
    </div>
  );
}
