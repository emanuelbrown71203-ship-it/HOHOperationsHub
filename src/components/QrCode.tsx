import { useMemo } from 'react';
import qrcode from 'qrcode-generator';

const make = (text: string) => {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr;
};

/** A QR code drawn right here: the link opens the app without a sign-in, so it never goes to a QR service. */
export default function QrCode({ text, label }: { text: string; label: string }) {
  const { d, size } = useMemo(() => {
    const qr = make(text);
    const n = qr.getModuleCount();
    let path = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) path += `M${x + 3} ${y + 3}h1v1h-1z`;
    return { d: path, size: n + 6 };
  }, [text]);
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}

/** The same code as a picture, to put on a printout made somewhere else. */
export function qrPicture(text: string): Promise<Blob | null> {
  const qr = make(text);
  const n = qr.getModuleCount();
  const dot = 16;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = (n + 8) * dot;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#fff';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) c.fillRect((x + 4) * dot, (y + 4) * dot, dot, dot);
  return new Promise((done) => canvas.toBlob(done, 'image/png'));
}
