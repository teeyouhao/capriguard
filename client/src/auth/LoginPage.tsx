import { useState, type FormEvent } from "react";
import { useAuth } from "./AuthContext";

/** Accessible login screen. The 3D farm is NOT loaded before auth succeeds. */
export default function LoginPage() {
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !username || !password) return;
    setBusy(true);
    setError("");
    const res = await login(username, password);
    if (!res.ok) setError(res.error ?? "Sign-in failed");
    setBusy(false);
  }

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={submit} aria-label="CapriGuard sign-in">
        <div className="login-logo" aria-hidden="true">🐐</div>
        <h1>CapriGuard</h1>
        <p className="login-sub">IoT goat-monitoring operations centre. Sign in to access the farm dashboard.</p>

        {error && <p className="login-error" role="alert">{error}</p>}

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
            >{showPassword ? "🙈" : "👁"}</button>
          </div>
        </label>

        <button className="act primary login-submit" type="submit" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}
