// Account help for passkey sign-in (the passkeys themselves are handled by Supabase Auth):
//   signup          create an account from just a name, so the person can add a passkey right away
//   code-redeem     sign in with a one-time code an admin gave you, to set up a passkey on a new device
//   code-create     (admins) make a one-time sign-in code for someone
//   team            (admins) how each person signs in: email and/or number of passkeys
//   remove-passkeys (admins) remove someone's passkeys, for example from a lost phone
//   delete-user     (admins) delete an account, for example someone who left
// Opening the app without signing in (Setup → Open without signing in):
//   guest-enter     lets a visitor in on the shared no-sign-in account, if the store allows it and (in link
//                   mode) they came through the store's team link
//   guest-link      (admins) the key that goes in the team link
//   guest-new-link  (admins) a new key; the old link stops working for everyone at once
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.118.0';

// Accounts made without an email get a placeholder address that is never shown or emailed.
const PASSKEY_EMAIL_DOMAIN = 'passkey.invalid';
// No look-alike characters (0/O, 1/I/L).
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function sha256(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}
function newCode() {
  const chars = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
  return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}
const normalizeCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');
const randomSecret = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));

/** A one-time token the app exchanges for a session (no email is sent). */
async function sessionToken(admin: SupabaseClient, email: string) {
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (error || !data?.properties?.hashed_token) throw new Error(error?.message ?? 'Could not sign in');
  return data.properties.hashed_token;
}

async function adminCaller(admin: SupabaseClient, req: Request) {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data } = await admin.auth.getUser(token);
  if (!data?.user) return null;
  const { data: me } = await admin.from('profiles').select('role, is_admin').eq('id', data.user.id).maybeSingle();
  return me?.is_admin && me.role !== 'pending' ? data.user : null;
}

/* ---- Opening the app without signing in ---- */
// Everyone who comes in without signing in shares one built-in account that works like the store tablet.
const GUEST_NAME = 'Team (no sign-in)';

/** A throwaway connection for signing in, so the admin connection above never picks up a user's session. */
const signInClient = () =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });

/** The shared account's password is worked out from the server's own key, so it is never stored or sent anywhere. */
async function guestSecret(userId: string) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`hoh-guest:${userId}`));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Compares without giving away how much of the key was right. */
async function sameKey(a: string, b: string) {
  const [x, y] = await Promise.all([sha256(a), sha256(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

/** The shared account, made the first time someone comes in. */
async function guestAccount(admin: SupabaseClient): Promise<{ id: string; email: string }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data: p } = await admin.from('profiles').select('id').eq('is_guest', true).maybeSingle();
    if (p) {
      const { data: u } = await admin.auth.admin.getUserById(p.id);
      if (!u?.user?.email) throw new Error('The no-sign-in account is missing. Ask an admin.');
      return { id: p.id, email: u.user.email };
    }
    // The very first account ever made becomes the Director and Admin, so that one has to be a real person.
    const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true }).eq('is_admin', true).neq('role', 'pending');
    if (!count) throw new Error('This app isn’t set up yet. The first person needs to create an account.');
    const email = `guest-${crypto.randomUUID()}@${PASSKEY_EMAIL_DOMAIN}`;
    const { data: created, error } = await admin.auth.admin.createUser({ email, email_confirm: true, password: randomSecret(), user_metadata: { full_name: GUEST_NAME } });
    if (error || !created?.user) throw new Error(error?.message ?? 'Could not set up the no-sign-in account.');
    const { error: markError } = await admin.from('profiles').update({ role: 'kitchen', is_admin: false, is_guest: true, full_name: GUEST_NAME }).eq('id', created.user.id);
    if (!markError) return { id: created.user.id, email };
    // Someone else came in at the same moment and it was set up twice: drop this spare and use theirs.
    await admin.auth.admin.deleteUser(created.user.id);
  }
  throw new Error('Could not set up the no-sign-in account.');
}

