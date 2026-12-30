/**
 * Demo mode: an in-browser stand-in for the Supabase client, with sample data.
 * Used for the shareable preview build (VITE_DEMO=1). It mirrors the database's
 * rules closely enough to show how the real app behaves: HOH Lead attribution,
 * role permissions, one check per item per day, open/resolved issues.
 */
import { addDays, localDate, weekStart } from './dates';
import { dayOf } from './days';
import { isClosed, monthSlots, taskDay, openDay, openMonth } from './handoff';
import { hennyName } from './hennyName';
import { DEFAULT_SETTINGS, type Fryer } from './types';

type Row = Record<string, any>;
type Db = Record<string, Row[]>;
type Result = { data: any; error: { message: string; code?: string } | null };

const DB_KEY = 'hoh.demo.db.v15';
const SESSION_KEY = 'hoh.demo.session.v1';

export const DEMO_ACCOUNTS = [
  { email: 'guest@demo', label: 'No sign-in (team link)', hint: 'What someone sees when they open the app from the team link: like the store tablet, with a Sign in button in More' },
  { email: 'kitchen@demo', label: 'Store tablet', hint: 'Shared kitchen device: pick a HOH Lead, entries get their name' },
  { email: 'director@demo', label: 'Director + Admin', hint: 'Sees the lead score record and configures the app: Setup and team accounts' },
  { email: 'lead@demo', label: 'HOH Lead (Jordan)', hint: "Jordan's own account, linked to the Jordan lead. Can't see scores unless an admin allows it" },
  { email: 'member@demo', label: 'Team member', hint: 'Personal account: entries get their own name' },
];

const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);

function minutesAgo(m: number) {
  return new Date(Date.now() - m * 60000).toISOString();
}

/* Sample pictures for the demo (drawn, so nothing is downloaded). */
function svgUrl(svg: string) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
function sampleSetupPhoto(title: string, hue: number) {
  return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
  <rect width="800" height="600" fill="hsl(${hue},18%,86%)"/>
  <rect y="360" width="800" height="240" fill="hsl(${hue},10%,70%)"/>
  <rect x="60" y="250" width="680" height="120" rx="10" fill="#cfd6de" stroke="#9aa5b1" stroke-width="4"/>
  ${[0, 1, 2, 3].map((i) => `<rect x="${90 + i * 160}" y="200" width="130" height="70" rx="8" fill="hsl(${hue + i * 40},60%,62%)" stroke="#5a6680" stroke-width="3"/>`).join('')}
  <rect x="90" y="400" width="220" height="140" rx="8" fill="#e9ecef" stroke="#9aa5b1" stroke-width="4"/>
  <rect x="490" y="400" width="220" height="140" rx="8" fill="#e9ecef" stroke="#9aa5b1" stroke-width="4"/>
  <rect x="0" y="0" width="800" height="70" fill="rgba(23,32,51,.75)"/>
  <text x="24" y="46" font-family="Arial, sans-serif" font-size="30" font-weight="700" fill="#fff">${title}</text>
  <text x="776" y="46" text-anchor="end" font-family="Arial, sans-serif" font-size="22" fill="#fff">Sample photo</text>
</svg>`);
}
function sampleChecklist(position: string, tasks: string[]) {
  return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="850" height="1100" viewBox="0 0 850 1100">
  <rect width="850" height="1100" fill="#fffdf7"/>
  <rect x="50" y="50" width="750" height="110" fill="#e63946"/>
  <text x="80" y="118" font-family="Arial, sans-serif" font-size="44" font-weight="800" fill="#fff">${position.toUpperCase()}</text>
  <text x="770" y="118" text-anchor="end" font-family="Arial, sans-serif" font-size="24" fill="#fff">Position checklist</text>
  ${tasks.map((t, i) => `<rect x="80" y="${215 + i * 78}" width="36" height="36" rx="4" fill="none" stroke="#172033" stroke-width="3"/>
  <text x="140" y="${243 + i * 78}" font-family="Arial, sans-serif" font-size="28" fill="#172033">${t}</text>
  <line x1="80" y1="${275 + i * 78}" x2="770" y2="${275 + i * 78}" stroke="#d6dbe3" stroke-width="2"/>`).join('')}
  <text x="80" y="1040" font-family="Arial, sans-serif" font-size="22" fill="#5a6680">Sample of a scanned paper checklist</text>
</svg>`);
}

/** Files the demo "stores": seeded drawings plus anything uploaded this visit. */
const demoFiles = new Map<string, string>();

