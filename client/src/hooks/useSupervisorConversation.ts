import { useCallback, useEffect, useRef, useState } from "react";
import type { SupervisorAnswer, SupervisorIntent } from "../api";
import { BrowserSpeechVoiceProvider, SilentVoiceProvider, createVoiceProvider, type SupervisorVoiceProvider } from "../three/voice";
import type { SupervisorAnimationState, Gesture } from "../three/supervisorAnimation";

const MUTE_KEY = "capriguard-supervisor-muted";
const SESSION_KEY = "capriguard-supervisor-session";

export function gestureForIntent(intent: SupervisorIntent, severity?: string): Gesture {
  if (intent === "critical_alert" && severity === "critical") return "CriticalWarning";
  if (intent === "missing_goat") return "PointToFarm";
  if (intent === "health" || intent === "low_confidence") return "Concerned";
  if (intent === "presence") return "Explain";
  return "TalkNeutral";
}

export interface ChatMsg {
  role: "user" | "bot";
  text: string;
  sources?: string[];
  answer?: SupervisorAnswer;
  /** True when generation was interrupted; the text is a partial answer. */
  stopped?: boolean;
  /** True while this bot message is still streaming. */
  streaming?: boolean;
}

/** SSE-streamed chat request: returns the abort controller. */
function streamChat(
  sessionId: string,
  question: string,
  handlers: {
    onStart?: () => void;
    onDelta: (chunk: string) => void;
    onDone: (a: SupervisorAnswer) => void;
    onStopped: (partial: string) => void;
    onError: (e: unknown) => void;
  }
): AbortController {
  const ac = new AbortController();
  (async () => {
    try {
      const res = await fetch("/api/supervisor/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, question }),
        signal: ac.signal,
      });
      if (!res.ok || !res.body) throw new Error(`chat: ${res.status}`);
      handlers.onStart?.();
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        // Parse complete SSE frames out of the buffer.
        const frames = buf.split("\n\n");
        buf = frames.pop() ?? "";
        for (const frame of frames) {
          const evLine = frame.split("\n").find((l) => l.startsWith("event: "));
          const dataLine = frame.split("\n").find((l) => l.startsWith("data: "));
          if (!evLine || !dataLine) continue;
          const event = evLine.slice(7).trim();
          let data: any = {};
          try { data = JSON.parse(dataLine.slice(6)); } catch { /* ignore malformed */ }
          if (event === "delta") handlers.onDelta(data.text ?? "");
          else if (event === "done") handlers.onDone(data.answer as SupervisorAnswer);
          else if (event === "stopped") handlers.onStopped(data.text ?? "");
        }
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") return; // user pressed stop
      handlers.onError(e);
    }
  })();
  return ac;
}

/**
 * Hook implementing the supervisor conversation flow with SQLite-backed
 * sessions and SSE streaming:
 *   question → stop previous audio → thinking → streamed segments (live
 *   cursor) → done/stopped → highlight goats → gesture → speaking → idle.
 * Stop aborts the fetch (server flags the partial answer as stopped);
 * regenerate drops the last exchange server-side and re-asks it.
 */
