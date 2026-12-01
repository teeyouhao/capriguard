import { useEffect, useRef, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import FarmTab from "./tabs/FarmTab";
import VaultTab from "./tabs/VaultTab";
import InsightsTab from "./tabs/InsightsTab";
import LoginPage from "./auth/LoginPage";
import { FloatingNavigation, type Tab } from "./components/FloatingNavigation";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { apiGet, apiPost, type FarmSummary } from "./api";
import { directionFor, pageVariants, prefersReducedMotion } from "./motion/tokens";

/** Blocks the app (including the 3D farm) until authenticated. */
function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const location = useLocation();
  if (loading) {
    return <div className="login-page"><div className="login-card"><p className="loading">Checking session…</p></div></div>;
  }
  if (!user) return <Navigate to="/login" replace />;
  return (
    <>
      <button className="logout-btn act" onClick={() => logout()} aria-label="Sign out" title={`Sign out (${user.username})`}>
        Sign out
      </button>
      {children}
    </>
  );
}

/** Redirects authenticated users away from /login. */
function PublicOnly({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function MainApp() {
  const location = useLocation();
  const navigate = useNavigate();
  const tab: Tab = location.pathname === "/vault" ? "vault" : location.pathname === "/insights" ? "insights" : "farm";
  const [summary, setSummary] = useState<FarmSummary | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const reduced = useRef(prefersReducedMotion()).current;
  const prevTab = useRef<Tab>("farm");

  useEffect(() => {
    const load = () => apiGet<FarmSummary>("/farm/summary").then(setSummary).catch(() => {});
    load();
    const iv = setInterval(load, 15000);
    const proto = window.location.protocol === "https:" ? "wss" : "ws";
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(`${proto}://${window.location.host}/ws`);
      ws.onmessage = (e) => {
        try {
          const evt = JSON.parse(e.data);
          if (evt.type && evt.type !== "connected") { load(); setRefreshKey((k) => k + 1); }
        } catch { /* ignore malformed frames */ }
      };
    } catch { /* REST fallback only */ }
    return () => { clearInterval(iv); ws?.close(); };
  }, []);

  const direction = directionFor(prevTab.current, tab);
  const variants = pageVariants(direction, reduced);

  const changeTab = (next: Tab) => {
    prevTab.current = tab;
    setRefreshKey((k) => k + 1);
    // Router navigation (pushState alone doesn't re-render React Router).
    navigate(next === "farm" ? "/" : `/${next}`);
    return next;
  };

  return (
    <div className="app">
      <main className="app-main">
        {/* Farm stays mounted to preserve the Three.js scene, camera and chat state. */}
        <div
          className="farm-holder"
          style={{ position: "absolute", inset: 0, display: tab === "farm" ? "block" : "none" }}
        >
          <FarmTab summary={summary} refreshKey={refreshKey} onOpenInsights={() => navigate("/insights")} />
        </div>

        <AnimatePresence initial={false} mode="wait">
          {tab === "vault" && (
            <motion.div key="vault" className="page-holder" {...variants}>
              <VaultTab refreshKey={refreshKey} />
            </motion.div>
          )}
          {tab === "insights" && (
            <motion.div key="insights" className="page-holder" {...variants}>
              <InsightsTab summary={summary} refreshKey={refreshKey} onDone={() => setRefreshKey((k) => k + 1)} />
            </motion.div>
          )}
        </AnimatePresence>
      </main>
      <FloatingNavigation
        tab={tab}
        onChange={(t) => changeTab(t)}
      />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<PublicOnly><LoginPage /></PublicOnly>} />
          <Route path="/farm" element={<RequireAuth><MainApp /></RequireAuth>} />
          <Route path="/vault" element={<RequireAuth><MainApp /></RequireAuth>} />
          <Route path="/insights" element={<RequireAuth><MainApp /></RequireAuth>} />
          <Route path="/" element={<RequireAuth><MainApp /></RequireAuth>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