function seed(): Db {
  const today = localDate();
  const closed = DEFAULT_SETTINGS.closed_days;
  const yesterday = openDay(today, -1, closed); // the last day the store was open
  const now = new Date().toISOString();
  const pmStarted = new Date().getHours() >= 14;

  const profiles: Row[] = [
    { id: 'u-kitchen', email: 'kitchen@demo', full_name: 'Store Kitchen', role: 'kitchen', is_admin: false, created_at: minutesAgo(60 * 24 * 30) },
    // The built-in account shared by everyone who opens the app without signing in.
    { id: 'u-guest', email: 'guest@demo', full_name: 'Team (no sign-in)', role: 'kitchen', is_admin: false, is_guest: true, created_at: minutesAgo(60 * 24 * 2) },
    { id: 'u-director', email: 'director@demo', full_name: 'Alex Rivera', role: 'director', is_admin: true, created_at: minutesAgo(60 * 24 * 40) },
    { id: 'u-member', email: 'member@demo', full_name: 'Sam Lee', role: 'team_member', is_admin: false, created_at: minutesAgo(60 * 24 * 10) },
    { id: 'u-lead', email: 'lead@demo', full_name: 'Jordan Ellis', role: 'lead', is_admin: false, created_at: minutesAgo(60 * 24 * 60) },
    { id: 'u-new', email: 'new@demo', full_name: 'Riley Brooks', role: 'team_member', is_admin: false, created_at: minutesAgo(90) },
  ];

  const leads: Row[] = ['Jordan', 'Taylor', 'Morgan', 'Avery'].map((name, i) => ({
    id: `lead-${i + 1}`, name, active: true, sort_order: i + 1, created_at: now, profile_id: i === 0 ? 'u-lead' : null, closing_only: false,
  }));

  const templateDefs: [string, string, string[]][] = [
    ['AM Opening', 'AM', [
      'Turn on fryers and verify oil level', 'Check walk-in cooler and freezer temps', 'Calibrate thermometers',
      'Verify thawed product for today', 'Set up and test sanitizer buckets', 'Stock line with packaging and supplies',
    ]],
    ['Shift Swap', 'AM', [
      'Filter fryers', 'Restock breading station', 'Change sanitizer buckets', 'Check hold times and discard expired product',
      'Walk every station with the PM HOH Lead', 'Upload shift swap photos',
    ]],
    ['PM Close', 'PM', [
      'Filter and cover fryers', 'Break down and clean breading table', 'Wrap, label and date all product',
      'Clean and sanitize all prep surfaces', 'Final walk-in temp check', 'Sweep and mop floors', 'Upload close-out photos',
    ]],
    ['Weekly Deep Clean', 'Any', ['Clean hood filters', 'Delime dish machine', 'Clean walk-in shelving', 'Clean behind and under equipment']],
  ];
  const templates: Row[] = [];
  const items: Row[] = [];
  templateDefs.forEach(([name, shift, labels], ti) => {
    const id = `tpl-${ti + 1}`;
    templates.push({ id, name, shift, frequency: shift === 'Any' ? 'weekly' : 'daily', part: ({ 'AM Opening': 'opening', 'Shift Swap': 'shift-change', 'PM Close': 'closing' } as Record<string, string>)[name] ?? null, start_time: null, sort_order: ti + 1, active: true, created_at: now });
    labels.forEach((label, li) => items.push({ id: `${id}-item-${li + 1}`, template_id: id, label, sort_order: li + 1, active: true, created_at: now }));
  });

  // The big tasks of the close, with what goes into them folded away.
  ['Sides and top wiped', 'Shelf underneath', 'Bins to dish'].forEach((label, i) => items.push({ id: `tpl-3-sub-${i + 1}`, template_id: 'tpl-3', parent_id: 'tpl-3-item-1', label, sort_order: 100 + i, active: true, created_at: now }));

  const checks: Row[] = [];
  const check = (tpl: number, item: number, date: string, by: string, leadId: string | null, mins: number) =>
    checks.push({
      id: uid(), template_id: `tpl-${tpl}`, item_id: `tpl-${tpl}-item-${item}`, check_date: date,
      checked_at: minutesAgo(mins), user_id: leadId ? 'u-kitchen' : 'u-member', lead_id: leadId, performed_by_name: by,
    });
  for (let i = 1; i <= 5; i++) check(1, i, today, 'Jordan', 'lead-1', 400 - i * 6);
  check(2, 1, today, 'Jordan', 'lead-1', 120);
  for (const [tpl, n] of [[1, 6], [2, 6], [3, 7]] as const) for (let i = 1; i <= n; i++) check(tpl, i, yesterday, tpl === 3 ? 'Avery' : 'Morgan', tpl === 3 ? 'lead-4' : 'lead-3', 60 * 20 + i);
  check(4, 1, weekStart(today), 'Avery', 'lead-4', 60 * 30);

  const wasteItems: Row[] = [
    ['Filets', 'each'], ['Spicy Filets', 'each'], ['Nuggets', 'each'], ['Strips', 'each'], ['Grilled Filets', 'each'],
    ['Grilled Nuggets', 'each'], ['Waffle Fries', 'orders'], ['Mac & Cheese', 'pans'], ['Buns', 'each'],
    ['Biscuits', 'each'], ['Hash Browns', 'orders'], ['Raw Chicken', 'lbs'],
  ].map(([name, unit], i) => ({ id: `wi-${i + 1}`, name, default_unit: unit, sort_order: i + 1, active: true, created_at: now }));

  const waste: Row[] = [];
  const w = (date: string, mins: number, shift: string, item: string, qty: number, unit: string, reason: string, by: string, lead: string | null, notes: string | null = null) =>
    waste.push({ id: uid(), logged_at: minutesAgo(mins), log_date: date, shift, item_name: item, quantity: qty, unit, reason, notes, user_id: lead ? 'u-kitchen' : 'u-member', lead_id: lead, performed_by_name: by });
  w(today, 380, 'AM', 'Biscuits', 6, 'each', 'Overproduction', 'Jordan', 'lead-1');
  w(today, 200, 'AM', 'Nuggets', 16, 'each', 'Hold time expired', 'Jordan', 'lead-1');
  w(today, 170, 'AM', 'Filets', 2, 'each', 'Dropped / contaminated', 'Sam Lee', null, 'Dropped during rush');
  w(yesterday, 60 * 22, 'PM', 'Mac & Cheese', 1, 'pans', 'Overproduction', 'Avery', 'lead-4');

  const equipment: Row[] = [
    ['Kitchen (general)', 'Other'], ['Fryer 1', 'Fryer'], ['Fryer 2', 'Fryer'], ['Fryer 3', 'Fryer'], ['Fryer 4', 'Fryer'],
    ['Grill', 'Cooking'], ['Holding Cabinet', 'Holding'], ['Breading Table', 'Prep'], ['Walk-in Cooler', 'Refrigeration'],
    ['Walk-in Freezer', 'Refrigeration'], ['Dish Machine', 'Cleaning'], ['Ice Machine', 'Other'],
  ].map(([name, category], i) => ({ id: `eq-${i}`, name, category, sort_order: i, active: true, created_at: now }));

  const logs: Row[] = [];
  const note = (eq: number, mins: number, shift: string, by: string, lead: string | null, text: string, extra: Row = {}) =>
    logs.push({
      id: uid(), equipment_id: `eq-${eq}`, log_type: 'issue', notes: text, status: 'open', photo_path: null,
      logged_at: minutesAgo(mins), log_date: localDate(new Date(Date.now() - mins * 60000)), shift,
      user_id: lead ? 'u-kitchen' : 'u-member', lead_id: lead, performed_by_name: by,
      resolved_at: null, resolved_by_name: null, resolution_notes: null, ...extra,
    });
  demoFiles.set('demo/fryer3.svg', sampleSetupPhoto('Fryer 3 temperature display', 10));
  note(3, 110, 'AM', 'Sam Lee', null, "Fryer 3 is slow to come back up to temp after a drop. Tech is scheduled for Tuesday.", { photo_path: 'demo/fryer3.svg' });
  note(0, 60 * 18, 'PM', 'Avery', 'lead-4', 'Hand sink by the breading table drains slowly.');
  note(11, 60 * 26, 'PM', 'Morgan', 'lead-3', 'Ice is coming out cloudy. Filter may need changing.');
  note(9, 60 * 30, 'AM', 'Morgan', 'lead-3', 'Door gasket torn on the left side.', {
    status: 'resolved', resolved_at: minutesAgo(60 * 4), resolved_by_name: 'Alex Rivera', resolution_notes: 'Replaced gasket',
  });

  // Shift handoffs and lead ratings: eight weeks of AM/PM shifts. Each lead has a steady pattern
  // (Avery strong, Jordan solid, Taylor improving, Morgan slipping) so the Lead Scores page has a story.
  const handoffs: Row[] = [];
  const photos: Row[] = [];
  const ratings: Row[] = [];
  let seedN = 20261114;
  const rand = () => {
    seedN = (seedN * 1664525 + 1013904223) % 4294967296;
    return seedN / 4294967296;
  };
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  ['Breading table', 'Fry station', 'Walk-in cooler'].forEach((title, i) => demoFiles.set(`demo/generic-${i}.svg`, sampleSetupPhoto(title, 190 + i * 40)));
  const leadIds = { Jordan: 'lead-1', Taylor: 'lead-2', Morgan: 'lead-3', Avery: 'lead-4' } as const;
  type LeadName = keyof typeof leadIds;
  const DAYS = 56;
  const meanFor = (name: LeadName, t: number) => ({ Avery: 4.6, Jordan: 4.2, Taylor: 3.2 + 0.9 * t, Morgan: 4.3 - 1.0 * t })[name];
  const submitP: Record<LeadName, number> = { Avery: 0.97, Jordan: 0.94, Taylor: 0.9, Morgan: 0.85 };
  const COMMENTS: Record<number, string[]> = {
    5: ['Best setup all week. Thank you!', 'Everything stocked, labeled and wiped down.', 'Spotless line. Walked right into service.'],
    4: ['Clean line, just restock the sauces next time.', 'Good setup. Breading was a little low.', 'Solid. Fryer 2 still needed filtering.'],
    3: ["Fryers weren't filtered.", 'Prep was behind when we came in.', 'Okay, but the walk-in was messy.'],
    2: ['Line not stocked and trash was full.', 'No labels on product in the walk-in.', 'Breading table was not broken down.'],
    1: ['Nothing was set up for us.', 'Had to close down the line to restock.'],
  };
  const leadFor = (daysAgo: number, shift: 'AM' | 'PM'): LeadName =>
    shift === 'AM' ? (daysAgo % 2 === 0 ? 'Jordan' : 'Taylor') : daysAgo % 9 === 4 ? 'Taylor' : daysAgo % 2 === 0 ? 'Avery' : 'Morgan';
  const at = (date: string, h: number, m: number) => {
    const [y, mo, d] = date.split('-').map(Number);
    return new Date(y, mo - 1, d, h, m).toISOString();
  };
  const SPECIAL: Record<string, { notes: string; pics: string[] }> = {
    [`${yesterday}|AM`]: { notes: 'Breading station fully stocked. We ran low on spicy breading, more is thawing.', pics: ['Breading table', 'Fry station'] },
    [`${yesterday}|PM`]: { notes: 'Closed clean. Fryer 3 still slow, left a kitchen note.', pics: ['Breading table after close', 'Fryers covered', 'Walk-in'] },
    [`${today}|AM`]: { notes: 'Busy lunch. Prep is caught up, filets thawing for dinner.', pics: ['Breading table', 'Fry station'] },
  };
  // The shift right before the current one is left unrated so the rating card shows.
  const unratedKey = pmStarted ? `${today}|AM` : `${yesterday}|PM`;
  const slots: { date: string; shift: 'AM' | 'PM'; daysAgo: number }[] = [];
  for (let daysAgo = DAYS; daysAgo >= 1; daysAgo--) if (!isClosed(addDays(today, -daysAgo), closed)) for (const sh of ['AM', 'PM'] as const) slots.push({ date: addDays(today, -daysAgo), shift: sh, daysAgo });
  if (pmStarted && !isClosed(today, closed)) slots.push({ date: today, shift: 'AM', daysAgo: 0 });
  slots.forEach((slot, idx) => {
    const name = leadFor(slot.daysAgo, slot.shift);
    const key = `${slot.date}|${slot.shift}`;
    const special = SPECIAL[key];
    const submitted = !!special || rand() < submitP[name];
    const [eh, em] = slot.shift === 'AM' ? [13, 50] : [22, 40];
    const id = uid();
    const h: Row = {
      id, shift_date: slot.date, shift: slot.shift, lead_id: leadIds[name], lead_name: name,
      notes: special?.notes ?? null, notes_by_name: special ? name : null, notes_at: special ? at(slot.date, eh, em) : null,
      submitted_at: submitted ? at(slot.date, eh, em) : null, submitted_by_name: submitted ? name : null,
      rated_by_name: null, rated_at: null, created_at: at(slot.date, eh - 8, 0),
    };
    handoffs.push(h);
    if (submitted) {
      const pics = special?.pics ?? Array.from({ length: 1 + Math.floor(rand() * 3) }, (_, i) => `generic-${i}`);
      pics.forEach((p, i) => {
        let path = `demo/${p}.svg`;
        if (special) {
          path = `demo/${slot.date}-${slot.shift}-${i}.svg`;
          demoFiles.set(path, sampleSetupPhoto(p, 200 + i * 35));
        }
        photos.push({ id: uid(), handoff_id: id, path, user_id: 'u-kitchen', uploaded_by_name: name, created_at: at(slot.date, eh, em - 5) });
      });
    }
    // The incoming shift's lead rates it (never their own shift).
    const next = slots[idx + 1];
    if (!next || key === unratedKey) return;
    const incoming = leadFor(next.daysAgo, next.shift);
    if (incoming === name || rand() > 0.9) return;
    const t = 1 - slot.daysAgo / DAYS;
    const rating = Math.max(1, Math.min(5, Math.round(meanFor(name, t) + (rand() - 0.5) * 1.8)));
    const ratedAt = slot.shift === 'AM' ? at(slot.date, 14, 20) : at(addDays(slot.date, 1), 5, 35);
    ratings.push({
      handoff_id: id, rating, comment: rand() < 0.45 ? pick(COMMENTS[rating]) : null,
      rated_by_user: 'u-kitchen', rated_by_lead: leadIds[incoming], rated_by_name: incoming, rated_at: ratedAt,
    });
    Object.assign(h, { rated_by_name: incoming, rated_at: ratedAt });
  });

  const positions: Row[] = ['Breading', 'Fries', 'Machines', 'Prep', 'Grill', 'Dish'].map((name, i) => ({
    id: `pos-${i + 1}`, name, description: null, sort_order: i + 1, active: true, created_at: now,
  }));
  // The closing checklists of the positions, in their own area.
  positions.push(...['Breading', 'Fries', 'Dish'].map((name, i) => ({ id: `cpos-${i + 1}`, name, description: null, sort_order: i + 1, active: true, closing: true, created_at: now })));
  positions[0].description = 'Laminated copy hangs above the breading table.';
  const positionFiles: Row[] = [];
  const attach = (pos: number, name: string, tasks: string[]) => {
    const path = `demo/position-${pos}.svg`;
    demoFiles.set(path, sampleChecklist(name, tasks));
    positionFiles.push({ id: uid(), position_id: `pos-${pos}`, path, file_name: `${name} checklist`, content_type: 'image/svg+xml', created_at: now });
  };
  attach(1, 'Breading', ['Sanitize table and bins', 'Sift breading every 30 min', 'Check filet temps', 'Rotate product FIFO', 'Change gloves between tasks', 'Wipe down at swap']);
  attach(2, 'Fries', ['Check oil level and color', 'Salt station stocked', 'Hold time timers on', 'Restock boxes and bags', 'Wipe the fry dump', 'Filter at swap']);

  const positionTasks: Row[] = ['Sanitize table and bins', 'Sift breading', 'Restock gloves and bags', 'Wipe down for the next shift'].map((label, i) => ({
    id: `ptask-${i + 1}`, position_id: 'pos-1', part: ['opening', 'opening', 'shift-change', null][i], parent_id: null, label, sort_order: i + 1, active: true, created_at: now,
  }));
  ['Table top and legs', 'Bins and lids'].forEach((label, i) => positionTasks.push({ id: `ptask-sub-${i + 1}`, position_id: 'pos-1', part: 'opening', parent_id: 'ptask-1', label, sort_order: 20 + i, active: true, created_at: now }));

  ['Empty and wash the breading bins', 'Wrap the filets and date them', 'Sanitize the table'].forEach((label, i) => positionTasks.push({ id: `cptask-${i + 1}`, position_id: 'cpos-1', part: null, parent_id: null, label, sort_order: i + 1, active: true, created_at: now }));

  const cleaningTasks: Row[] = ([
    ['Sweep and mop the kitchen floor', 'Floors & drains', 1, [], 'PM'], ['Degrease the hood filters', 'Hoods', 7, [1], 'PM'],
    ['Scrub the floor drains', 'Floors & drains', 7, [2, 5], 'PM'], ['Wipe walk-in cooler shelves', 'Walk-in', 7, [], 'AM'],
    ['Wash the walls behind the line', 'Kitchen', 30, [], 'PM'], ['Clean behind the fryers', 'Fryers', 30, [], 'PM'], ['Delime the dish machine', 'Dish', 30, [], 'PM'],
  ] as [string, string, number, number[], string][]).map(([name, area, every_days, days, shift], i) => ({
    id: `clean-${i + 1}`, name, area, every_days, days, checklist_ids: i < 3 ? ['tpl-3'] : [], shift, requires_photo: false, sort_order: i + 1, active: true, created_at: minutesAgo(60 * 24 * 60),
    instructions: i === 0 ? '1. Move the racks and bins out of the way\n2. Sweep under every table, all the way to the wall\n3. Mop with hot water and floor cleaner:\n- Wring the mop out well\n- Change the water when it looks dirty\n4. Put everything back' : null, monthly: i >= 4, month_slot: null,
  }));
  // The monthly ones each have their day: yesterday's (done), today's and one later on.
  const slotToday = Math.max(1, openMonth(today, [0]).filter((d) => d <= today).length);
  cleaningTasks[4].month_slot = slotToday;
  cleaningTasks[5].month_slot = slotToday > 3 ? slotToday - 3 : slotToday + 2;
  cleaningTasks[6].month_slot = slotToday > 1 ? slotToday - 1 : slotToday + 1;
  const cleaningLogs: Row[] = [{ id: uid(), task_id: 'clean-1', done_on: yesterday, done_at: minutesAgo(60 * 20), shift: 'PM', photo_path: null, user_id: 'u-kitchen', lead_id: 'lead-4', performed_by_name: 'Avery' }];
  // One monthly task was done earlier this month (on the 1st there is no earlier).
  if (yesterday.slice(0, 7) === today.slice(0, 7)) cleaningLogs.push({ id: uid(), task_id: 'clean-7', done_on: yesterday, done_at: minutesAgo(60 * 20), shift: 'PM', photo_path: null, user_id: 'u-kitchen', lead_id: 'lead-4', performed_by_name: 'Avery' });

  const cleaningCrew: Row[] = ([['Riley', [1, 4]], ['Casey', [2]], ['Quinn', [3]], ['Drew', [5, 6]]] as [string, number[]][]).map(([name, days], i) => ({ id: `crew-${i + 1}`, name, days, lead_id: name === 'Casey' ? 'lead-2' : `closer-${i + 1}`, sort_order: i + 1, active: true, created_at: now }));
  // Casey's stand-in is Taylor, an HOH Lead; the others only close.
  cleaningCrew[1].name = 'Taylor';
  for (const c of cleaningCrew) if (c.lead_id !== 'lead-2') leads.push({ id: c.lead_id, name: c.name, active: true, sort_order: 20, created_at: now, profile_id: null, closing_only: true });
  cleaningTasks[0].time_block = 2;
  cleaningTasks[1].time_block = 1;
  // Two weeks of who was on the nightly job; Casey missed theirs.
  const cleaningPlan: Row[] = [];
  for (let i = 1; i <= 14; i++) {
    const day = addDays(today, -i);
    const c = cleaningCrew.find((m) => m.days.includes(dayOf(day)));
    if (!c) continue;
    cleaningPlan.push({ id: uid(), work_date: day, task_id: 'clean-1', crew_id: c.id, crew_name: c.name });
    if (c.name !== 'Taylor' && day !== yesterday) cleaningLogs.push({ id: uid(), task_id: 'clean-1', done_on: day, done_at: minutesAgo(60 * 24 * i), shift: 'PM', photo_path: null, user_id: 'u-kitchen', lead_id: 'lead-4', performed_by_name: 'Avery' });
  }

  const nightPhotos: Row[] = [];
  const lastNight = openDay(today, -1, [0]);
  const shot = (kind: string, i: number, extra: Row = {}) => nightPhotos.push({ id: uid(), kind, log_date: lastNight, shift: 'PM', path: `demo/${kind}-${i}.jpg`, note: null, spot: null, task_id: null, user_id: 'u-kitchen', lead_id: 'lead-4', performed_by_name: 'Avery', created_at: `${lastNight}T22:1${i}:00`, ...extra });
  [0, 1].forEach((i) => shot('shared', i, { note: '2 pans of nuggets, 1 pan of filets' }));
  [0, 1, 2].forEach((i) => shot('closing', i, { spot: i }));
  // Everything logged in the seed is "test data": Setup → Test data can hide it (see TEST_TABLES below).
  for (const list of [checks, waste, handoffs, ratings, cleaningLogs]) for (const r of list) r.is_test = true;

  return {
    profiles, hoh_leads: leads, checklist_templates: templates, checklist_items: items, checklist_checks: checks,
    waste_items: wasteItems, waste_entries: waste, equipment, equipment_logs: logs,
    app_settings: [{ id: 1, ...DEFAULT_SETTINGS, lead_expectations: { ...DEFAULT_SETTINGS.lead_expectations, show: true, sections: DEFAULT_SETTINGS.lead_expectations.sections.map((x, i) => ({ ...x, body: x.body || ['', '9:00 PM: Fryers filtered and covered\n10:00 PM: Floors done', 'Floors: no standing water, nothing under the equipment\nPictures of every station are in the app', 'We talk about it the next shift'][i] })) }, day_parts: DEFAULT_SETTINGS.day_parts.map((p, i) => ({ ...p, start: ['05:00', null, '14:00', '16:00', '20:00'][i], prep: p.key === 'shift-change' ? '13:00' : null })), store_name: 'Demo Store #0000', updated_at: now }],
    weekly_focus: [{ week_start: weekStart(today), focus: 'Hold times! Every pan gets a timer, every time. Let’s hit zero expired product this week.', created_by_name: 'Alex Rivera', updated_at: minutesAgo(60 * 30) }],
    shoutouts: [
      { id: uid(), lead_id: 'lead-4', lead_name: 'Avery', message: 'Ran a spotless PM close last night. Every station was stocked and ready for AM.', created_by_name: 'Alex Rivera', created_at: minutesAgo(60 * 9) },
      { id: uid(), lead_id: 'lead-1', lead_name: 'Jordan', message: 'Kept the line calm during Saturday’s catering rush.', created_by_name: 'Alex Rivera', created_at: minutesAgo(60 * 24 * 4) },
    ],
    shift_handoffs: handoffs, handoff_photos: photos, shift_ratings: ratings, positions, position_files: positionFiles, position_tasks: positionTasks, position_checks: [], night_photos: nightPhotos, announcements: [{ id: 'ann-1', title: 'New glove rule', body: 'Change gloves every time you switch from raw to cooked\nBreading: new gloves after every bag', audience: 'team', version: 1, active: true, created_by_name: 'Alex Rivera', created_at: minutesAgo(60 * 26) }], lead_acknowledgments: [{ id: uid(), announcement_id: 'ann-1', version: 1, work_date: yesterday, acknowledged_at: minutesAgo(60 * 20), user_id: 'u-kitchen', lead_id: 'lead-4', performed_by_name: 'Avery', is_test: true }, { id: uid(), version: 1, work_date: yesterday, acknowledged_at: minutesAgo(60 * 20), user_id: 'u-kitchen', lead_id: 'lead-4', performed_by_name: 'Avery', is_test: true }],
    cleaning_tasks: cleaningTasks, cleaning_logs: cleaningLogs, cleaning_crew: cleaningCrew, cleaning_plan: cleaningPlan,
    fryers: ([['1', 6, false], ['2', 11, false], ['3', 2, false], ['4', 9, false], ['5', 4, false], ['1', 12, true], ['2', 14, true], ['1', 9, false, 'fry'], ['2', 23, false, 'fry']] as [string, number, boolean, string?][]).map(([name, days, spicy, kind = 'chicken'], i) => {
      const saturday = addDays(today, (6 - new Date(`${today}T12:00`).getDay() + 7) % 7);
      return { id: `henny-${i + 1}`, name, kind, spicy, count_from: addDays(today, -days), count_set_at: minutesAgo(60 * 24 * 20), every_weeks: spicy ? 2 : null, next_on: spicy ? addDays(saturday, name === '1' ? -14 : -7) : null, out_of_service: false, active: true, sort_order: i + 1, created_at: minutesAgo(60 * 24 * 20) };
    }),
    boil_outs: ([['henny-7', 'Spicy Henny 2', 2, 14, null, null], ['henny-5', 'Henny 5', 4, 12, 'henny-2', 'Another Henny’s oil was burnt']] as [string, string, number, number, string | null, string | null][]).map(([id, fryer_name, ago, days_at, other, reason], i) => ({
      id: `boil-${i}`, work_date: addDays(today, -ago), shift: 'AM', planned: true, for_fry: false, assigned_id: other ?? id, assigned_name: other ? 'Henny 2' : fryer_name, fryer_id: id, fryer_name, days_at, reason, note: null,
      done_at: minutesAgo(60 * 24 * ago), user_id: 'u-kitchen', lead_id: null, performed_by_name: 'Jordan', is_test: true,
    })).concat([0].map(() => { // last Saturday's fry Henny
      const back = ((new Date(`${today}T12:00`).getDay() + 1) % 7) || 7;
      return { id: 'boil-fry', work_date: addDays(today, -back), shift: 'AM', planned: false, for_fry: true, assigned_id: 'henny-8', assigned_name: 'Fry Henny 1', fryer_id: 'henny-8', fryer_name: 'Fry Henny 1', days_at: 14, reason: null, note: null, done_at: minutesAgo(60 * 24 * back), user_id: 'u-kitchen', lead_id: null, performed_by_name: 'Jordan', is_test: true };
    }) as never[]),
    change_log: ([
      [60 * 75, 'app_settings', 'changed', null, null, { close_time: { from: '22:30', to: '23:00' } }, null],
      [60 * 74, 'checklist_templates', 'deleted', 'Old night list', null, {}, ['8:30 PM Break down the line', '> Wipe the shelves', '> Empty the pans', 'Take out the trash']],
      [60 * 49, 'checklist_items', 'changed', 'Count opening waste', 'AM Opening', { due_time: { from: '06:00:00', to: '05:30:00' } }, null],
      [60 * 48, 'cleaning_tasks', 'added', 'Descale the steamer', null, { monthly: { from: null, to: true }, month_slot: { from: null, to: 12 } }, null],
      [90, 'profiles', 'joined', 'Riley Brooks', null, { role: { from: null, to: 'team_member' } }, null],
    ] as [number, string, string, string | null, string | null, Row, string[] | null][]).map(([ago, area, action, item, place, changes, contents], i) => ({
      id: i + 1, changed_at: minutesAgo(ago), ...(action === 'joined' ? { actor_id: 'u-new', actor_name: item! } : { actor_id: 'u-morgan', actor_name: 'Morgan Diaz' }), area, row_id: `old-${i}`, action, item, place, changes, contents,
    })),
  };
}

