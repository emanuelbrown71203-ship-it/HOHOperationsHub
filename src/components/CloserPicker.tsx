import { useApp } from '../lib/app';
import { WEEKDAYS, dayOf, runsOn } from '../lib/days';
import Modal from './Modal';

/** Who is closing tonight, on a shared device: one person a night; the ones who can close today come first. */
export default function CloserPicker({ onClose }: { onClose: () => void }) {
  const { closers, closer, setCloserId, today } = useApp();
  const tonight = closers.filter((c) => c.days.length > 0 && runsOn(c.days, today));
  const others = closers.filter((c) => !tonight.includes(c));
  const grid = (list: typeof closers) => (
    <div className="lead-grid">
      {list.map((c) => (
        <button key={c.id} className={`lead-option ${c.id === closer?.id ? 'selected' : ''}`} onClick={() => { setCloserId(c.id); onClose(); }}>{c.name}</button>
      ))}
    </div>
  );
  return (
    <Modal title="Who’s closing tonight?" onClose={onClose}>
      <p className="muted">Pick the one person closing. Everything checked off on the Closing Lead page shows this name.</p>
      {tonight.length > 0 && <><h3>Can close {WEEKDAYS[dayOf(today)]}s</h3>{grid(tonight)}</>}
      {others.length > 0 && <>{tonight.length > 0 && <h3>Someone else</h3>}{grid(others)}</>}
      <p className="muted small">Not on the list? An admin adds closing leads in Setup → Closing leads.</p>
    </Modal>
  );
}
