import { useEffect, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useAuth, type AppLanguage } from "./AuthContext";

const LANGUAGES: Array<{ code: AppLanguage; label: string; native: string }> = [
  { code: "en", label: "English", native: "EN" },
  { code: "ms", label: "Malay", native: "BM" },
  { code: "zh", label: "Chinese", native: "中文" },
];

/**
 * iot-web2-inspired documentary scroll story + persistent floating Judge Pass
 * leading into the full Command Entry Card at the finale.
 */
export default function LoginPage() {
  const { login, loginAsJudge } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showOperatorForm, setShowOperatorForm] = useState(false);
  const [language, setLanguage] = useState<AppLanguage>("en");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hasScrolled, setHasScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      if (window.scrollY > 40) setHasScrolled(true);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  async function enterJudgeDemo() {
    if (busy) return;
    setBusy(true);
    setError("");
    const res = await loginAsJudge(language);
    if (!res.ok) setError(res.error ?? "Failed to launch demo");
    setBusy(false);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !username || !password) return;
    setBusy(true);
    setError("");
    const res = await login(username, password, language);
    if (!res.ok) setError(res.error ?? "Sign-in failed");
    setBusy(false);
  }

  return (
    <div className="login-scroll-root">
      {/* Fixed atmospheric backdrop */}
      <div className="login-backdrop" aria-hidden="true">
        <img src="/media/story/d1.jpg" alt="" className="login-backdrop-img" />
        <div className="login-backdrop-scrim" />
      </div>

      {/* Persistent Floating Top Bar: always lets judges jump straight in */}
      <header className="story-topbar">
        <div className="story-brand">
          <img src="/media/capriguard-logo.jpg" alt="" />
          <span>CapriGuard</span>
          <span className="topbar-ilmu">ILMUcode</span>
        </div>
        <div className="story-topbar-right">
          <div className="topbar-langs" role="group" aria-label="Language">
            {LANGUAGES.map((l) => (
              <button
                key={l.code}
                type="button"
                className={language === l.code ? "active" : ""}
                onClick={() => setLanguage(l.code)}
              >
                {l.native}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="act primary topbar-judge-btn"
            onClick={enterJudgeDemo}
            disabled={busy}
          >
            <span className="material-symbols-rounded" aria-hidden="true">rocket_launch</span>
            {busy ? "Launching…" : "Launch 3D Demo"}
          </button>
        </div>
      </header>

      {/* BEAT 1: Hero */}
      <section className="story-hero story-hero-centered">
        <motion.div
          className="hero-center-stack"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="login-ilmu-badge hero-badge">
            <span className="pulse-dot" aria-hidden="true" />
            Built with ILMUcode · Vision v1.3 + GLM-5.3-Flash
          </div>
          <h1 className="hero-mega-title hero-mega-xl">
            Every herd is<br />a blind spot.
          </h1>
          <p className="hero-mega-sub hero-sub-center">
            CapriGuard sees it. A physical <strong>Smart Trough</strong> (RFID + thermal + camera)
            fused with a live <strong>3D Digital Twin</strong> &amp; <strong>ILMU AI</strong>, piloted on
            <strong> 300+ goats in Jitra, Kedah</strong>.
          </p>
          <div className="hero-cta-row">
            <button
              type="button"
              className="act primary hero-main-cta"
              onClick={enterJudgeDemo}
              disabled={busy}
            >
              <span className="material-symbols-rounded" aria-hidden="true">rocket_launch</span>
              {busy ? "Initializing 3D Twin…" : "Launch Live 3D Command (Judge Pass)"}
            </button>
            <button
              type="button"
              className="hero-ghost-btn"
              onClick={() => document.getElementById("story-beat-2")?.scrollIntoView({ behavior: "smooth" })}
            >
              Read the 30s Story ↓
            </button>
          </div>
        </motion.div>

        {/* Idle Finger Scroll Cue */}
        <AnimatePresence>
          {!hasScrolled && (
            <motion.button
              type="button"
              className="finger-scroll-cue"
              onClick={() => document.getElementById("story-beat-2")?.scrollIntoView({ behavior: "smooth" })}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.35 }}
              aria-label="Scroll down to read the CapriGuard field story"
            >
              <span className="finger-icon-bob" aria-hidden="true">
                <span className="material-symbols-rounded">touch_app</span>
              </span>
              <span className="finger-text">Scroll for the Jitra Pilot Story</span>
              <span className="material-symbols-rounded arrow-bob" aria-hidden="true">keyboard_double_arrow_down</span>
            </motion.button>
          )}
        </AnimatePresence>
      </section>

      {/* BEAT 2 & 3 & 4: Documentary Scroll Story */}
      <section id="story-beat-2" className="story-chapters">
        <motion.article
          className="story-chapter-card"
          initial={{ opacity: 0, y: 40 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="chapter-media-grid">
            <img src="/media/story/a1.jpg" alt="Goats at the feeding zone" loading="lazy" />
            <img src="/media/story/a2.jpg" alt="Herd RFID ear tag check" loading="lazy" />
            <span className="chapter-stamp">TAG LOST · 12H</span>
          </div>
          <div className="chapter-copy">
            <span className="chapter-eyebrow">01 · SILENT LOSS: THEFT &amp; MIA</span>
            <h3>One is leaving.</h3>
            <p>
              No RFID tag at the trough. After <strong>8 hours</strong> the goat is flagged overdue;
              at <strong>12 hours</strong> the MIA engine raises a missing alert and isolates its marker outside the 3D fence.
            </p>
          </div>
        </motion.article>

        <motion.article
          className="story-chapter-card reverse"
          initial={{ opacity: 0, y: 40 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="chapter-media-grid">
            <img src="/media/story/b1.jpg" alt="Sick goat screening at Jitra farm" loading="lazy" />
            <img src="/media/story/c1.jpg" alt="Thermal and camera check on goat" loading="lazy" />
            <img src="/media/goat-sick.png" alt="" className="chapter-sticker" loading="lazy" />
            <span className="chapter-stamp warn">40.4°C · FEVER</span>
          </div>
          <div className="chapter-copy">
            <span className="chapter-eyebrow">02 · SILENT LOSS: FEVER &amp; ANAEMIA</span>
            <h3>One is burning.</h3>
            <p>
              An infrared thermal sensor flags temperatures above <strong>40.0°C</strong> while{" "}
              <strong>ILMU Vision (ilmu-vision-v1.3)</strong> screens eyelid pallor (FAMACHA worms) and muzzle lesions (Orf)—before
              the herd crashes.
            </p>
          </div>
        </motion.article>

        {/* Real Photo Strip */}
        <motion.div
          className="story-photo-strip"
          initial={{ opacity: 0, scale: 0.96 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.5 }}
        >
          <img src="/media/story/a3.jpg" alt="Jitra pilot farm" loading="lazy" />
          <img src="/media/story/b2.jpg" alt="Jamnapari and Blackberry goats" loading="lazy" />
          <img src="/media/story/c2.jpg" alt="Field monitoring" loading="lazy" />
          <img src="/media/story/d2.jpg" alt="Goat herd in Kedah" loading="lazy" />
        </motion.div>

        {/* BEAT 4: Finale Command Deck */}
        <motion.article
          id="story-finale"
          className="story-finale-deck"
          initial={{ opacity: 0, y: 36 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.55 }}
        >
          <div className="finale-copy">
            <span className="chapter-eyebrow ok">03 · JITRA, KEDAH · IT IS REAL</span>
            <h3>90.7% of mutton is imported.</h3>
            <p>
              Built for real Malaysian smallholders (<strong>300+ Jamnapari &amp; Blackberry goats</strong>), powered by{" "}
              <strong>ilmu-glm-5.3-flash</strong> in English, Bahasa Melayu, and Chinese—plus a PDPA-safe 30-goat Field Check-in.
            </p>
            <div className="hero-stat-pills">
              <span><strong>90.7%</strong> MY mutton imported</span>
              <span><strong>38.5–39.7°C</strong> norm</span>
              <span><strong>30-Goat</strong> live twin</span>
            </div>
          </div>

          <div className="login-card login-card-glass">
            <div className="login-header-row">
              <div className="login-logo" aria-hidden="true">
                <img src="/media/capriguard-logo.jpg" alt="" />
              </div>
              <div>
                <h2 style={{ margin: 0, fontSize: 22 }}>Enter CapriGuard</h2>
                <p className="login-sub">Spatial Livestock Intelligence</p>
              </div>
            </div>

            {error && <p className="login-error" role="alert">{error}</p>}

            <button
              type="button"
              className="act primary login-judge-cta"
              onClick={enterJudgeDemo}
              disabled={busy}
            >
              <span className="material-symbols-rounded" aria-hidden="true">rocket_launch</span>
              {busy ? "Initializing 3D Twin…" : "Launch Live 3D Command (Judge Pass)"}
            </button>
            <p className="login-judge-hint">
              Instant access to 30-goat 3D Digital Twin, Hardware Simulator &amp; ILMU AI
            </p>

            <div className="login-divider">
              <button
                type="button"
                className="login-toggle-op"
                onClick={() => setShowOperatorForm((s) => !s)}
              >
                {showOperatorForm ? "Hide Operator Sign-in" : "Farm Operator Sign-in"}
                <span className="material-symbols-rounded" aria-hidden="true">
                  {showOperatorForm ? "expand_less" : "expand_more"}
                </span>
              </button>
            </div>

            {showOperatorForm && (
              <form onSubmit={submit} aria-label="CapriGuard operator sign-in" className="login-op-form">
                <label className="login-label">
                  Username
                  <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
                </label>
                <label className="login-label">
                  Password
                  <div className="login-pw">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      required
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      <span className="material-symbols-rounded" aria-hidden="true">
                        {showPassword ? "visibility_off" : "visibility"}
                      </span>
                    </button>
                  </div>
                </label>
                <button className="act login-submit" type="submit" disabled={busy}>
                  {busy ? "Signing in…" : "Sign in as Operator"}
                </button>
              </form>
            )}
          </div>
        </motion.article>
      </section>
    </div>
  );
}
