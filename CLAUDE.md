# HOH Operations Hub: notes for Claude

A web app for Heart of House (HOH, the kitchen) operations at one Chick-fil-A store. Used on a shared kitchen
tablet and on phones. Live at **https://hoh-operations-hub.vercel.app**. README.md describes the features;
this file is how to work on it.

## Read this first: the house style

**`docs/house-style.md` is the owner's standing list of how all their apps look, feel and behave** (copied
from their Passbook app; it covers Tasks for Two, Roux, the YouTube Dashboard, this app and Passbook). Follow
it for every screen. Already in this app: bottom tab bar + More sheet, side menu on wide screens, sheets with
a drag handle (`Modal`), pull to refresh (`PullToRefresh`, screens reload through `useRealtime`), Undo
messages (`toast(text, 'ok', { undo })`), folds (`Fold`), celebrations (`celebrate()`, switchable in
Account), count badges, press-in on tap, version number in Account (bump `package.json` version: small fix
x.y.z+1, new feature x.y+1). Where the house style and this app differ, this app's existing look wins (for
example the theme defaults to light because the owner prefers bright).

## Who you're working with

- The owner runs HOH at the store. They are **not a developer**: explain in plain language, describe what
  changed on screen, never ask them to edit code or run commands.
- **Everything must be configurable in the app.** If a setting would need a code change, put it in Setup.
- Labels must say what a thing does ("Equipment & Supplies", not "Notes"). The owner wants to understand what
  they are tapping before they tap it.
- The person running a shift is the **"HOH Lead"** on every screen, never "Shift Lead" (the owner corrected this in
  1.8.1). Notes below and code names still say Shift Lead / `shiftLead`; a few rarely seen database error messages do too.
- The owner had the day-dot color label removed from Home in 1.8.2 ("what is the point of that?"): don't bring it back.
- They prefer a bright, colorful look (not dark). Phone and tablet both matter.
- Keep personal details out of the repository, commits and outside services. No passwords in files.

## Roles (the core of most changes)

| Who | Role / flag | What they get |
| --- | --- | --- |
| Store tablet | `kitchen` | Shift view; entries credited to the Shift Lead picked on the device |
| Nobody signed in (team link) | `kitchen` + `is_guest` | The store tablet's view through one built-in shared account; a "Sign in" item in More |
| HOH Lead | `lead` | Shift view; focus of the week, shoutouts, fixing others' entries (`is_manager()`) |
| Team member | `team_member` | Shift view |
| Director | `director` | Always sees lead scores, moves/deletes ratings, builds the schedule, writes Coaching Notes (`can_schedule()`) |
| Admin | `is_admin` flag on any role | Setup, team accounts, who sees scores. Always at least one admin. |
| No access | `pending` | "No access yet" screen. New accounts start as Team Member (1.28.0) unless `app_settings.signup_role` = `pending` |

