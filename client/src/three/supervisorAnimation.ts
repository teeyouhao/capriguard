import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

/**
 * Supervisor animation states — root movement (walking) is fully separate
 * from body gestures so conversation never moves the root.
 */
export type SupervisorAnimationState =
  | "walking"
  | "conversationIdle"
  | "thinking"
  | "speaking"
  | "warning";

export type Gesture = "TalkNeutral" | "Explain" | "Concerned" | "PointToFarm" | "CriticalWarning";

export function gestureForState(state: SupervisorAnimationState, intent?: string, severity?: string): Gesture {
  if (state === "speaking" || state === "warning") {
    if (intent === "critical_alert" && severity === "critical") return "CriticalWarning";
    if (intent === "missing_goat") return "PointToFarm";
    if (intent === "health" || intent === "low_confidence") return "Concerned";
    if (intent === "presence") return "Explain";
  }
  return "TalkNeutral";
}

const lerpAngle = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, t);

/**
 * Procedural supervisor rig.
 *  - SupervisorRoot (returned `group`): walking path; FROZEN during conversation.
 *  - Body children (head/jaw/arms/torso): gestures only, never touch the root.
 * Respects prefers-reduced-motion by damping amplitudes.
 */
export function useSupervisorAnimation(state: SupervisorAnimationState, gesture: Gesture, reducedMotion: boolean, speechPulse?: React.MutableRefObject<number>) {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const jaw = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const torso = useRef<THREE.Group>(null);
  const clock = useRef({ t: 0 });

  const damp = reducedMotion ? 0.25 : 1;

  useFrame(({ camera }, delta) => {
    clock.current.t += delta;
    const t = clock.current.t;
    const g = group.current;
    if (!g) return;

    const inConversation = state !== "walking";

    // ---- ROOT: walking path only while walking ----
    if (!inConversation) {
      const x = Math.sin(t * 0.18) * 6.5;
      const z = 3 + Math.cos(t * 0.27) * 3.5;
      g.position.x += (x - g.position.x) * Math.min(1, delta * 1.2);
      g.position.z += (z - g.position.z) * Math.min(1, delta * 1.2);
      const heading = Math.atan2(Math.cos(t * 0.18) * 0.18 * 6.5, Math.sin(t * 0.27) * 0.27 * 3.5) + Math.PI / 2;
      g.rotation.y = lerpAngle(g.rotation.y, heading, delta * 1.5);
    }
    // During conversation the root position is untouched (stationary).

    // ---- BODY: face the camera during conversation ----
    if (body.current) {
      if (inConversation) {
        const dx = camera.position.x - g.position.x;
        const dz = camera.position.z - g.position.z;
        const faceCam = Math.atan2(dx, dz) - g.rotation.y;
        body.current.rotation.y = lerpAngle(body.current.rotation.y, faceCam, delta * 2.2);
      } else {
        body.current.rotation.y = lerpAngle(body.current.rotation.y, 0, delta * 2);
      }
    }

    // ---- Torso: breathing ----
    if (torso.current) {
      torso.current.position.y = Math.sin(t * 1.4) * 0.012 * damp;
      torso.current.rotation.z =
        state === "speaking" || state === "warning" ? Math.sin(t * 0.9) * 0.02 * damp : 0;
    }

    // ---- Head ----
    if (head.current) {
      let rx = 0, ry = 0, rz = 0;
      if (state === "walking" || state === "conversationIdle") {
        ry = Math.sin(t * 0.4) * 0.18 * damp;
        rx = Math.sin(t * 0.3) * 0.06 * damp;
      } else if (state === "thinking") {
        rx = -0.12 * damp + Math.sin(t * 0.8) * 0.02;
        rz = 0.16 * damp + Math.sin(t * 0.5) * 0.03;
      } else if (state === "speaking" || state === "warning") {
        rx = Math.sin(t * 1.6) * 0.045 * damp;
        ry = Math.sin(t * 0.7) * 0.08 * damp;
      }
      head.current.rotation.x += (rx - head.current.rotation.x) * Math.min(1, delta * 3);
      head.current.rotation.y += (ry - head.current.rotation.y) * Math.min(1, delta * 3);
      head.current.rotation.z += (rz - head.current.rotation.z) * Math.min(1, delta * 3);
    }

    // ---- Jaw: speaking only ----
    if (jaw.current) {
      let open = 0;
      if (state === "speaking" || state === "warning") {
        // Word-boundary pulse (from speech synthesis boundary events) opens
        // the mouth; the procedural syllable loop fills gaps when boundary
        // events are unavailable.
        const pulse = speechPulse?.current ?? 0;
        open = Math.max(Math.max(0, Math.sin(t * 9.5)) * 0.55, pulse * 0.7) * damp;
        if (Math.sin(t * 0.45) > 0.9 && pulse < 0.2) open = 0; // natural pauses
      }
      jaw.current.rotation.x += (open - jaw.current.rotation.x) * Math.min(1, delta * 10);
    }

    // ---- Arms per gesture; relaxed otherwise ----
    const targets = armTargets(state, gesture, t, damp);
    if (armL.current) {
      armL.current.rotation.x += (targets.lx - armL.current.rotation.x) * Math.min(1, delta * 2.5);
      armL.current.rotation.z += (targets.lz - armL.current.rotation.z) * Math.min(1, delta * 2.5);
    }
    if (armR.current) {
      armR.current.rotation.x += (targets.rx - armR.current.rotation.x) * Math.min(1, delta * 2.5);
      armR.current.rotation.z += (targets.rz - armR.current.rotation.z) * Math.min(1, delta * 2.5);
    }
  });

  /** Live world position of the supervisor root (read by the camera controller). */
  const rootPosition: React.MutableRefObject<[number, number, number]> = {
    get current(): [number, number, number] {
      const g = group.current;
      return g ? [g.position.x, g.position.y, g.position.z] as [number, number, number] : [0, 0, 4];
    },
  };
  return { group, body, head, jaw, armL, armR, torso, rootPosition };
}

function armTargets(state: SupervisorAnimationState, gesture: Gesture, t: number, damp: number) {
  const sway = Math.sin(t * 2.1) * 0.06 * damp;
  if (state === "walking" || state === "conversationIdle") {
    return { lx: 0.05 + sway, lz: 0.06, rx: -0.05 - sway, rz: -0.06 };
  }
  switch (gesture) {
    case "Explain":
      return { lx: 0.1 + sway, lz: 0.1, rx: -0.9 + sway, rz: -0.35 };
    case "Concerned":
      return { lx: -0.5 + sway, lz: 0.3, rx: -0.5 - sway, rz: -0.3 };
    case "PointToFarm":
      return { lx: 0.05, lz: 0.08, rx: -1.35, rz: -0.5 };
    case "CriticalWarning":
      return { lx: -0.75, lz: 0.42, rx: -1.1, rz: -0.2 };
    case "TalkNeutral":
    default:
      return { lx: 0.15 + sway, lz: 0.12, rx: -0.55 - sway, rz: -0.22 };
  }
}

/** Back-compat alias. */
export type SupervisorState = SupervisorAnimationState;
