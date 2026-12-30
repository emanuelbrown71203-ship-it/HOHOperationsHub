import type { ReactNode } from 'react';
import { hasList, noteLines } from '../lib/noteLines';
import { formatTime } from '../lib/dates';
import Icon from './Icon';

/**
 * A note the way it was typed: every step and bullet on its own line, with the words lined up beside the number.
 * Made of spans, because on a task the whole row is a button.
 */
export default function NoteText({ text, className = '', format }: { text: string; className?: string; format?: (line: string) => ReactNode }) {
  const lines = noteLines(text);
  const wide = lines.some((l) => l.mark.length > 2);
  return (
    <span className={`note-lines ${wide ? 'wide' : ''} ${className}`}>
      {lines.map((l, i) => (
        <span key={i} className={`note-line ${l.mark ? 'marked' : ''} ${l.under ? 'under' : ''} ${l.gap ? 'gap' : ''}`}>
          {l.mark && <b>{l.mark}</b>}{l.mark && ' '}
          <span>{format ? format(l.text) : l.text}</span>
        </span>
      ))}
    </span>
  );
}

/** Under the box where a how-to is typed: how to make a list, and what the team will see. */
export function NotePreview({ text }: { text: string }) {
  if (!hasList(text)) return <small className="muted">For steps, put each one on its own line and start it with 1. 2. 3. or a dash. They show lined up, one under the other.</small>;
  return (
    <div className="note-preview">
      <small>What your team sees</small>
      <NoteText text={text} />
    </div>
  );
}

/** Who finished a task and when. Nobody's name is on a task before this. */
export function DoneBy({ name, at }: { name: string; at: string }) {
  return <span className="done-by"><Icon name="user" size={13} /> <span>Done by <b>{name}</b> at {formatTime(at)}</span></span>;
}
