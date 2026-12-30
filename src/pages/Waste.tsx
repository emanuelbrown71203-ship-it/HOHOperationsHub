import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useApp } from '../lib/app';
import { supabase, errorMessage } from '../lib/supabase';
import { useRealtime } from '../lib/useRealtime';
import { formatDateTime, formatTime } from '../lib/dates';
import { downloadCsv } from '../lib/csv';
import type { WasteEntry, WasteItem } from '../lib/types';
import RangePicker, { rangeTitle, useRange } from '../components/RangePicker';
import NoteText from '../components/NoteText';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import { useConfirm } from '../components/Confirm';
import { PhotoPicker, PhotoThumb } from '../components/Photo';
import { removeFiles, uploadFile } from '../lib/files';

export default function Waste() {
  const { today, shift, shiftNames, ensureActor, actorLeadId, actorName, toast, session, isManager, settings } = useApp();
  // Count photo: the closing shift takes ONE picture of all the night's waste together (switch in Setup → Waste Log).
  const closing = shiftNames[shiftNames.length - 1];
  const countPhotoDue = settings.waste_photo_at_close && shift === closing;
  const itemPhotoDue = settings.waste_item_photo_at_close && shift === closing;
  const [savingCount, setSavingCount] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!photo) return setPreview(null);
    const u = URL.createObjectURL(photo);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [photo]);
  const confirm = useConfirm();
  const [editing, setEditing] = useState<WasteEntry | null>(null);

  /* ---- form ---- */
  const [presets, setPresets] = useState<WasteItem[]>([]);
  const [item, setItem] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('each');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  // Stays on the last answer, so several items in a row don't need it tapped each time.
  const [backEnd, setBackEnd] = useState<boolean | null>(null);
  const ask = settings.waste_ask_back_end;

  useEffect(() => {
    supabase
      .from('waste_items')
      .select('*')
      .eq('active', true)
      .order('sort_order')
      .order('name')
      .then(({ data }) => setPresets((data as WasteItem[]) ?? []));
  }, []);

  function pickPreset(p: WasteItem) {
    setItem(p.name);
    setUnit(p.default_unit);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ensureActor()) return;
    const qty = Number(quantity);
    if (!item.trim()) return toast('Choose or type an item', 'error');
    if (!(qty > 0)) return toast('Enter a quantity greater than 0', 'error');
    if (!reason) return toast('Choose a reason', 'error');
    if (itemPhotoDue && !photo) return toast(`Take a photo of this item first (needed on the ${closing} shift)`, 'error');
    if (ask && backEnd === null) return toast('Answer “Already entered on the back end?”', 'error');
    setSaving(true);
    let photo_path: string | null = null;
    try {
      if (photo) photo_path = (await uploadFile(`waste/${today}`, photo)).path;
      const { error } = await supabase.from('waste_entries').insert({
        item_name: item.trim(),
        quantity: qty,
        unit,
        reason,
        notes: notes.trim() || null,
        shift,
        log_date: today,
        lead_id: actorLeadId,
        photo_path,
        in_back_end: ask ? backEnd : null,
      });
      if (error) throw error;
    } catch (err) {
      if (photo_path) await removeFiles([photo_path]);
      setSaving(false);
      return toast(errorMessage(err), 'error');
    }
    setSaving(false);
    toast(`Logged ${qty} ${unit} ${item.trim()}`);
    setItem('');
    setQuantity('1');
    setReason('');
    setNotes('');
    setPhoto(null);
    load();
  }

  /** One picture of everything wasted tonight, laid out together, so it can be counted against the log. */
  async function saveCountPhoto(file: File) {
    if (!ensureActor()) return;
    setSavingCount(true);
    let photo_path: string | null = null;
    try {
      photo_path = (await uploadFile(`waste/${today}`, file)).path;
      const { error } = await supabase.from('waste_entries').insert({
        item_name: 'All of the waste together', quantity: 1, unit: 'photo', reason: 'Count photo',
        shift, log_date: today, lead_id: actorLeadId, photo_path, is_count_photo: true,
      });
      if (error) throw error;
    } catch (err) {
      if (photo_path) await removeFiles([photo_path]);
      setSavingCount(false);
      return toast(errorMessage(err), 'error');
    }
    setSavingCount(false);
    toast('Picture of tonight’s waste saved');
    load();
  }

  /* ---- history ---- */
  const range = useRange(today, 'today');
  const [allRows, setAllRows] = useState<WasteEntry[]>([]);
  const entries = useMemo(() => allRows.filter((e) => !e.is_count_photo), [allRows]);
  const countPhotos = useMemo(() => allRows.filter((e) => e.is_count_photo), [allRows]);
  const [loading, setLoading] = useState(true);
  const { from, to } = range;

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('waste_entries')
      .select('*')
      .gte('log_date', from)
      .lte('log_date', to)
      .order('logged_at', { ascending: false })
      .limit(1000);
    if (error) toast(errorMessage(error), 'error');
    setAllRows((data as WasteEntry[]) ?? []);
    setLoading(false);
  }, [from, to, toast]);

  useEffect(() => {
    load();
  }, [load]);
  useRealtime(['waste_entries'], load);
  const tonightPhotos = countPhotos.filter((e) => e.log_date === today && e.shift === closing).length;
  /** What was logged on the same day and shift as a count photo, to compare with the picture. */
  const loggedFor = (p: WasteEntry) => entries.filter((e) => e.log_date === p.log_date && e.shift === p.shift);

  const totals = useMemo(() => {
    const byItem = new Map<string, { item: string; unit: string; qty: number; count: number }>();
    const byReason = new Map<string, number>();
    for (const e of entries) {
      const k = `${e.item_name}|${e.unit}`;
      const cur = byItem.get(k) ?? { item: e.item_name, unit: e.unit, qty: 0, count: 0 };
      cur.qty += Number(e.quantity);
      cur.count += 1;
      byItem.set(k, cur);
      byReason.set(e.reason, (byReason.get(e.reason) ?? 0) + 1);
    }
    return {
      items: [...byItem.values()].sort((a, b) => b.count - a.count || b.qty - a.qty),
      reasons: [...byReason.entries()].sort((a, b) => b[1] - a[1]),
    };
  }, [entries]);

  async function remove(e: WasteEntry) {
    if (!(await confirm({ title: e.is_count_photo ? 'Delete this picture?' : 'Delete this entry?', body: e.is_count_photo ? `The picture of all the waste together, taken by ${e.performed_by_name}.` : `${e.quantity} ${e.unit} ${e.item_name}, logged by ${e.performed_by_name}.`, confirmLabel: 'Delete', danger: true }))) return;
    const { error } = await supabase.from('waste_entries').delete().eq('id', e.id);
    if (error) return toast(errorMessage(error), 'error');
    toast(e.is_count_photo ? 'Picture deleted' : 'Entry deleted');
    load();
  }

  const canChange = (e: WasteEntry) => e.user_id === session?.user.id || isManager;
  const notIn = ask ? entries.filter((e) => e.in_back_end === false) : [];
  const canMark = notIn.filter(canChange);

  async function setIn(list: WasteEntry[], value: boolean) {
    const ids = list.map((e) => e.id);
    const { error } = await supabase.from('waste_entries').update({ in_back_end: value }).in('id', ids);
    if (error) return toast(errorMessage(error), 'error');
    toast(`${list.length === 1 ? list[0].item_name : `${list.length} entries`}: ${value ? 'entered on the back end' : 'not on the back end yet'}`, 'ok', {
      undo: async () => {
        const { error: e } = await supabase.from('waste_entries').update({ in_back_end: !value }).in('id', ids);
        if (e) toast(errorMessage(e), 'error');
        load();
      },
    });
    load();
  }

  function exportCsv() {
    downloadCsv(
      `waste-${from}${from !== to ? `-to-${to}` : ''}.csv`,
      ['Date', 'Time', 'Shift', 'Item', 'Quantity', 'Unit', 'Reason', 'Notes', 'Logged by', 'Entered on the back end'],
      entries.map((e) => [e.log_date, formatTime(e.logged_at), e.shift, e.item_name, e.quantity, e.unit, e.reason, e.notes, e.performed_by_name, e.in_back_end == null ? '' : e.in_back_end ? 'Yes' : 'No']),
    );
  }

  return (
    <div className="page sec-waste">
      <div className="page-title">
        <span className="page-icon"><Icon name="trash" size={22} /></span>
        <h1>Waste Log</h1>
      </div>

      {settings.waste_note.trim() && (
        <div className="banner banner-info waste-note">
          <Icon name="alert" />
          <NoteText text={settings.waste_note} />
        </div>
      )}

      {countPhotoDue && (
        <div className={`banner waste-count ${tonightPhotos ? 'banner-ok' : 'banner-warn'}`}>
          <Icon name={tonightPhotos ? 'done' : 'camera'} />
          <span>
            {tonightPhotos
              ? <><strong>Tonight’s picture of the waste is in.</strong> If more was wasted after it, take another.</>
              : <><strong>Before you leave: one picture of all tonight’s waste together.</strong> Log each item below, lay everything out, and take one picture so the count can be checked against the log.</>}
          </span>
          <PhotoPicker onFiles={(f) => f[0] && saveCountPhoto(f[0])} multiple={false} className={tonightPhotos ? 'btn btn-ghost btn-sm' : 'btn btn-primary btn-sm'}>
            {savingCount ? 'Saving…' : tonightPhotos ? 'Take another' : 'Take the picture'}
          </PhotoPicker>
        </div>
      )}

      <div className="two-col">
        <form className="card" onSubmit={submit}>
          <h2>Log waste</h2>

          <div className="field">
            <span>Item</span>
            <div className="chips">
              {presets.map((p) => (
                <button type="button" key={p.id} className={`chip ${item === p.name ? 'on' : ''}`} onClick={() => pickPreset(p)}>
                  {p.name}
                </button>
              ))}
            </div>
            <input placeholder="Or type another item" value={item} onChange={(e) => setItem(e.target.value)} aria-label="Item" />
          </div>

          <div className="field-row">
            <label className="field">
              <span>Quantity</span>
              <div className="stepper">
                <button type="button" onClick={() => setQuantity(String(Math.max(1, (Number(quantity) || 0) - 1)))} aria-label="Decrease">−</button>
                <input type="number" inputMode="decimal" min="0" step="any" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
                <button type="button" onClick={() => setQuantity(String((Number(quantity) || 0) + 1))} aria-label="Increase">+</button>
              </div>
            </label>
            <label className="field">
              <span>Unit</span>
              <select value={unit} onChange={(e) => setUnit(e.target.value)}>
                {[...new Set([...settings.waste_units, unit])].map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="field">
            <span>Reason</span>
            <div className="chips">
              {settings.waste_reasons.map((r) => (
                <button type="button" key={r} className={`chip ${reason === r ? 'on' : ''}`} onClick={() => setReason(r)}>
                  {r}
                </button>
              ))}
            </div>
          </div>

          <label className="field">
            <span>Notes (optional)</span>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>

          <div className="field">
            <span>{itemPhotoDue ? `Photo of this item (needed on the ${closing} shift)` : 'Photo of this item (optional)'}</span>
            <div className="row-gap wrap">
              {preview && <img className="photo-preview" src={preview} alt="" />}
              <PhotoPicker onFiles={(f) => setPhoto(f[0])} multiple={false} className="btn btn-ghost">
                {photo ? 'Retake photo' : 'Take a photo'}
              </PhotoPicker>
              {photo && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPhoto(null)}>Remove</button>}
            </div>
          </div>

          {ask && (
            <div className="field">
              <span>Already entered on the back end?</span>
              <div className="chips" role="group" aria-label="Already entered on the back end?">
                <button type="button" className={`chip ${backEnd === true ? 'on' : ''}`} aria-pressed={backEnd === true} onClick={() => setBackEnd(true)}>Yes, it’s in</button>
                <button type="button" className={`chip ${backEnd === false ? 'on' : ''}`} aria-pressed={backEnd === false} onClick={() => setBackEnd(false)}>Not yet</button>
              </div>
            </div>
          )}

          <button className="btn btn-primary btn-block" disabled={saving}>
            {saving ? 'Saving…' : 'Log waste'}
          </button>
          <p className="muted small center">
            {shift} shift · {actorName ? `Logged as ${actorName}` : 'Choose the HOH Lead first'}
          </p>
        </form>

        <div className="stack">
          <div className="row-between wrap">
            <RangePicker range={range} />
            <button className="btn btn-ghost btn-sm" onClick={exportCsv} disabled={entries.length === 0}>
              <Icon name="download" size={16} /> Export CSV
            </button>
          </div>

          <section className="card">
            <h2>Summary · {rangeTitle(range.key, range.yesterday)}</h2>
            {totals.items.length === 0 ? (
              <p className="muted">No waste logged.</p>
            ) : (
              <>
                <table className="table">
                  <thead>
                    <tr><th>Item</th><th className="num">Total</th><th className="num">Entries</th></tr>
                  </thead>
                  <tbody>
                    {totals.items.map((t) => (
                      <tr key={`${t.item}|${t.unit}`}>
                        <td>{t.item}</td>
                        <td className="num">{+t.qty.toFixed(2)} {t.unit}</td>
                        <td className="num">{t.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="reason-bars">
                  {totals.reasons.map(([r, n]) => (
                    <div key={r} className="reason-bar">
                      <span>{r}</span>
                      <div className="bar"><div style={{ width: `${(n / entries.length) * 100}%` }} /></div>
                      <span className="num">{n}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          {countPhotos.length > 0 && (
            <section className="card">
              <h2>Pictures of all the waste together</h2>
              <p className="muted small">Count what’s in each picture and compare it with what was logged that shift.</p>
              <ul className="entries">
                {countPhotos.map((p) => {
                  const logged = loggedFor(p);
                  const canDelete = p.user_id === session?.user.id || isManager;
                  return (
                    <li key={p.id} className="entry">
                      {p.photo_path && <PhotoThumb path={p.photo_path} label={`All the waste together, ${formatDateTime(p.logged_at)}`} />}
                      <div className="entry-main">
                        <strong>{logged.length} {logged.length === 1 ? 'entry' : 'entries'} logged that shift</strong>
                        {logged.length > 0 && (
                          <span className="muted small">{logged.map((e) => `${+Number(e.quantity).toFixed(2)} ${e.unit} ${e.item_name}`).join(' · ')}</span>
                        )}
                        <span className="muted small">{formatDateTime(p.logged_at)} · {p.shift} · {p.performed_by_name}</span>
                      </div>
                      {canDelete && (
                        <div className="entry-actions">
                          <button className="icon-btn" onClick={() => remove(p)} aria-label="Delete picture"><Icon name="trash" size={18} /></button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section className="card">
            <h2>Entries</h2>
            {notIn.length > 0 && (
              <div className="row-between wrap back-end-left">
                <strong>{notIn.length} not on the back end yet</strong>
                {canMark.length > 1 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setIn(canMark, true)}>Mark {canMark.length === notIn.length ? 'all' : canMark.length} as entered</button>}
              </div>
            )}
            {loading ? (
              <div className="spinner" />
            ) : entries.length === 0 ? (
              <p className="muted">Nothing here yet.</p>
            ) : (
              <ul className="entries">
                {entries.map((e) => {
                  const canDelete = e.user_id === session?.user.id || isManager;
                  return (
                    <li key={e.id} className="entry">
                      {e.photo_path && <PhotoThumb path={e.photo_path} label={`${e.item_name}, ${formatDateTime(e.logged_at)}`} />}
                      <div className="entry-main">
                        <strong>{+Number(e.quantity).toFixed(2)} {e.unit} · {e.item_name}</strong>
                        <span className="muted small">
                          {e.reason}{e.notes ? ` — ${e.notes}` : ''}
                        </span>
                        <span className="muted small">
                          {range.key === 'today' ? formatTime(e.logged_at) : formatDateTime(e.logged_at)} · {e.shift} · {e.performed_by_name}
                        </span>
                        {ask && (e.in_back_end != null || canChange(e)) && (
                          <button type="button" className={`back-end ${e.in_back_end ? 'in' : e.in_back_end === false ? 'out' : ''}`} disabled={!canChange(e)} aria-pressed={!!e.in_back_end} onClick={() => setIn([e], !e.in_back_end)}>
                            <Icon name={e.in_back_end ? 'done' : 'alert'} size={14} />
                            {e.in_back_end ? 'On the back end' : e.in_back_end == null ? 'Back end: not marked · tap when entered' : canChange(e) ? 'Not on the back end yet · tap when entered' : 'Not on the back end yet'}
                          </button>
                        )}
                      </div>
                      {canDelete && (
                        <div className="entry-actions">
                          <button className="icon-btn" onClick={() => setEditing(e)} aria-label="Edit entry">
                            <Icon name="edit" size={18} />
                          </button>
                          <button className="icon-btn" onClick={() => remove(e)} aria-label="Delete entry">
                            <Icon name="trash" size={18} />
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
      {editing && <EditWaste entry={editing} onClose={() => setEditing(null)} onSaved={load} />}
    </div>
  );
}

function EditWaste({ entry, onClose, onSaved }: { entry: WasteEntry; onClose: () => void; onSaved: () => void }) {
  const { settings, toast } = useApp();
  const [item, setItem] = useState(entry.item_name);
  const [quantity, setQuantity] = useState(String(entry.quantity));
  const [unit, setUnit] = useState(entry.unit);
  const [reason, setReason] = useState(entry.reason);
  const [notes, setNotes] = useState(entry.notes ?? '');
  const [saving, setSaving] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    const qty = Number(quantity);
    if (!item.trim()) return toast('Enter an item', 'error');
    if (!(qty > 0)) return toast('Enter a quantity greater than 0', 'error');
    setSaving(true);
    const { error } = await supabase
      .from('waste_entries')
      .update({ item_name: item.trim(), quantity: qty, unit, reason, notes: notes.trim() || null })
      .eq('id', entry.id);
    setSaving(false);
    if (error) return toast(errorMessage(error), 'error');
    toast('Entry updated');
    onSaved();
    onClose();
  }

  return (
    <Modal title="Edit waste entry" onClose={onClose}>
      <form onSubmit={save}>
        <label className="field">
          <span>Item</span>
          <input value={item} onChange={(e) => setItem(e.target.value)} />
        </label>
        <div className="field-row">
          <label className="field">
            <span>Quantity</span>
            <input type="number" inputMode="decimal" min="0" step="any" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </label>
          <label className="field">
            <span>Unit</span>
            <select value={unit} onChange={(e) => setUnit(e.target.value)}>
              {[...new Set([...settings.waste_units, unit])].map((u) => <option key={u}>{u}</option>)}
            </select>
          </label>
        </div>
        <label className="field">
          <span>Reason</span>
          <select value={reason} onChange={(e) => setReason(e.target.value)}>
            {[...new Set([...settings.waste_reasons, reason])].map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Notes</span>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <p className="muted small">Logged {formatDateTime(entry.logged_at)} by {entry.performed_by_name}. The name on an entry can't be changed.</p>
        <button className="btn btn-primary btn-block" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
      </form>
    </Modal>
  );
}
