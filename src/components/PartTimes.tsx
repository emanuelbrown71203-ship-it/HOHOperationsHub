import { formatClock } from '../lib/dates';
import type { DayPart } from '../lib/types';
import Icon from './Icon';

/** When a part of the day starts; with a prep time, that comes first because it happens first: "Prep 1:00 PM · Starts 2:00 PM". */
export default function PartTimes({ part }: { part: DayPart }) {
  if (!part.start && !part.prep) return null;
  return (
    <span className="list-start">
      <Icon name="clock" size={16} />
      {part.prep ? <span>Prep {formatClock(part.prep)}{part.start && <> · Starts {formatClock(part.start)}</>}</span> : formatClock(part.start!)}
    </span>
  );
}
