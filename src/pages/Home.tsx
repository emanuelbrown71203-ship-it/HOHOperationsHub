import { listPath, picturesIn } from '../lib/paper';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { usePendingPeople } from '../lib/usePendingCount';
import { useAttentionCleared } from '../lib/useAttention';
import { startOf, useChecklists } from '../lib/useChecklists';
import { addDays, formatClock, formatDay, formatTime, localDate, minutesOf, timeAgo } from '../lib/dates';
import { dayOf, daysLabel } from '../lib/days';
import { shiftTone } from '../lib/tone';
import { ClosedToday } from '../components/ClosedToday';
import { isClosed, nextShift, openDay, previousShift, shiftName, shiftWhen } from '../lib/handoff';
import { useSchedule } from '../lib/useSchedule';
import { fmtAvg, statsFor, streakFor, useScores } from '../lib/useScores';
import Icon, { type IconName } from '../components/Icon';
import Stars from '../components/Stars';
import { FocusCard, ShoutoutCard } from '../components/HomeCards';
import { ScoreboardBody } from '../components/ScoreboardCard';
import LeadOfMonthBanner from '../components/LeadOfMonth';
import LeaderboardCard from '../components/Leaderboard';
import { celebrate } from '../components/Celebrate';
import { useAnnouncements, useToRead } from '../lib/useAnnouncements';
import { useAckCount } from '../components/AckList';
import { READ_EVENT } from '../components/ReadFirst';
import { useExpectations } from '../lib/useExpectations';
import { closingLists } from '../lib/closing';
import { pictures, spotsDone, useNightPhotos, useSharedCount } from '../lib/useNightPhotos';
import { useNightWastePhotos } from '../lib/useNightWastePhotos';
import { boilLine, boilShift, hennyName, isAnswer, useBoilOuts, whyThis } from '../lib/useBoilOuts';
import { tonight, useCleaning } from '../lib/useCleaning';
import { addUp, useLeadPoints, withDefaults } from '../lib/usePoints';
import { RequestCard, useKitchenRequests } from './Notes';
import { NoteCard as CoachNoteCard, followUpDue, useCoachingNotes } from './Coaching';
import type { BoilOut, ClosingPart, KitchenRequest } from '../lib/types';
import { useHandoffs } from './Handoff';

type HomeView = 'overview' | 'shift';
// Everyone opens on the shift; directors and admins can switch to the Overview (remembered per device).
const VIEW_KEY = 'hoh.homeView2';

function readView(): HomeView {
  try {
    return localStorage.getItem(VIEW_KEY) === 'overview' ? 'overview' : 'shift';
  } catch {
    return 'shift';
  }
}

export default function Home() {
  const { canSchedule, profile } = useApp();
  const [view, setViewState] = useState<HomeView>(readView);
  const setView = (v: HomeView) => {
    setViewState(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* per-device convenience only */
    }
  };
  const showOverview = canSchedule && view === 'overview';
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const first = (profile?.full_name ?? '').split(' ')[0];

  return (
    <div className="page sec-home">
      {canSchedule && (
        <div className="home-head">
          <h1>{hello}{first ? `, ${first}` : ''}</h1>
          <div className="segmented home-switch" role="tablist" aria-label="Home view">
            <button role="tab" aria-selected={!showOverview} className={!showOverview ? 'on' : ''} onClick={() => setView('shift')}>
              <Icon name="clock" size={16} /> Today’s shifts
            </button>
            <button role="tab" aria-selected={showOverview} className={showOverview ? 'on' : ''} onClick={() => setView('overview')}>
              <Icon name="trophy" size={16} /> Overview
            </button>
          </div>
        </div>
      )}
      {showOverview ? <Overview onShiftView={() => setView('shift')} /> : <ShiftView />}
    </div>
  );
}

/* ================================================================== */
/* Shift ready: what the AM and PM shifts must get done today          */
/* ================================================================== */
interface Req {
  key: string;
  done: boolean;
  icon: IconName;
  title: string;
  sub: string;
  to: string;
  /** Points the HOH Lead earns for it, e.g. "+10". */
  pts?: string;
}

