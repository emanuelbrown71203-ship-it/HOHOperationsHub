import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { supabase, errorMessage } from '../lib/supabase';
import { useRealtime } from '../lib/useRealtime';
import { addDays, formatDateTime, formatDay, formatTime } from '../lib/dates';
import { nextShift, previousShift, shiftName, shiftWhen, type ShiftRef } from '../lib/handoff';
import { removeFiles, uploadFile } from '../lib/files';
import { shiftTone } from '../lib/tone';
import { useSchedule } from '../lib/useSchedule';
import type { HandoffPhoto, NightPhoto, ShiftHandoff, ShiftRating } from '../lib/types';
import { ClosedToday } from '../components/ClosedToday';
import NoteText from '../components/NoteText';
import Icon from '../components/Icon';
import Stars, { RATING_WORDS } from '../components/Stars';
import { PhotoPicker, PhotoThumb } from '../components/Photo';
import { ClosingPhotosOf, ClosingSpots } from '../components/NightPhotos';
import Fold from '../components/Fold';
import { pictures, spotsDone, useNightPhotos } from '../lib/useNightPhotos';
import { useConfirm } from '../components/Confirm';

const key = (date: string, shift: string) => `${date}|${shift}`;

/** Handoffs + photos for the last two weeks, kept live. */
export function useHandoffs(today: string) {
  const { canViewScores } = useApp();
  const [handoffs, setHandoffs] = useState<ShiftHandoff[]>([]);
  const [photos, setPhotos] = useState<HandoffPhoto[]>([]);
  const [ratings, setRatings] = useState<ShiftRating[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    const { data } = await supabase
      .from('shift_handoffs')
      .select('*')
      .gte('shift_date', addDays(today, -14))
      .order('shift_date', { ascending: false });
    const list = (data as ShiftHandoff[]) ?? [];
    setHandoffs(list);
    if (list.length) {
      const ids = list.map((h) => h.id);
      const [{ data: ph }, rt] = await Promise.all([
        supabase.from('handoff_photos').select('*').in('handoff_id', ids).order('created_at'),
        canViewScores ? supabase.from('shift_ratings').select('*').in('handoff_id', ids) : Promise.resolve({ data: [] }),
      ]);
      setPhotos((ph as HandoffPhoto[]) ?? []);
      setRatings((rt.data as ShiftRating[]) ?? []);
    } else {
      setPhotos([]);
      setRatings([]);
    }
    setLoading(false);
  }, [today, canViewScores]);
  useEffect(() => {
    load();
  }, [load]);
  useRealtime(['shift_handoffs', 'handoff_photos', 'shift_ratings'], load);

  const byKey = useMemo(() => new Map(handoffs.map((h) => [key(h.shift_date, h.shift), h])), [handoffs]);
  const photosFor = useCallback((h?: ShiftHandoff) => (h ? photos.filter((p) => p.handoff_id === h.id) : []), [photos]);
  const ratingFor = useCallback((h?: ShiftHandoff) => (h ? ratings.find((r) => r.handoff_id === h.id) : undefined), [ratings]);
  return { handoffs, byKey, photosFor, ratingFor, loading, reload: load };
}

