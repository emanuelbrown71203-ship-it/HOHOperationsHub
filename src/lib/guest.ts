import { isDemo, supabase } from './supabase';

/**
 * Opening the app without signing in (Setup → Open without signing in).
 * The store's team link looks like https://…/?team=KEY. The key is remembered on this device, so the app keeps
 * opening straight in afterwards, and is taken out of the address so it isn't passed around by accident.
 * Everyone who comes in this way shares one built-in account that works like the store tablet.
 */
const KEY = 'hoh.teamKey';

export function storedTeamKey(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
function remember(key: string | null) {
  try {
    if (key) localStorage.setItem(KEY, key);
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: the key still works for this visit */
  }
}

let keyForThisVisit: string | null = null;

/** Run once, before the app starts: picks the key up from the address (…/?team=KEY or …/#/?team=KEY). */
export function captureTeamKey() {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  let key = url.searchParams.get('team');
  url.searchParams.delete('team');
  const [hashPath, hashQuery] = url.hash.split('?');
  if (hashQuery) {
    const q = new URLSearchParams(hashQuery);
    key = key ?? q.get('team');
    q.delete('team');
    url.hash = q.toString() ? `${hashPath}?${q}` : hashPath;
  }
  key = key?.trim() || null;
  if (!key) return;
  keyForThisVisit = key;
  remember(key);
  window.history.replaceState(null, '', url.pathname + url.search + url.hash);
}

export type GuestResult = 'in' | 'off' | 'none' | 'key' | 'error';

/** Asks the server to let this device in without a sign-in. 'in' means a session is now set. */
export async function enterAsGuest(): Promise<GuestResult> {
  if (isDemo) return 'none';
  const key = keyForThisVisit ?? storedTeamKey();
  try {
    const { data, error } = await supabase.functions.invoke('account', { body: { action: 'guest-enter', key } });
    if (error || !data) return 'error';
    if (!data.entered) {
      // The link was replaced: stop sending the old key.
      if (data.reason === 'key') {
        keyForThisVisit = null;
        remember(null);
      }
      return (data.reason as GuestResult) ?? 'none';
    }
    const { error: sessionError } = await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
    return sessionError ? 'error' : 'in';
  } catch {
    return 'error';
  }
}

/** The address an admin puts in the other app's menu. */
export function teamLink(key: string) {
  const origin = isDemo || typeof window === 'undefined' ? 'https://hoh-operations-hub.vercel.app' : window.location.origin;
  return `${origin}/?team=${key}`;
}
