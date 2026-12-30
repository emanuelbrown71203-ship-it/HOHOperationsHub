import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { setPreviewGuard, supabase } from './supabase';
import { localDate, shiftForTime } from './dates';
import { runsOn } from './days';
import { isClosed } from './handoff';
import { DEFAULT_SETTINGS, type AppSettings, type CleaningCrewMember, type HohLead, type Profile, type Role } from './types';
import type { SectionKey } from './sections';
import { useRealtime } from './useRealtime';
import { REFRESH_EVENT } from './refresh';
import { enterAsGuest } from './guest';

/* ------------------------------------------------------------------ */
/* Toasts                                                              */
/* ------------------------------------------------------------------ */
type ToastKind = 'ok' | 'error';
/** `undo` adds an Undo button (house style: Undo for everyday changes, "are you sure?" only for permanent ones). */
interface ToastOptions { undo?: () => void | Promise<void> }
interface Toast { id: number; text: string; kind: ToastKind; undo?: () => void | Promise<void> }

/* ------------------------------------------------------------------ */
/* Per-device state (kept in localStorage)                             */
/* ------------------------------------------------------------------ */
// The HOH Lead choice is tied to a specific day + shift, so the shared
// device asks again when the shift changes or the next day starts.
interface StoredLead { date: string; shift: string; leadId: string }
// A manual shift override lasts until the time-based shift changes.
interface StoredShift { date: string; autoShift: string; shift: string }
export type ThemeChoice = 'light' | 'dark' | 'auto';

const LEAD_KEY = 'hoh.shiftLead';
const CLOSER_KEY = 'hoh.closingLead';
const PREVIEW_KEY = 'hoh.preview';

/** An admin looking at the app the way another role sees it. Logging is switched off while previewing. */
export interface Preview {
  role: Role;
  isAdmin: boolean;
  /** For an HOH Lead preview: which lead. */
  leadId: string | null;
  label: string;
}

