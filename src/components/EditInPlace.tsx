import Icon from './Icon';

/** Admins only: changes what's on this page right where it is, instead of looking for it in Setup. */
export const EditButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" className="btn btn-ghost btn-sm edit-here" onClick={onClick}><Icon name="edit" size={16} /> {label}</button>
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
