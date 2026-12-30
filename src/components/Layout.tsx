import iconUrl from '../assets/icon.svg';
import { useCallback, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useApp } from '../lib/app';
import { shiftTone } from '../lib/tone';
import CloserPicker from './CloserPicker';
import LeadPicker from './LeadPicker';
import Icon from './Icon';
import { navGroups, tabItems } from '../lib/nav';
import { isDemo } from '../lib/supabase';
import { resetDemo } from '../lib/demo';
import PasskeyNudge from './PasskeyNudge';
import PullToRefresh from './PullToRefresh';
import { PreviewBanner } from './ViewAs';
import ReadFirst from './ReadFirst';
import { useToRead } from '../lib/useAnnouncements';
import Celebrations from './Celebrate';
import Modal from './Modal';
import { MoreList } from '../pages/More';
import { useKitchenRequests } from '../pages/Notes';
import { onShift, tonight, useCleaning } from '../lib/useCleaning';

export default function Layout({ children }: { children: ReactNode }) {
  const { isKitchen, isGuest, closingMode, actorName, shift, setShift, shiftNames, isAdmin, canSchedule, profile, settings, canViewScores, today, closedToday, sectionOn, offForTeam } = useApp();
  const [moreOpen, setMoreOpen] = useState(false);
  // Count badges: something is waiting there.
  const { open: requests } = useKitchenRequests();
  const { items: cleaning } = useCleaning(today);
  const cleaningLeft = tonight(cleaning.filter((i) => onShift(i.task, shift))).left;
  // On the closing shift the cleaning count sits on the Closing Lead page, so it isn't counted twice.
  const closingNow = sectionOn('closing') && shift === shiftNames[shiftNames.length - 1];
  const reads = useToRead();
  const openRequests = sectionOn('issues') ? requests.length : 0;
  const badges: Record<string, number> = { '/closing': closingNow ? cleaningLeft : 0, '/cleaning': sectionOn('cleaning') && !closingNow ? cleaningLeft : 0, '/notes': openRequests, '/kitchen': openRequests, '/announcements': actorName ? reads.items.length : 0 };
  const { pathname } = useLocation();
  const [pickerOpen, setPickerOpen] = useState(false);
  const openPicker = useCallback(() => setPickerOpen(true), []);
  // The page behind the QR code on a printed checklist asks for a name itself, so nothing else gets in the way there.
  const onPictures = pathname === '/pictures' || pathname.startsWith('/pictures/');
  const needsLead = isKitchen && !actorName && !closedToday && !onPictures;

  const ctx = { isAdmin, canSchedule, canViewScores, sectionOn, closingName: settings.closing_page.name, offForTeam };
  const groups = navGroups(ctx);
  const tabs = tabItems(ctx);
  // Sub-pages light up the tab they belong to (fryers, waste and issues live under Kitchen).
  const KITCHEN = ['/kitchen', '/waste', '/notes', '/shared-table'];
  const tabFor = (to: string) => (to === '/' ? pathname === '/' : to === '/kitchen' ? KITCHEN.includes(pathname) : to === '/checklists' ? /^\/(checklists|positions|pictures|print)(\/|$)/.test(pathname) : pathname === to || pathname.startsWith(`${to}/`));
  const moreActive = !tabs.some((t) => tabFor(t.to));
  const inTabs = new Set(tabs.map((t) => t.to));
  const moreBadge = Object.entries(badges).filter(([to]) => to !== '/kitchen' && !inTabs.has(to) && !(to === '/notes' && inTabs.has('/kitchen'))).reduce((n, [, v]) => n + v, 0);

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <img src={iconUrl} alt="" width={32} height={32} />
          <div>
            <div className="brand-name">HOH Operations Hub</div>
            <div className="brand-sub">{settings.store_name}</div>
          </div>
        </div>

        <div className="topbar-controls">
          <label className={`shift-select tone-${shiftTone(shiftNames, shift)}`}>
            <span className="sr-only">Shift</span>
            <span className="shift-dot" aria-hidden="true" />
            <select value={shift} onChange={(e) => setShift(e.target.value)} aria-label="Current shift">
              {(shiftNames.includes(shift) ? shiftNames : [shift, ...shiftNames]).map((s) => (
                <option key={s} value={s}>{s} shift</option>
              ))}
            </select>
          </label>

          {isKitchen ? !onPictures && (
            <button className={`lead-chip ${needsLead ? 'lead-chip-warn' : ''}`} onClick={() => setPickerOpen(true)}>
              <Icon name="user" />
              <span>
                <small>{closingMode ? 'Closing lead' : 'HOH Lead'}</small>
                {actorName ?? 'Tap to select'}
              </span>
            </button>
          ) : (
            <NavLink to="/account" className="lead-chip">
              <Icon name="user" />
              <span>
                <small>Logging as</small>
                {actorName ?? profile?.full_name}
              </span>
            </NavLink>
          )}
        </div>
      </header>

      <nav className="sidenav" aria-label="Main">
        <NavLink to="/" end className="navlink sec-home">
          <Icon name="home" />
          <span>Home</span>
        </NavLink>
        {groups.map((g) => (
          <div key={g.key} className="nav-group" role="group" aria-label={g.title}>
            <span className="nav-group-title">{g.title}</span>
            {g.items.map((n) => (
              <NavLink key={n.to} to={n.to} className={`navlink sec-${n.section}`}>
                <Icon name={n.icon} />
                <span>{n.label}</span>
                {!!badges[n.to] && <span className="count-badge">{badges[n.to]}</span>}
              </NavLink>
            ))}
          </div>
        ))}
        <NavLink to="/account" className="navlink navlink-account">
          <Icon name="user" />
          <span>{isGuest ? 'This device' : 'Account'}</span>
        </NavLink>
        {isGuest && (
          <NavLink to="/sign-in" className="navlink">
            <Icon name="key" />
            <span>Sign in</span>
          </NavLink>
        )}
      </nav>

      <main className="content">
        {isDemo && (
          <div className="banner banner-demo">
            <span><strong>Demo with sample data.</strong> Changes stay in this browser only.</span>
            <button className="btn btn-ghost btn-sm" onClick={resetDemo}>Reset demo</button>
          </div>
        )}
        <PreviewBanner />
        {!isGuest && <PasskeyNudge />}
        {needsLead && (
          <button className="banner banner-warn" onClick={() => setPickerOpen(true)}>
            <Icon name="alert" />
            <span>{closingMode ? <><strong>Who’s closing tonight?</strong> Tap to choose. What they check off shows their name.</> : <><strong>Who's the HOH Lead for the {shift} shift?</strong> Tap to choose. Entries will be logged under their name.</>}</span>
          </button>
        )}
        {children}
        {settings.made_by && <footer className="made-by"><span>Made by {settings.made_by}</span></footer>}
      </main>

      <nav className="tabbar" aria-label="Main">
        {tabs.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'} className={() => `tab sec-${n.section} ${tabFor(n.to) ? 'active' : ''}`}>
            <Icon name={n.icon} />
            <span>{n.short ?? n.label}</span>
            {!!badges[n.to] && <span className="tab-badge">{badges[n.to]}</span>}
          </NavLink>
        ))}
        <button type="button" className={`tab sec-setup ${moreActive ? 'active' : ''}`} onClick={() => setMoreOpen(true)} aria-haspopup="dialog">
          <Icon name="grid" />
          <span>More</span>
          {moreBadge > 0 && <span className="tab-badge">{moreBadge}</span>}
        </button>
      </nav>

      {pickerOpen && (closingMode ? <CloserPicker onClose={() => setPickerOpen(false)} /> : <LeadPicker onClose={() => setPickerOpen(false)} />)}
      {moreOpen && (
        <Modal title="More" onClose={() => setMoreOpen(false)}>
          <MoreList badges={badges} onNavigate={() => setMoreOpen(false)} />
        </Modal>
      )}
      {!pickerOpen && !onPictures && <ReadFirst reads={reads} onNeedName={openPicker} />}
      <PullToRefresh />
      <Celebrations />
    </div>
  );
}
