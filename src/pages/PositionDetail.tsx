import { Link, useParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { usePositions } from '../lib/usePositions';
import { isPdf, useFileUrl } from '../lib/files';
import type { PositionFile } from '../lib/types';
import BackLink from '../components/BackLink';
import Icon from '../components/Icon';
import PositionTodo from '../components/PositionTodo';

export default function PositionDetail() {
  const { id } = useParams();
  const { isAdmin } = useApp();
  const { positions, filesFor, tasksFor, subtasksFor, loading } = usePositions(true);
  const position = positions.find((p) => p.id === id);
  const files = position ? filesFor(position.id) : [];

  const tasks = position ? tasksFor(position.id) : [];
  const both = tasks.length > 0 && files.length > 0;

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
            </div>
          </div>
          {position.description && <p className="position-desc">{position.description}</p>}
          {files.length === 0 && tasks.length === 0 ? (
            <div className="empty">
              Nothing on this checklist yet.
              {isAdmin ? <> <Link to="/setup?tab=positions">Add a to-do list or a photo in Setup → Position checklists.</Link></> : ' Ask an admin to add it.'}
            </div>
          ) : (
            <div className={both ? 'position-split' : undefined}>
              {tasks.length > 0 && <PositionTodo tasks={tasks} subtasks={subtasksFor(position.id)} closing={position.closing} />}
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
