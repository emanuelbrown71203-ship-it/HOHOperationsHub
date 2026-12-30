import { useApp } from '../lib/app';
import { formatClock } from '../lib/dates';
import type { AppSettings, Position, PositionTask } from '../lib/types';
import { clockKey, startText } from '../lib/useChecklists';
import { byPart } from '../lib/usePositions';
import Icon from './Icon';

type Times = Pick<AppSettings, 'day_parts' | 'cleaning_focus_start'>;
type Starts = Pick<Position, 'start_time' | 'closing'>;

/** When a closing position's list starts: its own time, or the Closing part's. */
const listStart = (p: Starts, s: Times) => (p.start_time || s.day_parts.find((x) => x.key === 'closing')?.start || s.cleaning_focus_start).slice(0, 5);

/** When to start one to-do of a closing position: its own time, or with the list. */
export const taskStart = (t: PositionTask, p: Starts, s: Times) => t.start_time?.slice(0, 5) ?? listStart(p, s);

/** A closing position's to-dos, earliest first; the ones at the same time keep their order. */
export const inStartOrder = (tasks: PositionTask[], p: Starts, s: Times) =>
  [...tasks].sort((a, b) => clockKey(taskStart(a, p, s)).localeCompare(clockKey(taskStart(b, p, s))));

/** When a closing position (or one with its own time) starts, in one line; null when it goes by the parts of the day. */
export function positionStart(p: Starts, s: Times, tasks: PositionTask[] = []): string | null {
  // To-dos with their own times: the list starts with the first of them.
  const first = p.closing && tasks.length ? taskStart(inStartOrder(tasks, p, s)[0], p, s) : null;
  if (first && first !== listStart(p, s)) return startText({ start: first });
  if (p.start_time) return startText({ start: p.start_time });
  return p.closing ? startText(s.day_parts.find((x) => x.key === 'closing')) ?? startText({ start: s.cleaning_focus_start }) : null;
}

/** When to start, on the front of a position's card: one time, or one for each part of the day it has to-dos in. */
export default function PositionStarts({ position, tasks }: { position: Position; tasks: PositionTask[] }) {
  const { settings, isAdmin } = useApp();
  const one = positionStart(position, settings, tasks);
  if (one) return <span className="pos-starts"><span className="list-start"><Icon name="clock" size={14} /> {one}</span></span>;
  const parts = byPart(tasks, settings.day_parts).flatMap((g) => (g.part && (g.part.prep || g.part.start) ? [g.part] : []));
  if (!parts.length) return isAdmin ? <span className="text-warn small">No start time yet</span> : null;
  return (
    <span className="pos-starts">
      <span className="list-start"><Icon name="clock" size={14} /> When to start</span>
      {parts.map((p) => <span key={p.key}><b>{formatClock((p.prep || p.start)!)}</b> {p.name}</span>)}
    </span>
  );
}
