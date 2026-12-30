import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { addDays, formatDay } from '../lib/dates';
import { isClosed } from '../lib/handoff';
import { pictures, spotsDone, useNightPhotos } from '../lib/useNightPhotos';
import BackLink from '../components/BackLink';
import { ClosedToday } from '../components/ClosedToday';
import DateNav from '../components/DateNav';
import GrowArea from '../components/GrowArea';
import NoteText from '../components/NoteText';
import Icon from '../components/Icon';
import { ClosingSpots, NightList, takenBy, usePhotoActions } from '../components/NightPhotos';
import { PhotoPicker, PhotoThumb } from '../components/Photo';

/** The day on screen, and the two weeks before today. */
function useNight(kind: 'shared' | 'closing') {
  const { today } = useApp();
  const [params, setParams] = useSearchParams();
  const date = params.get('date') || today;
  const back = addDays(today, -14);
  const from = date < back ? date : back;
  const { photos, loading, reload } = useNightPhotos(kind, from, today);
  return { today, date, back, photos, loading, reload, shown: photos.filter((p) => p.log_date === date), setDate: (d: string) => setParams(d === today ? {} : { date: d }, { replace: true }) };
}

/** Pictures of what goes to Shared Table each night, by day. Kept apart from the Waste Log on purpose: this food isn't waste. */
export function SharedTable() {
  const { settings, toast } = useApp();
  const { today, date, back, photos, loading, reload, shown, setDate } = useNight('shared');
  const { busy, add, removable, ensureActor } = usePhotoActions('shared', date, reload);
  const [note, setNote] = useState('');
  const notes = [...new Set(shown.map((p) => p.note).filter((n): n is string => !!n))];

  return (
    <div className="page narrow sec-shared">
      <BackLink />
      <div className="page-head">
        <div className="page-title">
          <span className="page-icon"><Icon name="heart" size={22} /></span>
          <h1>Shared Table</h1>
        </div>
        <DateNav date={date} today={today} onChange={setDate} />
      </div>
      <p className="note-box small"><strong>Pictures of what goes to Shared Table at the end of the night.</strong> This food isn’t waste, so it doesn’t go in the Waste Log.</p>
      {isClosed(date, settings.closed_days) ? <ClosedToday /> : (
        <section className="card stack">
          <div className="row-between wrap">
            <h2>{date === today ? 'Tonight' : formatDay(date)}</h2>
            {!loading && <span className={`pill ${shown.length ? 'pill-ok' : ''}`}>{shown.length ? pictures(shown.length) : 'No pictures yet'}</span>}
          </div>
          {loading ? <div className="spinner" /> : shown.length > 0 && (
            <div className="photo-grid">{shown.map((p) => <PhotoThumb key={p.id} path={p.path} label={takenBy(p)} onDelete={removable(p)} />)}</div>
          )}
          {notes.map((n) => <p key={n} className="shared-note"><Icon name="note" size={16} /> <NoteText text={n} /></p>)}
          <label className="field">
            <span>Note to go with the pictures (optional)</span>
            <GrowArea rows={1} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. 2 pans of nuggets, 1 pan of filets" />
          </label>
          <PhotoPicker
            busy={busy}
            before={ensureActor}
            className="btn btn-primary btn-block"
            onFiles={async (files) => {
              const n = await add(files, () => ({ note: note.trim() || null }));
              if (!n) return;
              setNote('');
              toast(`${pictures(n)} added to Shared Table`);
            }}
          >
            {date === today ? 'Add tonight’s pictures' : `Add pictures for ${formatDay(date)}`}
          </PhotoPicker>
        </section>
      )}
      <NightList from={back} date={date} photos={photos} onPick={setDate} />
    </div>
  );
}

/** Every night's closing pictures, to look back at. The HOH Lead takes them on Shift Handoff, the only place that asks for them. */
export function ClosingPictures() {
  const { settings, isAdmin, shiftNames } = useApp();
  const { today, date, back, photos, loading, shown, setDate } = useNight('closing');
  const { spots } = settings.closing_photos;
  const done = spotsDone(shown, spots);
  return (
    <div className="page narrow sec-handoff">
      <BackLink />
      <div className="page-head">
        <div className="page-title">
          <span className="page-icon"><Icon name="camera" size={22} /></span>
          <h1>Closing Pictures</h1>
        </div>
        <DateNav date={date} today={today} onChange={setDate} />
      </div>
      <p className="muted">The entire kitchen at the end of each night, taken by the HOH Lead on Shift Handoff. {isAdmin && <Link to="/setup?tab=scores">Change how many, or name each one</Link>}</p>
      {isClosed(date, settings.closed_days) ? <ClosedToday /> : (
        <section className="card stack">
          <div className="row-between wrap">
            <h2>{date === today ? 'Tonight' : formatDay(date)}</h2>
            {!loading && <span className={`pill ${done === spots.length ? 'pill-ok' : ''}`}>{done === spots.length ? 'All in' : `${done} of ${spots.length} in`}</span>}
          </div>
          {loading ? <div className="spinner" /> : shown.length > 0 ? <ClosingSpots date={date} photos={shown} /> : <p className="muted">No pictures {date === today ? 'yet tonight' : 'that night'}.</p>}
          {date === today && done < spots.length && <Link to={`/handoff?shift=${encodeURIComponent(shiftNames[shiftNames.length - 1])}&part=leave`} className="btn btn-ghost"><Icon name="swap" size={18} /> Take them in Shift Handoff</Link>}
        </section>
      )}
      <NightList from={back} date={date} photos={photos} need={spots} onPick={setDate} />
    </div>
  );
}
