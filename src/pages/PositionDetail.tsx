import { useEffect } from 'react';
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { usePositions } from '../lib/usePositions';
import { isPdf, useFileUrl } from '../lib/files';
import type { PositionFile } from '../lib/types';
import BackLink from '../components/BackLink';
import { positionStart } from '../components/PositionStarts';
import Icon from '../components/Icon';
import PositionTodo from '../components/PositionTodo';
import { picturesPath } from '../lib/paper';
import { EditBar, EditButton, PrintButton } from '../components/EditInPlace';
import { PositionEditor } from './Setup';

export default function PositionDetail() {
  const { id } = useParams();
  const { isAdmin, settings } = useApp();
  const { positions, filesFor, tasksFor, subtasksFor, loading, reload } = usePositions(true);
  const position = positions.find((p) => p.id === id);
  const files = position ? filesFor(position.id) : [];

  const tasks = position ? tasksFor(position.id) : [];
  const start = position ? positionStart(position, settings, tasks) : null;
  const both = tasks.length > 0 && files.length > 0;

  // Admins change it right here: the same editor as in Setup, in the checklist's place.
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const editing = isAdmin && params.get('edit') === '1';
  const setEditing = (on: boolean) => {
    setParams(on ? { edit: '1' } : {}, { replace: true, state });
    window.scrollTo(0, 0);
  };
  const deleted = editing && !loading && !position;
  useEffect(() => {
    if (deleted) navigate('/checklists', { replace: true });
  }, [deleted, navigate]);
  if (editing && position) {
    return (
      <div className="page narrow sec-positions">
        <EditBar title="Editing this position" hint="Changes save as you go, and the team sees them right away." onDone={() => setEditing(false)} />
        <PositionEditor position={position} files={files} tasks={tasks} subtasks={subtasksFor(position.id)} reload={reload} />
        <EditBar bottom onDone={() => setEditing(false)} />
      </div>
    );
  }

  // Printed: the team doesn't go through the list here, only its pictures.
  if (position?.on_paper) return <Navigate to={picturesPath('position', position.id)} replace state={state} />;

  return (
    <div className={`page sec-positions ${both ? '' : 'narrow'}`}>
      <BackLink to="/checklists" name="Checklists" />
      {loading ? (
        <div className="spinner" />
      ) : !position ? (
        <div className="empty">This position was not found.</div>
      ) : (
        <>
          <div className="page-title">
            <span className="page-icon position-icon">{position.name.slice(0, 1)}</span>
            <div>
              <span className="shift-tag">{position.closing ? 'Closing position checklist' : 'Position checklist'}</span>
              <h1>{position.name}</h1>
              {start && <span className="list-start"><Icon name="clock" size={16} /> {start}</span>}
            </div>
          </div>
          {position.description && <p className="position-desc">{position.description}</p>}
          {isAdmin && <div className="admin-tools"><EditButton label="Edit this checklist" onClick={() => setEditing(true)} />{tasks.length > 0 && <PrintButton kind="position" id={position.id} />}</div>}
          {files.length === 0 && tasks.length === 0 ? (
            <div className="empty">
              Nothing on this checklist yet.
              {isAdmin ? ' Tap “Edit this checklist” to add a to-do list or a photo.' : ' Ask an admin to add it.'}
            </div>
          ) : (
            <div className={both ? 'position-split' : undefined}>
              {tasks.length > 0 && <PositionTodo tasks={tasks} subtasks={subtasksFor(position.id)} position={position} />}
              {files.length > 0 && (
                <section className="stack">
                  {both && <h2 className="section-title"><Icon name="file" size={16} /> Printed checklist</h2>}
                  <div className="doc-list">{files.map((f) => <DocView key={f.id} file={f} />)}</div>
                </section>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function DocView({ file }: { file: PositionFile }) {
  const url = useFileUrl(file.path);
  if (isPdf(file.content_type ?? file.path)) {
    return (
      <a className="doc-pdf" href={url ?? undefined} target="_blank" rel="noopener noreferrer">
        <Icon name="file" size={28} />
        <span><strong>{file.file_name}</strong><small>PDF · tap to open</small></span>
        <Icon name="chevron" />
      </a>
    );
  }
  return (
    <figure className="doc-image">
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={file.file_name} /></a>
      ) : (
        <div className="thumb-loading tall" />
      )}
      <figcaption>{file.file_name}</figcaption>
    </figure>
  );
}
