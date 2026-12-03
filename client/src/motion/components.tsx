import { useEffect, useRef, useState } from "react";
import { motion, useInView } from "framer-motion";
import { motionTokens, prefersReducedMotion } from "./tokens";

/** Rolling counter: animates from old to new value with a one-shot colour flash. */
export function AnimatedNumber({ value, flash = "var(--brand)" }: {
  value: number;
  flash?: string;
}) {
  const [display, setDisplay] = useState(value);
  const [flashing, setFlashing] = useState(false);
  const fromRef = useRef(value);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    if (value === fromRef.current) return;
    const from = fromRef.current;
    const start = performance.now();
    const dur = prefersReducedMotion() ? 0 : 500;
    setFlashing(true);
    setTimeout(() => setFlashing(false), 700);

    const tick = (now: number) => {
      const t = dur === 0 ? 1 : Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(from + (value - from) * eased));
      if (t < 1) rafRef.current = requestAnimationFrame(tick);
      else fromRef.current = value;
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [value]);

  return (
    <span className="n hud-bright" style={flashing ? { color: flash, transition: "color 0.3s", WebkitTextFillColor: flash } : undefined}>
      {display}
    </span>
  );
}

/**
 * One-time scroll reveal inside a panel scroll container.
 * Uses the panel as the intersection root; plays only once per mount.
 */
export function RevealOnce({ children, delay = 0, rootRef }: {
  children: React.ReactNode;
  delay?: number;
  rootRef?: React.RefObject<HTMLElement | null>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = prefersReducedMotion();
  // useInView needs a mount flag; fall back to a manual observer for a custom root.
  const [shown, setShown] = useState(reduced);

  useEffect(() => {
    if (reduced || !ref.current) return;
    const el = ref.current;
    const root = rootRef?.current ?? null;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            setShown(true);
            io.disconnect();
          }
        }
      },
      { root, threshold: 0.05 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [reduced, rootRef]);

  return (
    <motion.div
      ref={ref}
      initial={reduced ? { opacity: 1 } : { opacity: 0, y: 14, scale: 0.992 }}
      animate={shown ? { opacity: 1, y: 0, scale: 1 } : undefined}
      transition={{ duration: motionTokens.normal / 1000, delay, ease: motionTokens.easing.standard }}
    >
      {children}
    </motion.div>
  );
}