/* ------------------------------------------------------------------ */
/* Storage                                                             */
/* ------------------------------------------------------------------ */
function load<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function save(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: demo still works for this visit */
  }
}

let db: Db = {};
const persist = () => save(DB_KEY, db);

/** Runs only in demo builds, so the real app never touches demo storage. */
function init() {
  seed(); // registers the sample pictures
  // Re-seed each new day so "today" always has sample activity.
  const stored = load<Db>(DB_KEY);
  if (stored && load<string>(DB_KEY + '.day') === localDate()) {
    db = stored;
  } else {
    db = seed();
    save(DB_KEY + '.day', localDate());
  }
  persist();
  session = load<Session>(SESSION_KEY);
}

export function resetDemo() {
  db = seed();
  persist();
  save(DB_KEY + '.day', localDate());
  window.location.reload();
}

/* ------------------------------------------------------------------ */
/* Realtime                                                            */
/* ------------------------------------------------------------------ */
type Listener = { table: string; cb: () => void };
const channels = new Set<{ listeners: Listener[] }>();
function emit(table: string) {
  setTimeout(() => {
    for (const ch of channels) for (const l of ch.listeners) if (l.table === table) l.cb();
  }, 0);
}

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */
type Session = { user: { id: string; email: string } };
let session: Session | null = null;
const authListeners = new Set<(event: string, s: Session | null) => void>();
function setSession(s: Session | null, event: string) {
  session = s;
  save(SESSION_KEY, s);
  for (const cb of authListeners) cb(event, s);
}
const me = () => db.profiles.find((p) => p.id === session?.user.id) ?? null;
/** Mirrors public.is_admin(): admins configure the app. */
const isAdmin = () => !!me()?.is_admin && me()?.role !== 'pending';
const isManager = () => ['lead', 'director'].includes(me()?.role) || isAdmin();
/** Mirrors public.guest_session_ok(): the shared no-sign-in account only counts while an admin allows it. */
const guestAllowed = () => (db.app_settings?.[0]?.guest_access ?? 'link') !== 'off';
/** Mirrors public.is_active_user(). */
const isActive = () => !!me() && me()!.role !== 'pending' && (!me()!.is_guest || guestAllowed());

