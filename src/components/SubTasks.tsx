import { useId, useState } from 'react';
import Icon from './Icon';

/** What goes into a big task. Open from the start so nobody can say they didn't see it (the owner's rule); the arrow closes it. The big task is what counts. */
export default function SubTasks<T extends { id: string; label: string }>({ label, subs, isDone, busy, onToggle }: { label: string; subs: T[]; isDone: (id: string) => boolean; busy: string | null; onToggle: (sub: T) => void }) {
  const [open, setOpen] = useState(true);
  const id = useId();
  const done = subs.filter((s) => isDone(s.id)).length;
  return (
    <div className="subtasks">
      <button type="button" className="subtasks-head" aria-expanded={open} aria-controls={id} aria-label={`Subtasks of ${label}: ${subs.length}`} onClick={() => setOpen(!open)}>
        <Icon name={open ? 'down' : 'chevron'} size={16} /> {subs.length} subtask{subs.length === 1 ? '' : 's'}{done > 0 && ` · ${done} done`}
      </button>
      {open && (
        <ul id={id}>
          {subs.map((s) => (
            <li key={s.id}>
              <button type="button" className={`subtask ${isDone(s.id) ? 'checked' : ''}`} aria-pressed={isDone(s.id)} disabled={busy === s.id} onClick={() => onToggle(s)}>
                <span className="checkbox">{isDone(s.id) && <Icon name="done" size={14} />}</span>
                <span className="grow">{s.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
