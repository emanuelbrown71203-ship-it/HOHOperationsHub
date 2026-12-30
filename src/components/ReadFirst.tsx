import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useApp } from '../lib/app';
import type { ToRead, useToRead } from '../lib/useAnnouncements';
import NoteText from './NoteText';
import { noteLines } from '../lib/noteLines';
import Icon from './Icon';
import Modal from './Modal';

/** Tapping the card on Home opens the pop-up again. */
export const READ_EVENT = 'hoh:read-first';

/** One line per point. "7:00 PM: Clean 1st Grill" shows the part before the colon in bold. */
export function Lines({ text }: { text: string }) {
  const lines = noteLines(text);
  const show = (l: string) => {
    const m = l.match(/^(.{1,70}?):\s+(.+)$/);
    return m ? <><strong>{m[1]}:</strong> {m[2]}</> : l;
  };
  if (lines.length === 1) return <p className="expect-one">{show(lines[0].text)}</p>;
  // Numbered steps keep their numbers; anything else reads as bullets.
  if (lines.some((l) => /\d/.test(l.mark))) return <NoteText className="expect-steps" text={text} format={show} />;
  return <ul className="expect-lines">{lines.map((l, i) => <li key={i}>{show(l.text)}</li>)}</ul>;
}

/**
 * What someone still has to read, right after they pick their name or sign in: one at a time, acknowledged under their name.
 * "Later" closes it until they pick their name or open the app again; the card on Home stays until it's done.
 */
export default function ReadFirst({ reads, onNeedName }: { reads: ReturnType<typeof useToRead>; onNeedName: () => void }) {
  const { actorName, isKitchen, actorLeadId, profile, today, shift } = useApp();
  const { items, loading, busy, acknowledge } = reads;
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const seen = useRef('');
  const later = useRef(new Set<string>()); // the closing lead and the HOH Lead share the device, so each one's Later is their own
  const total = useRef(0);
  const person = actorName ? `${isKitchen ? actorLeadId : profile?.id}|${today}|${shift}` : '';

  useEffect(() => {
    if (!person || loading) return;
    if (open && items.length === 0) setOpen(false);
    if (seen.current !== person) {
      seen.current = person;
      total.current = items.length;
      setOpen(items.length > 0 && !later.current.has(person) && pathname !== '/expectations');
    } else if (pathname === '/' && items.length > 0 && !open && !later.current.has(person) && !document.querySelector('.modal')) {
      total.current = items.length; // something new came in while they're on Home and not in the middle of something
      setOpen(true);
    }
  }, [person, loading, items.length, pathname, open]);

  useEffect(() => {
    const show = () => {
      if (!person) return onNeedName();
      total.current = items.length;
      setOpen(true);
    };
    window.addEventListener(READ_EVENT, show);
    return () => window.removeEventListener(READ_EVENT, show);
  }, [person, items.length, onNeedName]);

  const item: ToRead | undefined = items[0];
  if (!open || !item || !person) return null;
  const n = Math.max(total.current, items.length);
  const close = () => {
    later.current.add(person);
    setOpen(false);
  };
  return (
    <Modal title={item.title} onClose={close}>
      <div className="stack read-first" key={item.key}>
        <p className="muted small">
          {n > 1 && <strong>{n - items.length + 1} of {n} · </strong>}
          {item.from ? `From ${item.from}. ` : ''}Read it, then acknowledge it at the bottom.
        </p>
        {item.parts.map((p, i) => (
          <section key={i}>
            {p.title && <h3>{p.title}</h3>}
            <Lines text={p.body} />
          </section>
        ))}
        <div className="read-first-foot">
          <p className="small">Signing as <strong>{actorName}</strong>.{isKitchen && <> <button type="button" className="link-btn" onClick={() => { close(); onNeedName(); }}>Not you?</button></>}</p>
          <button type="button" className="btn btn-primary btn-block btn-lg" disabled={busy} onClick={() => acknowledge(item)}><Icon name="done" size={20} /> {busy ? 'Saving…' : item.button}</button>
          <button type="button" className="btn btn-ghost btn-block" onClick={close}>Later</button>
        </div>
      </div>
    </Modal>
  );
}
