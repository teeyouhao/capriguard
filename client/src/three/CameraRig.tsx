import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { SupervisorAnimationState } from "./supervisorAnimation";
import { OUTER_BOUNDS } from "./zones";

/** Persistent base view; temporary views sit on top of it. */
export type BaseFarmView = "godView" | "overview";

export type TemporaryFarmView =
  | { type: "goatFocus"; goatId: string; position: [number, number, number]; facing?: number }
  | { type: "supervisorConversation"; supervisorPosition: [number, number, number] }
  | null;

export interface FarmCameraState {
  baseView: BaseFarmView;
  temporaryView: TemporaryFarmView;
}

export const initialCameraState: FarmCameraState = {
  baseView: "godView",
  temporaryView: null,
};

/** Derive the concrete camera mode from the base/temporary split. */
export function activeCameraMode(state: FarmCameraState): CameraMode {
  if (state.temporaryView) return state.temporaryView;
  return { type: state.baseView };
}

export type CameraMode =
  | { type: "overview" }
  | { type: "godView" }
  | { type: "goatFocus"; goatId: string; position: [number, number, number]; facing?: number }
  | { type: "supervisorConversation"; supervisorPosition: [number, number, number] };



export interface SavedCameraState {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

const OVERVIEW_POS = new THREE.Vector3(12, 13, 20);
const OVERVIEW_LOOK = new THREE.Vector3(0, 0.5, 0);

/** Camera keeps the farm framed: distances sized to the farm bounds. */
function farmCameraLimits() {
  const { halfW, halfD } = OUTER_BOUNDS;
  const span = Math.max(halfW * 2, halfD * 2);
  return {
    // Close enough for face closeups; far enough for the whole farm.
    min: 1.2,
    max: span * 1.35,
  };
}

/**
 * FarmCameraController — the ONLY component allowed to move the camera or
 * OrbitControls target. Other components request modes via the
 * FarmCameraState (baseView + temporaryView); the derived active mode is
 * passed down. Transition tokens cancel obsolete flights so stale restores
 * never override newer user actions.
 */
export function FarmCameraController({ mode, controls, onRequestDone }: {
  mode: CameraMode;
  controls: React.MutableRefObject<any>;
  onRequestDone?: () => void;
}) {
  const { camera } = useThree();
  const dest = useRef(new THREE.Vector3());
  const destLook = useRef(new THREE.Vector3());
  const flying = useRef(false);
  const requestId = useRef(0);
  const saved = useRef<{ for: string; state: SavedCameraState } | null>(null);
  const prevMode = useRef<CameraMode | null>(null);

  useEffect(() => {
    const token = ++requestId.current;
    const prev = prevMode.current;
    prevMode.current = mode;

    if (mode.type === "godView") {
      // Tight overhead framing of the farm: distance from farm bounds but
      // clamped so the view never recedes too far (≈ farm diagonal).
      const { halfW, halfD } = OUTER_BOUNDS;
      const span = Math.max(halfW * 2, halfD * 2);
      const dist = Math.min(span * 0.95, 58); // comfortable close god view
      dest.current.set(0, dist * 0.9, dist * 0.32); // ≈70° elevation, slightly south
      destLook.current.set(0, 0, 0.5);
      flying.current = true;
    } else if (mode.type === "goatFocus" || mode.type === "supervisorConversation") {
      // Leaving god view for a temporary view: save the god-view framing now,
      // so returning restores exactly this shot instead of the overview.
      if (prev?.type === "godView" &&
          (!saved.current || saved.current.for !== "godView")) {
        saved.current = {
          for: "godView",
          state: {
            position: camera.position.clone(),
            target: controls.current?.target.clone() ?? OVERVIEW_LOOK.clone(),
          },
        };
      }
      if (mode.type === "goatFocus") {
        // Face-on closeup shifted left of viewport center so the right-side
        // GoatPanel drawer never covers the selected goat.
        const [x, y, z] = mode.position;
        const rotY = mode.facing ?? 0;
        const offset = new THREE.Vector3(Math.sin(rotY), 0.24, Math.cos(rotY)).normalize();
        const camPos = new THREE.Vector3(x + offset.x * 3.7, y + 1.25, z + offset.z * 3.7);
        const toGoat = new THREE.Vector3(x - camPos.x, 0, z - camPos.z).normalize();
        const right = new THREE.Vector3().crossVectors(toGoat, new THREE.Vector3(0, 1, 0)).normalize();
        // Look slightly to the right of the goat -> goat appears in the left unobstructed area.
        dest.current.copy(camPos).addScaledVector(right, 0.45);
        destLook.current.set(x + right.x * 0.9, y + 0.85, z + right.z * 0.9);
      } else {
        const [sx, , sz] = mode.supervisorPosition;
        const dir = new THREE.Vector3(sx, 0, sz).normalize();
        dest.current.set(sx + dir.x * 3.4 - 1.6, 2.0, sz + dir.z * 3.4 + 1.2);
        destLook.current.set(sx + 0.9, 1.15, sz - 0.2);
      }
      flying.current = true;
    } else {
      // overview: restore saved pre-mode shot if returning from the mode
      // that saved it; otherwise the standard overview.
      const restore = saved.current;
      if (restore) {
        dest.current.copy(restore.state.position);
        destLook.current.copy(restore.state.target);
        saved.current = null;
      } else {
        dest.current.copy(OVERVIEW_POS);
        destLook.current.copy(OVERVIEW_LOOK);
      }
      flying.current = true;
    }
  }, [mode, camera, controls]);

  useFrame((_, delta) => {
    if (!flying.current || !controls.current) return;
    // Frame-rate independent damping. During flight we update position and
    // target WITHOUT controls.update() so the polar-angle clamps can't yank
    // the camera back mid-flight (e.g. arriving at a steep God View angle).
    const p = 1 - Math.exp(-5 * delta);
    const t = 1 - Math.exp(-6 * delta);
    camera.position.lerp(dest.current, p);
    controls.current.target.lerp(destLook.current, t);
    camera.lookAt(controls.current.target);
    const done =
      camera.position.distanceTo(dest.current) < 0.06 &&
      controls.current.target.distanceTo(destLook.current) < 0.06;
    if (done) {
      flying.current = false;
      // Re-sync OrbitControls internals now that we've arrived.
      controls.current.update();
      onRequestDone?.();
    }
  });

  return (
    <OrbitControls
      ref={controls}
      target={[0, 0.5, 0]}
      // God View: strongly limit rotation so the overhead reading is preserved;
      // normal mode: free orbit under the ground plane.
      minPolarAngle={mode.type === "godView" ? 0.12 : 0.05}
      maxPolarAngle={mode.type === "godView" ? Math.PI / 2 - 0.02 : Math.PI / 1.9}
      minDistance={farmCameraLimits().min}
      maxDistance={farmCameraLimits().max}
      enablePan
      zoomSpeed={1.1}
    />
  );
}


/** Back-compat aliases. */
export type CameraGoal = CameraMode;
export { FarmCameraController as CameraRig };
export type SupervisorState = SupervisorAnimationState;

/** Temporary emphasis ring for goats mentioned by the supervisor. */
export function HighlightRing({ position, active }: { position: [number, number, number]; active: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    ref.current.rotation.z = clock.elapsedTime * 0.8;
    ref.current.scale.setScalar(active ? 1 + Math.sin(clock.elapsedTime * 2.4) * 0.08 : 0.001);
  });
  const geom = useMemo(() => new THREE.RingGeometry(0.55, 0.72, 32), []);
  return (
    <mesh ref={ref} geometry={geom} position={[position[0], 0.06, position[2]]} rotation={[-Math.PI / 2, 0, 0]}>
      <meshBasicMaterial color="#4c8dff" transparent opacity={active ? 0.85 : 0} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  );
}
