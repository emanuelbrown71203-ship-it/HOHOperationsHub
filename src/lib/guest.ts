import { isDemo, supabase } from './supabase';

/**
 * Opening the app without signing in (Setup → Open without signing in).
 * The store's team link looks like https://…/?team=KEY. The key is remembered on this device, so the app keeps
 * opening straight in afterwards, and it stays in the address so a copy of the address still works for the next person.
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

/** Writes the address with (or without) the key, as …/?team=KEY#/route, without reloading. */
function showKeyInAddress(key: string | null) {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  const [hashPath, hashQuery] = url.hash.split('?');
  if (hashQuery) {
    const q = new URLSearchParams(hashQuery);
    q.delete('team');
    url.hash = q.toString() ? `${hashPath}?${q}` : hashPath;
  }
  if (key) url.searchParams.set('team', key);
  else url.searchParams.delete('team');
  const next = url.pathname + url.search + url.hash;
  if (next !== window.location.pathname + window.location.search + window.location.hash) window.history.replaceState(null, '', next);
}

/**
 * Run once, before the app starts: picks the key up from the address (…/?team=KEY or …/#/?team=KEY), or from what
 * this device remembers, and KEEPS it in the address. People pass the link on by copying the address bar, sharing the
 * page or adding it to the Home Screen; with the key taken out (as in 1.8.0) those copies asked for a sign-in.
 */
export function captureTeamKey() {
  if (typeof window === 'undefined' || isDemo) return;
  const url = new URL(window.location.href);
  const fromAddress = (url.searchParams.get('team') ?? new URLSearchParams(url.hash.split('?')[1] ?? '').get('team'))?.trim() || null;
  const key = fromAddress ?? storedTeamKey();
  if (!key) return;
  keyForThisVisit = key;
  remember(key);
  showKeyInAddress(key);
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
        showKeyInAddress(null);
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
