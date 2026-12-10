import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useRealtime } from './useRealtime';

/** How many new sign-ups are waiting for an admin to give them a role (admins only). */
export function usePendingCount(enabled: boolean) {
  const [n, setN] = useState(0);
  const load = useCallback(async () => {
    if (!enabled) return;
    const { data } = await supabase.from('profiles').select('id').eq('role', 'pending');
    setN((data ?? []).length);
  }, [enabled]);
  useEffect(() => {
    load();
  }, [load]);
  useRealtime(enabled ? ['profiles'] : [], load);
  return n;
}
