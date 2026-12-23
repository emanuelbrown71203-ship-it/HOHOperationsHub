import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { formatDay } from '../lib/dates';
import { closingCleaningName, tonight, type CleanItem, type useCleaning } from '../lib/useCleaning';
import { celebrate } from './Celebrate';
import { CleanRow, CleanSheet, NightCleaning, useCleanActions } from './CleanJobs';
import { CrewExpectations, CrewRecord } from './CleaningCrew';
import Fold from './Fold';
import Icon from './Icon';

/** The closing lead's cleaning on the Closing Lead page: tonight's two parts, what's coming up, and the cleaning crew. */
export default function ClosingCleaning({ cleaning, items, closing, reload, showCrew }: { cleaning: ReturnType<typeof useCleaning>; items: CleanItem[]; closing: string; reload: () => void; showCrew: boolean }) {
  const { today, isAdmin, canSchedule, settings, offForTeam } = useApp();
  const { crew, logs, tasks } = cleaning;
  const [open, setOpen] = useState<CleanItem | null>(null);
  const ids = new Set(items.map((i) => i.task.id));
  const n = tonight(items, settings.cleaning_monthly_per_night);
  const actions = useCleanActions(today, cleaning.items, reload, (after) => {
    // The last one tonight: celebrate. Doing an extra monthly one later doesn't set it off again.
    if (n.left > 0 && tonight(after.filter((i) => ids.has(i.task.id)), settings.cleaning_monthly_per_night).left === 0) celebrate(`${closing} cleaning is done`, 'Every cleaning task for tonight is checked off. Nice work, team.');
  });
  const later = items.filter((i) => i.status === 'later' && !i.task.monthly).sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  const earlier = items.filter((i) => i.status === 'later' && i.task.monthly).sort((a, b) => (b.last?.done_on ?? '').localeCompare(a.last?.done_on ?? ''));
  const plainRow = (i: CleanItem) => <CleanRow key={i.task.id} item={i} busy={false} onCheck={() => {}} onOpen={() => setOpen(i)} />;
  return (
    <section id="checklist-cleaning" className="stack-sm sec-cleaning closing-part">
      <div className="row-between wrap">
        <h2 className="closing-title"><Icon name="broom" size={20} /> {closingCleaningName(settings)}</h2>
        {isAdmin && <Link to="/setup?tab=cleaning" className="btn btn-ghost btn-sm"><Icon name="edit" size={16} /> Edit tasks</Link>}
      </div>
      {items.length === 0 ? (
        <div className="empty">
          <p>No cleaning tasks yet. {isAdmin ? 'Add each day’s cleaning and the monthly list, and they show here.' : 'An admin adds them in Setup → Cleaning tasks.'}</p>
          {isAdmin && <Link to="/setup?tab=cleaning" className="btn btn-primary"><Icon name="plus" size={18} /> Add cleaning tasks</Link>}
        </div>
      ) : (
        <>
          <NightCleaning items={items} crew={crew} date={today} shiftLabel={closing} actions={actions} onOpen={setOpen} />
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
      {!offForTeam('cleaning') && <Link className="btn btn-ghost btn-block" to="/cleaning" state={{ from: { path: '/closing', name: settings.closing_page.name } }}><Icon name="broom" size={18} /> See all cleaning in the Cleaning Hub</Link>}
      {showCrew && crew.length > 0 && <CrewExpectations crew={crew} />}
      {showCrew && canSchedule && crew.length > 0 && <CrewRecord crew={crew} logs={logs} tasks={tasks} today={today} />}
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
    </section>
  );
}
