import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useRealtime } from './useRealtime';

/** How many new sign-ups are waiting for an admin to give them a role (admins only). */
export const usePendingCount = (enabled: boolean) => usePendingPeople(enabled).length;

export function usePendingPeople(enabled: boolean) {
  const [ids, setIds] = useState<string[]>([]);
  const load = useCallback(async () => {
    if (!enabled) return;
    const { data } = await supabase.from('profiles').select('id').eq('role', 'pending');
    setIds(((data as { id: string }[] | null) ?? []).map((p) => p.id));
  }, [enabled]);
  useEffect(() => {
    load();
  }, [load]);
  useRealtime(enabled ? ['profiles'] : [], load);
  return ids;
}
