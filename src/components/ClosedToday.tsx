import type { ReactNode } from 'react';
import { useApp } from '../lib/app';
import { formatDay } from '../lib/dates';
import { openDay } from '../lib/handoff';
import Icon from './Icon';

/** What a screen shows on a day the store is closed (Setup → Store name & shift times). */
export function ClosedToday({ children }: { children?: ReactNode }) {
  const { today, settings } = useApp();
  return (
    <section className="card closed-today">
      <span className="section-off-icon"><Icon name="moon" size={26} /></span>
      <div>
        <h2>The store is closed today</h2>
        <p className="muted">Nothing to check off, rate or clean. Back open {formatDay(openDay(today, 1, settings.closed_days))}.</p>
        {children}
      </div>
    </section>
  );
}

/** A screen that is only about today: on a closed day it says so instead. */
export default function OpenDayGate({ title, children }: { title: string; children: ReactNode }) {
  const { closedToday } = useApp();
  if (!closedToday) return <>{children}</>;
  return (
    <div className="page narrow">
      <div className="page-title"><h1>{title}</h1></div>
      <ClosedToday />
    </div>
  );
}
