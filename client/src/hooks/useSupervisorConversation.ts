import { useCallback, useEffect, useRef, useState } from "react";
import { apiPost, type SupervisorAnswer, type SupervisorIntent } from "../api";
import { BrowserSpeechVoiceProvider, SilentVoiceProvider, createVoiceProvider, type SupervisorVoiceProvider } from "../three/voice";
import type { SupervisorAnimationState, Gesture } from "../three/supervisorAnimation";

const MUTE_KEY = "capriguard-supervisor-muted";

export function gestureForIntent(intent: SupervisorIntent, severity?: string): Gesture {
  if (intent === "critical_alert" && severity === "critical") return "CriticalWarning";
  if (intent === "missing_goat") return "PointToFarm";
  if (intent === "health" || intent === "low_confidence") return "Concerned";
  if (intent === "presence") return "Explain";
  return "TalkNeutral";
}

interface ChatMsg { role: "user" | "bot"; text: string; sources?: string[]; answer?: SupervisorAnswer }

/**
 * Hook implementing the supervisor conversation flow:
 *   question → stop previous audio → thinking → fetch structured answer →
 *   add text → highlight goats → gesture per intent → speaking (audio) → idle.
 * Exposes voice controls (mute/stop/replay) with the mute preference persisted.
 */
export function useSupervisorConversation(opts: {
  onAnswer?: (a: SupervisorAnswer) => void;
  onStateChange?: (s: SupervisorAnimationState) => void;
}) {
  const [log, setLog] = useState<ChatMsg[]>([
    { role: "bot", text: "Hello. I am the farm supervisor. Ask me about goat presence, health screening results, alerts or actions. I answer only from recorded farm data." },
  ]);
  const [state, setState] = useState<SupervisorAnimationState>("walking");
  const [gesture, setGesture] = useState<Gesture>("TalkNeutral");
  const [muted, setMuted] = useState<boolean>(() => localStorage.getItem(MUTE_KEY) === "1");
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const lastAnswer = useRef<SupervisorAnswer | null>(null);
  const voiceRef = useRef<SupervisorVoiceProvider>(createVoiceProvider());
  /** 1 right after a word boundary, decays in the animation frame loop. */
  const speechPulse = useRef(0);

  const { onAnswer, onStateChange } = opts;
  const onAnswerRef = useRef(onAnswer);
  const onStateRef = useRef(onStateChange);
  onAnswerRef.current = onAnswer;
  onStateRef.current = onStateChange;

  useEffect(() => {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
    if (muted) voiceRef.current.stop();
  }, [muted]);

  const changeState = useCallback((s: SupervisorAnimationState) => {
    setState(s);
    onStateRef.current?.(s);
  }, []);

  const stopSpeaking = useCallback(() => {
    voiceRef.current.stop();
    setSpeaking(false);
    changeState("conversationIdle");
    // settle back to idle
    
  }, [changeState]);

  const replay = useCallback(() => {
    const a = lastAnswer.current;
    if (!a || muted) return;
    setSpeaking(true);
    void voiceRef.current.speak(a.spokenText, {
      onStart: () => changeState("speaking"),
      onBoundary: () => { speechPulse.current = 1; },
      onEnd: () => { setSpeaking(false); changeState("conversationIdle"); },
      onError: () => { setSpeaking(false); changeState("conversationIdle"); },
    });
  }, [muted, changeState]);

  const ask = useCallback(async (q: string) => {
    if (!q.trim() || busy) return;
    setBusy(true);
    // Stop previous audio/animation
    voiceRef.current.stop();
    setSpeaking(false);
    changeState("thinking");
    setLog((l) => [...l, { role: "user", text: q }]);
    try {
      const ans = await apiPost<SupervisorAnswer>("/supervisor/chat", { question: q });
      lastAnswer.current = ans;
      setLog((l) => [...l, { role: "bot", text: ans.text ?? ans.answer, sources: ans.sources, answer: ans }]);
      onAnswerRef.current?.(ans);
      setGesture(gestureForIntent(ans.intent, ans.severity));
      changeState("speaking");
      if (!muted) {
        setSpeaking(true);
        void voiceRef.current.speak(ans.spokenText, {
          onStart: () => changeState("speaking"),
          onBoundary: () => { speechPulse.current = 1; },
          onEnd: () => { setSpeaking(false); changeState("conversationIdle"); },
          onError: () => { setSpeaking(false); changeState("conversationIdle"); },
        });
      } else {
        // No audio: show a restrained animated loop briefly.
        setTimeout(() => changeState("conversationIdle"), 1600);
      }
    } catch {
      changeState("conversationIdle");
      setLog((l) => [...l, { role: "bot", text: "Sorry, I could not reach the farm records. Please try again." }]);
      setTimeout(() => changeState("conversationIdle"), 300);
    } finally {
      setBusy(false);
    }
  }, [busy, muted, changeState]);

  const close = useCallback(() => {
    voiceRef.current.stop();
    setSpeaking(false);
    changeState("conversationIdle");
  }, [changeState]);

  return { log, state, gesture, muted, setMuted, speaking, busy, ask, stopSpeaking, replay, close, speechPulse };
}
