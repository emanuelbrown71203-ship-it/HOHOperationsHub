import { useApp } from '../lib/app';
import { formatClock } from '../lib/dates';
import type { AppSettings, Position, PositionTask } from '../lib/types';
import { startText } from '../lib/useChecklists';
import { byPart } from '../lib/usePositions';
import Icon from './Icon';

/** When a closing position (or one with its own time) starts, in one line; null when it goes by the parts of the day. */
export function positionStart(p: Pick<Position, 'start_time' | 'closing'>, s: Pick<AppSettings, 'day_parts' | 'cleaning_focus_start'>): string | null {
  if (p.start_time) return startText({ start: p.start_time });
  return p.closing ? startText(s.day_parts.find((x) => x.key === 'closing')) ?? startText({ start: s.cleaning_focus_start }) : null;
}

/** When to start, on the front of a position's card: one time, or one for each part of the day it has to-dos in. */
export default function PositionStarts({ position, tasks }: { position: Position; tasks: PositionTask[] }) {
  const { settings, isAdmin } = useApp();
  const one = positionStart(position, settings);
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