function readPreview(): Preview | null {
  try {
    const raw = sessionStorage.getItem(PREVIEW_KEY);
    return raw ? (JSON.parse(raw) as Preview) : null;
  } catch {
    return null;
  }
}
const SHIFT_KEY = 'hoh.shiftOverride';
const THEME_KEY = 'hoh.theme';

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function writeJson(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

/* ------------------------------------------------------------------ */
/* Context                                                             */
/* ------------------------------------------------------------------ */
interface AppState {
  session: Session | null;
  loading: boolean;
  /** The profile the app is shown for (the previewed role while previewing). */
  profile: Profile | null;
  /** The signed-in person's own profile, even while previewing. */
  realProfile: Profile | null;
  /** The signed-in person is an admin (even while previewing another role). */
  realIsAdmin: boolean;
  preview: Preview | null;
  startPreview: (p: Preview) => void;
  endPreview: () => void;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
  isManager: boolean;
  isDirector: boolean;
  /** Can configure the app: Setup, team accounts, who sees lead scores. */
  isAdmin: boolean;
  /** Directors and admins build the HOH Lead schedule. */
  canSchedule: boolean;
  isKitchen: boolean;
  /** Using the app without signing in (Setup → Open without signing in): the shared account that works like the store tablet. */
  isGuest: boolean;
  /** True after someone opens a password-reset link; the app asks for a new password. */
  recovering: boolean;
  finishRecovery: () => void;

  settings: AppSettings;
  shiftNames: string[];

  today: string;
  /** The store is closed today (Setup → Store name & shift times). */
  closedToday: boolean;
  shift: string;
  setShift: (s: string) => void;

  leads: HohLead[];
  leadId: string | null;
  setLeadId: (id: string | null) => void;
  /** The hand-picked closing leads (Setup → Closing leads). Empty until an admin adds them: then the HOH Lead closes, as before. */
  closers: CleaningCrewMember[];
  /** Who is closing tonight on a shared device: the one picked, or the only one who has this night. */
  closer: CleaningCrewMember | null;
  setCloserId: (id: string) => void;
  /** On the Closing Lead page of a shared device: names and entries are the closing lead's, not the HOH Lead's. */
  closingMode: boolean;
  /** The name that new entries will be attributed to, or null if a HOH Lead must be chosen first. */
  actorName: string | null;
  /** lead_id to send with inserts (only meaningful on the shared kitchen device). */
  actorLeadId: string | null;

  theme: ThemeChoice;
  setTheme: (t: ThemeChoice) => void;

  /** Whether this person may see lead scores (admins and directors always; admins can widen it in Setup → Shift Handoff & ratings). */
  canViewScores: boolean;
  /** The HOH Lead this device or account acts as: the chosen HOH Lead, or the lead linked to this account. */
  myLeadId: string | null;
  /** An admin turned this section off for the team (Setup → Sections on or off). */
  offForTeam: (key: SectionKey) => boolean;
  /** This person sees the section: it's on, or it's off for the team but they're a director or admin. */
  sectionOn: (key: SectionKey) => boolean;

  toast: (text: string, kind?: ToastKind, options?: ToastOptions) => void;
  /** Returns false (and shows a message) if nobody can be credited for a new entry yet. */
  ensureActor: () => boolean;
}

const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>');
  return ctx;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [leads, setLeads] = useState<HohLead[]>([]);
  const [closers, setClosers] = useState<CleaningCrewMember[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [tick, setTick] = useState(0); // re-evaluate time-based shift every minute
  const [recovering, setRecovering] = useState(false);

  /* ---- theme (per device) ---- */
  const [theme, setThemeState] = useState<ThemeChoice>(() => readJson<ThemeChoice>(THEME_KEY) ?? 'light');
  useEffect(() => {
    document.documentElement.setAttribute('data-app-theme', theme);
  }, [theme]);
  const setTheme = useCallback((t: ThemeChoice) => {
    setThemeState(t);
    writeJson(THEME_KEY, t);
  }, []);

  /* ---- opening without signing in ---- */
  // With nobody signed in, the app first asks to come in on the shared no-sign-in account (the store's team
  // link, or open to anyone: Setup → Open without signing in). Only if that is refused does the sign-in screen show.
  const entering = useRef(false);
  const guestStops = useRef(0); // times a no-sign-in session was turned away; stops a retry loop
  const tryGuest = useCallback(async () => {
    if (entering.current) return;
    if (guestStops.current >= 2) return setLoading(false);
    entering.current = true;
    setLoading(true);
    const result = await enterAsGuest();
    entering.current = false;
    if (result !== 'in') setLoading(false); // 'in' continues through the sign-in event below
  }, []);

  /** False (after signing this device out) when its no-sign-in session isn't allowed anymore: switched off, or the link was replaced. */
  const guestStillAllowed = useCallback(async () => {
    let { data, error } = await supabase.rpc('guest_session_ok');
    if (error) {
      // One more try before giving the benefit of the doubt: only a clear "no" ends it, never a network hiccup.
      await new Promise((r) => setTimeout(r, 1500));
      ({ data, error } = await supabase.rpc('guest_session_ok'));
    }
    if (error || data !== false) return true;
    guestStops.current += 1;
    // This device only: the account is shared, and a full sign-out would end everyone else's session too.
    await supabase.auth.signOut({ scope: 'local' });
    return false;
  }, []);

  /* ---- auth ---- */
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (!data.session) tryGuest();
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      setSession(s);
      if (!s) {
        setProfile(null);
        setTimeout(tryGuest, 0); // after this event has finished, as the sign-in library asks
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [tryGuest]);

  const userId = session?.user.id ?? null;

  const refreshProfile = useCallback(async () => {
    if (!userId) return;
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
    const next = (data as Profile) ?? null;
    if (next?.is_guest && !(await guestStillAllowed())) return; // signed out here; the auth listener takes over
    setProfile(next);
    setLoading(false);
  }, [userId, guestStillAllowed]);

  useEffect(() => {
    if (userId) {
      setLoading(true);
      refreshProfile();
    }
  }, [userId, refreshProfile]);

  const isGuest = !!profile?.is_guest;
  const signOut = useCallback(async () => {
    await supabase.auth.signOut(isGuest ? { scope: 'local' } : undefined);
  }, [isGuest]);

  // A device that is in without signing in keeps checking that it is still allowed (an admin can switch it
  // off or replace the link at any time): when the app comes back to the front, on pull to refresh, every few minutes.
  useEffect(() => {
    if (!isGuest) return;
    const check = () => {
      if (document.visibilityState === 'visible') guestStillAllowed();
    };
    const timer = setInterval(check, 3 * 60_000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    window.addEventListener(REFRESH_EVENT, check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
      window.removeEventListener(REFRESH_EVENT, check);
    };
  }, [isGuest, guestStillAllowed]);

  const active = !!profile && profile.role !== 'pending';

  /* ---- view as another role (admins only) ---- */
  const realIsAdmin = !!profile?.is_admin && profile.role !== 'pending';
  const [previewState, setPreviewState] = useState<Preview | null>(readPreview);
  const preview = realIsAdmin ? previewState : null;
  setPreviewGuard(preview?.label ?? null); // refuse saves at the connection too (see supabase.ts)
  const startPreview = useCallback((p: Preview) => {
    setPreviewState(p);
    try {
      sessionStorage.setItem(PREVIEW_KEY, JSON.stringify(p));
    } catch {
      /* this tab only */
    }
  }, []);
  const endPreview = useCallback(() => {
    setPreviewState(null);
    try {
      sessionStorage.removeItem(PREVIEW_KEY);
    } catch {
      /* this tab only */
    }
  }, []);
  // Everything below that depends on the role uses `view`.
  const view: Profile | null = preview && profile ? { ...profile, role: preview.role, is_admin: preview.isAdmin } : profile;

  /* ---- HOH leads list + store settings ---- */
  const loadLeads = useCallback(async () => {
    if (!active) return;
    const { data } = await supabase.from('hoh_leads').select('*').eq('active', true).order('sort_order').order('name');
    setLeads(((data as HohLead[]) ?? []).filter((l) => !l.closing_only));
  }, [active]);
  const loadClosers = useCallback(async () => {
    if (!active) return;
    const { data } = await supabase.from('cleaning_crew').select('*').eq('active', true).order('sort_order').order('name');
    setClosers((data as CleaningCrewMember[]) ?? []);
  }, [active]);

  const testDataShown = useRef<boolean | null>(null);
  const loadSettings = useCallback(async () => {
    if (!active) return;
    const { data } = await supabase.from('app_settings').select('*').eq('id', 1).maybeSingle();
    if (!data) return;
    const next = { ...DEFAULT_SETTINGS, ...(data as Partial<AppSettings>) };
    next.boil_outs = { ...DEFAULT_SETTINGS.boil_outs, ...next.boil_outs }; // saved before a newer part of it existed
    setSettings(next);
    // Showing or hiding the test data changes what every screen is allowed to read, so they all reload.
    const shown = next.show_test_data !== false;
    if (testDataShown.current !== null && testDataShown.current !== shown) window.dispatchEvent(new Event(REFRESH_EVENT));
    testDataShown.current = shown;
  }, [active]);

  useEffect(() => {
    loadLeads();
    loadClosers();
    loadSettings();
  }, [loadLeads, loadClosers, loadSettings]);
  useRealtime(active ? ['cleaning_crew'] : [], loadClosers);
  useRealtime(active ? ['hoh_leads'] : [], loadLeads);
  useRealtime(active ? ['app_settings'] : [], loadSettings);

  /* ---- clock ---- */
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);

  /* ---- shift ---- */
  const [shiftOverride, setShiftOverride] = useState<StoredShift | null>(() => readJson<StoredShift>(SHIFT_KEY));
  const [storedLead, setStoredLead] = useState<StoredLead | null>(() => readJson<StoredLead>(LEAD_KEY));
  const shiftNames = useMemo(() => settings.shifts.map((s) => s.name), [settings.shifts]);

  const { today, shift } = useMemo(() => {
    void tick;
    const now = new Date();
    const date = localDate(now);
    const auto = shiftForTime(settings.shifts, now);
    const o = shiftOverride;
    const s = o && o.date === date && o.autoShift === auto && shiftNames.includes(o.shift) ? o.shift : auto;
    return { today: date, shift: s };
  }, [tick, shiftOverride, settings.shifts, shiftNames]);

  const setShift = useCallback(
    (s: string) => {
      const now = new Date();
      const next: StoredShift = { date: localDate(now), autoShift: shiftForTime(settings.shifts, now), shift: s };
      setShiftOverride(next);
      writeJson(SHIFT_KEY, next);
      // Keep the same HOH Lead when someone corrects the shift by hand.
      if (storedLead && storedLead.date === next.date) {
        const lead: StoredLead = { ...storedLead, shift: s };
        setStoredLead(lead);
        writeJson(LEAD_KEY, lead);
      }
    },
    [storedLead, settings.shifts],
  );

  const leadId =
    storedLead && storedLead.date === today && storedLead.shift === shift && leads.some((l) => l.id === storedLead.leadId)
      ? storedLead.leadId
      : null;

  const setLeadId = useCallback(
    (id: string | null) => {
      if (!id) {
        setStoredLead(null);
        writeJson(LEAD_KEY, null);
        return;
      }
      const next: StoredLead = { date: today, shift, leadId: id };
      setStoredLead(next);
      writeJson(LEAD_KEY, next);
    },
    [today, shift],
  );

  const isKitchen = view?.role === 'kitchen';

  /* ---- who is closing tonight (shared device) ---- */
  const [storedCloser, setStoredCloser] = useState<{ date: string; id: string } | null>(() => readJson(CLOSER_KEY));
  const setCloserId = useCallback((id: string) => {
    const next = { date: today, id };
    setStoredCloser(next);
    writeJson(CLOSER_KEY, next);
  }, [today]);
  const onTonight = closers.filter((c) => c.days.length > 0 && runsOn(c.days, today));
  const closer = !isKitchen ? null
    : (storedCloser?.date === today && closers.find((c) => c.id === storedCloser.id)) || (onTonight.length === 1 ? onTonight[0] : null);

  /* ---- the shared device picks up the scheduled HOH Lead by itself ---- */
  // Someone can still tap the HOH Lead chip to change it; that choice sticks for the shift.
  const [scheduledLead, setScheduledLead] = useState<{ key: string; leadId: string } | null>(null);
  const loadScheduled = useCallback(async () => {
    if (!active) return;
    const { data } = await supabase.from('shift_schedule').select('lead_id').eq('shift_date', today).eq('shift', shift).maybeSingle();
    setScheduledLead(data ? { key: `${today}|${shift}`, leadId: (data as { lead_id: string }).lead_id } : null);
  }, [active, today, shift]);
  useEffect(() => {
    loadScheduled();
  }, [loadScheduled]);
  useRealtime(active ? ['shift_schedule'] : [], loadScheduled);
  useEffect(() => {
    if (!isKitchen || leadId || !scheduledLead || scheduledLead.key !== `${today}|${shift}`) return;
    if (storedLead && storedLead.date === today && storedLead.shift === shift) return; // already chosen by hand
    if (leads.some((l) => l.id === scheduledLead.leadId)) setLeadId(scheduledLead.leadId);
  }, [isKitchen, leadId, scheduledLead, today, shift, storedLead, leads, setLeadId]);

  const previewLead = preview?.leadId ? leads.find((l) => l.id === preview.leadId) ?? null : null;
  const actorName = isKitchen ? leads.find((l) => l.id === leadId)?.name ?? null : previewLead?.name ?? (profile?.full_name || null);
  const myLeadId = isKitchen ? leadId : preview ? previewLead?.id ?? null : leads.find((l) => l.profile_id && l.profile_id === profile?.id)?.id ?? null;
  const isDirectorRole = view?.role === 'director';
  const isAdmin = !!view?.is_admin && view.role !== 'pending';
  const isManagerRole = view?.role === 'lead' || isDirectorRole || isAdmin;
  const canViewScores =
    isDirectorRole || isAdmin || (settings.scores_visibility === 'managers' && isManagerRole) || (settings.scores_visibility === 'everyone' && active);
  // Sections turned off for the team stay visible to directors and admins (a preview shows the previewed role's view).
  const hiddenSections = new Set(settings.hidden_sections ?? []);
  const offForTeam = (key: SectionKey) => hiddenSections.has(key);
  const sectionOn = (key: SectionKey) => isDirectorRole || isAdmin || !hiddenSections.has(key);

  /* ---- record the HOH Lead for this shift (shared device) ---- */
  // Ratings of this shift are credited to the lead recorded here.
  const closed = isClosed(today, settings.closed_days);
  const recorded = useRef<string | null>(null);
  useEffect(() => {
    if (!isKitchen || !leadId || preview || closed) return; // never record a HOH Lead from a preview, or for a day the store is closed
    const key = `${today}|${shift}|${leadId}`;
    if (recorded.current === key) return;
    recorded.current = key;
    supabase.rpc('set_shift_lead', { p_date: today, p_shift: shift, p_lead_id: leadId }).then(({ error }) => {
      if (error) toastRef.current(error.message, 'error');
    });
  }, [isKitchen, leadId, today, shift, preview, closed]);

  /* ---- toasts ---- */
  const toastId = useRef(0);
  const toastRef = useRef<(text: string, kind?: ToastKind, options?: ToastOptions) => void>(() => {});
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback((text: string, kind: ToastKind = 'ok', options?: ToastOptions) => {
    const id = ++toastId.current;
    // Only the newest message with an Undo keeps its button; older ones would undo the wrong thing.
    setToasts((t) => [...t.filter((x) => !(options?.undo && x.undo)), { id, text, kind, undo: options?.undo }]);
    setTimeout(() => dismiss(id), options?.undo ? 7000 : kind === 'error' ? 6000 : 4000);
  }, [dismiss]);
  toastRef.current = toast;

  const ensureActor = useCallback(() => {
    if (preview) {
      // Anything saved now would be credited to the real account, not the role being previewed.
      toast(`You’re viewing the app as ${preview.label}. Exit the preview to log or change things.`, 'error');
      return false;
    }
    if (actorName) return true;
    toast(isKitchen ? 'Choose the HOH Lead first (top of the screen).' : 'Add your name in Account first.', 'error');
    return false;
  }, [actorName, isKitchen, toast, preview]);

  const value: AppState = {
    session,
    loading,
    profile: view,
    realProfile: profile,
    realIsAdmin,
    preview,
    startPreview,
    endPreview,
    refreshProfile,
    signOut,
    isManager: isManagerRole,
    isDirector: isDirectorRole,
    isAdmin,
    canSchedule: isDirectorRole || isAdmin,
    isKitchen,
    isGuest,
    recovering,
    finishRecovery: () => setRecovering(false),
    settings,
    shiftNames,
    today,
    closedToday: closed,
    shift,
    setShift,
    leads,
    leadId,
    setLeadId,
    closers,
    closer,
    setCloserId,
    closingMode: false,
    actorName,
    actorLeadId: isKitchen ? leadId : null,
    theme,
    setTheme,
    canViewScores,
    myLeadId,
    offForTeam,
    sectionOn,
    toast,
    ensureActor,
  };

  return (
    <AppContext.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind} ${t.undo ? 'has-action' : ''}`}>
            <span className="toast-text">{t.text}</span>
            {t.undo && (
              <button
                className="toast-undo"
                onClick={async () => {
                  dismiss(t.id);
                  await t.undo?.();
                }}
              >
                Undo
              </button>
            )}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

/**
 * On a shared device the Closing Lead page belongs to the closing lead, who may not be an HOH Lead: while they're on it (or on a list or the
 * Waste Log they opened from it), the name at the top and on everything they log is theirs. The handoff stays the HOH Lead's.
 */
export function ClosingScope({ children }: { children: ReactNode }) {
  const app = useApp();
  const { pathname, state } = useLocation();
  const { closers, closer, isKitchen, preview, ensureActor, toast } = app;
  const cameFrom = (state as { from?: { path?: string } } | null)?.from?.path;
  const on = isKitchen && closers.length > 0 && (pathname === '/closing' || pathname === '/expectations' || pathname === '/shared-table' || (cameFrom === '/closing' && pathname !== '/handoff'));
  const value: AppState = !on ? app : {
    ...app,
    closingMode: true,
    actorName: closer?.name ?? null,
    actorLeadId: closer?.lead_id ?? null,
    myLeadId: closer?.lead_id ?? null,
    ensureActor: () => {
      if (preview) return ensureActor();
      if (closer?.lead_id) return true;
      toast('Pick who’s closing first (top of the screen).', 'error');
      return false;
    },
  };
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
