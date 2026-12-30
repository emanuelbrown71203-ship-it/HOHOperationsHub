import { useEffect, useRef, useState } from 'react';

const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const two = (n: number) => String(n).padStart(2, '0');

/**
 * Picks a time in AM and PM on every device. The phone's own time box follows the phone's clock setting, so a phone on military
 * time asked for "19:00"; never use `<input type="time">` in this app. The value is still kept as "19:00".
 * It saves a moment after the last change, so the hour, the minutes and AM/PM count as one change (`now` hands over every change right away).
 */
export default function TimePick({ value, label, onChange, optional = false, evening = false, now = false }: {
  value: string; label: string; onChange: (v: string) => void; optional?: boolean; evening?: boolean; now?: boolean;
}) {
  const [v, setV] = useState(value.slice(0, 5));
  const wait = useRef<number>();
  const unsaved = useRef<string | null>(null);
  const saved = useRef(value.slice(0, 5));
  const send = useRef(onChange);
  send.current = onChange;
  useEffect(() => {
    saved.current = value.slice(0, 5);
    if (unsaved.current === null) setV(saved.current);
  }, [value]);

  function commit() {
    window.clearTimeout(wait.current);
    const next = unsaved.current;
    unsaved.current = null;
    if (next === null || next === saved.current) return;
    send.current(next);
    if (!next) setV(saved.current); // cleared: back to the time it falls back on, when it has one
  }
  // Leaving the page right after a change still saves it.
  useEffect(() => () => commit(), []); // eslint-disable-line react-hooks/exhaustive-deps

  function put(next: string) {
    setV(next);
    if (now) return send.current(next);
    unsaved.current = next;
    window.clearTimeout(wait.current);
    wait.current = window.setTimeout(commit, 1000);
  }
  const hold = () => window.clearTimeout(wait.current);
  const resume = () => {
    if (unsaved.current === null) return;
    window.clearTimeout(wait.current);
    wait.current = window.setTimeout(commit, 1000);
  };

  const [h, m] = v ? v.split(':').map(Number) : [null, 0];
  const pm = h !== null && h >= 12;
  const at = (hour: number, minute: number, isPm: boolean) => put(`${two((hour % 12) + (isPm ? 12 : 0))}:${two(minute)}`);
  // A new time starts on the likely half of the day; AM and PM are right there to change it.
  const likely = (hour: number) => (evening ? hour !== 12 : hour === 12 || hour < 5);
  const minutes = Array.from({ length: 12 }, (_, i) => i * 5);
  if (!minutes.includes(m)) minutes.push(m);
  minutes.sort((a, b) => a - b);

  return (
    <span className="time-pick" role="group" aria-label={label} onFocus={hold} onBlur={resume}>
      <select aria-label="Hour" value={h === null ? '' : h % 12 || 12} onChange={(e) => (e.target.value ? at(Number(e.target.value), m, h === null ? likely(Number(e.target.value)) : pm) : put(''))}>
        {(optional || h === null) && <option value="">–</option>}
        {HOURS.map((x) => <option key={x} value={x}>{x}</option>)}
      </select>
      <b aria-hidden="true">:</b>
      <select aria-label="Minutes" value={h === null ? '' : m} disabled={h === null} onChange={(e) => at(h! % 12, Number(e.target.value), pm)}>
        {h === null && <option value="">–</option>}
        {minutes.map((x) => <option key={x} value={x}>{two(x)}</option>)}
      </select>
      <span className="ampm">
        {[false, true].map((x) => (
          <button key={String(x)} type="button" className={h !== null && pm === x ? 'on' : ''} aria-pressed={h !== null && pm === x} disabled={h === null} onClick={() => at(h! % 12, m, x)}>{x ? 'PM' : 'AM'}</button>
        ))}
      </span>
    </span>
  );
}
