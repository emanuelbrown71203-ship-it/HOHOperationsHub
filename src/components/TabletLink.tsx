import { useEffect, useMemo, useState } from 'react';
import qrcode from 'qrcode-generator';
import { useApp } from '../lib/app';
import { teamLink } from '../lib/guest';
import { accountAction } from '../lib/passkeys';
import { supabase, errorMessage } from '../lib/supabase';
import Icon from './Icon';

/** A QR code drawn right here: the link opens the app without a sign-in, so it never goes to a QR service. */
function QrCode({ text }: { text: string }) {
  const { d, size } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let path = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) path += `M${x + 3} ${y + 3}h1v1h-1z`;
    return { d: path, size: n + 6 };
  }, [text]);
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="QR code that opens the app on the kitchen iPad" shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}

/** The link for the HOH Kitchen Tablet, and how to put it on the iPad. The same team link as Setup → Open without signing in. */
export default function TabletLink() {
  const { settings, toast } = useApp();
  const [link, setLink] = useState('');
  const [failed, setFailed] = useState<string | null>(null);
  const off = (settings.guest_access ?? 'off') === 'off';

  useEffect(() => {
    accountAction<{ key: string }>({ action: 'guest-link' }).then(({ data, error }) => {
      if (data?.key) setLink(teamLink(data.key));
      else setFailed(error ?? 'The link could not be loaded.');
    });
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast('Link copied');
    } catch {
      toast('Couldn’t copy by itself. Press and hold the link to copy it.', 'error');
    }
  }
  async function share() {
    try {
      await navigator.share({ title: 'HOH Kitchen Tablet', url: link });
    } catch {
      // Closed without sending it anywhere.
    }
  }
  async function turnOn() {
    const { error } = await supabase.from('app_settings').update({ guest_access: 'link', updated_at: new Date().toISOString() }).eq('id', 1);
    if (error) toast(errorMessage(error), 'error');
    else toast('The link works now');
  }

  return (
    <div className="stack">
      {off && (
        <section className="card stack-sm">
          <p><strong>The link is switched off right now.</strong> Everyone has to sign in, the iPad too.</p>
          <div><button type="button" className="btn btn-primary" onClick={turnOn}>Turn the link on</button></div>
        </section>
      )}
      <section className="card tablet-link">
        {failed ? <p className="form-error">{failed}</p> : !link ? <div className="spinner" /> : (
          <>
            <QrCode text={link} />
            <div className="stack-sm">
              <h2>Point the iPad’s camera at this square</h2>
              <p className="muted">Tap the yellow link that pops up. The app opens on the iPad with no sign-in.</p>
              <label className="field">
                <span>Or use the link</span>
                <input className="team-link" readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Link for the kitchen iPad" />
              </label>
              <div className="row-gap wrap">
                <button type="button" className="btn btn-primary" onClick={copy}><Icon name="file" size={18} /> Copy link</button>
                {'share' in navigator && <button type="button" className="btn btn-ghost" onClick={share}><Icon name="up" size={18} /> Send it (AirDrop, text…)</button>}
              </div>
            </div>
          </>
        )}
      </section>
      <section className="card">
        <h2>Keep it on the iPad like an app</h2>
        <ol className="tablet-steps">
          <li>Open the link in <strong>Safari</strong> on the iPad.</li>
          <li>Tap the <strong>Share</strong> button (the square with an arrow pointing up).</li>
          <li>Tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</li>
          <li>Open it from the new icon and pick the HOH Lead at the top.</li>
        </ol>
        <p className="muted small">Anyone with this link gets into the app, so share it only with your team. It’s the same link as in Setup → Open without signing in: making a new one there means doing these steps again on the iPad.</p>
      </section>
    </div>
  );
}
