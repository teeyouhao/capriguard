import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import FarmTab from "./tabs/FarmTab";
import VaultTab from "./tabs/VaultTab";
import InsightsTab from "./tabs/InsightsTab";
import { FloatingNavigation, type Tab } from "./components/FloatingNavigation";
import { apiGet, type FarmSummary } from "./api";
import { directionFor, pageVariants, prefersReducedMotion } from "./motion/tokens";

export default function App() {
  const [tab, setTab] = useState<Tab>("farm");
  const [summary, setSummary] = useState<FarmSummary | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const reduced = useRef(prefersReducedMotion()).current;
  const prevTab = useRef<Tab>("farm");

  useEffect(() => handleWs(), []);

  const changeTab = (next: Tab) => {
    prevTab.current = tab;
    setTab(next);
    setRefreshKey((k) => k + 1);
  };

  const direction = directionFor(prevTab.current, tab);
  const variants = pageVariants(direction, reduced);

  const handleWs = () => {
    const load = () => apiGet<FarmSummary>("/farm/summary").then(setSummary).catch(() => {});
    load();
    const iv = setInterval(load, 15000);
    const proto = location.protocol === "https:" ? "wss" : "ws";
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(`${proto}://${location.host}/ws`);
      ws.onmessage = (e) => {
        try {
          const evt = JSON.parse(e.data);
          if (evt.type && evt.type !== "connected") { load(); setRefreshKey((k) => k + 1); }
        } catch { /* ignore malformed frames */ }
      };
    } catch { /* REST fallback only */ }
    return () => { clearInterval(iv); ws?.close(); };
  };

  return (
    <div className="app">
      <main className="app-main">
        {/* Farm stays mounted to preserve the Three.js scene, camera and chat state;
            hidden via opacity/pointer-events during other tabs instead of unmounting. */}
        <motion.div
          className="farm-holder"
          style={{
            position: "absolute", inset: 0,
            display: tab === "farm" ? "block" : "none",
          }}
        >
          <FarmTab summary={summary} refreshKey={refreshKey} onOpenInsights={() => changeTab("insights")} />
        </motion.div>

        {/* Vault and Insights mount with direction-aware transitions */}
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
      <FloatingNavigation tab={tab} onChange={changeTab} />
    </div>
  );
}
