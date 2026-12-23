import { useCallback, useEffect, useState } from 'react';
import { supabase, errorMessage } from './supabase';
import { useRealtime } from './useRealtime';
import { useApp } from './app';
import type { HohLead, LeadAcknowledgment } from './types';

/** The closing expectations HOH Leads read and acknowledge, and who has done it. */
export function useExpectations() {
  const { settings, today, shift, shiftNames, leads, profile, isKitchen, canSchedule, actorLeadId, myLeadId, ensureActor, toast } = useApp();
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
  const me = leads.find((l) => l.id === (isKitchen ? actorLeadId : myLeadId));
  const mine = me ? ackOf(me) : isKitchen ? undefined : acks.find((a) => a.user_id === profile?.id);
  /** Shared devices and HOH Leads are asked; team members, directors and admins who don't lead aren't. */
  const forLeads = isKitchen || profile?.role === 'lead' || !!myLeadId;
  const closing = shift === shiftNames[shiftNames.length - 1];
  const done = !!mine && (!everyClose || mine.work_date === today);
  const due = exp.show && forLeads && !loading && !done && (!everyClose || closing);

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
  return { exp, acks, everyClose, loading, busy, mine, done, due, forLeads, visible: canSchedule || (exp.show && forLeads), acknowledge };
}
