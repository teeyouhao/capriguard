import { useState, type FormEvent } from "react";
import { useAuth, type AppLanguage } from "./AuthContext";

const LANGUAGES: Array<{ code: AppLanguage; label: string; native: string }> = [
  { code: "en", label: "English", native: "English" },
  { code: "zh", label: "Chinese", native: "中文" },
  { code: "ms", label: "Malay", native: "Bahasa Melayu" },
];

/** Accessible login screen. The 3D farm is NOT loaded before auth succeeds. */
export default function LoginPage() {
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [language, setLanguage] = useState<AppLanguage>("en"); // English by default
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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
    <div className="login-page">
      <form className="login-card" onSubmit={submit} aria-label="CapriGuard sign-in">
        <div className="login-logo" aria-hidden="true">
          <img src="/logo.jpg" alt="" />
        </div>
        <h1>CapriGuard</h1>
        <p className="login-sub">IoT goat-monitoring operations centre. Sign in to access the farm dashboard.</p>

        {error && <p className="login-error" role="alert">{error}</p>}

        {/* First-time language choice; saved to the account on sign-in. */}
        <fieldset className="login-language">
          <legend>Choose your language</legend>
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

        <label className="login-label">
          Username
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            required
            autoFocus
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
            ><span className="material-symbols-rounded" aria-hidden="true">{showPassword ? "visibility_off" : "visibility"}</span></button>
          </div>
        </label>

        <button className="act primary login-submit" type="submit" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>

        {/* Demo helper: fills the seeded demo account credentials. */}
        <button
          type="button"
          className="login-demo-fill"
          onClick={() => { setUsername("demo_owner"); setPassword("demo12345"); }}
          title="Fill the demo account: demo_owner / demo12345"
        >
          <span className="material-symbols-rounded" aria-hidden="true">bolt</span>
          Use test account
        </button>
        <p className="login-demo-hint">demo_owner · demo12345</p>
      </form>
    </div>
  );
}
