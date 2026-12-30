import { useLayoutEffect, useRef, type TextareaHTMLAttributes } from 'react';

/** A text box that is always as tall as what's in it, so nothing you're writing or changing is cut off. `rows` is its smallest height. */
export default function GrowArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = () => {
    const el = ref.current;
    if (!el || !el.offsetWidth) return;
    // Hold the space around it while measuring, so the page doesn't jump as you type.
    const box = el.parentElement;
    const held = box?.style.minHeight ?? '';
    if (box) box.style.minHeight = `${box.offsetHeight}px`;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
    if (box) box.style.minHeight = held;
  };
  useLayoutEffect(fit, [props.value]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Turning the tablet or opening a fold changes how the words wrap; so does the app's font arriving.
    let width = 0;
    const watch = new ResizeObserver(() => {
      if (el.offsetWidth === width) return;
      width = el.offsetWidth;
      fit();
    });
    watch.observe(el);
    document.fonts?.ready.then(fit);
    return () => watch.disconnect();
  }, []);
  return <textarea {...props} ref={ref} className={`grow-area ${props.className ?? ''}`} />;
}
