import { useEffect, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useAuth, type AppLanguage } from "./AuthContext";

const LANGUAGES: Array<{ code: AppLanguage; label: string; native: string }> = [
  { code: "en", label: "English", native: "English" },
  { code: "ms", label: "Malay", native: "Bahasa Melayu" },
  { code: "zh", label: "Chinese", native: "中文" },
];

/**
 * Documentary-style scrollable story & command entry over the real Jitra, Kedah
 * pilot farm. Offers 1-Click Judge Pass immediately at the top, an idle finger
 * scroll cue if the visitor hasn't scrolled, and 3 bold visual story chapters.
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

  function scrollToStory() {
    document.getElementById("story-chapter-1")?.scrollIntoView({ behavior: "smooth" });
  }

  return (
    <div className="login-scroll-root">
      {/* Fixed atmospheric backdrop */}
      <div className="login-backdrop" aria-hidden="true">
        <img src="/media/jitra-farm.jpg" alt="" className="login-backdrop-img" />
        <div className="login-backdrop-scrim" />
      </div>

      {/* SECTION 1: Hero + 1-Click Judge Pass */}
      <section className="story-hero">
        <div className="login-stage-grid">
          <motion.div
            className="hero-headline-block"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="login-ilmu-badge hero-badge">
              <span className="pulse-dot" aria-hidden="true" />
              Built with ILMUcode · Vision v1.3 + GLM-5.3-Flash
            </div>
            <h1 className="hero-mega-title">
              Every herd is<br />a blind spot.
            </h1>
            <p className="hero-mega-sub">
              CapriGuard sees it. A physical <strong>Smart Trough</strong> (RFID + thermal + camera)
              fused with a live <strong>3D Digital Twin</strong> &amp; <strong>ILMU AI</strong>, piloted on
              <strong> 300+ goats in Jitra, Kedah</strong>.
            </p>
            <div className="hero-stat-pills">
              <span><strong>90.7%</strong> MY mutton imported</span>
              <span><strong>38.5–39.7°C</strong> norm · &gt;40°C alert</span>
              <span><strong>30-Goat</strong> live twin</span>
            </div>
          </motion.div>

          {/* Command Entry Card */}
          <motion.div
            className="login-card login-card-glass"
            initial={{ opacity: 0, y: 22, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="login-header-row">
              <div className="login-logo" aria-hidden="true">
                <img src="/media/capriguard-logo.jpg" alt="" />
              </div>
              <div>
                <h2 style={{ margin: 0, fontSize: 22 }}>CapriGuard</h2>
                <p className="login-sub">Spatial Livestock Intelligence</p>
              </div>
            </div>

            {error && <p className="login-error" role="alert">{error}</p>}

            <fieldset className="login-language">
              <legend>Command Language / Bahasa</legend>
              <div className="login-language-options">
                {LANGUAGES.map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    className={`lang-chip ${language === l.code ? "active" : ""}`}
                    onClick={() => setLanguage(l.code)}
                    aria-pressed={language === l.code}
                  >
                    <span className="material-symbols-rounded" aria-hidden="true">translate</span>
                    <span className="lang-name">{l.native}</span>
                  </button>
                ))}
              </div>
            </fieldset>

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
          </motion.div>
        </div>

        {/* Idle Finger Scroll Cue */}
        <AnimatePresence>
          {!hasScrolled && (
            <motion.button
              type="button"
              className="finger-scroll-cue"
              onClick={scrollToStory}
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

      {/* SECTION 2: Documentary Scroll Chapters */}
      <section id="story-chapter-1" className="story-chapters">
        <motion.article
          className="story-chapter-card"
          initial={{ opacity: 0, y: 36 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="chapter-media">
            <img src="/media/pilot-barn-1.jpg" alt="Smart feeding trough at Jitra pilot barn" loading="lazy" />
            <span className="chapter-tag">01 · SILENT LOSS: THEFT &amp; MIA</span>
          </div>
          <div className="chapter-copy">
            <h3>One is leaving.</h3>
            <p>
              No RFID tag at the feeding trough. After <strong>8 hours</strong> the goat is flagged overdue;
              at <strong>12 hours</strong> the MIA engine raises a missing alert and isolates its marker outside the 3D fence.
            </p>
          </div>
        </motion.article>

        <motion.article
          className="story-chapter-card reverse"
          initial={{ opacity: 0, y: 36 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="chapter-media chapter-media-split">
            <img src="/media/pilot-barn-2.jpg" alt="Herd thermal and vision monitoring" loading="lazy" />
            <img src="/media/goat-sick.png" alt="CapriGuard sick goat screening indicator" className="chapter-sticker" loading="lazy" />
            <span className="chapter-tag warn">02 · SILENT LOSS: FEVER &amp; ANAEMIA</span>
          </div>
          <div className="chapter-copy">
            <h3>One is burning.</h3>
            <p>
              An infrared thermal sensor flags temperatures above <strong>40.0°C</strong> while{" "}
              <strong>ILMU Vision (ilmu-vision-v1.3)</strong> screens eyelid pallor (FAMACHA worms) and muzzle lesions (Orf)—before
              the herd crashes.
            </p>
          </div>
        </motion.article>

        <motion.article
          className="story-chapter-card"
          initial={{ opacity: 0, y: 36 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="chapter-media">
            <img src="/media/jitra-farm.jpg" alt="Jitra Kedah 300+ goat breeding farm" loading="lazy" />
            <span className="chapter-tag ok">03 · JITRA, KEDAH · IT IS REAL</span>
          </div>
          <div className="chapter-copy">
            <h3>90.7% of mutton is imported.</h3>
            <p>
              Built for real Malaysian smallholders (<strong>300+ Jamnapari &amp; Blackberry goats</strong>), powered by{" "}
              <strong>ilmu-glm-5.3-flash</strong> in English, Bahasa Melayu, and Chinese—plus a PDPA-safe 30-goat Field Check-in.
            </p>
            <button type="button" className="act primary chapter-cta" onClick={enterJudgeDemo} disabled={busy}>
              <span className="material-symbols-rounded" aria-hidden="true">rocket_launch</span>
              Enter Live 3D Farm Twin
            </button>
          </div>
        </motion.article>
      </section>
    </div>
  );
}