export default function Handoff() {
  const { today, closedToday, shift: nowShift, shiftNames, settings, leads } = useApp();
  // Home links to one shift's card; without that, the page is about the shift running now.
  const [params] = useSearchParams();
  const asked = params.get('shift');
  const part = params.get('part');
  const shift = asked && shiftNames.includes(asked) ? asked : nowShift;
  const timing: Timing = shift === nowShift ? 'now' : shiftNames.indexOf(shift) < shiftNames.indexOf(nowShift) ? 'past' : 'later';
  const { handoffs, byKey, photosFor, ratingFor, loading, reload } = useHandoffs(today);
  // The closing shift's pictures are the closing pictures: one for each part of the kitchen.
  const { photos: closingShots, reload: reloadShots } = useNightPhotos('closing', addDays(today, -14), today);
  const closing = shiftNames[shiftNames.length - 1];
  const closingOf = (date: string, s: string) => (s === closing ? closingShots.filter((p) => p.log_date === date) : []);
  const askClosing = settings.closing_photos.on && settings.closing_photos.spots.length > 0;
  const prev = previousShift(today, shift, shiftNames, settings.closed_days);
  const next = nextShift(today, shift, shiftNames, settings.closed_days);
  const { entryFor } = useSchedule(prev.date, next.date);
  const leadOf = (r: ShiftRef) => byKey.get(key(r.date, r.shift))?.lead_name ?? leads.find((l) => l.id === entryFor(r.date, r.shift)?.lead_id)?.name ?? null;
  const leaveRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!loading && part === 'leave') leaveRef.current?.scrollIntoView({ block: 'start' });
  }, [loading, part]);
  const prevHandoff = byKey.get(key(prev.date, prev.shift));
  const mine = byKey.get(key(today, shift));
  const running = (h: ShiftHandoff) => h.shift_date > today || (h.shift_date === today && shiftNames.indexOf(h.shift) >= shiftNames.indexOf(nowShift));
  const history = handoffs.filter((h) => !running(h) && !(h.shift_date === today && h.shift === shift) && (closedToday || !(h.shift_date === prev.date && h.shift === prev.shift)));
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? history : history.slice(0, 6);

  return (
    <div className="page sec-handoff">
      <div className="page-title">
        <span className="page-icon"><Icon name="swap" size={22} /></span>
        <h1>Shift Handoff</h1>
      </div>

      {loading ? (
        <div className="spinner" />
      ) : (
        <>
          {closedToday && <ClosedToday />}
          {!closedToday && timing !== 'now' && (
            <div className="banner banner-info other-shift">
              <Icon name="clock" />
              <span>This is the <strong>{shiftName({ date: today, shift })}</strong> shift’s page. It’s the {nowShift} shift right now.</span>
              <Link to="/handoff" className="btn btn-ghost btn-sm">Go to {nowShift}</Link>
            </div>
          )}
          {!closedToday && <><Relay prev={prev} mine={{ date: today, shift }} next={next} leadOf={leadOf} yours={timing === 'now'} />
          <RateCard key={`rate-${prev.date}-${prev.shift}`} date={prev.date} shift={prev.shift} from={{ date: today, shift }} handoff={prevHandoff} rating={ratingFor(prevHandoff)} photos={photosFor(prevHandoff)} closing={closingOf(prev.date, prev.shift)} onSaved={reload} />
          <div ref={leaveRef} className="scroll-target">
            <LeaveCard key={`leave-${shift}`} date={today} shift={shift} next={next} timing={timing} lead={leadOf({ date: today, shift })} handoff={mine} photos={photosFor(mine)} closing={shift === closing && askClosing ? closingOf(today, shift) : undefined} onPhotos={reloadShots} onSaved={reload} />
          </div></>}

          <section className="stack">
            <h2 className="section-title">Earlier shifts</h2>
            <p className="muted small">What each shift left behind, and whether the shift after it rated them. {(askClosing || closingShots.length > 0) && <Link to="/closing-pictures" state={{ from: { path: '/handoff', name: 'Shift Handoff' } }}>See the closing pictures night by night</Link>}</p>
            {history.length === 0 ? (
              <div className="empty">No earlier handoffs yet.</div>
            ) : (
              <div className="handoff-history">
                {shown.map((h) => (
                  <HistoryRow key={h.id} handoff={h} rating={ratingFor(h)} photos={photosFor(h)} closing={closingOf(h.shift_date, h.shift)} tone={shiftTone(shiftNames, h.shift)} />
                ))}
                {history.length > shown.length && (
                  <button className="btn btn-ghost btn-block" onClick={() => setShowAll(true)}>Show all {history.length} from the last two weeks</button>
                )}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

type Timing = 'past' | 'now' | 'later';

/** Who rates whom, drawn as a relay: the shift before → this shift → the next one. */
function Relay({ prev, mine, next, leadOf, yours }: { prev: ShiftRef; mine: ShiftRef; next: ShiftRef; leadOf: (r: ShiftRef) => string | null; yours: boolean }) {
  const { today, shiftNames, settings } = useApp();
  const stop = (r: ShiftRef, me: boolean) => {
    const lead = me || settings.show_rated_lead ? leadOf(r) : null;
    return (
      <li className={`relay-stop tone-${shiftTone(shiftNames, r.shift)} ${me ? 'me' : ''}`}>
        <small>{me ? (yours ? 'Your shift' : 'This shift') : shiftWhen(r, today, shiftNames)}</small>
        <strong>{shiftName(r, 'short')}</strong>
        {lead && <span>{lead}</span>}
      </li>
    );
  };
  return (
    <section className="card relay-card">
      <h2>Each shift rates the one before it</h2>
      <ol className="relay" aria-label="Who rates whom">
        {stop(prev, false)}
        <li className="relay-link"><Icon name="back" size={18} /><span>{yours ? 'You rate them' : 'rates'}</span></li>
        {stop(mine, true)}
        <li className="relay-link"><Icon name="back" size={18} /><span>{yours ? 'They rate you' : 'rates'}</span></li>
        {stop(next, false)}
      </ol>
    </section>
  );
}

/* ---------------- 1. Coming in: rate how the shift before left it ---------------- */
export function RateCard({
  date,
  shift,
  from,
  handoff,
  rating: existing,
  photos,
  closing,
  onSaved,
}: {
  date: string;
  shift: string;
  /** The shift doing the rating. */
  from: ShiftRef;
  handoff?: ShiftHandoff;
  rating?: ShiftRating;
  photos: HandoffPhoto[];
  /** The closing pictures, when that shift closed the kitchen. */
  closing: NightPhoto[];
  onSaved: () => void;
}) {
  const { ensureActor, actorLeadId, actorName, toast, leads, myLeadId, canViewScores, isManager, isKitchen, settings, today, shiftNames } = useApp();
  const rated = !!handoff?.rated_at;
  const [editing, setEditing] = useState(!rated);
  const [rating, setRating] = useState(0);
  const cats = settings.rating_categories;
  const [scores, setScores] = useState<Record<string, number>>({});
  const filled = cats.filter((c) => scores[c]).length;
  const overall = cats.length ? (filled ? cats.reduce((n, c) => n + (scores[c] ?? 0), 0) / filled : 0) : rating;
  // No lead recorded yet? The schedule says who ran the shift.
  const { entryFor } = useSchedule(date, date);
  const scheduled = handoff?.lead_id ? null : leads.find((l) => l.id === entryFor(date, shift)?.lead_id) ?? null;
  const shiftLeadId = handoff?.lead_id ?? scheduled?.id ?? null;
  const [comment, setComment] = useState('');
  const [pickedLead, setPickedLead] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setEditing(!handoff?.rated_at);
    setRating(0);
    setScores({});
    setComment('');
  }, [handoff?.rated_at]);

  const leadName = handoff?.lead_name ?? scheduled?.name ?? leads.find((l) => l.id === pickedLead)?.name ?? null;
  // The name can be left off the card (Setup → Shift Handoff & ratings); the shift is always named.
  const shownLead = settings.show_rated_lead ? leadName : null;
  const them = shiftName({ date, shift });
  const when = shiftWhen({ date, shift }, today, shiftNames);
  const raterLeadId = isKitchen ? actorLeadId : myLeadId;
  const ownShift = !!raterLeadId && !!shiftLeadId && shiftLeadId === raterLeadId;
  const canChange = isManager || (!!actorName && handoff?.rated_by_name === actorName);

  async function save() {
    if (cats.length ? filled < cats.length : !rating) return toast(cats.length ? 'Give every category a star rating' : 'Tap the stars first', 'error');
    if (!shiftLeadId && !pickedLead) return toast(`Choose who led the ${them} shift`, 'error');
    if (!ensureActor()) return;
    setSaving(true);
    const { error } = await supabase.rpc('rate_setup', {
      p_date: date,
      p_shift: shift,
      p_scores: cats.length ? Object.fromEntries(cats.map((c) => [c, scores[c]])) : null,
      p_rating: cats.length ? null : rating,
      p_comment: comment.trim() || null,
      p_lead_id: actorLeadId,
      p_rated_lead_id: shiftLeadId ? null : pickedLead,
    });
    setSaving(false);
    if (error) return toast(errorMessage(error), 'error');
    toast(`Your rating of ${them}${shownLead ? ` (${shownLead})` : ''} is saved`);
    setEditing(false);
    onSaved();
  }

  const count = photos.length + closing.length;
  const hasLeft = count > 0 || !!handoff?.notes;
  const leftSummary = [count ? pictures(count) : '', handoff?.notes ? 'a note' : ''].filter(Boolean).join(' and ');
  const leftForYou = (
    <>
      {handoff?.notes && (
        <blockquote className="handoff-note">
          <NoteText text={handoff.notes} />
          <cite>{handoff.notes_by_name}{handoff.notes_at ? ` · ${formatTime(handoff.notes_at)}` : ''}</cite>
        </blockquote>
      )}
      {photos.length > 0 && <div className="photo-grid">{photos.map((p) => <PhotoThumb key={p.id} path={p.path} label={p.uploaded_by_name} />)}</div>}
      <ClosingPhotosOf photos={closing} />
      {!hasLeft && <p className="muted small">They didn’t leave any pictures or notes. You can still rate how you found the kitchen.</p>}
    </>
  );

  return (
    <section className="card rate-card">
      <span className="step-tag"><b>1</b> When you come in</span>
      <h2>Rate how {them} left the kitchen</h2>
      <p className="step-lede">
        That’s the shift right before {shiftName(from)} ({when}). {rated ? '' : 'How ready was the kitchen when you walked in?'}
      </p>

      {shownLead && !(pickedLead && !shiftLeadId) && (
        <div className="rated-lead">
          <span className="avatar sm" aria-hidden="true">{shownLead.slice(0, 1).toUpperCase()}</span>
          <span>{rated ? 'Rated' : 'You’re rating'}: <strong>{shownLead}</strong>, who led {them}</span>
        </div>
      )}

      {rated && !editing ? hasLeft && <Fold title={`What ${them} left for you`} summary={leftSummary}>{leftForYou}</Fold> : (
        <div className="left-for-you">
          <span className="eyebrow">What {them} left for you</span>
          {leftForYou}
        </div>
      )}

      {ownShift && !rated ? (
        <p className="own-shift">
          {isKitchen
            ? <>{actorName} is selected on this device and also led {them}, so they can’t rate it. Tap the HOH Lead name at the top and pick who is rating.</>
            : <>You led {them}, so you can’t rate it. Someone else on {shiftName(from)} needs to.</>}
        </p>
      ) : editing ? (
        <div className="rate-form">
          {!shiftLeadId && (
            <div className="field">
              <span>Who led {them}?</span>
              <div className="chips">
                {leads.filter((l) => l.id !== myLeadId).map((l) => (
                  <button key={l.id} type="button" className={`chip ${pickedLead === l.id ? 'on' : ''}`} onClick={() => setPickedLead(l.id)}>{l.name}</button>
                ))}
              </div>
            </div>
          )}
          {cats.length > 0 ? (
            <>
              <div className="cat-rows">
                {cats.map((c) => (
                  <div key={c} className="cat-row" role="group" aria-label={c}>
                    <span className="cat-what">
                      <span className="cat-name">{c}</span>
                      {settings.rating_notes[c] && <small><NoteText text={settings.rating_notes[c]} /></small>}
                    </span>
                    <Stars value={scores[c] ?? 0} onChange={(v) => setScores((s) => ({ ...s, [c]: v }))} />
                  </div>
                ))}
              </div>
              <span className="rating-word">
                {filled === 0 ? 'Give each part 1 to 5 stars.' : `Overall ${overall.toFixed(1)} · ${RATING_WORDS[Math.round(overall)]}${filled < cats.length ? ` (${cats.length - filled} left)` : ''}`}
              </span>
            </>
          ) : (
            <>
              <Stars value={rating} onChange={setRating} size="lg" />
              <span className="rating-word">{RATING_WORDS[rating] || 'Tap 1 to 5 stars.'}</span>
            </>
          )}
          <textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Anything they did great, or should fix next time? (optional)" aria-label="Rating comment" />
          <div className="row-gap wrap">
            {rated && <button className="btn btn-ghost" onClick={() => setEditing(false)}>Cancel</button>}
            <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : rated ? 'Save new rating' : `Save my rating of ${them}`}</button>
          </div>
          <span className="muted small">The stars count for {shownLead ?? `whoever led ${them}`}, not for you.{canViewScores ? '' : ' Only management can see them.'}</span>
        </div>
      ) : (
        <div className="rated">
          {canViewScores && existing ? (
            <>
              <Stars value={existing.rating} />
              <div>
                <strong>{RATING_WORDS[existing.rating]}{existing.category_scores && existing.score ? ` · ${Number(existing.score).toFixed(1)}` : ''}</strong>
                <CategoryChips scores={existing.category_scores} />
                {existing.comment && <p className="rated-comment">“{existing.comment}”</p>}
                <span className="muted small">Rated by {existing.rated_by_name} · {formatTime(existing.rated_at)}</span>
              </div>
            </>
          ) : (
            <div>
              <strong className="rated-check"><Icon name="done" size={16} /> Rated</strong>
              <span className="muted small">By {handoff?.rated_by_name}{handoff?.rated_at ? ` · ${formatTime(handoff.rated_at)}` : ''}</span>
            </div>
          )}
          {canChange && <button className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>Change</button>}
        </div>
      )}
    </section>
  );
}

/** The stars each category got, as small chips. */
export function CategoryChips({ scores }: { scores: Record<string, number> | null | undefined }) {
  if (!scores || Object.keys(scores).length === 0) return null;
  return (
    <span className="cat-chips">
      {Object.entries(scores).map(([c, v]) => (
        <span key={c} className={`cat-chip ${v <= 2 ? 'low' : ''}`}>{c} <b>{v}</b><i aria-hidden="true">★</i></span>
      ))}
    </span>
  );
}

/* ---------------- 2. Leaving: pictures + notes for the next shift ---------------- */
function LeaveCard({ date, shift, next, timing, lead, handoff, photos, closing, onPhotos, onSaved }: { date: string; shift: string; next: ShiftRef; timing: Timing; lead: string | null; handoff?: ShiftHandoff; photos: HandoffPhoto[]; /** Tonight's closing pictures, when this shift closes and they're asked for: they take the place of its own pictures. */ closing?: NightPhoto[]; onPhotos: () => void; onSaved: () => void }) {
  const { ensureActor, actorLeadId, actorName, toast, session, isManager, isKitchen, leads, myLeadId, settings } = useApp();
  const spots = settings.closing_photos.spots;
  const got = spotsDone(closing ?? [], spots);
  const confirm = useConfirm();
  const [notes, setNotes] = useState(handoff?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  useEffect(() => setNotes(handoff?.notes ?? ''), [handoff?.notes]);
  const me = shiftName({ date, shift });
  const them = shiftName(next);
  const leadName = lead ?? (timing !== 'now' ? null : isKitchen ? actorName : leads.find((l) => l.id === myLeadId)?.name ?? null);
  // On the shared tablet, finishing an earlier shift's handoff must stay with the lead who ran it: that lead is
  // the one who gets rated, not whoever is picked on the tablet now.
  const handoffLeadId = isKitchen && timing !== 'now' ? leads.find((l) => l.name === lead)?.id ?? null : actorLeadId;
  const submitted = !!handoff?.submitted_at;

  async function addPhotos(files: File[]) {
    if (!ensureActor()) return;
    setUploading(true);
    let added = 0;
    for (const f of files) {
      try {
        const { path } = await uploadFile(`handoffs/${date}-${shift}`, f);
        const { error } = await supabase.rpc('add_handoff_photo', { p_date: date, p_shift: shift, p_path: path, p_lead_id: handoffLeadId ?? actorLeadId });
        if (error) throw error;
        added++;
      } catch (e) {
        toast(errorMessage(e), 'error');
      }
    }
    setUploading(false);
    if (added) toast(`${added} picture${added > 1 ? 's' : ''} added for ${them}`);
    onSaved();
  }

  async function deletePhoto(p: HandoffPhoto) {
    if (!(await confirm({ title: 'Remove this picture?', confirmLabel: 'Remove', danger: true }))) return;
    const { error } = await supabase.from('handoff_photos').delete().eq('id', p.id);
    if (error) return toast(errorMessage(error), 'error');
    await removeFiles([p.path]);
    onSaved();
  }

  async function save(submit: boolean) {
    if (!ensureActor()) return;
    if (submit && closing && got < spots.length) return toast(`Take all ${spots.length} pictures of the kitchen first. ${spots.length - got} to go`, 'error');
    if (submit && !closing && photos.length === 0) return toast('Take at least one picture of the kitchen first', 'error');
    if (submit && isKitchen && !handoffLeadId) return toast(`Nobody is down as HOH Lead for ${me}. Add them in the HOH Lead Schedule first.`, 'error');
    setSaving(true);
    const { error } = await supabase.rpc('save_handoff', { p_date: date, p_shift: shift, p_notes: notes.trim() || null, p_lead_id: handoffLeadId ?? actorLeadId, p_submit: submit });
    setSaving(false);
    if (error) return toast(errorMessage(error), 'error');
    toast(submit ? `Handed off to ${them}` : 'Notes saved');
    onSaved();
  }

  if (timing === 'later') {
    return (
      <section className="card my-handoff">
        <span className="step-tag"><b>2</b> Before you leave</span>
        <h2>Hand off to {them}</h2>
        <p className="step-lede">This part opens when the {shift} shift starts.</p>
      </section>
    );
  }

  return (
    <section className={`card my-handoff ${submitted ? 'is-done' : ''}`}>
      <span className="step-tag"><b>2</b> Before you leave</span>
      <h2>Show {them} how you’re leaving the kitchen</h2>
      <p className="step-lede">{closing ? `Take ${pictures(spots.length)} that show the entire kitchen.` : 'Take pictures of the kitchen the way you’re leaving it.'} {them} sees them when they come in, then rates how {me} left it.</p>
      {leadName && (
        <div className="rated-lead">
          <span className="avatar sm" aria-hidden="true">{leadName.slice(0, 1).toUpperCase()}</span>
          <span>Handing off: <strong>{leadName}</strong>, leading {me}. {them}’s stars count for {leadName}.</span>
        </div>
      )}
      {submitted && (
        <div className="done-banner">
          <Icon name="done" size={18} />
          <span>
            Handed off to {them} by {handoff?.submitted_by_name} at {formatTime(handoff!.submitted_at!)}.{' '}
            {handoff?.rated_at ? `${handoff.rated_by_name} has rated it.` : 'Not rated yet. You can still add pictures or change the notes.'}
          </span>
        </div>
      )}

      {closing && (
        <div className="field">
          <span>Pictures of the kitchen ({got} of {spots.length} in)</span>
          <ClosingSpots date={date} photos={closing} reload={onPhotos} leadId={handoffLeadId} />
        </div>
      )}
      {(!closing || photos.length > 0) && (
        <div className="field">
          <span>{closing ? 'More pictures' : 'Pictures of the kitchen'} {photos.length > 0 ? `(${photos.length})` : '(at least one)'}</span>
          <div className="photo-grid">
            {photos.map((p) => (
              <PhotoThumb key={p.id} path={p.path} label={p.uploaded_by_name} onDelete={p.user_id === session?.user.id || isManager ? () => deletePhoto(p) : undefined} />
            ))}
            {!closing && <PhotoPicker onFiles={addPhotos} before={ensureActor} busy={uploading} className="photo-add">
              {photos.length ? 'Add more' : 'Take pictures'}
            </PhotoPicker>}
          </div>
        </div>
      )}

      <label className="field">
        <span>Notes for {them} (optional)</span>
        <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Low on breading flour, fryer 2 was filtered late, great teamwork today" />
      </label>

      <div className="confirm-actions">
        <button className="btn btn-ghost" onClick={() => save(false)} disabled={saving || (notes.trim() === (handoff?.notes ?? ''))}>Save notes</button>
        <button className="btn btn-primary" onClick={() => save(true)} disabled={saving}>
          <Icon name="done" size={18} /> {submitted ? 'Hand off again' : `Hand off to ${shiftName(next, 'short')}`}
        </button>
      </div>
    </section>
  );
}

function HistoryRow({ handoff, rating, photos, closing, tone }: { handoff: ShiftHandoff; rating?: ShiftRating; photos: HandoffPhoto[]; closing: NightPhoto[]; tone: string }) {
  const [open, setOpen] = useState(false);
  return (
    <article className={`history-row tone-${tone}`}>
      <button className="history-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="history-shift">{handoff.shift}</span>
        <span className="history-main">
          <strong>{formatDay(handoff.shift_date)}</strong>
          <span className="muted small">
            {handoff.lead_name ? `Led by ${handoff.lead_name} · ` : ''}
            {handoff.submitted_at ? 'Handed off' : 'Didn’t hand off'} · {pictures(photos.length + closing.length)}
          </span>
        </span>
        {rating ? <Stars value={rating.rating} size="sm" /> : handoff.rated_at ? <span className="pill pill-ok">Rated</span> : <span className="pill">Not rated</span>}
        <Icon name={open ? 'up' : 'down'} size={18} />
      </button>
      {open && (
        <div className="history-body">
          {handoff.notes && (
            <blockquote className="handoff-note">
              <NoteText text={handoff.notes} />
              <cite>{handoff.notes_by_name}</cite>
            </blockquote>
          )}
          {rating ? (
            <p className="small">
              <strong>{RATING_WORDS[rating.rating]}</strong> · rated by {rating.rated_by_name}, {formatDateTime(rating.rated_at)}
              {rating.comment && <><br />“{rating.comment}”</>}
              <br /><CategoryChips scores={rating.category_scores} />
            </p>
          ) : handoff.rated_at ? (
            <p className="small muted">Rated by {handoff.rated_by_name}, {formatDateTime(handoff.rated_at)}</p>
          ) : null}
          {photos.length > 0 ? (
            <div className="photo-grid">{photos.map((p) => <PhotoThumb key={p.id} path={p.path} label={p.uploaded_by_name} />)}</div>
          ) : closing.length === 0 && (
            <p className="muted small">No pictures.</p>
          )}
          <ClosingPhotosOf photos={closing} />
        </div>
      )}
    </article>
  );
}
