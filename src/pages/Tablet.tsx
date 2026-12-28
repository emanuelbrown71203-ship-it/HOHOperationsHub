import Icon from '../components/Icon';
import TabletLink from '../components/TabletLink';

/** Admins: the link for the kitchen iPad, one tap from the menu. */
export default function Tablet() {
  return (
    <div className="page narrow sec-setup">
      <div className="page-title">
        <span className="page-icon"><Icon name="grid" size={22} /></span>
        <h1>HOH Kitchen Tablet</h1>
      </div>
      <p className="muted lede">Get the app onto the kitchen iPad. Only admins see this page.</p>
      <TabletLink />
    </div>
  );
}
