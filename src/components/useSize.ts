import { useCallback, useEffect, useRef, useState } from 'react';

/** Measures an element (content box) and keeps the size current. Works with a callback ref, so it survives remounts. */
export function useSize<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const last = useRef({ w: 0, h: 0 });
  useEffect(() => {
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      // Skip no-op updates (ResizeObserver fires on every layout pass during animations).
      if (w === last.current.w && h === last.current.h) return;
      last.current = { w, h };
      setSize({ w, h });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  const ref = useCallback((node: T | null) => setEl(node), []);
  return [ref, size] as const;
}
