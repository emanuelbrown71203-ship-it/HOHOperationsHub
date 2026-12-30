import { useState } from 'react';
import { useApp } from '../lib/app';
import { supabase, errorMessage } from '../lib/supabase';
import { formatDateTime, formatDay, formatTime, localDate } from '../lib/dates';
import { removeFiles, uploadFile } from '../lib/files';
import { openDay } from '../lib/handoff';
import type { NightPhoto } from '../lib/types';
import { pictures, spotName, spotsDone, useNightPhotos } from '../lib/useNightPhotos';
import { useConfirm } from './Confirm';
import Icon from './Icon';
import { PhotoPicker, PhotoThumb } from './Photo';

/** Adding and removing the night's pictures. */
export function usePhotoActions(kind: 'shared' | 'closing', date: string, reload: () => void) {
  const { shift, shiftNames, session, isManager, ensureActor, actorLeadId, toast } = useApp();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  async function add(files: File[], extra: (i: number) => { note?: string | null; spot?: number }) {
    if (busy || !ensureActor()) return 0;
    setBusy(true);
    let added = 0;
    for (const f of files) {
      let path: string | null = null;
      try {
        path = (await uploadFile(`${kind}/${date}`, f)).path;
        const { error } = await supabase.from('night_photos').insert({ kind, log_date: date, shift: kind === 'closing' ? shiftNames[shiftNames.length - 1] ?? shift : shift, path, lead_id: actorLeadId, ...extra(added) });
        if (error) throw error;
        added++;
      } catch (e) {
        if (path) await removeFiles([path]);
        toast(errorMessage(e), 'error');
      }
    }
    setBusy(false);
    reload();
    return added;
  }
  async function remove(p: NightPhoto) {
    if (!(await confirm({ title: 'Remove this picture?', body: `Added by ${p.performed_by_name}.`, confirmLabel: 'Remove', danger: true }))) return;
    const { error } = await supabase.from('night_photos').delete().eq('id', p.id);
    if (error) return toast(errorMessage(error), 'error');
    await removeFiles([p.path]);
    toast('Picture removed');
    reload();
  }
  const removable = (p: NightPhoto) => (p.user_id === session?.user.id || isManager ? () => remove(p) : undefined);
  return { busy, add, removable };
}

/** Who added it and when; the day too when it came in later. */
export const takenBy = (p: NightPhoto) => `${p.performed_by_name} · ${localDate(new Date(p.created_at)) === p.log_date ? formatTime(p.created_at) : formatDateTime(p.created_at)}`;

/** The closing pictures of one night: a spot for each, so together they show the whole kitchen. */
export function ClosingSpots({ date, photos, reload }: { date: string; photos: NightPhoto[]; reload: () => void }) {
  const { settings, toast } = useApp();
  const { spots } = settings.closing_photos;
  const { busy, add, removable } = usePhotoActions('closing', date, reload);
  const empty = spots.map((_, i) => i).filter((i) => !photos.some((p) => p.spot === i));
  const extra = photos.filter((p) => p.spot === null || p.spot >= spots.length);
  async function put(files: File[], at: number[]) {
    const n = await add(files, (i) => ({ spot: at[i] ?? spots.length + i }));
    const left = empty.length - n;
    if (n) toast(left > 0 ? `${pictures(n)} in. ${left} to go` : `All ${spots.length} closing pictures are in`);
  }
  return (
    <div className="stack-sm">
      <ol className="spots">
        {spots.map((_, i) => {
          const mine = photos.filter((p) => p.spot === i);
          const name = spotName(spots, i);
          return (
            <li key={i} className={mine.length ? 'done' : ''}>
              <strong><b>{i + 1}</b> {name}</strong>
              {mine.length ? mine.map((p) => <PhotoThumb key={p.id} path={p.path} label={takenBy(p)} onDelete={removable(p)} />)
                : <PhotoPicker onFiles={(f) => put(f, [i, ...empty.filter((x) => x !== i)])} busy={busy} className="photo-add">Take picture</PhotoPicker>}
            </li>
          );
        })}
      </ol>
      {extra.length > 0 && <div className="photo-grid">{extra.map((p) => <PhotoThumb key={p.id} path={p.path} label={takenBy(p)} onDelete={removable(p)} />)}</div>}
      {empty.length > 1 && <div><PhotoPicker onFiles={(f) => put(f, empty)} busy={busy} className="btn btn-ghost btn-sm">Add several at once</PhotoPicker></div>}
    </div>
  );
}

/** The nights before, each with what came in. Starts at the first picture ever, so no night counts as missed before the team began. */
export function NightList({ from, date, photos, need, onPick }: { from: string; date: string; photos: NightPhoto[]; need?: string[]; onPick: (d: string) => void }) {
  const { today, settings } = useApp();
  const first = photos.reduce((m, p) => (p.log_date < m ? p.log_date : m), today);
  const nights: string[] = [];
  for (let d = openDay(today, -1, settings.closed_days); d >= first && d >= from; d = openDay(d, -1, settings.closed_days)) nights.push(d);
  if (!nights.length) return null;
  return (
    <section className="stack-sm">
      <h2 className="section-title">The last 2 weeks</h2>
      <ul className="night-list">
        {nights.map((d) => {
          const list = photos.filter((p) => p.log_date === d);
          const short = need ? spotsDone(list, need) < need.length : !list.length;
          return (
            <li key={d}>
              <button type="button" className={d === date ? 'on' : ''} aria-current={d === date || undefined} onClick={() => { onPick(d); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                <strong>{formatDay(d)}</strong>
                <span className={`small grow ${short ? 'text-warn' : 'muted'}`}>
                  {!list.length ? 'No pictures' : `${need && short ? `${spotsDone(list, need)} of ${need.length} pictures` : pictures(list.length)} · ${[...new Set(list.map((p) => p.performed_by_name))].join(', ')}`}
                </span>
                <Icon name="chevron" size={18} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** For whoever rates the closing shift: its closing pictures, when there are any. */
export function ClosingPhotosOf({ date, shift }: { date: string; shift: string }) {
  const { shiftNames, settings } = useApp();
  const { photos } = useNightPhotos('closing', date, date, shift === shiftNames[shiftNames.length - 1]);
  if (!photos.length) return null;
  const sorted = [...photos].sort((a, b) => (a.spot ?? 99) - (b.spot ?? 99));
  return (
    <div className="stack-sm">
      <h3 className="night-sub"><Icon name="moon" size={18} /> Closing pictures from {formatDay(date)}</h3>
      <div className="photo-grid">{sorted.map((p) => <PhotoThumb key={p.id} path={p.path} label={p.spot !== null && settings.closing_photos.spots[p.spot]?.trim() ? spotName(settings.closing_photos.spots, p.spot) : p.performed_by_name} />)}</div>
    </div>
  );
}
