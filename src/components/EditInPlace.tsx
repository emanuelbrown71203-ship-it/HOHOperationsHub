import { Link } from 'react-router-dom';
import { printPath, type PaperKind } from '../lib/paper';
import Icon from './Icon';

/** Admins only: changes what's on this page right where it is, instead of looking for it in Setup. */
export const EditButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" className="btn btn-ghost btn-sm edit-here" onClick={onClick}><Icon name="edit" size={16} /> {label}</button>
);

/** Admins only: the printout with its QR code. */
export const PrintButton = ({ kind, id, label = 'Print it, with a QR code' }: { kind: PaperKind; id: string; label?: string }) => (
  <Link to={printPath(kind, id)} className="btn btn-ghost btn-sm"><Icon name="print" size={16} /> {label}</Link>
);

/** Over (and under) an editor that took the page's place. */
export function EditBar({ title, hint, bottom = false, onDone }: { title?: string; hint?: string; bottom?: boolean; onDone: () => void }) {
  if (bottom) return <button type="button" className="btn btn-primary btn-block" onClick={onDone}><Icon name="done" size={18} /> Done editing</button>;
  return (
    <div className="edit-bar">
      <div><strong>{title}</strong>{hint && <span className="muted small">{hint}</span>}</div>
      <button type="button" className="btn btn-primary btn-sm" onClick={onDone}><Icon name="done" size={16} /> Done</button>
    </div>
  );
}
