import { useApp } from '../lib/app';
import { WEEK, WEEKDAYS, inWeekOrder } from '../lib/days';

/** Tap the days of the week. Days the store is closed are left out unless already picked. */
export default function DayPicker({ value, onChange, label, only }: { value: number[]; onChange: (days: number[]) => void; label: string; only?: number[] }) {
  const { settings } = useApp();
  const offered = WEEK.filter((d) => value.includes(d) || (only?.length ? only.includes(d) : !settings.closed_days.includes(d)));
  return (
    <div className="chips day-picker" role="group" aria-label={label}>
      {offered.map((d) => (
        <button
          key={d}
          type="button"
          className={`chip ${value.includes(d) ? 'on' : ''}`}
          aria-pressed={value.includes(d)}
          onClick={() => onChange(inWeekOrder(value.includes(d) ? value.filter((x) => x !== d) : [...value, d]))}
        >
          {WEEKDAYS[d]}
        </button>
      ))}
    </div>
  );
}
