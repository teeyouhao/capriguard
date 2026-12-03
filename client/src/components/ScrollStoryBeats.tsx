import { useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";

/**
 * Scroll-scrubbed documentary simulation beats inspired by iot-web2:
 *  - Beat 1: Simulates theft / MIA (goat drifts outside the fence, counter 30 -> 29).
 *  - Beat 2: Simulates disease screening on real Blackberry goat photo (d2.jpg),
 *            sweeping a thermal/vision scanner and circling the sick ear at (52%, 72%).
 */
export function ScrollStoryBeats() {
  const theftRef = useRef<HTMLDivElement>(null);
  const diseaseRef = useRef<HTMLDivElement>(null);

  const { scrollYProgress: theftProgress } = useScroll({
    target: theftRef,
    offset: ["start end", "end start"],
  });
  const goatDriftX = useTransform(theftProgress, [0.2, 0.65], [0, 118]);
  const goatDriftY = useTransform(theftProgress, [0.2, 0.65], [0, -34]);
  const alertOpacity = useTransform(theftProgress, [0.42, 0.58], [0, 1]);

  const { scrollYProgress: diseaseProgress } = useScroll({
    target: diseaseRef,
    offset: ["start end", "end start"],
  });
  const scanTop = useTransform(diseaseProgress, [0.15, 0.7], ["8%", "86%"]);
  const circleScale = useTransform(diseaseProgress, [0.3, 0.55], [1.9, 1]);
  const circleOpacity = useTransform(diseaseProgress, [0.25, 0.45], [0, 1]);

  return (
    <>
      {/* BEAT 1: Scroll-scrubbed Theft / MIA Simulation */}
      <motion.article
        ref={theftRef}
        className="story-chapter-card"
        initial={{ opacity: 0, y: 40 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
      >
        <div className="chapter-sim-box">
          <div className="chapter-media-grid">
            <img src="/media/story/a1.jpg" alt="Goats at the feeding zone" loading="lazy" />
            <img src="/media/story/a2.jpg" alt="Herd RFID ear tag check" loading="lazy" />
          </div>

          {/* Live Scroll-Scrubbed Fence Breach Radar */}
          <div className="sim-radar" aria-label="Scroll-driven theft simulation">
            <div className="sim-radar-head">
              <span>PASTURE FENCE · TROUGH-01</span>
              <motion.span className="sim-badge-mia" style={{ opacity: alertOpacity }}>
                TAG LOST · 12H MIA
              </motion.span>
            </div>
            <svg viewBox="0 0 320 120" className="sim-radar-svg">
              {/* Glowing Fence Perimeter */}
              <rect
                x="14"
                y="16"
                width="180"
                height="88"
                rx="12"
                fill="rgba(34,197,94,0.08)"
                stroke="#4ade80"
                strokeWidth="2"
                strokeDasharray="6 4"
              />
              <text x="26" y="34" fill="#86efac" fontSize="10" fontWeight="700">
                SAFE ZONE (29)
              </text>
              {/* Healthy dots */}
              <circle cx="55" cy="64" r="5" fill="#4ade80" />
              <circle cx="82" cy="78" r="5" fill="#4ade80" />
              <circle cx="110" cy="54" r="5" fill="#4ade80" />
              <circle cx="145" cy="76" r="5" fill="#4ade80" />

              {/* Drifting Goat G014 */}
              <motion.g style={{ x: goatDriftX, y: goatDriftY }}>
                <circle cx="152" cy="64" r="16" fill="none" stroke="#ef4444" strokeWidth="1.5" strokeDasharray="4 3" />
                <circle cx="152" cy="64" r="6" fill="#ef4444" />
                <text x="152" y="92" textAnchor="middle" fill="#fca5a5" fontSize="10" fontWeight="800">
                  G014
                </text>
              </motion.g>
            </svg>
          </div>
        </div>

        <div className="chapter-copy">
          <span className="chapter-eyebrow">01 · SILENT LOSS: THEFT &amp; MIA</span>
          <h3>One is leaving.</h3>
          <p>
            Scroll to watch <strong>G014</strong> cross the perimeter without an RFID scan at the trough.
            After <strong>8 hours</strong> it is flagged overdue; at <strong>12 hours</strong> the MIA engine
            triggers an alert and isolates its marker outside the 3D fence.
          </p>
        </div>
      </motion.article>

      {/* BEAT 2: Scroll-scrubbed Disease Simulation + D 2.JPG Sick Ear Circled Out */}
      <motion.article
        ref={diseaseRef}
        className="story-chapter-card reverse"
        initial={{ opacity: 0, y: 40 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
      >
        <div className="chapter-sim-box">
          <div className="disease-focus-stage">
            <img
              src="/media/story/d2.jpg"
              alt="Blackberry goat with sick swollen ear"
              className="disease-main-photo"
              loading="lazy"
            />
            {/* Scroll-driven thermal/vision sweep line */}
            <motion.div className="vision-sweep-line" style={{ top: scanTop }} aria-hidden="true" />

            {/* Exact targeting circle on Blackberry goat's sick ear (52%, 72%) */}
            <motion.div
              className="ear-target-reticle"
              style={{
                left: "52%",
                top: "72%",
                scale: circleScale,
                opacity: circleOpacity,
              }}
            >
              <span className="reticle-ring" />
              <span className="reticle-tag">SICK EAR LESION · ILMU VISION</span>
            </motion.div>

            <span className="chapter-stamp warn">40.4°C · FEVER</span>
          </div>

          <div className="disease-sub-row">
            <img src="/media/story/b1.jpg" alt="Resting and lying goats in pen" loading="lazy" />
            <div className="disease-telemetry-card">
              <strong>Thermal + Camera Triage</strong>
              <span>Lying / lethargic posture + ear swelling flagged before herd spread.</span>
            </div>
          </div>
        </div>

        <div className="chapter-copy">
          <span className="chapter-eyebrow">02 · SILENT LOSS: FEVER &amp; LESIONS</span>
          <h3>One is burning.</h3>
          <p>
            Scroll to scan the Blackberry goat: infrared thermometry catches <strong>&gt;40.0°C</strong> fever
            while <strong>ILMU Vision (ilmu-vision-v1.3)</strong> circles ear lesions, pale FAMACHA eyelids,
            and lying/lethargic goats—before the herd crashes.
          </p>
        </div>
      </motion.article>
    </>
  );
}
