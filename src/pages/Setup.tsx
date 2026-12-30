import { PrintButton } from '../components/EditInPlace';
import type { PaperKind } from '../lib/paper';
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation, Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { supabase, errorMessage } from '../lib/supabase';
import { addDays, formatClock, formatDay, minutesOf } from '../lib/dates';
import type { PhotoPage, TaskPage, CleaningCrewMember, ClosingPage, ClosingPart, Position, PositionFile, PositionTask } from '../lib/types';
import {
  ROLE_LABELS,
  GUEST_ACCESS_LABELS,
  SIGNUP_ROLE_LABELS,
  type SignupRole,
  type GuestAccess,
  SCORES_VISIBILITY_LABELS,
  type ScoresVisibility,
  type NotifyKind,
  DEFAULT_SETTINGS,
  type AppSettings,
  type ChecklistItem,
  type ChecklistTemplate,
  type CleaningTask,
  type DayPart,
  type LeadExpectations,
  type HohLead,
  type BoilOutSettings,
  type Fryer,
  type Profile,
  type Role,
  type WasteItem,
} from '../lib/types';
import { closingLeadLists, closingLists } from '../lib/closing';
import { KINDS, boilShift, countFrom, dayCount, everyWeeks, fryDates, fryDays, hennyName, nextSetDay, useBoilOuts } from '../lib/useBoilOuts';
import { firstOfNextMonth, monthSlots, monthlyDay, openMonth, openDay, orOpenDay, slotIn, taskDay } from '../lib/handoff';
import DragHandle, { moveRow } from '../components/DragHandle';
import TimePick from '../components/TimePick';
import { NotePreview } from '../components/NoteText';
import Icon, { type IconName } from '../components/Icon';
import BackLink from '../components/BackLink';
import { inStartOrder, positionStart, taskStart } from '../components/PositionStarts';
import GrowArea from '../components/GrowArea';
import DayPicker from '../components/DayPicker';
import { WEEK, WEEKDAYS, dayOf, daysLabel, inWeekOrder, parseDays } from '../lib/days';
import { inTimeOrder, startOf, useChecklists } from '../lib/useChecklists';
import Modal from '../components/Modal';
import { useConfirm } from '../components/Confirm';
import TabletLink from '../components/TabletLink';
import { PhotoPicker, PhotoThumb } from '../components/Photo';
import { byPart, positionSummary, usePositions } from '../lib/usePositions';
import { accountAction } from '../lib/passkeys';
import { teamLink } from '../lib/guest';
import { removeFiles, uploadFile } from '../lib/files';
import { blockLabel, everyLabel, whenLabel } from '../lib/useCleaning';
import { POINT_LABELS, withDefaults } from '../lib/usePoints';
import { SECTIONS, sectionLabel, type SectionKey } from '../lib/sections';
import Fold from '../components/Fold';
import ChangeLog, { useNewChanges } from '../components/ChangeLog';
import { usePendingCount } from '../lib/usePendingCount';

type Tab = 'log' | 'boilouts' | 'tablet' | 'closingpositions' | 'closinglist' | 'store' | 'notifications' | 'sections' | 'testdata' | 'open' | 'team' | 'leads' | 'checklists' | 'expectations' | 'positions' | 'cleaning' | 'crew' | 'closing' | 'waste' | 'scores' | 'points';

/** Older links and bookmarks still open the right page. */
const OLD_TABS: Record<string, Tab> = { equipment: 'waste', alerts: 'notifications', people: 'team', sample: 'testdata' };

interface SetupPage {
  key: Tab;
  /** Says what the page is, in the owner's words. Other screens point here as "Setup → {label}". */
  label: string;
  /** One line: what you can change on it. */
  hint: string;
  icon: IconName;
  /** A short "how it's set right now" tag on the tile. */
  status?: { text: string; tone: 'ok' | 'warn' | 'plain' };
}

/**
 * Setup opens on a list of pages grouped by what an admin is trying to do; each page has one job and a Back link.
 * The page is kept in the address (?tab=…) so other screens can link straight to it.
 */
