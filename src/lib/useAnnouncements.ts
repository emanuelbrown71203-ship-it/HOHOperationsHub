import { useCallback, useEffect, useState } from 'react';
import { supabase, errorMessage } from './supabase';
import { useRealtime } from './useRealtime';
import { useApp } from './app';
import { useExpectations } from './useExpectations';
import type { Announcement, HohLead, LeadAcknowledgment } from './types';

/** Whether an acknowledgment is this lead's: made on a shared device under their name, or from their own account. */
export const ackBy = (a: LeadAcknowledgment, lead: Pick<HohLead, 'id' | 'profile_id'>) => a.lead_id === lead.id || (!!lead.profile_id && a.user_id === lead.profile_id && !a.lead_id);

/** Announcements, newest first, and who has acknowledged each one. */
export function useAnnouncements() {
  const { profile, isKitchen, leads, actorLeadId, myLeadId, closingMode, sectionOn } = useApp();
  const [items, setItems] = useState<Announcement[]>([]);
  const [acks, setAcks] = useState<LeadAcknowledgment[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    const { data } = await supabase.from('announcements').select('*').order('active', { ascending: false }).order('created_at', { ascending: false }).limit(40);
    const list = (data as Announcement[] | null) ?? [];
    const { data: signed } = list.length
      ? await supabase.from('lead_acknowledgments').select('*').in('announcement_id', list.map((a) => a.id)).order('acknowledged_at', { ascending: false }).limit(1000)
      : { data: [] };
    setItems(list);
    setAcks((signed as LeadAcknowledgment[] | null) ?? []);
    setLoading(false);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useRealtime(['announcements', 'lead_acknowledgments'], load);

  const acksFor = (a: Announcement) => acks.filter((x) => x.announcement_id === a.id && x.version === a.version);
  const meId = isKitchen ? actorLeadId : myLeadId;
  const lead = leads.find((l) => l.id === meId);
  // A closing lead who isn't an HOH Lead is asked what the team is asked.
  const me = lead ?? (closingMode && meId ? { id: meId, profile_id: null } : undefined);
  const mine = (a: Announcement) => acksFor(a).find((x) => (me ? ackBy(x, me) : !isKitchen && x.user_id === profile?.id));
  const isLead = closingMode ? !!lead : isKitchen || profile?.role === 'lead' || !!myLeadId;
  /** Directors and admins who don't lead shifts post announcements; they aren't asked to acknowledge them. */
  const forMe = (a: Announcement) => sectionOn('announcements') && a.active && (isLead || (a.audience === 'team' && (closingMode ? !!me : profile?.role === 'team_member')));
  const due = loading ? [] : items.filter((a) => forMe(a) && !mine(a)).reverse(); // oldest first, so they read in order
  return { items, acksFor, mine, forMe, due, loading, reload: load };
}

export interface ToRead {
  key: string;
  title: string;
  /** "From Alex, Mon, Dec 21" */
  from?: string;
  parts: { title?: string; body: string }[];
  button: string;
  announcement?: Announcement;
}

/** Everything the person using the app still has to read and acknowledge: the closing expectations and announcements. */
export function useToRead() {
  const { today, actorLeadId, ensureActor, toast } = useApp();
  const exp = useExpectations();
  const ann = useAnnouncements();
  const [busy, setBusy] = useState(false);
  const items: ToRead[] = [
    ...(exp.due && exp.signHere ? [{ key: 'expectations', title: exp.exp.title, parts: exp.exp.sections.filter((s) => s.body.trim()), button: 'I’ve read this and I’ll do it' }] : []),
    ...ann.due.map((a) => ({ key: a.id, title: a.title, from: a.created_by_name, parts: [{ body: a.body }], button: 'I’ve read this', announcement: a })),
  ];
  async function acknowledge(item: ToRead) {
    if (!item.announcement) return exp.acknowledge(items.length > 1);
    if (busy || !ensureActor()) return;
    setBusy(true);
    const { error } = await supabase
      .from('lead_acknowledgments')
      .insert({ announcement_id: item.announcement.id, version: item.announcement.version, work_date: today, lead_id: actorLeadId });
    await ann.reload();
    setBusy(false);
    if (error) toast(errorMessage(error), 'error');
    else if (items.length === 1) toast('Thank you. It’s on record.');
  }
  return { items, loading: exp.loading || ann.loading, busy: busy || exp.busy, acknowledge };
}
