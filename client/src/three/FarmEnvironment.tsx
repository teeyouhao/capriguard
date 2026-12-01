import { useMemo } from "react";
import { Text } from "@react-three/drei";
import * as THREE from "three";
import { mulberry32 } from "./GoatModel";
import { useAvailableModels } from "./models";
import { GltfModel } from "./GltfModel";

/**
 * Procedural environment: gentle terrain, barn with roof details, feeding
 * trough with hay, scanning station, water tank, fence with rails, grass
 * tufts, trees outside the fence, and labelled zones.
 * If client/public/models/barn.glb exists (Blender export), it replaces the
 * procedural barn automatically.
 */
export function FarmEnvironment() {
  const models = useAvailableModels();
  // Grass tufts: deterministic scatter inside the enclosure.
  const grass = useMemo(() => {
    const rnd = mulberry32(42);
    return Array.from({ length: 400 }, () => ({
      x: (rnd() - 0.5) * 132,
      z: (rnd() - 0.5) * 102,
      s: 0.6 + rnd() * 0.8,
      r: rnd() * Math.PI,
    }));
  }, []);

  const trees = useMemo(() => {
    const rnd = mulberry32(99);
    return Array.from({ length: 10 }, (_, i) => {
      const side = i % 2 === 0 ? -1 : 1;
      return {
        x: side * (11 + rnd() * 4),
        z: -12 + rnd() * 20,
        s: 0.8 + rnd() * 0.7,
      };
    });
  }, []);

  // Terrain: subdivided plane with gentle deterministic hills.
  const terrainGeometry = useMemo(() => {
    const geo = new THREE.PlaneGeometry(140, 110, 100, 80);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const rnd = mulberry32(7);
    const heights = Array.from({ length: 5 }, () => rnd() * Math.PI * 2);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      let h = 0;
      heights.forEach((p, k) => {
        h += Math.sin(x * (0.12 + k * 0.05) + p) * Math.cos(y * (0.1 + k * 0.04) + p) * (0.22 - k * 0.03);
      });
      // Flatten the enclosure area so animals sit level.
      const inside = Math.abs(x) < 13 && Math.abs(y) < 9;
      if (inside) h *= 0.15;
      pos.setZ(i, h);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);

  return (
    <group>
      {/* Terrain: very large so grass always reaches the screen edge. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <primitive object={terrainGeometry} attach="geometry" />
        <meshStandardMaterial color="#6f9a52" roughness={1} />
      </mesh>
      {/* Paddock dirt patch inside the fence */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[16.5, 48]} />
        <meshStandardMaterial color="#a5905e" roughness={1} />
      </mesh>

      {/* Barn: Blender GLB if present, else procedural. GLB slot becomes
          active when the model pivot matches blender/README conventions;
          the generated barn's pivots don't, so it starts disabled. */}
      {(() => {
        const barnSlotEnabled = false;
        if (barnSlotEnabled && models.barn) {
          return (
            <group position={[-9.5, 0, -10]} rotation={[0, Math.PI / 2, 0]} scale={1.35}>
              <GltfModel url={models.barn as string} />
            </group>
          );
        }
        return null;
      })()}
      <group position={[-9.5, 0, -10]}>
        <mesh position={[0, 1.6, 0]} castShadow receiveShadow>
          <boxGeometry args={[7.5, 3.2, 5.5]} />
          <meshStandardMaterial color="#96412f" roughness={0.9} />
        </mesh>
        {/* Gabled roof: two slabs */}
        <mesh position={[0, 3.85, 1.42]} rotation={[0.42, 0, 0]} castShadow>
          <boxGeometry args={[7.9, 0.18, 3.1]} />
          <meshStandardMaterial color="#4a2c20" roughness={0.8} />
        </mesh>
        <mesh position={[0, 3.85, -1.42]} rotation={[-0.42, 0, 0]} castShadow>
          <boxGeometry args={[7.9, 0.18, 3.1]} />
          <meshStandardMaterial color="#4a2c20" roughness={0.8} />
        </mesh>
        {/* Ridge */}
        <mesh position={[0, 4.62, 0]}>
          <boxGeometry args={[8, 0.12, 0.3]} />
          <meshStandardMaterial color="#3a221a" />
        </mesh>
        {/* X-brace double doors */}
        <mesh position={[0, 1.1, 2.76]}>
          <boxGeometry args={[2.2, 2.2, 0.1]} />
          <meshStandardMaterial color="#5e3325" />
        </mesh>
        <mesh position={[0, 1.1, 2.84]} rotation={[0, 0, 0.78]}>
          <boxGeometry args={[2.5, 0.08, 0.04]} />
          <meshStandardMaterial color="#d9c9a8" />
        </mesh>
        <mesh position={[0, 1.1, 2.84]} rotation={[0, 0, -0.78]}>
          <boxGeometry args={[2.5, 0.08, 0.04]} />
          <meshStandardMaterial color="#d9c9a8" />
        </mesh>
        {/* Hayloft window */}
        <mesh position={[0, 2.9, 2.76]}>
          <boxGeometry args={[0.9, 0.9, 0.08]} />
          <meshStandardMaterial color="#2a1d16" />
        </mesh>
        <Text position={[0, 2.6, 3.0]} fontSize={0.4} color="#f0e6d2" anchorX="center">BARN</Text>
      </group>

      {/* Feeding trough with hay */}
      <group position={[0, 0, -8.6]}>
        <mesh position={[0, 0.25, 0]} castShadow>
          <boxGeometry args={[10, 0.5, 1.1]} />
          <meshStandardMaterial color="#6e5238" roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.52, 0]}>
          <boxGeometry args={[9.6, 0.25, 0.9]} />
          <meshStandardMaterial color="#c2a45a" roughness={1} />
        </mesh>
        {/* Legs */}
        {[-4.5, -1.5, 1.5, 4.5].map((x) => (
          <mesh key={x} position={[x, 0.1, 0]}>
            <boxGeometry args={[0.15, 0.3, 0.9]} />
            <meshStandardMaterial color="#5e4430" />
          </mesh>
        ))}
        <Text position={[0, 1.1, -0.8]} fontSize={0.42} color="#e6ecf4" anchorX="center">Feeding Area</Text>
      </group>

      {/* Scanning station: kiosk with antenna, pulsing light, RFID pad */}
      <group position={[8, 0, -8]}>
        <mesh position={[0, 1.05, 0]} castShadow>
          <boxGeometry args={[1.3, 2.1, 1.3]} />
          <meshStandardMaterial color="#2f3a49" metalness={0.4} roughness={0.5} />
        </mesh>
        <mesh position={[0, 2.3, 0]}>
          <sphereGeometry args={[0.28, 16, 14]} />
          <meshStandardMaterial color="#4f8ef7" emissive="#4f8ef7" emissiveIntensity={1.2} />
        </mesh>
        {/* Antenna */}
        <mesh position={[0.5, 2.6, 0]}>
          <cylinderGeometry args={[0.02, 0.02, 1.2, 6]} />
          <meshStandardMaterial color="#9aa7b8" metalness={0.6} />
        </mesh>
        <mesh position={[0.5, 3.25, 0]}>
          <sphereGeometry args={[0.06]} />
          <meshStandardMaterial color="#e5534b" emissive="#e5534b" emissiveIntensity={1.5} />
        </mesh>
        {/* RFID reader pad on the ground */}
        <mesh position={[0, 0.05, 1.2]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.7, 24]} />
          <meshStandardMaterial color="#3d4c60" emissive="#4f8ef7" emissiveIntensity={0.25} />
        </mesh>
        <Text position={[0, 2.95, 0]} fontSize={0.36} color="#9fc0ff" anchorX="center">Scan Station</Text>
      </group>

      {/* Water tank */}
      <group position={[10.5, 0, -3]}>
        <mesh position={[0, 0.9, 0]} castShadow>
          <cylinderGeometry args={[0.8, 0.8, 1.8, 16]} />
          <meshStandardMaterial color="#8d99a6" metalness={0.3} roughness={0.6} />
        </mesh>
        <mesh position={[0, 1.85, 0]}>
          <coneGeometry args={[0.85, 0.4, 16]} />
          <meshStandardMaterial color="#6d7a86" metalness={0.3} />
        </mesh>
      </group>

      {/* Fence: posts + two rails on all four sides. Paddock enlarged so the
          30-goat grid (±8.5 × ±5.5) fits comfortably inside. */}
      {useMemo(() => {
        const W = 36, D = 24;
        const elems: React.ReactNode[] = [];
        const rails: Array<[number, number, number]> = [];
        for (let i = 0; i <= 14; i++) {
          const x = -W / 2 + (i * W) / 14;
          rails.push([x, -D / 2, 0]);          // front
          rails.push([x, D / 2, 0]);           // back
        }
        for (let i = 1; i < 9; i++) {
          const z = -D / 2 + (i * D) / 9;
          rails.push([-W / 2, z, Math.PI / 2]);
          rails.push([W / 2, z, Math.PI / 2]);
        }
        for (const [px, pz, rot] of rails) {
          elems.push(
            <mesh key={`p${px}-${pz}`} position={[px, 0.55, pz]} castShadow>
              <boxGeometry args={[0.14, 1.1, 0.14]} />
              <meshStandardMaterial color="#8a6a48" roughness={0.95} />
            </mesh>
          );
          elems.push(
            <mesh key={`r1${px}-${pz}`} position={[px, 0.75, pz]} rotation={[0, rot, 0]}>
              <boxGeometry args={[0.05, 0.08, 1.6]} />
              <meshStandardMaterial color="#a08050" />
            </mesh>
          );
        }
        return elems;
      }, [])}
      {/* Horizontal rails along all four sides */}
      <mesh position={[0, 0.75, -12]}><boxGeometry args={[36, 0.09, 0.06]} /><meshStandardMaterial color="#a08050" /></mesh>
      <mesh position={[0, 0.4, -12]}><boxGeometry args={[36, 0.09, 0.06]} /><meshStandardMaterial color="#a08050" /></mesh>
      <mesh position={[0, 0.75, 12]}><boxGeometry args={[36, 0.09, 0.06]} /><meshStandardMaterial color="#a08050" /></mesh>
      <mesh position={[0, 0.4, 12]}><boxGeometry args={[36, 0.09, 0.06]} /><meshStandardMaterial color="#a08050" /></mesh>
      <mesh position={[-18, 0.75, 0]}><boxGeometry args={[0.06, 0.09, 24]} /><meshStandardMaterial color="#a08050" /></mesh>
      <mesh position={[-18, 0.4, 0]}><boxGeometry args={[0.06, 0.09, 24]} /><meshStandardMaterial color="#a08050" /></mesh>
      <mesh position={[18, 0.75, 0]}><boxGeometry args={[0.06, 0.09, 24]} /><meshStandardMaterial color="#a08050" /></mesh>
      <mesh position={[18, 0.4, 0]}><boxGeometry args={[0.06, 0.09, 24]} /><meshStandardMaterial color="#a08050" /></mesh>

      {/* Grass tufts */}
      {grass.map((g, i) => (
        <mesh key={i} position={[g.x, 0.08, g.z]} rotation={[0, g.r, 0]} scale={g.s}>
          <coneGeometry args={[0.08, 0.22, 5]} />
          <meshStandardMaterial color="#7fb35a" roughness={1} />
        </mesh>
      ))}

      {/* Trees outside the fence */}
      {trees.map((t, i) => (
        <group key={i} position={[t.x, 0, t.z]} scale={t.s}>
          <mesh position={[0, 1.1, 0]} castShadow>
            <cylinderGeometry args={[0.18, 0.26, 2.2, 8]} />
            <meshStandardMaterial color="#5e4430" roughness={1} />
          </mesh>
          <mesh position={[0, 2.6, 0]} castShadow>
            <sphereGeometry args={[1.15, 12, 10]} />
            <meshStandardMaterial color="#4d8a42" roughness={1} />
          </mesh>
          <mesh position={[0.5, 2.1, 0.3]}>
            <sphereGeometry args={[0.7, 10, 8]} />
            <meshStandardMaterial color="#5a9a4e" roughness={1} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
