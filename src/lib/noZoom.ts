/*
 * The app always sits at its normal size, like an app from the App Store. A phone keeps a zoom even after a reload, so one
 * accidental pinch made it "open zoomed in" every time after that.
 * Three locks, because no single one works everywhere: the viewport tag in index.html (Android, and saved to the Home
 * Screen), touch-action in styles.css, and these listeners (Safari on iPhone and iPad ignores the viewport tag's limit).
 * If the page is zoomed anyway, the locks open until it's back to normal: a phone must never be stuck zoomed in.
 */
const zoomed = () => (window.visualViewport?.scale ?? 1) > 1.01;

function check() {
  const root = document.documentElement;
  if (!zoomed()) return root.removeAttribute('data-zoomed');
  if (root.hasAttribute('data-zoomed')) return;
  root.setAttribute('data-zoomed', '');
  // Writing the viewport tag again makes the phone go back to its normal size.
  const tag = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!tag) return;
  const normal = tag.content;
  tag.content = `${normal}, minimum-scale=1`;
  setTimeout(() => { tag.content = normal; }, 50);
}

export function lockZoom() {
  const stop = (e: Event) => { if (!zoomed() && e.cancelable) e.preventDefault(); };
  for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, stop, { passive: false });
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) stop(e); }, { passive: false });
  window.visualViewport?.addEventListener('resize', check);
  window.addEventListener('pageshow', check);
  check();
}
