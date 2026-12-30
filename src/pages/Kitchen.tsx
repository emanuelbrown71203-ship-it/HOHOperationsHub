import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { supabase } from '../lib/supabase';
import { useRealtime } from '../lib/useRealtime';
import { timeAgo } from '../lib/dates';
import { useSharedCount } from '../lib/useNightPhotos';
import Icon from '../components/Icon';
import { boilLine, hennyName, useBoilOuts } from '../lib/useBoilOuts';
import { useKitchenRequests } from './Notes';

function useWasteToday(today: string) {
  const [count, setCount] = useState<number | null>(null);
  const load = useCallback(async () => {
    const { data } = await supabase.from('waste_entries').select('id').eq('log_date', today).not('is_count_photo', 'is', true);
    setCount((data ?? []).length);
  }, [today]);
  useEffect(() => {
    load();
  }, [load]);
  useRealtime(['waste_entries'], load);
  return count;
}

/** The kitchen tools in one place, each showing what needs doing. */
export default function Kitchen() {
  const { today, closedToday, sectionOn } = useApp();
  const showIssues = sectionOn('issues');
  const showWaste = sectionOn('waste');
  const showShared = sectionOn('shared');
  const showBoil = sectionOn('boilout');
  const boil = useBoilOuts(showBoil);
  const shared = useSharedCount(today, showShared);
  const { open } = useKitchenRequests();
  const waste = useWasteToday(today);
  const broken = open.filter((r) => r.kind === 'broken').length;
  const needed = open.length - broken;

  return (
    <div className="page narrow">
      <div className="page-title sec-notes">
        <span className="page-icon"><Icon name="wrench" size={22} /></span>
        <h1>Kitchen</h1>
      </div>
      {showIssues && (
        <div className="post-buttons">
          <Link to="/notes?new=broken" className="post-btn kind-broken">
            <span className="quick-icon"><Icon name="wrench" size={22} /></span>
            <span><strong>Something’s broken</strong><small>Pass it along so it gets fixed</small></span>
          </Link>
          <Link to="/notes?new=need" className="post-btn kind-need">
            <span className="quick-icon"><Icon name="box" size={22} /></span>
            <span><strong>We need something</strong><small>Oven mitts, scrapers, supplies</small></span>
          </Link>
        </div>
      )}
      <div className="hub-list">
        {showBoil && (
          <Link to="/boil-outs" className="hub-tile sec-boil">
            <span className="kpi-icon"><Icon name="flame" size={22} /></span>
            <span className="grow">
              <strong>Boil Outs</strong>
              <small>{!closedToday && boil.todays.length ? boil.todays.map((t) => (t.answer ? boilLine(t.answer) : `Today: ${hennyName(t.pick!.fryer)}, on day ${t.pick!.days}`)).join(' · ') : 'Which Henny is next, and the day each one is on'}</small>
            </span>
            {!closedToday && boil.todays.length > 0 && <span className={`hub-status ${boil.todays.every((t) => t.answer) ? 'ok' : ''}`}>{boil.todays.every((t) => t.answer) ? 'Answered' : 'Not yet'}</span>}
          </Link>
        )}
        {showIssues && (
          <Link to="/notes" className={`hub-tile sec-notes ${open.length ? 'is-alert' : ''}`}>
            <span className="kpi-icon"><Icon name="wrench" size={22} /></span>
            <span className="grow">
              <strong>Equipment &amp; Supplies</strong>
              <small>{open.length ? `Latest: ${open[0].title}, ${timeAgo(open[0].created_at)}` : 'Everything broken or needed, until it’s taken care of'}</small>
            </span>
            <span className={`hub-status ${open.length ? 'bad' : 'ok'}`}>
              {open.length ? [broken && `${broken} broken`, needed && `${needed} needed`].filter(Boolean).join(' · ') : 'All clear'}
            </span>
          </Link>
        )}
        {showShared && (
          <Link to="/shared-table" className="hub-tile sec-shared">
            <span className="kpi-icon"><Icon name="heart" size={22} /></span>
            <span className="grow">
              <strong>Shared Table</strong>
              <small>Pictures of what goes to Shared Table each night</small>
            </span>
            <span className="hub-status">{shared} today</span>
          </Link>
        )}
        {showWaste && (
          <Link to="/waste" className="hub-tile sec-waste">
            <span className="kpi-icon"><Icon name="trash" size={22} /></span>
            <span className="grow">
              <strong>Waste Log</strong>
              <small>Record food that was thrown away, and why</small>
            </span>
            <span className="hub-status">{waste === null ? '' : `${waste} today`}</span>
          </Link>
        )}
      </div>
    </div>
  );
}
