import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { apiGet } from "../api";
import { motionTokens } from "../motion/tokens";

export type Tab = "farm" | "vault" | "insights";

/** Compact floating dock with one shared liquid bubble behind the active item. */
export function FloatingNavigation({ tab, onChange }: {
  tab: Tab;
  onChange: (t: Tab) => void;
}) {
  const [alertCount, setAlertCount] = useState(0);
  const [prevCount, setPrevCount] = useState(0);
  const [pulseKey, setPulseKey] = useState(0);

  useEffect(() => {
    apiGet<{ alerts: Array<{ resolved: boolean }> }>("/alerts")
      .then((d) => {
        const c = d.alerts.filter((a) => !a.resolved).length;
        setAlertCount((old) => {
          if (c > old) setPulseKey((k) => k + 1);
          setPrevCount(old);
          return c;
        });
      })
      .catch(() => {});
  }, []);

  const items = [
    { id: "farm" as Tab, label: "Farm", icon: <BarnIcon /> },
    { id: "vault" as Tab, label: "Vault", icon: <VaultIcon /> },
    { id: "insights" as Tab, label: "Insights", icon: <PulseIcon />, badge: alertCount },
  ];

  return (
    <nav className="nav-dock" aria-label="Main navigation">
      {items.map((item) => {
        const active = tab === item.id;
        return (
          <motion.button
            key={item.id}
            className={`nav-item ${active ? "active" : ""}`}
            onClick={() => onChange(item.id)}
            aria-current={active ? "page" : undefined}
            whileTap={{ scale: 0.97 }}
            transition={motionTokens.spring.snappy}
            style={{ position: "relative" }}
          >
            {/* Shared liquid bubble: one element sliding between tabs */}
            {active && (
              <motion.span
                layoutId="active-navigation-bubble"
                className="nav-bubble"
                transition={motionTokens.spring.navigation}
                initial={false}
                style={{
                  position: "absolute",
                  inset: 0,
                  borderRadius: 12,
                  background: "var(--brand)",
                  zIndex: 0,
                }}
                // soft stretch-and-settle: brief horizontal overshoot via keyframes on layout is
                // handled by the spring; add a subtle squash on arrival
                animate={{ scaleX: [1, 1.07, 1], scaleY: [1, 0.96, 1] }}
              />
            )}
            <motion.span
              className="nav-inner"
              style={{ position: "relative", zIndex: 1, display: "flex", alignItems: "center", gap: 8 }}
              animate={{ y: active ? -1.5 : 0 }}
              transition={motionTokens.spring.gentle}
            >
              <motion.span
                className="nav-icon"
                animate={{
                  color: active ? "#ffffff" : "var(--text-secondary)",
                  scale: active ? [1, 1.12, 1] : 1,
                }}
                transition={motionTokens.spring.gentle}
                style={{ display: "inline-flex" }}
              >
                {item.icon}
              </motion.span>
              <span className="nav-label">{item.label}</span>
              {item.badge != null && item.badge > 0 && (
                <motion.span
                  key={pulseKey}
                  className="nav-badge"
                  initial={pulseKey > 0 ? { scale: 0.8 } : false}
                  animate={{ scale: [0.8, 1.12, 1] }}
                  transition={{ duration: 0.4, times: [0, 0.6, 1] }}
                >
                  {item.badge}
                </motion.span>
              )}
            </motion.span>
          </motion.button>
        );
      })}
    </nav>
  );
}

function BarnIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 21h18M4 21V11l8-6 8 6v10M8 21v-8h8v8M12 13l-3 3h6l-3-3z" />
    </svg>
  );
}
function VaultIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <ellipse cx="12" cy="5" rx="8" ry="3" />
      <path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
      <path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" />
    </svg>
  );
}
function PulseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12h4l2-7 4 14 2-7h6" />
    </svg>
  );
}
