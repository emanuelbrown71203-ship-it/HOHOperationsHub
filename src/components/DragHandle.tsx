import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useApp } from '../lib/app';
import Icon from './Icon';

/** The list with one row taken out and put in at another place. */
export function moveRow<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** One drop is saved at a time, so two quick drags can't save over each other. */
let saving = false;

const EDGE = 120;

/** What scrolls when a row is dragged to the edge: the open sheet, or the page. */
function scrollerOf(el: Element): HTMLElement {
  for (let x = el.parentElement; x && x !== document.body; x = x.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(x).overflowY) && x.scrollHeight > x.clientHeight) return x;
  }
  return document.documentElement;
}

/**
 * Hold and drag to move a row of a list, with a finger or a mouse. While dragging, the list folds down to just the names
 * (`[data-sorting]` in styles.css), so a long list is short enough to cross. With a keyboard: the up and down arrows.
 * `group` is for a list in parts: a row only moves among the rows with the same group. `index` and `count` are within it.
 */
export default function DragHandle({ index, count, label, group = '', alone, onMove }: {
  index: number;
  count: number;
  label: string;
  group?: string;
  /** What to say when there's nothing to swap places with. */
  alone?: string;
  onMove: (from: number, to: number) => void | Promise<unknown>;
}) {
  const { toast } = useApp();
  const handle = useRef<HTMLButtonElement>(null);
  const settle = useRef<(() => void) | null>(null);
  const cancel = useRef<(() => void) | null>(null);
  const refocus = useRef(false);

  // The new order is on the page: let go of the row in the same moment, so nothing jumps.
  useLayoutEffect(() => {
    settle.current?.();
    if (refocus.current) handle.current?.focus();
    refocus.current = false;
  }, [index]);
  useEffect(() => () => cancel.current?.(), []);

  function begin(e: ReactPointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 || saving || cancel.current) return;
    const grip = e.currentTarget;
    const row = grip.closest('li');
    const list = row?.parentElement;
    if (!row || !list) return;
    e.preventDefault();
    const rows = ([...list.children] as HTMLElement[]).filter((li) => li.querySelector('[data-drag]')?.getAttribute('data-drag') === group);
    const scroller = scrollerOf(list);
    const startY = e.clientY;
    const pointer = e.pointerId;
    let y = startY;
    let on = false;
    let to = index;
    let frame = 0;
    let tops: number[] = [];
    let heights: number[] = [];
    let gap = 0;
    let hold = 0;

    const scrollBy = (top: number) => scroller.scrollBy({ top, behavior: 'instant' as ScrollBehavior });

    const lift = () => {
      on = true;
      list.dataset.sorting = 'true';
      row.dataset.dragging = 'true';
      const top = list.getBoundingClientRect().top;
      const boxes = rows.map((r) => r.getBoundingClientRect());
      tops = boxes.map((b) => b.top - top);
      heights = boxes.map((b) => b.height);
      gap = rows.length > 1 ? Math.max(0, tops[1] - tops[0] - heights[0]) : 0;
      const g = grip.getBoundingClientRect();
      hold = g.top + g.height / 2 - boxes[index].top;
      // The rows just got shorter: bring the held one back under the finger.
      scrollBy(top + tops[index] + hold - y);
      frame = requestAnimationFrame(follow);
    };

    const follow = () => {
      const box = list.getBoundingClientRect();
      const page = scroller === document.documentElement;
      const upper = page ? 0 : scroller.getBoundingClientRect().top;
      const lower = page ? window.innerHeight : scroller.getBoundingClientRect().bottom;
      const pull = y < upper + EDGE ? y - upper - EDGE : y > lower - EDGE ? y - lower + EDGE : 0;
      if ((pull < 0 && box.top < upper + EDGE) || (pull > 0 && box.bottom > lower - EDGE)) scrollBy(Math.max(-14, Math.min(14, pull / 6)));
      const last = rows.length - 1;
      const top = Math.max(tops[0] - 8, Math.min(tops[last] + heights[last] - heights[index] + 8, y - list.getBoundingClientRect().top - hold));
      // Two rows trade places once the held one's edge is past the middle of the other, however tall each one is.
      const bottom = top + heights[index];
      to = index;
      while (to < last && bottom > tops[to + 1] + heights[to + 1] / 2) to++;
      if (to === index) while (to > 0 && top < tops[to - 1] + heights[to - 1] / 2) to--;
      place(top - tops[index]);
      frame = requestAnimationFrame(follow);
    };

    const place = (own: number) =>
      rows.forEach((r, i) => {
        const shift = i === index ? own : i > index && i <= to ? -(heights[index] + gap) : i < index && i >= to ? heights[index] + gap : 0;
        r.style.transform = shift ? `translateY(${shift}px)` : '';
      });

    const letGo = (seen: number) => {
      settle.current = null;
      delete list.dataset.sorting;
      delete row.dataset.dragging;
      rows.forEach((r) => (r.style.transform = ''));
      if (row.isConnected) scrollBy(row.getBoundingClientRect().top - seen);
    };

    const finish = (drop: boolean) => {
      cancel.current = null;
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('keydown', key, true);
      if (!on) {
        if (drop) toast(count < 2 && alone ? alone : 'Hold it and drag to move this up or down');
        return;
      }
      if (!drop || to === index) return letGo(row.getBoundingClientRect().top);
      // Into its new place, and there it stays while the order is saved.
      place(to > index ? tops[to] + heights[to] - tops[index] - heights[index] : tops[to] - tops[index]);
      const seen = list.getBoundingClientRect().top + (to > index ? tops[to] + heights[to] - heights[index] : tops[to]);
      saving = true;
      settle.current = () => letGo(seen);
      Promise.resolve(onMove(index, to))
        .catch(() => undefined)
        .then(() => requestAnimationFrame(() => requestAnimationFrame(() => {
          saving = false;
          settle.current?.(); // not saved, or the row was drawn anew
        })));
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      y = ev.clientY;
      if (!on && Math.abs(y - startY) > 4 && rows.length > 1) lift();
    };
    const up = (ev: PointerEvent) => ev.pointerId === pointer && finish(true);
    const stop = (ev: PointerEvent) => ev.pointerId === pointer && finish(false);
    const key = (ev: globalThis.KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      ev.stopImmediatePropagation(); // puts the row back; the sheet stays open
      finish(false);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('keydown', key, true);
    cancel.current = () => finish(false);
  }

  function arrows(e: KeyboardEvent) {
    const to = index + (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0);
    if (to === index) return;
    e.preventDefault();
    if (saving || to < 0 || to >= count) return;
    saving = true;
    refocus.current = true;
    Promise.resolve(onMove(index, to)).catch(() => undefined).then(() => (saving = false));
  }

  return (
    <button ref={handle} type="button" className="drag-handle" data-drag={group} data-no-pull="" title="Hold and drag to move. On a keyboard: the up and down arrows." aria-label={`Move ${label} (${index + 1} of ${count}). Drag it, or use the up and down arrow keys`} onPointerDown={begin} onKeyDown={arrows} onContextMenu={(e) => e.preventDefault()}>
      <Icon name="grip" size={20} />
    </button>
  );
}
