import { listPath, picturesIn, positionPath } from '../lib/paper';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { formatClock, formatDay, formatTime } from '../lib/dates';
import { WEEKDAYS, dayOf, daysLabel } from '../lib/days';
import { closingLists } from '../lib/closing';
import { nextShift, openDay, shiftName } from '../lib/handoff';
import type { ClosingPart } from '../lib/types';
import { clockKey, useChecklists, startOf } from '../lib/useChecklists';
import { cleaningFor, tonight, useCleaning, type CleanItem } from '../lib/useCleaning';
import { useExpectations } from '../lib/useExpectations';
import { pictures, useSharedCount } from '../lib/useNightPhotos';
import { positionStart } from '../components/PositionStarts';
import { useNightWastePhotos } from '../lib/useNightWastePhotos';
import { usePositionDone, usePositions } from '../lib/usePositions';
import { celebrate } from '../components/Celebrate';
import ChecklistTasks from '../components/ChecklistTasks';
import { CleanRow, CleanSheet, MonthlyPlan, NightCleaning, useCleanActions } from '../components/CleanJobs';
import { CrewExpectations, CrewRecord } from '../components/CleaningCrew';
import Fold from '../components/Fold';
import Icon, { type IconName } from '../components/Icon';
import { Lines, READ_EVENT } from '../components/ReadFirst';
import Ring from '../components/Ring';
import { useHandoffs } from './Handoff';

type Step = { key: string; time: string; title: string; done: number; total: number };

/**
 * The closing lead's night on one page, in the order it happens: cleaning first (6:00 to 8:00 PM), then closing (8:00 PM to close), then what's
 * left before leaving. Both times are set in Setup → Closing leads. The closing lead is hand-picked and may not be an HOH Lead.
 */