export function useSupervisorConversation(opts: {
  onAnswer?: (a: SupervisorAnswer) => void;
  onStateChange?: (s: SupervisorAnimationState) => void;
}) {
  const [log, setLog] = useState<ChatMsg[]>([]);
  const [state, setState] = useState<SupervisorAnimationState>("walking");
  const [gesture, setGesture] = useState<Gesture>("TalkNeutral");
  const [muted, setMuted] = useState<boolean>(() => localStorage.getItem(MUTE_KEY) === "1");
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [sessionId, setSessionId] = useState<string>(() => localStorage.getItem(SESSION_KEY) ?? "");
  const abortRef = useRef<AbortController | null>(null);
  const lastAnswer = useRef<SupervisorAnswer | null>(null);
  const voiceRef = useRef<SupervisorVoiceProvider>(createVoiceProvider());
  /** 1 right after a word boundary, decays in the animation frame loop. */
  const speechPulse = useRef(0);

  const { onAnswer, onStateChange } = opts;
  const onAnswerRef = useRef(onAnswer);
  const onStateRef = useRef(onStateChange);
  onAnswerRef.current = onAnswer;
  onStateRef.current = onStateChange;

  // Session bootstrap + persisted history load (database is the source of truth).
  useEffect(() => {
    let alive = true;
    (async () => {
      let sid = sessionId;
      if (sid) {
        // Restore history for the stored session; recreate if it was deleted.
        const res = await fetch(`/api/supervisor/sessions/${encodeURIComponent(sid)}/messages`).catch(() => null);
        if (res?.ok) {
          const d = await res.json();
          if (alive && d.messages?.length) {
            setLog(d.messages.map((m: any) => ({
              role: m.role, text: m.text, answer: m.answer, stopped: m.stopped, sources: m.answer?.sources,
            })));
            return;
          }
        }
      }
      const created = await fetch("/api/supervisor/sessions", { method: "POST" }).catch(() => null);
      const d = created?.ok ? await created.json() : null;
      if (d?.session_id && alive) {
        sid = d.session_id;
        setSessionId(sid);
        localStorage.setItem(SESSION_KEY, sid);
        setLog([{ role: "bot", text: "Hello. I am the farm supervisor. Ask me about goat presence, health screening results, alerts or actions. I answer only from recorded farm data." }]);
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    setLog((l) => [...l, { role: "user", text: q }, { role: "bot", text: "", streaming: true }]);
    const botIndex = -1; // appended bot message is last

    let streamed = "";
    const settle = () => { setBusy(false); abortRef.current = null; };
    const ac = streamChat(sessionId, q, {
      onStart: () => {},
      onDelta: (chunk) => {
        streamed += chunk;
        setLog((l) => {
          const copy = [...l];
          const m = copy[copy.length + botIndex];
          if (m) copy[copy.length + botIndex] = { ...m, text: streamed };
          return copy;
        });
      },
      onDone: (ans) => {
        settle();
        lastAnswer.current = ans;
        setLog((l) => {
          const copy = [...l];
          const m = copy[copy.length + botIndex];
          if (m) copy[copy.length + botIndex] = { ...m, text: ans.text ?? ans.answer, sources: ans.sources, answer: ans, streaming: false };
          return copy;
        });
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
          setTimeout(() => changeState("conversationIdle"), 1600);
        }
      },
      onStopped: (partial) => {
        settle();
        // Server persisted the interrupted answer; label it stopped.
        setLog((l) => {
          const copy = [...l];
          const m = copy[copy.length + botIndex];
          if (m) copy[copy.length + botIndex] = { ...m, text: partial || streamed, stopped: true, streaming: false };
          return copy;
        });
        changeState("conversationIdle");
      },
      onError: () => {
        settle();
        changeState("conversationIdle");
        setLog((l) => {
          const copy = [...l];
          const m = copy[copy.length + botIndex];
          if (m) copy[copy.length + botIndex] = { role: "bot", text: "Sorry, I could not reach the farm records. Please try again." };
          return copy;
        });
      },
    });
    abortRef.current = ac;
    return ac;
  }, [busy, muted, sessionId, changeState]);

  /** User pressed stop mid-generation: abort the request; server marks the
   *  partial answer stopped and the SSE "stopped" event finalizes the bubble. */
  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    voiceRef.current.stop();
    changeState("conversationIdle");
  }, [changeState]);

  /** Regenerate: delete the trailing exchange server-side, then re-ask it. */
  const regenerate = useCallback(async () => {
    if (!sessionId || busy) return;
    const res = await fetch(`/api/supervisor/chat/${encodeURIComponent(sessionId)}/regenerate`, { method: "POST" }).catch(() => null);
    if (!res?.ok) return;
    const d = await res.json();
    // Drop trailing bot answer + its question from the local log.
    setLog((l) => {
      const copy = [...l];
      while (copy.length && copy[copy.length - 1]?.role !== "user") copy.pop();
      if (copy.length) copy.pop(); // remove the user question
      return copy;
    });
    if (d.question) await ask(d.question);
  }, [sessionId, busy, ask]);

  const close = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    voiceRef.current.stop();
    setSpeaking(false);
    changeState("conversationIdle");
  }, [changeState]);

  return { log, state, gesture, muted, setMuted, speaking, busy, sessionId, ask, stop, stopSpeaking, replay, regenerate, close, speechPulse };
}