The first account ever created becomes Director + Admin. **Admins can preview any role** (Account → View the app as…, `ViewAsCard` / `PreviewBanner` in
`src/components/ViewAs.tsx`): `app.tsx` swaps the role in `profile` (`realProfile` keeps the real one), and
`ensureActor()` refuses every write while previewing. As a safety net, `src/lib/supabase.ts` also refuses
every save, upload and server-function call during a preview; a new database function that only reads must be
added to `READ_ONLY_FUNCTIONS` there, or it fails in previews. **Home opens "shift ready" for everyone**: the AM and
PM requirements side by side (rate the last shift, that shift's checklists, that shift's cleaning, handoff photos). Directors and
admins can switch to the **Overview** (scores, needs attention); the choice is remembered per device.
The owner does **not** want to track equipment: no equipment list, no fryer logs, except the boil out rotation they asked for in 1.25.0 (below). "Equipment & Supplies" is
only a message board (something broken / something needed, like oven mitts). The **Cleaning Hub** is
cleaning jobs for the whole HOH: each repeats every N days, belongs to an area and a shift (or any shift),
can require a photo; due/overdue is worked out in `src/lib/useCleaning.ts`; admins edit jobs in Setup → Cleaning tasks.
**Lead points** add up per Shift Lead: the database function `lead_points_by_shift` says what each shift got
done (finished daily checklists, handoff, rating stars, cleaning jobs, night waste photo) and the app
multiplies by `app_settings.point_values` (Setup → Points), so changing a value recounts history.
The **Waste Log** opens with a notice that it is not Shared Table (`app_settings.waste_note`, editable in Setup → Waste Log; the owner
asked for it in 1.9.0). The closing shift takes **one picture of all the night's waste together** (a "count photo": a
`waste_entries` row with `is_count_photo`, switch `waste_photo_at_close`), shown next to what was logged that shift so the
count can be checked. The owner wants **both**: each closing-shift entry also needs its own photo (1.9.1,
`waste_item_photo_at_close`, its own switch; 1.9.0 had made it optional and the owner asked for it back). Leave count photos out of totals, lists and reports
(filter `is_count_photo`); the night waste photo point still counts any closing-shift entry with a photo.
**Ratings: each shift rates the open shift right before it** (Tuesday AM rates Monday PM, Tuesday PM rates Tuesday AM). The owner
found the old wording ("setup", "shift swap", "close-out") confusing about who is rated (1.10.0), so always name the day and
the shift with `shiftName()` ("Monday PM"), say "how they left the kitchen", and keep the two numbered steps (1 When you come
in, 2 Before you leave) and the who-rates-whom strip (`Relay`) on Shift Handoff. `previousShift`/`nextShift`
(`src/lib/handoff.ts`) skip `app_settings.closed_days` (Setup → Store name & shift times, Sunday by default).
`show_rated_lead` (Setup → Shift Handoff & ratings, default on) names the lead on the rating card or only the shift. Home rows open
`/handoff?shift=AM&part=rate|leave`, so a card opens its own shift; on the tablet, finishing an earlier shift's handoff stays
credited to the lead who ran it.
**Checklists** are the store's own lists (AM: Opening Checklist, Pre-Peak Morning; PM: Pre-Peak Night, Closing Lead,
General Closing, Dishes Closing; the generic starter lists are hidden, not deleted). A task can have a "start by" time (`checklist_items.due_time`)
and a how-to note (`details`): consecutive tasks with the same time share a heading. It is when to **start**, never a deadline (1.23.0, "I don't have their end time … I only know when they start by"): nothing on a checklist is called late; the check-off logs who and at what time.
Pasting "7:00 PM Task" in the Setup builder sets the time, "Monday: Task" the day.
**Days of the week** (1.11.0, the owner wants "a Monday closing checklist, a Tuesday closing checklist"): `days` on
`checklist_templates` and `checklist_items` (0 = Sunday, empty = every day; ignored on weekly lists). `useChecklists` filters by the
date and returns `otherDays`; anything already checked off that day stays visible. Helpers in `src/lib/days.ts`, `DayPicker`,
and in Setup → Checklists the `DayPreview` card and `CopySheet`. Points use `private.daily_lists_done()`: a list counts when
every task that shows that day is checked. Never save an empty `days` when the meaning is "no days": empty is every day.
**Position checklists** have a typed to-do list (`position_tasks`, admins write it) next to the attached photo/PDF (1.11.0, the owner
wants both side by side "for the time being" while they sort out which task belongs where). Check-offs go to `position_checks` per date **and
shift**, so every shift starts fresh; they earn no lead points and aren't in the Monthly Report. (Since 1.17.0 that is only for to-dos without a part of the day, see below.)
**Cleaning** (1.12.0-1.13.0): `cleaning_tasks.days` (certain weekdays instead of `every_days`) and `checklist_ids` (the HOH Lead checklists a
job also shows on, when due; one `cleaning_logs` row serves both places; cleaning counts in the list's ring but not in the "finished
checklist" points). `app_settings.cleaning_owner` = `closing` (default, the owner: "till I change it, it'll be closing lead Cleaning hub")
makes every job the closing shift's and names it in the band; each job's own `shift` is kept.
The **cleaning crew** (`cleaning_crew`, Setup → Closing leads): 4-5 people, each with their own nights, 6-8 and 8-close (`time_block`), a
picture of every finished job (`cleaning_crew_photo`, enforced by `require_cleaning_photo()`), expectations and consequences. A job with a
`crew_id` is that person's, on their nights; the others belong to whoever closes that night (`private.cleaning_people(date)`, mirrored in
`demo.ts`). A cron job saves each night to `cleaning_plan`, so later changes never rewrite who missed what. The record is for
directors and admins only (RLS on `cleaning_plan`): keep it off team screens.
**One closing lead a night** (1.29.1, the owner: "each day we only have one closing lead … multiple labeled for each day … means we have those people that are available to do it"): the names on a day are who COULD close, never a team. The whole night's cleaning is one person's
(`private.night_closer()`: whose name is on that night's cleaning, or the only one who has that day; unknown = `crew_id` null, shown as "Nobody's name was picked", counted for no one). Never split a night's tasks between the names, write "A or B", and plan each night's cleaning for ONE person with two hours (6 to 8).
**1.14.0**: say "cleaning task", never "job", on screen (the store has a position called Jobs). `cleaning_split` = `day` (default: each person
has their own day, each day its own tasks; `crew_id` is ignored) or `area` (`crew_id` applies). `every_days` > 7 together with `days` means
"every month, on a Tuesday". `cleaning_hub_name` is the page's name, its own setting (it used to follow `cleaning_owner`, and the owner lost
the "Closing Lead" title by tapping that). `checklist_items.opens` (`cleaning` / `waste` / `handoff`) puts a button on a checklist task;
`cleaning` also shows the list's cleaning right under that task. The hub takes `?job=<id>` and a `from` state for the way back.
**1.15.0** (since 1.17.0 this is on the Closing Lead page): the closing lead's cleaning reads like the Closing Lead List, in two parts: 1 today's weekly cleaning (the owner's words since 1.21.1, never "PM cleaning"), 2 the monthly cleaning (`cleaning_tasks.monthly`; on set days since 1.19.0). All counts come from `tonight()` in `src/lib/useCleaning.ts`,
and `private.cleaning_people` mirrors it. On a checklist, the task with `opens = 'cleaning'` shows both parts under it and checks itself off when they're done
(`syncCleaningLines`); it stands for the cleaning in the ring.
**Parts of the day** (1.15.0): the Checklists page has the owner's five places (Opening checklist, Lunch transition, Shift change, Dinner prep, Closing) in
`app_settings.day_parts`; `checklist_templates.part` is the place, `start_time` its own time (empty = the place's). `startOf()` puts "Starts 7:00 PM" on the
front of every list. Empty places stay visible on purpose.
**Closing expectations** (1.15.0): `/expectations`, a card on Home that closing leads (HOH Leads while nobody is on that list) read and acknowledge (`lead_acknowledgments`, no edits or deletes from the app;
signed by the lead picked on a shared device). Words, switch, "Once / Every time they close" and "Ask everyone again" (raises `version`) in Setup → Closing
expectations (`app_settings.lead_expectations`). Only directors and admins see who hasn't. While `show` is off, only they see the page.
**Announcements** (1.16.0, the owner wants people to acknowledge them "on the front when they log in under their name"): `/announcements`, posted by
directors and admins (`announcements`; taken down, never deleted). `ReadFirst` (in `Layout`) pops up whatever is unread, closing expectations included, as soon as
a lead picks their name or someone signs in, one at a time; "Later" leaves the card on Home. The button sits at the very end on purpose, so nobody signs without
scrolling past everything. `useToRead()` is the one list of what's left; signatures are `lead_acknowledgments` (`announcement_id`, empty = the expectations; `version`
must match, so raising it asks again). Directors and admins who don't lead aren't asked. `audience` `team` reaches team members only through their own accounts.
**Closing Lead page** (1.17.0, the owner wants the closing lead's checklist and cleaning "all in one place"): `/closing` (`src/pages/Closing.tsx`, section key
`closing`; reordered in 1.18.0, see below): that day's closing list (`closingLists()` in `src/lib/closing.ts`, so a Monday list takes over by itself), tonight's cleaning, closing
expectations, and "Before you leave" (other closing lists, waste picture, handoff). Name and what's on it: Setup → Closing Lead page
(`app_settings.closing_page`). The general **Cleaning Hub** (`/cleaning`, by area) is back under its plain name but turned off for the team through Setup →
Sections on or off; keep it working, the owner may turn it on. Home and checklists send people to the Closing Lead page. `cleaning_hub_name` is now only the
heading over the closing lead's cleaning.
**Closing leads** (1.18.0, the owner: "It's not a hoh lead who is doing it. Some are leaders and some aren't … hand selected people"): the old "cleaning crew" is
called **Closing leads** on screen (Setup → Closing leads, table still `cleaning_crew`). Each one links to a `hoh_leads` row (`lead_id`, trigger
`link_closing_lead`); someone who isn't an HOH Lead gets a `closing_only` row, kept out of the leads list, schedule, ratings, handoff and points
(`actor_lead_id()` refuses it, `actor_name()` accepts it while they're on the list). On a shared device `ClosingScope` (`src/lib/app.tsx`) credits
`/closing`, `/expectations` and pages opened from there to the closing lead picked for that day (`CloserPicker`); the handoff stays the HOH Lead's. With
anyone on the list, the closing expectations are asked of them instead of the HOH Leads.
**Order of the closing page** (1.18.0, "I hate when early tasks are put at the end of the screen"): `/closing` runs in the order of the night: 1 Cleaning (6-8; cleaning only,
not the closing list), 2 Closing (8-close), 3 Before you leave, with a bar that sticks to the top. Tasks sort by time everywhere (`inTimeOrder()` in `useChecklists.ts`). Never
put an early task under a later one. The whole closing list is under Closing, also a task that starts at 7:00 for a
head start (1.27.0; until then those sat in the Cleaning part).
**Closing position checklists** (1.18.0): `positions.closing`, their own area on Checklists and their own Setup page; done once a night, no parts of the day, shown on the closing page
under "Keep an eye on". Migration 0041 typed in the store's paper lists for every position (closing parts there, the rest by part of the day).
**iPad link** (1.18.0): `/tablet` (admins; menu "iPad link", Setup → HOH Kitchen Tablet) shows the team link as a QR code made on the device, never through an outside service.
**Closing leads and HOH Leads are two different things** (1.18.1, the owner's words): the schedule, the ratings and the handoff are the HOH Lead's; say "HOH Lead Schedule" and "HOH Lead
Scores" on screen. The Closing Lead page leaves the handoff out (`closing_page.hide` starts with `handoff`; switch in Setup → Closing Lead page).
**Prep time** (1.18.1, "shift change is at 2 but you start prepping at 1"): `day_parts[].prep`, set next to the start time in Setup → Checklists, shown first by `PartTimes`.
**Closed days are out of the whole app** (1.18.2, "Everything involving Sunday should be out of the app because we don't open on Sundays"): never hard-code Sunday; everything follows
`app_settings.closed_days` (Setup → Store name & shift times). Any screen that lists, picks or steps through days uses the helpers in `src/lib/handoff.ts` (`isClosed`, `openDay`, `orOpenDay`, `openWeek`).
On a closed day `closedToday` (app context) swaps Home's shift cards, Checklists, Closing Lead, Cleaning Hub, Handoff and position to-dos for `ClosedToday`, nobody is asked who's leading, and no cleaning is due.
Existing entries on a day that is closed later are hidden, not deleted. `notify` skips closed days too (live since Dec 30, 2026).
**Nothing you edit is cut off** (1.18.3, "I need to make sure my task aren't cut off when I'm adjusting them"): in Setup every text box is a `GrowArea` (as tall as its words) and names and tasks are
changed in `InlineText`, which uses it. Never put a task in a one-line `<input>`, and keep a task's buttons under it (`.task-chips`), not beside it.
**Monthly cleaning on set days** (1.19.0, "put in one a day of the month and not just ask to pick one because we need to ensure consistency"; replaces the picking of 1.15.0): `cleaning_tasks.month_slot` = which
open day of the month (closed days skipped, so it's always one a day; past the end of a short month = its last open day). `monthlyDay()` in `src/lib/handoff.ts` = `private.monthly_day()`; a trigger gives a new task the emptiest
day. Setup → Cleaning tasks shows the dates for this or next month; picking a taken day swaps the two. A task whose day went by is `missed`: listed under "Missed this month", never counted against tonight, gone on the 1st; one added
after its day starts next month. `cleaning_monthly_per_night` is unused but kept. Never bring back "pick one".
**Start times on every list** (1.19.0, "On all the checklist I need you to have a start time"): `startOf()` for HOH Lead lists (own time, or the place's prep and start), `positionStart()` / `PositionStarts` for positions
(`positions.start_time`, else the parts its to-dos are in, else for a closing position the Closing part). A list without one shows admins "No start time yet".
**Start time on every closing position to-do** (1.20.0, "start times on the closing position checklist for each tasks"): `position_tasks.start_time`, empty = with the list (`taskStart()`); shown on each to-do as "Start at 8:00 PM", earliest first
(`inStartOrder()`), and the card and page say the earliest. Set on each row of the editor or by pasting "8:30 PM Task". Closing positions only: the others go by the parts of the day.
**Pictures at the end of the night** (1.19.0): one table, `night_photos` (`kind`): `shared` = **Shared Table** (`/shared-table`, section `shared`; the owner: "that doesn't go inside of the waste log", so never mix the two),
`closing` = the closing pictures of the entire kitchen (`/closing-pictures`, on Shift Handoff since 1.21.0, and shown to whoever rates that close; `app_settings.closing_photos` = on/off and one spot per picture, 5 by default, names optional;
Setup → Shift Handoff & ratings since 1.21.0), `cleaning` = the pictures of a cleaning task that needs more than one (`cleaning_tasks.photo_count`, Setup → Cleaning tasks). `require_cleaning_photo()` refuses the check-off until all are in; `logPhotos()` gives
every picture of a finished task. `checklist_items.opens_photos` is the button to the first two (its own column, because `opens` has a fixed list). None of them earn points.
**Closing pictures are the HOH Lead's, in one place** (1.21.0, "Closing pictures are to be done by the hoh lead because they take ownership of the close"; "get rid of the place where it ask for pictures in other places"): the closing shift's
**Shift Handoff → 2 Before you leave** asks for them (`ClosingSpots`) instead of that shift's own handoff pictures, and it can't hand off until all are in. Not on the Closing Lead page, Home or the menu; `/closing-pictures` only looks back by night. Settings:
Setup → Shift Handoff & ratings. They are still `night_photos` rows (kind `closing`); `lead_rating_history.photo_count` counts them.
**A monthly task's day for one month** (1.22.0, "change the days on the monthly cleaning and not change it for every month"): `cleaning_tasks.month_slots` (`{"2027-01": 12}`) wins over `month_slot` for that month (`slotIn()` / `taskDay()` in `handoff.ts`, mirrored in `private.cleaning_people`).
Setup → Cleaning tasks: "Only December / Only January / Every month"; days gone by can't be picked, and a missed task moved to a taken day shares it instead of swapping.
**The closing lead's checklist is not on Checklists** (1.22.0, "Move the closing lead checklist out of checklist and put it in the tab of closing lead"): `Checklists.tsx` leaves out `closingLists().main`; it comes back only when the Closing Lead section is off for the team. Past nights: a link at the bottom of `/closing`. In Setup it's its own page too (1.23.0, Setup → Closing Lead checklist, `ClosingListEditor`), left out of Setup → Checklists; `closingLeadLists()` finds it, a Monday or Tuesday copy included. That page also holds the choice of which list it is (`closing_page.list_id`).
**The closing lead's checklist is the same every night** (1.23.0, "remove the certain days and weekly from the closing lead checklist and remind me to add those in on the cleaning task so I don't have stuff scrambled in different places"): `TemplateEditor` with `nightly` has no day choices and no "Make a copy"; it reminds the owner to put weekly, certain-day and monthly things in Cleaning tasks, and `splitNightly()` keeps pasted "Monday: …" lines apart and takes them there. Other checklists keep their day choices. On `/closing` it has the same heading as the day's cleaning and comes before "Keep an eye on". General Closing and Dishes Closing stay on Checklists.
**Drag and drop** (1.23.0, "not click one time to go up on each task"): every list that can be reordered uses `DragHandle` + `moveRow()` (`src/components/DragHandle.tsx`) and `saveOrder()` in Setup; no up/down arrows. While dragging, the list folds to its names (`[data-sorting]`), and arrow keys work on the handle.
Lists are still shown by start time first, so a task dragged past another time goes back to its own and says why. The checklist editor shows tasks in that same order.
**What each rating means** (1.23.0): `app_settings.rating_notes` (name → description), under each name on the rating card; edited in Setup → Shift Handoff & ratings. The first four descriptions are Claude's draft.
**In-app camera** (1.21.0): a phone's own camera hands back one picture per visit, so anything taking several opens `Camera.tsx` (stays open, "From photos", fallback one after another when the camera is blocked, e.g. inside another app's frame). `PhotoPicker` with `multiple` uses it.
**Condensed** (1.21.0, "make sure we're not just taking up random real estate"): all the closing lead's work is one row on Home's PM card; no second "pick your name" card; expectations and announcements only take space on Home when there's something to read; sections off for the team sit together under "Off for the team"; More doesn't repeat what the
Kitchen tab has. Before adding a card or button, check it isn't already one tap away.
**Home follows the clock** (1.21.0, "only AM shift check list … until around 1:00 then show both but then at 3:00 only show the PM"): `inView()` in `Home.tsx` with `app_settings.home_next_before` / `home_prev_after` (minutes around the change, 1440 = all day; Setup → Store name & shift times). "Show the AM shift too" brings the other one back.
**Clearing Needs attention** (1.21.0): an X per line, Clear all, Undo, "Show what I cleared". `attention_cleared` keeps the single things behind a line (`broken:<id>`, `sched:<date>|<shift>`…) per person, so new things still show. A new kind of line must give its `ids` through `fresh()`.
**Made by tag** (1.19.0): `app_settings.made_by`, bottom of every page, Setup → Store name & shift times. The name is only in the database, not in the code.
**Lists are edited where they are** (1.19.0, "give that option to admins so I'm not having to scavenge from the backend"): "Edit this checklist" on a checklist or position page (`?edit=1`, `EditInPlace`) opens the Setup editor
(`ChecklistEdit`, `PositionEditor`, exported from `Setup.tsx`) in the page's place; the Closing Lead page has "Edit closing tasks" and "Edit cleaning tasks". Admins only.
**Change log** (1.24.0, "so I know what has been changed in the app by others"): Setup → Change log, admins only. Database triggers (`private.log_change()`, `zz_change_log` / `zz_change_log_deleted`) write `change_log`; the app can't write, edit or erase it.
**A new setup table needs both triggers**, its labels in `src/lib/changeLog.ts` and a place in `LOGGED` in `demo.ts`; a new setting needs a label there too. Repeated edits and drags within 5 minutes become one line; a deleted list keeps its tasks in `contents`.
Account actions that go through the edge functions are noted with `note_account_change()`.
**Nobody asks to be let in** (1.28.0, "that's kind of wonky for like everybody to have to request permission"): `handle_new_user()` gives a new account `app_settings.signup_role` (`team_member` default, or `pending`; Setup → Team accounts) and writes
a `joined` line in the change log (action `joined`, area `profiles`). "Waiting for a role" (Home, Setup) only shows while the setting is `pending`; otherwise someone without access was put there on purpose. Never bring approval back as the default.
**Boil Outs** (1.25.0, "how long each Henny has lasted … every AM shift has to start a boil out … if they don't do that number, give them the option to tell me why"): `/boil-outs`, section `boilout`, a row on the AM card on Home. Hennies are `fryers`, answers are `boil_outs`
(one planned answer a day, extras allowed; the database refuses another Henny without a reason). Nothing stores the day count: `dayCount()` in `src/lib/useBoilOuts.ts` counts from the last boil out, or from `count_from` when it was set by hand later, so Undo needs nothing else.
`pickFor()`: a Henny with set days (`every_weeks` from `next_on`; spicy ones start as every other Saturday, two of them on opposite Saturdays) goes first on its day and for a week after if missed; otherwise the one that has gone the longest. Always say why. Setup → Boil outs
(`app_settings.boil_outs`: shift, start by, day 0 or 1 after a boil out, closed days count, reasons, how-to). The owner enters the real Hennies; never make any up on the live app.
**Fry Hennies** (1.26.0): two kinds of Henny, `fryers.kind`: chicken (refined peanut oil, spicy ones included) and fry (canola oil). The fry ones have their own rotation, only on `boil_outs.fry_days` (Saturday), whichever has gone the longest; a missed one waits for the next
fry day, it never moves to a weekday. A Saturday can ask for a chicken and a fry one: `boil_outs.planned` is the chicken answer, `for_fry` the fry answer, neither = an extra. One can't stand in for the other. Go through `todays` from `useBoilOuts()`; the oil names are in Setup → Boil outs.
**Subtasks** (1.17.0, "it looks like I'm walking a baby instead of making them feel trusted"): `checklist_items.parent_id` and `position_tasks.parent_id`, one level
deep. They are optional and never count (ring, points, report); ticking the last one finishes the big task. **They start open** with the arrow down, and the arrow closes them
(1.27.0, "make sure it's down at first so that they see it and they can't say that they didn't see it"; they used to start folded). In Setup an indented line or one starting with `>` becomes a subtask when pasting (`parseTasks`).
**No name on a task until it's done** (1.27.0, "keep their name off of the task until they've hit complete, and then show them that their name is attached to it and the time"): `DoneBy` ("Done by Riley at 8:42 PM") on every
finished task, no name before that, not even on "Last done". `private.cleaning_people` and `cleaning_plan` only feed the record directors and admins see.
**Notes keep their lines** (1.27.0): every how-to, notice and note is shown with `NoteText` (steps "1." and bullets "-" on their own lines, words lined up; steps typed as one long line are split), and `NotePreview` under a how-to box in Setup shows
what the team will see. Never print a note as plain text in a span.
**AM/PM only, never military time** (1.27.0): the owner's phone is on military time and the app must not follow it. Show times with `formatTime` / `formatClock` / `formatDateTime` (fixed to `en-US`, `hour12`), and ask for one with `TimePick`
(hour, minutes, AM/PM buttons); never `<input type="time">`, which follows the phone. Values are still stored as "19:00".
**Position to-dos by part of the day** (1.17.0): `position_tasks.part` = a `day_parts` key. One with a part is done once that day whichever shift did it; one
without ("Any time") starts fresh every shift. Pasting a line that is just a part's name puts what follows there (`partLine`).
**Printed checklists** (1.29.0, "take a picture of this in the app … I don't want them to go through the entire checklist in the app"; "have them enter in their name at the top of it"): `on_paper` on `checklist_templates` and `positions` ("Done on paper" in
the editor). The team then never sees the list, only its pictures: `/pictures/list/<id>` or `/pictures/position/<id>` (`PictureList`), which the QR code on the printout opens with no sign-in. Name first, then one button per picture task. On a shared account
the typed name (`taken_by`, `set_attribution()`; only with a photo) is the credit, no HOH Lead is asked for, and `Layout` keeps pop-ups and banners off that page. A paper list's ring, Home row, points (`daily_lists_done`) and report count only its picture tasks. `useChecklists`
gives `items` (what's done in the app) and `whole` (all of it). `/pictures` shows every picture by day with what's missing. `/print/list|position/<id>` (admins) prints the list, only the picture tasks, or just the QR code; the code holds the team link, so it's drawn on the device
(`QrCode.tsx`) and a new team link makes old printouts stop working. Position to-dos can ask for a photo too (`position_tasks.requires_photo`, `position_checks.photo_path`).
**Waste Log back end** (1.12.0): `waste_entries.in_back_end` (null = never asked), switch `waste_ask_back_end`. The owner enters waste
in another system too and must not enter it twice.
**Sections can be turned off for the team** (Setup → Sections on or off, `app_settings.hidden_sections`, list in
`src/lib/sections.ts`): `sectionOn(key)` / `offForTeam(key)` in `app.tsx`. Off means hidden from leads, team members
and the tablet (menu, tabs, Home rows, routes via `SectionGate`, notifications in `notify`); directors and admins
still see it with an "Off" tag. It's a declutter switch, not a permission: RLS is unchanged. A new team-facing screen
or Home card should check its section.
**Test data can be hidden** (Setup → Test data, `app_settings.show_test_data`, migration 0021): the made-up "(test)"
entries are marked `is_test` on `checklist_checks`, `cleaning_logs`, `coaching_notes`, `kitchen_requests`,
`shift_handoffs`, `shift_ratings` and `waste_entries`. A restrictive read policy on each ("…: hide sample data") hides
marked rows from everyone, admins included, while the switch is off; nothing is deleted. The `keep_test_flag` trigger
stops the app from marking or unmarking rows (new entries are always real). `app.tsx` fires `REFRESH_EVENT` when the
switch changes so every screen reloads. Database functions that run as the owner (points, leaderboard) skip those
policies; they are fine today because test handoffs have no lead, but a new one that reads these tables should filter
`is_test` itself when `show_test_data()` is false. A new table of logged entries should get the same column, policy
and trigger. Test sign-in accounts are not hidden by the switch.
**The app opens without signing in** (1.8.0, the owner links to it from another app's menu; migration 0022, Setup →
Open without signing in, `app_settings.guest_access`: `link` (default) / `anyone` / `off`). One built-in account,
"Team (no sign-in)" (`profiles.is_guest`, role `kitchen`, never an admin), is shared by everyone who comes in that way.
The owner's **team link** is `https://hoh-operations-hub.vercel.app/?team=KEY`: `src/lib/guest.ts` remembers the key on the device (`hoh.teamKey`), **keeps it in the address** and puts it back when
it is missing (1.8.3: with the key removed, people who copied the address bar or added the app to a Home Screen passed
on a link that asked for a sign-in; the manifest has no `start_url` for the same reason), and asks the `account` function (`guest-enter`) for a session.
With no session, `app.tsx` tries that first and shows the sign-in screen only when it is refused. **A shared-account
session only counts if the function let it in**: it writes the session id to `private.guest_sessions`, and
`guest_session_ok()` (used by `is_active_user()`, `app_role()`, `actor_name()`) checks the mode and the link's
generation, so "Nobody" or "Make a new link" cuts every device off at once without deleting anything. Devices re-check
on focus, pull to refresh and every 3 minutes, and sign out locally on a clear "no". Rules to keep: sign the shared
account out with `{ scope: 'local' }` only (a global sign-out would end everyone's session); never let it be renamed,
promoted, given a password, a sign-in code, notifications or be deleted (database trigger + both functions refuse);
keep it out of people lists (`is_guest` filter in Team accounts, HOH Leads, the `team` action). The key lives in
`private.guest_link` and is shown only to admins on the Setup page: don't read it with SQL and never print or commit
it. Leaders sign in from More → Sign in (`/sign-in`, the normal `Login` with a "Back to the app" button); `isGuest`
in the app context hides account-only things (passkeys, password, sign out, notifications, the passkey nudge).
**Setup is an index of pages** (`Setup()` in `src/pages/Setup.tsx`, the `groups` list): Your store (Store name & shift
times, HOH Kitchen Tablet (iPad link), Phone notifications, Change log), What the team sees (Sections on or off, Test data), People (Open without signing in, Team accounts,
HOH Leads),
Daily work (Checklists, Position checklists, Cleaning tasks, Boil outs, Waste Log), Closing (Closing leads, Closing expectations, Closing Lead checklist, Closing position checklists, Closing Lead
page), Scores & points (Shift Handoff & ratings, Points). Each
tile opens its own page (`/setup?tab=key`, Back link to the index; `OLD_TABS` keeps old links working). Other screens
point to a page as "Setup → {tile label}": change a label and those texts together. A new setting goes on the page
where the owner would look for it, not on a catch-all page.
The **Leaderboard** (everyone can see it) shows only the top 5 by points for the week or month and **never
last place or anyone's breakdown**: the owner doesn't want it to be a humiliation ritual. `leaderboard()` and
`my_points()` (private "N more puts you on the board", personal accounts only, never on the store tablet). Menu, phone tabs and More page all come
from `src/lib/nav.ts`; change navigation there, not in Layout.

## Code map

- React 18 + Vite + TypeScript, plain CSS (`src/styles.css`, tokens on `:root`, light/dark/auto via
  `data-app-theme`). HashRouter (`/#/route`).
- `src/lib/app.tsx`: app context (session, profile, roles, shift, Shift Lead, settings, toasts).
- `src/lib/demo.ts`: in-browser fake database for the demo build. It mirrors the real permission rules;
  update it when you change rules, or the demo drifts (it is currently behind the live app).
- `src/pages/*`: one file per screen. `Setup.tsx` holds every admin editor.
- Charts follow the dataviz skill (validated palette, meters, words not color alone).

## Database (Supabase project `khtuqripoqqlzqdkrwym`)

- Schema in `supabase/migrations/` (0001-0056). Apply new ones with the Supabase `apply_migration` tool and
  also commit the file. **0008 has not been applied**; the owner was asked to run it in the SQL editor.
- Row-level security on every table. Names on entries are filled in by the database (attribution triggers,
  `actor_name()`), never sent by the app. Write rules for who can do what in SQL policies/functions, then
  mirror them in the UI and in `demo.ts`.
- **Never work around the Supabase confirmation for destructive SQL** (DROP, DELETE of real data, deleting
  accounts the owner didn't ask about). Prefer `ALTER POLICY` / `CREATE OR REPLACE` / `ADD COLUMN` in
  migrations; if something destructive is needed, ask the owner first or give them the SQL to paste.
- Edge functions in `supabase/functions/` (deploy with the Supabase tool, `verify_jwt: false`; each checks
  the caller itself):
  - `account`: passkey sign-up, sign-in codes, team view, remove passkeys, delete account (admins); `guest-enter`
    (public: lets a device in without signing in when the mode and the team link allow it), `guest-link` and
    `guest-new-link` (admins).
  - `set-password`: admins set a temporary password for email accounts.
  - `notify`: phone notifications: handoff not submitted 30 minutes after a shift ends, new broken/needed post
    (to directors and admins), shift rated (to its lead). Each kind has a switch in Setup → Phone notifications
    (`app_settings.notify_kinds`). The owner had "schedule sent" and "shift reminder" removed in 1.7.0: don't
    bring them back (the `notified_at` / `reminded_at` columns on `shift_schedule` are unused but kept). A
    database cron job calls it every 10 minutes; database triggers call it for new posts and ratings
    (`private.call_notify`). Signing keys live in `private.push_config` (never in the repo); the public
    key is in `src/lib/push.ts`.

## Checking your work

1. `npm run build` (type-checks too). `npm run build:demo` if you touched `demo.ts`. Bump the version in
   `package.json` (shown in Account). The demo build is the quickest way to try admin screens (its Director is an
   admin): serve `dist-demo/` and click through it, because it uses MemoryRouter and ignores the address.
2. Talk to the real database from Node with `NODE_USE_ENV_PROXY=1` (the sandbox needs its proxy).
3. Screens on real data, phone and tablet, no deploy needed:
   `HOH_EMAIL=… HOH_PASSWORD=… [HOH_THEME=dark] node scripts/check-screens.cjs <out-folder> [/route …]`
   (the house style asks for light and dark).
   It serves `dist/` under the live address, so passkeys behave as in production. For passkey flows, add
   Chrome's virtual authenticator (CDP `WebAuthn.addVirtualAuthenticator`) to the same setup.
4. Test accounts (example.com emails, names start with "Test" / "Zz Test"): Test Director, Test Member,
   Store Kitchen. Passwords are not stored here; an admin can reset one with `set-password`. To test admin
   screens, temporarily set `is_admin = true` on Test Director **and set it back afterwards**.
   To test the no-sign-in flow on real data, open `/?team=KEY` in the same served-build setup; get the key by reading
   the link field on the admin's Setup page inside the test (don't print it). The demo has a "No sign-in (team link)"
   account for the screens.
5. Look at the screenshots yourself, and check for sideways scrolling at phone width (the script measures
   against the device width, because a too-wide page makes the phone zoom out and `innerWidth` grows with it).
   `.shell` clips sideways overflow as a safety net; the script switches that off while measuring so real
   overflow still shows up. Before adding a CSS class, search `src/styles.css` for the name: a second rule with an
   existing name quietly restyles other screens (a new `.plain-list` once changed the Monthly Report lists).
   **No zooming** (1.29.2, the owner: "you shouldn't be able to zoom in because you don't need to"): a phone keeps a pinch zoom even after a reload, so the app kept opening zoomed in.
   `src/lib/noZoom.ts`, the viewport tag and `touch-action` lock it (the lock opens while the page is zoomed, so nobody gets stuck). A position's photo or PDF opens on its own page, where zoom works: keep it that way.
   Pop-ups are sized with `dvh`, not `vh`: on phones `vh` counts the space behind the browser's address bar, which hid
   the X of tall sheets (the HOH Lead chooser).
   Rows of buttons wrap on phones instead of scrolling sideways, and every input,
   select and textarea stays at 16px or larger (smaller text makes iPhones zoom in on tap and stay zoomed).

## Publishing

- Work on branch `claude/dazzling-darwin-2jdnrd`; commit and push there.
- Deploy with the Vercel tool `create_deployment`: team `team_Z3WkabKZtiSOMv6ZWul3P1AG`, project
  `prj_tapY3if1CUW3aH1zLIFNsJrQANs7`, `target: production`, gitSource github
  `emanuelbrown71203-ship-it/HOHOperationsHub` at the pushed commit. Then confirm `READY` with `get_deployment`.
- This sandbox can't open vercel.app directly; use Vercel's `web_fetch_vercel_url` to check the live page.
- The shareable demo (claude.ai artifact) is built with `npm run build:demo` and is behind the live app.

## Open items

- Sample data labeled "(test)" is in the live database (hidden or shown with Setup → Test data), and three test
  accounts (Test Director, Test Member, Store Kitchen). Delete them only when the owner says so. The store's 12
  real HOH Leads are on the list; the "(test)" leads are gone.
- The test-data switch was checked in the demo and read-only on the live database (marked counts, the mark can't
  be removed from the app). Turning it off on the live store hasn't been tried by Claude: the self-undoing SQL
  check asked the owner for a confirmation that went unanswered.
- Opening without signing in (1.8.0) was tested on the live database with the served build (team link, wrong link,
  plain address, sign in and back out, new link, Nobody, Anyone) and in the demo, light and dark. Not tried: passkey
  sign-in from the background screen (only email sign-in), saving entries as the shared account on live (same path as
  the store tablet), and the other app showing this one inside its own screen (a frame) instead of opening it; it
  isn't known which app that is. In the first admin run one check failed once (a phone on a replaced link wasn't sent
  to the sign-in screen after a synthetic "page shown" event); it passed on every later run and in a separate idle
  test, and the cause was never found. Claude doesn't know the current team link; the owner copies it from Setup.
- Closing expectations are written on the live app but off for leads: "What done looks like" and "What happens when it's missed" are Claude's draft
  until the owner confirms them. The owner has set every part's start time; most of the real cleaning tasks and position to-dos are still to come.
- Notifications haven't been confirmed on a real phone yet (owner to tap "Send a test" in Account).
- No HOH Lead test account exists, so "You lead next", "Your lead score" and "Notes for you" on Home haven't
  been seen on screen.
- Unused but kept (no history lost, no destructive SQL): `equipment`, `equipment_logs` (old fryer logs and
  issues; open/recent issues were copied into `kitchen_requests`), `team_members`, `position_signoffs`.
