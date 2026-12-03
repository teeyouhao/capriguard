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
 * sits beside it without overlapping the target or falling behind the dim.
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
    placement: "bottom",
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
    placement: "bottom",
  },
];

interface Rect { x: number; y: number; w: number; h: number }

/** Measure an element (viewport coords). */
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

  useLayoutEffect(() => {
    let alive = true;
    const track = () => {
      if (!alive) return;
      setTarget((prev) => {
        const next = measureSelector(s?.selector ?? "");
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

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isFullCanvas = Boolean(target && target.w > vw * 0.85 && target.h > vh * 0.85);

  // For full-canvas step, focus on a neat central farm spotlight instead of the entire viewport.
  const spotlightRect: Rect | null = !target
    ? null
    : isFullCanvas
      ? { x: vw * 0.28, y: vh * 0.24, w: vw * 0.44, h: vh * 0.44 }
      : target;

  // Finger anchor: point at the lower-center of the target (or center of central farm spotlight)
  // so the fingertip points at the control without obscuring its label.
  const pt = spotlightRect
    ? {
        x: spotlightRect.x + spotlightRect.w / 2,
        y: isFullCanvas
          ? spotlightRect.y + spotlightRect.h / 2
          : Math.min(vh - 28, spotlightRect.y + spotlightRect.h * 0.78),
      }
    : { x: vw / 2, y: vh / 2 };

  // Card placement: collision-aware so it never overlaps the target or clips off-screen.
  const cardW = Math.min(370, vw - 32);
  const estCardH = 215;
  const pad = 20;
  let cx = (vw - cardW) / 2;
  let cy = (vh - estCardH) / 2;

  if (spotlightRect && !isFullCanvas) {
    let place = s.placement ?? "bottom";
    if (place === "top" && spotlightRect.y - estCardH - pad < 16) place = "bottom";
    if (place === "bottom" && spotlightRect.y + spotlightRect.h + pad + estCardH > vh - 16) place = "top";
    if (place === "left" && spotlightRect.x - cardW - pad < 16) place = "bottom";
    if (place === "right" && spotlightRect.x + spotlightRect.w + pad + cardW > vw - 16) place = "bottom";

    if (place === "left") {
      cx = Math.max(16, spotlightRect.x - cardW - pad);
      cy = Math.min(vh - estCardH - 16, Math.max(16, spotlightRect.y));
    } else if (place === "right") {
      cx = Math.min(vw - cardW - 16, spotlightRect.x + spotlightRect.w + pad);
      cy = Math.min(vh - estCardH - 16, Math.max(16, spotlightRect.y));
    } else if (place === "top") {
      cx = Math.min(vw - cardW - 16, Math.max(16, pt.x - cardW / 2));
      cy = Math.max(16, spotlightRect.y - estCardH - pad);
    } else {
      cx = Math.min(vw - cardW - 16, Math.max(16, pt.x - cardW / 2));
      cy = Math.min(vh - estCardH - 16, spotlightRect.y + spotlightRect.h + pad);
    }
  } else if (isFullCanvas) {
    cx = (vw - cardW) / 2;
    cy = Math.max(16, vh - estCardH - 110);
  }

  return (
    <div className="tutorial-overlay live" role="dialog" aria-modal="false" aria-label="How to use CapriGuard">
      {spotlightRect && (
        <div
          className="tutorial-spotlight"
          style={{
            left: `${spotlightRect.x - 8}px`,
            top: `${spotlightRect.y - 8}px`,
            width: `${spotlightRect.w + 16}px`,
            height: `${spotlightRect.h + 16}px`,
          }}
          aria-hidden="true"
        />
      )}

      {/* Guiding finger — pointer-events: none so clicks pass straight through to the highlighted UI */}
      <span
        className="material-symbols-rounded tutorial-finger"
        style={{ left: `${pt.x}px`, top: `${pt.y}px`, position: "fixed" }}
        aria-hidden="true"
      >touch_app</span>

      {/* Caption card — sits above spotlight dim (z-index: 503) */}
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