/** Mirrors public.can_view_scores(): admins and directors always; HOH Leads or everyone if an admin allows it. */
const canViewScores = () => {
  const role = me()?.role;
  const vis = db.app_settings?.[0]?.scores_visibility ?? 'directors';
  return role === 'director' || isAdmin() || (vis === 'managers' && isManager()) || (vis === 'everyone' && isActive());
};
/** Mirrors public.actor_lead_id(): the chosen HOH Lead on the shared device, or the lead linked to this account. */
const actorLeadId = (leadId: string | null): string | null => {
  if (me()?.role === 'kitchen') return db.hoh_leads.find((l) => l.id === leadId && l.active && !l.closing_only)?.id ?? null;
  return db.hoh_leads.find((l) => l.profile_id && l.profile_id === session?.user.id && l.active)?.id ?? null;
};

/** Tables whose made-up rows (is_test) are hidden from everyone while Setup → Test data is off. */
const TEST_TABLES = ['boil_outs', 'checklist_checks', 'position_checks', 'cleaning_logs', 'coaching_notes', 'kitchen_requests', 'shift_handoffs', 'shift_ratings', 'waste_entries', 'night_photos'];
const testDataShown = () => db.app_settings?.[0]?.show_test_data !== false;
const shown = (table: string): Row[] => {
  const rows = db[table] ?? [];
  return TEST_TABLES.includes(table) && !testDataShown() ? rows.filter((r) => !r.is_test) : rows;
};

/** Read-only views, computed like the real database views. */
const VIEWS: Record<string, () => Row[]> = {
  lead_rating_history: () =>
    shown('shift_ratings').flatMap((r) => {
      const h = shown('shift_handoffs').find((x) => x.id === r.handoff_id);
      if (!h) return [];
      return [{
        handoff_id: h.id, shift_date: h.shift_date, shift: h.shift, lead_id: h.lead_id, lead_name: h.lead_name,
        rating: r.rating, comment: r.comment, rated_by_name: r.rated_by_name, rated_at: r.rated_at,
        handoff_submitted: !!h.submitted_at, photo_count: db.handoff_photos.filter((p) => p.handoff_id === h.id).length + db.night_photos.filter((p) => p.kind === 'closing' && p.log_date === h.shift_date && p.shift === h.shift).length,
      }];
    }),
};
const SCORE_TABLES = ['shift_ratings', 'lead_rating_history'];
const keyOf = (r: Row) => r.id ?? r.handoff_id ?? r.week_start;

