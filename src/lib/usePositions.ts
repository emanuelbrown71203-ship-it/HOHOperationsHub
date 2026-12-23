import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useRealtime } from './useRealtime';
import type { Position, PositionFile, PositionTask } from './types';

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
  return { positions, files, loading, reload: load, filesFor: (id: string) => files.filter((f) => f.position_id === id), tasksFor: (id: string) => tasks.filter((t) => t.position_id === id) };
}

/** "8 to-dos · 1 file", or null when the position has nothing yet. */
export function positionSummary(tasks: number, files: number): string | null {
  const parts = [tasks && `${tasks} to-do${tasks === 1 ? '' : 's'}`, files && `${files} photo${files === 1 ? '' : 's'} or PDF${files === 1 ? '' : 's'}`].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}
