// Phone notifications.
//   reminders       : every 10 minutes (database job): reminds a lead if their handoff isn't submitted
//                     30 minutes after the shift ends
//   request         : (database, on a new Equipment & Supplies post) tells directors and admins
//   rated           : (database, when a shift is rated) tells the lead who ran it
//   test            : sends a test notification to the caller's own devices
// Each kind can be switched off in Setup → Phone notifications (app_settings.notify_kinds). Kinds about a section an
// admin turned off for the team (Setup → Sections on or off, app_settings.hidden_sections) aren't sent either.
// There is no "schedule sent" or "shift reminder" notification any more (removed in 1.7.0 at the owner's request).
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import webpush from 'npm:web-push@3.6.7';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const APP_URL = 'https://hoh-operations-hub.vercel.app';
const HANDOFF_GRACE = 30;

type Sub = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string };
type Payload = { title: string; body: string; url?: string; tag?: string };

function localNow(timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}
function addDays(date: string, n: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const dayLabel = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'numeric', day: 'numeric' });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? '');

    const { data: cfg } = await admin.rpc('push_config');
    if (!cfg?.vapid_private) return json({ error: 'Notifications are not set up for this store yet.' }, 500);
    webpush.setVapidDetails(APP_URL, cfg.vapid_public, cfg.vapid_private);

    const { data: settings } = await admin.from('app_settings').select('notifications_enabled, timezone, shifts, notify_kinds, close_time, closed_days, scores_visibility, hidden_sections').eq('id', 1).single();
    const enabled = !!settings?.notifications_enabled;
    const kinds = (settings?.notify_kinds ?? {}) as Record<string, boolean>;
    // A lead shouldn't be pinged about a part of the app they can't open yet.
    const hidden = new Set<string>((settings?.hidden_sections ?? []) as string[]);
    const SECTION_OF: Record<string, string> = { handoff_missed: 'handoff', ratings: 'handoff' };
    const sectionOff = (k: string) => !!SECTION_OF[k] && hidden.has(SECTION_OF[k]);
    const kindOn = (k: string) => enabled && kinds[k] !== false && !sectionOff(k);
    const fromDatabase = req.headers.get('x-cron-secret') === cfg.cron_secret;
    const leadProfile = async (leadId: string | null | undefined) =>
      leadId ? ((await admin.from('hoh_leads').select('profile_id, name').eq('id', leadId).maybeSingle()).data as { profile_id: string | null; name: string } | null) : null;

    /** Sends to every device of these accounts; returns the accounts that got at least one. */
    async function sendTo(userIds: string[], payload: Payload) {
      const reached = new Set<string>();
      if (userIds.length === 0) return reached;
      const { data: subs } = await admin.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth').in('user_id', userIds);
      await Promise.all(((subs as Sub[]) ?? []).map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 6 * 3600 });
          reached.add(s.user_id);
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          // The phone removed the app or turned notifications off: forget that device.
          if (status === 404 || status === 410) await admin.from('push_subscriptions').delete().eq('id', s.id);
          else console.error('push failed', status, (e as Error).message);
        }
      }));
      return reached;
    }

    /* ---- every 10 minutes, from the database ---- */
    if (action === 'reminders') {
      if (!fromDatabase) return json({ error: 'Not allowed' }, 403);
      if (!enabled) return json({ ok: true, skipped: 'notifications are off' });
      const now = localNow(settings!.timezone || 'America/New_York');
      const shifts = [...((settings!.shifts ?? []) as { name: string; start: string }[])].sort((a, b) => a.start.localeCompare(b.start));
      const mins = (hhmm: string) => {
        const [h, m] = hhmm.split(':').map(Number);
        return h * 60 + (m || 0);
      };
      let sent = 0;

      // Handoff not submitted 30 minutes after a shift ends (a shift ends when the next starts; the last at close).
      if (kindOn('handoff_missed')) {
        for (let i = 0; i < shifts.length; i++) {
          const s = shifts[i];
          const start = mins(s.start);
          let end = i < shifts.length - 1 ? mins(shifts[i + 1].start) : mins(settings!.close_time || '23:00');
          let date = now.date;
          if (end <= start) end += 1440; // the shift runs past midnight
          let since = now.minutes - end;
          if (since < 0) {
            since += 1440; // it ended yesterday (for shifts that run past midnight)
            date = addDays(now.date, -1);
          }
          // Days the store is closed have no shifts to hand off.
          if (((settings!.closed_days ?? []) as number[]).includes(new Date(`${date}T12:00:00Z`).getUTCDay())) continue;
          if (since < HANDOFF_GRACE || since > HANDOFF_GRACE + 60) continue;
          const { data: h } = await admin.from('shift_handoffs').select('lead_id, submitted_at').eq('shift_date', date).eq('shift', s.name).maybeSingle();
          if (h?.submitted_at) continue;
          let leadId = h?.lead_id as string | null | undefined;
          if (!leadId) leadId = (await admin.from('shift_schedule').select('lead_id').eq('shift_date', date).eq('shift', s.name).maybeSingle()).data?.lead_id;
          const lead = await leadProfile(leadId);
          if (!lead?.profile_id) continue;
          const { data: first } = await admin.rpc('claim_notification', { p_key: `handoff:${date}:${s.name}` });
          if (!first) continue;
          const reached = await sendTo([lead.profile_id], {
            title: `${s.name} handoff not submitted`,
            body: 'Add your pictures and notes so the next shift knows how you left the kitchen.',
            url: '/#/handoff', tag: `handoff-${date}-${s.name}`,
          });
          sent += reached.size;
        }
      }

      return json({ ok: true, sent });
    }

    /* ---- a new Equipment & Supplies post: tell directors and admins ---- */
    if (action === 'request') {
      if (!fromDatabase) return json({ error: 'Not allowed' }, 403);
      if (!kindOn('requests')) return json({ ok: true, skipped: 'off' });
      const { data: r } = await admin.from('kitchen_requests').select('kind, title, details, performed_by_name, user_id').eq('id', String(body.id ?? '')).maybeSingle();
      if (!r) return json({ ok: true, skipped: 'not found' });
      const { data: people } = await admin.from('profiles').select('id, role, is_admin').neq('role', 'pending');
      const to = ((people ?? []) as { id: string; role: string; is_admin: boolean }[])
        .filter((p) => (p.is_admin || p.role === 'director') && p.id !== r.user_id)
        .map((p) => p.id);
      const reached = await sendTo(to, {
        title: r.kind === 'broken' ? `Broken: ${r.title}` : `Needed: ${r.title}`,
        body: `${r.details ? `${r.details} · ` : ''}from ${r.performed_by_name}`,
        url: '/#/notes', tag: `request-${body.id}`,
      });
      return json({ ok: true, sent: reached.size });
    }

    /* ---- a shift was rated: tell the lead who ran it ---- */
    if (action === 'rated') {
      if (!fromDatabase) return json({ error: 'Not allowed' }, 403);
      if (!kindOn('ratings')) return json({ ok: true, skipped: 'off' });
      const handoffId = String(body.handoff_id ?? '');
      const { data: h } = await admin.from('shift_handoffs').select('shift_date, shift, lead_id').eq('id', handoffId).maybeSingle();
      const lead = await leadProfile(h?.lead_id);
      if (!h || !lead?.profile_id) return json({ ok: true, skipped: 'no linked lead' });
      const { data: first } = await admin.rpc('claim_notification', { p_key: `rated:${handoffId}` });
      if (!first) return json({ ok: true, skipped: 'already sent' });
      const { data: r } = await admin.from('shift_ratings').select('score, rating, comment, rated_by_name').eq('handoff_id', handoffId).maybeSingle();
      // The stars are included only if leads are allowed to see scores.
      const showScore = settings?.scores_visibility === 'managers' || settings?.scores_visibility === 'everyone';
      const score = r ? Number(r.score ?? r.rating).toFixed(1) : null;
      const reached = await sendTo([lead.profile_id], {
        title: `Your ${h.shift} shift was rated`,
        body: showScore && score
          ? `${score} out of 5 from ${r!.rated_by_name}${r!.comment ? `: “${r!.comment}”` : ''}`
          : `${dayLabel(h.shift_date)} ${h.shift}, rated by ${r?.rated_by_name ?? 'the next shift'}.`,
        url: showScore ? '/#/scores' : '/#/handoff', tag: `rated-${handoffId}`,
      });
      return json({ ok: true, sent: reached.size });
    }

    /* ---- everything else needs a signed-in person ---- */
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: auth } = await admin.auth.getUser(token);
    if (!auth?.user) return json({ error: 'Please sign in again.' }, 401);
    const { data: me } = await admin.from('profiles').select('role, is_admin, full_name').eq('id', auth.user.id).maybeSingle();
    if (!me || me.role === 'pending') return json({ error: 'Your account is not approved yet.' }, 403);

    if (action === 'test') {
      const reached = await sendTo([auth.user.id], { title: 'HOH Operations Hub', body: 'Notifications are working on this device.', url: '/', tag: 'test' });
      if (reached.size === 0) return json({ error: 'No device is set up for notifications on your account yet.' }, 400);
      return json({ ok: true });
    }

    return json({ error: 'Unknown action' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message ?? 'Something went wrong' }, 500);
  }
});