export default function Setup() {
  const { settings, leads, closers } = useApp();
  const [params] = useSearchParams();
  const raw = params.get('tab') ?? '';
  const pending = usePendingCount(settings.signup_role === 'pending');
  const changes = useNewChanges();
  const off = SECTIONS.filter((x) => (settings.hidden_sections ?? []).includes(x.key)).length;
  const testShown = settings.show_test_data !== false;
  const guest = settings.guest_access ?? 'off';

  const groups: { title: string; pages: SetupPage[] }[] = [
    {
      title: 'Your store',
      pages: [
        { key: 'tablet', label: 'HOH Kitchen Tablet (iPad link)', hint: 'The link and QR code that open the app on the kitchen iPad, and how to keep it there', icon: 'grid' },
        { key: 'store', label: 'Store name & shift times', hint: 'The name at the top of the app, when each shift starts, days closed, close-out time, time zone and the “Made by” tag', icon: 'clock' },
        {
          key: 'notifications', label: 'Phone notifications', hint: 'Which alerts go to phones: handoff reminder, broken or needed, shift rated', icon: 'bell',
          status: settings.notifications_enabled ? { text: 'On', tone: 'ok' } : { text: 'Off', tone: 'plain' },
        },
        {
          key: 'log', label: 'Change log', hint: 'Who changed what in the app, and when: lists added or deleted, start times, tasks, people and settings', icon: 'history',
          status: changes ? { text: `${changes >= 100 ? '99+' : changes} new`, tone: 'warn' } : undefined,
        },
      ],
    },
    {
      title: 'What the team sees',
      pages: [
        {
          key: 'sections', label: 'Sections on or off', hint: 'Hide parts of the app from the team while they learn it', icon: 'grid',
          status: off ? { text: `${off} off`, tone: 'warn' } : { text: 'All on', tone: 'ok' },
        },
        {
          key: 'testdata', label: 'Test data', hint: 'Show or hide the made-up “(test)” entries the app came with', icon: 'sparkle',
          status: testShown ? { text: 'Showing', tone: 'warn' } : { text: 'Hidden', tone: 'plain' },
        },
      ],
    },
    {
      title: 'People',
      pages: [
        {
          key: 'open', label: 'Open without signing in', hint: 'Let the team open the app from a link in another app, with no sign-in. Leaders can still sign in', icon: 'key',
          status: guest === 'off' ? { text: 'Off', tone: 'plain' } : guest === 'link' ? { text: 'Team link', tone: 'ok' } : { text: 'Anyone', tone: 'warn' },
        },
        {
          key: 'team', label: 'Team accounts', hint: 'Everyone’s role, who is an admin, what new accounts can do, sign-in codes and passwords', icon: 'users',
          status: pending ? { text: `${pending} waiting`, tone: 'warn' } : undefined,
        },
        {
          key: 'leads', label: 'HOH Leads', hint: 'The names on the schedule and the tablet, and which account belongs to each', icon: 'award',
          status: { text: `${leads.length} ${leads.length === 1 ? 'name' : 'names'}`, tone: 'plain' },
        },
      ],
    },
    {
      title: 'Daily work',
      pages: [
        { key: 'checklists', label: 'Checklists', hint: 'The HOH Lead’s AM and PM lists: tasks, subtasks, start times, how-to notes, photo tasks', icon: 'check' },
        { key: 'positions', label: 'Position checklists', hint: 'A to-do list for each position, by part of the day, when it starts, and its photo', icon: 'file' },
        { key: 'cleaning', label: 'Cleaning tasks', hint: 'Each day’s cleaning, which day of the month each monthly task is on, and how many photos each one needs', icon: 'broom' },
        { key: 'boilouts', label: 'Boil outs', hint: 'Your chicken and fry Hennies, the day each one is on, which ones go on set days like every other Saturday, and the reasons to pick from', icon: 'flame' },
        { key: 'waste', label: 'Waste Log', hint: 'Items, reasons and units to pick from, and the night waste photo', icon: 'trash' },
      ],
    },
    {
      title: 'Closing',
      pages: [
        {
          key: 'crew', label: 'Closing leads', hint: 'The people you picked to close, their nights, their hours, each night’s cleaning, and pictures', icon: 'users',
          status: closers.length ? { text: `${closers.length} ${closers.length === 1 ? 'person' : 'people'}`, tone: 'ok' } : { text: 'Nobody yet', tone: 'warn' },
        },
        {
          key: 'expectations', label: 'Closing expectations', hint: 'What every closing lead reads and acknowledges', icon: 'megaphone',
          status: settings.lead_expectations.show ? { text: 'On', tone: 'ok' } : { text: 'Not shown yet', tone: 'warn' },
        },
        { key: 'closinglist', label: 'Closing Lead checklist', hint: 'The tasks the closing lead checks off each night: add, change, subtasks, start times, notes and photos', icon: 'check' },
        { key: 'closingpositions', label: 'Closing position checklists', hint: 'What each position does to close: a to-do list and its photo', icon: 'file' },
        { key: 'closing', label: 'Closing Lead page', hint: 'The one page with everything for the close: its name, and what shows on it besides the checklist and the cleaning', icon: 'moon' },
      ],
    },
    {
      title: 'Scores & points',
      pages: [
        { key: 'scores', label: 'Shift Handoff & ratings', hint: 'What a shift rates when it comes in, how many closing pictures the HOH Lead takes, and who can see scores', icon: 'star' },
        { key: 'points', label: 'Points', hint: 'How many points a HOH Lead earns for each thing their shift gets done', icon: 'trophy' },
      ],
    },
  ];
  const pages = groups.flatMap((g) => g.pages);
  const page = pages.find((x) => x.key === (OLD_TABS[raw] ?? raw)) ?? null;

  // Each page starts at its top, like a separate screen.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page?.key]);

  if (!page) {
    return (
      <div className="page sec-setup">
        <div className="page-title">
          <span className="page-icon"><Icon name="gear" size={22} /></span>
          <h1>Setup</h1>
        </div>
        <p className="muted lede">Only admins see Setup. Everything here changes the app for the whole store right away. No code needed.</p>
        <div className="setup-index">
          {groups.map((g) => (
            <section key={g.title} className="stack-sm">
              <h2 className="section-title">{g.title}</h2>
              <div className="more-list">
                {g.pages.map((x) => (
                  <Link key={x.key} to={`/setup?tab=${x.key}`} className="more-item setup-tile">
                    <span className="kpi-icon"><Icon name={x.icon} size={20} /></span>
                    <span className="grow">
                      <strong>
                        {x.label}
                        {x.status && <span className={`pill ${x.status.tone === 'ok' ? 'pill-ok' : x.status.tone === 'warn' ? 'pill-warn' : ''}`}>{x.status.text}</span>}
                      </strong>
                      <small className="muted">{x.hint}</small>
                    </span>
                    <Icon name="chevron" />
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="page sec-setup">
      <BackLink to="/setup" name="Setup" />
      <div className="page-title">
        <span className="page-icon"><Icon name={page.icon} size={22} /></span>
        <h1>{page.label}</h1>
      </div>
      {page.key === 'log' && <ChangeLog />}
      {page.key === 'boilouts' && <BoilOutsEditor />}
      {page.key === 'tablet' && <TabletLink />}
      {page.key === 'store' && <StoreEditor />}
      {page.key === 'notifications' && <NotificationsEditor />}
      {page.key === 'sections' && <SectionsEditor />}
      {page.key === 'testdata' && <TestDataEditor />}
      {page.key === 'open' && <OpenAccessEditor />}
      {page.key === 'team' && <TeamEditor />}
      {page.key === 'leads' && <LeadsEditor />}
      {page.key === 'checklists' && <ChecklistsEditor />}
      {page.key === 'closinglist' && <ClosingListEditor />}
      {page.key === 'positions' && <PositionsEditor key="day" closing={false} />}
      {page.key === 'closingpositions' && <PositionsEditor key="closing" closing />}
      {page.key === 'cleaning' && <CleaningEditor />}
      {page.key === 'crew' && <CrewEditor />}
      {page.key === 'expectations' && <ExpectationsEditor />}
      {page.key === 'closing' && <ClosingEditor />}
      {page.key === 'waste' && (
        <div className="stack">
          <WasteNoteSetting />
          <WastePhotoSetting />
          <WasteItemPhotoSetting />
          <WasteBackEndSetting />
          <WasteItemsEditor />
          <WasteOptions />
        </div>
      )}
      {page.key === 'scores' && <RatingsSettings />}
      {page.key === 'points' && <PointsEditor />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
function useTable<T>(table: string, filter?: { column: string; value: string }) {
  const { toast } = useApp();
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const col = filter?.column;
  const val = filter?.value;

  const load = useCallback(async () => {
    let q = supabase.from(table).select('*');
    if (col && val) q = q.eq(col, val);
    const { data, error } = await q.order('sort_order').order('created_at');
    if (error) toast(errorMessage(error), 'error');
    setRows((data as T[]) ?? []);
    setLoading(false);
  }, [table, col, val, toast]);

  useEffect(() => {
    load();
  }, [load]);

  async function run(p: PromiseLike<{ error: unknown }>, ok?: string) {
    const { error } = await p;
    if (error) {
      toast(errorMessage(error), 'error');
      return false;
    }
    if (ok) toast(ok);
    await load();
    return true;
  }

  /** Move a row to another place in the list. */
  const move = (from: number, to: number) => run(saveOrder(table, moveRow(rows as unknown as { id: string; sort_order: number }[], from, to)));

  return { rows, loading, load, run, move };
}

function nextOrder(rows: { sort_order: number }[]) {
  return rows.reduce((m, r) => Math.max(m, r.sort_order), 0) + 1;
}

/** A name or task you change right where it is. It grows to show all of it; Enter (or tapping away) saves. */
/** Like InlineText, for something that may be left empty. */
function OptionalText({ value, onSave, label, placeholder, className = 'inline-input' }: { value: string; onSave: (v: string) => void; label: string; placeholder?: string; className?: string }) {
  return <InlineText optional value={value} onSave={onSave} label={label} placeholder={placeholder} className={className} />;
}

function InlineText({ value, onSave, label, placeholder, optional, className = 'inline-input' }: { value: string; onSave: (v: string) => void; label: string; placeholder?: string; optional?: boolean; className?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <GrowArea
      rows={1}
      className={className}
      aria-label={label}
      placeholder={placeholder}
      enterKeyHint="done"
      value={v}
      onChange={(e) => setV(e.target.value.replace(/\s*\n\s*/g, ' '))}
      onBlur={() => {
        const t = v.trim();
        if (!t && !optional) setV(value);
        else if (t !== value) onSave(t);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
        e.preventDefault();
        e.currentTarget.blur();
      }}
    />
  );
}

function ActiveToggle({ active, onChange }: { active: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={`toggle ${active ? 'toggle-on' : ''}`} title={active ? 'Shown in the app' : 'Hidden from the app'}>
      <input type="checkbox" checked={active} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-track" aria-hidden="true"><span /></span>
      <span>{active ? 'Shown' : 'Hidden'}</span>
    </label>
  );
}

/** Save the order a list was dragged into: only the rows whose place changed. */
async function saveOrder(table: string, list: { id: string; sort_order: number }[], from = 1) {
  const results = await Promise.all(list.map((r, i) => (r.sort_order === from + i ? { error: null } : supabase.from(table).update({ sort_order: from + i }).eq('id', r.id))));
  return { error: results.find((r) => r.error)?.error ?? null };
}

function AddRow({ placeholder, onAdd, children }: { placeholder: string; onAdd: (name: string) => Promise<boolean>; children?: ReactNode }) {
  const [name, setName] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    if (await onAdd(name.trim())) setName('');
  }
  return (
    <form className="add-row" onSubmit={submit}>
      <input placeholder={placeholder} value={name} onChange={(e) => setName(e.target.value)} aria-label={placeholder} />
      {children}
      <button className="btn btn-primary" disabled={!name.trim()}>
        <Icon name="plus" size={18} /> Add
      </button>
    </form>
  );
}

function SectionIntro({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="section-intro">
      <h2>{title}</h2>
      <p className="muted small">{children}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Store settings                                                      */
/* ------------------------------------------------------------------ */
function useSaveSettings() {
  const { toast } = useApp();
  return async (patch: Partial<AppSettings>, ok = 'Saved') => {
    const { error } = await supabase.from('app_settings').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', 1);
    if (error) {
      toast(errorMessage(error), 'error');
      return false;
    }
    toast(ok);
    return true;
  };
}

function StoreEditor() {
  const { settings } = useApp();
  const save = useSaveSettings();
  return (
    <div className="setup-grid">
      <section className="card">
        <SectionIntro title="Store name">Shown under the app name at the top of every screen.</SectionIntro>
        <InlineText className="big-input" label="Store name" value={settings.store_name} onSave={(store_name) => save({ store_name }, 'Store name saved')} />
      </section>

      <section className="card">
        <SectionIntro title="Made by">The small “Made by” tag at the bottom of every page. Leave it empty to take the tag off.</SectionIntro>
        <OptionalText className="big-input" label="Made by" value={settings.made_by} placeholder="Your name" onSave={(made_by) => save({ made_by: made_by.slice(0, 80) }, made_by ? 'The tag is at the bottom of every page' : 'The tag is off')} />
      </section>

      <ShiftsEditor />
      <ClosedDaysEditor />

      <TimeZoneEditor />
    </div>
  );
}

const TIMEZONES = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu'];

function TimeZoneEditor() {
  const { settings } = useApp();
  const save = useSaveSettings();
  const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const zones = [...new Set([...TIMEZONES, device, settings.timezone])].filter(Boolean);
  return (
    <section className="card">
      <SectionIntro title="Store time zone">
        The clock the store runs on. Phone notifications use it to know when a shift has ended, so the handoff reminder goes out at the right time.
      </SectionIntro>
      <label className="field">
        <span>Time zone</span>
        <select value={settings.timezone} onChange={(e) => save({ timezone: e.target.value }, 'Time zone saved')}>
          {zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}{z === device ? ' (this device)' : ''}</option>)}
        </select>
      </label>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Sections: turn parts of the app off for the team                    */
/* ------------------------------------------------------------------ */
function SectionsEditor() {
  const { settings, toast } = useApp();
  const hidden = new Set(settings.hidden_sections ?? []);
  const offCount = SECTIONS.filter((s) => hidden.has(s.key)).length;

  async function write(next: SectionKey[]) {
    const { error } = await supabase.from('app_settings').update({ hidden_sections: next, updated_at: new Date().toISOString() }).eq('id', 1);
    if (error) toast(errorMessage(error), 'error');
    return !error;
  }
  async function turn(key: SectionKey, on: boolean) {
    const before = settings.hidden_sections ?? [];
    const next = on ? before.filter((k) => k !== key) : [...before.filter((k) => k !== key), key];
    if (await write(next)) {
      toast(`${sectionLabel(key)} is ${on ? 'on for everyone' : 'off for the team'}`, 'ok', {
        undo: async () => {
          if (await write(before)) toast('Changed back');
        },
      });
    }
  }

  return (
    <section className="card">
      <SectionIntro title="Turn a section on or off">
        Turn a part of the app off to keep things simple while the team learns it. It disappears for HOH Leads, team members and the store
        tablet: from the menu, the phone tabs and Home. Directors and admins still see it, marked “Off”, so you can set it up first. Nothing is
        deleted, and you can turn it back on any time.
      </SectionIntro>
      <ul className="notify-kinds section-switches">
        {SECTIONS.map((sec) => {
          const on = !hidden.has(sec.key);
          return (
            <li key={sec.key}>
              <label className={`toggle ${on ? 'toggle-on' : ''}`}>
                <input type="checkbox" checked={on} onChange={(e) => turn(sec.key, e.target.checked)} />
                <span className="toggle-track" aria-hidden="true"><span /></span>
                <span>
                  <strong>{sec.label}{!on && <span className="off-tag">Off for the team</span>}</strong>
                  <small>{sec.hint}</small>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <p className="muted small">
        {offCount ? `${offCount} of ${SECTIONS.length} sections are off for the team.` : 'Everything is on for everyone.'} To see the app
        exactly as the team will, use <Link to="/account">Account → View the app as…</Link>
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Test data: show or hide the made-up "(test)" entries                */
/* ------------------------------------------------------------------ */
const TEST_DATA_KINDS: [string, string, string][] = [
  ['checklist_checks', 'checklist task checked off', 'checklist tasks checked off'],
  ['cleaning_logs', 'cleaning task marked done', 'cleaning tasks marked done'],
  ['shift_handoffs', 'shift handoff', 'shift handoffs'],
  ['shift_ratings', 'shift rating', 'shift ratings'],
  ['waste_entries', 'waste entry', 'waste entries'],
  ['kitchen_requests', 'broken or needed post', 'broken or needed posts'],
  ['coaching_notes', 'coaching note', 'coaching notes'],
];

function TestDataEditor() {
  const { settings, toast } = useApp();
  const on = settings.show_test_data !== false;
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    supabase.rpc('sample_data_counts').then(({ data }) => setCounts((data as Record<string, number> | null) ?? null));
  }, []);
  const kinds = TEST_DATA_KINDS.map(([k, one, many]) => ({ k, n: counts?.[k] ?? 0, one, many })).filter((x) => x.n > 0);
  const total = kinds.reduce((sum, x) => sum + x.n, 0);

  async function write(show: boolean) {
    const { error } = await supabase.from('app_settings').update({ show_test_data: show, updated_at: new Date().toISOString() }).eq('id', 1);
    if (error) toast(errorMessage(error), 'error');
    return !error;
  }
  async function turn(show: boolean) {
    if (!(await write(show))) return;
    toast(show ? 'Test data is showing again' : 'Test data is hidden for everyone', 'ok', {
      undo: async () => {
        if (await write(!show)) toast('Changed back');
      },
    });
  }

  return (
    <section className="card setup-single">
      <SectionIntro title="Show the test data">
        The app came with made-up entries so you could see how it looks in a busy kitchen. They carry names ending in “(test)”. Turn this
        off to hide them from everyone, on every screen and in every count, so only real work shows. Nothing is deleted: turn it back on
        and they all come back.
      </SectionIntro>
      <label className={`toggle ${on ? 'toggle-on' : ''}`}>
        <input type="checkbox" checked={on} onChange={(e) => turn(e.target.checked)} />
        <span className="toggle-track" aria-hidden="true"><span /></span>
        <span>{on ? 'Showing the test data' : 'Test data is hidden'}</span>
      </label>
      {counts && (
        <div className="test-data-list">
          {total === 0 ? (
            <p className="muted small">There is no test data in the app, so this switch changes nothing.</p>
          ) : (
            <>
              <p className="small"><strong>{on ? 'Turning it off hides' : 'Hidden right now'}:</strong></p>
              <ul>
                {kinds.map((x) => <li key={x.k}><strong>{x.n.toLocaleString()}</strong> {x.n === 1 ? x.one : x.many}</li>)}
              </ul>
            </>
          )}
        </div>
      )}
      <p className="muted small">
        Anything logged from now on is real and always shows. Practice sign-ins (accounts with “Test” in the name) are accounts, not entries,
        so they stay listed in <Link to="/setup?tab=team">Setup → Team accounts</Link> until you delete them there.
        {!on && ' With the test data hidden, cleaning tasks that only test people had done go back to “due”.'}
      </p>
    </section>
  );
}

function PointInput({ value, onSave, label, unit = 'pts', max = 100 }: { value: number; onSave: (n: number) => void; label: string; unit?: string; max?: number }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  return (
    <span className="point-input">
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        value={v}
        aria-label={label}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => {
          const n = Math.round(Number(v));
          if (!Number.isFinite(n) || n < 0 || n > max) setV(String(value));
          else if (n !== value) onSave(n);
        }}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      {unit}
    </span>
  );
}

function PointsEditor() {
  const { settings } = useApp();
  const save = useSaveSettings();
  const v = withDefaults(settings.point_values);
  const keys = Object.keys(POINT_LABELS) as (keyof typeof POINT_LABELS)[];
  return (
    <section className="card setup-single">
      <SectionIntro title="What each thing is worth">
        Every shift earns points for its HOH Lead, and they add up on HOH Lead Scores. Set what each thing is worth (0 turns it off). Changing a number recounts every shift.
      </SectionIntro>
      <ul className="points-edit">
        {keys.map((k) => (
          <li key={k}>
            <span><strong>{POINT_LABELS[k].label}</strong><small>{POINT_LABELS[k].each}</small></span>
            <PointInput value={v[k]} label={`Points for ${POINT_LABELS[k].label}`} onSave={(n) => save({ point_values: { ...v, [k]: n } }, `${POINT_LABELS[k].label}: ${n} points`)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function WastePhotoSetting() {
  const { settings, shiftNames } = useApp();
  const save = useSaveSettings();
  const closing = shiftNames[shiftNames.length - 1] ?? 'PM';
  const on = settings.waste_photo_at_close;
  return (
    <section className="card">
      <SectionIntro title="One picture of all the waste at night">
        When this is on, the {closing} shift is asked for one picture of all the night’s waste laid out together, on the Waste Log and in its list on Home. The picture is shown next to what was logged, so the count can be checked.
      </SectionIntro>
      <label className={`toggle ${on ? 'toggle-on' : ''}`}>
        <input type="checkbox" checked={on} onChange={(e) => save({ waste_photo_at_close: e.target.checked }, e.target.checked ? `The ${closing} shift is asked for the picture` : 'The picture is no longer asked for')} />
        <span className="toggle-track" aria-hidden="true"><span /></span>
        <span>{on ? `Asked for on the ${closing} shift` : 'Not asked for'}</span>
      </label>
    </section>
  );
}

function WasteItemPhotoSetting() {
  const { settings, shiftNames } = useApp();
  const save = useSaveSettings();
  const closing = shiftNames[shiftNames.length - 1] ?? 'PM';
  const on = settings.waste_item_photo_at_close;
  return (
    <section className="card">
      <SectionIntro title="A photo with every item at night">
        When this is on, each item logged on the {closing} shift needs its own photo before it can be saved. This is separate from the one picture of all the waste together.
      </SectionIntro>
      <label className={`toggle ${on ? 'toggle-on' : ''}`}>
        <input type="checkbox" checked={on} onChange={(e) => save({ waste_item_photo_at_close: e.target.checked }, e.target.checked ? `Every item on the ${closing} shift needs a photo` : 'A photo with each item is now optional')} />
        <span className="toggle-track" aria-hidden="true"><span /></span>
        <span>{on ? `Needed on the ${closing} shift` : 'Optional'}</span>
      </label>
    </section>
  );
}

function WasteBackEndSetting() {
  const { settings } = useApp();
  const save = useSaveSettings();
  const on = settings.waste_ask_back_end;
  return (
    <section className="card">
      <SectionIntro title="Ask if it’s already entered on the back end">
        When this is on, the Waste Log asks “Already entered on the back end?” for every item. Each entry then shows whether it’s in, so nobody enters it twice, and it can be marked later.
      </SectionIntro>
      <label className={`toggle ${on ? 'toggle-on' : ''}`}>
        <input type="checkbox" checked={on} onChange={(e) => save({ waste_ask_back_end: e.target.checked }, e.target.checked ? 'The Waste Log now asks' : 'The Waste Log no longer asks')} />
        <span className="toggle-track" aria-hidden="true"><span /></span>
        <span>{on ? 'Asks for every item' : 'Doesn’t ask'}</span>
      </label>
    </section>
  );
}

function RatingsSettings() {
  const { settings } = useApp();
  const save = useSaveSettings();
  return (
    <div className="setup-grid">
      <section className="card">
        <SectionIntro title="What gets rated">
          When a shift comes in, it rates how the shift before it left the kitchen, 1 to 5 stars for each of these. The average goes to the HOH Lead who ran the shift being rated. The description shows under each one while they’re rating, so say what to look at. Remove them all to go back to one overall rating.
        </SectionIntro>
        <ListEditor items={settings.rating_categories} noun="category" notes={settings.rating_notes} onNotes={(rating_notes) => save({ rating_notes }, 'Description saved')} onChange={(rating_categories, rating_notes) => save({ rating_categories, ...(rating_notes && { rating_notes }) })} />
      </section>
      <ClosingPhotosEditor />
      <ShowRatedLeadSetting />
      <ScoresVisibilityEditor />
    </div>
  );
}

function ShowRatedLeadSetting() {
  const { settings } = useApp();
  const save = useSaveSettings();
  const on = settings.show_rated_lead;
  return (
    <section className="card">
      <SectionIntro title="Name the lead being rated">
        When this is on, the rating card says who led the shift being rated. When it’s off, it names only the shift (like “Monday PM”). Either way the stars count for that lead.
      </SectionIntro>
      <label className={`toggle ${on ? 'toggle-on' : ''}`}>
        <input type="checkbox" checked={on} onChange={(e) => save({ show_rated_lead: e.target.checked }, e.target.checked ? 'The rating card names the lead' : 'The rating card names only the shift')} />
        <span className="toggle-track" aria-hidden="true"><span /></span>
        <span>{on ? 'Shows the lead’s name' : 'Shows only the shift'}</span>
      </label>
    </section>
  );
}

function WasteNoteSetting() {
  const { settings } = useApp();
  const save = useSaveSettings();
  const [text, setText] = useState(settings.waste_note);
  useEffect(() => setText(settings.waste_note), [settings.waste_note]);
  const changed = text.trim() !== settings.waste_note.trim();
  return (
    <section className="card">
      <SectionIntro title="Notice at the top of the Waste Log">
        Everyone sees this before they log waste. Use it to say what does not belong here, like food going to Shared Table. Leave it empty to show nothing.
      </SectionIntro>
      <label className="field">
        <span>Notice</span>
        <GrowArea rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <button className="btn btn-primary" disabled={!changed} onClick={() => save({ waste_note: text.trim() }, text.trim() ? 'Notice saved' : 'Notice removed')}>Save notice</button>
    </section>
  );
}

function WasteOptions() {
  const { settings } = useApp();
  const save = useSaveSettings();
  return (
    <div className="setup-grid">
      <section className="card">
        <SectionIntro title="Waste reasons">The reason buttons on the Waste Log.</SectionIntro>
        <ListEditor items={settings.waste_reasons} noun="reason" onChange={(waste_reasons) => save({ waste_reasons })} />
      </section>
      <section className="card">
        <SectionIntro title="Waste units">Units people can pick when logging waste.</SectionIntro>
        <ListEditor items={settings.waste_units} noun="unit" onChange={(waste_units) => save({ waste_units })} />
      </section>
    </div>
  );
}

function ScoresVisibilityEditor() {
  const { settings, isAdmin } = useApp();
  const save = useSaveSettings();
  const options: [ScoresVisibility, string][] = [
    ['directors', 'Only admins and directors can see ratings and HOH Lead scores.'],
    ['managers', 'Admins, directors and HOH Leads (accounts with the HOH Lead role) can see them.'],
    ['everyone', 'Everyone with an account can see them, including the shared kitchen device.'],
  ];
  return (
    <section className="card">
      <SectionIntro title="Who can see HOH Lead scores">
        Anyone can rate the shift before theirs. This controls who can see the stars, comments and the HOH Lead Scores page.
        {!isAdmin && ' Only admins can change it.'}
      </SectionIntro>
      <div className="radio-list" role="radiogroup" aria-label="Who can see lead scores">
        {options.map(([key, hint]) => (
          <button
            key={key}
            role="radio"
            aria-checked={settings.scores_visibility === key}
            className={`radio-option ${settings.scores_visibility === key ? 'on' : ''}`}
            disabled={!isAdmin}
            onClick={() => save({ scores_visibility: key }, `HOH Lead scores: ${SCORES_VISIBILITY_LABELS[key]}`)}
          >
            <span className="radio-dot" aria-hidden="true" />
            <span><strong>{SCORES_VISIBILITY_LABELS[key]}</strong><small>{hint}</small></span>
          </button>
        ))}
      </div>
    </section>
  );
}

const NOTIFY_KINDS: [NotifyKind, string, string][] = [
  ['handoff_missed', 'Handoff reminder', 'If a shift’s handoff isn’t submitted 30 minutes after the shift ends, its lead gets a reminder.'],
  ['requests', 'Broken or needed', 'Directors and admins hear when someone posts something broken or something the kitchen needs.'],
  ['ratings', 'Shift rated', 'A lead hears when their shift is rated. The stars are included only if leads can see scores (Setup → Shift Handoff & ratings).'],
];

function NotificationsEditor() {
  const { settings } = useApp();
  const save = useSaveSettings();
  const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <section className="card setup-single">
      <SectionIntro title="Notifications for the whole store">
        Each notification only goes to the people it's about. To get them, a lead needs their own account linked to their name
        (<Link to="/setup?tab=leads">Setup → HOH Leads</Link>), and everyone turns notifications on in Account on their own phone.
      </SectionIntro>
      <label className={`toggle ${settings.notifications_enabled ? 'toggle-on' : ''}`}>
        <input
          type="checkbox"
          checked={settings.notifications_enabled}
          onChange={(e) => save(e.target.checked ? { notifications_enabled: true, timezone: device || settings.timezone } : { notifications_enabled: false }, e.target.checked ? 'Notifications are on' : 'Notifications are off')}
        />
        <span className="toggle-track" aria-hidden="true"><span /></span>
        <span>{settings.notifications_enabled ? 'On' : 'Off: no phone gets anything'}</span>
      </label>
      {settings.notifications_enabled && (
        <ul className="notify-kinds">
          {NOTIFY_KINDS.map(([k, label, hint]) => {
            const on = settings.notify_kinds?.[k] !== false;
            return (
              <li key={k}>
                <label className={`toggle ${on ? 'toggle-on' : ''}`}>
                  <input type="checkbox" checked={on} onChange={(e) => save({ notify_kinds: { ...DEFAULT_SETTINGS.notify_kinds, ...settings.notify_kinds, [k]: e.target.checked } }, `${label}: ${e.target.checked ? 'on' : 'off'}`)} />
                  <span className="toggle-track" aria-hidden="true"><span /></span>
                  <span><strong>{label}</strong><small>{hint}</small></span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      <p className="muted small">
        These are the only phone notifications the app sends. The handoff reminder follows the store’s clock
        ({(settings.timezone || '').replace(/_/g, ' ')}); change shift times or the time zone in <Link to="/setup?tab=store">Setup → Store name &amp; shift times</Link>.
      </p>
    </section>
  );
}

function ShiftsEditor() {
  const { settings, shift, shiftNames, toast } = useApp();
  const save = useSaveSettings();

  async function rename(i: number, name: string) {
    const old = settings.shifts[i].name;
    if (shiftNames.some((n, j) => j !== i && n.toLowerCase() === name.toLowerCase())) return toast('Each shift needs a different name', 'error');
    if (!(await save({ shifts: settings.shifts.map((x, j) => (j === i ? { ...x, name } : x)) }, `Renamed ${old} to ${name}`))) return;
    // Keep lead checklists on the renamed shift.
    await supabase.from('checklist_templates').update({ shift: name }).eq('shift', old);
  }

  return (
    <section className="card">
      <SectionIntro title="Shifts">
        Your two shifts. The app switches from one to the other automatically at each start time.
      </SectionIntro>
      <ul className="edit-list shift-list">
        {settings.shifts.map((s, i) => (
          <li key={`${s.name}-${i}`}>
            <span className={`shift-chip tone-${i === 0 ? 'sunrise' : 'dusk'}`} aria-hidden="true" />
            <InlineText label="Shift name" value={s.name} onSave={(v) => rename(i, v)} />
            <div className="time-field">
              <span>Starts</span>
              <TimePick
                label={`${s.name} shift starts at`}
                value={s.start}
                onChange={(start) =>
                  save(
                    { shifts: settings.shifts.map((x, j) => (j === i ? { ...x, start } : x)).sort((x, y) => x.start.localeCompare(y.start)) },
                    `${s.name} now starts at ${formatClock(start)}`,
                  )
                }
              />
            </div>
            {s.name === shift && <span className="pill pill-accent">Now</span>}
          </li>
        ))}
        <li>
          <span className="shift-chip tone-night" aria-hidden="true" />
          <span className="inline-label">Close-out done by</span>
          <div className="time-field">
            <TimePick label="Close-out done by" value={settings.close_time} evening onChange={(close_time) => save({ close_time }, `Close-out done by ${formatClock(close_time)}`)} />
          </div>
        </li>
      </ul>
      <p className="muted small">The last shift ends at close-out. Used for the handoff reminder and to show each shift’s hours on Home.</p>
      {settings.shifts.length > 1 && <HomeShiftTimes />}
    </section>
  );
}

/** When Home changes from one shift's card to the next. Kept as time around the change, so it follows when a start time moves. */
function HomeShiftTimes() {
  const { settings } = useApp();
  const save = useSaveSettings();
  const [first, second] = [...settings.shifts].sort((a, b) => a.start.localeCompare(b.start));
  const change = minutesOf(second.start);
  const at = (m: number) => formatClock(`${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`);
  const options = (now: number, dir: 1 | -1) => [...new Set([0, 30, 60, 90, 120, 180, 1440, now])].sort((a, b) => a - b).filter((m) => m === 1440 || (change + dir * m >= 0 && change + dir * m < 1440));
  return (
    <div className="stack-sm home-times">
      <SectionIntro title="What Home shows, and when">Home starts the day with only the {first.name} shift, shows both around the change, then only the {second.name} shift. The other one is always one tap away.</SectionIntro>
      <label className="field">
        <span>Show the {second.name} shift from</span>
        <select value={settings.home_next_before} onChange={(e) => save({ home_next_before: Number(e.target.value) }, 'Saved')}>
          {options(settings.home_next_before, -1).map((m) => <option key={m} value={m}>{m === 1440 ? 'All day' : at(change - m)}</option>)}
        </select>
      </label>
      <label className="field">
        <span>Take the {first.name} shift off at</span>
        <select value={settings.home_prev_after} onChange={(e) => save({ home_prev_after: Number(e.target.value) }, 'Saved')}>
          {options(settings.home_prev_after, 1).map((m) => <option key={m} value={m}>{m === 1440 ? 'Never, keep it all day' : at(change + m)}</option>)}
        </select>
      </label>
    </div>
  );
}

function ClosedDaysEditor() {
  const { settings } = useApp();
  const save = useSaveSettings();
  const closed = settings.closed_days;
  function flip(i: number) {
    const off = closed.includes(i);
    const next = off ? closed.filter((d) => d !== i) : [...closed, i].sort();
    if (next.length === 7) return;
    save({ closed_days: next }, off ? `${WEEKDAYS[i]} is an open day` : `${WEEKDAYS[i]} is a closed day`);
  }
  return (
    <section className="card">
      <SectionIntro title="Days the store is closed">
        Tap the days you’re closed. They’re left out of the whole app: the schedule, checklists, cleaning, ratings and reminders. With Sunday closed, Monday’s first shift rates Saturday’s close.
      </SectionIntro>
      <div className="chips" role="group" aria-label="Days the store is closed">
        {WEEKDAYS.map((d, i) => (
          <button key={d} type="button" className={`chip ${closed.includes(i) ? 'on' : ''}`} aria-pressed={closed.includes(i)} onClick={() => flip(i)}>{d}</button>
        ))}
      </div>
      <p className="muted small">{closed.length ? `Closed: ${closed.map((i) => WEEKDAYS[i]).join(', ')}` : 'Open every day'}</p>
    </section>
  );
}

/** A list of words to pick from. With `notes`, each one also has a description, which follows it when it's renamed. */
function ListEditor({ items, noun, notes, onNotes, onChange }: { items: string[]; noun: string; notes?: Record<string, string>; onNotes?: (notes: Record<string, string>) => void; onChange: (list: string[], notes?: Record<string, string>) => void }) {
  const confirm = useConfirm();
  return (
    <>
      <ul className="edit-list">
        {items.map((it, i) => (
          <li key={`${it}-${i}`}>
            <DragHandle index={i} count={items.length} label={it} onMove={(from, to) => onChange(moveRow(items, from, to))} />
            <InlineText label={noun} value={it} onSave={(v) => onChange(items.map((x, j) => (j === i ? v : x)), notes && { ...notes, [v]: notes[it] ?? '' })} />
            <button
              className="icon-btn"
              aria-label={`Remove ${it}`}
              onClick={async () => {
                if (await confirm({ title: `Remove "${it}"?`, body: 'Past entries that used it keep it.', confirmLabel: 'Remove', danger: true })) {
                  onChange(items.filter((_, j) => j !== i));
                }
              }}
            >
              <Icon name="trash" size={18} />
            </button>
            {notes && onNotes && <div className="rate-note"><SettingText label="What to look at" value={notes[it] ?? ''} rows={2} onSave={(text) => onNotes({ ...notes, [it]: text })} /></div>}
          </li>
        ))}
      </ul>
      <AddRow
        placeholder={`Add ${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun}`}
        onAdd={async (v) => {
          if (items.some((x) => x.toLowerCase() === v.toLowerCase())) return false;
          onChange([...items, v]);
          return true;
        }}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* HOH Leads                                                           */
/* ------------------------------------------------------------------ */
function LeadsEditor() {
  const { rows: all, run, move: moveIn } = useTable<HohLead>('hoh_leads');
  // Closing leads who aren't HOH Leads have a row here too, for credit only; they're managed in Setup → Closing leads.
  const rows = all.filter((l) => !l.closing_only);
  const move = (from: number, to: number) => moveIn(all.indexOf(rows[from]), all.indexOf(rows[to]));
  const add = (name: string) => {
    const closer = all.find((l) => l.closing_only && l.name.trim().toLowerCase() === name.trim().toLowerCase());
    return run(closer ? supabase.from('hoh_leads').update({ closing_only: false, active: true }).eq('id', closer.id) : supabase.from('hoh_leads').insert({ name, sort_order: nextOrder(all) }), `Added ${name}`);
  };
  const { isAdmin } = useApp();
  const confirm = useConfirm();
  const [people, setPeople] = useState<Profile[]>([]);
  useEffect(() => {
    if (!isAdmin) return;
    supabase
      .from('profiles')
      .select('*')
      .order('full_name')
      .then(({ data }) => setPeople(((data as Profile[]) ?? []).filter((p) => p.role !== 'pending' && p.role !== 'kitchen' && !p.is_guest)));
  }, [isAdmin]);
  return (
    <section className="card">
      <SectionIntro title="Names on the HOH Leads list">
        The names the shared kitchen device can pick as HOH Lead. Ratings of each shift are credited to its HOH Lead. Hide a lead who has left to keep their score history.
        {isAdmin && ' If a lead has their own account, link it so handoffs they submit from their phone count for them.'}
      </SectionIntro>
      <AddRow placeholder="Lead's name" onAdd={add} />
      {rows.length === 0 ? (
        <p className="empty">No leads yet. Add your HOH Leads above.</p>
      ) : (
        <ul className="edit-list">
          {rows.map((l, i) => (
            <li key={l.id} className={l.active ? '' : 'inactive'}>
              <DragHandle index={i} count={rows.length} label={l.name} onMove={move} />
              <InlineText label="Lead name" value={l.name} onSave={(name) => run(supabase.from('hoh_leads').update({ name }).eq('id', l.id))} />
              {isAdmin && (
                <select
                  className="link-select"
                  aria-label={`Account linked to ${l.name}`}
                  value={l.profile_id ?? ''}
                  onChange={(e) => run(supabase.from('hoh_leads').update({ profile_id: e.target.value || null }).eq('id', l.id), e.target.value ? 'Account linked' : 'Account unlinked')}
                >
                  <option value="">No linked account</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id} disabled={rows.some((r) => r.profile_id === p.id && r.id !== l.id)}>
                      {p.full_name || 'Unnamed'} ({ROLE_LABELS[p.role]})
                    </option>
                  ))}
                </select>
              )}
              <ActiveToggle active={l.active} onChange={(active) => run(supabase.from('hoh_leads').update({ active }).eq('id', l.id))} />
              <button
                className="icon-btn"
                aria-label={`Delete ${l.name}`}
                onClick={async () => {
                  if (await confirm({ title: `Delete ${l.name}?`, body: 'Their ratings would no longer count toward a lead score. To keep their score history, hide them instead.', confirmLabel: 'Delete', danger: true })) {
                    run(supabase.from('hoh_leads').delete().eq('id', l.id), 'Deleted');
                  }
                }}
              >
                <Icon name="trash" size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Checklists                                                          */
/* ------------------------------------------------------------------ */
function ChecklistsEditor() {
  const { rows: all, run, move: moveIn } = useTable<ChecklistTemplate>('checklist_templates');
  const { lists: closingOnes, loading } = useClosingLeadLists(all);
  // The closing lead's own checklist has its page in the Closing part of Setup.
  const templates = all.filter((t) => !closingOnes.includes(t));
  const move = (from: number, to: number) => moveIn(all.indexOf(templates[from]), all.indexOf(templates[to]));
  const [selected, setSelected] = useState<string | null>(null);
  const current = templates.find((t) => t.id === selected) ?? templates.find((t) => t.active) ?? templates[0] ?? null;
  if (loading) return <div className="spinner" />;

  return (
    <div className="stack">
    <DayPartsEditor templates={all} />
    <DayPreview />
    <div className="two-col setup-cols">
      <section className="card">
        <SectionIntro title="HOH Lead checklists">The few checklists the HOH Lead must complete in the app. Pick one to edit it, and choose which days it shows. Changes save as you go.</SectionIntro>
        {closingOnes.length > 0 && <p className="note-box small">The closing lead’s checklist ({closingOnes.filter((t) => t.active).map((t) => t.name).join(', ')}) is in <Link to="/setup?tab=closinglist">Setup → Closing Lead checklist</Link>.</p>}
        <AddRow
          placeholder="New checklist name"
          onAdd={async (name) => {
            const { data, error } = await supabase
              .from('checklist_templates')
              .insert({ name, shift: 'Any', frequency: 'daily', sort_order: nextOrder(all) })
              .select()
              .single();
            const ok = await run(Promise.resolve({ error }), `Created ${name}`);
            if (ok && data) setSelected((data as ChecklistTemplate).id);
            return ok;
          }}
        />
        <ul className="pick-list">
          {templates.map((t, i) => (
            <li key={t.id} className="pick-row">
              <button className={`pick ${current?.id === t.id ? 'on' : ''} ${t.active ? '' : 'inactive'}`} onClick={() => setSelected(t.id)}>
                <span>{t.name}</span>
                <span className="muted small">
                  {t.shift === 'Any' ? 'Any shift' : t.shift} · {t.frequency === 'weekly' ? 'Weekly' : daysLabel(t.days)}
                  {t.active ? '' : ' · hidden'}
                </span>
              </button>
              <DragHandle index={i} count={templates.length} label={t.name} onMove={move} />
            </li>
          ))}
        </ul>
      </section>

      {current && <TemplateEditor key={current.id} template={current} onChanged={() => run(Promise.resolve({ error: null }))} onCreated={setSelected} />}
    </div>
    </div>
  );
}

function useClosingLeadLists(templates: ChecklistTemplate[]) {
  const { settings, shiftNames } = useApp();
  const { rows: items, loading, load } = useTable<ChecklistItem>('checklist_items');
  return { lists: loading ? [] : closingLeadLists(templates, items, settings.closing_page.list_id, shiftNames[shiftNames.length - 1], settings.closed_days), loading, reload: load };
}

/** The closing lead's checklist, on its own page. The same every night; an older Monday or Tuesday copy can still be picked and edited. */
function ClosingListEditor() {
  const { settings, shiftNames } = useApp();
  const save = useSaveSettings();
  const { rows: all, loading: loadingLists, run } = useTable<ChecklistTemplate>('checklist_templates');
  const { lists, loading, reload } = useClosingLeadLists(all);
  const [selected, setSelected] = useState<string | null>(null);
  const current = all.find((t) => t.id === selected) ?? lists.find((t) => t.active) ?? lists[0] ?? null;
  const chosen = settings.closing_page.list_id;
  const closing = shiftNames[shiftNames.length - 1];
  const options = all.filter((l) => l.active && l.frequency === 'daily').sort((a, b) => Number(b.shift === closing) - Number(a.shift === closing));
  if (loading || loadingLists) return <div className="spinner" />;
  const shown = current && !lists.includes(current) ? [...lists, current] : lists;
  return (
    <div className="stack">
      <section className="card stack-sm">
        <SectionIntro title="What the closing lead checks off">These tasks show on the {settings.closing_page.name} page, right after the cleaning. It’s the same list every night. Changes save as you go.</SectionIntro>
        {shown.length > 1 && (
          <ul className="pick-list" aria-label="Which list to edit">
            {shown.map((t) => (
              <li key={t.id} className="pick-row">
                <button className={`pick ${current?.id === t.id ? 'on' : ''} ${t.active ? '' : 'inactive'}`} onClick={() => setSelected(t.id)}>
                  <span>{t.name}</span>
                  <span className="muted small">{daysLabel(t.days)}{t.active ? '' : ' · hidden'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div><Link to="/closing" className="btn btn-ghost btn-sm"><Icon name="moon" size={16} /> See the page</Link></div>
      </section>
      {current
        ? <TemplateEditor key={current.id} template={current} nightly onChanged={() => run(Promise.resolve({ error: null }))} onCreated={(id) => { setSelected(id); reload(); }} />
        : <div className="empty">There’s no closing checklist yet. Make one in <Link to="/setup?tab=checklists">Setup → Checklists</Link>, for the closing shift, and it moves here.</div>}
      <section className="card stack-sm">
        <SectionIntro title="Which checklist is the closing lead’s">The one that shows on the {settings.closing_page.name} page. You only need this to use a different list.</SectionIntro>
        <label className="field">
          <span>Checklist</span>
          <select value={options.some((l) => l.id === chosen) ? chosen! : ''} onChange={(e) => { setSelected(null); save({ closing_page: { ...settings.closing_page, list_id: e.target.value || null } }, 'Checklist changed'); }}>
            <option value="">The closing list with the cleaning on it</option>
            {options.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.shift === 'Any' ? 'any shift' : l.shift})</option>)}
          </select>
        </label>
      </section>
    </div>
  );
}

/** The places on the Checklists page, each with its start time. */
function DayPartsEditor({ templates }: { templates: ChecklistTemplate[] }) {
  const { settings, toast } = useApp();
  const save = useSaveSettings();
  const parts = settings.day_parts;
  const inPart = (key: string) => templates.filter((t) => t.active && t.part === key);
  const patch = (key: string, change: Partial<DayPart>, message: string) => save({ day_parts: parts.map((p) => (p.key === key ? { ...p, ...change } : p)) }, message);
  const move = (from: number, to: number) => save({ day_parts: moveRow(parts, from, to) });
  async function remove(p: DayPart) {
    const before = parts;
    const { error } = await supabase.from('app_settings').update({ day_parts: parts.filter((x) => x.key !== p.key) }).eq('id', 1);
    if (error) return toast(errorMessage(error), 'error');
    toast(`Removed “${p.name}”${inPart(p.key).length ? '. Its checklists are under “Other checklists”' : ''}`, 'ok', { undo: async () => { await supabase.from('app_settings').update({ day_parts: before }).eq('id', 1); } });
  }
  return (
    <section className="card">
      <SectionIntro title="Parts of the day">The places on the Checklists page, in order. The start time shows on the front of every checklist in that place. If the work begins earlier, like prepping at 1:00 for a 2:00 shift change, set “Start prepping” too; leave it empty if not. To move a checklist to another place, pick it below.</SectionIntro>
      <ul className="edit-list shift-list part-edit">
        {parts.map((p, i) => (
          <li key={p.key}>
            <DragHandle index={i} count={parts.length} label={p.name} onMove={move} />
            <span className="grow">
              <InlineText label="Part of the day" value={p.name} onSave={(name) => patch(p.key, { name }, `Renamed to ${name}`)} />
              <small className="muted">{inPart(p.key).map((t) => t.name).join(', ') || 'No checklists here yet'}</small>
            </span>
            <div className="time-field">
              <span>Start prepping</span>
              <TimePick optional value={p.prep ?? ''} label={`Start prepping for ${p.name} at`} onChange={(v) => patch(p.key, { prep: v || null }, v ? `Start prepping for ${p.name} at ${formatClock(v)}` : `No prep time for ${p.name}`)} />
            </div>
            <div className="time-field">
              <span>Starts</span>
              <TimePick optional value={p.start ?? ''} label={`${p.name} starts at`} onChange={(v) => patch(p.key, { start: v || null }, v ? `${p.name} starts at ${formatClock(v)}` : `${p.name} has no start time`)} />
            </div>
            <button type="button" className="icon-btn" aria-label={`Remove ${p.name}`} onClick={() => remove(p)}><Icon name="x" size={18} /></button>
          </li>
        ))}
      </ul>
      <AddRow placeholder="Another part of the day" onAdd={(name) => save({ day_parts: [...parts, { key: `part-${Date.now().toString(36)}`, name, start: null }] }, `Added ${name}`)} />
    </section>
  );
}

/** Pick a day and see exactly which checklists the team gets, so day settings can be checked at a glance. */
function DayPreview() {
  const { today, shiftNames, settings, offForTeam } = useApp();
  const [day, setDay] = useState(dayOf(orOpenDay(today, 1, settings.closed_days)));
  const date = addDays(today, (day - dayOf(today) + 7) % 7);
  const { progress, loading } = useChecklists(date);
  const lists = progress.filter((p) => p.total > 0 || (p.template.on_paper && p.whole.length > 0));
  const closingLead = offForTeam('closing') ? undefined : closingLists(progress, settings.closing_page.list_id, shiftNames[shiftNames.length - 1]).main;
  const groups = [...shiftNames, 'Any'].map((s) => ({ s, rows: lists.filter((p) => (shiftNames.includes(p.template.shift) ? p.template.shift : 'Any') === s) })).filter((g) => g.rows.length);
  return (
    <section className="card">
      <SectionIntro title="What shows on each day">Tap a day to see the checklists your team gets that day.</SectionIntro>
      <div className="chips day-picker" role="group" aria-label="Day to look at">
        {WEEK.filter((d) => !settings.closed_days.includes(d)).map((d) => (
          <button key={d} type="button" className={`chip ${d === day ? 'on' : ''}`} aria-pressed={d === day} onClick={() => setDay(d)}>{WEEKDAYS[d]}{d === dayOf(today) ? ' (today)' : ''}</button>
        ))}
      </div>
      {loading ? <div className="spinner" /> : groups.length === 0 ? <p className="muted">No checklists on {WEEKDAYS[day]}s.</p> : (
        <div className="day-preview">
          {groups.map((g) => (
            <div key={g.s}>
              <span className="eyebrow">{g.s === 'Any' ? 'Any shift' : `${g.s} shift`}</span>
              <ul>
                {g.rows.map((p) => (
                  <li key={p.template.id}>
                    <strong>{p.template.name}</strong>
                    <span className="muted small"> {p.template.on_paper ? `on paper · ${p.whole.length} task${p.whole.length === 1 ? '' : 's'}, ${p.items.length} with a picture` : `${p.items.length} task${p.items.length === 1 ? '' : 's'}`}{p === closingLead ? ` · on the ${settings.closing_page.name} page` : ''}{p.cleaningLine ? ' · with the night’s cleaning' : p.cleaning.length ? ` + ${p.cleaning.length} cleaning` : ''}{p.template.frequency === 'weekly' ? ' · any day this week' : p.template.days?.length ? ` · ${daysLabel(p.template.days)}` : ''}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** Done on paper: the team works from the printout and only the pictures go in the app. */
function PaperSetting({ kind, id, on, photos, onChange }: { kind: PaperKind; id: string; on: boolean; photos: number; onChange: (v: boolean) => void }) {
  return (
    <div className="note-box stack-sm paper-setting">
      <Switch on={on} onChange={onChange}><strong>Done on paper</strong></Switch>
      <span className="small">
        {on
          ? photos === 0
            ? 'Your team works from the printout. No task asks for a photo yet: tap “Ask for a photo” on the ones that need a picture.'
            : `Your team works from the printout. In the app they only see the ${photos === 1 ? 'one task that needs' : `${photos} tasks that need`} a picture, and the list counts as finished when ${photos === 1 ? 'it’s' : 'they’re all'} in.`
          : 'Turn this on when you print the list. Your team then only sees the tasks that need a picture, not the whole list.'}
      </span>
      <div><PrintButton kind={kind} id={id} /></div>
    </div>
  );
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="segmented" role="radiogroup" aria-label={label}>
        {options.map(([k, text]) => (
          <button key={k} type="button" role="radio" aria-checked={value === k} className={value === k ? 'on' : ''} onClick={() => value !== k && onChange(k)}>{text}</button>
        ))}
      </div>
    </div>
  );
}

/** The same editor on the checklist's own page (admins: Edit checklist). */
export function ChecklistEdit({ id, onCopied, onGone }: { id: string; onCopied: (id: string) => void; onGone: () => void }) {
  const { rows, loading, load } = useTable<ChecklistTemplate>('checklist_templates');
  const { lists, loading: checking } = useClosingLeadLists(rows);
  const template = rows.find((t) => t.id === id);
  const gone = !loading && !template;
  useEffect(() => {
    if (gone) onGone();
  }, [gone]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!template || checking) return <div className="spinner" />;
  return <TemplateEditor template={template} nightly={lists.includes(template)} onChanged={load} onCreated={onCopied} />;
}

/**
 * `nightly` is the closing lead's checklist: the same every night. Anything weekly, monthly or for certain days belongs in Cleaning tasks
 * (the owner doesn't want it "scrambled in different places"), so there are no day choices here, only a reminder of where to put it.
 */
function TemplateEditor({ template, nightly = false, onChanged, onCreated }: { template: ChecklistTemplate; nightly?: boolean; onChanged: () => void; onCreated: (id: string) => void }) {
  const { toast, shiftNames, settings } = useApp();
  const confirm = useConfirm();
  const { rows, run, load } = useTable<ChecklistItem>('checklist_items', { column: 'template_id', value: template.id });
  // In the order the team sees them: by start time.
  const items = inTimeOrder(rows.filter((i) => i.active && !i.parent_id));
  const subsOf = (id: string) => rows.filter((i) => i.active && i.parent_id === id);
  const [subFor, setSubFor] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState(false);
  const [editing, setEditing] = useState<ChecklistItem | null>(null);
  const [copying, setCopying] = useState(false);
  const [picking, setPicking] = useState(false);
  const weekly = template.frequency === 'weekly';
  const days = template.days ?? [];
  const repeats = weekly ? 'weekly' : days.length || picking ? 'days' : 'daily';

  async function updateTemplate(patch: Partial<ChecklistTemplate>) {
    const { error } = await supabase.from('checklist_templates').update(patch).eq('id', template.id);
    if (error) return toast(errorMessage(error), 'error');
    onChanged();
  }

  const { nights, dated, left } = nightly ? splitNightly(text) : { nights: text, dated: '', left: '' };
  const parsed = parseTasks(nights, !weekly);

  /** One task per line, so a whole list can be typed or pasted in one go. */
  async function addTasks(e: FormEvent) {
    e.preventDefault();
    const tasks = parsed;
    if (tasks.length === 0) return;
    const start = nextOrder(rows);
    let parent: string | null = null;
    const ok = await run(
      supabase.from('checklist_items').insert(tasks.map((t, i) => {
        const id = crypto.randomUUID();
        if (!t.sub) parent = id;
        return { id, template_id: template.id, label: t.label, parent_id: t.sub ? parent : null, due_time: t.sub ? null : t.due_time, days: t.sub ? [] : t.days, requires_photo: photo && !t.sub, sort_order: start + i };
      })),
      tasks.length > 1 ? `Added ${tasks.length} tasks` : undefined,
    );
    if (ok) setText(left);
  }

  async function moveTask(from: number, to: number) {
    // Start times decide first: a task dragged past another time goes back to its own, and says so.
    const it = items[from];
    const list = inTimeOrder(moveRow(items, from, to));
    const stays = it.due_time && list.indexOf(it) !== to;
    if ((await run(saveOrder('checklist_items', list))) && stays) toast(`“${it.label}” starts by ${formatClock(it.due_time!)}, so it stays with that time. Change its start time to move it.`);
  }

  async function removeTask(it: ChecklistItem) {
    // Hidden rather than deleted, so past check-offs stay in the record.
    await supabase.from('checklist_items').update({ active: false }).eq('id', it.id);
    await load();
    toast(`Removed “${it.label}”`, 'ok', {
      undo: async () => {
        await supabase.from('checklist_items').update({ active: true }).eq('id', it.id);
        await load();
      },
    });
  }

  /** A task kept for days its checklist isn't on would never be seen. */
  const neverShows = (it: ChecklistItem) => !!it.days?.length && days.length > 0 && !it.days.some((d) => days.includes(d));

  const shiftOptions = [...new Set([...shiftNames, 'Any', template.shift])].map((s) => [s, s === 'Any' ? 'Any shift' : s] as [string, string]);

  return (
    <section className="card builder">
      <label className="field">
        <span>Checklist name</span>
        <InlineText className="big-input" label="Checklist name" value={template.name} onSave={(name) => updateTemplate({ name })} />
      </label>
      <div className="field-row">
        <label className="field">
          <span>Part of the day</span>
          <select value={settings.day_parts.some((p) => p.key === template.part) ? template.part ?? '' : ''} onChange={(e) => updateTemplate({ part: e.target.value || null })}>
            {settings.day_parts.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
            <option value="">Other checklists</option>
          </select>
        </label>
        <div className="field">
          <span>Starts at</span>
          <TimePick optional evening={template.shift === 'PM'} label="Starts at" value={template.start_time ?? ''} onChange={(v) => updateTemplate({ start_time: v || null })} />
          <small className="muted">{template.start_time ? 'Its own start time.' : startOf(template, settings) ? `Empty, so it uses its place’s time: ${startOf(template, settings)}.` : 'Shows on the front of the checklist.'}</small>
        </div>
      </div>
      <div className="field-row">
        <Segmented label="Shift" value={template.shift} options={shiftOptions} onChange={(shift) => updateTemplate({ shift })} />
        {!nightly && <Segmented
          label="Shows"
          value={repeats}
          options={[['daily', 'Every day'], ['days', 'Certain days'], ['weekly', 'Weekly']]}
          onChange={(v) => {
            setPicking(v === 'days');
            if (v === 'days') { if (weekly) updateTemplate({ frequency: 'daily', days: [] }); } else updateTemplate({ frequency: v, days: [] });
          }}
        />}
      </div>
      {nightly && (weekly || days.length > 0) && (
        <div className="note-box row-between wrap">
          <span className="small">This list only shows {weekly ? 'as a weekly list' : `on ${daysLabel(days)}`}.</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => updateTemplate({ frequency: 'daily', days: [] })}>Show it every night</button>
        </div>
      )}
      {!nightly && repeats === 'days' && (
        <div className="field">
          <span>Which days</span>
          <DayPicker
            label="Days this checklist shows"
            value={days}
            onChange={(next) => (next.length ? updateTemplate({ days: next }) : toast('Keep at least one day, or choose “Every day” or hide the checklist', 'error'))}
          />
          <small className="muted">{days.length ? `Shows on: ${daysLabel(days)}. The team doesn’t see it on other days.` : 'Tap the days it should show. Until you pick one, it still shows every day.'}</small>
        </div>
      )}
      {!nightly && weekly && <p className="muted small">Shows all week, and starts over every Monday.</p>}

      {nightly && (
        <div className="note-box stack-sm">
          <strong>Only some days, weekly or monthly?</strong>
          <span className="small">Add it in Cleaning tasks, not here. This list is the same every night, and the cleaning shows up by itself on its day.</span>
          <div><Link className="btn btn-secondary btn-sm" to="/setup?tab=cleaning"><Icon name="broom" size={16} /> Go to Cleaning tasks</Link></div>
        </div>
      )}

      <PaperSetting kind="list" id={template.id} on={!!template.on_paper} photos={items.filter((i) => i.requires_photo).length} onChange={(on_paper) => updateTemplate({ on_paper })} />

      <h3>Tasks {items.length > 0 && <span className="muted small">({items.length})</span>}</h3>
      {items.length === 0 ? (
        <p className="empty">No tasks yet. Type them below, one per line.</p>
      ) : (
        <ul className="edit-list task-list">
          {items.map((it, i) => (
            <li key={it.id}>
              <DragHandle index={i} count={items.length} label={it.label} onMove={moveTask} />
              <InlineText label="Task" value={it.label} onSave={(label) => run(supabase.from('checklist_items').update({ label }).eq('id', it.id))} />
              <span className="task-chips">
                <button type="button" className={`photo-chip ${subsOf(it.id).length ? 'on' : ''}`} title="Smaller tasks tucked inside this one" onClick={() => setSubFor(it.id)}>
                  <Icon name="down" size={16} /> {subsOf(it.id).length ? `${subsOf(it.id).length} subtask${subsOf(it.id).length === 1 ? '' : 's'}` : 'Add subtasks'}
                </button>
                <button
                  type="button"
                  className={`photo-chip ${it.due_time || it.details || it.opens || it.opens_photos ? 'on' : ''}`}
                  title="Set a start time, a how-to note or a button to another page"
                  onClick={() => setEditing(it)}
                >
                  <Icon name="clock" size={16} />
                  {[it.due_time && `Start by ${formatClock(it.due_time)}`, it.details && (it.due_time ? 'note' : 'Has a note'), (it.opens || it.opens_photos) && 'button'].filter(Boolean).join(' · ') || 'Time, note & button'}
                </button>
                {nightly && !!it.days?.length && (
                  <button type="button" className="photo-chip on" title="Tap to show it every night" onClick={() => run(supabase.from('checklist_items').update({ days: [] }).eq('id', it.id), 'Shows every night now')}>
                    <Icon name="calendar" size={16} /> Only {daysLabel(it.days)}. Tap for every night
                  </button>
                )}
                {!nightly && !weekly && (
                  <button type="button" className={`photo-chip ${it.days?.length ? 'on' : ''} ${neverShows(it) ? 'chip-never' : ''}`} title="Choose which days this task shows" onClick={() => setEditing(it)}>
                    <Icon name="calendar" size={16} /> {neverShows(it) ? `${daysLabel(it.days)}: never shows` : it.days?.length ? daysLabel(it.days) : 'Every day'}
                  </button>
                )}
                <button
                  type="button"
                  className={`photo-chip ${it.requires_photo ? 'on' : ''}`}
                  aria-pressed={it.requires_photo}
                  title={it.requires_photo ? 'A photo is required to check this off. Tap to turn off.' : 'Tap to require a photo for this task'}
                  onClick={() => run(supabase.from('checklist_items').update({ requires_photo: !it.requires_photo }).eq('id', it.id))}
                >
                  <Icon name="camera" size={16} /> {it.requires_photo ? 'Photo required' : 'Ask for a photo'}
                </button>
              </span>
              <button className="icon-btn" aria-label={`Remove ${it.label}`} onClick={() => removeTask(it)}><Icon name="x" size={18} /></button>
            </li>
          ))}
        </ul>
      )}

      <form className="task-add" onSubmit={addTasks}>
        <GrowArea
          rows={Math.min(8, Math.max(2, text.split('\n').length))}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !text.includes('\n')) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder={'Type a task and press Enter.\nOr paste a whole list, one task per line.\nStart a line with a time (7:00 PM …) to set when to start it.\n' + (nightly ? '' : 'Start it with a day (Monday: …) to show it only that day.\n') + 'Start it with > to tuck it under the task above.'}
          aria-label="New tasks, one per line"
        />
        {parsed.some((t) => t.sub) && (
          <ul className="parse-preview" aria-label="What will be added">
            {parsed.map((t, i) => <li key={i} className={t.sub ? 'is-sub' : ''}>{t.sub ? <span className="muted small">↳ {t.label}</span> : <strong>{t.label}</strong>}</li>)}
          </ul>
        )}
        {dated && (
          <div className="note-box stack-sm" role="status">
            <span className="small"><strong>{dated.split('\n').length === 1 ? 'One line belongs' : `${dated.split('\n').length} lines belong`} in Cleaning tasks</strong>, since {dated.split('\n').length === 1 ? 'it’s' : 'they’re'} for certain days, weekly or monthly. {nights.trim() ? 'Add the others first; this stays in the box.' : ''}</span>
            {!nights.trim() && <div><Link className="btn btn-primary btn-sm" to="/setup?tab=cleaning" state={{ paste: dated }}><Icon name="broom" size={16} /> Take {dated.split('\n').length === 1 ? 'it' : 'them'} to Cleaning tasks</Link></div>}
          </div>
        )}
        <div className="row-between wrap">
          <label className={`toggle ${photo ? 'toggle-on' : ''}`}>
            <input type="checkbox" checked={photo} onChange={(e) => setPhoto(e.target.checked)} />
            <span className="toggle-track" aria-hidden="true"><span /></span>
            <span>Ask for a photo</span>
          </label>
          <button className="btn btn-primary" disabled={!nights.trim()}><Icon name="plus" size={18} /> Add {nights.trim().includes('\n') ? 'tasks' : 'task'}</button>
        </div>
      </form>

      {!nightly && !weekly && <TemplateCleaning template={template} line={template.frequency === 'daily' ? items.find((i) => i.active && i.opens === 'cleaning') : undefined} />}

      <div className="builder-foot">
        <ActiveToggle active={template.active} onChange={(active) => updateTemplate({ active })} />
        {!nightly && <button className="btn btn-ghost btn-sm" onClick={() => setCopying(true)}><Icon name="copy" size={16} /> Make a copy</button>}
        <button
          className="btn btn-ghost btn-sm text-danger"
          onClick={async () => {
            if (!(await confirm({ title: `Delete "${template.name}"?`, body: 'This also deletes all of its check-off history. To keep history, hide it instead.', confirmLabel: 'Delete checklist', danger: true }))) return;
            const { error } = await supabase.from('checklist_templates').delete().eq('id', template.id);
            if (error) return toast(errorMessage(error), 'error');
            toast('Checklist deleted');
            onChanged();
          }}
        >
          <Icon name="trash" size={16} /> Delete
        </button>
      </div>
      {copying && <CopySheet template={template} items={rows.filter((i) => i.active)} onClose={() => setCopying(false)} onCopied={(id) => { setCopying(false); onChanged(); onCreated(id); }} />}
      {subFor && items.some((i) => i.id === subFor) && <SubtaskSheet table="checklist_items" owner={{ template_id: template.id }} parent={items.find((i) => i.id === subFor)!} subs={subsOf(subFor)} others={items.filter((i) => i.id !== subFor && !i.opens && subsOf(i.id).length === 0)} order={nextOrder(rows)} run={run} load={load} onClose={() => setSubFor(null)} />}
      {editing && <TaskSheet item={editing} template={template} nightly={nightly} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </section>
  );
}

/** The Cleaning Hub jobs that also show on this checklist, on the days they're due. */
function TemplateCleaning({ template, line }: { template: ChecklistTemplate; line?: ChecklistItem }) {
  const { rows, run, load } = useTable<CleaningTask>('cleaning_tasks');
  const jobs = rows.filter((t) => t.active && !t.monthly);
  const on = jobs.filter((t) => t.checklist_ids?.includes(template.id));
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<CleaningTask | null>(null);
  const set = (t: CleaningTask, attach: boolean) =>
    run(supabase.from('cleaning_tasks').update({ checklist_ids: attach ? [...(t.checklist_ids ?? []), template.id] : (t.checklist_ids ?? []).filter((x) => x !== template.id) }).eq('id', t.id));
  if (line) {
    return (
      <div className="stack-sm">
        <h3>Cleaning on this checklist</h3>
        <p className="muted small">The night’s cleaning shows by itself right under “{line.label}”: that day’s cleaning, then the monthly cleaning. The task checks itself off when it’s all done.</p>
        <div><Link className="btn btn-ghost btn-sm" to="/setup?tab=cleaning"><Icon name="broom" size={16} /> Change the cleaning tasks</Link></div>
      </div>
    );
  }
  const never = (t: CleaningTask) => !!t.days?.length && !!template.days?.length && !t.days.some((d) => template.days!.includes(d));
  return (
    <div className="stack-sm">
      <h3>Cleaning tasks on this checklist {on.length > 0 && <span className="muted small">({on.length})</span>}</h3>
      <p className="muted small">Cleaning tasks show here on the days they’re due. Tap the days to change them. To show them right under one of the tasks above, tap that task’s clock and pick “Shows tonight’s cleaning”.</p>
      {on.length > 0 && (
        <ul className="edit-list clean-edit-list">
          {on.map((t) => (
            <li key={t.id}>
              <span className="grow">{t.name}</span>
              <button type="button" className={`photo-chip on ${never(t) ? 'chip-never' : ''}`} onClick={() => setEditing(t)}>
                <Icon name="calendar" size={16} /> {whenLabel(t)}{never(t) ? ': never shows here' : ''}
              </button>
              <button type="button" className="icon-btn" aria-label={`Take ${t.name} off this checklist`} onClick={() => set(t, false)}><Icon name="x" size={18} /></button>
            </li>
          ))}
        </ul>
      )}
      <div><button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdding(true)}><Icon name="broom" size={16} /> Add cleaning tasks</button></div>
      {adding && (
        <Modal title={`Cleaning on “${template.name}”`} onClose={() => setAdding(false)}>
          <div className="stack">
            <p className="muted small">Turn on each one that belongs on this checklist. Set its days afterward by tapping them on the list.</p>
            {jobs.length === 0 && <p className="empty">No cleaning tasks yet. Add them in Setup → Cleaning tasks.</p>}
            {jobs.map((t) => {
              const checked = !!t.checklist_ids?.includes(template.id);
              return (
                <label key={t.id} className={`toggle ${checked ? 'toggle-on' : ''}`}>
                  <input type="checkbox" checked={checked} onChange={(e) => set(t, e.target.checked)} />
                  <span className="toggle-track" aria-hidden="true"><span /></span>
                  <span>{t.name} <span className="muted small">· {whenLabel(t)}</span></span>
                </label>
              );
            })}
            <button type="button" className="btn btn-primary btn-block" onClick={() => setAdding(false)}>Done</button>
          </div>
        </Modal>
      )}
      {editing && <CleaningJobSheet task={editing} areas={[...new Set(rows.map((r) => r.area))]} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}

/** Copy a checklist, for example to make a Monday version of the closing list. */
function CopySheet({ template, items, onClose, onCopied }: { template: ChecklistTemplate; items: ChecklistItem[]; onClose: () => void; onCopied: (id: string) => void }) {
  const { toast, settings } = useApp();
  const weekly = template.frequency === 'weekly';
  const [days, setDays] = useState<number[]>([]);
  const [typed, setTyped] = useState<string | null>(null);
  const [replace, setReplace] = useState(true);
  const [saving, setSaving] = useState(false);
  const base = template.name.replace(/\s*\(copy\)$/i, '');
  const name = typed ?? (days.length === 1 ? `${WEEKDAYS[days[0]]} ${base}` : `${base} (copy)`);
  const now = template.days?.length ? template.days : WEEK.filter((d) => !settings.closed_days.includes(d));
  const left = now.filter((d) => !days.includes(d));
  const overlap = days.length > 0 && left.length < now.length;

  async function save() {
    if (!name.trim()) return toast('Give the copy a name', 'error');
    setSaving(true);
    const { data, error } = await supabase
      .from('checklist_templates')
      .insert({ name: name.trim(), shift: template.shift, frequency: template.frequency, part: template.part ?? null, start_time: template.start_time ?? null, on_paper: !!template.on_paper, days, sort_order: template.sort_order + 1 })
      .select()
      .single();
    if (error || !data) {
      setSaving(false);
      return toast(errorMessage(error), 'error');
    }
    const id = (data as ChecklistTemplate).id;
    // Each copy gets its own id up front, so subtasks land under the copy of their task.
    const ids = new Map<string, string>();
    const copyId = (old: string) => ids.get(old) ?? ids.set(old, crypto.randomUUID()).get(old)!;
    // Tasks kept for other days stay behind; on a one-day copy the day is already the checklist's.
    const mine = items.filter((i) => !i.parent_id).filter((i) => !days.length || !i.days?.length || i.days.some((d) => days.includes(d)));
    const { error: e2 } = mine.length
      ? await supabase.from('checklist_items').insert([...mine, ...items.filter((i) => mine.some((m) => m.id === i.parent_id))].map((i) => ({ id: copyId(i.id), parent_id: i.parent_id ? copyId(i.parent_id) : null, template_id: id, label: i.label, requires_photo: i.requires_photo, due_time: i.due_time ?? null, details: i.details ?? null, opens: i.opens ?? null, opens_photos: i.opens_photos ?? null, days: days.length === 1 ? [] : i.days ?? [], sort_order: i.sort_order })))
      : { error: null };
    if (e2) {
      setSaving(false);
      toast(errorMessage(e2), 'error');
      return onCopied(id); // the original is left alone, so no day loses its tasks
    }
    // The copy keeps the cleaning tasks too (each still shows only on the days it's due).
    const { data: cj } = await supabase.from('cleaning_tasks').select('*');
    const attached = ((cj as CleaningTask[]) ?? []).filter((t) => t.checklist_ids?.includes(template.id) && (!days.length || !t.days?.length || t.days.some((d) => days.includes(d))));
    const moved = await Promise.all(attached.map((t) => supabase.from('cleaning_tasks').update({ checklist_ids: [...(t.checklist_ids ?? []), id] }).eq('id', t.id)));
    const failed = moved.find((r) => r.error);
    if (failed) toast(errorMessage(failed.error), 'error');
    let ok = `Made “${name.trim()}”`;
    if (overlap && replace) {
      const { error: e3 } = await supabase.from('checklist_templates').update(left.length ? { days: inWeekOrder(left) } : { active: false }).eq('id', template.id);
      if (e3) toast(errorMessage(e3), 'error');
      else ok += left.length ? `. “${template.name}” now shows ${daysLabel(left)}` : `. “${template.name}” is hidden, since no days are left for it`;
    }
    setSaving(false);
    toast(ok);
    onCopied(id);
  }

  return (
    <Modal title={`Copy “${template.name}”`} onClose={onClose}>
      <div className="stack">
        {!weekly && (
          <div className="field">
            <span>Days the copy shows</span>
            <DayPicker label="Days the copy shows" value={days} onChange={setDays} />
            <small className="muted">{days.length ? `Shows on: ${daysLabel(days)}.` : 'No day picked, so it shows every day.'}</small>
          </div>
        )}
        <label className="field">
          <span>Name</span>
          <input value={name} onChange={(e) => setTyped(e.target.value)} />
        </label>
        {overlap && (
          <label className={`toggle ${replace ? 'toggle-on' : ''}`}>
            <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
            <span className="toggle-track" aria-hidden="true"><span /></span>
            <span>{replace ? `Use it instead of “${template.name}” on those days` : `Show both on those days`}</span>
          </label>
        )}
        <button className="btn btn-primary btn-block" onClick={save} disabled={saving}>{saving ? 'Copying…' : 'Make the copy'}</button>
      </div>
    </Modal>
  );
}

/** "7:00 PM Clean grill" -> time 19:00 + "Clean grill". List bullets and "1." numbering are dropped; "4 Pans of Mac" keeps its 4. */
function parseTaskLine(line: string, withDays: boolean): { label: string; due_time: string | null; days: number[] } {
  let label = line.replace(/^[\s\-–•*]+/, '').replace(/^\d{1,3}[.)]\s+/, '').trim();
  let days: number[] = [];
  const takeDays = () => {
    if (!withDays || days.length) return;
    const d = parseDays(label);
    if (d.days.length && d.rest.trim()) {
      days = d.days;
      label = d.rest.trim();
    }
  };
  takeDays();
  let due_time: string | null = null;
  const m = label.match(/^(?:by\s+)?(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?(?=[\s\-–—:,]|$)[\s\-–—:,]*/i);
  if (m) {
    let h = Number(m[1]) % 12;
    if (m[3].toLowerCase() === 'p') h += 12;
    const min = Number(m[2] ?? 0);
    if (h < 24 && min < 60) {
      due_time = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
      label = label.slice(m[0].length).trim();
    }
  }
  takeDays();
  return { label, due_time, days };
}

/** For the closing lead's nightly list: lines for certain days, weekly or monthly (or under such a heading) are kept apart, for Cleaning tasks. */
function splitNightly(text: string) {
  const nights: string[] = [];
  const dated: string[] = []; // as Cleaning tasks reads them
  const left: string[] = []; // as they were typed, for the box
  let under = false;
  for (const line of text.split('\n')) {
    const bare = line.replace(/^[\s>\-–•*☐□]+/, '').replace(/^\d{1,3}[.)]\s+/, '').trim();
    const often = bare.match(/^(?:(weekly|every week|once a week)|monthly|every month|once a month)(?:\s+cleaning)?\s*(?::\s*|$)/i);
    const heading = often ? often[0].length === bare.length : bare.endsWith(':') && parseDays(bare).days.length > 0 && !parseDays(bare).rest.trim();
    if (heading) under = true;
    if (!under && !often && !parseTaskLine(bare, true).days.length) {
      nights.push(line);
      continue;
    }
    if (bare) left.push(line);
    // Cleaning tasks knows "Monday:" and "Monthly:"; a weekly one gets its day picked there.
    if (often) { const rest = bare.slice(often[0].length); if (often[1] ? rest : bare) dated.push(often[1] ? rest : `Monthly: ${rest}`.trim()); }
    else if (bare) dated.push(bare);
  }
  return { nights: nights.join('\n'), dated: dated.join('\n'), left: left.join('\n') };
}

/** Many lines at once. A line that is indented more than the first ones, or starts with ">", is a subtask of the task above it. */
function parseTasks(text: string, withDays: boolean, withTimes = true) {
  const lines = text.split('\n').filter((l) => l.trim());
  const indent = (l: string) => l.replace(/\t/g, '    ').match(/^ */)![0].length;
  const base = Math.min(...lines.map(indent));
  let any = false;
  return lines.flatMap((l) => {
    const sub = any && (/^\s*>/.test(l) || indent(l) >= base + 2);
    const bare = l.replace(/^\s*>\s*/, '');
    // A subtask keeps its words as typed: it has no time or days of its own.
    const task = sub || !withTimes ? { label: bare.replace(/^[\s\-–•*☐□]+/, '').replace(/^\d{1,3}[.)]\s+/, '').trim(), due_time: null, days: [] as number[] } : parseTaskLine(bare, withDays);
    if (!task.label) return [];
    any = true;
    return [{ ...task, sub }];
  });
}

/** The subtasks of one big task: add, rename, reorder, move an existing task in, or let one stand by itself again. */
type SubRow = { id: string; label: string; sort_order: number; active: boolean; parent_id?: string | null; requires_photo?: boolean };

function SubtaskSheet({ table, owner, parent, subs, others, order, run, load, onClose }: { table: 'checklist_items' | 'position_tasks'; owner: Record<string, unknown>; parent: SubRow; subs: SubRow[]; others: SubRow[]; order: number; run: (p: PromiseLike<{ error: unknown }>, ok?: string) => Promise<boolean>; load: () => Promise<void>; onClose: () => void }) {
  const { toast } = useApp();
  const photos = table === 'checklist_items';
  const [text, setText] = useState('');
  const labels = text.split('\n').map((l) => l.replace(/^[\s\-–•*>]+/, '').replace(/^\d{1,3}[.)]\s+/, '').trim()).filter(Boolean);
  const update = (id: string, patch: Partial<SubRow>) => supabase.from(table).update(patch).eq('id', id);
  async function add(e: FormEvent) {
    e.preventDefault();
    if (!labels.length) return;
    if (await run(supabase.from(table).insert(labels.map((label, i) => ({ ...owner, parent_id: parent.id, label, sort_order: order + i }))), `Added ${labels.length} subtask${labels.length === 1 ? '' : 's'}`)) setText('');
  }
  const move = (from: number, to: number) => run(saveOrder(table, moveRow(subs, from, to), order));
  /** Change one row with an Undo that puts back exactly what it was. */
  async function change(it: SubRow, patch: Partial<SubRow>, message: string) {
    const before: Partial<SubRow> = { ...(photos && { requires_photo: it.requires_photo }), parent_id: it.parent_id ?? null, active: it.active, sort_order: it.sort_order };
    const { error } = await update(it.id, patch);
    if (error) return toast(errorMessage(error), 'error');
    await load();
    toast(message, 'ok', { undo: async () => { await update(it.id, before); await load(); } });
  }
  return (
    <Modal title={`Subtasks of “${parent.label}”`} onClose={onClose}>
      <div className="stack">
        <p className="muted small">These show under “{parent.label}”, open from the start; the arrow closes them. Your team can tick them off as they go, but checking off the big task is all that counts.</p>
        {subs.length > 0 && (
          <ul className="edit-list task-list">
            {subs.map((s, i) => (
              <li key={s.id}>
                <DragHandle index={i} count={subs.length} label={s.label} onMove={move} />
                <InlineText label="Subtask" value={s.label} onSave={(label) => run(update(s.id, { label }))} />
                <span className="task-chips"><button type="button" className="btn btn-ghost btn-sm" onClick={() => change(s, { parent_id: null, sort_order: order }, `“${s.label}” is its own task again, at the end of the list`)}>Make it a task</button></span>
                <button type="button" className="icon-btn" aria-label={`Remove ${s.label}`} onClick={() => change(s, { active: false }, `Removed “${s.label}”`)}><Icon name="x" size={18} /></button>
              </li>
            ))}
          </ul>
        )}
        <form className="stack-sm" onSubmit={add}>
          <label className="field">
            <span>Add subtasks</span>
            <GrowArea rows={Math.min(10, Math.max(3, text.split('\n').length))} value={text} onChange={(e) => setText(e.target.value)} placeholder="One per line" aria-label="New subtasks, one per line" />
          </label>
          <button className="btn btn-primary btn-block" disabled={!labels.length}><Icon name="plus" size={18} /> Add {labels.length > 1 ? `${labels.length} subtasks` : 'subtask'}</button>
        </form>
        {others.length > 0 && (
          <label className="field">
            <span>Or move a task from the list in here</span>
            <select value="" onChange={(e) => { const it = others.find((o) => o.id === e.target.value); if (it) change(it, { parent_id: parent.id, ...(photos && { requires_photo: false }), sort_order: order }, `“${it.label}” is now under “${parent.label}”${it.requires_photo ? ', without its photo' : ''}`); }}>
              <option value="">Pick a task…</option>
              {others.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
            {photos && <small className="muted">A subtask has no photo, start time or button of its own.</small>}
          </label>
        )}
      </div>
    </Modal>
  );
}

/** Days, start time and how-to note for one checklist task. */
function TaskSheet({ item, template, nightly, onClose, onSaved }: { item: ChecklistItem; template: ChecklistTemplate; nightly: boolean; onClose: () => void; onSaved: () => void }) {
  const { toast } = useApp();
  const [time, setTime] = useState(item.due_time?.slice(0, 5) ?? '');
  const [note, setNote] = useState(item.details ?? '');
  const [days, setDays] = useState<number[]>(item.days ?? []);
  const [opens, setOpens] = useState<TaskPage | PhotoPage | ''>(item.opens ?? item.opens_photos ?? '');
  const listDays = template.days ?? [];
  const [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true);
    const photoPage = opens === 'shared' || opens === 'closing';
    const { error } = await supabase.from('checklist_items').update({ due_time: time || null, details: note.trim() || null, days, opens: photoPage ? null : opens || null, opens_photos: photoPage ? opens : null }).eq('id', item.id);
    setSaving(false);
    if (error) return toast(errorMessage(error), 'error');
    toast('Saved');
    onSaved();
  }
  return (
    <Modal title={item.label} onClose={onClose}>
      <div className="stack">
        {!nightly && template.frequency !== 'weekly' && (
          <div className="field">
            <span>Days this task shows</span>
            <DayPicker label="Days this task shows" value={days} onChange={setDays} only={listDays} />
            <small className="muted">
              {days.length ? `Only on: ${daysLabel(days)}. ` : `No day picked, so it shows every day the checklist does${listDays.length ? ` (${daysLabel(listDays)})` : ''}. `}
              {days.length > 0 && <button type="button" className="link-btn" onClick={() => setDays([])}>Show every day</button>}
            </small>
          </div>
        )}
        <div className="field">
          <span>Start by (optional)</span>
          <div className="time-row">
            <TimePick now optional evening={nightly || template.shift === 'PM'} value={time} onChange={setTime} label="Start by time" />
            {time && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTime('')}>No set time</button>}
          </div>
          <small className="muted">When to start it. Tasks with the same time are grouped under it, earliest first. The app saves who checked it off and at what time.</small>
        </div>
        <label className="field">
          <span>How-to note (optional)</span>
          <GrowArea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Pick up all the trash in the vicinity." />
          <NotePreview text={note} />
        </label>
        <label className="field">
          <span>Button on this task (optional)</span>
          <select value={opens} onChange={(e) => setOpens(e.target.value as typeof opens)}>
            <option value="">No button</option>
            <option value="cleaning">Shows tonight’s cleaning</option>
            <option value="waste">Opens the Waste Log</option>
            <option value="handoff">Opens Shift Handoff</option>
            <option value="shared">Opens Shared Table (pictures)</option>
            <option value="closing">Opens the closing pictures (on Shift Handoff)</option>
          </select>
          <small className="muted">
            {opens === 'cleaning' ? 'The night’s cleaning shows right under this task, and this task checks itself off when the cleaning is done.' : 'For a task that is logged on another page, so nobody has to look for it.'}
          </small>
        </label>
        <button className="btn btn-primary btn-block" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Cleaning Hub jobs                                                   */
/* ------------------------------------------------------------------ */
const EVERY: [number, string][] = [[1, 'Every day'], [2, 'Every other day'], [7, 'Every week'], [14, 'Every 2 weeks'], [30, 'Every month'], [90, 'Every 3 months']];

function EverySelect({ value, onChange, label, from = 1 }: { value: number; onChange: (n: number) => void; label: string; from?: number }) {
  const options = EVERY.some(([d]) => d === value) ? EVERY.filter(([d]) => d >= from) : [...EVERY, [value, everyLabel(value)] as [number, string]];
  return (
    <select value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label}>
      {options.map(([d, l]) => <option key={d} value={d}>{l}</option>)}
    </select>
  );
}

/** The people who clean: their nights, a fair share of the jobs, the night's two parts, and what's expected. */
function CrewEditor() {
  const { settings, toast, leads } = useApp();
  const save = useSaveSettings();
  const { rows, run, load } = useTable<CleaningCrewMember>('cleaning_crew');
  const { rows: tasks, load: loadTasks } = useTable<CleaningTask>('cleaning_tasks');
  const crew = rows.filter((c) => c.active);
  const jobs = tasks.filter((t) => t.active);
  const own = (c: CleaningCrewMember) => jobs.filter((t) => t.crew_id === c.id);
  const openDays = WEEK.filter((d) => !settings.closed_days.includes(d));
  const empty = openDays.filter((d) => !crew.some((c) => c.days.includes(d)));
  async function remove(c: CleaningCrewMember) {
    const mine = own(c);
    const results = await Promise.all([supabase.from('cleaning_crew').update({ active: false }).eq('id', c.id), ...mine.map((t) => supabase.from('cleaning_tasks').update({ crew_id: null }).eq('id', t.id))]);
    const bad = results.find((r) => r.error);
    load();
    loadTasks();
    if (bad) return toast(errorMessage(bad.error), 'error');
    toast(`${c.name} is off the closing leads list`, 'ok', {
      undo: async () => {
        await Promise.all([supabase.from('cleaning_crew').update({ active: true }).eq('id', c.id), ...mine.map((t) => supabase.from('cleaning_tasks').update({ crew_id: c.id }).eq('id', t.id))]);
        load();
        loadTasks();
      },
    });
  }

  return (
    <div className="stack">
      <section className="card">
        <SectionIntro title="Who can close, and which nights">Add the people you picked and tap every night they can close. One person closes each night, so a night can have several names: that’s everyone who could. They don’t have to be HOH Leads. On the kitchen iPad, the Closing Lead page asks who’s closing tonight (or already knows, when only one person has that night). The whole night’s cleaning is theirs.</SectionIntro>
        <AddRow placeholder="Name" onAdd={(name) => run(supabase.from('cleaning_crew').insert({ name, sort_order: nextOrder(rows) }), `Added ${name}. Now tap their nights.`)} />
        <ul className="crew-edit">
          {crew.map((c) => (
            <li key={c.id}>
              <div className="row-gap">
                <InlineText label="Name" value={c.name} onSave={(name) => run(supabase.from('cleaning_crew').update({ name }).eq('id', c.id))} />
                <button type="button" className="icon-btn" aria-label={`Take ${c.name} off the closing leads list`} onClick={() => remove(c)}><Icon name="x" size={18} /></button>
              </div>
              <small className="muted">{leads.some((l) => l.id === c.lead_id) ? 'Also an HOH Lead' : 'Closing lead only: not on the HOH Leads list, the schedule or the scores'}</small>
              <DayPicker label={`Nights ${c.name} can close`} value={c.days} onChange={(days) => run(supabase.from('cleaning_crew').update({ days }).eq('id', c.id))} />
              <small className={c.days.length ? 'muted' : 'text-warn'}>
                {c.days.length ? `Can close ${daysLabel(c.days)}. ` : 'Tap their nights. '}
                {settings.cleaning_split === 'area' && own(c).length > 0 && `Areas: ${[...new Set(own(c).map((t) => t.area))].join(', ')}.`}
              </small>
            </li>
          ))}
        </ul>
        {crew.length > 0 && empty.length > 0 && <p className="text-warn small">Nobody can close on: {empty.map((d) => WEEKDAYS[d]).join(', ')}.</p>}
      </section>

      <section className="card">
        <SectionIntro title="How the cleaning is given out">
          {settings.cleaning_split === 'day'
            ? 'Whoever closes that night does all of that day’s cleaning tasks.'
            : 'Each area has its own person, and they do that area’s tasks on their days. Every-day tasks go to whoever closes when that person is off.'}
        </SectionIntro>
        <Segmented
          label="Give it out"
          value={settings.cleaning_split}
          options={[['day', 'By day'], ['area', 'By area']]}
          onChange={(cleaning_split) => save({ cleaning_split }, cleaning_split === 'day' ? 'Cleaning is now given out by day' : 'Cleaning is now given out by area')}
        />
      </section>
      {settings.cleaning_split === 'day'
        ? <CleaningByDay tasks={jobs.filter((t) => !t.monthly)} monthly={jobs.filter((t) => t.monthly).length} crew={crew} openDays={openDays} reload={loadTasks} />
        : <CleaningByArea tasks={jobs.filter((t) => !t.monthly)} crew={crew} reload={loadTasks} />}

      <section className="card">
        <SectionIntro title="A picture of every finished task">
          When this is on, a cleaning task can’t be checked off without a picture of the finished work, so you can see it was done. It starts once someone is on the list.
        </SectionIntro>
        <label className={`toggle ${settings.cleaning_crew_photo ? 'toggle-on' : ''}`}>
          <input type="checkbox" checked={settings.cleaning_crew_photo} onChange={(e) => save({ cleaning_crew_photo: e.target.checked }, e.target.checked ? 'Every cleaning task needs a picture' : 'Only tasks marked “Photo required” need a picture')} />
          <span className="toggle-track" aria-hidden="true"><span /></span>
          <span>{settings.cleaning_crew_photo ? 'Needed for every cleaning task' : 'Only for tasks marked “Photo required”'}</span>
        </label>
      </section>

      <section className="card">
        <SectionIntro title="The night’s two parts">Each task can go in the first part or the second part (Setup → Cleaning tasks, then the pencil).</SectionIntro>
        <div className="field-row">
          <div className="field"><span>Cleaning starts</span><TimePick evening label="Cleaning starts" value={settings.cleaning_start} onChange={(cleaning_start) => save({ cleaning_start })} /></div>
          <div className="field"><span>Closing starts</span><TimePick evening label="Closing starts" value={settings.cleaning_focus_start} onChange={(cleaning_focus_start) => save({ cleaning_focus_start })} /></div>
        </div>
        <p className="muted small">{blockLabel(settings, 1)}, then {blockLabel(settings, 2)}.</p>
      </section>

      <section className="card">
        <SectionIntro title="Expectations and consequences">About the cleaning. The whole team can read it on the Closing Lead page once someone is on the list. The rest of what a closing lead owns is in Setup → Closing expectations. Leave a box empty to leave it out.</SectionIntro>
        <SettingText label="What’s expected" value={settings.cleaning_expectations} onSave={(cleaning_expectations) => save({ cleaning_expectations })} />
        <SettingText label="If it doesn’t get done" value={settings.cleaning_consequences} onSave={(cleaning_consequences) => save({ cleaning_consequences })} />
        <div className="row-between wrap">
          <span><strong>Goal: % of their cleaning done</strong><br /><small className="muted">Below this, their record marks them. Only directors and admins see the record.</small></span>
          <PointInput value={settings.cleaning_goal} unit="%" label="Goal, percent of cleaning done" onSave={(n) => save({ cleaning_goal: Math.max(0, Math.min(100, Math.round(n))) }, `Goal: ${n}%`)} />
        </div>
      </section>
    </div>
  );
}

/** Each day's person and cleaning tasks. */
function CleaningByDay({ tasks, monthly, crew, openDays, reload }: { tasks: CleaningTask[]; monthly: number; crew: CleaningCrewMember[]; openDays: number[]; reload: () => void }) {
  const { toast, settings } = useApp();
  const [picking, setPicking] = useState<number | null>(null);
  const everyDay = tasks.filter((t) => !t.days?.length && t.every_days <= 1);
  const noDay = tasks.filter((t) => !t.days?.length && t.every_days > 1);
  const on = (d: number) => tasks.filter((t) => t.days?.includes(d));
  const who = (d: number) => crew.filter((c) => c.days.includes(d));

  async function patch(changes: { id: string; days: number[]; every_days: number }[], message?: string) {
    const before = changes.map((c) => tasks.find((t) => t.id === c.id)!).map((t) => ({ id: t.id, days: t.days ?? [], every_days: t.every_days }));
    const write = (list: typeof changes) => Promise.all(list.map(({ id, ...v }) => supabase.from('cleaning_tasks').update(v).eq('id', id)));
    const bad = (await write(changes)).find((x) => x.error);
    reload();
    if (bad) return toast(errorMessage(bad.error), 'error');
    if (message) toast(message, 'ok', { undo: async () => { await write(before); reload(); } });
  }
  /** Put a task on a day or take it off. An every-day task keeps its other days. */
  function change(t: CleaningTask, d: number, add: boolean) {
    const now = t.days?.length ? t.days : t.every_days <= 1 ? openDays : [];
    const next = inWeekOrder(add ? [...now, d] : now.filter((x) => x !== d));
    const all = t.every_days <= 1 && openDays.every((x) => next.includes(x));
    return { id: t.id, days: all ? [] : next, every_days: next.length || t.every_days > 1 ? t.every_days : 7 };
  }
  /** Tasks with no day go to the lightest day: one person does the whole night, however many could close it. */
  function spread() {
    const share = (t: { every_days: number }) => (t.every_days > 7 ? 7 / t.every_days : 1);
    const covered = openDays.filter((d) => who(d).length);
    const days = covered.length ? covered : openDays;
    const load = new Map(days.map((d) => [d, on(d).reduce((sum, t) => sum + share(t), 0)]));
    const changes = [...noDay].sort((a, b) => a.every_days - b.every_days).map((t) => {
      const best = days.reduce((m, d) => load.get(d)! - load.get(m)! < -1e-9 ? d : m);
      load.set(best, load.get(best)! + share(t));
      return { id: t.id, days: [best], every_days: Math.max(7, t.every_days) };
    });
    patch(changes, `Gave ${changes.length} cleaning ${changes.length === 1 ? 'task' : 'tasks'} a day`);
  }

  return (
    <section className="card">
      <SectionIntro title="Each day’s cleaning">Tap a day’s button to pick what gets cleaned that day. One person closes each night and does all of it, so keep a day to what one person can finish between {formatClock(settings.cleaning_start)} and {formatClock(settings.cleaning_focus_start)}.</SectionIntro>
      {everyDay.length > 0 && <p className="small"><strong>Every day, for whoever closes:</strong> {everyDay.map((t) => t.name).join(' · ')}</p>}
      {monthly > 0 && <p className="small"><strong>Plus the monthly cleaning:</strong> {monthly} {monthly === 1 ? 'task' : 'tasks'}, each on its own day of the month (<Link to="/setup?tab=cleaning">Setup → Cleaning tasks</Link>). Whoever closes that night does it.</p>}
      {noDay.length > 0 && (
        <div className="note-box stack-sm">
          <span className="small"><strong>No day yet:</strong> {noDay.map((t) => t.name).join(' · ')}. Until they have a day, they show as soon as they’re due.</span>
          <div><button type="button" className="btn btn-primary btn-sm" onClick={spread}>Spread {noDay.length === 1 ? 'it' : `these ${noDay.length}`} over the week</button></div>
        </div>
      )}
      <ul className="crew-edit day-plan">
        {openDays.map((d) => (
          <li key={d}>
            <div className="row-between wrap">
              <strong>{WEEKDAYS[d]} <span className={who(d).length ? 'person-tag' : 'text-warn small'}>{who(d).length ? who(d).map((c) => c.name).join(' or ') : 'Nobody yet'}</span></strong>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPicking(d)}>Pick {WEEKDAYS[d]}’s tasks</button>
            </div>
            {on(d).length === 0 ? <span className="muted small">{everyDay.length ? 'Only the every-day tasks.' : 'Nothing picked.'}</span> : (
              <ul className="day-plan-tasks">
                {on(d).map((t) => (
                  <li key={t.id}>
                    <span className="grow">{t.name} <span className="muted small">· {t.area}{t.every_days > 7 ? ` · ${everyLabel(t.every_days).toLowerCase()}` : ''}</span></span>
                    <button type="button" className="icon-btn" aria-label={`Take ${t.name} off ${WEEKDAYS[d]}`} onClick={() => patch([change(t, d, false)], `Took “${t.name}” off ${WEEKDAYS[d]}`)}><Icon name="x" size={18} /></button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {picking !== null && (
        <Modal title={`${WEEKDAYS[picking]}’s cleaning`} onClose={() => setPicking(null)}>
          <div className="stack">
            <p className="muted small">{who(picking).length ? `For whoever closes: ${who(picking).map((c) => c.name).join(' or ')}. ` : ''}Turn on what gets cleaned on {WEEKDAYS[picking]}s.</p>
            {tasks.length === 0 && <p className="empty">No cleaning tasks yet. Add them in Setup → Cleaning tasks.</p>}
            {tasks.map((t) => {
              const checked = t.days?.length ? t.days.includes(picking) : t.every_days <= 1;
              return (
                <label key={t.id} className={`toggle ${checked ? 'toggle-on' : ''}`}>
                  <input type="checkbox" checked={checked} onChange={(e) => patch([change(t, picking, e.target.checked)])} />
                  <span className="toggle-track" aria-hidden="true"><span /></span>
                  <span>{t.name} <span className="muted small">· {t.area} · {whenLabel(t)}</span></span>
                </label>
              );
            })}
            <button type="button" className="btn btn-primary btn-block" onClick={() => setPicking(null)}>Done</button>
          </div>
        </Modal>
      )}
    </section>
  );
}

/** Each area's person. */
function CleaningByArea({ tasks, crew, reload }: { tasks: CleaningTask[]; crew: CleaningCrewMember[]; reload: () => void }) {
  const { toast } = useApp();
  const areas = [...new Set(tasks.map((t) => t.area))];
  const inArea = (a: string) => tasks.filter((t) => t.area === a);
  async function give(a: string, crew_id: string) {
    const { error } = await supabase.from('cleaning_tasks').update({ crew_id: crew_id || null }).eq('area', a);
    reload();
    toast(error ? errorMessage(error) : `${a}: ${crew.find((c) => c.id === crew_id)?.name ?? 'whoever closes'}`, error ? 'error' : 'ok');
  }
  return (
    <section className="card">
      <SectionIntro title="Each area’s person">Pick who takes care of each area. To move one task to another area, or add an area, go to Setup → Cleaning tasks.</SectionIntro>
      {crew.length === 0 && <p className="muted small">Add closing leads first.</p>}
      <ul className="crew-edit">
        {areas.map((a) => {
          const owners = [...new Set(inArea(a).map((t) => t.crew_id ?? ''))];
          return (
            <li key={a}>
              <label className="field">
                <span>{a} ({inArea(a).length})</span>
                <select value={owners.length === 1 ? owners[0] : 'mixed'} onChange={(e) => give(a, e.target.value)} disabled={crew.length === 0}>
                  {owners.length > 1 && <option value="mixed" disabled>More than one person</option>}
                  <option value="">Whoever is on that day</option>
                  {crew.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <small className="muted">{inArea(a).map((t) => t.name).join(' · ')}</small>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function SettingText({ label, value, onSave, rows = 3 }: { label: string; value: string; onSave: (v: string) => void; rows?: number }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <label className="field">
      <span>{label}</span>
      <GrowArea rows={rows} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text.trim() !== value.trim() && onSave(text.trim())} />
    </label>
  );
}

/** The closing expectations: the words, who sees them, and how often leads acknowledge them. */
function ExpectationsEditor() {
  const { settings, toast, closers } = useApp();
  const who = closers.length ? 'closing lead' : 'HOH Lead'; // the closing leads list, or the HOH Leads while it's empty
  const save = useSaveSettings();
  const confirm = useConfirm();
  const exp = settings.lead_expectations;
  const put = (change: Partial<LeadExpectations>, message?: string) => save({ lead_expectations: { ...exp, ...change } }, message);
  const setSection = (i: number, change: Partial<LeadExpectations['sections'][number]>) => put({ sections: exp.sections.map((s, j) => (j === i ? { ...s, ...change } : s)) });
  const move = (from: number, to: number) => put({ sections: moveRow(exp.sections, from, to) });
  async function remove(i: number) {
    const before = exp;
    const { error } = await supabase.from('app_settings').update({ lead_expectations: { ...exp, sections: exp.sections.filter((_, j) => j !== i) } }).eq('id', 1);
    if (error) return toast(errorMessage(error), 'error');
    toast(`Removed “${exp.sections[i].title}”`, 'ok', { undo: async () => { await supabase.from('app_settings').update({ lead_expectations: before }).eq('id', 1); } });
  }
  return (
    <div className="stack">
      <section className="card stack">
        <SectionIntro title={`Show it to ${who}s`}>{closers.length ? 'When this is on, each closing lead is asked on the Closing Lead page as soon as their name is picked, until they read it' : 'When this is on, it’s at the top of Home until the lead reads it'} and taps “I’ve read this and I’ll do it”. You can see who has and who hasn’t.</SectionIntro>
        <label className={`toggle ${exp.show ? 'toggle-on' : ''}`}>
          <input type="checkbox" checked={exp.show} onChange={(e) => put({ show: e.target.checked }, e.target.checked ? `Each ${who} is asked to read it now` : 'Only directors and admins see it')} />
          <span className="toggle-track" aria-hidden="true"><span /></span>
          <span>{exp.show ? `On: every ${who} is asked to acknowledge it` : 'Off: only directors and admins see it'}</span>
        </label>
        <Segmented label="How often they acknowledge it" value={exp.repeat} options={[['once', 'Once'], ['close', 'Every time they close']]} onChange={(repeat) => put({ repeat }, repeat === 'once' ? 'Each lead is asked once' : 'Leads are asked every closing shift')} />
        <div className="row-gap wrap">
          <Link to="/expectations" className="btn btn-ghost btn-sm"><Icon name="file" size={16} /> See the page and who has acknowledged</Link>
          <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { if (await confirm({ title: 'Ask every lead to read it again?', body: 'Use this after a real change. Everyone is asked again, and the list of who has acknowledged starts over.', confirmLabel: 'Ask everyone again' })) put({ version: exp.version + 1 }, 'Every lead will be asked again'); }}><Icon name="refresh" size={16} /> Ask everyone again</button>
        </div>
      </section>
      <section className="card">
        <SectionIntro title="What it says">One point per line. Anything before a colon shows in bold, like “7:00 PM: Clean 1st Grill”. A part with nothing in it stays hidden.</SectionIntro>
        <label className="field"><span>Title</span><InlineText className="big-input" label="Title of the page" value={exp.title} onSave={(title) => put({ title })} /></label>
        <ul className="edit-list expect-edit">
          {exp.sections.map((s, i) => (
            <li key={`${i}-${s.title}`}>
              <div className="row-gap">
                <DragHandle index={i} count={exp.sections.length} label={s.title} onMove={move} />
                <InlineText label="Part title" value={s.title} onSave={(title) => setSection(i, { title })} />
                <button type="button" className="icon-btn" aria-label={`Remove ${s.title}`} onClick={() => remove(i)}><Icon name="x" size={18} /></button>
              </div>
              <SettingText label={`Points for “${s.title}”`} value={s.body} onSave={(body) => setSection(i, { body })} rows={Math.min(16, Math.max(3, s.body.split('\n').length + 1))} />
            </li>
          ))}
        </ul>
        <AddRow placeholder="Another part" onAdd={(title) => put({ sections: [...exp.sections, { title, body: '' }] }, `Added ${title}`)} />
      </section>
    </div>
  );
}

const CLOSING_PARTS: [ClosingPart, string, string][] = [
  ['expectations', 'Closing expectations', 'What you wrote in Setup → Closing expectations, to open and read'],
  ['lists', 'The other closing checklists', 'Each one with how far along it is'],
  ['shared', 'Shared Table pictures', 'A way over to take them, and whether tonight’s are in. Separate from the Waste Log'],
  ['waste', 'Waste Log and tonight’s waste picture', 'A way over to log waste, and whether the picture is in'],
  ['handoff', 'Shift Handoff', 'The HOH Lead’s job, not the closing lead’s. Turn it on only if the closing lead should see whether it’s in'],
  ['positions', 'Closing position checklists', 'Each closing position with how far along it is'],
  ['crew', 'Closing leads', 'Who closes which night and what’s expected with the cleaning (once someone is on the list)'],
];

/** The Closing Lead page: its name and what else is on it. Its checklist has its own page (`ClosingListEditor`). */
function ClosingEditor() {
  const { settings, offForTeam } = useApp();
  const save = useSaveSettings();
  const page = settings.closing_page;
  const put = (change: Partial<ClosingPage>, message?: string) => save({ closing_page: { ...page, ...change } }, message);
  return (
    <div className="stack">
      <section className="card stack">
        <SectionIntro title="Name of the page">What it’s called in the menu and at the top of the page.</SectionIntro>
        <InlineText label="Name of the page" value={page.name} onSave={(name) => put({ name: name.slice(0, 40) }, `The page is now called “${name.slice(0, 40)}”`)} />
        <div className="row-gap wrap">
          <Link to="/closing" className="btn btn-ghost btn-sm"><Icon name="moon" size={16} /> See the page</Link>
          <Link to="/setup?tab=sections" className="btn btn-ghost btn-sm"><Icon name="grid" size={16} /> {offForTeam('closing') ? 'Off for the team. Turn it on' : 'On for the team. Turn it off'}</Link>
        </div>
      </section>
      <section className="card">
        <SectionIntro title="What else is on it">The closing lead’s checklist (<Link to="/setup?tab=closinglist">edit it here</Link>) and tonight’s cleaning are always there. Turn the rest on or off.</SectionIntro>
        <ul className="notify-kinds section-switches">
          {CLOSING_PARTS.map(([key, label, hint]) => {
            const on = !page.hide.includes(key);
            return (
              <li key={key}>
                <label className={`toggle ${on ? 'toggle-on' : ''}`}>
                  <input type="checkbox" checked={on} onChange={(e) => put({ hide: e.target.checked ? page.hide.filter((h) => h !== key) : [...page.hide, key] }, `${label}: ${e.target.checked ? 'on the page' : 'off the page'}`)} />
                  <span className="toggle-track" aria-hidden="true"><span /></span>
                  <span><strong>{label}</strong><small>{hint}</small></span>
                </label>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

/** How many closing pictures of the whole kitchen, and what each one shows. */
function ClosingPhotosEditor() {
  const { settings } = useApp();
  const save = useSaveSettings();
  const { on, spots } = settings.closing_photos;
  const put = (change: Partial<typeof settings.closing_photos>, message: string) => save({ closing_photos: { on, spots, ...change } }, message);
  return (
    <section className="card stack">
      <SectionIntro title="Closing pictures of the kitchen">Pictures taken at the end of the night so you can see the entire kitchen. The HOH Lead takes them on Shift Handoff before leaving, in place of that shift’s other pictures, and the next shift sees them when it rates the close. All of them have to be in before the shift can hand off.</SectionIntro>
      <label className={`toggle ${on ? 'toggle-on' : ''}`}>
        <input type="checkbox" checked={on} onChange={(e) => put({ on: e.target.checked }, e.target.checked ? 'Closing pictures are asked for' : 'Closing pictures are off')} />
        <span className="toggle-track" aria-hidden="true"><span /></span>
        <span>{on ? 'Asked for every night' : 'Not asked for. The closing shift takes its own handoff pictures, like every other shift'}</span>
      </label>
      {on && (
        <>
          <label className="field">
            <span>How many pictures</span>
            <select value={spots.length} onChange={(e) => { const n = Number(e.target.value); put({ spots: Array.from({ length: n }, (_, i) => spots[i] ?? '') }, `${n} closing picture${n === 1 ? '' : 's'} a night`); }}>
              {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
          </label>
          <div className="field">
            <span>What each picture shows (optional)</span>
            <ol className="spot-names">
              {spots.map((name, i) => (
                <li key={i}><b>{i + 1}</b><OptionalText className="" label={`What picture ${i + 1} shows`} value={name} placeholder={`Picture ${i + 1}, e.g. Fry station`} onSave={(v) => put({ spots: spots.map((x, j) => (j === i ? v.slice(0, 60) : x)) }, 'Saved')} /></li>
              ))}
            </ol>
          </div>
          <Link to="/closing-pictures" className="btn btn-ghost btn-sm"><Icon name="camera" size={16} /> See the closing pictures</Link>
        </>
      )}
    </section>
  );
}

function CleaningOwnerSetting() {
  const { settings, shiftNames } = useApp();
  const save = useSaveSettings();
  const closing = shiftNames[shiftNames.length - 1] ?? 'PM';
  return (
    <section className="card">
      <SectionIntro title="Name over the cleaning">The heading above tonight’s cleaning, on the Closing Lead page and on the checklists. The separate Cleaning Hub page keeps its own name.</SectionIntro>
      <InlineText label="Name over the cleaning" value={settings.cleaning_hub_name} onSave={(name) => save({ cleaning_hub_name: name.slice(0, 40) }, `The cleaning is now called “${name.slice(0, 40)}”`)} />
      <SectionIntro title="Who does the cleaning">
        {settings.cleaning_owner === 'closing'
          ? `All cleaning tasks belong to the closing lead (${closing} shift). Each task’s own shift is remembered in case you switch back.`
          : 'Each task belongs to the shift picked for it.'}
      </SectionIntro>
      <Segmented
        label="Cleaning belongs to"
        value={settings.cleaning_owner}
        options={[['closing', 'The closing lead'], ['shifts', 'Each task’s shift']]}
        onChange={(cleaning_owner) => save({ cleaning_owner }, cleaning_owner === 'closing' ? 'Cleaning now belongs to the closing lead' : 'Cleaning now goes by each task’s own shift')}
      />
    </section>
  );
}

/** The checklists that show the night's cleaning by themselves, because one of their tasks stands for it. */
function useCleaningLists() {
  const { settings, shiftNames } = useApp();
  const { rows: lists } = useTable<ChecklistTemplate>('checklist_templates');
  const { rows: items } = useTable<ChecklistItem>('checklist_items');
  const auto = lists.filter((l) => l.active && l.frequency === 'daily' && items.some((i) => i.active && i.template_id === l.id && i.opens === 'cleaning'));
  const forTask = (t: { shift: string }) => {
    const shift = settings.cleaning_owner === 'closing' ? shiftNames[shiftNames.length - 1] : t.shift;
    return auto.filter((l) => l.shift === 'Any' || shift === 'Any' || l.shift === shift);
  };
  return { lists, forTask };
}

/** One cleaning task per line. "Monday: …" gives it days, "Monthly: …" puts it on the monthly list; a line with only a day covers the lines under it. */
function parseCleaning(text: string, monthly: boolean, days: number[]) {
  let kind = { monthly, days };
  return text.split('\n').flatMap((line) => {
    let name = line.replace(/^[\s\-•*\d.)\]\[]+/, '').trim();
    if (!name) return [];
    const own = { ...kind };
    // A colon at the end makes "Monday:" readable as a heading too.
    const m = name.match(/^(?:monthly|once a month)(?:\s+cleaning)?\s*(?::\s*|$)/i);
    const d = m ? null : parseDays(/^\S+$/.test(name) && !name.endsWith(':') ? `${name}:` : name);
    if (m) {
      own.monthly = true;
      own.days = [];
      name = name.slice(m[0].length).trim();
    } else if (d && d.days.length) {
      own.monthly = false;
      own.days = d.days;
      name = d.rest.trim();
    }
    if (!name) {
      kind = own;
      return [];
    }
    return [{ name, ...own }];
  });
}

/** How many pictures a cleaning task needs. */
function PhotoCount({ value, onChange, label, always }: { value: number; onChange: (n: number) => void; label: string; always?: boolean }) {
  return (
    <span className={`photo-chip photo-pick ${value ? 'on' : ''}`}>
      <Icon name="camera" size={16} />
      <select value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))}>
        {!always && <option value={0}>No photo</option>}
        {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i ? `${i + 1} photos` : '1 photo'}</option>)}
      </select>
    </span>
  );
}

function CleaningEditor() {
  const { shiftNames, toast, settings } = useApp();
  const { rows, run, load, move } = useTable<CleaningTask>('cleaning_tasks');
  const active = rows.filter((r) => r.active);
  const hidden = rows.filter((r) => !r.active);
  const areas = [...new Set(rows.map((r) => r.area))];
  // Lines brought over from the closing lead's checklist, ready to add.
  const [text, setText] = useState<string>((useLocation().state as { paste?: string } | null)?.paste ?? '');
  const [kind, setKind] = useState<'pm' | 'monthly'>('pm');
  const [days, setDays] = useState<number[]>([]);
  const [photo, setPhoto] = useState(1);
  // The closing leads' switch asks for a picture of every task, so "none" isn't a choice then.
  const { rows: people } = useTable<CleaningCrewMember>('cleaning_crew');
  const always = settings.cleaning_crew_photo && people.some((c) => c.active);
  const [editing, setEditing] = useState<CleaningTask | null>(null);
  const closing = shiftNames[shiftNames.length - 1] ?? 'PM';
  const shiftOptions = [...shiftNames, 'Any'];
  const byShift = settings.cleaning_owner === 'shifts';
  const pm = 'Weekly cleaning';
  const { lists, forTask } = useCleaningLists();
  const extraLists = (t: CleaningTask) => lists.filter((l) => t.checklist_ids?.includes(l.id) && !forTask(t).includes(l));
  const parsed = parseCleaning(text, kind === 'monthly', days);
  const monthly = active.filter((t) => t.monthly);
  // Monday's first, then the rest of the week; what has no day comes first.
  const dayRank = (t: CleaningTask) => (t.days?.length ? 1 + WEEK.findIndex((d) => t.days!.includes(d)) : 0);
  const daily = active.filter((t) => !t.monthly).sort((a, b) => dayRank(a) - dayRank(b));
  const auto = forTask({ shift: 'Any' });

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!parsed.length) return;
    const start = nextOrder(rows);
    const ok = await run(
      supabase.from('cleaning_tasks').insert(parsed.map((p, i) => ({ name: p.name, monthly: p.monthly, days: p.days, every_days: p.monthly ? 30 : p.days.length ? 7 : 1, shift: closing, requires_photo: photo > 0, photo_count: Math.max(1, photo), sort_order: start + i }))),
      `Added ${parsed.length} cleaning task${parsed.length === 1 ? '' : 's'}`,
    );
    if (ok) setText('');
  }

  async function hide(t: CleaningTask) {
    await supabase.from('cleaning_tasks').update({ active: false }).eq('id', t.id);
    await load();
    toast(`Removed “${t.name}”`, 'ok', {
      undo: async () => {
        await supabase.from('cleaning_tasks').update({ active: true }).eq('id', t.id);
        await load();
      },
    });
  }

  const taskRow = (t: CleaningTask, day?: ReactNode) => {
    // A task moves among the ones that begin on the same day; the days themselves keep the order of the week.
    const same = daily.filter((x) => dayRank(x) === dayRank(t));
    return (
    <li key={t.id}>
      {!t.monthly && <DragHandle index={same.indexOf(t)} count={same.length} group={`d${dayRank(t)}`} label={t.name} alone="It’s the only one on its days. Tap the days to change them." onMove={(from, to) => move(rows.indexOf(same[from]), rows.indexOf(same[to]))} />}
      <InlineText label="Cleaning task" value={t.name} onSave={(name) => run(supabase.from('cleaning_tasks').update({ name }).eq('id', t.id))} />
      {byShift && <select value={t.shift} aria-label={`Shift for ${t.name}`} onChange={(e) => run(supabase.from('cleaning_tasks').update({ shift: e.target.value }).eq('id', t.id))}>
        {[...new Set([...shiftOptions, t.shift])].map((s) => <option key={s} value={s}>{s === 'Any' ? 'Any shift' : `${s} shift`}</option>)}
      </select>}
      {day}
      {!t.monthly && (
        <button type="button" className={`photo-chip ${t.days?.length ? 'on' : ''}`} onClick={() => setEditing(t)}>
          <Icon name="calendar" size={16} /> {whenLabel(t)}
        </button>
      )}
      {extraLists(t).length > 0 && (
        <button type="button" className="photo-chip on" onClick={() => setEditing(t)}><Icon name="check" size={16} /> Also on {extraLists(t).map((l) => l.name).join(', ')}</button>
      )}
      <PhotoCount
        label={`Pictures for ${t.name}`}
        value={t.requires_photo || always ? t.photo_count ?? 1 : 0}
        always={always}
        onChange={(n) => run(supabase.from('cleaning_tasks').update(n ? { requires_photo: true, photo_count: n } : { requires_photo: false }).eq('id', t.id))}
      />
      <button className="icon-btn" aria-label={`More for ${t.name}`} onClick={() => setEditing(t)}><Icon name="edit" size={18} /></button>
      <button className="icon-btn" aria-label={`Remove ${t.name}`} onClick={() => hide(t)}><Icon name="x" size={18} /></button>
    </li>
    );
  };

  return (
    <div className="stack">
      <section className="card builder">
        <SectionIntro title="Add cleaning tasks">
          Type one per line, or paste a whole list. Start a line with a day (“Monday: Scrub the drains”) or with “Monthly:” to sort it by itself.
        </SectionIntro>
        <form className="task-add" onSubmit={add}>
          <Segmented label="What kind of cleaning" value={kind} options={[['pm', pm], ['monthly', 'Monthly']]} onChange={setKind} />
          <p className="muted small">{kind === 'monthly' ? 'Each one gets its own day of the month, the next free one. Change the day in the list below.' : 'Shows only on the days you pick.'}</p>
          {kind === 'pm' && (
            <div className="field">
              <DayPicker label="Days for these tasks" value={days} onChange={setDays} />
              <small className="muted">{days.length ? `Shows on: ${daysLabel(days)}.` : 'No day tapped means every day.'}</small>
            </div>
          )}
          <GrowArea
            rows={Math.min(12, Math.max(3, text.split('\n').length))}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={kind === 'monthly' ? 'One monthly task per line' : 'One task per line, or:\nMonday: Scrub the drains\nTuesday: Wipe the shelves\nMonthly: Wash the walls'}
            aria-label="New cleaning tasks, one per line"
          />
          {parsed.length > 0 && (
            <ul className="parse-preview" aria-label="What will be added">
              {parsed.slice(0, 40).map((x, i) => <li key={i}><strong>{x.name}</strong> <span className="muted small">{x.monthly ? 'Monthly' : daysLabel(x.days)}</span></li>)}
            </ul>
          )}
          <div className="row-between wrap">
            <PhotoCount label="Pictures for these tasks" value={always && !photo ? 1 : photo} always={always} onChange={setPhoto} />
            <button className="btn btn-primary" disabled={!parsed.length}><Icon name="plus" size={18} /> Add {parsed.length > 1 ? `${parsed.length} tasks` : 'task'}</button>
          </div>
        </form>
      </section>

      <section className="card">
        <SectionIntro title={`1. ${pm} (${daily.length})`}>What gets cleaned on each day. {auto.length ? `Shows on the Closing Lead page and on ${auto.map((l) => l.name).join(', ')}.` : 'Shows on the Closing Lead page.'}</SectionIntro>
        {daily.length === 0 ? <p className="muted">None yet.</p> : <ul className="edit-list clean-edit-list">{daily.map((t) => taskRow(t))}</ul>}
      </section>

      <MonthlyEditor tasks={monthly} row={taskRow} reload={load} />

      {hidden.length > 0 && (
        <Fold title={`Removed cleaning tasks (${hidden.length})`} summary="Bring one back">
          <ul className="edit-list">
            {hidden.map((t) => (
              <li key={t.id} className="inactive">
                <span className="grow">{t.name} <span className="muted small">· {t.area}</span></span>
                <button className="btn btn-ghost btn-sm" onClick={() => run(supabase.from('cleaning_tasks').update({ active: true }).eq('id', t.id), `Brought back ${t.name}`)}>Bring back</button>
              </li>
            ))}
          </ul>
        </Fold>
      )}

      <CleaningOwnerSetting />

      {editing && <CleaningJobSheet task={editing} areas={areas} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}

/**
 * Which day of the month each monthly task is on. Opened on a month, a change is for that month only (`month_slots`);
 * "Every month" is the usual order (`month_slot`). Picking a day that's taken swaps the two, so there stays one a day.
 */
function MonthlyEditor({ tasks, row, reload }: { tasks: CleaningTask[]; row: (t: CleaningTask, day: ReactNode) => ReactNode; reload: () => Promise<void> }) {
  const { today, settings, toast } = useApp();
  const closed = settings.closed_days;
  const slots = Array.from({ length: monthSlots(closed) }, (_, i) => i + 1);
  const usual = (t: CleaningTask) => t.month_slot ?? 1;
  const next = firstOfNextMonth(today);
  const nothingLeft = tasks.every((t) => taskDay(t, today, closed) < today);
  const [picked, setPicked] = useState<'this' | 'next' | 'every' | null>(null);
  const view = picked ?? (tasks.length > 0 && nothingLeft ? 'next' : 'this');
  const every = view === 'every';
  const at = view === 'this' ? today : next;
  const key = at.slice(0, 7);
  const monthName = (d: string) => new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'long' });
  const slotOf = (t: CleaningTask) => (every ? usual(t) : slotIn(t, at));
  const list = [...tasks].sort((a, b) => slotOf(a) - slotOf(b) || a.sort_order - b.sort_order);
  const wanted = new Map([...tasks].sort((a, b) => usual(a) - usual(b) || a.sort_order - b.sort_order).map((t, i) => [t.id, 1 + (i % slots.length)]));
  const uneven = list.some((t) => wanted.get(t.id) !== usual(t));
  const changed = every ? [] : list.filter((t) => slotOf(t) !== usual(t));

  type Days = Pick<CleaningTask, 'month_slot' | 'month_slots'>;
  async function put(changes: { t: CleaningTask; to: Days }[], message: string) {
    const write = (rows: typeof changes) => Promise.all(rows.map((c) => supabase.from('cleaning_tasks').update(c.to).eq('id', c.t.id)));
    const bad = (await write(changes)).find((x) => x.error);
    await reload();
    if (bad) return toast(errorMessage(bad.error), 'error');
    toast(message, 'ok', { undo: async () => { await write(changes.map(({ t }) => ({ t, to: { month_slot: usual(t), month_slots: t.month_slots ?? {} } }))); await reload(); } });
  }
  /** The usual day, or this one month's own day (months that are over are dropped). */
  const onDay = (t: CleaningTask, slot: number): Days => {
    if (every) return { month_slot: slot };
    const months = Object.fromEntries(Object.entries(t.month_slots ?? {}).filter(([m]) => m >= today.slice(0, 7) && m !== key));
    return { month_slots: slot === usual(t) ? months : { ...months, [key]: slot } };
  };
  function moveTo(t: CleaningTask, slot: number) {
    const there = tasks.filter((x) => x.id !== t.id && slotOf(x) === slot);
    const day = every ? `day ${slot} of every month` : formatDay(monthlyDay(slot, at, closed));
    const only = every ? '' : `, only in ${monthName(at)}`;
    // Its old day already went by: the other one stays, or it would count as missed.
    const oldIsOver = !every && monthlyDay(slotOf(t), at, closed) < today;
    if (!there.length || oldIsOver) return put([{ t, to: onDay(t, slot) }], `“${t.name}” is on ${day}${only}${there.length ? `, together with “${there[0].name}”` : ''}`);
    return put([{ t, to: onDay(t, slot) }, ...there.map((x) => ({ t: x, to: onDay(x, slotOf(t)) }))], `Swapped with “${there[0].name}”${every ? ', every month' : only}`);
  }

  return (
    <section className="card">
      <SectionIntro title={`2. Monthly cleaning (${tasks.length})`}>Every task has its own day, so nobody picks: it shows up by itself that day. They run in the same order every month, one for each day you’re open, unless you change a month.</SectionIntro>
      {tasks.length === 0 ? <p className="muted">None yet. Until there’s one, only part 1 shows.</p> : (
        <>
          <div className="month-which"><Segmented label="Which month to change" value={view} options={[['this', `Only ${monthName(today)}`], ['next', `Only ${monthName(next)}`], ['every', 'Every month']]} onChange={setPicked} /></div>
          <p className="muted small">
            {every ? 'The usual order. Day 1 is the first day you’re open that month. A month you changed on its own keeps its days.' : `Pick another day for a task and it moves in ${monthName(at)} only. Every other month stays the way it is.`} If the day is taken, the two trade places.
          </p>
          {uneven && <div className="note-box row-between wrap"><span className="small">In the usual order, some days are empty or have more than one.</span><button type="button" className="btn btn-primary btn-sm" onClick={() => put(tasks.filter((t) => wanted.get(t.id) !== usual(t)).map((t) => ({ t, to: { month_slot: wanted.get(t.id)! } })), 'One a day, in order')}>Make it one a day</button></div>}
          {changed.length > 0 && <div className="note-box row-between wrap"><span className="small">{changed.length === 1 ? '1 task is' : `${changed.length} tasks are`} on another day in {monthName(at)} only.</span><button type="button" className="btn btn-secondary btn-sm" onClick={() => put(changed.map((t) => ({ t, to: onDay(t, usual(t)) })), `${monthName(at)} is back to the usual days`)}>Back to the usual days</button></div>}
          <ul className="edit-list clean-edit-list">
            {list.map((t) => row(t, (
              <>
                <select className="month-pick" aria-label={`Day of the month for ${t.name}`} value={slotOf(t)} onChange={(e) => moveTo(t, Number(e.target.value))}>
                  {slots.map((x) => {
                    const d = monthlyDay(x, at, closed);
                    // A day that went by would be missed right away.
                    return <option key={x} value={x} disabled={view === 'this' && d < today && x !== slotOf(t)}>{every ? `Day ${x} (${formatDay(d)})` : formatDay(d)}{x > openMonth(at, closed).length ? ' (last open day)' : ''}</option>;
                  })}
                </select>
                {!every && slotOf(t) !== usual(t) && <span className="month-only">Only {monthName(at)} · usually {formatDay(monthlyDay(usual(t), at, closed))}</span>}
              </>
            )))}
          </ul>
        </>
      )}
    </section>
  );
}

function CleaningJobSheet({ task, areas, onClose, onSaved }: { task: CleaningTask; areas: string[]; onClose: () => void; onSaved: () => void }) {
  const { toast, settings } = useApp();
  const [area, setArea] = useState(task.area);
  const [instructions, setInstructions] = useState(task.instructions ?? '');
  const { lists: allLists, forTask } = useCleaningLists();
  // These show it by themselves; the others can be added.
  const auto = forTask(task);
  const lists = allLists.filter((l) => l.frequency === 'daily' && !auto.includes(l) && (l.active || task.checklist_ids?.includes(l.id)));
  const [kind, setKind] = useState<'pm' | 'monthly'>(task.monthly ? 'monthly' : 'pm');
  const monthly = kind === 'monthly';
  const pm = 'Weekly cleaning';
  const [when, setWhen] = useState<'every' | 'days'>(task.days?.length || task.monthly ? 'days' : 'every');
  const [every, setEvery] = useState(task.every_days);
  const [days, setDays] = useState<number[]>(task.days ?? []);
  const [onLists, setOnLists] = useState<string[]>(task.checklist_ids ?? []);
  const { rows: people } = useTable<CleaningCrewMember>('cleaning_crew');
  const [crewId, setCrewId] = useState(task.crew_id ?? '');
  const [block, setBlock] = useState<'0' | '1' | '2'>(task.time_block ? (String(task.time_block) as '1' | '2') : '0');
  const never = when === 'days' && days.length ? lists.filter((l) => onLists.includes(l.id) && l.days?.length && !l.days.some((d) => days.includes(d))) : [];
  const [saving, setSaving] = useState(false);
  async function save() {
    if (!monthly && when === 'days' && !days.length) return toast('Pick at least one day', 'error');
    setSaving(true);
    const { error } = await supabase.from('cleaning_tasks').update({ area: area.trim() || task.area, instructions: instructions.trim() || null, monthly, every_days: monthly ? 30 : when === 'days' ? Math.max(7, task.monthly && every === 30 ? 7 : every) : every, days: !monthly && when === 'days' ? days : [], checklist_ids: onLists, crew_id: crewId || null, time_block: block === '0' ? null : Number(block) }).eq('id', task.id);
    setSaving(false);
    if (error) return toast(errorMessage(error), 'error');
    toast('Saved');
    onSaved();
  }
  return (
    <Modal title={task.name} onClose={onClose}>
      <div className="stack">
        <Segmented label="What kind of cleaning" value={kind} options={[['pm', pm], ['monthly', 'Monthly']]} onChange={setKind} />
        {monthly && <p className="muted small">Done once a month, on its own day. Change the day in the Monthly cleaning list.</p>}
        {!monthly && <Segmented label="When it’s due" value={when} options={[['every', 'Every so often'], ['days', 'Certain days']]} onChange={setWhen} />}
        {monthly ? null : when === 'every' ? <EverySelect value={every} onChange={setEvery} label="How often" /> : (
          <div className="field">
            <DayPicker label="Days this is due" value={days} onChange={setDays} />
            <small className="muted">{days.length ? `Due on: ${daysLabel(days)}.` : 'Tap the days it needs doing.'}</small>
            <EverySelect value={task.monthly && every === 30 ? 7 : Math.max(7, every)} onChange={setEvery} label="How often on those days" from={7} />
          </div>
        )}
        {settings.cleaning_split === 'area' && !monthly && <label className="field">
          <span>Who does it</span>
          <select value={crewId} onChange={(e) => setCrewId(e.target.value)}>
            <option value="">Whoever is on that day</option>
            {people.filter((c) => c.active || c.id === crewId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>}
        <Segmented label="Part of the night" value={block} options={[['0', 'Any time'], ['1', blockLabel(settings, 1)], ['2', blockLabel(settings, 2)]]} onChange={setBlock} />
        {auto.length > 0 && <p className="muted small">Shows by itself on {auto.map((l) => l.name).join(', ')}, under the task that stands for the cleaning.</p>}
        {!monthly && lists.length > 0 && <div className="field">
          <span>{auto.length ? 'Also show it on these checklists' : 'Show it on these checklists'}</span>
          <div className="chips" role="group" aria-label="Checklists this shows on">
            {lists.map((l) => {
              const on = onLists.includes(l.id);
              return <button key={l.id} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setOnLists(on ? onLists.filter((x) => x !== l.id) : [...onLists, l.id])}>{l.name}</button>;
            })}
          </div>
          <small className={never.length ? 'text-warn' : 'muted'}>
            {never.length ? `${never.map((l) => l.name).join(', ')} doesn’t show on ${daysLabel(days)}, so it won’t show there.` : 'It shows there on the days it’s due. Checking it off in one place checks it off in the other.'}
          </small>
        </div>}
        <label className="field">
          <span>Area</span>
          <input list="clean-areas-sheet" value={area} onChange={(e) => setArea(e.target.value)} />
          <datalist id="clean-areas-sheet">{areas.map((a) => <option key={a} value={a} />)}</datalist>
        </label>
        <label className="field">
          <span>How to do it (optional)</span>
          <GrowArea rows={4} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder={"1. Take out the racks and wash them\n2. Wipe down the inside\n3. Take a photo"} />
          <NotePreview text={instructions} />
        </label>
        <button className="btn btn-primary btn-block" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Boil outs                                                           */
/* ------------------------------------------------------------------ */
function Switch({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className={`toggle ${on ? 'toggle-on' : ''}`}>
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-track" aria-hidden="true"><span /></span>
      <span>{children}</span>
    </label>
  );
}

/** The Hennies: the day each one is on, set days, and what the AM shift picks from when it did another one. */
const HENNY_TYPES: [string, string][] = [['chicken', 'Chicken'], ['spicy', 'Spicy chicken'], ['fry', 'Fry']];
const hennyType = (f: Pick<Fryer, 'kind' | 'spicy'>) => (f.kind === 'fry' ? 'fry' : f.spicy ? 'spicy' : 'chicken');

function BoilOutsEditor() {
  const { today, settings, shiftNames, toast } = useApp();
  const { rows: all, run, load } = useTable<Fryer>('fryers');
  const { logs } = useBoilOuts();
  const save = useSaveSettings();
  const b = settings.boil_outs;
  const put = (change: Partial<BoilOutSettings>, message?: string) => save({ boil_outs: { ...b, ...change } }, message);
  const active = all.filter((f) => f.active);
  const rows = KINDS.flatMap((k) => active.filter((f) => f.kind === k)); // the fry ones after the chicken ones, like on the page
  const fryOn = fryDates(active, logs, today, settings, logs.some((l) => l.work_date === today && l.for_fry));
  const [name, setName] = useState('');
  const [day, setDay] = useState('');
  const [type, setType] = useState('chicken');
  const spicy = type === 'spicy';
  const kind = type === 'fry' ? 'fry' as const : 'chicken' as const;
  const patch = (f: Fryer, change: Partial<Fryer>, message?: string) => run(supabase.from('fryers').update(change).eq('id', f.id), message);

  /** Every other Saturday, on the Saturday the other ones don't have. */
  function openSaturday(skip?: string): string {
    const taken = rows.filter((f) => f.id !== skip && f.every_weeks).map((f) => nextSetDay(f, today));
    let d = addDays(today, (6 - dayOf(today) + 7) % 7);
    if (settings.closed_days.includes(6)) d = openDay(today, 1, settings.closed_days);
    return taken.includes(d) && !taken.includes(addDays(d, 7)) ? addDays(d, 7) : d;
  }
  async function add(e: FormEvent) {
    e.preventDefault();
    const n = Math.round(Number(day || 0));
    if (!name.trim()) return;
    if (!Number.isFinite(n) || n < 0 || n > 999) return toast('The day has to be a number, like 6', 'error');
    if (rows.some((f) => f.name.trim().toLowerCase() === name.trim().toLowerCase() && hennyType(f) === type)) return toast(`${hennyName({ name, spicy, kind })} is already on the list`, 'error');
    const row = { name: name.trim(), kind, spicy, count_from: countFrom(n, today, settings), sort_order: nextOrder(all), ...(spicy ? { every_weeks: 2, next_on: openSaturday() } : {}) };
    if (await run(supabase.from('fryers').insert(row), `Added ${hennyName(row)} on day ${n}`)) { setName(''); setDay(''); }
  }
  function changeType(f: Fryer, t: string) {
    const change: Partial<Fryer> = t === 'fry' ? { kind: 'fry', spicy: false, every_weeks: null, next_on: null }
      : t === 'spicy' ? { kind: 'chicken', spicy: true, ...(f.every_weeks ? {} : { every_weeks: 2, next_on: openSaturday(f.id) }) } : { kind: 'chicken', spicy: false };
    patch(f, change, `Now it’s ${hennyName({ ...f, ...change })}`);
  }
  async function remove(f: Fryer) {
    if (!(await run(supabase.from('fryers').update({ active: false }).eq('id', f.id)))) return;
    toast(`Removed ${hennyName(f)}`, 'ok', { undo: async () => { await supabase.from('fryers').update({ active: true }).eq('id', f.id); load(); } });
  }

  return (
    <div className="stack">
      <section className="card stack-sm">
        <SectionIntro title="Your Hennies">Add your chicken Hennies and your fry Hennies: the number, and the day it’s on right now. From then on the day goes up by itself, and a boil out starts it over. If the app and the Henny ever disagree, change the day here.</SectionIntro>
        <form className="boil-add" onSubmit={add}>
          <label className="field"><span>Number or name</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="4" /></label>
          <label className="field"><span>Day it’s on</span><input type="number" inputMode="numeric" min={0} max={999} value={day} onChange={(e) => setDay(e.target.value)} placeholder="0" /></label>
          <label className="field"><span>Type</span><select value={type} onChange={(e) => setType(e.target.value)}>{HENNY_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <button className="btn btn-primary" disabled={!name.trim()}><Icon name="plus" size={18} /> Add</button>
        </form>
        <ul className="edit-list boil-edit">
          {rows.map((f, i) => {
            const set = nextSetDay(f, today);
            return (
              <li key={f.id}>
                <DragHandle index={i} count={rows.length} label={hennyName(f)} onMove={(from, to) => run(saveOrder('fryers', moveRow(rows, from, to)))} />
                <InlineText label="Number or name" value={f.name} onSave={(v) => patch(f, { name: v }, 'Saved')} />
                <button type="button" className="icon-btn" aria-label={`Remove ${hennyName(f)}`} onClick={() => remove(f)}><Icon name="x" size={18} /></button>
                <div className="boil-opts">
                  <div className="boil-line"><strong>{hennyName(f)}</strong> is on day <PointInput label={`Day ${hennyName(f)} is on`} unit="" max={999} value={dayCount(f, logs, today, settings)} onSave={(n) => patch(f, { count_from: countFrom(n, today, settings), count_set_at: new Date().toISOString() }, `${hennyName(f)} is on day ${n}`)} /></div>
                  <div className="boil-line">
                    <select value={hennyType(f)} onChange={(e) => changeType(f, e.target.value)} aria-label={`What ${hennyName(f)} is for`}>{HENNY_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                    <Switch on={f.out_of_service} onChange={(v) => patch(f, { out_of_service: v }, v ? `${hennyName(f)} is skipped until you turn this off` : `${hennyName(f)} is back in the rotation`)}>Out of service</Switch>
                  </div>
                  {f.kind === 'fry' ? <small className="muted">Boiled out on {fryDays(settings)}, whichever fry Henny has gone the longest.{fryOn.has(f.id) ? ` Next: ${formatDay(fryOn.get(f.id)!)}.` : ''}</small> : <label className="field">
                    <span>When it’s boiled out</span>
                    <select value={f.every_weeks ?? ''} onChange={(e) => { const w = Number(e.target.value) || null; patch(f, { every_weeks: w, next_on: w ? f.next_on ?? openSaturday(f.id) : null }, 'Saved'); }}>
                      <option value="">When it’s gone the longest</option>
                      {[1, 2, 3, 4, 6, 8].map((w) => <option key={w} value={w}>{w === 1 ? 'Every week, on a set day' : w === 2 ? 'Every other week, on a set day' : `Every ${w} weeks, on a set day`}</option>)}
                    </select>
                  </label>}
                  {f.every_weeks && set && (
                    <label className="field">
                      <span>Next one on</span>
                      <DateBox value={set} label={`Next boil out of ${hennyName(f)}`} onSave={(v) => (settings.closed_days.includes(dayOf(v)) ? toast(`You’re closed on ${WEEKDAYS[dayOf(v)]}s. Pick another day`, 'error') : patch(f, { next_on: v }, `Next one ${formatDay(v)}`))} />
                      <small className="muted">{hennyName(f)} is the boil out {everyWeeks({ ...f, next_on: set })}. It goes ahead of the one that’s gone the longest.</small>
                    </label>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {!rows.length && <p className="muted">Nothing here yet. Once you add one, the shift sees which one to boil out.</p>}
        {rows.length > 0 && <div><Link to="/boil-outs" className="btn btn-ghost btn-sm"><Icon name="flame" size={16} /> See the page</Link></div>}
      </section>

      <section className="card stack-sm">
        <SectionIntro title="Reasons to pick from">When a shift boils out a different one, or none, it has to say why. They can also write their own.</SectionIntro>
        <ListEditor items={b.reasons} noun="reason" onChange={(reasons) => put({ reasons }, 'Saved')} />
      </section>

      <section className="card stack-sm">
        <SectionIntro title="How it works">Who does it and how the days are counted.</SectionIntro>
        <label className="field">
          <span>Which shift does it</span>
          <select value={boilShift(settings, shiftNames)} onChange={(e) => put({ shift: e.target.value }, 'Saved')}>{shiftNames.map((s) => <option key={s}>{s}</option>)}</select>
        </label>
        <div className="field"><span>Start by (optional)</span><TimePick optional value={b.start_by ?? ''} label="Start the boil out by" onChange={(v) => put({ start_by: v || null }, v ? `Start the boil out by ${formatClock(v)}` : 'No start time')} /></div>
        <Segmented label="Right after a boil out it’s on" value={String(b.start_at) as '0' | '1'} options={[['0', 'Day 0'], ['1', 'Day 1']]} onChange={(v) => put({ start_at: Number(v) as 0 | 1 }, 'Saved')} />
        {settings.closed_days.length > 0 && <Switch on={b.count_closed} onChange={(v) => put({ count_closed: v }, 'Saved')}>The days you’re closed count too</Switch>}
        <div className="field">
          <span>Fry Hennies are boiled out on</span>
          <DayPicker label="Days for fry Hennies" value={b.fry_days} onChange={(d) => (d.length ? put({ fry_days: d }, 'Saved') : toast('Keep at least one day', 'error'))} />
        </div>
        <SettingText rows={1} label="Oil in the chicken Hennies" value={b.chicken_oil} onSave={(chicken_oil) => put({ chicken_oil }, 'Saved')} />
        <SettingText rows={1} label="Oil in the fry Hennies" value={b.fry_oil} onSave={(fry_oil) => put({ fry_oil }, 'Saved')} />
        <SettingText label="How to do it (optional, shows on the page)" value={b.how} onSave={(how) => put({ how }, 'Saved')} />
        <NotePreview text={b.how} />
      </section>
    </div>
  );
}

/** A date that saves once it's picked. */
function DateBox({ value, label, onSave }: { value: string; label: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <input type="date" value={v} aria-label={label} onChange={(e) => setV(e.target.value)} onBlur={() => { if (v && v !== value) onSave(v); setV(v || value); }} />;
}

/* ------------------------------------------------------------------ */
/* Waste items                                                         */
/* ------------------------------------------------------------------ */
function WasteItemsEditor() {
  const { settings } = useApp();
  const { rows, run, move } = useTable<WasteItem>('waste_items');
  const confirm = useConfirm();
  const [unit, setUnit] = useState(settings.waste_units[0] ?? 'each');
  return (
    <section className="card">
      <SectionIntro title="Waste items">Quick-pick buttons on the Waste Log. People can still type any other item.</SectionIntro>
      <AddRow placeholder="Item name" onAdd={(name) => run(supabase.from('waste_items').insert({ name, default_unit: unit, sort_order: nextOrder(rows) }), `Added ${name}`)}>
        <select value={unit} onChange={(e) => setUnit(e.target.value)} aria-label="Default unit">
          {settings.waste_units.map((u) => <option key={u}>{u}</option>)}
        </select>
      </AddRow>
      <ul className="edit-list">
        {rows.map((w, i) => (
          <li key={w.id} className={w.active ? '' : 'inactive'}>
            <DragHandle index={i} count={rows.length} label={w.name} onMove={move} />
            <InlineText label="Item name" value={w.name} onSave={(name) => run(supabase.from('waste_items').update({ name }).eq('id', w.id))} />
            <select value={w.default_unit} onChange={(e) => run(supabase.from('waste_items').update({ default_unit: e.target.value }).eq('id', w.id))} aria-label="Default unit">
              {[...new Set([...settings.waste_units, w.default_unit])].map((u) => <option key={u}>{u}</option>)}
            </select>
            <ActiveToggle active={w.active} onChange={(active) => run(supabase.from('waste_items').update({ active }).eq('id', w.id))} />
            <button
              className="icon-btn"
              aria-label={`Delete ${w.name}`}
              onClick={async () => {
                if (await confirm({ title: `Delete ${w.name}?`, body: 'Past waste entries are kept.', confirmLabel: 'Delete', danger: true })) {
                  run(supabase.from('waste_items').delete().eq('id', w.id));
                }
              }}
            >
              <Icon name="trash" size={18} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Positions (attach the physical checklist)                           */
/* ------------------------------------------------------------------ */
/** "Opening:", "Lunch", "Shift change" on a line by itself: the part of the day the lines under it go in. */
function partLine(line: string, parts: DayPart[]): DayPart | undefined {
  const words = line.trim().replace(/\s*:$/, '').toLowerCase();
  if (words.length < 5) return undefined;
  return parts.find((p) => {
    const name = p.name.toLowerCase();
    return name === words || name.startsWith(`${words} `) || (line.trim().endsWith(':') && name.split(' ').pop() === words.replace(/s$/, ''));
  });
}

function PositionTasksEditor({ position, tasks, subtasks, reload }: { position: Position; tasks: PositionTask[]; subtasks: PositionTask[]; reload: () => Promise<void> }) {
  const { toast, settings } = useApp();
  const { id: positionId, closing } = position;
  // Everything on a closing position is for the close, so it has no parts of the day.
  const parts = closing ? [] : settings.day_parts;
  const [text, setText] = useState('');
  const [into, setInto] = useState('');
  const [saving, setSaving] = useState(false);
  const [subFor, setSubFor] = useState<string | null>(null);
  const subsOf = (id: string) => subtasks.filter((t) => t.parent_id === id);
  const order = nextOrder([...tasks, ...subtasks]);
  const partName = (key: string | null | undefined) => parts.find((p) => p.key === key)?.name ?? 'Any time';

  async function run(p: PromiseLike<{ error: unknown }>, ok?: string) {
    const { error } = await p;
    if (error) toast(errorMessage(error), 'error');
    else if (ok) toast(ok);
    await reload();
    return !error;
  }

  // Lines under the name of a part of the day go there; the rest go where the menu says.
  const parsed: { label: string; sub: boolean; part: string | null; start: string | null }[] = [];
  {
    let part = into || null;
    let chunk: string[] = [];
    const flush = () => {
      for (const t of parseTasks(chunk.join('\n'), false, closing)) parsed.push({ label: t.label, sub: t.sub, part, start: t.due_time });
      chunk = [];
    };
    for (const line of text.split('\n')) {
      const at = partLine(line, parts);
      if (at) {
        flush();
        part = at.key;
      } else chunk.push(line);
    }
    flush();
  }
  const several = parsed.some((t) => t.sub || t.start || t.part !== (into || null));

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!parsed.length || saving) return;
    setSaving(true);
    let parent: string | null = null;
    const rows = parsed.map((t, i) => {
      const id = crypto.randomUUID();
      if (!t.sub) parent = id;
      return { id, position_id: positionId, part: t.part, parent_id: t.sub ? parent : null, label: t.label, start_time: t.start, sort_order: order + i };
    });
    if (await run(supabase.from('position_tasks').insert(rows), `Added ${rows.length} to-do${rows.length === 1 ? '' : 's'}`)) setText('');
    setSaving(false);
  }

  /** Move within its part of the day (or, for closing, its start time): the group keeps its own set of places. */
  const move = (group: PositionTask[], from: number, to: number) => run(saveOrder('position_tasks', moveRow(group, from, to)));

  /** Hidden rather than deleted, so past check-offs stay in the record. */
  const setActive = (t: PositionTask, active: boolean) => run(supabase.from('position_tasks').update({ active }).eq('id', t.id));
  const partOptions = [...parts.map((p) => <option key={p.key} value={p.key}>{p.name}</option>), <option key="any" value="">Any time (every shift)</option>];
  const parent = tasks.find((t) => t.id === subFor);

  return (
    <div className="field">
      <span>To-do list {tasks.length > 0 && <span className="muted small">({tasks.length})</span>}</span>
      {closing ? <small className="muted">Checked off once a night, earliest first. Set “Start at” on each one; a new one starts with the list. The closing lead sees how far along each position is.</small> : <small className="muted">Under the same parts of the day as your checklists. Rename them or set their start times in <Link to="/setup?tab=checklists">Setup → Checklists</Link>.</small>}
      {byPart(tasks, parts).map((g) => (
        <div key={g.part?.key ?? 'any'} className="stack-sm">
          {!closing && <h3 className="pos-part">{g.part?.name ?? 'Any time (every shift)'}</h3>}
          <ul className="edit-list task-list">
            {(closing ? inStartOrder(g.tasks, position, settings) : g.tasks).map((t) => {
              // Dragging moves a to-do among the ones that start at the same time: the time decides the rest.
              const same = closing ? g.tasks.filter((x) => taskStart(x, position, settings) === taskStart(t, position, settings)) : g.tasks;
              return (
              <li key={t.id}>
                <DragHandle index={same.indexOf(t)} count={same.length} group={closing ? `t${taskStart(t, position, settings)}` : ''} label={t.label} alone={closing ? 'It’s the only one at its time. Change “Start at” to move it.' : undefined} onMove={(from, to) => move(same, from, to)} />
                <InlineText label="To-do" value={t.label} onSave={(label) => run(supabase.from('position_tasks').update({ label }).eq('id', t.id))} />
                <span className="task-chips">
                  {closing && (
                    <div className="start-pick">
                      <span>Start at</span>
                      <TimePick optional evening label={`Start time for ${t.label}`} value={taskStart(t, position, settings)} onChange={(v) => run(supabase.from('position_tasks').update({ start_time: v || null }).eq('id', t.id), v ? `Starts at ${formatClock(v)}` : 'Starts with the list again')} />
                      {!t.start_time && <small className="muted">with the list</small>}
                    </div>
                  )}
                  <button type="button" className={`photo-chip ${subsOf(t.id).length ? 'on' : ''}`} title="Smaller tasks tucked inside this one" onClick={() => setSubFor(t.id)}>
                    <Icon name="down" size={16} /> {subsOf(t.id).length ? `${subsOf(t.id).length} subtask${subsOf(t.id).length === 1 ? '' : 's'}` : 'Add subtasks'}
                  </button>
                  {!closing && <select className="part-select" aria-label={`Part of the day for ${t.label}`} value={parts.some((p) => p.key === t.part) ? t.part! : ''} onChange={(e) => run(supabase.from('position_tasks').update({ part: e.target.value || null }).eq('id', t.id), `Moved to ${partName(e.target.value)}`)}>{partOptions}</select>}
                  <button
                    type="button"
                    className={`photo-chip ${t.requires_photo ? 'on' : ''}`}
                    aria-pressed={!!t.requires_photo}
                    title={t.requires_photo ? 'A photo is required to check this off. Tap to turn off.' : 'Tap to require a photo for this to-do'}
                    onClick={() => run(supabase.from('position_tasks').update({ requires_photo: !t.requires_photo }).eq('id', t.id))}
                  >
                    <Icon name="camera" size={16} /> {t.requires_photo ? 'Photo required' : 'Ask for a photo'}
                  </button>
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove ${t.label}`}
                  onClick={async () => { if (await setActive(t, false)) toast(`Removed “${t.label}”`, 'ok', { undo: async () => { await setActive(t, true); } }); }}
                >
                  <Icon name="x" size={18} />
                </button>
              </li>
              );
            })}
          </ul>
        </div>
      ))}
      <form className="task-add" onSubmit={add}>
        {!closing && <label className="field">
          <span>Add to-dos to</span>
          <select value={into} onChange={(e) => setInto(e.target.value)}>{partOptions}</select>
        </label>}
        <GrowArea
          rows={Math.min(12, Math.max(4, text.split('\n').length))}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={closing ? 'Type or paste the closing to-dos, one per line.\nPut the start time first if you like: 8:30 PM Clean the bun toaster\nStart a line with > to tuck it under the to-do above.' : `Type the to-dos, one per line.\nOr paste the whole list: put “${parts[0]?.name ?? 'Opening'}” on a line by itself and what’s under it goes there.\nStart a line with > to tuck it under the to-do above.`}
          aria-label="New to-dos, one per line"
        />
        {several && (
          <ul className="parse-preview" aria-label="What will be added">
            {parsed.map((t, i) => (
              <li key={i} className={t.sub ? 'is-sub' : ''}>
                {!closing && (i === 0 || parsed[i - 1].part !== t.part) && <span className="eyebrow">{partName(t.part)}</span>}
                {t.sub ? <span className="muted small">↳ {t.label}</span> : <><strong>{t.label}</strong>{t.start && <span className="muted small"> starts {formatClock(t.start)}</span>}</>}
              </li>
            ))}
          </ul>
        )}
        <div className="row-between wrap">
          <small className="muted">{closing ? 'The team checks these off. They start fresh every night.' : 'The team checks these off. Each part of the day is done once a day; “Any time” starts fresh every shift.'}</small>
          <button className="btn btn-primary" disabled={!parsed.length || saving}><Icon name="plus" size={18} /> {parsed.length > 1 ? 'Add to-dos' : 'Add to-do'}</button>
        </div>
      </form>
      {parent && <SubtaskSheet table="position_tasks" owner={{ position_id: positionId, part: parent.part ?? null }} parent={parent} subs={subsOf(parent.id)} others={tasks.filter((t) => t.id !== parent.id && subsOf(t.id).length === 0)} order={order} run={run} load={reload} onClose={() => setSubFor(null)} />}
    </div>
  );
}

/** One position: its name, notes, to-do list and photos. In Setup, and on the position's own page (admins: Edit checklist). */
export function PositionEditor({ position, files, tasks, subtasks, reload }: { position: Position; files: PositionFile[]; tasks: PositionTask[]; subtasks: PositionTask[]; reload: () => Promise<void> }) {
  const { toast, settings } = useApp();
  const confirm = useConfirm();
  const [uploading, setUploading] = useState(false);

  async function run(p: PromiseLike<{ error: unknown }>, ok?: string) {
    const { error } = await p;
    if (error) return toast(errorMessage(error), 'error'), false;
    if (ok) toast(ok);
    await reload();
    return true;
  }

  async function attach(list: File[]) {
    setUploading(true);
    let added = 0;
    for (const f of list) {
      try {
        const { path, contentType } = await uploadFile(`positions/${position.id}`, f);
        const { error } = await supabase.from('position_files').insert({ position_id: position.id, path, file_name: f.name || 'Checklist', content_type: contentType });
        if (error) throw error;
        added++;
      } catch (e) {
        toast(errorMessage(e), 'error');
      }
    }
    setUploading(false);
    if (added) toast(`Attached ${added} file${added > 1 ? 's' : ''} to ${position.name}`);
    reload();
  }

  return (
    <section className="card">
      <label className="field">
        <span>Position name</span>
        <InlineText className="big-input" label="Position name" value={position.name} onSave={(name) => run(supabase.from('positions').update({ name }).eq('id', position.id), 'Saved')} />
      </label>
      <div className="field">
        <span>Starts at</span>
        <TimePick optional evening={position.closing} label="Starts at" value={position.start_time ?? ''} onChange={(v) => run(supabase.from('positions').update({ start_time: v || null }).eq('id', position.id))} />
        <small className="muted">
          {position.start_time ? 'Its own start time. Clear it to go by the day again.'
            : position.closing ? `Empty, so it uses the Closing times: ${positionStart(position, settings)}. Each to-do below can have its own.`
            : 'Empty, so it shows the time of each part of the day it has to-dos in. Those are set in Setup → Checklists.'}
        </small>
      </div>
      <label className="field">
        <span>Notes for this position (optional)</span>
        <GrowArea
          rows={2}
          defaultValue={position.description ?? ''}
          placeholder="e.g. Ask the HOH Lead for the laminated copy if the printout is missing."
          onBlur={(e) => {
            const v = e.target.value.trim() || null;
            if (v !== (position.description ?? null)) run(supabase.from('positions').update({ description: v }).eq('id', position.id), 'Saved');
          }}
        />
      </label>
      <PaperSetting kind="position" id={position.id} on={!!position.on_paper} photos={tasks.filter((t) => t.requires_photo).length} onChange={(on_paper) => run(supabase.from('positions').update({ on_paper }).eq('id', position.id))} />
      <PositionTasksEditor position={position} tasks={tasks} subtasks={subtasks} reload={reload} />
      <div className="field">
        <span>Photo or PDF of the paper checklist</span>
        <div className="photo-grid">
          {files.map((f) => (
            <PhotoThumb
              key={f.id}
              path={f.path}
              contentType={f.content_type}
              label={f.file_name}
              onDelete={async () => {
                if (!(await confirm({ title: `Remove ${f.file_name}?`, confirmLabel: 'Remove', danger: true }))) return;
                if (await run(supabase.from('position_files').delete().eq('id', f.id), 'File removed')) await removeFiles([f.path]);
              }}
            />
          ))}
          <PhotoPicker onFiles={attach} busy={uploading} accept="image/*,application/pdf" className="photo-add">
            Attach photo or PDF
          </PhotoPicker>
        </div>
        <p className="muted small">Tip: lay the paper checklist flat in good light and take the photo straight on.</p>
      </div>
      <div className="row-between wrap">
        <ActiveToggle active={position.active} onChange={(active) => run(supabase.from('positions').update({ active }).eq('id', position.id))} />
        <button
          className="btn btn-ghost btn-sm text-danger"
          onClick={async () => {
            if (!(await confirm({ title: `Delete ${position.name}?`, body: 'Its to-do list, check-offs and attached files are removed too.', confirmLabel: 'Delete position', danger: true }))) return;
            const paths = files.map((f) => f.path);
            if (await run(supabase.from('positions').delete().eq('id', position.id), 'Position deleted')) await removeFiles(paths);
          }}
        >
          <Icon name="trash" size={16} /> Delete position
        </button>
      </div>
    </section>
  );
}

function PositionsEditor({ closing }: { closing: boolean }) {
  const { positions: everyone, filesFor, tasksFor, subtasksFor, reload } = usePositions(true);
  const { toast } = useApp();
  const positions = everyone.filter((p) => !!p.closing === closing);
  const [selected, setSelected] = useState<string | null>(null);
  const current = positions.find((p) => p.id === selected) ?? positions[0] ?? null;
  const files = current ? filesFor(current.id) : [];

  async function run(p: PromiseLike<{ error: unknown }>, ok?: string) {
    const { error } = await p;
    if (error) return toast(errorMessage(error), 'error'), false;
    if (ok) toast(ok);
    await reload();
    return true;
  }

  const move = (from: number, to: number) => run(saveOrder('positions', moveRow(positions, from, to)));

  return (
    <div className="two-col setup-cols">
      <section className="card">
        <SectionIntro title={closing ? 'Closing positions' : 'Positions'}>{closing ? 'What each position does to close, apart from the regular position checklists. ' : ''}Pick a position, type its to-do list, and attach a photo or PDF of the paper checklist. The team sees both together.</SectionIntro>
        <AddRow
          placeholder="New position, e.g. Breading"
          onAdd={async (name) => {
            const { data, error } = await supabase.from('positions').insert({ name, closing, sort_order: positions.length + 1 }).select().single();
            const ok = await run(Promise.resolve({ error }), `Added ${name}`);
            if (ok && data) setSelected((data as { id: string }).id);
            return ok;
          }}
        />
        <ul className="pick-list">
          {positions.map((p, i) => (
            <li key={p.id} className="pick-row">
              <button className={`pick ${current?.id === p.id ? 'on' : ''} ${p.active ? '' : 'inactive'}`} onClick={() => setSelected(p.id)}>
                <span>{p.name}</span>
                <span className="muted small">{positionSummary(tasksFor(p.id).length, filesFor(p.id).length) ?? 'Nothing yet'}{p.active ? '' : ' · hidden'}</span>
              </button>
              <DragHandle index={i} count={positions.length} label={p.name} onMove={move} />
            </li>
          ))}
        </ul>
      </section>

      {current && <PositionEditor key={current.id} position={current} files={files} tasks={tasksFor(current.id)} subtasks={subtasksFor(current.id)} reload={reload} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Team (admins only)                                                  */
/* ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ */
/* Open without signing in                                             */
/* ------------------------------------------------------------------ */
function OpenAccessEditor() {
  const { settings, toast } = useApp();
  const confirm = useConfirm();
  const mode: GuestAccess = settings.guest_access ?? 'off';
  const [key, setKey] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    accountAction<{ key: string }>({ action: 'guest-link' }).then(({ data, error }) => {
      if (data?.key) setKey(data.key);
      else setLinkError(error ?? 'The team link could not be loaded.');
    });
  }, []);

  async function write(next: GuestAccess) {
    const { error } = await supabase.from('app_settings').update({ guest_access: next, updated_at: new Date().toISOString() }).eq('id', 1);
    if (error) toast(errorMessage(error), 'error');
    return !error;
  }
  async function choose(next: GuestAccess) {
    if (next === mode) return;
    if (next === 'anyone') {
      const ok = await confirm({
        title: 'Open the app to anyone?',
        body: 'The app’s plain address will open for anybody who finds it, including people outside the store. They would see the schedule, the leads’ names and what has been logged, and could add entries. The team link is safer: only people you give it to get in.',
        confirmLabel: 'Open to anyone',
        danger: true,
      });
      if (!ok) return;
    }
    const before = mode;
    if (!(await write(next))) return;
    toast(next === 'off' ? 'Everyone signs in now' : next === 'link' ? 'The team link opens the app without a sign-in' : 'The app opens for anyone without a sign-in', 'ok', {
      undo: async () => {
        if (await write(before)) toast('Changed back');
      },
    });
  }

  const link = key ? teamLink(key) : '';
  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      toast('Link copied');
    } catch {
      toast('Couldn’t copy by itself. Press and hold the link to copy it.', 'error');
    }
  }
  async function newLink() {
    const ok = await confirm({
      title: 'Make a new link?',
      body: 'The link you have now stops working right away, and everyone who came in through it sees the sign-in screen until they open the new one. Put the new link in your other app’s menu afterwards, and print your checklists again: the QR codes on the old printouts stop working too.',
      confirmLabel: 'Make a new link',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    const { data, error } = await accountAction<{ key: string }>({ action: 'guest-new-link' });
    setBusy(false);
    if (error || !data?.key) return toast(error ?? 'Could not make a new link.', 'error');
    noteAccount('team_link');
    setKey(data.key);
    toast('New link made. The old one no longer works.');
  }

  const options: [GuestAccess, string][] = [
    ['link', 'Best for a button in another app. Anyone who taps your team link comes straight in. The app’s plain address still asks for a sign-in, so nobody sees the store without the link or an account.'],
    ['anyone', 'No link needed: the plain address opens for anybody who finds it, including people outside the store.'],
    ['off', 'Like before: everyone signs in with their own account.'],
  ];

  return (
    <div className="setup-grid">
      <section className="card">
        <SectionIntro title="Who can open the app without signing in">
          People who come in without signing in see what the store tablet sees, and what they log is credited to the HOH Lead chosen at the
          top of the screen. Leaders can still sign in to their own account from <strong>More → Sign in</strong> to see their own scores.
        </SectionIntro>
        <div className="radio-list" role="radiogroup" aria-label="Who can open the app without signing in">
          {options.map(([value, hint]) => (
            <button key={value} role="radio" aria-checked={mode === value} className={`radio-option ${mode === value ? 'on' : ''}`} onClick={() => choose(value)}>
              <span className="radio-dot" aria-hidden="true" />
              <span><strong>{GUEST_ACCESS_LABELS[value]}</strong><small>{hint}</small></span>
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <SectionIntro title="Your team link">
          {mode === 'off'
            ? 'Not in use while everyone has to sign in. Choose “People who use the team link” to switch it on.'
            : mode === 'anyone'
              ? 'Not needed while the app is open to anyone, but it still works.'
              : 'Copy this and use it as the address of the button in your other app’s menu. Tapping it opens this app with no sign-in, and the phone remembers it from then on.'}
        </SectionIntro>
        {linkError ? (
          <p className="form-error">{linkError}</p>
        ) : !key ? (
          <div className="spinner" />
        ) : (
          <>
            <label className="field">
              <span>Team link</span>
              <input className="team-link" readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Team link" />
            </label>
            <div className="row-gap wrap">
              <button className="btn btn-primary" onClick={copy}><Icon name="file" size={18} /> Copy link</button>
              <button className="btn btn-ghost text-danger" onClick={newLink} disabled={busy}>{busy ? 'Making…' : 'Make a new link'}</button>
            </div>
            <p className="muted small team-link-note">
              The link stays in the address bar after it’s opened, so it can be copied, forwarded or added to a Home Screen from any phone or laptop and still open without a sign-in. Treat it like a key to the kitchen: share it only with your team. If it gets out, or someone leaves, make a new link and the old one stops working for everyone at once.
            </p>
          </>
        )}
      </section>

      <section className="card">
        <SectionIntro title="What people can do without signing in">The same as the store tablet, no more.</SectionIntro>
        <ul className="guest-rules small">
          <li><strong>They can</strong> use the shift tools you have switched on: checklists, cleaning, handoff, the schedule, the leaderboard.</li>
          <li><strong>They pick the HOH Lead</strong> at the top of the screen, and everything they log is credited to that lead.</li>
          <li><strong>They can’t</strong> open Setup, coaching notes or the monthly report, or see lead scores (unless you opened scores to everyone in <Link to="/setup?tab=scores">Setup → Shift Handoff &amp; ratings</Link>).</li>
          <li><strong>Leaders</strong> tap More → Sign in to see their own scores and points. Their sign-in works exactly as before.</li>
        </ul>
      </section>
    </div>
  );
}

function TeamEditor() {
  const { toast, profile: me, refreshProfile, settings } = useApp();
  const [people, setPeople] = useState<Profile[]>([]);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('profiles').select('*').order('created_at', { ascending: false }); // newest first: that's who may need another role
    if (error) toast(errorMessage(error), 'error');
    // The built-in no-sign-in account isn't a person: it is managed on its own page (Setup → Open without signing in).
    const list = ((data as Profile[]) ?? []).filter((p) => !p.is_guest);
    list.sort((a, b) => Number(b.role === 'pending') - Number(a.role === 'pending'));
    setPeople(list);
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  async function update(p: Profile, patch: Partial<Profile>, ok: string) {
    const { error } = await supabase.from('profiles').update(patch).eq('id', p.id);
    if (error) return toast(errorMessage(error), 'error');
    toast(ok);
    if (p.id === me?.id) refreshProfile();
    load();
  }

  const newAs: SignupRole = settings.signup_role;
  const pending = newAs === 'pending' ? people.filter((p) => p.role === 'pending').length : 0;
  async function chooseNewAs(next: SignupRole, undoing = false) {
    if (next === newAs && !undoing) return;
    const { error } = await supabase.from('app_settings').update({ signup_role: next, updated_at: new Date().toISOString() }).eq('id', 1);
    if (error) return toast(errorMessage(error), 'error');
    if (undoing) return toast('Changed back');
    toast(next === 'team_member' ? 'New accounts come right in as a Team Member' : 'New accounts wait until you give them a role', 'ok', { undo: () => chooseNewAs(newAs, true) });
  }
  const [settingPassword, setSettingPassword] = useState<Profile | null>(null);
  const [coding, setCoding] = useState<Profile | null>(null);
  const confirm = useConfirm();
  const [methods, setMethods] = useState<Record<string, { email: string | null; passkeys: number | null }>>({});

  const loadMethods = useCallback(async () => {
    const { data } = await accountAction<{ people: { userId: string; email: string | null; passkeys: number | null }[] }>({ action: 'team' });
    if (data) setMethods(Object.fromEntries(data.people.map((p) => [p.userId, { email: p.email, passkeys: p.passkeys }])));
  }, []);
  useEffect(() => {
    loadMethods();
  }, [loadMethods]);

  const admins = people.filter((p) => p.is_admin && p.role !== 'pending').length;

  async function setAdmin(p: Profile, on: boolean) {
    const name = p.full_name || 'this person';
    if (on) {
      const ok = await confirm({
        title: `Make ${name} an admin?`,
        body: 'Admins can open Setup and change the app for everyone: store settings, what the team sees, team accounts and roles, HOH Leads, checklists, cleaning tasks, points, and who sees lead scores.',
        confirmLabel: 'Make admin',
      });
      if (ok) update(p, { is_admin: true }, `${name} is now an admin`);
    } else {
      if (admins <= 1) return toast('There must be at least one admin. Make someone else an admin first.', 'error');
      const self = p.id === me?.id;
      const ok = await confirm({
        title: self ? 'Stop being an admin?' : `Remove ${name} as admin?`,
        body: self ? 'You will lose access to Setup right away. Another admin can switch it back on.' : `${name} keeps their role but can't change the app's setup anymore.`,
        confirmLabel: self ? 'Stop being an admin' : 'Remove admin',
        danger: true,
      });
      if (ok) update(p, { is_admin: false }, self ? 'You are no longer an admin' : `${name} is no longer an admin`);
    }
  }

  function setRole(p: Profile, role: Role) {
    const name = p.full_name || 'User';
    // A shared device or someone without access can't configure the app.
    const dropAdmin = p.is_admin && (role === 'pending' || role === 'kitchen');
    if (dropAdmin && admins <= 1) return toast('There must be at least one admin. Make someone else an admin first.', 'error');
    update(p, dropAdmin ? { role, is_admin: false } : { role }, `${name} is now ${ROLE_LABELS[role]}${dropAdmin ? ' (admin switched off)' : ''}`);
  }

  async function deleteAccount(p: Profile) {
    const name = p.full_name || 'this account';
    const ok = await confirm({
      title: `Delete ${name}?`,
      body: 'Their sign-in, passkeys and profile are removed for good. Checklists, waste entries, notes, handoffs and ratings they logged stay, with their name on them. To pause someone instead, set their role to "No access".',
      confirmLabel: 'Delete account',
      danger: true,
    });
    if (!ok) return;
    const { error } = await accountAction({ action: 'delete-user', userId: p.id });
    if (error) return toast(error, 'error');
    noteAccount('deleted', p.id);
    toast(`Deleted ${name}`);
    load();
    loadMethods();
  }

  async function removePasskeys(p: Profile) {
    if (!(await confirm({ title: `Remove ${p.full_name || 'their'}'s passkeys?`, body: 'Use this if a phone or tablet is lost or replaced. They will need a sign-in code to set up a new passkey.', confirmLabel: 'Remove passkeys', danger: true }))) return;
    const { data, error } = await accountAction<{ removed: number }>({ action: 'remove-passkeys', userId: p.id });
    if (error) return toast(error, 'error');
    noteAccount('passkeys', p.id);
    toast(`Removed ${data?.removed ?? 0} passkey${data?.removed === 1 ? '' : 's'}`);
    loadMethods();
  }

  const newOptions: [SignupRole, string][] = [
    ['team_member', 'Nobody has to ask. The change log says who joined, and you change their role below whenever you want. Anyone who finds the app’s address can make an account, so look at the change log now and then.'],
    ['pending', 'They see a “No access yet” screen, and Needs attention on your Home says someone is waiting.'],
  ];

  return (
    <div className="stack">
    <section className="card">
      <SectionIntro title="When someone makes an account">
        Everyone who joins is in <Link to="/setup?tab=log">Setup → Change log</Link>, either way.
      </SectionIntro>
      <div className="radio-list" role="radiogroup" aria-label="When someone makes an account">
        {newOptions.map(([value, hint]) => (
          <button key={value} role="radio" aria-checked={newAs === value} className={`radio-option ${newAs === value ? 'on' : ''}`} onClick={() => chooseNewAs(value)}>
            <span className="radio-dot" aria-hidden="true" />
            <span><strong>{SIGNUP_ROLE_LABELS[value]}</strong><small>{hint}</small></span>
          </button>
        ))}
      </div>
    </section>
    <section className="card">
      <SectionIntro title="Everyone with a sign-in">
        Use "Shared Kitchen Device" for the store tablet's login. Set someone to "No access" to remove their access.
        Switch on <strong>Admin</strong> for the people who should configure the app; a role alone (even Director) doesn't open Setup.
        Everyone signs in with a passkey. For a new or replaced phone or tablet, give the person a one-time sign-in code.
        People who open the app without signing in don’t have an account here: see <Link to="/setup?tab=open">Setup → Open without signing in</Link>.
      </SectionIntro>
      {pending > 0 && <div className="banner banner-warn"><Icon name="alert" /> {pending} {pending === 1 ? 'person is' : 'people are'} waiting for a role.</div>}
      <ul className="edit-list">
        {people.map((p) => (
          <li key={p.id} className={p.role === 'pending' ? 'highlight' : ''}>
            <div className="person">
              <span className="avatar" aria-hidden="true">{(p.full_name || '?').slice(0, 1).toUpperCase()}</span>
              <div className="grow">
                <InlineText label="Name" value={p.full_name || ''} onSave={(full_name) => update(p, { full_name }, 'Name updated')} />
                <div className="muted small person-meta">
                  Joined {new Date(p.created_at).toLocaleDateString('en-US')}
                  {p.id === me?.id && <span className="pill">You</span>}
                  {p.is_admin && p.role !== 'pending' && <span className="pill pill-admin"><Icon name="gear" size={12} /> Admin</span>}
                  {methods[p.id] && (
                    <span className="signin-methods">
                      {methods[p.id].passkeys ? (
                        <span className="pill pill-ok"><Icon name="key" size={12} /> {methods[p.id].passkeys} passkey{methods[p.id].passkeys === 1 ? '' : 's'}</span>
                      ) : (
                        <span className="pill pill-warn">No passkey yet</span>
                      )}
                      {methods[p.id].email && <span className="pill">Email</span>}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="person-access">
              <select value={p.role} onChange={(e) => setRole(p, e.target.value as Role)} aria-label={`Role for ${p.full_name}`}>
                {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
                  <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                ))}
              </select>
              <label
                className={`toggle ${p.is_admin ? 'toggle-on toggle-admin' : ''} ${p.role === 'pending' || p.role === 'kitchen' ? 'toggle-disabled' : ''}`}
                title={p.role === 'pending' ? 'Give them a role first' : p.role === 'kitchen' ? 'The shared kitchen device can’t be an admin' : 'Admins can open Setup and change the app for everyone'}
              >
                <input
                  type="checkbox"
                  checked={!!p.is_admin}
                  disabled={p.role === 'pending' || p.role === 'kitchen'}
                  onChange={(e) => setAdmin(p, e.target.checked)}
                  aria-label={`Admin: ${p.full_name || 'this person'} can configure the app`}
                />
                <span className="toggle-track" aria-hidden="true"><span /></span>
                <span>Admin</span>
              </label>
            </div>
            <div className="person-actions">
              <button className="btn btn-ghost btn-sm" onClick={() => setCoding(p)}>
                <Icon name="key" size={16} /> Sign-in code
              </button>
              {p.id !== me?.id && methods[p.id]?.email && (
                <button className="btn btn-ghost btn-sm" onClick={() => setSettingPassword(p)}>Set password</button>
              )}
              {p.id !== me?.id && (methods[p.id]?.passkeys ?? 0) > 0 && (
                <button className="btn btn-ghost btn-sm text-danger" onClick={() => removePasskeys(p)}>Remove passkeys</button>
              )}
              {p.id !== me?.id && (
                <button className="btn btn-ghost btn-sm text-danger" onClick={() => deleteAccount(p)}>
                  <Icon name="trash" size={16} /> Delete account
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {settingPassword && <SetPasswordModal person={settingPassword} onClose={() => setSettingPassword(null)} />}
      {coding && <SignInCodeModal person={coding} onClose={() => setCoding(null)} />}
    </section>
    </div>
  );
}

function SignInCodeModal({ person, onClose }: { person: Profile; onClose: () => void }) {
  const { toast } = useApp();
  const [result, setResult] = useState<{ code: string; expires_at: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function make() {
    setBusy(true);
    const { data, error } = await accountAction<{ code: string; expires_at: string }>({ action: 'code-create', userId: person.id });
    setBusy(false);
    if (error || !data) return toast(error ?? 'Could not make a code', 'error');
    noteAccount('signin_code', person.id);
    setResult(data);
  }

  return (
    <Modal title={`Sign-in code for ${person.full_name || 'this person'}`} onClose={onClose}>
      {result ? (
        <>
          <div className="temp-password code-display">
            <code>{result.code}</code>
          </div>
          <ol className="code-steps">
            <li>On the new phone or tablet, open the app.</li>
            <li>Tap <strong>I have a sign-in code</strong> and enter this code.</li>
            <li>Tap <strong>Save passkey</strong> when the app asks.</li>
          </ol>
          <p className="muted small">Works once, until {new Date(result.expires_at).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', hour12: true })}. Making a new code cancels this one. Give it to them in person.</p>
          <button className="btn btn-primary btn-block" onClick={onClose}>Done</button>
        </>
      ) : (
        <>
          <p className="muted">
            A one-time code lets {person.full_name || 'them'} sign in on a new or replaced device and save a passkey there. For the store tablet, make a code for the Shared Kitchen Device account.
          </p>
          <button className="btn btn-primary btn-block" onClick={make} disabled={busy}>
            <Icon name="key" size={18} /> {busy ? 'Making code…' : 'Make a sign-in code'}
          </button>
        </>
      )}
    </Modal>
  );
}

/** Easy to read aloud or type: no look-alike characters (0/O, 1/l/I). */
function suggestPassword() {
  const words = ['Biscuit', 'Pickle', 'Waffle', 'Nugget', 'Lemon', 'Sunny', 'Maple', 'Honey', 'Pepper', 'Kale'];
  const n = new Uint32Array(2);
  crypto.getRandomValues(n);
  return `${words[n[0] % words.length]}-${2000 + (n[1] % 7999)}`;
}

/** Account changes made by a server function: tell the change log which one (the database fills in who). */
const noteAccount = (action: 'password' | 'passkeys' | 'signin_code' | 'team_link' | 'deleted', person?: string) => {
  supabase.rpc('note_account_change', { p_action: action, p_person: person ?? null }).then(({ error }) => { if (error) console.warn('change log', error.message); });
};

function SetPasswordModal({ person, onClose }: { person: Profile; onClose: () => void }) {
  const { toast } = useApp();
  const [password, setPassword] = useState(suggestPassword);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  async function save() {
    if (password.length < 6) return toast('Use at least 6 characters', 'error');
    setSaving(true);
    const { error } = await supabase.functions.invoke('set-password', { body: { userId: person.id, password } });
    setSaving(false);
    if (error) {
      let message = errorMessage(error);
      try {
        const ctx = (error as { context?: Response }).context;
        if (ctx) message = (await ctx.json()).error ?? message;
      } catch {
        /* keep the generic message */
      }
      return toast(message, 'error');
    }
    noteAccount('password', person.id);
    setDone(true);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      toast('Password copied');
    } catch {
      toast('Copy it from the box above', 'error');
    }
  }

  return (
    <Modal title={`Set a password for ${person.full_name || 'this person'}`} onClose={onClose}>
      {done ? (
        <>
          <div className="done-banner"><Icon name="done" size={18} /> Password set. Give it to {person.full_name || 'them'} in person.</div>
          <div className="temp-password">
            <code>{password}</code>
            <button className="btn btn-ghost btn-sm" onClick={copy}>Copy</button>
          </div>
          <p className="muted small">They sign in with their email and this password, then can change it in Account.</p>
          <button className="btn btn-primary btn-block" onClick={onClose}>Done</button>
        </>
      ) : (
        <>
          <p className="muted">Use this when someone forgets their password. Their old password stops working right away.</p>
          <label className="field">
            <span>Temporary password</span>
            <div className="row-gap">
              <input value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" spellCheck={false} aria-label="Temporary password" />
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPassword(suggestPassword())}>New one</button>
            </div>
          </label>
          <button className="btn btn-primary btn-block" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Set password'}</button>
        </>
      )}
    </Modal>
  );
}
