import type { ChecklistTemplate, Position } from './types';

/**
 * Printed checklists (Setup → the checklist → "Done on paper"): the team works from the printout, and the QR code on it opens
 * /pictures/list/<id> or /pictures/position/<id>, which has only the tasks that need a picture.
 */
export type PaperKind = 'list' | 'position';

export const picturesPath = (kind: PaperKind, id: string) => `/pictures/${kind}/${id}`;
export const printPath = (kind: PaperKind, id: string) => `/print/${kind}/${id}`;

/** Where a card for this checklist goes: its pictures when it's done on paper, otherwise the checklist itself. */
export const listPath = (t: Pick<ChecklistTemplate, 'id' | 'on_paper'>) => (t.on_paper ? picturesPath('list', t.id) : `/checklists/${t.id}`);
export const positionPath = (p: Pick<Position, 'id' | 'on_paper'>) => (p.on_paper ? picturesPath('position', p.id) : `/positions/${p.id}`);

/** "2 of 5 pictures in" */
export const picturesIn = (done: number, total: number) => (total === 0 ? 'No pictures needed' : done >= total ? (total === 1 ? 'The picture is in' : total === 2 ? 'Both pictures in' : `All ${total} pictures in`) : `${done} of ${total} picture${total === 1 ? '' : 's'} in`);

/* The name typed on the pictures page. Kept for the day, so a shared phone or the iPad asks again tomorrow. */
const NAME_KEY = 'hoh.pictureName';
export function storedName(date: string): string {
  try {
    const v = JSON.parse(localStorage.getItem(NAME_KEY) ?? 'null') as { date: string; name: string } | null;
    return v?.date === date ? v.name : '';
  } catch {
    return '';
  }
}
export function storeName(date: string, name: string) {
  try {
    if (name) localStorage.setItem(NAME_KEY, JSON.stringify({ date, name }));
    else localStorage.removeItem(NAME_KEY);
  } catch {
    /* private browsing: it's asked again next time */
  }
}
