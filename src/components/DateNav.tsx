import { formatDay } from '../lib/dates';
import { useApp } from '../lib/app';
import { openDay, orOpenDay } from '../lib/handoff';
import Icon from './Icon';

export default function DateNav({ date, today, onChange }: { date: string; today: string; onChange: (d: string) => void }) {
  // The arrows step over days the store is closed (Setup → Store name & shift times).
  const { settings: { closed_days: closed }, toast } = useApp();
  const next = openDay(date, 1, closed);
  const pick = (d: string) => {
    const open = orOpenDay(d, -1, closed);
    if (open !== d) toast(`The store was closed that day, so this is ${formatDay(open)}`);
    onChange(open);
  };
  return (
    <div className="datenav">
      <button className="icon-btn" onClick={() => onChange(openDay(date, -1, closed))} aria-label="Previous day">
        <Icon name="back" />
      </button>
      <label className="datenav-label">
        <span>{date === today ? 'Today' : formatDay(date)}</span>
        <input type="date" value={date} max={today} onChange={(e) => e.target.value && pick(e.target.value)} aria-label="Pick a date" />
      </label>
      <button className="icon-btn" onClick={() => onChange(next)} disabled={next > today} aria-label="Next day">
        <Icon name="chevron" />
      </button>
    </div>
  );
}
