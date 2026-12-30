import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useRealtime } from './useRealtime';

/** People with an account but no access. Only worth asking about when new accounts wait for a role; otherwise an admin took it away on purpose. */
export const usePendingCount = (enabled: boolean) => usePendingPeople(enabled).length;

export function usePendingPeople(enabled: boolean) {
  const [ids, setIds] = useState<string[]>([]);
  const load = useCallback(async () => {
    if (!enabled) return setIds([]);
    const { data } = await supabase.from('profiles').select('id').eq('role', 'pending');
    setIds(((data as { id: string }[] | null) ?? []).map((p) => p.id));
  }, [enabled]);
  useEffect(() => {
    load();
  }, [load]);
  useRealtime(enabled ? ['profiles'] : [], load);
  return ids;
}
