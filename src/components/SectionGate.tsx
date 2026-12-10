import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { sectionLabel, type SectionKey } from '../lib/sections';
import Icon from './Icon';

/**
 * Shows a screen only when its section is on for this person (Setup → Sections on or off).
 * The team gets a friendly "not turned on yet"; directors and admins see the screen with a reminder that it's off for the team.
 */
export default function SectionGate({ section, children }: { section: SectionKey | SectionKey[]; children: ReactNode }) {
  const { sectionOn, offForTeam, isAdmin } = useApp();
  const keys = Array.isArray(section) ? section : [section];
  const label = keys.map(sectionLabel).join(' and ');

  if (!keys.some(sectionOn)) {
    return (
      <div className="page narrow">
        <div className="section-off">
          <span className="section-off-icon"><Icon name="clock" size={26} /></span>
          <h1>{label} isn’t turned on yet</h1>
          <p className="muted">Your manager will let you know when it’s ready to use.</p>
          <Link to="/" className="btn btn-primary"><Icon name="home" size={18} /> Go to Home</Link>
        </div>
      </div>
    );
  }

  return (
    <>
      {keys.every(offForTeam) && (
        <div className="banner banner-off" role="note">
          <Icon name="alert" />
          <span>
            <strong>Off for the team.</strong> Only directors and admins see {label} right now.{' '}
            {isAdmin ? <Link to="/setup?tab=sections">Turn it on in Setup → Sections on or off</Link> : 'An admin can turn it on in Setup → Sections on or off.'}
          </span>
        </div>
      )}
      {children}
    </>
  );
}