/** What still has to be read and acknowledged and, for directors, who has. Once read, it's on the Announcements page. */
function ToReadCards() {
  const { isKitchen, actorName, canSchedule, closedToday } = useApp();
  const { items: all, loading } = useToRead();
  const { exp, due, signHere, who } = useExpectations();
  // Nobody picked yet: the bar at the top already asks for a name, and what there is to read pops up right after.
  const items = isKitchen && !actorName ? [] : all;
  const { items: posts, acksFor } = useAnnouncements();
  const count = useAckCount();
  if (loading) return null;
  const up = posts.filter((a) => a.active);
  const newest = up[0] && count(acksFor(up[0]));
  return (
    <>
      {items.length > 0 && (
        <button type="button" className="card card-link ack-card" onClick={() => window.dispatchEvent(new Event(READ_EVENT))}>
          <span className="todo-icon" aria-hidden="true"><Icon name="megaphone" size={22} /></span>
          <span className="grow">
            <strong>{items.length === 1 ? items[0].title : `${items.length} things to read and acknowledge`}</strong>
            <small>{items.length > 1 ? items.map((i) => i.title).join(' · ') : 'Read it, then acknowledge it under your name.'}</small>
          </span>
          <span className="btn btn-primary btn-sm">Read and acknowledge</span>
        </button>
      )}
      {canSchedule && up.length > 0 && (
        <Link to="/announcements" className="card card-link ack-line">
          <Icon name="megaphone" size={18} />
          <span className="grow"><strong>Announcements</strong> <span className="muted small">{`“${up[0].title}”: ${newest?.signed} of ${newest?.total} HOH Leads have acknowledged${up.length > 1 ? ` · ${up.length} posted` : ''}`}</span></span>
          <Icon name="chevron" size={18} />
        </Link>
      )}
      {due && !signHere && !closedToday && (
        <Link to="/expectations" className="card card-link ack-card">
          <span className="todo-icon" aria-hidden="true"><Icon name="moon" size={22} /></span>
          <span className="grow"><strong>{exp.title}</strong><small>{who ? `${who} is closing and hasn’t read this yet.` : 'For whoever is closing tonight.'}</small></span>
          <span className="btn btn-primary btn-sm">Read and acknowledge</span>
        </Link>
      )}
    </>
  );
}

