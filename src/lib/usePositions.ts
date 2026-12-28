import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useRealtime } from './useRealtime';
import type { DayPart, Position, PositionFile, PositionTask } from './types';

export function usePositions(includeHidden = false) {
  const [positions, setPositions] = useState<Position[]>([]);
  const [files, setFiles] = useState<PositionFile[]>([]);
  const [tasks, setTasks] = useState<PositionTask[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    let q = supabase.from('positions').select('*');
    if (!includeHidden) q = q.eq('active', true);
    const [p, f, t] = await Promise.all([
      q.order('sort_order').order('name'),
      supabase.from('position_files').select('*').order('created_at'),
      supabase.from('position_tasks').select('*').eq('active', true).order('sort_order').order('created_at'),
    ]);
    setPositions((p.data as Position[]) ?? []);
    setFiles((f.data as PositionFile[]) ?? []);
    setTasks((t.data as PositionTask[]) ?? []);
    setLoading(false);
  }, [includeHidden]);
  useEffect(() => {
    load();
  }, [load]);
  useRealtime(['positions', 'position_files', 'position_tasks'], load);
  return { positions, files, loading, reload: load, filesFor: (id: string) => files.filter((f) => f.position_id === id), tasksFor: (id: string) => tasks.filter((t) => t.position_id === id && !t.parent_id), subtasksFor: (id: string) => tasks.filter((t) => t.position_id === id && !!t.parent_id) };
}

/** The position to-dos checked off that day, on any shift. */
export function usePositionDone(date: string): Set<string> {
  const [ids, setIds] = useState<Set<string>>(new Set());
  const load = useCallback(async () => {
    const { data } = await supabase.from('position_checks').select('task_id').eq('check_date', date);
    setIds(new Set(((data as { task_id: string }[] | null) ?? []).map((r) => r.task_id)));
  }, [date]);
  useEffect(() => {
    load();
  }, [load]);
  useRealtime(['position_checks'], load);
  return ids;
}

/** To-dos in the parts of the day they belong to, in the day's order; what has no part (or one that was removed) comes last. */
export function byPart(tasks: PositionTask[], parts: DayPart[]): { part: DayPart | null; tasks: PositionTask[] }[] {
  const known = new Set(parts.map((p) => p.key));
  return [...parts.map((part) => ({ part, tasks: tasks.filter((t) => t.part === part.key) })), { part: null, tasks: tasks.filter((t) => !t.part || !known.has(t.part)) }].filter((g) => g.tasks.length > 0);
}

/** "8 to-dos · 1 file", or null when the position has nothing yet. */
export function positionSummary(tasks: number, files: number): string | null {
  const parts = [tasks && `${tasks} to-do${tasks === 1 ? '' : 's'}`, files && `${files} photo${files === 1 ? '' : 's'} or PDF${files === 1 ? '' : 's'}`].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}
