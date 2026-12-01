import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

/**
 * Farm lampposts that fade on at dusk and off at dawn. Warm point lights +
 * emissive lamp heads + glow discs on the ground beneath each lamp.
 */
const LAMPS: Array<{ pos: [number, number, number]; height: number; intensity: number; color: string; distance: number }> = [
  { pos: [-8, 0, 6], height: 3.4, intensity: 26, color: "#ffc978", distance: 14 },
  { pos: [8, 0, 6], height: 3.4, intensity: 26, color: "#ffc978", distance: 14 },
  { pos: [-8, 0, -7], height: 3.4, intensity: 22, color: "#ffc978", distance: 13 },
  { pos: [8.5, 0, 1], height: 3.0, intensity: 18, color: "#ffd9a0", distance: 11 },
  { pos: [0, 0, -9.8], height: 2.6, intensity: 14, color: "#ffd9a0", distance: 9 },  // over the trough
  { pos: [9.8, 0, -6.5], height: 2.6, intensity: 14, color: "#cfe4ff", distance: 9 }, // scan station flood
];

export function NightLights({ nightFactor }: { nightFactor: number }) {
  // nightFactor: 0 = fully day, 1 = fully night. Lights scale with it.
  const group = useRef<THREE.Group>(null);
  const lights = useRef<Array<THREE.PointLight | null>>([]);
  const heads = useRef<Array<THREE.Mesh | null>>([]);
  const glows = useRef<Array<THREE.Mesh | null>>([]);

  useFrame((_, delta) => {
    const k = THREE.MathUtils.clamp(nightFactor, 0, 1);
    lights.current.forEach((l) => {
      if (l) l.intensity = l.userData.target * k;
    });
    heads.current.forEach((m, i) => {
      if (m) {
        const mat = m.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = 1.6 * k;
        mat.opacity = 0.25 + 0.75 * k;
      }
    });
    glows.current.forEach((m) => {
      if (m) (m.material as THREE.MeshBasicMaterial).opacity = 0.16 * k;
    });
  });

  return (
    <group ref={group}>
      {LAMPS.map((lamp, i) => (
        <group key={i} position={lamp.pos}>
          {/* Pole */}
          <mesh position={[0, lamp.height / 2, 0]} castShadow>
            <cylinderGeometry args={[0.06, 0.09, lamp.height, 10]} />
            <meshStandardMaterial color="#3c4654" metalness={0.5} roughness={0.5} />
          </mesh>
          {/* Curved arm toward the light head */}
          <mesh position={[0, lamp.height - 0.1, 0.28]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.28, 0.04, 8, 14, Math.PI]} />
            <meshStandardMaterial color="#3c4654" metalness={0.5} roughness={0.5} />
          </mesh>
          {/* Lamp head (emissive at night) */}
          <mesh
            ref={(m) => { heads.current[i] = m; }}
            position={[0, lamp.height - 0.16, 0.56]}
          >
            <sphereGeometry args={[0.16, 14, 12]} />
            <meshStandardMaterial
              color={lamp.color}
              emissive={lamp.color}
              emissiveIntensity={0}
              transparent
              opacity={0.25}
            />
          </mesh>
          {/* Warm point light */}
          <pointLight
            ref={(l) => { lights.current[i] = l; }}
            position={[0, lamp.height - 0.2, 0.56]}
            color={lamp.color}
            intensity={0}
            distance={lamp.distance}
            decay={1.8}
            userData={{ target: lamp.intensity }}
            castShadow={false}
          />
          {/* Ground glow disc */}
          <mesh
            ref={(m) => { glows.current[i] = m; }}
            position={[0, 0.03, 0.56]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <circleGeometry args={[2.4, 24]} />
            <meshBasicMaterial color={lamp.color} transparent opacity={0} depthWrite={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
