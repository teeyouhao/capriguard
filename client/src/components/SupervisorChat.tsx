import { useRef, useState } from "react";
import { useSupervisorConversation } from "../hooks/useSupervisorConversation";
import { SupervisorAnswerView } from "./SupervisorAnswerView";
import type { SupervisorAnimationState } from "../three/supervisorAnimation";
import type { SupervisorAnswer } from "../api";

const SUGGESTIONS = [
  "Which goats require attention?",
  "Which goats have not scanned recently?",
  "Show all critical alerts.",
  "Why was G014 classified as critical?",
  "How many goats are currently present?",
  "Which predictions have low confidence?",
];

interface ChatMsg {
  role: "user" | "bot";
  text: string;
  sources?: string[];
  answer?: SupervisorAnswer;
}

/**
 * Supervisor chat panel — layout and styling preserved; subtle additions:
 * speaking status, mute, stop, replay, typing indicator, and structured
 * answer rendering with clickable affected goats.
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
  const {
    log, state, muted, setMuted, speaking, busy, ask, stopSpeaking, replay, close,
  } = useSupervisorConversation({ onAnswer, onStateChange });

  async function submit(q: string) {
    if (!q.trim() || busy) return;
    setInput("");
    await ask(q);
    inputRef.current?.focus();
  }

  return (
    <div className="drawer" role="dialog" aria-label="Supervisor chat">
      <button className="close" onClick={() => { close(); onClose(); }} aria-label="Close">×</button>
      <h2>Farm Supervisor</h2>
      <p className="note">Answers are generated from stored farm records and ML screening results. They are not veterinary diagnoses.</p>

      {/* Subtle status + voice controls row */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }} aria-live="polite">
        <span style={{ fontSize: 12, color: "var(--text-secondary)", flex: 1 }}>
          {state === "thinking" && "Thinking…"}
          {state === "speaking" && (speaking ? "Speaking…" : "Responding…")}
        </span>
        <button className="icon-btn" style={{ width: 28, height: 28, fontSize: 12 }}
          onClick={() => setMuted(!muted)}
          aria-label={muted ? "Unmute supervisor voice" : "Mute supervisor voice"}
          title={muted ? "Voice off" : "Voice on"}
        >{muted ? "🔇" : "🔊"}</button>
        <button className="icon-btn" style={{ width: 28, height: 28, fontSize: 12 }}
          onClick={stopSpeaking} disabled={!speaking}
          aria-label="Stop speaking" title="Stop speaking">⏹</button>
        <button className="icon-btn" style={{ width: 28, height: 28, fontSize: 12 }}
          onClick={replay} disabled={muted || !log.some((m) => m.role === "bot")}
          aria-label="Replay last response" title="Replay response">↻</button>
      </div>

      <div className="chat-log">
        {log.map((m, i) => (
          <div key={i} className={`chat-msg ${m.role}`}>
            {m.answer && m.role === "bot" ? (
              <SupervisorAnswerView answer={m.answer} onOpenGoat={onOpenGoat} />
            ) : (
              <>
                {m.text}
                {m.sources && m.sources.length > 0 && <div className="src">Sources: {m.sources.join(", ")}</div>}
              </>
            )}
          </div>
        ))}
        {state === "thinking" && <div className="chat-msg bot" aria-hidden="true">…</div>}
      </div>
      <div className="toolbar">
        {SUGGESTIONS.map((s) => <button key={s} className="act" onClick={() => submit(s)}>{s}</button>)}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); submit(input); }} style={{ display: "flex", gap: 8 }}>
        <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about the herd…" style={{ flex: 1 }} />
        <button className="act primary" type="submit" disabled={busy}>Send</button>
      </form>
    </div>
  );
}