/** Signs the shared account in on the server and hands back the session. */
async function guestSession(admin: SupabaseClient, guest: { id: string; email: string }) {
  const password = await guestSecret(guest.id);
  const signIn = async () => (await signInClient().auth.signInWithPassword({ email: guest.email, password })).data?.session ?? null;
  let session = await signIn();
  if (!session) {
    // First use, or the shared account's password was changed: put it back and try once more.
    await admin.auth.admin.updateUserById(guest.id, { password });
    session = await signIn();
  }
  for (let i = 0; !session && i < 3; i++) {
    // Last resort: a one-time token. Only one is live per account, so two people coming in together can collide.
    const token = await sessionToken(admin, guest.email);
    session = (await signInClient().auth.verifyOtp({ token_hash: token, type: 'magiclink' })).data?.session ?? null;
    if (!session) await sleep(150 + Math.random() * 300);
  }
  if (!session) throw new Error('Could not open the app. Please try again.');
  return session;
}

/** The session's id, which is written inside its access token. */
function sessionIdOf(accessToken: string): string | null {
  try {
    const part = accessToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, '='))).session_id ?? null;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }

  try {
    switch (body.action) {
      case 'signup': {
        const name = String(body.name ?? '').trim().replace(/\s+/g, ' ');
        if (!name || name.length > 60) return json({ error: 'Enter your name (up to 60 characters).' }, 400);
        const email = `${crypto.randomUUID()}@${PASSKEY_EMAIL_DOMAIN}`;
        const { error } = await admin.auth.admin.createUser({
          email,
          email_confirm: true,
          password: randomSecret(),
          user_metadata: { full_name: name, signs_in_with: 'passkey' },
        });
        if (error) return json({ error: error.message }, 400);
        return json({ token_hash: await sessionToken(admin, email) });
      }

      case 'code-redeem': {
        const code = normalizeCode(String(body.code ?? ''));
        if (code.length !== 8) {
          await sleep(400);
          return json({ error: "That code doesn't look right. It has 8 letters and numbers." }, 400);
        }
        const { data: row } = await admin
          .from('signin_codes')
          .select('*')
          .eq('code_hash', await sha256(code))
          .is('used_at', null)
          .gt('expires_at', new Date().toISOString())
          .maybeSingle();
        if (!row) {
          await sleep(700); // slows down guessing
          return json({ error: 'That code is wrong, expired or already used. Ask an admin for a new one.' }, 400);
        }
        await admin.from('signin_codes').update({ used_at: new Date().toISOString() }).eq('id', row.id);
        const { data: u } = await admin.auth.admin.getUserById(row.user_id);
        if (!u?.user?.email) return json({ error: 'That account was not found.' }, 404);
        const { data: profile } = await admin.from('profiles').select('full_name, is_guest').eq('id', row.user_id).maybeSingle();
        if (profile?.is_guest) return json({ error: 'That code can’t be used.' }, 400);
        return json({ token_hash: await sessionToken(admin, u.user.email), name: profile?.full_name ?? null });
      }

      case 'code-create': {
        const me = await adminCaller(admin, req);
        if (!me) return json({ error: 'Only admins can make sign-in codes.' }, 403);
        const userId = String(body.userId ?? '');
        const { data: target } = await admin.from('profiles').select('id, full_name, is_guest').eq('id', userId).maybeSingle();
        if (!target) return json({ error: 'That account was not found.' }, 404);
        if (target.is_guest) return json({ error: 'That is the built-in account for opening the app without signing in. Nobody signs in to it.' }, 400);
        await admin.from('signin_codes').delete().eq('user_id', userId).is('used_at', null); // one live code per person
        const code = newCode();
        const { data: row, error } = await admin
          .from('signin_codes')
          .insert({ user_id: userId, code_hash: await sha256(normalizeCode(code)), created_by: me.id })
          .select('expires_at')
          .single();
        if (error) return json({ error: error.message }, 500);
        return json({ code, expires_at: row.expires_at, name: target.full_name });
      }

      case 'team': {
        if (!(await adminCaller(admin, req))) return json({ error: 'Only admins can see this.' }, 403);
        const { data: people } = await admin.from('profiles').select('id').eq('is_guest', false);
        const result = await Promise.all(
          (people ?? []).map(async (p: { id: string }) => {
            const { data: u } = await admin.auth.admin.getUserById(p.id);
            const email = u?.user?.email ?? null;
            const realEmail = email && !email.endsWith(`@${PASSKEY_EMAIL_DOMAIN}`) ? email : null;
            let passkeys: number | null = null;
            try {
              const { data, error } = await admin.auth.admin.passkey.listPasskeys({ userId: p.id });
              if (!error) passkeys = data?.length ?? 0;
            } catch {
              /* passkeys switched off */
            }
            return { userId: p.id, email: realEmail, passkeys };
          }),
        );
        return json({ people: result });
      }

      case 'remove-passkeys': {
        if (!(await adminCaller(admin, req))) return json({ error: 'Only admins can remove passkeys.' }, 403);
        const userId = String(body.userId ?? '');
        const { data, error } = await admin.auth.admin.passkey.listPasskeys({ userId });
        if (error) return json({ error: error.message }, 400);
        for (const pk of data ?? []) await admin.auth.admin.passkey.deletePasskey({ userId, passkeyId: pk.id });
        return json({ removed: (data ?? []).length });
      }

      case 'delete-user': {
        const me = await adminCaller(admin, req);
        if (!me) return json({ error: 'Only admins can delete accounts.' }, 403);
        const userId = String(body.userId ?? '');
        if (userId === me.id) return json({ error: "You can't delete your own account." }, 400);
        const { data: target } = await admin.from('profiles').select('id, full_name, role, is_admin, is_guest').eq('id', userId).maybeSingle();
        if (!target) return json({ error: 'That account was not found.' }, 404);
        if (target.is_guest) return json({ error: 'That is the built-in account for opening the app without signing in. To stop it, turn it off in Setup → Open without signing in.' }, 400);
        if (target.is_admin && target.role !== 'pending') {
          const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true }).eq('is_admin', true).neq('role', 'pending');
          if ((count ?? 0) <= 1) return json({ error: 'There must be at least one admin.' }, 400);
        }
        const { error } = await admin.auth.admin.deleteUser(userId);
        if (error) return json({ error: error.message }, 400);
        return json({ deleted: true, name: target.full_name });
      }

      case 'guest-enter': {
        // Expected "no"s answer 200 with entered: false, so the app can quietly show the sign-in screen.
        const { data: s } = await admin.from('app_settings').select('guest_access').eq('id', 1).maybeSingle();
        const mode = String(s?.guest_access ?? 'off');
        if (mode !== 'link' && mode !== 'anyone') return json({ entered: false, reason: 'off' });
        const { data: link } = await admin.rpc('guest_link_read');
        const given = String(body.key ?? '').trim();
        const viaKey = !!link?.key && given.length >= 16 && given.length <= 100 && (await sameKey(given, String(link.key)));
        if (mode === 'link' && !viaKey) {
          if (given) await sleep(500); // slows down guessing
          return json({ entered: false, reason: given ? 'key' : 'none' });
        }
        const guest = await guestAccount(admin);
        const session = await guestSession(admin, guest);
        const sid = sessionIdOf(session.access_token);
        if (!sid) throw new Error('Could not open the app. Please try again.');
        // Only sessions written down here count (see guest_session_ok in the database).
        const { error } = await admin.rpc('guest_session_admit', { p_session: sid, p_via_key: viaKey });
        if (error) throw new Error(error.message);
        return json({ entered: true, access_token: session.access_token, refresh_token: session.refresh_token });
      }

      case 'guest-link': {
        if (!(await adminCaller(admin, req))) return json({ error: 'Only admins can see the team link.' }, 403);
        const { data: link, error } = await admin.rpc('guest_link_read');
        if (error || !link?.key) return json({ error: error?.message ?? 'The team link isn’t set up yet.' }, 500);
        return json({ key: link.key });
      }

      case 'guest-new-link': {
        if (!(await adminCaller(admin, req))) return json({ error: 'Only admins can make a new team link.' }, 403);
        const { data: link, error } = await admin.rpc('guest_link_renew');
        if (error || !link?.key) return json({ error: error?.message ?? 'Could not make a new link.' }, 500);
        return json({ key: link.key });
      }

      default:
        return json({ error: 'Unknown action.' }, 400);
    }
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Something went wrong.' }, 500);
  }
});
