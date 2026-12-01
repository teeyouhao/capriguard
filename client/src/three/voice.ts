/**
 * Supervisor voice provider — Speech Synthesis API implementation with a
 * provider seam for a future server-based TTS service.
 */

export interface SpeechBoundary {
  charIndex: number;
}

export interface SupervisorVoiceProvider {
  speak(
    text: string,
    options?: {
      onStart?: () => void;
      onBoundary?: (event: SpeechBoundary) => void;
      onEnd?: () => void;
      onError?: (error: Error) => void;
    }
  ): Promise<void>;
  stop(): void;
  isSupported(): boolean;
}

export class BrowserSpeechVoiceProvider implements SupervisorVoiceProvider {
  private utterance: SpeechSynthesisUtterance | null = null;

  isSupported(): boolean {
    return typeof window !== "undefined" && "speechSynthesis" in window;
  }

  async speak(
    text: string,
    options?: {
      onStart?: () => void;
      onBoundary?: (event: SpeechBoundary) => void;
      onEnd?: () => void;
      onError?: (error: Error) => void;
    }
  ): Promise<void> {
    if (!this.isSupported()) {
      options?.onError?.(new Error("Speech synthesis unavailable"));
      return;
    }
    this.stop();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.97;
    u.pitch = 1;
    u.lang = "en-US";
    // Prefer a calm default English voice if present.
    const voices = window.speechSynthesis.getVoices();
    const preferred = voices.find((v) => /en[-_](US|GB)/i.test(v.lang) && /female|samantha|zira|aria|jenny/i.test(v.name))
      ?? voices.find((v) => /^en/i.test(v.lang));
    if (preferred) u.voice = preferred;

    u.onstart = () => options?.onStart?.();
    u.onboundary = (e) => options?.onBoundary?.({ charIndex: e.charIndex });
    u.onend = () => options?.onEnd?.();
    u.onerror = (e) => options?.onError?.(new Error(e.error || "speech error"));

    this.utterance = u;
    // Some browsers need a tick after cancel() before speak().
    setTimeout(() => window.speechSynthesis.speak(u), 60);
  }

  stop(): void {
    if (this.isSupported()) {
      window.speechSynthesis.cancel();
    }
    this.utterance = null;
  }
}

/**
 * ServerTtsVoiceProvider — prepared seam for a server-based TTS service
 * (e.g. cloud neural voices). Activates when VITE_TTS_URL is configured.
 * Contract: POST { text } -> audio/mpeg body. The supervisor component
 * consumes this through the same SupervisorVoiceProvider interface.
 */
export class ServerTtsVoiceProvider implements SupervisorVoiceProvider {
  private audio: HTMLAudioElement | null = null;
  private objectUrl: string | null = null;

  constructor(private url: string, private apiKey?: string) {}

  isSupported(): boolean {
    return Boolean(this.url);
  }

  async speak(
    text: string,
    options?: {
      onStart?: () => void;
      onBoundary?: (event: SpeechBoundary) => void;
      onEnd?: () => void;
      onError?: (error: Error) => void;
    }
  ): Promise<void> {
    try {
      const res = await fetch(this.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}),
        },
        body: JSON.stringify({ text, voice: "calm-male-en" }),
      });
      if (!res.ok) throw new Error(`TTS service returned ${res.status}`);
      const blob = await res.blob();
      this.objectUrl = URL.createObjectURL(blob);
      const audio = new Audio(this.objectUrl);
      this.audio = audio;
      audio.onplay = () => options?.onStart?.();
      audio.onended = () => this.cleanup(options?.onEnd);
      audio.onerror = () => this.cleanup(() => options?.onError?.(new Error("audio playback failed")));
      // Boundary events: approximate by word position over the audio duration
      // once metadata loads (server TTS has no native boundary events).
      audio.onloadedmetadata = () => {
        const words = text.split(/\s+/);
        const dur = audio.duration || 0;
        if (dur > 0 && words.length > 1) {
          const interval = (dur * 1000) / words.length;
          let i = 0;
          const timer = setInterval(() => {
            i += 1;
            if (i >= words.length || audio.paused) {
              clearInterval(timer);
              return;
            }
            options?.onBoundary?.({ charIndex: i });
          }, interval);
          audio.addEventListener("ended", () => clearInterval(timer), { once: true });
        }
      };
      await audio.play();
    } catch (err) {
      options?.onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  }

  stop(): void {
    if (this.audio) {
      this.audio.pause();
      this.audio = null;
    }
    this.cleanup();
  }

  private cleanup(cb?: () => void) {
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
    cb?.();
  }
}

/**
 * No-op fallback used when speech synthesis is unavailable; text chat keeps
 * working and the supervisor still animates a restrained speaking loop.
 */
export class SilentVoiceProvider implements SupervisorVoiceProvider {
  isSupported() { return false; }
  stop() { /* nothing */ }
  async speak(text: string, options?: { onStart?: () => void; onEnd?: () => void; onError?: (e: Error) => void }): Promise<void> {
    options?.onError?.(new Error("Speech synthesis unavailable"));
    void text;
  }
}

/** Factory: server TTS if configured, else browser speech. */
export function createVoiceProvider(): SupervisorVoiceProvider {
  const ttsUrl = import.meta.env?.VITE_TTS_URL as string | undefined;
  if (ttsUrl) return new ServerTtsVoiceProvider(ttsUrl, import.meta.env?.VITE_TTS_KEY as string | undefined);
  if (typeof window !== "undefined" && "speechSynthesis" in window) return new BrowserSpeechVoiceProvider();
  return new SilentVoiceProvider();
}
