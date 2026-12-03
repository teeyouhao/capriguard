import { useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { useAuth, type AppLanguage } from "./AuthContext";

const LANGUAGES: Array<{ code: AppLanguage; label: string; native: string }> = [
  { code: "en", label: "English", native: "English" },
  { code: "ms", label: "Malay", native: "Bahasa Melayu" },
  { code: "zh", label: "Chinese", native: "中文" },
];

/**
 * Split-screen Glassmorphic Story & Command Entry over the real Jitra, Kedah pilot farm backdrop.
 * Presents the Malaysia food-security story, hardware+software pipeline, and 1-Click Judge Pass
 * before entering the 3D farm.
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
    <div className="login-page login-hero-shell">
      <div className="login-backdrop" aria-hidden="true">
        <img src="/media/jitra-farm.jpg" alt="" className="login-backdrop-img" />
        <div className="login-backdrop-scrim" />
      </div>

      <div className="login-stage-grid">
        {/* Left: Real Malaysia Farm Story + Hardware/Software Pitch */}
        <motion.section
          className="login-story-panel"
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          aria-label="CapriGuard field story"
        >
          <div className="login-ilmu-badge">
            <span className="pulse-dot" aria-hidden="true" />
            Built with ILMUcode · Vision v1.3 + GLM-5.3-Flash
          </div>

          <h2 className="story-headline">
            Protecting Malaysia&apos;s Smallholder Goat Herds Before Loss Strikes
          </h2>
          <p className="story-lead">
            Malaysia imports <strong>90.7% of its mutton</strong> and <strong>82.6% of its beef</strong> (DOSM 2025).
            Piloted for <strong>300+ Jamnapari &amp; Blackberry goats in Jitra, Kedah</strong>, CapriGuard attacks the
            two silent killers farms cannot see: <em>undetected disease</em> and <em>night theft</em>.
          </p>

          <div className="story-gallery">
            <figure>
              <img src="/media/jitra-farm.jpg" alt="Jitra Kedah goat farm" />
              <figcaption>Jitra, Kedah Pilot Farm</figcaption>
            </figure>
            <figure>
              <img src="/media/pilot-barn-1.jpg" alt="Smart trough barn" />
              <figcaption>Smart Trough Station</figcaption>
            </figure>
            <figure>
              <img src="/media/pilot-barn-2.jpg" alt="Herd monitoring" />
              <figcaption>30-Goat Live Twin</figcaption>
            </figure>
          </div>

          <div className="story-hw-steps">
            <div className="story-step">
              <span className="material-symbols-rounded" aria-hidden="true">nfc</span>
              <div>
                <strong>1. Smart Trough Hardware</strong>
                <span>RFID ear tag + thermal sensor (38.5–39.7°C norm, &gt;40°C fever)</span>
              </div>
            </div>
            <div className="story-step">
              <span className="material-symbols-rounded" aria-hidden="true">center_focus_strong</span>
              <div>
                <strong>2. ILMU Vision v1.3</strong>
                <span>Screens eyelid pallor (FAMACHA anaemia) &amp; muzzle lesions (Orf)</span>
              </div>
            </div>
            <div className="story-step">
              <span className="material-symbols-rounded" aria-hidden="true">hub</span>
              <div>
                <strong>3. 3D Twin + GLM-5.3-Flash</strong>
                <span>Real-time WebSocket 3D alerts &amp; EN / BM / ZH AI Supervisor</span>
              </div>
            </div>
          </div>
        </motion.section>

        {/* Right: Glassmorphic Judge & Operator Entry */}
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
              <h1>CapriGuard</h1>
              <p className="login-sub">
                Spatial Livestock Intelligence
              </p>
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
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  required
                />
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
    </div>
  );
}