const rls = (table: string): Result => ({ data: null, error: { message: `new row violates row-level security policy for table "${table}"` } });
const fail = (message: string, code?: string): Result => ({ data: null, error: { message, code } });

/** The database's link_closing_lead(): every closing lead points at the hoh_leads row their work is credited to. */
function linkCloser(c: Row) {
  const same = (l: Row) => l.name.trim().toLowerCase() === c.name.trim().toLowerCase();
  const now = db.hoh_leads.find((l) => l.id === c.lead_id);
  if (now && !now.closing_only) return;
  const match = db.hoh_leads.find((l) => same(l) && !l.closing_only) ?? db.hoh_leads.find(same);
  if (match) c.lead_id = match.id;
  else if (now) now.name = c.name.trim();
  else {
    c.lead_id = uid();
    db.hoh_leads.push({ id: c.lead_id, name: c.name.trim(), active: true, sort_order: 99, profile_id: null, closing_only: true, created_at: new Date().toISOString() });
  }
}

function actorName(leadId: string | null): string | Result {
  const p = me();
  if (!p || p.role === 'pending') return fail('Your account is not approved yet');
  if (p.role === 'kitchen') {
    if (!leadId) return fail('Pick a name before logging');
    const lead = db.hoh_leads.find((l) => l.id === leadId && ((l.active && !l.closing_only) || db.cleaning_crew.some((c) => c.active && c.lead_id === l.id)));
    if (!lead) return fail('That name is not on the HOH Leads or Closing leads list anymore');
    return lead.name;
  }
  return p.full_name || 'Unknown';
}