function ShiftView() {
  const { today, closedToday, shift, shiftNames, settings, isKitchen, leads, myLeadId, canViewScores, sectionOn } = useApp();
  const { progress, loading: loadingLists } = useChecklists(today);
  const { open: requests } = useKitchenRequests();
  const { byKey, photosFor, loading: loadingHandoffs } = useHandoffs(today);
  const { entries, entryFor } = useSchedule(addDays(today, -4), addDays(today, 13));
  const { items: cleaning, loading: loadingCleaning } = useCleaning(today);
  const boil = useBoilOuts(sectionOn('boilout'));
  const ready = !loadingLists && !loadingHandoffs && !loadingCleaning && !boil.loading;
  const pv = withDefaults(settings.point_values);
  // Sections turned off for the team (Setup → Sections on or off) drop out of the shift cards.
  const on = { checklists: sectionOn('checklists'), closing: sectionOn('closing'), cleaning: sectionOn('cleaning'), handoff: sectionOn('handoff'), waste: sectionOn('waste'), shared: sectionOn('shared'), points: sectionOn('leaderboard') };
  const pts = (n: number, each = false) => (on.points && n > 0 ? `+${n}${each ? ' each' : ''}` : undefined);
  const closingShift = shiftNames[shiftNames.length - 1];
  const wastePhotoRow = settings.waste_photo_at_close && on.waste;
  // The closing lead's list and cleaning open on their own page, with everything else for the close.
  const closingList = on.closing ? closingLists(progress, settings.closing_page.list_id, closingShift).main?.template.id : undefined;
  const nightPhotos = useNightWastePhotos(today, wastePhotoRow ? closingShift : undefined);

  const sharedPhotos = useSharedCount(today, on.shared);
  const closingPics = settings.closing_photos;
  const askPics = closingPics.on && closingPics.spots.length > 0;
  const { photos: closingShots } = useNightPhotos('closing', today, today, on.handoff && askPics);
  const tone = shiftTone(shiftNames, shift);
  const current = shiftNames.indexOf(shift);
  const leadName = (id?: string | null) => leads.find((l) => l.id === id)?.name ?? null;
  const sorted = [...settings.shifts].sort((a, b) => a.start.localeCompare(b.start));

  // Home follows the clock: the shift before drops off and the next one appears around the change (Setup → Store name & shift times).
  const [now24, setNow24] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow24(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const [allShifts, setAllShifts] = useState(false);
  const minutes = now24.getHours() * 60 + now24.getMinutes();
  const startsAt = (s: string) => minutesOf(settings.shifts.find((x) => x.name === s)?.start ?? '00:00');
  const inView = (s: string, j: number) => {
    if (allShifts || j === current) return true;
    if (j > current) return minutes >= startsAt(s) - settings.home_next_before && j === current + 1 || settings.home_next_before >= 1440;
    const changed = startsAt(shift);
    return j === current - 1 && minutes >= changed && minutes < changed + settings.home_prev_after || settings.home_prev_after >= 1440;
  };

  const cards = closedToday ? [] : shiftNames.map((s, j) => {
    const def = sorted.find((x) => x.name === s);
    const after = sorted[sorted.findIndex((x) => x.name === s) + 1];
    const endsAt = after ? after.start : settings.close_time;
    const isClose = j === shiftNames.length - 1;
    const h = byKey.get(`${today}|${s}`);
    const lead = h?.lead_name ?? leadName(entryFor(today, s)?.lead_id);
    const prev = previousShift(today, s, shiftNames, settings.closed_days);
    const next = nextShift(today, s, shiftNames, settings.closed_days);
    const prevLead = settings.show_rated_lead ? byKey.get(`${prev.date}|${prev.shift}`)?.lead_name ?? leadName(entryFor(prev.date, prev.shift)?.lead_id) : null;
    const prevH = byKey.get(`${prev.date}|${prev.shift}`);
    const photos = photosFor(h).length;

    const reqs: (Req & { at: string })[] = [];
    if (on.handoff) reqs.push({
      at: '',
      key: 'rate',
      done: !!prevH?.rated_at,
      icon: 'star',
      title: `Coming in: rate how ${shiftName(prev)} left the kitchen`,
      sub: prevH?.rated_at ? `Rated by ${prevH.rated_by_name}` : `The shift before this one (${shiftWhen(prev, today, shiftNames)})${prevLead ? ` · led by ${prevLead}` : ''}`,
      to: `/handoff?shift=${encodeURIComponent(s)}&part=rate`,
    });
    // What the closing lead does is one row: it all lives on one page, in the order of the night.
    const onClosing = isClose && on.closing;
    const onPage = (part: ClosingPart) => onClosing && !settings.closing_page.hide.includes(part);
    const jobs = tonight(on.cleaning || onClosing ? cleaning.filter((i) => i.task.shift === s) : []);
    if (onClosing) {
      const list = progress.find((x) => x.template.id === closingList && x.total > 0);
      const steps = [
        jobs.total > 0 && { done: jobs.left === 0, text: `Cleaning ${jobs.done} of ${jobs.total}`, pts: jobs.total * pv.cleaning },
        list && { done: list.done === list.total, text: `${list.template.name} ${list.done} of ${list.total}`, pts: list.template.frequency === 'daily' ? pv.checklist : 0 },
        onPage('shared') && on.shared && { done: sharedPhotos > 0, text: 'Shared Table pictures', pts: 0 },
        onPage('waste') && wastePhotoRow && { done: nightPhotos > 0, text: 'waste picture', pts: pv.waste_photo },
      ].filter((x) => !!x);
      const todo = steps.filter((x) => !x.done);
      if (steps.length) reqs.push({
        at: settings.cleaning_start,
        key: 'closing-lead',
        done: todo.length === 0,
        icon: 'moon',
        title: `${settings.closing_page.name}: cleaning and closing`,
        sub: todo.length ? `Starts ${formatClock(settings.cleaning_start)} · ${todo.map((x) => x.text).join(' · ')}` : 'Everything for the close is done',
        to: '/closing',
        pts: pts(steps.reduce((n, x) => n + x.pts, 0)),
      });
    }
    for (const p of progress.filter((x) => x.template.shift === s && x.total > 0 && on.checklists && !(onClosing && x.template.id === closingList))) {
      reqs.push({
        at: p.template.start_time?.slice(0, 5) ?? settings.day_parts.find((x) => x.key === p.template.part)?.start ?? '',
        key: p.template.id,
        done: p.done === p.total,
        icon: 'check',
        title: p.template.name,
        sub: p.done === p.total ? (p.template.on_paper ? 'All pictures are in' : 'All tasks done') : `${startOf(p.template, settings) ? `${startOf(p.template, settings)} · ` : ''}${p.template.on_paper ? `On paper · ${picturesIn(p.done, p.total)}` : `${p.done} of ${p.total} tasks`}${p.template.frequency === 'weekly' ? ' · this week' : p.template.days?.length ? ` · ${daysLabel(p.template.days)}` : ''}`,
        to: listPath(p.template),
        pts: p.template.frequency === 'daily' ? pts(pv.checklist) : undefined,
      });
    }
    if (s === boilShift(settings, shiftNames)) {
      for (const { kind, answer, pick } of boil.todays) {
        const by = settings.boil_outs.start_by;
        reqs.push({
          at: by ?? 'w',
          key: `boil-${kind}`,
          done: !!answer,
          icon: 'flame',
          title: pick && !answer ? `Boil out ${hennyName(pick.fryer)}` : kind === 'fry' ? 'Fry Henny boil out' : 'Boil out',
          sub: answer ? boilLine(answer) : `${by ? `Start by ${formatClock(by)} · ` : ''}${whyThis(pick!, today, settings)}`,
          to: '/boil-outs',
        });
      }
    }
    if (jobs.total && !onClosing) {
      const late = jobs.daily.filter((i) => i.status === 'overdue').length;
      reqs.push({
        at: 'x',
        key: 'cleaning',
        done: jobs.left === 0,
        icon: 'broom',
        title: 'Cleaning',
        sub: jobs.left === 0 ? 'All cleaning tasks done' : `${jobs.done} of ${jobs.total} cleaning tasks done${late ? ` · ${late} overdue` : ''}`,
        to: `/cleaning?shift=${encodeURIComponent(s)}`,
        pts: pts(pv.cleaning, true),
      });
    }
    if (isClose && wastePhotoRow && !onPage('waste')) {
      reqs.push({
        at: 'y',
        key: 'waste-photo',
        done: nightPhotos > 0,
        icon: 'trash',
        title: 'One picture of all tonight’s waste',
        sub: nightPhotos > 0 ? 'Picture in' : 'Lay it all out together and take one picture, to check against the log',
        to: '/waste',
        pts: pts(pv.waste_photo),
      });
    }
    if (isClose && on.shared && !onPage('shared')) {
      reqs.push({
        at: 'x5',
        key: 'shared',
        done: sharedPhotos > 0,
        icon: 'heart',
        title: 'Shared Table pictures',
        sub: sharedPhotos > 0 ? `${pictures(sharedPhotos)} in` : 'Take a picture of what goes to Shared Table tonight. It’s separate from the Waste Log',
        to: '/shared-table',
      });
    }
    const spots = isClose && askPics ? closingPics.spots : [];
    const got = spotsDone(closingShots, spots);
    if (on.handoff) reqs.push({
      at: 'z',
      key: 'handoff',
      done: !!h?.submitted_at,
      icon: 'camera',
      title: `Leaving: ${spots.length ? pictures(spots.length) : 'pictures'} and notes for ${shiftName(next)}`,
      sub: h?.submitted_at ? `Submitted by ${h.submitted_by_name} at ${formatTime(h.submitted_at)}` : spots.length ? `${got ? `${got} of ${spots.length} pictures in. ` : ''}The HOH Lead shows the entire kitchen, and ${shiftName(next)} rates it.` : photos ? `${photos} picture${photos === 1 ? '' : 's'} so far · not submitted yet` : `Show how you’re leaving the kitchen. ${shiftName(next)} rates it.`,
      to: `/handoff?shift=${encodeURIComponent(s)}&part=leave`,
      pts: pts(pv.handoff),
    });
    reqs.sort((a, b) => a.at.localeCompare(b.at)); // earliest first
    const left = reqs.filter((r) => !r.done).length;
    const status = j === current ? 'now' : j < current ? (left ? 'missed' : 'done') : 'later';
    return { s, def, endsAt, lead, reqs, left, status, tone: shiftTone(shiftNames, s) };
  });

  const inSight = cards.filter((c, j) => inView(c.s, j));
  const away = cards.filter((c) => !inSight.includes(c)).map((c) => c.s);
  const anyShift = on.checklists && !closedToday ? progress.filter((p) => !shiftNames.includes(p.template.shift) && p.total > 0) : [];
  const anyJobs = tonight(on.cleaning ? cleaning.filter((i) => !shiftNames.includes(i.task.shift)) : []);

  // Celebrate when the current shift's whole list gets cleared while the app is open.
  const now = cards.find((c) => c.status === 'now');
  const prevLeft = useRef<number | null>(null);
  useEffect(() => {
    if (!ready || !now) return;
    if (prevLeft.current !== null && prevLeft.current > 0 && now.left === 0) {
      celebrate(`${now.s} shift: everything’s done`, 'Every requirement for this shift is checked off. Great work.');
    }
    prevLeft.current = now.left;
  }, [ready, now?.left, now?.s]);
  const myNext = !isKitchen && myLeadId && sectionOn('schedule')
    ? entries.filter((e) => e.lead_id === myLeadId && (e.shift_date > today || (e.shift_date === today && shiftNames.indexOf(e.shift) >= current)))[0]
    : undefined;

  return (
    <>
      {closedToday ? (
        <ClosedToday>{myNext && <p><strong>You lead next:</strong> {formatDay(myNext.shift_date)} {myNext.shift}</p>}</ClosedToday>
      ) : <section className={`shift-banner tone-${tone}`}>
        <div>
          <span className="shift-banner-date">{formatDay(today)}</span>
          <h1>{shift} shift <span className="pill">Now</span></h1>
        </div>
        {myNext && (
          <div className="shift-banner-who">
            <Icon name="calendar" size={18} />
            <span>You lead next <strong>{myNext.shift_date === today ? 'today' : myNext.shift_date === addDays(today, 1) ? 'tomorrow' : formatDay(myNext.shift_date)} {myNext.shift}</strong></span>
          </div>
        )}
      </section>}

      <ToReadCards />

      {!closedToday && <section className="req-board" aria-label="Today's shift requirements">
        {inSight.map((c) => (
          <article key={c.s} className={`card req-card tone-${c.tone} status-${c.status}`}>
            {/* On its own, the banner right above already says which shift it is. */}
            <header className={inSight.length === 1 && c.status === 'now' ? 'sr-only' : 'req-head'}>
              <span className="req-shift"><i className="req-dot" aria-hidden="true" />{c.s} shift</span>
              <span className={`req-status ${c.status}`}>
                {c.status === 'now' ? 'Now' : c.status === 'later' ? 'Later today' : c.reqs.length === 0 ? 'Ended' : c.status === 'done' ? 'All done' : 'Not finished'}
              </span>
            </header>
            <p className="req-meta">
              {c.def ? `${formatClock(c.def.start)} – ${formatClock(c.endsAt)}` : ''} · Lead <strong>{c.lead ?? 'not set'}</strong>
            </p>
            {c.reqs.length === 0 ? (
              <p className="muted small">Nothing to check off in the app for this shift.</p>
            ) : (
              <>
                <div className="todo-bar" aria-hidden="true"><span style={{ width: `${((c.reqs.length - c.left) / Math.max(1, c.reqs.length)) * 100}%` }} /></div>
                <span className="req-count">{c.left === 0 ? 'Everything done' : `${c.reqs.length - c.left} of ${c.reqs.length} done`}</span>
              </>
            )}
            <ul className="todo-list">
              {c.reqs.map((r) => (
                <li key={r.key}>
                  <Link to={r.to} className={`todo-row ${r.done ? 'done' : ''}`}>
                    <span className="todo-icon" aria-hidden="true"><Icon name={r.done ? 'done' : r.icon} size={18} /></span>
                    <span className="todo-text">
                      <strong>{r.title}</strong>
                      <small>{r.sub}</small>
                    </span>
                    {r.pts && <span className={`pts-pill ${r.done ? 'earned' : ''}`} title="Points for the HOH Lead">{r.pts}</span>}
                    <span className="sr-only">{r.done ? 'Done' : 'To do'}</span>
                    <Icon name="chevron" size={18} />
                  </Link>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </section>}
      {away.length > 0 && (
        <button type="button" className="link-btn small other-shifts" onClick={() => setAllShifts(true)}>Show the {away.join(' and ')} shift too</button>
      )}

      {(anyShift.length > 0 || anyJobs.total > 0) && (
        <div className="any-shift">
          <span className="eyebrow">Any shift</span>
          {anyJobs.total > 0 && (
            <Link to="/cleaning?shift=all" className={`any-chip ${anyJobs.left === 0 ? 'done' : ''}`}>
              <Icon name={anyJobs.left === 0 ? 'done' : 'broom'} size={14} /> Cleaning <b>{anyJobs.done}/{anyJobs.total}</b>
            </Link>
          )}
          {anyShift.map((p) => (
            <Link key={p.template.id} to={listPath(p.template)} className={`any-chip ${p.done === p.total ? 'done' : ''}`}>
              <Icon name={p.done === p.total ? 'done' : 'check'} size={14} /> {p.template.name} <b>{p.done}/{p.total}</b>
            </Link>
          ))}
        </div>
      )}

      {sectionOn('issues') ? (
        <div className="dash-grid">
          <RequestsCard open={requests} />
          <div className="stack">
            {sectionOn('focus') && <FocusCard />}
            {sectionOn('focus') && <ShoutoutCard />}
          </div>
        </div>
      ) : sectionOn('focus') ? (
        <div className="home-top">
          <FocusCard />
          <ShoutoutCard />
        </div>
      ) : null}

      {on.points && <LeaderboardCard compact />}

      {!isKitchen && myLeadId && (
        <div className="dash-grid">
          {canViewScores && <MyScoreCard leadId={myLeadId} showPoints={on.points} />}
          <NotesForYou leadId={myLeadId} />
        </div>
      )}
    </>
  );
}

function RequestsCard({ open }: { open: KitchenRequest[] }) {
  const broken = open.filter((r) => r.kind === 'broken').length;
  const needed = open.length - broken;
  return (
    <section className="card sec-notes notes-panel">
      <div className="card-head">
        <h2><span className="dot dot-danger" />Equipment &amp; supplies</h2>
        <Link to="/notes" className="link-more">See all <Icon name="chevron" size={16} /></Link>
      </div>
      {open.length === 0 ? (
        <div className="all-clear"><Icon name="done" size={18} /> Nothing broken or needed right now</div>
      ) : (
        <>
          <p className="muted small">{broken ? `${broken} broken` : ''}{broken && needed ? ' · ' : ''}{needed ? `${needed} needed` : ''}</p>
          <div className="request-list">
            {open.slice(0, 3).map((r) => <RequestCard key={r.id} request={r} compact />)}
            {open.length > 3 && <Link to="/notes" className="link-more">+{open.length - 3} more</Link>}
          </div>
        </>
      )}
      <div className="row-gap wrap">
        <Link to="/notes?new=broken" className="btn btn-ghost grow"><Icon name="wrench" size={18} /> Something’s broken</Link>
        <Link to="/notes?new=need" className="btn btn-ghost grow"><Icon name="box" size={18} /> We need something</Link>
      </div>
    </section>
  );
}

/** Coaching notes a director chose to share with this lead. */
function NotesForYou({ leadId }: { leadId: string }) {
  const { notes } = useCoachingNotes(leadId);
  const recent = notes.filter((n) => n.shared_with_lead && Date.now() - new Date(n.created_at).getTime() < 30 * 864e5).slice(0, 3);
  if (recent.length === 0) return null;
  return (
    <section className="card sec-scores">
      <div className="card-head"><h2><span className="dot" />Notes for you</h2></div>
      <div className="coach-list">{recent.map((n) => <CoachNoteCard key={n.id} note={n} compact />)}</div>
    </section>
  );
}

/** A lead's own score, for HOH Leads allowed to see scores. */
function MyScoreCard({ leadId, showPoints }: { leadId: string; showPoints: boolean }) {
  const { today, shift, settings } = useApp();
  const { records, shifts, loading } = useScores();
  const { byLead } = useLeadPoints(addDays(today, -29), today);
  const myPoints = addUp(byLead.get(leadId) ?? [], withDefaults(settings.point_values));
  if (loading) return null;
  const s = statsFor(leadId, records, shifts, '30d', today, { date: today, shift });
  const streak = streakFor(leadId, records);
  const latest = records.filter((r) => r.lead_id === leadId).sort((a, b) => b.rated_at.localeCompare(a.rated_at))[0];
  return (
    <Link to={`/scores/${leadId}`} className="card my-score sec-scores">
      <span className="eyebrow">Your lead score · last 30 days</span>
      <span className="my-score-row">
        <span className="stat-value">{fmtAvg(s.avg)}<small>/ 5</small></span>
        <span className="muted small">{s.count} rating{s.count === 1 ? '' : 's'}</span>
        {showPoints && <span className="points-total">{myPoints.total.toLocaleString()} <small>pts</small></span>}
        {streak >= 3 && <span className="streak"><Icon name="flame" size={12} /> {streak} in a row at 4+</span>}
      </span>
      {latest && (
        <span className="my-score-latest">
          <Stars value={latest.rating} size="sm" /> {latest.shift} shift, {formatDay(latest.shift_date)}{latest.comment ? ` · “${latest.comment}”` : ''}
        </span>
      )}
    </Link>
  );
}

/* ================================================================== */
/* Managing: directors and admins                                      */
/* ================================================================== */
interface Attention {
  key: string;
  /** The single things behind this line; clearing it clears these. */
  ids: string[];
  level: 'danger' | 'warn';
  icon: IconName;
  title: string;
  sub?: string;
  to: string;
}

function Overview({ onShiftView }: { onShiftView: () => void }) {
  const { today, closedToday, shift, shiftNames, settings, leads, isAdmin, offForTeam } = useApp();
  const scores = useScores();
  const { entryFor } = useSchedule(addDays(today, -7), addDays(today, 6));
  const { open: requests } = useKitchenRequests();
  const { notes: coaching } = useCoachingNotes();
  const { items: cleaning } = useCleaning(today);
  const { byKey, ratingFor } = useHandoffs(today);
  const boil = useBoilOuts();
  const { progress } = useChecklists(today);
  const waiting = usePendingPeople(isAdmin && settings.signup_role === 'pending');
  const { cleared, clear, restore } = useAttentionCleared();
  const [showCleared, setShowCleared] = useState(false);
  const leadName = (id?: string | null) => leads.find((l) => l.id === id)?.name ?? null;
  const shiftIndex = shiftNames.indexOf(shift);
  const prev = previousShift(today, shift, shiftNames, settings.closed_days);

  /* ---- what needs attention ---- */
  // Everything on the list is a set of single things (a post, a shift, a cleaning task); clearing remembers those, so a new one still shows.
  const items: Attention[] = [];
  const hidden: string[] = [];
  const fresh = <T,>(key: string, list: T[], idOf: (x: T) => string): { list: T[]; ids: string[] } => {
    const id = (x: T) => `${key}:${idOf(x)}`;
    hidden.push(...list.map(id).filter((i) => cleared?.has(i)));
    const left = showCleared ? list : list.filter((x) => !cleared?.has(id(x)));
    return { list: left, ids: left.map(id) };
  };
  const people = fresh('pending', waiting, (x) => x);
  const pending = people.list.length;
  if (pending > 0) {
    items.push({ ids: people.ids, key: 'pending', level: 'warn', icon: 'user', title: `${pending} ${pending === 1 ? 'person is' : 'people are'} waiting for a role`, sub: 'Give them a role in Setup → Team accounts', to: '/setup?tab=team' });
  }
  const open: { id: string; name: string }[] = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i);
    shiftNames.forEach((s, j) => {
      if (d === today && j < shiftIndex) return;
      if (isClosed(d, settings.closed_days)) return;
      if (!entryFor(d, s)) open.push({ id: `${d}|${s}`, name: `${d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : formatDay(d).split(',')[0]} ${s}` });
    });
  }
  const unled = fresh('sched', offForTeam('schedule') ? [] : open, (x) => x.id);
  const missing = unled.list.map((x) => x.name);
  if (missing.length) {
    items.push({ ids: unled.ids, key: 'sched', level: missing[0].startsWith('Today') ? 'danger' : 'warn', icon: 'calendar', title: `${missing.length} shift${missing.length === 1 ? '' : 's'} this week with no HOH Lead`, sub: missing.slice(0, 4).join(', ') + (missing.length > 4 ? '…' : ''), to: '/schedule' });
  }
  const { list: broken, ids: brokenIds } = fresh('broken', requests.filter((r) => r.kind === 'broken'), (r) => r.id);
  const { list: needed, ids: neededIds } = fresh('needed', requests.filter((r) => r.kind === 'need'), (r) => r.id);
  if (broken.length) {
    const oldest = broken[broken.length - 1];
    items.push({ ids: brokenIds, key: 'broken', level: 'danger', icon: 'wrench', title: `${broken.length} thing${broken.length === 1 ? '' : 's'} broken`, sub: broken.slice(0, 3).map((r) => r.title).join(' · ') + ` · oldest ${timeAgo(oldest.created_at)}`, to: '/notes' });
  }
  if (needed.length) {
    items.push({ ids: neededIds, key: 'needed', level: 'warn', icon: 'box', title: `${needed.length} supply request${needed.length === 1 ? '' : 's'}`, sub: needed.slice(0, 3).map((r) => r.title).join(' · '), to: '/notes' });
  }
  // Boil outs: another one than planned (or none), and days nobody answered, over the last week.
  if (boil.fryers.length && !offForTeam('boilout')) {
    const week = Array.from({ length: 7 }, (_, i) => addDays(today, -i)).filter((d) => !isClosed(d, settings.closed_days));
    const swaps = fresh('boil', boil.logs.filter((l) => isAnswer(l) && week.includes(l.work_date) && l.assigned_name && l.assigned_name !== l.fryer_name), (l) => l.id);
    if (swaps.list.length) items.push({ ids: swaps.ids, key: 'boil', level: 'warn', icon: 'flame', title: `${swaps.list.length} boil out${swaps.list.length === 1 ? '' : 's'} not done as planned`, sub: swaps.list.slice(0, 2).map((l) => `${formatDay(l.work_date).split(',')[0]}: ${boilLine(l)}`).join(' · '), to: '/boil-outs' });
    const since = boil.logs.length ? boil.logs[boil.logs.length - 1].work_date : today; // only once the team has started using it
    const isFry = (l: BoilOut) => l.for_fry || boil.fryers.some((f) => f.id === l.fryer_id && f.kind === 'fry');
    const chicken = boil.fryers.some((f) => f.kind === 'chicken');
    const none = fresh('boilmiss', week.filter((d) => chicken && d < today && d > since && !boil.logs.some((l) => l.work_date === d && !isFry(l))), (d) => d);
    if (none.list.length) items.push({ ids: none.ids, key: 'boilmiss', level: 'warn', icon: 'flame', title: `${none.list.length} day${none.list.length === 1 ? '' : 's'} with no boil out this week`, sub: none.list.map((d) => formatDay(d).split(',')[0]).join(', '), to: '/boil-outs' });
    // A fry Henny only counts as missed on a fry day it was already on the list for.
    const fry = fresh('frymiss', week.filter((d) => d < today && settings.boil_outs.fry_days.includes(dayOf(d)) && boil.fryers.some((f) => f.kind === 'fry' && !f.out_of_service && localDate(new Date(f.created_at)) < d) && !boil.logs.some((l) => l.work_date === d && isFry(l))), (d) => d);
    if (fry.list.length) items.push({ ids: fry.ids, key: 'frymiss', level: 'warn', icon: 'flame', title: 'No fry Henny was boiled out', sub: `${fry.list.map(formatDay).join(', ')}. It’s first in line on the next fry Henny day`, to: '/boil-outs' });
  }
  const { list: overdueJobs, ids: overdueIds } = fresh('cleaning', offForTeam('cleaning') && offForTeam('closing') ? [] : cleaning.filter((i) => i.status === 'overdue'), (i) => `${i.task.id}|${i.dueOn}`);
  if (overdueJobs.length) {
    items.push({ ids: overdueIds, key: 'cleaning', level: 'warn', icon: 'broom', title: `${overdueJobs.length} cleaning task${overdueJobs.length === 1 ? '' : 's'} overdue`, sub: overdueJobs.slice(0, 3).map((i) => i.task.name).join(' · '), to: offForTeam('cleaning') ? '/closing?part=cleaning' : '/cleaning?shift=all' });
  }
  const { list: followUps, ids: followIds } = fresh('follow', coaching.filter((n) => followUpDue(n, today)), (n) => n.id);
  if (followUps.length) {
    items.push({ ids: followIds, key: 'follow', level: 'warn', icon: 'edit', title: `${followUps.length} coaching follow-up${followUps.length === 1 ? '' : 's'} due`, sub: [...new Set(followUps.map((n) => n.subject_name))].join(', '), to: '/coaching' });
  }
  const unsent: string[] = [];
  const unrated: string[] = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, -i);
    if (isClosed(d, settings.closed_days)) continue;
    shiftNames.forEach((s, j) => {
      if (d === today && j >= shiftIndex) return; // still running or not started
      const h = byKey.get(`${d}|${s}`);
      if (!h && !entryFor(d, s)) return; // nobody ran this shift in the app
      if (!h?.submitted_at) unsent.push(`${d}|${s}`);
      if (!h?.rated_at && !(d === prev.date && s === prev.shift)) unrated.push(`${d}|${s}`);
    });
  }
  // Only count handoffs once the team is using them (not while Shift Handoff is off for the team).
  const { list: sentLate, ids: unsentIds } = fresh('handoffs', offForTeam('handoff') ? [] : unsent, (x) => x);
  const { list: rateLate, ids: unratedIds } = fresh('rated', offForTeam('handoff') ? [] : unrated, (x) => x);
  const notSubmitted = sentLate.length;
  const notRated = rateLate.length;
  if (notSubmitted) items.push({ ids: unsentIds, key: 'handoffs', level: 'warn', icon: 'camera', title: `${notSubmitted} handoff${notSubmitted === 1 ? '' : 's'} not submitted in the last 7 days`, sub: 'No pictures or notes were left for the next shift', to: '/handoff' });
  if (notRated) items.push({ ids: unratedIds, key: 'rated', level: 'warn', icon: 'star', title: `${notRated} shift${notRated === 1 ? '' : 's'} not rated in the last 7 days`, sub: 'The next shift didn’t rate how the kitchen was left', to: '/handoff' });
  for (const l of scores.leads) {
    const s = statsFor(l.id, scores.records, scores.shifts, '30d', today, { date: today, shift });
    // Cleared until that lead gets another rating.
    const newest = scores.records.reduce((m, r) => (r.lead_id === l.id && r.rated_at > m ? r.rated_at : m), '');
    const low = fresh('low', s.avg !== null && s.avg < 3 && s.count >= 3 ? [l.id] : [], (x) => `${x}|${newest}`);
    if (low.list.length && s.avg !== null) {
      items.push({ ids: low.ids, key: `low-${l.id}`, level: 'danger', icon: 'alert', title: `${l.name} is averaging ${s.avg.toFixed(1)} stars`, sub: `${s.count} ratings in the last 30 days`, to: `/scores/${l.id}` });
    }
  }
  items.sort((a, b) => Number(b.level === 'danger') - Number(a.level === 'danger'));

  /* ---- today, shift by shift ---- */
  const todayRows = shiftNames.map((s, j) => {
    const h = byKey.get(`${today}|${s}`);
    const lead = h?.lead_name ?? leadName(entryFor(today, s)?.lead_id);
    const lists = progress.filter((p) => (p.template.shift === s || p.template.shift === 'Any') && p.total > 0 && p.template.frequency === 'daily');
    const d = lists.reduce((n, p) => n + p.done, 0);
    const t = lists.reduce((n, p) => n + p.total, 0);
    const r = ratingFor(h);
    const start = settings.shifts.find((x) => x.name === s)?.start;
    let state: ReactNode;
    if (j > shiftIndex) state = <span className="muted">Starts {start ? formatClock(start) : 'later'}</span>;
    else if (j === shiftIndex) state = <><span className="pill pill-accent">Now</span> <span className="muted">Checklists {d}/{t} · {h?.submitted_at ? 'handoff submitted' : 'handoff not yet'}</span></>;
    else state = <span className="muted">{h?.submitted_at ? 'Handoff submitted' : 'No handoff'} · {r ? <>rated {Number(r.score ?? r.rating).toFixed(1)}</> : h?.rated_at ? 'rated' : 'not rated yet'}</span>;
    return { s, lead, state };
  });

  return (
    <>
      <ScoreboardBody {...scores} />

      <div className="dash-grid">
        <section className="card attention-card">
          <div className="card-head">
            <h2><span className="dot dot-danger" />Needs attention</h2>
            {items.length > 0 && <span className="todo-count">{items.length}</span>}
            {items.length > 1 && !showCleared && <button type="button" className="link-btn small attn-all" onClick={() => clear(items.flatMap((a) => a.ids))}>Clear all</button>}
          </div>
          {cleared === null ? <div className="spinner" /> : items.length === 0 ? (
            <div className="all-clear big"><Icon name="done" size={20} /> {hidden.length ? 'All cleared. Anything new shows up here.' : 'All clear. Nothing needs you right now.'}</div>
          ) : (
            <ul className="todo-list">
              {items.map((a) => (
                <li key={a.key} className="attn-item">
                  <Link to={a.to} className={`todo-row attn-${a.level}`}>
                    <span className="todo-icon" aria-hidden="true"><Icon name={a.icon} size={18} /></span>
                    <span className="todo-text">
                      <strong>{a.title}</strong>
                      {a.sub && <small>{a.sub}</small>}
                    </span>
                    <Icon name="chevron" size={18} />
                  </Link>
                  {!a.ids.every((i) => cleared.has(i)) ? (
                    <button type="button" className="icon-btn attn-clear" onClick={() => clear(a.ids)} aria-label={`Clear: ${a.title}`} title="Clear from my list"><Icon name="x" size={18} /></button>
                  ) : (
                    <button type="button" className="link-btn small" onClick={() => restore(a.ids)}>Put back</button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {hidden.length > 0 && <button type="button" className="link-btn small attn-hidden" onClick={() => setShowCleared(!showCleared)}>{showCleared ? 'Hide what I cleared' : 'Show what I cleared'}</button>}
        </section>

        <section className="card today-card sec-schedule">
          <div className="card-head">
            <h2><span className="dot" />Today{closedToday ? '' : ` · ${formatDay(today)}`}</h2>
            <Link to="/schedule" className="link-more">Schedule <Icon name="chevron" size={16} /></Link>
          </div>
          {closedToday ? <p className="muted">The store is closed today. Back open {formatDay(openDay(today, 1, settings.closed_days))}.</p> : <><ul className="today-shifts">
            {todayRows.map((r) => (
              <li key={r.s} className={`tone-${shiftTone(shiftNames, r.s)}`}>
                <span className="today-shift-name"><i className="shift-dot" aria-hidden="true" />{r.s}</span>
                <span className="today-shift-body">
                  <strong>{r.lead ?? 'No HOH Lead'}</strong>
                  <small>{r.state}</small>
                </span>
              </li>
            ))}
          </ul>
          <button className="btn btn-ghost btn-block" onClick={onShiftView}><Icon name="clock" size={18} /> See today’s shift requirements</button></>}
        </section>
      </div>

      <LeadOfMonthBanner />

      <div className="home-top">
        <FocusCard />
        <ShoutoutCard />
      </div>
    </>
  );
}
