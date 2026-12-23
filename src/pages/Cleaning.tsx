import { useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { formatDay } from '../lib/dates';
import { WEEKDAYS, dayOf } from '../lib/days';
import { cleaningHubName, onShift, tonight, useCleaning, type CleanItem } from '../lib/useCleaning';
import Icon from '../components/Icon';
import Fold from '../components/Fold';
import Ring from '../components/Ring';
import { CrewExpectations, CrewRecord } from '../components/CleaningCrew';
import { CleanRow, CleanSheet, NightCleaning, useCleanActions } from '../components/CleanJobs';
import { celebrate } from '../components/Celebrate';

const ALL = 'all';

/** The night's cleaning, laid out like the closing lead's checklist: 1 today's cleaning, 2 one monthly cleaning. */
export default function Cleaning() {
  const { today, shift, shiftNames, isAdmin, canSchedule, settings } = useApp();
  const [params, setParams] = useSearchParams();
  // Came here from a checklist: a way back, and the task that was tapped.
  const from = (useLocation().state as { from?: { path: string; name: string } } | null)?.from;
  const { items, logs, tasks, crew, loading, reload } = useCleaning(today);
  const closingOnly = settings.cleaning_owner === 'closing';
  const scope = closingOnly ? ALL : params.get('shift') ?? shift;
  const label = closingOnly ? shiftNames[shiftNames.length - 1] : scope === ALL ? undefined : scope;
  const [open, setOpen] = useState<CleanItem | null>(null);
  const inScope = (list: CleanItem[]) => list.filter((i) => scope === ALL || onShift(i.task, scope));
  const actions = useCleanActions(today, items, reload, (after) => {
    // The last one on this list: celebrate. Doing an extra monthly one later doesn't set it off again.
    const now = tonight(inScope(after), settings.cleaning_monthly_per_night);
    if (n.left > 0 && now.left === 0) celebrate(label ? `${label} cleaning is done` : 'All of today’s cleaning is done', 'Every cleaning task for today is checked off. Nice work, team.');
  });

  const shown = inScope(items);
  const n = tonight(shown, settings.cleaning_monthly_per_night);
  const complete = n.total > 0 && n.left === 0;
  const later = shown.filter((i) => i.status === 'later' && !i.task.monthly).sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  const earlier = shown.filter((i) => i.status === 'later' && i.task.monthly).sort((a, b) => (b.last?.done_on ?? '').localeCompare(a.last?.done_on ?? ''));
  const day = WEEKDAYS[dayOf(today)];

  const setScope = (s: string) => {
    const next = new URLSearchParams(params);
    next.set('shift', s);
    setParams(next, { replace: true });
  };
  const plainRow = (i: CleanItem) => <CleanRow key={i.task.id} item={i} busy={false} onCheck={() => {}} onOpen={() => setOpen(i)} />;

  return (
    <div className="page narrow sec-cleaning">
      {from && <Link to={from.path} className="back-link"><Icon name="back" /> Back to {from.name}</Link>}
      <div className="page-head">
        <div className="page-title">
          <span className="page-icon"><Icon name="broom" size={22} /></span>
          <h1>{cleaningHubName(settings)}</h1>
        </div>
        {isAdmin && <Link to="/setup?tab=cleaning" className="btn btn-ghost btn-sm"><Icon name="edit" size={16} /> Edit tasks</Link>}
      </div>

      {!closingOnly && <div className="segmented clean-scope" role="tablist" aria-label="Which shift">
        {[...shiftNames, ALL].map((s) => (
          <button key={s} role="tab" aria-selected={scope === s} className={scope === s ? 'on' : ''} onClick={() => setScope(s)}>
            {s === ALL ? 'Whole day' : `${s} shift`}
            {s === shift && <span className="scope-now">now</span>}
          </button>
        ))}
      </div>}

      {loading ? (
        <div className="spinner" />
      ) : items.length === 0 ? (
        <div className="empty">
          <p>No cleaning tasks yet. {isAdmin ? 'Add each day’s cleaning and the monthly list, and they show here and on the closing lead’s checklist.' : 'An admin adds them in Setup → Cleaning tasks.'}</p>
          {isAdmin && <Link to="/setup?tab=cleaning" className="btn btn-primary"><Icon name="plus" size={18} /> Add cleaning tasks</Link>}
        </div>
      ) : (
        <>
          <div className={`summary ${complete ? 'summary-done' : ''}`}>
            <Ring done={n.done} total={n.total} size={72} stroke={8} />
            <div>
              <span className="shift-tag">{label ? `${label} shift` : 'All shifts'} · {day}</span>
              <strong className="summary-title">{n.total === 0 ? 'Nothing due' : complete ? 'All done!' : `${n.done} of ${n.total} done`}</strong>
              <span className="muted small">{complete ? 'Nice work, team.' : n.total === 0 ? 'No cleaning is set for today.' : 'Tap a task when it’s done.'}</span>
            </div>
          </div>

          <NightCleaning items={shown} crew={crew} date={today} shiftLabel={label} picked={params.get('job')} actions={actions} onOpen={setOpen} />

          {later.length > 0 && (
            <Fold title={`Coming up (${later.length})`} summary={`Next: ${later[0].task.name}, ${formatDay(later[0].dueOn)}`}>
              <ul className="checklist">{later.map(plainRow)}</ul>
            </Fold>
          )}
          {earlier.length > 0 && (
            <Fold title={`Monthly, already done (${earlier.length})`} summary={`Last: ${earlier[0].task.name}`}>
              <ul className="checklist">{earlier.map(plainRow)}</ul>
            </Fold>
          )}
        </>
      )}

      {crew.length > 0 && <CrewExpectations crew={crew} />}
      {canSchedule && crew.length > 0 && !loading && <CrewRecord crew={crew} logs={logs} tasks={tasks} today={today} />}

      {actions.photoInput}

      {open && (
        <CleanSheet
          item={items.find((i) => i.task.id === open.task.id) ?? open}
          history={logs.filter((l) => l.task_id === open.task.id).slice(0, 6)}
          busy={actions.busy === open.task.id}
          onDone={(i) => actions.markDone(i)}
          onUndo={(i) => actions.undoDone(i)}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
