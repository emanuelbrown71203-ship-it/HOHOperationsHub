import { useCallback, useEffect, useState } from 'react';
import { useApp } from './app';
import { positionStart, inStartOrder, taskStart } from '../components/PositionStarts';
import type { PaperKind } from './paper';
import { supabase } from './supabase';
import type { PositionCheck } from './types';
import { startOf, useChecklists } from './useChecklists';
import { byPart, usePositions } from './usePositions';
import { useRealtime } from './useRealtime';

export interface PictureTask {
  /** The task and, for a to-do that starts fresh every shift, the shift. */
  key: string;
  id: string;
  label: string;
  details?: string | null;
  /** "19:00" */
  start?: string | null;
  /** For a to-do that starts fresh every shift. */
  shift: string | null;
  subs: string[];
  check?: { id: string; name: string; at: string; photo: string | null; user: string | null; row: Record<string, unknown> };
}

export interface PictureList {
  kind: PaperKind;
  id: string;
  name: string;
  closing?: boolean;
  start: string | null;
  paper: boolean;
  /** Only the tasks that need a picture, in the order they happen. */
  tasks: PictureTask[];
  /** Every task on the list that day. */
  whole: { label: string; start?: string | null; photo: boolean }[];
  /** Pictures that are in. */
  done: number;
}

/** Every checklist of that day (HOH Lead lists and positions) with only the tasks that need a picture, and the pictures that are in. */
export function usePictures(date: string) {
  const { settings, shiftNames } = useApp();
  const lists = useChecklists(date);
  const pos = usePositions();
  const [checks, setChecks] = useState<PositionCheck[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    const { data } = await supabase.from('position_checks').select('*').eq('check_date', date);
    setChecks((data as PositionCheck[]) ?? []);
    setLoading(false);
  }, [date]);
  useEffect(() => {
    load();
  }, [load]);
  useRealtime(['position_checks'], load);

  const all: PictureList[] = lists.progress.map((p) => {
    const tasks = p.whole.filter((i) => i.requires_photo).map((i): PictureTask => {
      const c = p.checks.get(i.id);
      return {
        key: i.id, id: i.id, label: i.label, details: i.details, start: i.due_time?.slice(0, 5), shift: null,
        subs: (p.subtasks.get(i.id) ?? []).map((s) => s.label),
        check: c && { id: c.id, name: c.performed_by_name, at: c.checked_at, photo: c.photo_path, user: c.user_id, row: { template_id: c.template_id, item_id: c.item_id, check_date: c.check_date } },
      };
    });
    return {
      kind: 'list', id: p.template.id, name: p.template.name, start: startOf(p.template, settings), paper: !!p.template.on_paper, tasks, done: tasks.filter((t) => t.check?.photo).length,
      whole: p.whole.map((i) => ({ label: i.label, start: i.due_time?.slice(0, 5), photo: !!i.requires_photo })),
    };
  });

  const parts = new Set(settings.day_parts.map((p) => p.key));
  for (const p of pos.positions) {
    const mine = pos.tasksFor(p.id);
    const ordered = p.closing ? inStartOrder(mine, p, settings) : byPart(mine, settings.day_parts).flatMap((g) => g.tasks);
    const tasks = ordered.filter((t) => t.requires_photo).flatMap((t): PictureTask[] => {
      // Like on the position's own page: once a day, unless it has no part of the day; then it's done every shift.
      const onceADay = p.closing || (!!t.part && parts.has(t.part));
      return (onceADay ? [null] : shiftNames).map((shift) => {
        const c = checks.find((x) => x.task_id === t.id && (shift === null || x.shift === shift));
        return {
          key: `${t.id}|${shift ?? ''}`, id: t.id, label: t.label, start: p.closing ? taskStart(t, p, settings) : null, shift,
          subs: pos.subtasksFor(p.id).filter((s) => s.parent_id === t.id).map((s) => s.label),
          check: c && { id: c.id, name: c.performed_by_name, at: c.checked_at, photo: c.photo_path ?? null, user: c.user_id, row: { task_id: c.task_id, check_date: c.check_date, shift: c.shift } },
        };
      });
    });
    all.push({
      kind: 'position', id: p.id, name: p.closing ? `${p.name} closing` : p.name, closing: p.closing, start: positionStart(p, settings, mine), paper: !!p.on_paper, tasks, done: tasks.filter((t) => t.check?.photo).length,
      whole: ordered.map((t) => ({ label: t.label, start: p.closing ? taskStart(t, p, settings) : null, photo: !!t.requires_photo })),
    });
  }

  return { all, loading: loading || lists.loading || pos.loading, reload: () => { load(); lists.reload(); } };
}
