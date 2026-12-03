import { useRef, useState } from "react";
import { useAuth, type AppLanguage } from "../auth/AuthContext";
import { useSupervisorConversation } from "../hooks/useSupervisorConversation";
import { SupervisorAnswerView } from "./SupervisorAnswerView";
import type { SupervisorAnimationState } from "../three/supervisorAnimation";
import type { SupervisorAnswer } from "../api";

const LANG_OPTIONS: Array<{ code: AppLanguage; label: string }> = [
  { code: "en", label: "EN" },
  { code: "zh", label: "中文" },
  { code: "ms", label: "BM" },
];

const SUGGESTIONS = [
  "Which goats require attention?",
  "Which goats have not scanned recently?",
  "Show all critical alerts.",
  "How many goats are currently present?",
];

interface ChatMsg {
  role: "user" | "bot";
  text: string;
  sources?: string[];
  answer?: SupervisorAnswer;
}

/**
 * Supervisor chat panel — streamed answers with a live blinking cursor,
 * a stop button while generating (partial replies are kept, labelled
 * stopped), and regenerate on the last reply. Conversations persist in
 * the server's SQLite; only the session id and question travel per request.
 */
export default function SupervisorChat({ onClose, onAnswer, onStateChange, onOpenGoat, reducedMotion = false, speechPulseRef }: {
  onClose: () => void;
  onAnswer?: (answer: SupervisorAnswer) => void;
  onStateChange?: (s: SupervisorAnimationState) => void;
  /** Clicking an affected goat: stop audio, focus the goat in 3D, open details. */
  onOpenGoat?: (goatId: string) => void;
  reducedMotion?: boolean;
  /** Ref fed with word-boundary pulses to sync the 3D mouth to speech. */
  speechPulseRef?: React.MutableRefObject<number> | null;
}) {
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const { language, setLanguage } = useAuth();
  const {
    log, state, muted, setMuted, speaking, busy, ask, stop, stopSpeaking, replay, regenerate, close,
  } = useSupervisorConversation({ onAnswer, onStateChange });

  /** Switching language mid-conversation: new answers arrive translated. */
  async function changeLanguage(l: AppLanguage) {
    if (l === language || busy) return;
    await setLanguage(l);
  }

  async function submit(q: string) {
    if (!q.trim() || busy) return;
    setInput("");
    await ask(q);
    inputRef.current?.focus();
  }

  const lastBotIndex = [...log].reverse().findIndex((m) => m.role === "bot");
  const lastMsgIndex = log.length - 1;

  return (
    <div className="drawer" role="dialog" aria-label="Supervisor chat">
      <button className="close" onClick={() => { close(); onClose(); }} aria-label="Close"><span className="material-symbols-rounded" aria-hidden="true">close</span></button>
      <h2>Farm Supervisor</h2>
      <p className="note">Answers are generated from stored farm records and ML screening results. They are not veterinary diagnoses.</p>

      {/* Language switcher: EN / 中文 / BM — new answers follow this choice. */}
      <div className="chat-lang-switch" role="group" aria-label="Answer language">
        {LANG_OPTIONS.map((o) => (
          <button
            key={o.code}
            className={language === o.code ? "active" : ""}
            onClick={() => changeLanguage(o.code)}
            aria-pressed={language === o.code}
            title={`Answers in ${o.label}`}
          >{o.label}</button>
        ))}
      </div>

      {/* Status + voice controls row */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }} aria-live="polite">
        <span style={{ fontSize: 12, color: "var(--text-secondary)", flex: 1, display: "flex", alignItems: "center", gap: 6 }}>
          {state === "thinking" && <><span className="thinking-dots" aria-hidden="true" /><span>Thinking…</span></>}
          {state === "speaking" && (speaking ? "Speaking…" : "Responding…")}
          {state !== "thinking" && state !== "speaking" && "Ready"}
        </span>
        <button className="icon-btn" style={{ width: 28, height: 28 }}
          onClick={() => setMuted(!muted)}
          aria-label={muted ? "Unmute supervisor voice" : "Mute supervisor voice"}
          title={muted ? "Voice off" : "Voice on"}
        ><span className="material-symbols-rounded" aria-hidden="true">{muted ? "volume_off" : "volume_up"}</span></button>
        <button className="icon-btn" style={{ width: 28, height: 28 }}
          onClick={stopSpeaking} disabled={!speaking}
          aria-label="Stop speaking" title="Stop speaking"><span className="material-symbols-rounded" aria-hidden="true">stop_circle</span></button>
        <button className="icon-btn" style={{ width: 28, height: 28 }}
          onClick={replay} disabled={muted || !log.some((m) => m.role === "bot")}
          aria-label="Replay last response" title="Replay response"><span className="material-symbols-rounded" aria-hidden="true">replay</span></button>
      </div>

      <div className="chat-log">
        {log.map((m, i) => (
          <div key={i} className={`chat-msg ${m.role}`}>
            {m.answer && m.role === "bot" ? (
              <SupervisorAnswerView answer={m.answer} onOpenGoat={onOpenGoat} />
            ) : (
              <>
                {m.text}
                {/* Blinking cursor while this reply is still streaming. */}
                {m.role === "bot" && (m as any).streaming && <span className="stream-cursor" aria-hidden="true" />}
                {m.role === "bot" && (m as any).stopped && <div className="stopped-tag"><span className="material-symbols-rounded" aria-hidden="true">stop_circle</span> Stopped</div>}
                {m.sources && m.sources.length > 0 && !m.answer && <div className="src">Sources: {m.sources.join(", ")}</div>}
              </>
            )}
            {/* Regenerate control: only under the last reply, when idle. */}
            {m.role === "bot" && i === lastMsgIndex && !busy && !(m as any).streaming && i > 0 && (
              <button className="regen-btn" onClick={() => regenerate()} title="Delete the last answer and ask again">
                <span className="material-symbols-rounded" aria-hidden="true">refresh</span> Regenerate
              </button>
            )}
          </div>
        ))}
        {state === "thinking" && <div className="chat-msg bot" aria-hidden="true"><span className="stream-cursor" /></div>}
      </div>
      <div className="toolbar">
        {SUGGESTIONS.map((s) => <button key={s} className="act" onClick={() => submit(s)}>{s}</button>)}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); submit(input); }} style={{ display: "flex", gap: 8 }}>
        <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about the herd…" style={{ flex: 1 }} disabled={busy} />
        {busy ? (
          <button className="act danger" type="button" onClick={stop} aria-label="Stop generating" title="Stop generating">
            <span className="material-symbols-rounded" aria-hidden="true">stop_circle</span>
          </button>
        ) : (
          <button className="act primary" type="submit" disabled={!input.trim()}>
            <span className="material-symbols-rounded" aria-hidden="true">send</span>
          </button>
        )}
      </form>
    </div>
  );
}
