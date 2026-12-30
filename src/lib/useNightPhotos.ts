import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useRealtime } from './useRealtime';
import type { CleaningLog, NightPhoto } from './types';

/** The pictures of one kind over a range of days, in the order they were taken. */
export function useNightPhotos(kind: NightPhoto['kind'], from: string, to: string, on = true) {
  const [photos, setPhotos] = useState<NightPhoto[]>([]);
  const [loading, setLoading] = useState(on);
  const load = useCallback(async () => {
    if (!on) return;
    const { data } = await supabase.from('night_photos').select('*').eq('kind', kind).gte('log_date', from).lte('log_date', to).order('created_at');
    setPhotos((data as NightPhoto[] | null) ?? []);
    setLoading(false);
  }, [kind, from, to, on]);
  useEffect(() => {
    load();
  }, [load]);
  useRealtime(['night_photos'], load);
  return { photos: on ? photos : [], loading, reload: load };
}

export const useSharedCount = (date: string, on: boolean) => useNightPhotos('shared', date, date, on).photos.length;

/** How many of the closing pictures' spots have one. */
export const spotsDone = (photos: NightPhoto[], spots: string[]) => spots.filter((_, i) => photos.some((p) => p.spot === i)).length;
export const spotName = (spots: string[], i: number) => spots[i]?.trim() || `Picture ${i + 1}`;
export const pictures = (n: number) => `${n} picture${n === 1 ? '' : 's'}`;

/** Every picture of one finished cleaning task: all of them when it needed several, else the one on the log. */
export function logPhotos(log: CleaningLog | undefined, photos: NightPhoto[]): string[] {
  if (!log) return [];
  const several = photos.filter((p) => p.task_id === log.task_id && p.log_date === log.done_on).map((p) => p.path);
  return several.length ? several : log.photo_path ? [log.photo_path] : [];
}
