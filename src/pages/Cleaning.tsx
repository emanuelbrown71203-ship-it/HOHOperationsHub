import { useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { formatDay } from '../lib/dates';
import { cleaningHubName, leftToday, onShift, useCleaning, type CleanItem } from '../lib/useCleaning';
import Icon from '../components/Icon';
import Fold from '../components/Fold';
import { CrewExpectations, CrewRecord, useCleaningPeople } from '../components/CleaningCrew';
import { CleanRow, CleanSheet, useCleanActions } from '../components/CleanJobs';
import { celebrate } from '../components/Celebrate';

const ALL = 'all';

export default function Cleaning() {
  const { today, shift, shiftNames, isAdmin, canSchedule, settings } = useApp();
  const [params, setParams] = useSearchParams();
  // Came here from a checklist: a way back, and the job that was tapped.
  const from = (useLocation().state as { from?: { path: string; name: string } } | null)?.from;
  const picked = params.get('job');
  const { items, logs, tasks, crew, loading, reload } = useCleaning(today);
  const personFor = useCleaningPeople(today, crew);
  const closingOnly = settings.cleaning_owner === 'closing';
  const scope = closingOnly ? ALL : params.get('shift') ?? shift;
  const [open, setOpen] = useState<CleanItem | null>(null);
  const { busy, markDone, undoDone, photoInput } = useCleanActions(today, reload, (item) => {
    // The last job on this list: celebrate.
    const stillLeft = leftToday(items, scope === ALL ? undefined : scope).filter((i) => i.task.id !== item.task.id);
    if (stillLeft.length === 0) {
      celebrate(scope === ALL ? 'All of today’s cleaning is done' : `${scope} cleaning is done`, 'Every cleaning task due today is checked off. Nice work, team.');
    }
  });

  const inScope = (i: CleanItem) => scope === ALL || onShift(i.task, scope);
  const shown = items.filter(inScope);
  const overdue = shown.filter((i) => i.status === 'overdue').sort((a, b) => b.overdueDays - a.overdueDays);
  const due = shown.filter((i) => i.status === 'due');
  const done = shown.filter((i) => i.status === 'done').sort((a, b) => (b.today?.done_at ?? '').localeCompare(a.today?.done_at ?? ''));
  const later = shown.filter((i) => i.status === 'later').sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  const left = overdue.length + due.length;
  const todayTotal = left + done.length;
  // With a cleaning crew, tonight's jobs are grouped by person (their first part of the night first); without one, by area.
  const groupOf = (i: CleanItem) => (crew.length ? personFor(i.task) ?? 'Nobody on tonight' : i.task.area);
  const groups = [...new Set(due.map(groupOf))].sort((a, b) => (crew.length ? crew.findIndex((c) => c.name === a) - crew.findIndex((c) => c.name === b) : 0));
  const inGroup = (g: string) => due.filter((i) => groupOf(i) === g).sort((a, b) => (crew.length ? (a.task.time_block ?? 3) - (b.task.time_block ?? 3) : 0));

  const setScope = (s: string) => {
    const next = new URLSearchParams(params);
    next.set('shift', s);
    setParams(next, { replace: true });
  };

  const row = (i: CleanItem, underName = false) => (
    <CleanRow key={i.task.id} item={i} picked={picked === i.task.id} person={underName ? undefined : personFor(i.task)} busy={busy === i.task.id} onCheck={() => (i.status === 'done' ? undoDone(i) : markDone(i))} onOpen={() => setOpen(i)} />
  );

  return (
    <div className="page sec-cleaning">
      {from && <Link to={from.path} className="back-link"><Icon name="back" /> Back to {from.name}</Link>}
      <div className="page-head">
        <div className="page-title">
          <span className="page-icon"><Icon name="broom" size={22} /></span>
          <h1>{cleaningHubName(settings)}</h1>
        </div>
        {isAdmin && <Link to="/setup?tab=cleaning" className="btn btn-ghost btn-sm"><Icon name="edit" size={16} /> Edit tasks</Link>}
      </div>

      <section className="clean-band">
        <div>
          <span className="clean-band-label">{closingOnly ? `Today · for the closing lead (${shiftNames[shiftNames.length - 1]})` : scope === ALL ? 'Today, all shifts' : `Today · ${scope} shift`}</span>
          <strong className="clean-band-number">{loading ? '–' : left === 0 ? 'All clear' : `${left} left`}</strong>
          <span className="clean-band-sub">
            {loading ? '' : todayTotal === 0 ? 'Nothing due today.' : `${done.length} of ${todayTotal} done${overdue.length ? ` · ${overdue.length} overdue` : ''}`}
          </span>
        </div>
        <div className="clean-band-bar" aria-hidden="true"><span style={{ width: `${todayTotal ? (done.length / todayTotal) * 100 : 100}%` }} /></div>
      </section>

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
          No cleaning tasks yet. {isAdmin ? <Link to="/setup?tab=cleaning">Add them in Setup → Cleaning tasks.</Link> : 'An admin adds them in Setup → Cleaning tasks.'}
        </div>
      ) : (
        <>
          {overdue.length > 0 && (
            <section className="card clean-group is-overdue">
              <h2 className="clean-group-title"><span className="dot dot-danger" />Overdue</h2>
              <ul className="clean-list">{overdue.map((i) => row(i))}</ul>
            </section>
          )}

          {groups.map((a) => (
            <section key={a} className="card clean-group">
              <h2 className="clean-group-title"><span className="dot" />{a}</h2>
              <ul className="clean-list">{inGroup(a).map((i) => row(i, crew.length > 0))}</ul>
            </section>
          ))}

          {left === 0 && <div className="all-clear big"><Icon name="done" size={20} /> All clear. Everything due {scope === ALL ? 'today' : `for the ${scope} shift`} is done.</div>}

          {done.length > 0 && (
            <Fold title={`Done today (${done.length})`} summary={`Last: ${done[0].task.name}, ${done[0].today?.performed_by_name}`}>
              <ul className="clean-list">{done.map((i) => row(i))}</ul>
            </Fold>
          )}
          {later.length > 0 && (
            <Fold title={`Coming up (${later.length})`} summary={`Next: ${later[0].task.name}, ${formatDay(later[0].dueOn)}`}>
              <ul className="clean-list">{later.map((i) => row(i))}</ul>
            </Fold>
          )}
        </>
      )}

      {crew.length > 0 && <CrewExpectations crew={crew} />}
      {canSchedule && crew.length > 0 && !loading && <CrewRecord crew={crew} logs={logs} tasks={tasks} today={today} />}

      {photoInput}

      {open && (
        <CleanSheet
          item={items.find((i) => i.task.id === open.task.id) ?? open}
          history={logs.filter((l) => l.task_id === open.task.id).slice(0, 6)}
          busy={busy === open.task.id}
          onDone={(i) => markDone(i)}
          onUndo={(i) => undoDone(i)}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
