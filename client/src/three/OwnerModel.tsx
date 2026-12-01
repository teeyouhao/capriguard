import { useSupervisorAnimation, type SupervisorAnimationState, type Gesture } from "./supervisorAnimation";

/**
 * Farm owner: patrols the enclosure when walking; during a conversation the
 * ROOT stays at its current position while the BODY turns to the camera and
 * gestures. Clickable to open the supervisor chat.
 */
export function OwnerModel({ onClick, state = "walking", gesture = "TalkNeutral", reducedMotion = false, positionRef, speechPulseRef }: {
  onClick: () => void;
  state?: SupervisorAnimationState;
  gesture?: Gesture;
  reducedMotion?: boolean;
  /** Optional ref that always holds the supervisor's live world position. */
  positionRef?: React.MutableRefObject<[number, number, number]> | null;
  /** Optional ref receiving word-boundary pulses for mouth sync. */
  speechPulseRef?: React.MutableRefObject<number> | null;
}) {
  const { group, body, head, jaw, armL, armR, torso, rootPosition } = useSupervisorAnimation(state, gesture, reducedMotion, speechPulseRef ?? undefined);
  if (positionRef) positionRef.current = rootPosition.current;

  const skin = <meshStandardMaterial color="#e8c49c" roughness={0.7} />;
  const shirt = <meshStandardMaterial color="#4f8ef7" roughness={0.8} />;
  const pants = <meshStandardMaterial color="#3a4356" roughness={0.9} />;

  return (
    <group ref={group} onClick={onClick} position={[0, 0, 5]}>
      {/* Body group: rotation toward camera + breathing + gestures (root stays put) */}
      <group ref={body}>
      <mesh position={[0, 0.95, 0]} castShadow>
          <capsuleGeometry args={[0.22, 0.42, 6, 12]} />
          {shirt}
        </mesh>
        {/* Head group */}
        <group ref={head} position={[0, 1.05, 0]}>
          <mesh position={[0, 0.42, 0]} castShadow>
            <sphereGeometry args={[0.18, 20, 16]} />
            {skin}
          </mesh>
          {/* Straw hat */}
          <mesh position={[0, 0.56, 0]}>
            <cylinderGeometry args={[0.3, 0.32, 0.04, 18]} />
            <meshStandardMaterial color="#d9b874" roughness={1} />
          </mesh>
          <mesh position={[0, 0.62, 0]}>
            <cylinderGeometry args={[0.14, 0.16, 0.1, 16]} />
            <meshStandardMaterial color="#c9a75f" roughness={1} />
          </mesh>
          {/* Hair fringe under the hat */}
          <mesh position={[0, 0.47, -0.02]}>
            <sphereGeometry args={[0.165, 14, 10]} />
            <meshStandardMaterial color="#52402c" roughness={0.9} />
          </mesh>
          {/* Eyes with sockets + brows */}
          {[0.07, -0.07].map((x) => (
            <group key={x}>
              <mesh position={[x, 0.45, 0.14]}><sphereGeometry args={[0.035]} /><meshStandardMaterial color="#d0a274" roughness={0.7} /></mesh>
              <mesh position={[x, 0.455, 0.165]}><sphereGeometry args={[0.022]} /><meshStandardMaterial color="#1c1512" /></mesh>
              <mesh position={[x, 0.505, 0.15]} rotation={[0.2, 0, 0]}>
                <boxGeometry args={[0.06, 0.012, 0.02]} />
                <meshStandardMaterial color="#52402c" roughness={0.9} />
              </mesh>
            </group>
          ))}
          {/* Nose */}
          <mesh position={[0, 0.4, 0.175]}>
            <sphereGeometry args={[0.035, 10, 8]} />
            <meshStandardMaterial color="#dab086" roughness={0.7} />
          </mesh>
          {/* Mouth: recessed dark line between upper/lower lip volumes.
              The jaw group animates the lower lip for talking. */}
          <mesh position={[0, 0.335, 0.155]}>
            <boxGeometry args={[0.09, 0.018, 0.02]} />
            <meshStandardMaterial color="#7a4a3a" roughness={0.7} />
          </mesh>
          <mesh position={[0, 0.362, 0.152]}>
            <boxGeometry args={[0.085, 0.016, 0.018]} />
            <meshStandardMaterial color="#c98d64" roughness={0.7} />
          </mesh>
          {/* Jaw group: animated lower lip + chin for talking */}
          <group ref={jaw} position={[0, 0.335, 0.15]}>
            <mesh position={[0, -0.02, 0.01]}>
              <boxGeometry args={[0.075, 0.022, 0.024]} />
              <meshStandardMaterial color="#c98d64" roughness={0.7} />
            </mesh>
            <mesh position={[0, -0.06, -0.02]}>
              <sphereGeometry args={[0.045, 10, 8]} />
              <meshStandardMaterial color="#d0a274" roughness={0.7} />
            </mesh>
          </group>
        </group>
        {/* Arms (pivot at shoulder) */}
        <group ref={armL} position={[0.26, 1.22, 0]}>
          <mesh position={[0, -0.18, 0]}>
            <capsuleGeometry args={[0.06, 0.3, 4, 8]} />
            {shirt}
          </mesh>
          <mesh position={[0, -0.38, 0]}>
            <sphereGeometry args={[0.06]} />
            {skin}
          </mesh>
        </group>
        <group ref={armR} position={[-0.26, 1.22, 0]}>
          <mesh position={[0, -0.18, 0]}>
            <capsuleGeometry args={[0.06, 0.3, 4, 8]} />
            {shirt}
          </mesh>
          <mesh position={[0, -0.38, 0.08]} rotation={[0.9, 0, 0]}>
            {/* Tablet */}
            <boxGeometry args={[0.16, 0.22, 0.02]} />
            <meshStandardMaterial color="#1f2630" />
          </mesh>
        </group>
      </group>
      {/* Legs (outside body group; static) */}
      <group position={[0.1, 0.62, 0]}>
        <mesh position={[0, -0.28, 0]}>
          <capsuleGeometry args={[0.075, 0.36, 4, 8]} />
          {pants}
        </mesh>
        <mesh position={[0, -0.52, 0.04]}>
          <boxGeometry args={[0.12, 0.08, 0.2]} />
          <meshStandardMaterial color="#5e4a35" />
        </mesh>
      </group>
      <group position={[-0.1, 0.62, 0]}>
        <mesh position={[0, -0.28, 0]}>
          <capsuleGeometry args={[0.075, 0.36, 4, 8]} />
          {pants}
        </mesh>
        <mesh position={[0, -0.52, 0.04]}>
          <boxGeometry args={[0.12, 0.08, 0.2]} />
          <meshStandardMaterial color="#5e4a35" />
        </mesh>
      </group>
    </group>
  );
}
