import { useApp } from '../lib/app';
import { formatDay, formatTime } from '../lib/dates';
import { ackBy } from '../lib/useAnnouncements';
import type { LeadAcknowledgment } from '../lib/types';

/** How many HOH Leads have acknowledged something, out of everyone on the list. */
export function useAckCount() {
  const { leads } = useApp();
  const team = leads.filter((l) => l.active);
  return (acks: LeadAcknowledgment[]) => ({ signed: team.filter((l) => acks.some((a) => ackBy(a, l))).length, total: team.length });
}

/** Every HOH Lead and when they acknowledged it, then anyone else who did. Only for directors and admins. */
export default function AckList({ acks }: { acks: LeadAcknowledgment[] }) {
  const { leads } = useApp();
  const team = leads.filter((l) => l.active);
  const others = acks.filter((a, i) => !team.some((l) => ackBy(a, l)) && acks.findIndex((b) => b.performed_by_name === a.performed_by_name) === i);
  const row = (key: string, name: string, a?: LeadAcknowledgment) => (
    <li key={key}><strong>{name}</strong> <span className={a ? 'text-ok small' : 'text-warn small'}>{a ? `${formatDay(a.work_date)}, ${formatTime(a.acknowledged_at)}` : 'Not yet'}</span></li>
  );
  return (
    <ul className="ack-list">
      {team.map((l) => row(l.id, l.name, acks.find((a) => ackBy(a, l))))}
      {others.map((a) => row(a.id, a.performed_by_name, a))}
    </ul>
  );
}
