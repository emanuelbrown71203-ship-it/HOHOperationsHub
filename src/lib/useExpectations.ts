import { useCallback, useEffect, useState } from 'react';
import { supabase, errorMessage } from './supabase';
import { useRealtime } from './useRealtime';
import { useApp } from './app';
import type { HohLead, LeadAcknowledgment } from './types';

/**
 * The closing expectations, and who has acknowledged them. They're for the closing leads (Setup → Closing leads); while nobody is on that
 * list, for the HOH Leads.
 */
export function useExpectations() {
  const { settings, today, shift, shiftNames, leads, profile, isKitchen, canSchedule, actorLeadId, myLeadId, closers, closer, closingMode, ensureActor, toast } = useApp();
  const exp = settings.lead_expectations;
  const everyClose = exp.repeat === 'close';
  const [acks, setAcks] = useState<LeadAcknowledgment[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const { data } = await supabase.from('lead_acknowledgments').select('*').is('announcement_id', null).eq('version', exp.version).order('acknowledged_at', { ascending: false }).limit(1000);
    setAcks((data as LeadAcknowledgment[] | null) ?? []);
    setLoading(false);
  }, [exp.version]);
  useEffect(() => {
    load();
  }, [load]);
  useRealtime(['lead_acknowledgments'], load);

  /** A lead's latest acknowledgment, made on a shared device or from their own account. */
  const ackOf = (lead: Pick<HohLead, 'id' | 'profile_id'>) => acks.find((a) => a.lead_id === lead.id || (!!lead.profile_id && a.user_id === lead.profile_id && !a.lead_id));
  const forClosers = closers.length > 0;
  /** Everyone who is asked, for the list of who has and hasn't. */
  const people = forClosers
    ? closers.map((c) => ({ id: c.lead_id ?? c.id, name: c.name, profile_id: leads.find((l) => l.id === c.lead_id)?.profile_id ?? null }))
    : leads.filter((l) => l.active).map((l) => ({ id: l.id, name: l.name, profile_id: l.profile_id }));
  const me = people.find((l) => l.id === (isKitchen ? (forClosers ? closer?.lead_id : actorLeadId) : myLeadId));
  const mine = me ? ackOf(me) : isKitchen ? undefined : acks.find((a) => a.user_id === profile?.id);
  /** Shared devices and the people it's for are asked; everyone else isn't. */
  const forLeads = isKitchen || (forClosers ? !!me : profile?.role === 'lead' || !!myLeadId);
  const closing = shift === shiftNames[shiftNames.length - 1];
  const done = !!mine && (!everyClose || mine.work_date === today);
  const due = exp.show && forLeads && !loading && !done && (closing || !(everyClose || (forClosers && isKitchen)));
  /** On a shared device the closing lead signs on the Closing Lead page, where the name at the top is theirs. */
  const signHere = !isKitchen || !forClosers || closingMode;

  /** `quiet` leaves out the thank-you, when there's another one to read right after. */
  async function acknowledge(quiet = false) {
    if (busy || !ensureActor()) return;
    setBusy(true);
    const { error } = await supabase.from('lead_acknowledgments').insert({ version: exp.version, work_date: today, lead_id: actorLeadId });
    await load();
    setBusy(false);
    if (error) toast(errorMessage(error), 'error');
    else if (!quiet) toast('Thank you. It’s on record.');
  }
  return { exp, acks, people, forClosers, who: me?.name, signHere, everyClose, loading, busy, mine, done, due, forLeads, visible: canSchedule || (exp.show && forLeads), acknowledge };
}
