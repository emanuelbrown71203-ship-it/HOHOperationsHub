import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useRealtime } from './useRealtime';

/** How many pictures of all the closing shift's waste together are in today. */
export function useNightWastePhotos(today: string, shift: string | undefined) {
  const [n, setN] = useState(0);
  const load = useCallback(async () => {
    if (!shift) return;
    const { data } = await supabase.from('waste_entries').select('id').eq('log_date', today).eq('shift', shift).eq('is_count_photo', true);
    setN((data ?? []).length);
  }, [today, shift]);
  useEffect(() => {
    load();
  }, [load]);
  useRealtime(['waste_entries'], load);
  return n;
}