export default function Closing() {
  const { today, shift, shiftNames, settings, isAdmin, canSchedule, sectionOn, offForTeam, closers, closer, closingMode } = useApp();
  const [params] = useSearchParams();
  const cfg = settings.closing_page;
  const closing = shiftNames[shiftNames.length - 1];
  const show = (part: ClosingPart) => !cfg.hide.includes(part);
  const from = { path: '/closing', name: cfg.name };

  const { progress, crew, loading, reload: reloadLists } = useChecklists(today);
  const cleaning = useCleaning(today);
  const { exp, due, done: read, mine, visible, forClosers } = useExpectations();
  const { byKey, photosFor } = useHandoffs(today);
  const { positions, tasksFor, filesFor, loading: loadingPositions } = usePositions();
  const positionDone = usePositionDone(today);
  const wastePhoto = settings.waste_photo_at_close;
  const sharedPhotos = useSharedCount(today, show('shared') && sectionOn('shared'));
  const nightPhotos = useNightWastePhotos(today, show('waste') && wastePhoto ? closing : undefined);
  const [open, setOpen] = useState<CleanItem | null>(null);
  const [clock, setClock] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setClock(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const { main, others } = closingLists(progress, cfg.list_id, closing);
  const items = cleaningFor(cleaning.items, { id: main?.template.id ?? '', shift: closing }, true);
  const n = tonight(items);
  const ready = !loading && !cleaning.loading && !loadingPositions;
  const reload = () => {
    reloadLists();
    cleaning.reload();
  };
  const ids = new Set(items.map((i) => i.task.id));
  const actions = useCleanActions(today, cleaning.items, reload, (after) => {
    // The last one tonight: celebrate. Catching up on a missed monthly one later doesn't set it off again.
    if (n.left > 0 && tonight(after.filter((i) => ids.has(i.task.id))).left === 0) celebrate('Today’s cleaning is done', 'Every cleaning task for tonight is checked off. Nice work, team.');
  });

  /* ---- what belongs to which part of the night ---- */
  const starts = settings.cleaning_start.slice(0, 5);
  const focus = settings.cleaning_focus_start.slice(0, 5);
  // Cleaning set to the second part of the night goes there; everything else is cleaning time.
  const lateIds = new Set(n.daily.filter((i) => i.task.time_block === 2).map((i) => i.task.id));
  const cleanEarly = items.filter((i) => !lateIds.has(i.task.id));
  const cleanLate = items.filter((i) => lateIds.has(i.task.id));
  const a = tonight(cleanEarly);
  const b = tonight(cleanLate);
  // The checklist's own "cleaning" line stands for the cleaning, which is right here: only shown when it has something of its own to say.
  const line = main?.cleaningLine;
  const lineDone = !!line && main!.checks.has(line.id);
  const hideLine = !!line && n.total > 0 && (n.left > 0 || lineDone) && !line.requires_photo && !line.details && !main!.subtasks.get(line.id)?.length;
  const tasks = (main?.items ?? []).filter((i) => !(hideLine && i === line));
  // Everything on the closing list is under Closing, a task with a head start (7:00 PM) too, earliest first. Only its own line about the cleaning stays with the cleaning.
  const early = tasks.filter((i) => i === line);
  const later = tasks.filter((i) => i !== line);
  const checked = (list: typeof tasks) => list.filter((i) => main!.checks.has(i.id)).length;

  // Closing lists someone else works through; the closing lead keeps an eye on them.
  const watch: { key: string; to: string; title: string; start: string | null; done: number; total: number; paper?: boolean }[] = [];
  if (show('lists') && sectionOn('checklists')) for (const p of others) watch.push({ key: p.template.id, to: listPath(p.template), title: p.template.name, start: startOf(p.template, settings), done: p.done, total: p.total, paper: p.template.on_paper });
  const stations = show('positions') && sectionOn('checklists') ? positions.filter((p) => p.closing && (tasksFor(p.id).length > 0 || filesFor(p.id).length > 0)) : [];

  const next = nextShift(today, closing, shiftNames, settings.closed_days);
  const handoff = byKey.get(`${today}|${closing}`);
  const left = photosFor(handoff).length;
  const rest: { key: string; to: string; icon: IconName; title: string; sub: string; done?: boolean }[] = [];
  if (show('shared') && sectionOn('shared')) rest.push({ key: 'shared', to: '/shared-table', icon: 'heart', title: 'Shared Table pictures', sub: sharedPhotos ? `${pictures(sharedPhotos)} in` : 'Take a picture of what goes to Shared Table tonight. It’s separate from the Waste Log', done: sharedPhotos > 0 });
  if (show('waste') && sectionOn('waste')) {
    rest.push(wastePhoto
      ? { key: 'waste', to: '/waste', icon: 'trash', title: 'Waste Log and one picture of all tonight’s waste', sub: nightPhotos ? 'Picture in' : 'Lay it all out together and take one picture', done: nightPhotos > 0 }
      : { key: 'waste', to: '/waste', icon: 'trash', title: 'Waste Log', sub: 'Log what was thrown away tonight' });
  }
  if (show('handoff') && sectionOn('handoff')) {
    const status = handoff?.submitted_at ? `Submitted by ${handoff.submitted_by_name} at ${formatTime(handoff.submitted_at)}` : left ? `${pictures(left)} so far · not submitted yet` : 'Not submitted yet';
    // The handoff is the HOH Lead's, so it never counts against a closing lead.
    rest.push({ key: 'handoff', to: `/handoff?shift=${encodeURIComponent(closing)}&part=leave`, icon: 'camera', title: `Leaving: pictures and notes for ${shiftName(next)}`, sub: closers.length ? `The HOH Lead does this one · ${status}` : status, done: handoff?.submitted_at ? true : closers.length ? undefined : false });
  }
  const tracked = rest.filter((r) => r.done !== undefined);

  const clean: Step = { key: 'clean', time: `${short(starts)}–${short(focus)}`, title: 'Cleaning', done: a.done + checked(early), total: a.total + early.length };
  const close: Step = { key: 'close', time: `${short(focus)}–close`, title: 'Closing', done: b.done + checked(later), total: b.total + later.length };
  const leave: Step = { key: 'leave', time: 'Last', title: 'Before you leave', done: tracked.filter((r) => r.done).length, total: tracked.length };
  const steps = [clean, close, ...(rest.length ? [leave] : [])];
  const finished = (s: Step) => s.total > 0 && s.done === s.total;
  const nowKey = clockKey(`${String(clock.getHours()).padStart(2, '0')}:${String(clock.getMinutes()).padStart(2, '0')}`);
  const second = nowKey >= clockKey(focus);
  const current = shift !== closing ? '' : !second && !finished(clean) ? 'clean' : finished(close) || close.total === 0 ? 'leave' : 'close';
  const late = second && clean.done < clean.total;
  const done = clean.done + close.done;
  const total = clean.total + close.total;
  const complete = total > 0 && done === total;

  // "Cleaning" on Home comes straight to the cleaning.
  const part = params.get('part');
  const go = (id: string, smooth = true) => document.getElementById(id)?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
  useEffect(() => {
    if (ready && part === 'cleaning') go('checklist-cleaning', false);
  }, [ready, part]);

  const expected = exp.sections.filter((s) => s.body.trim());
  const onTonight = closers.filter((c) => c.days.includes(dayOf(today)));
  // One person closes. With several who could, a name only shows once it's picked (or once that person has checked cleaning off).
  const logged = closers.find((c) => c.lead_id && cleaning.logs.some((l) => l.done_on === today && l.lead_id === c.lead_id));
  const who = closer?.name ?? (closingMode ? null : logged?.name ?? (onTonight.length === 1 ? onTonight[0].name : null));
  const comingUp = items.filter((i) => i.status === 'later' && !i.task.monthly).sort((x, y) => x.dueOn.localeCompare(y.dueOn));
  const plainRow = (i: CleanItem) => <CleanRow key={i.task.id} item={i} busy={false} onCheck={() => {}} onOpen={() => setOpen(i)} />;
  const listDays = main?.template.days?.length ? <span className="day-tag"><Icon name="calendar" size={13} /> {daysLabel(main.template.days)}</span> : null;

  return (
    <div className="page sec-closing">
      <div className="page-head">
        <div className="page-title">
          <span className="page-icon"><Icon name="moon" size={22} /></span>
          <h1>{cfg.name}</h1>
        </div>
      </div>

      {!ready ? <div className="spinner" /> : (
        <>
          <div className={`summary ${complete ? 'summary-done' : ''}`}>
            <Ring done={done} total={total} size={72} stroke={8} />
            <div>
              <span className="shift-tag">{closing} shift · {WEEKDAYS[dayOf(today)]}</span>
              <strong className="summary-title">{total === 0 ? 'Nothing to check off' : complete ? 'All done!' : `${done} of ${total} complete`}</strong>
              <span className="muted small">{who ? <>Closing tonight: <strong>{who}</strong></> : complete ? 'Nice work, team.' : 'Everything for the close, in the order you do it.'}</span>
            </div>
          </div>
          {isAdmin && closers.length === 0 && <p className="note-box small">Nobody is on the closing leads list yet, so this page asks for the HOH Lead. <Link to="/setup?tab=crew">Add your closing leads in Setup → Closing leads.</Link></p>}
          {due && (
            <button type="button" className="card card-link ack-card" onClick={() => window.dispatchEvent(new Event(READ_EVENT))}>
              <span className="todo-icon" aria-hidden="true"><Icon name="megaphone" size={22} /></span>
              <span className="grow"><strong>{exp.title}</strong><small>Read it, then acknowledge it under your name.</small></span>
              <span className="btn btn-primary btn-sm">Read and acknowledge</span>
            </button>
          )}

          <nav className="night-steps" aria-label="Parts of the night">
            {steps.map((s) => {
              const isLate = s.key === 'clean' && late;
              return (
                <button key={s.key} type="button" className={`night-step ${finished(s) ? 'done' : ''} ${current === s.key ? 'now' : ''} ${isLate ? 'late' : ''}`} aria-current={current === s.key ? 'step' : undefined} onClick={() => go(s.key === 'clean' ? 'checklist-cleaning' : `closing-${s.key}`)}>
                  <small>{s.time}{current === s.key && <b>Now</b>}</small>
                  <strong>{s.title}</strong>
                  <span>{s.total === 0 ? 'Nothing set' : finished(s) ? <><Icon name="done" size={14} /> Done</> : `${s.done} of ${s.total} done${isLate ? ' · late' : ''}`}</span>
                </button>
              );
            })}
          </nav>

          <NightBlock id="checklist-cleaning" time={`${formatClock(starts)} to ${formatClock(focus)}`} step={clean} icon="broom" late={late} now={current === 'clean'} className="sec-cleaning"
            action={isAdmin && items.length > 0 && <Link to="/setup?tab=cleaning" state={{ from }} className="btn btn-ghost btn-sm"><Icon name="edit" size={16} /> Edit cleaning tasks</Link>}>
            {items.length === 0 ? (
              <div className="empty">
                <p>No cleaning tasks yet. {isAdmin ? 'Add each day’s cleaning and the monthly list, and they show here.' : 'An admin adds them in Setup → Cleaning tasks.'}</p>
                {isAdmin && <Link to="/setup?tab=cleaning" className="btn btn-primary"><Icon name="plus" size={18} /> Add cleaning tasks</Link>}
              </div>
            ) : (
              <NightCleaning items={cleanEarly} date={today} actions={actions} onOpen={setOpen} />
            )}
            {main && early.length > 0 && (
              <div className="stack-sm sec-checklists">
                <ListHeading name={main.template.name} done={checked(early)} total={early.length}>{listDays}</ListHeading>
                <ChecklistTasks p={{ ...main, items: early }} date={today} here={from} reload={reload} cleaningApart />
              </div>
            )}
          </NightBlock>

          <NightBlock id="closing-close" time={`${formatClock(focus)} to close`} step={close} icon="moon" now={current === 'close'} className="sec-checklists"
            action={isAdmin && main && <Link to={`/checklists/${main.template.id}?edit=1`} state={{ from }} className="btn btn-ghost btn-sm"><Icon name="edit" size={16} /> Edit closing tasks</Link>}>
            {cleanLate.length > 0 && <NightCleaning items={cleanLate} date={today} actions={actions} onOpen={setOpen} />}
            {main ? later.length > 0 && (
              <div className="stack-sm">
                <ListHeading name={main.template.name} done={checked(later)} total={later.length}>{listDays}</ListHeading>
                <ChecklistTasks p={{ ...main, items: later }} date={today} here={from} reload={reload} cleaningApart />
              </div>
            ) : (
              <div className="empty">No closing checklist for today. {isAdmin ? <Link to="/setup?tab=closinglist">Pick one in Setup → Closing Lead checklist.</Link> : 'An admin can add one in Setup.'}</div>
            )}
            {(watch.length > 0 || stations.length > 0) && (
              <div className="watch">
                <h3 className="night-sub"><Icon name="users" size={18} /> Keep an eye on</h3>
                <div className="watch-grid">
                  {watch.map((w) => <WatchTile key={w.key} to={w.to} title={w.title} start={w.start} done={w.done} total={w.total} paper={w.paper} from={from} />)}
                  {stations.map((p) => { const t = tasksFor(p.id).filter((x) => !p.on_paper || x.requires_photo); return <WatchTile key={p.id} paper={p.on_paper} to={positionPath(p)} title={`${p.name} closing`} start={positionStart(p, settings, tasksFor(p.id))} done={t.filter((x) => positionDone.has(x.id)).length} total={t.length} from={from} />; })}
                </div>
              </div>
            )}
          </NightBlock>

          {rest.length > 0 && (
            <NightBlock id="closing-leave" time="Last thing" step={leave} icon="swap" now={current === 'leave'}>
              <ul className="todo-list">
                {rest.map((r) => (
                  <li key={r.key}>
                    <Link to={r.to} state={{ from }} className={`todo-row ${r.done ? 'done' : ''}`}>
                      <span className="todo-icon" aria-hidden="true"><Icon name={r.done ? 'done' : r.icon} size={18} /></span>
                      <span className="todo-text"><strong>{r.title}</strong><small>{r.sub}</small></span>
                      {r.done !== undefined && <span className="sr-only">{r.done ? 'Done' : 'To do'}</span>}
                      <Icon name="chevron" size={18} />
                    </Link>
                  </li>
                ))}
              </ul>
            </NightBlock>
          )}

          <section className="stack-sm sec-cleaning" aria-label="Good to know">
            <h2 className="section-title">Good to know</h2>
            {show('expectations') && visible && expected.length > 0 && (
              <Fold title={exp.title} summary={!exp.show ? 'Only directors and admins see this' : read && mine ? `${mine.performed_by_name} acknowledged it` : 'What’s expected of you'}>
                {!exp.show && <p className="muted small">{forClosers ? 'Closing leads' : 'HOH Leads'} don’t see this part until it’s turned on in Setup → Closing expectations.</p>}
                {expected.map((s) => (
                  <div key={s.title} className="closing-expect">
                    <h3>{s.title}</h3>
                    <Lines text={s.body} />
                  </div>
                ))}
                <Link to="/expectations" className="btn btn-ghost btn-sm"><Icon name="file" size={16} /> Open the full page</Link>
              </Fold>
            )}
            {show('crew') && crew.length > 0 && <CrewExpectations crew={crew} />}
            {comingUp.length > 0 && (
              <Fold title={`Cleaning coming up (${comingUp.length})`} summary={`Next: ${comingUp[0].task.name}, ${formatDay(comingUp[0].dueOn)}`}>
                <ul className="checklist">{comingUp.map(plainRow)}</ul>
              </Fold>
            )}
            <MonthlyPlan items={items} onOpen={setOpen} />
            {main && sectionOn('checklists') && <Link className="btn btn-ghost btn-block" to={`/checklists/${main.template.id}?date=${openDay(today, -1, settings.closed_days)}`} state={{ from }}><Icon name="calendar" size={18} /> See past nights of the {main.template.name}</Link>}
            {!offForTeam('cleaning') && <Link className="btn btn-ghost btn-block" to="/cleaning" state={{ from }}><Icon name="broom" size={18} /> See all cleaning in the Cleaning Hub</Link>}
            {isAdmin && <div><Link to="/setup?tab=closing" className="btn btn-ghost btn-sm"><Icon name="edit" size={16} /> Change what’s on this page</Link></div>}
            {show('crew') && canSchedule && crew.length > 0 && <CrewRecord crew={crew} logs={cleaning.logs} photos={cleaning.photos} tasks={cleaning.tasks} today={today} />}
          </section>

          {actions.photoInput}
          {open && (
            <CleanSheet
              item={items.find((i) => i.task.id === open.task.id) ?? open}
              photos={cleaning.photos}
              onAddPhoto={actions.takePhoto}
              onRemovePhoto={actions.removePhoto}
              history={cleaning.logs.filter((l) => l.task_id === open.task.id).slice(0, 6)}
              busy={actions.busy === open.task.id}
              onDone={(i) => actions.markDone(i)}
              onUndo={(i) => actions.undoDone(i)}
              onClose={() => setOpen(null)}
            />
          )}
        </>
      )}
    </div>
  );
}

/** The closing lead's checklist reads like the day's cleaning: its name, and how much of it is done. */
const ListHeading = ({ name, done, total, children }: { name: string; done: number; total: number; children?: ReactNode }) => (
  <h2 className="check-group night-part">
    <span>{name}</span>
    {children}
    <small>{done === total ? 'Done' : `${done} of ${total} done`}</small>
  </h2>
);

/** "6:00 PM" as "6 PM", to fit three steps across a phone. */
const short = (hhmm: string) => formatClock(hhmm).replace(':00', '');

/** One part of the night. A finished one opens folded to its heading, so what's left is on top; it never folds while someone is working in it. */
function NightBlock({ id, time, step, icon, now, late = false, className = '', action, children }: { id: string; time: string; step: Step; icon: IconName; now: boolean; late?: boolean; className?: string; action?: ReactNode; children: ReactNode }) {
  const done = step.total > 0 && step.done === step.total;
  const [open, setOpen] = useState(!done);
  return (
    <section id={id} className={`night-block ${className} ${done ? 'done' : ''} ${now ? 'now' : ''}`}>
      <button type="button" className="night-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="night-icon" aria-hidden="true"><Icon name={done ? 'done' : icon} size={20} /></span>
        <span className="grow"><small>{time}</small><strong>{step.title}</strong></span>
        {late ? <span className="pill pill-warn">Late · {step.total - step.done} left</span> : now && <span className="pill pill-accent">Now</span>}
        {!late && step.total > 0 && <span className="muted small">{done ? 'Done' : `${step.done} of ${step.total}`}</span>}
        <Icon name="down" size={18} />
      </button>
      {open && <div className="night-body">{children}{action && <div>{action}</div>}</div>}
    </section>
  );
}

function WatchTile({ to, title, start, done, total, paper, from }: { paper?: boolean; to: string; title: string; start: string | null; done: number; total: number; from: { path: string; name: string } }) {
  const all = total > 0 && done === total;
  return (
    <Link to={to} state={{ from }} className={`watch-tile ${all ? 'done' : ''}`}>
      <strong>{title}</strong>
      {start && <small className="watch-start">{start}</small>}
      <small>{paper ? `On paper · ${picturesIn(done, total)}` : total === 0 ? 'See the list' : all ? 'All done' : `${done} of ${total} done`}</small>
      <Icon name={all ? 'done' : 'chevron'} size={16} />
    </Link>
  );
}
