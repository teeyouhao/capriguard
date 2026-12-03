import { useLayoutEffect, useRef, useState } from "react";

interface TutorialStep {
  /** Simple-English caption shown in the tour card. */
  title: string;
  body: string;
  /** CSS selector for the REAL UI element this step points at. */
  selector: string;
  /** Preferred side for the tour card. */
  placement?: "left" | "right" | "top" | "bottom";
}

/**
 * Live guided tour — NO screenshots. Each step measures the REAL element in
 * the running app (by CSS selector), draws a highlight ring + bouncing
 * pointing finger at its actual on-screen position, and the caption card
 * sits beside it. Because it reads live geometry, it always matches the
 * current scene, layout and viewport exactly.
 */
const STEPS: TutorialStep[] = [
  {
    selector: ".kpi-cluster",
    title: "1 · Herd status",
    body: "These numbers update live: Present, Overdue, Missing and Alerts goats. Click any number to jump to the Insights page.",
    placement: "bottom",
  },
  {
    selector: ".clock-widget",
    title: "2 · Real time & weather",
    body: "The clock shows real Kuala Lumpur time (UTC+8) and live Kedah weather. The farm sky, sun and rain follow it.",
    placement: "left",
  },
  {
    selector: ".fab",
    title: "3 · Ask the Supervisor",
    body: "Press this green chat button to talk to the Farm Supervisor. He answers from your farm records in your chosen language.",
    placement: "top",
  },
  {
    selector: ".nav-dock",
    title: "4 · Switch pages",
    body: "Farm (3D view), Vault (goat records) and Insights (alerts and actions). The badge shows open alerts.",
    placement: "top",
  },
  {
    selector: "canvas",
    title: "5 · Explore the farm",
    body: "Drag to orbit, scroll to zoom. Click any goat to fly to its face and see its details. Each pen holds one breed.",
    placement: "top",
  },
];

interface Rect { x: number; y: number; w: number; h: number }

/** Measure an element (viewport coords, clamped to screen). */
function measureSelector(sel: string): Rect | null {
  const el = document.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
}

export function TutorialOverlay({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0);
  const [target, setTarget] = useState<Rect | null>(null);
  const frame = useRef<number>(0);
  const s = STEPS[step];
  const last = step === STEPS.length - 1;

  // Track the live element geometry every frame so the highlight follows
  // layout changes (drawer open, viewport resize, canvas reflow).
  useLayoutEffect(() => {
    let alive = true;
    const track = () => {
      if (!alive) return;
      setTarget((prev) => {
        const next = measureSelector(s?.selector ?? "");
        // Shallow-compare to avoid re-render churn every frame.
        if (prev && next && Math.abs(prev.x - next.x) < 0.5 && Math.abs(prev.y - next.y) < 0.5 &&
            Math.abs(prev.w - next.w) < 0.5 && Math.abs(prev.h - next.h) < 0.5) return prev;
        return next;
      });
      frame.current = requestAnimationFrame(track);
    };
    track();
    return () => { alive = false; cancelAnimationFrame(frame.current); };
  }, [s?.selector]);

  if (!s) return null;

  // Finger anchor point (element center, or screen bottom-center fallback).
  const pt = target
    ? { x: target.x + target.w / 2, y: target.y + target.h / 2 }
    : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  const vw = window.innerWidth, vh = window.innerHeight;

  // Card placement: try the preferred side, fall toward screen centre.
  const cardW = Math.min(360, vw - 32);
  let cx = vw / 2, cy = vh / 2;
  if (target) {
    const pad = 18;
    if (s.placement === "left" || s.placement === "right") {
      cy = Math.min(vh - 130, Math.max(120, pt.y));
      cx = s.placement === "left" ? Math.max(16, target.x - cardW - pad) : Math.min(vw - cardW - 16, target.x + target.w + pad);
    } else {
      cx = Math.min(vw - cardW - 16, Math.max(16, pt.x - cardW / 2));
      cy = s.placement === "top" ? Math.max(16, target.y - 190 - pad) : Math.min(vh - 200, target.y + target.h + pad);
    }
  }

  return (
    <div className="tutorial-overlay live" role="dialog" aria-modal="true" aria-label="How to use CapriGuard">
      {/* Dim everything except the highlighted element: a cut-out shadow
          ring drawn around the live element's true rectangle. */}
      {target && (
        <div
          className="tutorial-spotlight"
          style={{
            left: `${target.x - 10}px`, top: `${target.y - 10}px`,
            width: `${target.w + 20}px`, height: `${target.h + 20}px`,
          }}
          aria-hidden="true"
        />
      )}

      {/* Guiding finger at the live element */}
      <span
        className="material-symbols-rounded tutorial-finger"
        style={{ left: `${pt.x}px`, top: `${pt.y}px`, position: "fixed" }}
        aria-hidden="true"
      >touch_app</span>

      {/* Caption card */}
      <div className="tutorial-card live-card" style={{ left: cx, top: cy, width: cardW }}>
        <div className="tutorial-head">
          <h2>How to use CapriGuard</h2>
          <span className="tutorial-step-count">Step {step + 1} of {STEPS.length}</span>
          <button className="icon-btn" onClick={onClose} aria-label="Close tutorial">
            <span className="material-symbols-rounded" aria-hidden="true">close</span>
          </button>
        </div>
        <div className="tutorial-body">
          <p className="tutorial-caption"><strong>{s.title}</strong> — {s.body}</p>
          {!target && <p className="tutorial-caption" style={{ color: "var(--text-secondary)" }}>(This control is not on screen right now — press Next.)</p>}
        </div>
        <div className="tutorial-foot">
          <div className="tutorial-dots" aria-hidden="true">
            {STEPS.map((_, i) => (
              <span key={i} className={`tutorial-dot ${i === step ? "active" : ""}`} />
            ))}
          </div>
          {step > 0 && (
            <button className="act" onClick={() => setStep((v) => v - 1)} aria-label="Previous step">
              <span className="material-symbols-rounded" aria-hidden="true">arrow_back</span>
            </button>
          )}
          <button className="act primary" onClick={() => (last ? onClose() : setStep((v) => v + 1))}>
            {last ? "Get started" : "Next"}
            {!last && <span className="material-symbols-rounded" aria-hidden="true">arrow_forward</span>}
          </button>
        </div>
      </div>
    </div>
  );
}
