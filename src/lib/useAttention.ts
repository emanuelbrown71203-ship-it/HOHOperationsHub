import { useCallback, useEffect, useState } from 'react';
import { useApp } from './app';
import { errorMessage, supabase } from './supabase';
import { useRealtime } from './useRealtime';

/**
 * What this director or admin has cleared from Needs attention. Each thing is cleared by its own id ("broken:<post>"),
 * so a new one still shows, and it only changes their own list.
 */
export function useAttentionCleared() {
  const { toast } = useApp();
  const [cleared, setCleared] = useState<Set<string> | null>(null);
  const load = useCallback(async () => {
    const { data } = await supabase.from('attention_cleared').select('item').order('created_at', { ascending: false }).limit(1000);
    setCleared(new Set(((data as { item: string }[] | null) ?? []).map((r) => r.item)));
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useRealtime(['attention_cleared'], load);

  async function restore(items: string[]) {
    const { error } = await supabase.from('attention_cleared').delete().in('item', items);
    if (error) toast(errorMessage(error), 'error');
    load();
  }
  async function clear(items: string[]) {
    const fresh = items.filter((i) => !cleared?.has(i));
    if (!fresh.length) return;
    setCleared(new Set([...(cleared ?? []), ...fresh]));
    const { error } = await supabase.from('attention_cleared').insert(fresh.map((item) => ({ item })));
    if (error) {
      toast(errorMessage(error), 'error');
      return load();
    }
    toast('Cleared from your list. Anything new still shows up', 'ok', { undo: () => restore(fresh) });
  }
  return { cleared, clear, restore };
}
