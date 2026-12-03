import { useRef, useState } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { playGoatSound } from "../three/goatSounds";

/**
 * iot-web2-inspired interactive & scroll-scrubbed documentary beats:
 *  - Beat 1: Theft / MIA radar (scroll-scrubbed goat G014 drifting past fence) + "MIA!" boom stamp
 *  - Beat 2: Disease simulation on D 2.JPG (sick Blackberry ear circled at 52%, 72%) + thermal sweep
 *  - Beat 3: Interactive Temperature & Bio-Acoustic Triage ("She runs hot. She calls.")
 *  - Beat 4: "Flip One" problem-to-solution interactive cards
 */
export function ScrollStoryBeats() {
  const theftRef = useRef<HTMLDivElement>(null);
  const diseaseRef = useRef<HTMLDivElement>(null);
  const [simTemp, setSimTemp] = useState(39.2);
  const [flipped, setFlipped] = useState<Record<number, boolean>>({});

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

  const tempStatus =
    simTemp >= 40.0 ? { label: "FEVER ALERT · Isolate!", tone: "critical", mood: "critical" as const } :
    simTemp >= 39.8 ? { label: "Elevated · Watch her.", tone: "warning", mood: "sick" as const } :
    { label: "Grazing normally.", tone: "healthy", mood: "healthy" as const };

  const flipItems = [
    {
      id: 0,
      title: "Theft & Missing",
      before: "Found out days after a goat vanished.",
      after: "12h MIA RFID perimeter alert + 3D marker.",
    },
    {
      id: 1,
      title: "Fever & Pneumonia",
      before: "Guessed temperature by touching ears.",
      after: ">40.0°C thermal sensor trigger at Trough-01.",
    },
    {
      id: 2,
      title: "Anaemia & Orf",
      before: "Caught pale eyelids when herd crashed.",
      after: "ilmu-vision-v1.3 screens eyes & lips daily.",
    },
  ];

  return (
    <>
      {/* BEAT 1: Scroll-scrubbed Theft / MIA Simulation */}
      <motion.article
        ref={theftRef}
        className="story-chapter-card has-boom"
        initial={{ opacity: 0, y: 40 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
      >
        <span className="story-boom" aria-hidden="true">MIA!</span>
        <div className="chapter-sim-box">
          <div className="chapter-media-grid">
            <img src="/media/story/a1.jpg" alt="Goats at the feeding zone" loading="lazy" />
            <img src="/media/story/a2.jpg" alt="Herd RFID ear tag check" loading="lazy" />
          </div>

          <div className="sim-radar" aria-label="Scroll-driven theft simulation">
            <div className="sim-radar-head">
              <span>PASTURE FENCE · TROUGH-01</span>
              <motion.span className="sim-badge-mia" style={{ opacity: alertOpacity }}>
                TAG LOST · 12H MIA
              </motion.span>
            </div>
            <svg viewBox="0 0 320 128" className="sim-radar-svg">
              <defs>
                {/* Crisp mini goat silhouette */}
                <g id="mini-goat">
                  <path d="M-8 1 L-8 -3 L-2 -3 L1 -7 L4 -7 L3 -9 L5 -8 L6 -6 L7 -5 L5 -3 L3 -3 L3 2 L2 2 L2 6 L0 6 L0 2 L-5 2 L-5 6 L-7 6 L-7 2 Z" />
                </g>
              </defs>
              <rect
                x="14" y="16" width="180" height="94" rx="12"
                fill="rgba(34,197,94,0.08)" stroke="#4ade80" strokeWidth="2" strokeDasharray="6 4"
              />
              <text x="26" y="34" fill="#86efac" fontSize="10" fontWeight="700">SAFE ZONE (29)</text>
              <use href="#mini-goat" x="52" y="66" fill="#4ade80" />
              <use href="#mini-goat" x="84" y="84" fill="#4ade80" />
              <use href="#mini-goat" x="112" y="56" fill="#4ade80" />
              <use href="#mini-goat" x="140" y="84" fill="#4ade80" />

              {/* Drifting Goat G014 + Thief silhouette grabbing it */}
              <motion.g style={{ x: goatDriftX, y: goatDriftY }}>
                <circle cx="152" cy="66" r="20" fill="none" stroke="#ef4444" strokeWidth="1.5" strokeDasharray="4 3" />
                <use href="#mini-goat" x="150" y="68" fill="#ef4444" transform="scale(1.25)" style={{ transformOrigin: "150px 68px" }} />
                {/* Thief figure grabbing the goat */}
                <motion.g style={{ opacity: alertOpacity }} transform="translate(168, 48)">
                  <circle cx="6" cy="4" r="4" fill="#fca5a5" />
                  <path d="M6 9 L6 21 M6 12 L-8 16 M6 12 L13 17 M6 21 L1 31 M6 21 L11 31" stroke="#fca5a5" strokeWidth="2.4" strokeLinecap="round" fill="none" />
                </motion.g>
                <text x="152" y="99" textAnchor="middle" fill="#fca5a5" fontSize="10" fontWeight="800">G014</text>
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
        className="story-chapter-card reverse has-boom"
        initial={{ opacity: 0, y: 40 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
      >
        <span className="story-boom warn" aria-hidden="true">BAAAAAA</span>
        <div className="chapter-sim-box">
          <div className="disease-focus-stage">
            <img
              src="/media/story/d2.jpg"
              alt="Blackberry goat with sick swollen ear"
              className="disease-main-photo"
              loading="lazy"
            />
            <motion.div className="vision-sweep-line" style={{ top: scanTop }} aria-hidden="true" />
            <motion.div
              className="ear-target-reticle"
              style={{ left: "36%", top: "54%", scale: circleScale, opacity: circleOpacity }}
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

      {/* BEAT 3: Interactive Temperature & Bio-Acoustic Simulator ("She runs hot. She calls.") */}
      <motion.article
        className="story-interactive-temp"
        initial={{ opacity: 0, y: 36 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.25 }}
        transition={{ duration: 0.5 }}
      >
        <div>
          <span className="chapter-eyebrow">INTERACTIVE TRIAGE · DRAG &amp; LISTEN</span>
          <h3>She runs hot. She calls.</h3>
          <p className="temp-sub">
            Slide the thermal sensor reading from normal (38.5°C) to fever (&gt;40.0°C) and hear the real farm call.
          </p>
        </div>
        <div className="temp-control-box">
          <div className="temp-readout-row">
            <strong className={`temp-big ${tempStatus.tone}`}>{simTemp.toFixed(1)}°C</strong>
            <span className={`temp-chip ${tempStatus.tone}`}>{tempStatus.label}</span>
            <button
              type="button"
              className="icon-btn active"
              onClick={() => playGoatSound(tempStatus.mood)}
              aria-label="Hear the goat sound for this temperature"
              title="Hear real goat audio"
            >
              <span className="material-symbols-rounded">volume_up</span>
            </button>
          </div>
          <input
            type="range"
            min="38.5"
            max="41.0"
            step="0.1"
            value={simTemp}
            onChange={(e) => setSimTemp(parseFloat(e.target.value))}
            className="temp-slider"
            aria-label="Simulate goat temperature"
          />
        </div>
      </motion.article>

      {/* BEAT 4: "Flip One" Problem -> Solution Interactive Cards */}
      <motion.section
        className="story-flip-row"
        initial={{ opacity: 0, y: 30 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.5 }}
        aria-label="Tap to flip problem to solution"
      >
        {flipItems.map((item) => {
          const isFlipped = Boolean(flipped[item.id]);
          return (
            <button
              key={item.id}
              type="button"
              className={`flip-card ${isFlipped ? "flipped" : ""}`}
              onClick={() => setFlipped((prev) => ({ ...prev, [item.id]: !prev[item.id] }))}
            >
              <span className="flip-head">
                <strong>{item.title}</strong>
                <span className="material-symbols-rounded" aria-hidden="true">autorenew</span>
              </span>
              {isFlipped ? (
                <span className="flip-after">{item.after}</span>
              ) : (
                <span className="flip-before">{item.before}</span>
              )}
            </button>
          );
        })}
      </motion.section>
    </>
  );
}
