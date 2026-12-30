import { useState } from 'react';
import { useApp } from '../lib/app';
import { supabase, errorMessage } from '../lib/supabase';
import { formatDateTime, formatDay, formatTime, localDate } from '../lib/dates';
import { removeFiles, uploadFile } from '../lib/files';
import { openDay } from '../lib/handoff';
import type { NightPhoto } from '../lib/types';
import { pictures, spotName, spotsDone } from '../lib/useNightPhotos';
import Camera from './Camera';
import { useConfirm } from './Confirm';
import Icon from './Icon';
import { PhotoThumb } from './Photo';

/** Adding and removing the night's pictures. */
export function usePhotoActions(kind: 'shared' | 'closing', date: string, reload: () => void, leadId?: string | null) {
  const { shift, shiftNames, session, isManager, ensureActor, actorLeadId, toast } = useApp();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  async function add(files: File[], extra: (i: number) => { note?: string | null; spot?: number }) {
    if (busy || !ensureActor()) return 0;
    setBusy(true);
    let added = 0;
    for (const [i, f] of files.entries()) {
      let path: string | null = null;
      try {
        path = (await uploadFile(`${kind}/${date}`, f)).path;
        const { error } = await supabase.from('night_photos').insert({ kind, log_date: date, shift: kind === 'closing' ? shiftNames[shiftNames.length - 1] ?? shift : shift, path, lead_id: leadId ?? actorLeadId, ...extra(i) });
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
  return { busy, add, removable, ensureActor };
}

/** Who added it and when; the day too when it came in later. */
export const takenBy = (p: NightPhoto) => `${p.performed_by_name} · ${localDate(new Date(p.created_at)) === p.log_date ? formatTime(p.created_at) : formatDateTime(p.created_at)}`;

/**
 * The closing pictures of one night: a spot for each, so together they show the whole kitchen. The HOH Lead takes them on Shift Handoff;
 * without `reload` they're only shown.
 */
export function ClosingSpots({ date, photos, reload, leadId }: { date: string; photos: NightPhoto[]; reload?: () => void; leadId?: string | null }) {
  const { settings, toast } = useApp();
  const { spots } = settings.closing_photos;
  const { busy, add, removable, ensureActor } = usePhotoActions('closing', date, reload ?? (() => {}), leadId);
  const empty = spots.map((_, i) => i).filter((i) => !photos.some((p) => p.spot === i));
  const extra = photos.filter((p) => p.spot === null || p.spot >= spots.length);
  // The spots the camera goes through, in order. Kept here, so a picture coming in from another device doesn't close it.
  const [order, setOrder] = useState<number[] | null>(null);
  async function save(files: File[], at: number[]) {
    const to = order ?? [];
    const n = await add(files, (i) => ({ spot: to[at[i]] ?? spots.length + at[i] }));
    const left = Math.max(0, empty.length - n);
    if (n) toast(left ? `${pictures(n)} in. ${left} to go` : `All ${spots.length} closing pictures are in`);
  }
  const button = (to: number[], className: string, label: string) => (
    <button type="button" className={className} disabled={busy} onClick={() => ensureActor() && setOrder(to)}>
      {busy ? <span className="mini-spinner" /> : <Icon name="camera" size={18} />} {busy ? 'Uploading…' : label}
    </button>
  );
  return (
    <div className="stack-sm">
      {reload && empty.length > 0 && button(empty, 'btn btn-primary btn-block', empty.length === spots.length ? `Take the ${pictures(spots.length)}` : `Take the last ${empty.length === 1 ? 'one' : empty.length}`)}
      <ol className="spots">
        {spots.map((_, i) => {
          const mine = photos.filter((p) => p.spot === i);
          return (
            <li key={i} className={mine.length ? 'done' : ''}>
              <strong><b>{i + 1}</b> {spotName(spots, i)}</strong>
              {mine.length ? mine.map((p) => <PhotoThumb key={p.id} path={p.path} label={takenBy(p)} onDelete={reload && removable(p)} />)
                : reload ? button([i, ...empty.filter((x) => x !== i)], 'photo-add', 'Take picture') : <span className="spot-none">No picture</span>}
            </li>
          );
        })}
      </ol>
      {extra.length > 0 && <div className="photo-grid">{extra.map((p) => <PhotoThumb key={p.id} path={p.path} label={takenBy(p)} onDelete={reload && removable(p)} />)}</div>}
      {order && <Camera want={order.map((i) => spotName(spots, i))} onDone={save} onClose={() => setOrder(null)} />}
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
export function ClosingPhotosOf({ photos }: { photos: NightPhoto[] }) {
  const { settings } = useApp();
  if (!photos.length) return null;
  const sorted = [...photos].sort((a, b) => (a.spot ?? 99) - (b.spot ?? 99));
  return <div className="photo-grid">{sorted.map((p) => <PhotoThumb key={p.id} path={p.path} label={p.spot !== null && settings.closing_photos.spots[p.spot]?.trim() ? spotName(settings.closing_photos.spots, p.spot) : p.performed_by_name} />)}</div>;
}
