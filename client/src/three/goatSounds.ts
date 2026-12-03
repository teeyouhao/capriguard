/**
 * Real goat recordings (dragon-studio samples, mp3) mapped to status moods,
 * with per-status playback-rate/pitch character so each mood sounds distinct:
 *  - healthy:  bright full-rate bleat
 *  - overdue:  slightly slower, needy call
 *  - sick:     slowed, lower, fatigued bleat
 *  - critical: two rapid distressed calls
 *  - missing:  distant low call (slower + quieter)
 *  - unknown:  odd, half-rate grunt-like bleat
 */

let ctx: AudioContext | null = null;
function audio(): AudioContext {
  if (!ctx) ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  return ctx;
}

const HEALTHY_SOUNDS = ["/sounds/goat-healthy.mp3", "/sounds/goat-bleat-alt.mp3"];
const SICK_SOUND = "/sounds/goat-sick.mp3";
const CRITICAL_SOUND = "/sounds/goat-critical.mp3";

const buffers = new Map<string, AudioBuffer>();
async function loadBuffer(src: string, ac: AudioContext): Promise<AudioBuffer> {
  let b = buffers.get(src);
  if (!b) {
    b = await ac.decodeAudioData(await (await fetch(src)).arrayBuffer());
    buffers.set(src, b);
  }
  return b;
}

function play(src: string, rate: number, gain: number, delay = 0): void {
  const ac = audio();
  if (ac.state === "suspended") void ac.resume();
  const t0 = ac.currentTime + delay;
  void loadBuffer(src, ac)
    .then((buf) => {
      const s = ac.createBufferSource();
      s.buffer = buf;
      s.playbackRate.value = rate;
      const g = ac.createGain();
      g.gain.value = gain;
      s.connect(g).connect(ac.destination);
      s.start(t0);
    })
    .catch(() => { /* audio unavailable; stay silent */ });
}

export type GoatMood = "healthy" | "sick" | "critical" | "missing" | "overdue" | "unknown";

export function playGoatSound(mood: GoatMood): void {
  const healthyPick = HEALTHY_SOUNDS[Math.floor(Math.random() * HEALTHY_SOUNDS.length)];
  switch (mood) {
    case "healthy":
      play(healthyPick, 1.0, 0.85);
      break;
    case "overdue":
      play(healthyPick, 0.88, 0.72);
      break;
    case "sick":
      play(SICK_SOUND, 0.96, 0.85);
      break;
    case "critical":
      play(CRITICAL_SOUND, 1.04, 0.92);
      break;
    case "missing":
      play(healthyPick, 0.72, 0.35);
      break;
    case "unknown":
      play(SICK_SOUND, 0.78, 0.45);
      break;
  }
}

export function moodForGoat(g: { presence_status: string; health_status: string }): GoatMood {
  if (g.presence_status === "missing") return "missing";
  if (g.health_status === "critical") return "critical";
  if (g.health_status === "sick") return "sick";
  if (g.presence_status === "overdue") return "overdue";
  if (g.health_status === "unknown") return "unknown";
  return "healthy";
}
