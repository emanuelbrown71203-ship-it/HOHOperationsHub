import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon';

interface Shot {
  file: File;
  url: string;
  /** Which of the wanted pictures this is; past the end when it's an extra. */
  at: number;
}

const pics = (n: number) => `${n} picture${n === 1 ? '' : 's'}`;

/**
 * A camera inside the app that stays open, so several pictures can be taken one after another. The phone's own camera
 * hands back one picture at a time, whatever the app asks for. `want` names the pictures still needed, in order.
 */
export default function Camera({ want = [], title, onDone, onClose }: { want?: string[]; /** What they're of, when the names alone don't say. */ title?: string; onDone: (files: File[], at: number[]) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const closed = useRef(false);
  const oneByOne = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<'starting' | 'on' | 'blocked'>('starting');
  const [shots, setShots] = useState<Shot[]>([]);
  const [flash, setFlash] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const urls = useRef<string[]>([]);

  const stop = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };
  const start = useCallback(async () => {
    stop();
    setState('starting');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } } });
      if (closed.current) return s.getTracks().forEach((t) => t.stop());
      stream.current = s;
      if (video.current) {
        video.current.srcObject = s;
        await video.current.play().catch(() => {});
      }
      setState('on');
    } catch {
      setState('blocked'); // no camera, not allowed, or shown inside another app that doesn't pass the camera on
    }
  }, []);
  useEffect(() => {
    closed.current = false;
    start();
    // Coming back from another app: the phone may have stopped the camera.
    const back = () => {
      if (document.visibilityState === 'visible' && stream.current && (stream.current.getVideoTracks()[0]?.readyState === 'ended' || video.current?.paused)) start();
    };
    document.addEventListener('visibilitychange', back);
    const scroll = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const made = urls.current;
    return () => {
      closed.current = true;
      document.removeEventListener('visibilitychange', back);
      document.body.style.overflow = scroll;
      stop();
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [start]);

  const keep = (files: File[]) => setShots((now) => {
    const next = [...now];
    for (const file of files) {
      let at = 0;
      while (next.some((s) => s.at === at)) at++;
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      next.push({ file, url, at });
    }
    return next.sort((a, b) => a.at - b.at);
  });

  function snap() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext('2d')!.drawImage(v, 0, 0);
    setFlash((n) => n + 1);
    canvas.toBlob((blob) => blob && keep([new File([blob], `picture-${Date.now()}.jpg`, { type: 'image/jpeg' })]), 'image/jpeg', 0.92);
  }

  const next = want.findIndex((_, i) => !shots.some((s) => s.at === i));
  const full = want.length > 0 && next < 0;
  const close = () => (shots.length ? setLeaving(true) : onClose());
  const picked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length) keep(files);
  };

  return createPortal(
    <div className="camera" data-no-pull role="dialog" aria-modal="true" aria-label="Take pictures">
      <header className="camera-head">
        <button type="button" className="camera-x" onClick={close} aria-label="Close the camera"><Icon name="x" size={22} /></button>
        <div aria-live="polite">
          <strong>{full ? `All ${want.length} taken` : want.length ? want[next] : shots.length ? pics(shots.length) : 'Take your pictures'}</strong>
          <small>{title ? `${title} · ` : ''}{full ? 'Save them, or tap one to take it again' : want.length > 1 ? `${want.length - want.filter((_, i) => !shots.some((s) => s.at === i)).length} of ${want.length} taken` : 'Take as many as you need, then save'}</small>
        </div>
      </header>
      <div className="camera-view">
        <video ref={video} playsInline muted autoPlay hidden={state === 'blocked'} />
        {flash > 0 && <span key={flash} className="camera-flash" aria-hidden="true" />}
        {state === 'starting' && <div className="spinner" />}
        {state === 'blocked' && (
          <div className="camera-blocked">
            <Icon name="camera" size={34} />
            <strong>The camera didn’t open here</strong>
            <p>Take them with your {/iPad|Tablet/i.test(navigator.userAgent) ? 'tablet' : 'phone'}’s camera instead, one after another. If you’re asked, allow the camera for this app.</p>
            <button type="button" className="btn btn-primary" onClick={() => oneByOne.current?.click()} disabled={full}><Icon name="camera" size={18} /> {shots.length ? 'Take the next picture' : 'Take a picture'}</button>
            <button type="button" className="btn btn-ghost" onClick={start}>Try the camera again</button>
          </div>
        )}
      </div>
      {shots.length > 0 && (
        <ul className="camera-shots" aria-label="Pictures taken">
          {shots.map((s) => (
            <li key={s.url}>
              <button type="button" onClick={() => setShots((now) => now.filter((x) => x !== s))} aria-label={`Remove ${want[s.at] ?? `picture ${s.at + 1}`} and take it again`}>
                <img src={s.url} alt="" />
                <span aria-hidden="true"><Icon name="x" size={14} /></span>
              </button>
              {want[s.at] && <small>{want[s.at]}</small>}
            </li>
          ))}
        </ul>
      )}
      <footer className="camera-foot">
        {leaving ? (
          <div className="camera-leave" role="alertdialog" aria-label="Close without saving?">
            <strong>Close without saving {pics(shots.length)}?</strong>
            <button type="button" className="btn btn-ghost" onClick={onClose}>Don’t save</button>
            <button type="button" className="btn btn-primary" onClick={() => setLeaving(false)}>Keep going</button>
          </div>
        ) : (
          <>
            <button type="button" className="camera-side" onClick={() => library.current?.click()}><Icon name="file" size={20} /> From photos</button>
            <button type="button" className="camera-snap" onClick={snap} disabled={state !== 'on' || full} aria-label={want.length > 1 && !full ? `Take picture: ${want[next]}` : 'Take picture'} />
            <button type="button" className="camera-side camera-save" onClick={() => { onDone(shots.map((s) => s.file), shots.map((s) => s.at)); onClose(); }} disabled={!shots.length}><Icon name="done" size={20} /> Save{shots.length ? ` ${shots.length}` : ''}</button>
          </>
        )}
      </footer>
      <input ref={oneByOne} type="file" accept="image/*" capture="environment" hidden onChange={picked} />
      <input ref={library} type="file" accept="image/*" multiple hidden onChange={picked} />
    </div>,
    document.body,
  );
}
