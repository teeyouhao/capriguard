import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { SupervisorAnimationState } from "./supervisorAnimation";
import { OUTER_BOUNDS } from "./zones";

export type CameraMode =
  | { type: "overview" }
  | { type: "godView" }
  | { type: "goatFocus"; goatId: string; position: [number, number, number] }
  | { type: "supervisorConversation"; supervisorPosition: [number, number, number] };



export interface SavedCameraState {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

const OVERVIEW_POS = new THREE.Vector3(12, 13, 20);
const OVERVIEW_LOOK = new THREE.Vector3(0, 0.5, 0);

/**
 * FarmCameraController — the ONLY component allowed to move the camera or
 * OrbitControls target. Other components request modes; priority is:
 *   goat click > supervisor conversation > overview.
 * Every mode change creates a request token; obsolete requests are cancelled
 * and stale saved states never override newer user actions.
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

  useEffect(() => {
    const token = ++requestId.current;
    const active = () => token === requestId.current;

    if (mode.type === "goatFocus") {
      // Entering goat focus: if we came from conversation, discard any older saved state.
      if (saved.current?.for === "conversation") saved.current = null;
      const [x, y, z] = mode.position;
      dest.current.set(x + 2.6, y + 1.9, z + 3.4);
      destLook.current.set(x, y + 0.8, z);
      flying.current = true;
    } else if (mode.type === "godView") {
      // Save the current shot once per god-view session so Exit restores it.
      if (!saved.current || saved.current.for !== "godView") {
        saved.current = {
          for: "godView",
          state: {
            position: camera.position.clone(),
            target: controls.current?.target.clone() ?? OVERVIEW_LOOK.clone(),
          },
        };
      }
      // Derived from farm bounds: high angled top-down (≈72°) that fits the
      // whole outer fence in view, with margin for the pens and flags.
      const { halfW, halfD } = OUTER_BOUNDS;
      const span = Math.max(halfW * 2, halfD * 2.6) * 1.45; // fit margin
      const dist = span / (2 * Math.tan((24 * Math.PI) / 180)); // vertical half-fov ≈24° (fov 48)
      dest.current.set(0, dist * 0.92, dist * 0.34); // ≈70° elevation, slightly south
      destLook.current.set(0, 0, 0.5);
      flying.current = true;
    } else if (mode.type === "supervisorConversation") {
      // Save the current shot once per conversation.
      if (!saved.current || saved.current.for !== "conversation") {
        saved.current = {
          for: "conversation",
          state: {
            position: camera.position.clone(),
            target: controls.current?.target.clone() ?? OVERVIEW_LOOK.clone(),
          },
        };
      }
      const [sx, , sz] = mode.supervisorPosition;
      const dir = new THREE.Vector3(sx, 0, sz).normalize();
      dest.current.set(sx + dir.x * 3.4 - 1.6, 2.0, sz + dir.z * 3.4 + 1.2);
      destLook.current.set(sx + 0.9, 1.15, sz - 0.2);
      flying.current = true;
    } else {
      // overview: restore saved pre-conversation shot if returning from one,
      // otherwise the standard overview.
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

    return () => { void active; };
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
      minPolarAngle={mode.type === "godView" ? 0.12 : 0.15}
      maxPolarAngle={mode.type === "godView" ? Math.PI / 2 - 0.02 : Math.PI / 2.15}
      minDistance={2}
      maxDistance={60}
      enablePan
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
