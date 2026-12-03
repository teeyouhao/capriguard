import { useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

/**
 * Camera-following label that tilts with the viewing angle:
 * - Normal/orbit view: stands upright, facing the camera (classic billboard).
 * - God view (camera looking steeply down): the label smoothly lays FLAT on
 *   the ground plane and ROTATES IN PLACE so its text baseline always faces
 *   the CAMERA — never a fixed world direction like the entrance gate.
 *
 * The key detail: when flat, the label is oriented using the camera's own
 * view direction projected onto the ground, so "up" on the text points
 * AWAY from the camera (like a map sticker you read from where you stand),
 * and it keeps updating as the camera orbits.
 *
 * The transition is continuous (eased by the camera pitch), so the label
 * never pops between the two poses.
 */
export function TiltBillboard({ children, height = 0, groundOffset = 0.06 }: {
  children: ReactNode;
  /** Upright float height above the parent origin. */
  height?: number;
  /** Small lift off the ground when flat, to avoid z-fighting. */
  groundOffset?: number;
}) {
  const group = useRef<THREE.Group>(null);
  const worldPos = useRef(new THREE.Vector3());

  useFrame(({ camera }) => {
    const g = group.current;
    if (!g) return;
    g.getWorldPosition(worldPos.current);

    // Camera pitch toward this label: 0 = looking horizontally, ~PI/2 = straight down.
    const dx = camera.position.x - worldPos.current.x;
    const dz = camera.position.z - worldPos.current.z;
    const horizDist = Math.max(0.001, Math.hypot(dx, dz));
    const dy = camera.position.y - worldPos.current.y;
    const pitch = Math.atan2(dy, horizDist); // radians above horizon

    // Flatness factor: 0 when looking horizontally, 1 when steeply overhead.
    // Ramp between 45°–70° camera pitch.
    const flat = THREE.MathUtils.clamp((pitch - Math.PI / 4) / (Math.PI / 4.4), 0, 1);
    const eased = flat * flat * (3 - 2 * flat); // smoothstep

    // ── Flat pose orientation (the important part) ──
    // The camera's VIEW direction, projected onto the ground: where the user
    // is looking FROM. Pointing local +Z toward -cam (back toward camera)
    // ensures when rotX = -PI/2 tilts +Z skyward, text "+Y" points AWAY
    // from the camera and reads right-side-up, never mirrored.
    const cam = camera.getWorldDirection(new THREE.Vector3());
    const viewYaw = Math.atan2(-cam.x, -cam.z);

    // ── Upright pose orientation ──
    // Three.js <Text> faces +Z by default, so atan2(dx, dz) points +Z
    // directly TOWARDS the camera (never + PI, which mirrors it).
    const faceYaw = Math.atan2(dx, dz);

    // Blend yaw continuously between upright-facing and flat-view
    // orientations (both derived from the camera, so the label tracks the
    // camera through the whole transition and while orbiting).
    let a = faceYaw;
    let b = viewYaw;
    // Choose the equivalent angle of b closest to a to avoid a spin jump.
    while (b - a > Math.PI) b -= Math.PI * 2;
    while (b - a < -Math.PI) b += Math.PI * 2;
    const rotY = THREE.MathUtils.lerp(a, b, eased);

    // Height: float when upright, hug the ground when flat.
    const y = THREE.MathUtils.lerp(height, groundOffset, eased);

    // Pitch: upright → flat (X rotation to -90°), applied AFTER yaw (YXZ order).
    const rotX = THREE.MathUtils.lerp(0, -Math.PI / 2, eased);

    g.position.y = y;
    g.rotation.set(rotX, rotY, 0, "YXZ");
  });

  return <group ref={group}>{children}</group>;
}
