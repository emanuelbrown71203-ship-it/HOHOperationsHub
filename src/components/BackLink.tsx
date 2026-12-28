import { Link, useLocation } from 'react-router-dom';
import Icon from './Icon';

/** The way back: to the page that opened this one (its link carries a `from` state), otherwise to where it normally lives. */
export default function BackLink({ to, name }: { to?: string; name?: string }) {
  const from = (useLocation().state as { from?: { path: string; name: string } } | null)?.from;
  const back = from ?? (to && name ? { path: to, name } : null);
  if (!back) return null;
  return <Link to={back.path} className="back-link"><Icon name="back" /> {from ? `Back to ${from.name}` : back.name}</Link>;
}