/** The change log, like the trigger private.log_change(): who changed which setup row, from what to what. */
const LOGGED = ['fryers', 'app_settings', 'checklist_templates', 'checklist_items', 'positions', 'position_tasks', 'position_files', 'cleaning_tasks', 'cleaning_crew', 'hoh_leads', 'waste_items', 'announcements', 'shift_schedule', 'profiles'];
const NOT_LOGGED = ['id', 'created_at', 'updated_at', 'created_by', 'created_by_name', 'sort_order', 'is_guest', 'path', 'content_type', 'closing_only', 'template_id', 'position_id', 'shift_date', 'email'];
function logChange(t: string, before: Row | null, after: Row | null, actor: Row | null | undefined = me()) {
  if (!LOGGED.includes(t) || (t === 'profiles' && !before)) return;
  const r = (after ?? before)!;
  if (r.is_guest) return;
  const nameIn = (table: string, id: unknown) => { const x = (db[table] ?? []).find((y) => y.id === id); return x ? x.name ?? x.label ?? x.full_name : null; };
  const value = (k: string, v: any) => {
    if (v === null || v === undefined) return null;
    const from: Record<string, string> = { lead_id: 'hoh_leads', crew_id: 'cleaning_crew', profile_id: 'profiles', parent_id: t };
    if (from[k]) return nameIn(from[k], v);
    if (k === 'checklist_ids') return v.map((id: string) => nameIn('checklist_templates', id)).filter(Boolean);
    if (k === 'closing_page' && v.list_id) return { ...v, list_id: nameIn('checklist_templates', v.list_id) };
    return JSON.parse(JSON.stringify(v));
  };
  const changes: Row = {};
  for (const k of new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])) {
    if (NOT_LOGGED.includes(k) || JSON.stringify(before?.[k] ?? null) === JSON.stringify(after?.[k] ?? null)) continue;
    changes[k] = { from: value(k, before?.[k]), to: value(k, after?.[k]) };
  }
  let action = !before ? 'added' : !after ? 'deleted' : 'changed';
  const keys = Object.keys(changes).sort().join();
  if (before && after) {
    if (!keys) { if (before.sort_order === after.sort_order) return; action = 'reordered'; }
    else if (keys === 'active') action = after.active ? 'shown' : 'hidden';
  }
  const n = before ?? r;
  const item = t === 'app_settings' || action === 'reordered' ? null
    : t === 'shift_schedule' ? `${new Date(`${r.shift_date}T12:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })} ${r.shift}`
      : n.label ?? n.name ?? n.title ?? n.full_name ?? n.file_name;
  const place = t === 'checklist_items' ? nameIn('checklist_templates', r.template_id) : t.startsWith('position_') ? nameIn('positions', r.position_id) : null;
  const inside = !after && (t === 'checklist_templates' ? db.checklist_items.filter((i) => i.template_id === r.id) : t === 'positions' ? db.position_tasks.filter((i) => i.position_id === r.id) : null);
  const contents = inside ? inside.filter((i) => i.active && !i.parent_id).sort((a, b) => a.sort_order - b.sort_order).flatMap((i) => [i.label, ...inside.filter((x) => x.active && x.parent_id === i.id).map((x) => `> ${x.label}`)]) : null;
  const log = (db.change_log ??= []);
  const now = new Date().toISOString();
  const last = [...log].reverse().find((e) => e.area === t && e.actor_id === (actor?.id ?? null) && Date.now() - new Date(e.changed_at).getTime() < 3e5 && (action === 'reordered' ? e.action === action && e.place === place : e.row_id === r.id));
  if (last && action === 'reordered') { last.changed_at = now; return; }
  if (last?.action === 'changed' && action === 'changed' && Object.keys(last.changes).sort().join() === keys && Object.keys(changes).some((k) => JSON.stringify(last.changes[k].from) !== JSON.stringify(changes[k].to))) {
    for (const k of Object.keys(changes)) last.changes[k] = { from: last.changes[k].from, to: changes[k].to };
    last.changed_at = now;
    return;
  }
  log.push({ id: (log[log.length - 1]?.id ?? 0) + 1, changed_at: now, actor_id: actor?.id ?? null, actor_name: actor?.full_name ?? 'App update', area: t, row_id: action === 'reordered' ? null : r.id, action, item, place, changes, contents: contents?.length ? contents : null });
  emit('change_log');
}

/** Same as private.set_month_slot: a monthly task without a day (or whose day was taken while it was gone) gets the emptiest one. */
function giveMonthSlot(row: Row, all: Row[], back = false) {
  if (!row.monthly || !row.active) return;
  const on = (slot: number) => all.filter((t) => t.active && t.monthly && t.id !== row.id && t.month_slot === slot).length;
  if (row.month_slot && !(back && on(row.month_slot))) return;
  const slots = Array.from({ length: monthSlots(db.app_settings[0].closed_days) }, (_, i) => i + 1);
  row.month_slot = slots.reduce((best, x) => (on(x) < on(best) ? x : best));
}

const CONFIG_TABLES = ['fryers', 'hoh_leads', 'checklist_templates', 'checklist_items', 'waste_items', 'equipment', 'weekly_focus', 'shoutouts', 'positions', 'position_files', 'position_tasks', 'cleaning_tasks', 'cleaning_crew'];
/** Setup lists only admins change; the focus of the week and shoutouts are for leads, directors and admins. */
const ADMIN_TABLES = ['fryers', 'hoh_leads', 'checklist_templates', 'checklist_items', 'waste_items', 'equipment', 'positions', 'position_files', 'position_tasks', 'cleaning_tasks', 'cleaning_crew', 'app_settings'];
const canChange = (t: string) => (DIRECTOR_TABLES.includes(t) ? me()?.role === 'director' || isAdmin() : ADMIN_TABLES.includes(t) ? isAdmin() : CONFIG_TABLES.includes(t) ? isManager() : true);
const CREATED_BY_TABLES = ['weekly_focus', 'shoutouts'];
/** Only directors and admins write these (`can_schedule()`), and nobody deletes them. */
const DIRECTOR_TABLES = ['announcements'];
const LOG_TABLES = ['boil_outs', 'checklist_checks', 'position_checks', 'cleaning_logs', 'waste_entries', 'kitchen_requests', 'equipment_logs', 'lead_acknowledgments', 'night_photos'];
const DEFAULTS: Record<string, Row> = {
  fryers: { kind: 'chicken', spicy: false, every_weeks: null, next_on: null, out_of_service: false, active: true, sort_order: 0 },
  boil_outs: { planned: true, for_fry: false, assigned_id: null, fryer_id: null, days_at: null, reason: null, note: null },
  kitchen_requests: { status: 'open', details: null, photo_path: null, resolved_at: null, resolved_by_name: null, resolution_note: null },
  announcements: { body: '', audience: 'leads', version: 1, active: true },
  lead_acknowledgments: { announcement_id: null },
  hoh_leads: { active: true, sort_order: 0, closing_only: false, profile_id: null },
  checklist_templates: { on_paper: false, part: null, start_time: null, shift: 'Any', frequency: 'daily', days: [], active: true, sort_order: 0 },
  checklist_items: { parent_id: null, opens: null, opens_photos: null, days: [], active: true, sort_order: 0 },
  waste_items: { default_unit: 'each', active: true, sort_order: 0 },
  equipment: { category: 'Other', active: true, sort_order: 0 },
  position_tasks: { requires_photo: false, part: null, start_time: null, parent_id: null, active: true, sort_order: 0 },
  cleaning_crew: { days: [], active: true, sort_order: 0 },
  night_photos: { note: null, spot: null, task_id: null },
  cleaning_tasks: { photo_count: 1, monthly: false, crew_id: null, time_block: null, area: 'Kitchen', every_days: 1, shift: 'Any', days: [], checklist_ids: [], requires_photo: false, instructions: null, active: true, sort_order: 0 },
  positions: { on_paper: false, start_time: null, description: null, active: true, sort_order: 0, closing: false },
};

/* ------------------------------------------------------------------ */
/* Query builder                                                       */
/* ------------------------------------------------------------------ */
class Query implements PromiseLike<Result> {
  private op: 'select' | 'insert' | 'update' | 'delete' = 'select';
  private filters: ((r: Row) => boolean)[] = [];
  private orders: [string, boolean][] = [];
  private max: number | null = null;
  private payload: any = null;
  private one: 'single' | 'maybe' | null = null;
  private returning = false;

  constructor(private table: string) {}

  select() { if (this.op !== 'select') this.returning = true; return this; }
  insert(p: Row | Row[]) { this.op = 'insert'; this.payload = p; return this; }
  update(p: Row) { this.op = 'update'; this.payload = p; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this; }
  gte(c: string, v: any) { this.filters.push((r) => r[c] >= v); return this; }
  lte(c: string, v: any) { this.filters.push((r) => r[c] <= v); return this; }
  in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(r[c])); return this; }
  is(c: string, v: null) { this.filters.push((r) => (r[c] ?? null) === v); return this; }
  not(c: string, op: string, v: unknown) { this.filters.push((r) => (op === 'is' && v === null ? r[c] !== null && r[c] !== undefined : r[c] !== v)); return this; }
  order(c: string, opts: { ascending?: boolean } = {}) { this.orders.push([c, opts.ascending !== false]); return this; }
  limit(n: number) { this.max = n; return this; }
  single() { this.one = 'single'; return this; }
  maybeSingle() { this.one = 'maybe'; return this; }

  then<A = Result, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, bad?: ((e: any) => B | PromiseLike<B>) | null) {
    return new Promise<Result>((res) => setTimeout(() => res(this.run()), 60)).then(ok, bad);
  }

  private shape(rows: Row[]): Result {
    const copy = rows.map((r) => ({ ...r }));
    if (this.one) {
      if (copy.length === 1) return { data: copy[0], error: null };
      if (copy.length === 0 && this.one === 'maybe') return { data: null, error: null };
      return fail('JSON object requested, multiple (or no) rows returned', 'PGRST116');
    }
    return { data: copy, error: null };
  }

  private visible(): Row[] {
    if (!session) return [];
    let rows = VIEWS[this.table] ? VIEWS[this.table]() : shown(this.table);
    if (!isActive()) rows = this.table === 'profiles' ? rows.filter((r) => r.id === session!.user.id) : [];
    if (SCORE_TABLES.includes(this.table) && !canViewScores()) rows = [];
    if (this.table === 'change_log' && !isAdmin()) rows = [];
    if (this.table === 'attention_cleared') rows = rows.filter((r) => r.user_id === session!.user.id);
    return rows.filter((r) => this.filters.every((f) => f(r)));
  }

  private run(): Result {
    const t = this.table;
    if (!session) return fail(`permission denied for table ${t}`);
    try {
      if (this.op === 'select') {
        let rows = this.visible();
        for (const [c, asc] of [...this.orders].reverse()) {
          rows = [...rows].sort((a, b) => (a[c] < b[c] ? -1 : a[c] > b[c] ? 1 : 0) * (asc ? 1 : -1));
        }
        if (this.max !== null) rows = rows.slice(0, this.max);
        return this.shape(rows);
      }

      if (t === 'change_log') return fail('permission denied for table change_log');
      if (this.op === 'insert') {
        if (!canChange(t)) return rls(t);
        if (!isActive()) return rls(t);
        const input = Array.isArray(this.payload) ? this.payload : [this.payload];
        const created: Row[] = [];
        for (const raw of input) {
          const row: Row = { ...(DEFAULTS[t] ?? {}), ...raw, id: raw.id ?? uid(), created_at: new Date().toISOString() };
          if (TEST_TABLES.includes(t)) row.is_test = false; // only the seed is test data, like the database trigger
          if (LOG_TABLES.includes(t)) {
            // A picture from a printed checklist goes under the name typed on the page.
            const typed = 'taken_by' in row && row.photo_path && me()?.role === 'kitchen' ? String(row.taken_by ?? '').trim().slice(0, 40) : '';
            if (typed) row.lead_id = null;
            const name = typed || actorName(row.lead_id ?? null);
            if (typeof name !== 'string') return name;
            const asks = t === 'checklist_checks' ? db.checklist_items.find((i) => i.id === row.item_id) : t === 'position_checks' ? db.position_tasks.find((i) => i.id === row.task_id) : null;
            if (asks?.requires_photo && !row.photo_path) return fail('This task needs a photo');
            row.user_id = session.user.id;
            row.performed_by_name = name;
            if (me()?.role !== 'kitchen') row.lead_id = null;
          }
          if (t === 'checklist_checks') {
            row.checked_at = new Date().toISOString();
            if (db.checklist_checks.some((c) => c.item_id === row.item_id && c.check_date === row.check_date)) {
              return fail('duplicate key value violates unique constraint "checklist_checks_item_id_check_date_key"', '23505');
            }
          }
          if (t === 'fryers') row.count_set_at = new Date().toISOString();
          if (t === 'boil_outs') {
            if (row.for_fry && db.boil_outs.some((l) => l.for_fry && l.work_date === row.work_date)) return fail('duplicate key value', '23505');
            if (row.planned && db.boil_outs.some((l) => l.planned && l.work_date === row.work_date)) return fail('duplicate key value', '23505');
            const nameOf = (id: string | null) => { const f = db.fryers.find((x) => x.id === id); return f ? hennyName(f as unknown as Fryer) : null; };
            Object.assign(row, { done_at: new Date().toISOString(), assigned_name: nameOf(row.assigned_id), fryer_name: nameOf(row.fryer_id) });
            if ((row.planned || row.for_fry) && row.assigned_id && row.fryer_id !== row.assigned_id && !row.reason) return fail(`Say why it wasn’t ${row.assigned_name}`);
          }
          if (t === 'lead_acknowledgments') row.acknowledged_at = new Date().toISOString();
          if (t === 'position_checks') {
            row.checked_at = new Date().toISOString();
            if (db.position_checks.some((c) => c.task_id === row.task_id && c.check_date === row.check_date && c.shift === row.shift)) return fail('duplicate key value', '23505');
          }
          if (t === 'cleaning_logs') {
            row.done_at = new Date().toISOString();
            if ((db.cleaning_logs ?? []).some((c) => c.task_id === row.task_id && c.done_on === row.done_on)) return fail('duplicate key value', '23505');
          }
          if (t === 'waste_entries') row.logged_at = new Date().toISOString();
          if (CREATED_BY_TABLES.includes(t) || t === 'announcements') row.created_by_name = me()?.full_name || 'Unknown';
          if (t === 'equipment_logs') {
            Object.assign(row, {
              logged_at: new Date().toISOString(), status: row.log_type === 'issue' ? 'open' : 'done',
              resolved_at: null, resolved_by_name: null, resolution_notes: null,
            });
          }
          if (t === 'attention_cleared') row.user_id = session.user.id;
          if (t === 'cleaning_crew') linkCloser(row);
          if (t === 'cleaning_tasks') giveMonthSlot(row, [...(db[t] ?? []), ...created]);
          created.push(row);
        }
        db[t] = [...(db[t] ?? []), ...created];
        created.forEach((r) => logChange(t, null, r));
        persist();
        emit(t);
        return this.returning ? this.shape(created) : { data: null, error: null };
      }

      const targets = this.visible();

      if (this.op === 'update') {
        if (!canChange(t)) return this.returning ? this.shape([]) : { data: null, error: null };
        if (t === 'app_settings' && 'scores_visibility' in this.payload && !isAdmin() && targets.some((r) => r.scores_visibility !== this.payload.scores_visibility)) {
          return fail('Only admins can change who sees lead scores');
        }
        if (t === 'hoh_leads' && 'profile_id' in this.payload && !isAdmin()) return fail('Only admins can link accounts to HOH Leads');
        if (VIEWS[t] || t === 'shift_ratings' || t === 'shift_handoffs') return this.returning ? this.shape([]) : { data: null, error: null };
        if (t === 'profiles') {
          for (const r of targets) {
            if (r.id !== session.user.id && !isAdmin()) continue;
            if (r.is_guest || this.payload.is_guest) return fail('The built-in account for opening the app without signing in can’t be changed');
            const role = this.payload.role ?? r.role;
            const admin = this.payload.is_admin ?? r.is_admin;
            if (role !== r.role || admin !== r.is_admin) {
              if (!isAdmin()) return fail('Only admins can change roles');
              const wasAdmin = r.is_admin && r.role !== 'pending';
              if (wasAdmin && (!admin || role === 'pending') && db.profiles.filter((p) => p.is_admin && p.role !== 'pending').length <= 1) {
                return fail('There must be at least one admin');
              }
            }
          }
        }
        const patch = { ...this.payload };
        delete patch.is_test; // nobody can mark or unmark test data from the app
        if (LOG_TABLES.includes(t)) { delete patch.user_id; delete patch.lead_id; delete patch.performed_by_name; }
        if (CREATED_BY_TABLES.includes(t)) patch.created_by_name = me()?.full_name || 'Unknown';
        const changed = targets.filter((r) => (t !== 'profiles' || r.id === session!.user.id || isAdmin()) && (!LOG_TABLES.includes(t) || r.user_id === session!.user.id || isManager()));
        const was = changed.map((r) => ({ ...r }));
        changed.forEach((r) => {
          const back = t === 'cleaning_tasks' && !r.active && patch.active;
          Object.assign(r, patch);
          if (t === 'cleaning_tasks') giveMonthSlot(r, db[t], back);
        });
        if (t === 'cleaning_crew' && 'name' in patch) changed.forEach(linkCloser);
        changed.forEach((r, i) => logChange(t, was[i], r));
        persist();
        emit(t);
        return this.returning ? this.shape(changed) : { data: null, error: null };
      }

      // delete
      let removable = targets;
      if (CONFIG_TABLES.includes(t)) removable = canChange(t) ? targets : [];
      else if (t === 'lead_acknowledgments' || t === 'announcements') removable = [];
      else if (LOG_TABLES.includes(t) || t === 'handoff_photos') removable = targets.filter((r) => r.user_id === session!.user.id || isManager());
      else if (t === 'shift_handoffs' || t === 'app_settings' || VIEWS[t]) removable = [];
      else if (t === 'shift_ratings') removable = me()?.role === 'director' || isAdmin() ? targets : [];
      else if (t === 'profiles') removable = [];
      const ids = new Set(removable.map(keyOf));
      removable.forEach((r) => logChange(t, r, null));
      db[t] = (db[t] ?? []).filter((r) => !ids.has(keyOf(r)));
      if (t === 'shift_ratings') {
        db.shift_handoffs.forEach((h) => ids.has(h.id) && Object.assign(h, { rated_by_name: null, rated_at: null }));
        emit('shift_handoffs');
      }
      // Cascades, like the real foreign keys.
      if (t === 'checklist_templates') {
        db.checklist_items = db.checklist_items.filter((r) => !ids.has(r.template_id));
        db.checklist_checks = db.checklist_checks.filter((r) => !ids.has(r.template_id));
      }
      if (t === 'checklist_items') {
        db.checklist_items.forEach((r) => ids.has(r.parent_id) && ids.add(r.id));
        db.checklist_items = db.checklist_items.filter((r) => !ids.has(r.id));
      }
      if (t === 'checklist_items') db.checklist_checks = db.checklist_checks.filter((r) => !ids.has(r.item_id));
      if (t === 'equipment') db.equipment_logs = db.equipment_logs.filter((r) => !ids.has(r.equipment_id));
      if (t === 'positions') {
        db.position_files = db.position_files.filter((r) => !ids.has(r.position_id));
        db.position_tasks = db.position_tasks.filter((r) => !ids.has(r.position_id));
      }
      if (t === 'hoh_leads') for (const lt of [...LOG_TABLES, 'shift_handoffs']) db[lt].forEach((r) => ids.has(r.lead_id) && (r.lead_id = null));
      persist();
      emit(t);
      if (t === 'checklist_templates' || t === 'checklist_items') emit('checklist_checks');
      return this.returning ? this.shape(removable) : { data: null, error: null };
    } catch (e) {
      return fail(e instanceof Error ? e.message : 'Demo error');
    }
  }
}

/* ------------------------------------------------------------------ */
/* Client                                                              */
/* ------------------------------------------------------------------ */
export function createDemoClient() {
  init();
  const client = {
    // The live database saves who has which cleaning with a timer; here that happens when the record is opened.
    from: (table: string): Query => {
      if (table === 'cleaning_plan') void client.rpc('cleaning_people', { p_date: localDate() });
      return new Query(table);
    },

    rpc: async (fn: string, args: Row): Promise<Result> => {
      await new Promise((r) => setTimeout(r, 60));
      const role = me()?.role;
      const ensureHandoff = (date: string, shift: string) => {
        let h = db.shift_handoffs.find((x) => x.shift_date === date && x.shift === shift);
        if (!h) {
          h = { id: uid(), shift_date: date, shift, lead_id: null, lead_name: null, notes: null, notes_by_name: null, notes_at: null, submitted_at: null, submitted_by_name: null, rated_by_name: null, rated_at: null, created_at: new Date().toISOString() };
          db.shift_handoffs.push(h);
        }
        return h;
      };
      const done = (data: unknown = null): Result => {
        persist();
        emit('shift_handoffs');
        emit('shift_ratings');
        return { data, error: null };
      };
      const isRated = (h: Row) => db.shift_ratings.some((r) => r.handoff_id === h.id);

      if (fn === 'note_account_change') {
        if (!isAdmin()) return fail('Only admins can do this');
        if (args.p_action !== 'deleted') { // the demo already put the name on a deletion
          const log = (db.change_log ??= []);
          log.push({ id: (log[log.length - 1]?.id ?? 0) + 1, changed_at: new Date().toISOString(), actor_id: me()!.id, actor_name: me()!.full_name, area: 'accounts', row_id: args.p_person, action: args.p_action, item: db.profiles.find((p) => p.id === args.p_person)?.full_name ?? null, place: null, changes: {}, contents: null });
          persist();
          emit('change_log');
        }
        return { data: null, error: null };
      }
      if (fn === 'set_shift_lead') {
        if (!isAdmin() && (!role || !['kitchen', 'lead', 'director'].includes(role))) return fail('Only the shared kitchen device or a lead can set the HOH Lead');
        const lead = db.hoh_leads.find((l) => l.id === args.p_lead_id && l.active);
        if (!lead) return fail('That HOH Lead is not on the active HOH Leads list');
        const h = ensureHandoff(args.p_date, args.p_shift);
        if (role !== 'director' && !isAdmin() && isRated(h)) return fail('That shift has already been rated. Ask a director or admin to change its HOH Lead.');
        Object.assign(h, { lead_id: lead.id, lead_name: lead.name });
        return done();
      }

      if (fn === 'guest_session_ok') return { data: !!me()?.is_guest && guestAllowed(), error: null };

      if (fn === 'cleaning_people') {
        // Same rules as private.cleaning_people in the database.
        const dow = dayOf(args.p_date);
        const active = db.cleaning_crew.filter((c) => c.active).sort((a, b) => a.sort_order - b.sort_order);
        const onDuty = active.filter((c) => c.days.includes(dow));
        const owner = (t: Row) => {
          const c = db.app_settings[0].cleaning_split === 'area' && !t.monthly ? active.find((m) => m.id === t.crew_id) : undefined;
          return !c || c.days.includes(dow) ? c : t.days.length || t.every_days <= 1 ? undefined : c;
        };
        const tasks = db.cleaning_tasks.filter((t) => t.active).sort((a, b) => Number(!!a.monthly) - Number(!!b.monthly) || a.sort_order - b.sort_order);
        const jobs = tasks.filter((t) => {
          const dates = shown('cleaning_logs').filter((l) => l.task_id === t.id && l.done_on <= args.p_date).map((l) => l.done_on).sort();
          if (dates.includes(args.p_date)) return true;
          if (t.monthly) return !dates.some((d) => d.slice(0, 7) === args.p_date.slice(0, 7)) && taskDay(t, args.p_date, db.app_settings[0].closed_days) === args.p_date;
          const last = dates[dates.length - 1];
          if (t.days.length) return t.days.includes(dow) && (t.every_days <= 7 || !last || addDays(last, t.every_days) <= args.p_date);
          const nights: number[] = owner(t)?.days ?? [];
          return (!last || addDays(last, t.every_days) <= args.p_date) && (!nights.length || nights.includes(dow));
        });
        // private.night_closer: one person closes. Whose name is on the night's cleaning, or the only one who has that day.
        const cleaned = (c: Row) => shown('cleaning_logs').filter((l) => c.lead_id && l.lead_id === c.lead_id && l.done_on === args.p_date).length;
        const page = db.app_settings[0].closing_page?.list_id;
        const lists = db.checklist_templates.filter((t) => (page ? t.id === page : t.shift === 'PM' && t.part === 'closing')).map((t) => t.id);
        const closed = (c: Row) => shown('checklist_checks').filter((k) => c.lead_id && k.lead_id === c.lead_id && k.check_date === args.p_date && lists.includes(k.template_id)).length;
        const closer = active.filter((c) => cleaned(c) + closed(c) > 0).sort((a, b) => cleaned(b) - cleaned(a) || closed(b) - closed(a))[0] ?? (onDuty.length === 1 ? onDuty[0] : null);
        const out: Row[] = active.length ? jobs.map((t) => { const c = owner(t) ?? closer; return { task_id: t.id, crew_id: c?.id ?? null, crew_name: c?.name ?? 'No name picked' }; }) : [];
        // Tonight's plan, for the record.
        if (args.p_date === localDate()) {
          const plan = out.map((r) => ({ ...r, work_date: args.p_date }) as Row);
          const key = (rows: Row[]) => rows.map((r) => `${r.task_id}:${r.crew_id}`).sort().join();
          if (key(plan) !== key(db.cleaning_plan.filter((r) => r.work_date === args.p_date))) {
            db.cleaning_plan = [...db.cleaning_plan.filter((r) => r.work_date !== args.p_date), ...plan.map((r) => ({ id: uid(), ...r }) as Row)];
            emit('cleaning_plan');
          }
        }
        return { data: out, error: null };
      }

      if (fn === 'sample_data_counts') {
        if (!isAdmin()) return { data: null, error: null };
        return { data: Object.fromEntries(TEST_TABLES.map((t) => [t, (db[t] ?? []).filter((r) => r.is_test).length])), error: null };
      }

      const name = actorName(args.p_lead_id ?? null);
      if (typeof name !== 'string') return name;
      const nowIso = new Date().toISOString();

      if (fn === 'save_handoff' || fn === 'add_handoff_photo') {
        const h = ensureHandoff(args.p_date, args.p_shift);
        if (fn === 'save_handoff') {
          const notes = (args.p_notes ?? '').trim() || null;
          Object.assign(h, { notes, notes_by_name: notes ? name : null, notes_at: notes ? nowIso : null });
          if (args.p_submit) {
            Object.assign(h, { submitted_at: nowIso, submitted_by_name: name });
            const lead = actorLeadId(args.p_lead_id ?? null);
            if (lead && (role === 'kitchen' || !h.lead_id) && !isRated(h)) {
              Object.assign(h, { lead_id: lead, lead_name: db.hoh_leads.find((l) => l.id === lead)?.name ?? null });
            }
          }
        } else {
          db.handoff_photos.push({ id: uid(), handoff_id: h.id, path: args.p_path, user_id: session?.user.id, uploaded_by_name: name, created_at: nowIso });
          emit('handoff_photos');
        }
        return done(h.id);
      }

      if (fn === 'rate_setup') {
        const given = Object.values((args.p_scores ?? {}) as Record<string, number>);
        const score = given.length ? given.reduce((n, v) => n + v, 0) / given.length : args.p_rating;
        args = { ...args, p_rating: Math.round(score), score };
      }
      if (fn === 'rate_setup' || fn === 'rate_shift' || fn === 'rate_handoff') {
        if (!(args.p_rating >= 1 && args.p_rating <= 5)) return fail('Choose 1 to 5 stars');
        const raterLead = actorLeadId(args.p_lead_id ?? null);
        const h = ensureHandoff(args.p_date, args.p_shift);
        if (!h.lead_id) {
          if (!args.p_rated_lead_id) return fail(`Choose who was the HOH Lead for the ${args.p_shift} shift`);
          const lead = db.hoh_leads.find((l) => l.id === args.p_rated_lead_id && l.active);
          if (!lead) return fail('That HOH Lead is not on the active HOH Leads list');
          Object.assign(h, { lead_id: lead.id, lead_name: lead.name });
        }
        if (raterLead && raterLead === h.lead_id) return fail("You can't rate your own shift");
        const prev = db.shift_ratings.find((r) => r.handoff_id === h.id);
        if (prev && !isManager() && !(prev.rated_by_user === session?.user.id && (prev.rated_by_lead ?? null) === raterLead)) {
          return fail(`This shift was already rated by ${prev.rated_by_name}`);
        }
        const row = { handoff_id: h.id, rating: args.p_rating, score: args.score ?? args.p_rating, category_scores: args.p_scores ?? null, comment: (args.p_comment ?? '').trim() || null, rated_by_user: session?.user.id, rated_by_lead: raterLead, rated_by_name: name, rated_at: nowIso };
        db.shift_ratings = [...db.shift_ratings.filter((r) => r.handoff_id !== h.id), row];
        Object.assign(h, { rated_by_name: name, rated_at: nowIso });
        return done(h.id);
      }

      if (fn !== 'resolve_equipment_issue') return fail(`Unknown function ${fn}`);
      const log = db.equipment_logs.find((l) => l.id === args.p_log_id && l.status === 'open');
      if (!log) return fail('Issue not found or already resolved');
      Object.assign(log, {
        status: 'resolved', resolved_at: new Date().toISOString(), resolved_by_name: name,
        resolution_notes: (args.p_notes ?? '').trim() || null,
      });
      persist();
      emit('equipment_logs');
      return { data: null, error: null };
    },

    functions: {
      invoke: async (name: string, opts?: { body?: Row }) => {
        await new Promise((r) => setTimeout(r, 200));
        const body = opts?.body ?? {};
        const admin = isAdmin();
        if (name === 'set-password') {
          if (!admin) return { data: null, error: { message: 'Only admins can set passwords for other people.' } };
          return { data: { ok: true }, error: null }; // the demo has no real passwords
        }
        if (name === 'account') {
          if (body.action === 'team') {
            if (!admin) return { data: null, error: { message: 'Only admins can see this.' } };
            return { data: { people: db.profiles.filter((p) => !p.is_guest).map((p) => ({ userId: p.id, email: null, passkeys: p.role === 'pending' ? 0 : p.role === 'director' ? 2 : 1 })) }, error: null };
          }
          if (body.action === 'code-create') {
            if (!admin) return { data: null, error: { message: 'Only admins can make sign-in codes.' } };
            const A = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
            const c = Array.from({ length: 8 }, () => A[Math.floor(Math.random() * A.length)]).join('');
            return { data: { code: `${c.slice(0, 4)}-${c.slice(4)}`, expires_at: new Date(Date.now() + 864e5).toISOString() }, error: null };
          }
          if (body.action === 'remove-passkeys') {
            if (!admin) return { data: null, error: { message: 'Only admins can remove passkeys.' } };
            return { data: { removed: 1 }, error: null };
          }
          if (body.action === 'delete-user') {
            if (!admin) return { data: null, error: { message: 'Only admins can delete accounts.' } };
            if (body.userId === session?.user.id) return { data: null, error: { message: 'You can’t delete your own account here.' } };
            const target = db.profiles.find((p) => p.id === body.userId);
            if (!target) return { data: null, error: { message: 'That account no longer exists.' } };
            if (target.is_guest) return { data: null, error: { message: 'That is the built-in account for opening the app without signing in. To stop it, turn it off in Setup → Open without signing in.' } };
            if (target.is_admin && target.role !== 'pending' && db.profiles.filter((p) => p.is_admin && p.role !== 'pending').length <= 1) {
              return { data: null, error: { message: 'There must be at least one admin.' } };
            }
            // Like the real foreign keys: the profile goes, history keeps the names.
            logChange('profiles', target, null);
            db.profiles = db.profiles.filter((p) => p.id !== body.userId);
            db.hoh_leads.forEach((l) => l.profile_id === body.userId && (l.profile_id = null));
            persist();
            emit('profiles');
            emit('hoh_leads');
            return { data: { ok: true }, error: null };
          }
          // Opening without signing in: the demo has no real link, so nobody comes in by themselves.
          if (body.action === 'guest-enter') return { data: { entered: false, reason: 'none' }, error: null };
          if (body.action === 'guest-link' || body.action === 'guest-new-link') {
            if (!admin) return { data: null, error: { message: 'Only admins can see the team link.' } };
            if (body.action === 'guest-new-link' || !db.guest_link?.[0]) {
              db.guest_link = [{ key: Array.from({ length: 32 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('') }];
              persist();
            }
            return { data: { key: db.guest_link[0].key }, error: null };
          }
          return { data: null, error: { message: 'Passkeys can’t be used in this demo.' } };
        }
        return { data: null, error: { message: `Unknown function ${name}` } };
      },
    },

    storage: {
      from: () => ({
        upload: async (path: string, file: Blob) => {
          demoFiles.set(path, URL.createObjectURL(file)); // kept for this visit only
          return { data: { path }, error: null };
        },
        createSignedUrl: async (path: string) => ({
          data: { signedUrl: demoFiles.get(path) ?? svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#e1e7f0"/><text x="200" y="155" text-anchor="middle" font-family="Arial" font-size="20" fill="#5a6680">Photo (demo: reload clears uploads)</text></svg>`) },
          error: null,
        }),
        remove: async (paths: string[]) => {
          paths.forEach((p) => demoFiles.delete(p));
          return { data: null, error: null };
        },
      }),
    },

    channel: () => {
      const ch = {
        listeners: [] as Listener[],
        on(_event: string, filter: { table: string }, cb: () => void) {
          ch.listeners.push({ table: filter.table, cb });
          return ch;
        },
        subscribe() {
          channels.add(ch);
          return ch;
        },
      };
      return ch;
    },
    removeChannel: (ch: any) => {
      channels.delete(ch);
      return Promise.resolve('ok');
    },

    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      onAuthStateChange: (cb: (event: string, s: Session | null) => void) => {
        authListeners.add(cb);
        return { data: { subscription: { unsubscribe: () => authListeners.delete(cb) } } };
      },
      signInWithPassword: async ({ email }: { email: string }) => {
        const p = db.profiles.find((x) => x.email === email.trim().toLowerCase());
        if (!p) return { data: { user: null, session: null }, error: { message: 'In the demo, use one of the demo account buttons.' } };
        const s = { user: { id: p.id, email: p.email } };
        setSession(s, 'SIGNED_IN');
        return { data: { user: s.user, session: s }, error: null };
      },
      signUp: async () => ({
        data: { user: null, session: null },
        error: { message: 'Creating accounts is turned off in the demo. Use one of the demo account buttons.' },
      }),
      resetPasswordForEmail: async () => ({ data: {}, error: { message: 'Password emails are turned off in the demo.' } }),
      updateUser: async () => ({ data: {}, error: { message: 'Passwords can’t be changed in the demo.' } }),
      signOut: async () => {
        setSession(null, 'SIGNED_OUT');
        return { error: null };
      },
    },
  };
  return client;
}
