import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { formatTime } from '../lib/dates';
import { WEEKDAYS, dayOf, daysLabel } from '../lib/days';
import { closingLists } from '../lib/closing';
import { nextShift, shiftName } from '../lib/handoff';
import type { ClosingPart } from '../lib/types';
import { startOf, useChecklists } from '../lib/useChecklists';
import { cleaningFor, tonight, useCleaning } from '../lib/useCleaning';
import { useExpectations } from '../lib/useExpectations';
import { useNightWastePhotos } from '../lib/useNightWastePhotos';
import ChecklistTasks from '../components/ChecklistTasks';
import ClosingCleaning from '../components/ClosingCleaning';
import Fold from '../components/Fold';
import Icon, { type IconName } from '../components/Icon';
import { Lines } from '../components/ReadFirst';
import Ring from '../components/Ring';
import { useHandoffs } from './Handoff';

/** Everything the closing lead needs tonight on one page: the checklist, the cleaning, what's expected, and what's left before leaving. */
export default function Closing() {
  const { today, shiftNames, settings, isAdmin, sectionOn } = useApp();
  const [params] = useSearchParams();
  const cfg = settings.closing_page;
  const closing = shiftNames[shiftNames.length - 1];
  const show = (part: ClosingPart) => !cfg.hide.includes(part);

  const { progress, crew, loading, reload: reloadLists } = useChecklists(today);
  const cleaning = useCleaning(today);
  const { exp, done: read, mine, visible } = useExpectations();
  const { byKey, photosFor } = useHandoffs(today);
  const wastePhoto = settings.waste_photo_at_close;
  const nightPhotos = useNightWastePhotos(today, show('waste') && wastePhoto ? closing : undefined);

  const { main, others } = closingLists(progress, cfg.list_id, closing);
  const items = cleaningFor(cleaning.items, { id: main?.template.id ?? '', shift: closing }, true);
  const n = tonight(items, settings.cleaning_monthly_per_night);
  const ready = !loading && !cleaning.loading;
  const reload = () => {
    reloadLists();
    cleaning.reload();
  };

  // "Cleaning" on Home comes straight to the cleaning.
  const part = params.get('part');
  useEffect(() => {
    if (ready && part === 'cleaning') document.getElementById('checklist-cleaning')?.scrollIntoView({ block: 'start' });
  }, [ready, part]);

  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const listDone = main ? main.items.filter((i) => main.checks.has(i.id)).length : 0;
  const listTotal = main?.items.length ?? 0;
  // A cleaning task on the list stands for the cleaning; without one, the cleaning counts by itself.
  const done = listDone + (main?.cleaningLine ? 0 : n.done);
  const total = listTotal + (main?.cleaningLine ? 0 : n.total);
  const complete = total > 0 && done === total;

  const next = nextShift(today, closing, shiftNames, settings.closed_days);
  const handoff = byKey.get(`${today}|${closing}`);
  const pictures = photosFor(handoff).length;
  const rest: { key: string; to: string; icon: IconName; title: string; sub: string; done?: boolean }[] = [];
  if (show('lists') && sectionOn('checklists')) {
    for (const p of others) rest.push({ key: p.template.id, to: `/checklists/${p.template.id}`, icon: 'check', title: p.template.name, sub: p.done === p.total ? 'All tasks done' : `${p.done} of ${p.total} tasks done`, done: p.done === p.total });
  }
  if (show('waste') && sectionOn('waste')) {
    rest.push(wastePhoto
      ? { key: 'waste', to: '/waste', icon: 'trash', title: 'Waste Log and one picture of all tonight’s waste', sub: nightPhotos ? 'Picture in' : 'Lay it all out together and take one picture', done: nightPhotos > 0 }
      : { key: 'waste', to: '/waste', icon: 'trash', title: 'Waste Log', sub: 'Log what was thrown away tonight' });
  }
  if (show('handoff') && sectionOn('handoff')) {
    rest.push({ key: 'handoff', to: `/handoff?shift=${encodeURIComponent(closing)}&part=leave`, icon: 'camera', title: `Leaving: pictures and notes for ${shiftName(next)}`, sub: handoff?.submitted_at ? `Submitted by ${handoff.submitted_by_name} at ${formatTime(handoff.submitted_at)}` : pictures ? `${pictures} picture${pictures === 1 ? '' : 's'} so far · not submitted yet` : 'Not submitted yet', done: !!handoff?.submitted_at });
  }
  const tracked = rest.filter((r) => r.done !== undefined);
  const restDone = tracked.filter((r) => r.done).length;
  const expected = exp.sections.filter((s) => s.body.trim());

  return (
    <div className="page sec-closing">
      <div className="page-head">
        <div className="page-title">
          <span className="page-icon"><Icon name="moon" size={22} /></span>
          <h1>{cfg.name}</h1>
        </div>
        {isAdmin && <Link to="/setup?tab=closing" className="btn btn-ghost btn-sm"><Icon name="edit" size={16} /> Change this page</Link>}
      </div>

      {!ready ? <div className="spinner" /> : (
        <>
          <div className={`summary ${complete ? 'summary-done' : ''}`}>
            <Ring done={done} total={total} size={72} stroke={8} />
            <div>
              <span className="shift-tag">{closing} shift · {WEEKDAYS[dayOf(today)]}</span>
              {main && startOf(main.template, settings) && <span className="list-start"><Icon name="clock" size={16} /> Starts {startOf(main.template, settings)}</span>}
              <strong className="summary-title">{total === 0 ? 'Nothing to check off' : complete ? 'All done!' : `${done} of ${total} complete`}</strong>
              <span className="muted small">{complete ? 'Nice work, team.' : 'Everything for the close is on this page.'}</span>
            </div>
          </div>

          <div className="closing-jump" role="group" aria-label="Go to">
            {main && <JumpTile icon="check" title="Checklist" sub={listDone === listTotal ? 'All done' : `${listDone} of ${listTotal} done`} done={listTotal > 0 && listDone === listTotal} onClick={() => go('closing-list')} />}
            <JumpTile icon="broom" title="Cleaning" sub={n.total === 0 ? 'None set today' : n.left === 0 ? 'All done' : `${n.done} of ${n.total} done`} done={n.total > 0 && n.left === 0} onClick={() => go('checklist-cleaning')} />
            {rest.length > 0 && <JumpTile icon="swap" title="Before you leave" sub={tracked.length ? (restDone === tracked.length ? 'All done' : `${restDone} of ${tracked.length} done`) : 'See it'} done={tracked.length > 0 && restDone === tracked.length} onClick={() => go('closing-rest')} />}
          </div>

          {show('expectations') && visible && expected.length > 0 && (
            <Fold title={exp.title} summary={!exp.show ? 'Only directors and admins see this' : read && mine ? `${mine.performed_by_name} acknowledged it` : 'What’s expected of you'}>
              {!exp.show && <p className="muted small">HOH Leads don’t see this part until it’s turned on in Setup → Closing expectations.</p>}
              {expected.map((s) => (
                <div key={s.title} className="closing-expect">
                  <h3>{s.title}</h3>
                  <Lines text={s.body} />
                </div>
              ))}
              <Link to="/expectations" className="btn btn-ghost btn-sm"><Icon name="file" size={16} /> Open the full page</Link>
            </Fold>
          )}

          <div className="closing-cols">
            <section id="closing-list" className="stack-sm sec-checklists closing-part">
              <h2 className="closing-title"><Icon name="check" size={20} /> {main?.template.name ?? 'Checklist'}{main?.template.days?.length ? <span className="day-tag"><Icon name="calendar" size={13} /> {daysLabel(main.template.days)}</span> : null}</h2>
              {main ? <ChecklistTasks p={main} crew={crew} date={today} here={{ path: '/closing', name: cfg.name }} reload={reload} cleaningApart /> : (
                <div className="empty">No closing checklist for today. {isAdmin ? <Link to="/setup?tab=closing">Pick one in Setup → Closing Lead page.</Link> : 'An admin can add one in Setup.'}</div>
              )}
            </section>
            <ClosingCleaning cleaning={cleaning} items={items} closing={closing} reload={reload} showCrew={show('crew')} />
          </div>

          {rest.length > 0 && (
            <section id="closing-rest" className="stack-sm closing-part">
              <h2 className="closing-title"><Icon name="swap" size={20} /> Before you leave</h2>
              <ul className="todo-list">
                {rest.map((r) => (
                  <li key={r.key}>
                    <Link to={r.to} state={{ from: { path: '/closing', name: cfg.name } }} className={`todo-row ${r.done ? 'done' : ''}`}>
                      <span className="todo-icon" aria-hidden="true"><Icon name={r.done ? 'done' : r.icon} size={18} /></span>
                      <span className="todo-text"><strong>{r.title}</strong><small>{r.sub}</small></span>
                      {r.done !== undefined && <span className="sr-only">{r.done ? 'Done' : 'To do'}</span>}
                      <Icon name="chevron" size={18} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function JumpTile({ icon, title, sub, done, onClick }: { icon: IconName; title: string; sub: string; done: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`jump-tile ${done ? 'done' : ''}`} onClick={onClick}>
      <Icon name={done ? 'done' : icon} size={20} />
      <span><strong>{title}</strong><small>{sub}</small></span>
    </button>
  );
}
