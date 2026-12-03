import { useMemo } from "react";
import * as THREE from "three";
import { Text } from "@react-three/drei";
import { FenceLine } from "./FenceLine";

/**
 * Twin environment: lush tropical pasture with procedural multi-tone grass,
 * a central gravel service avenue with curbs and lanterns, rolling Kedah
 * karst hills, cinematic multi-branched rain trees, coconut palms, boulders
 * with flowering shrubs, floating pollen particles, and the smart RFID gate
 * portal at the south entrance.
 */

/** Multi-tone procedural grass ground. */
function GrassGround() {
  const tex = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 256; canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#55874f";
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 600; i++) {
      ctx.fillStyle = i % 3 === 0 ? "rgba(116,168,98,0.45)" : i % 2 === 0 ? "rgba(65,108,58,0.45)" : "rgba(145,188,112,0.3)";
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(90, 90); // denser repeat so the far ground stays green
    return t;
  }, []);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      {/* Very large so grass always fills the frame to the horizon. */}
      <planeGeometry args={[800, 800]} />
      <meshStandardMaterial map={tex} roughness={0.92} metalness={0.02} />
    </mesh>
  );
}

/** Central gravel avenue with stone curbs and lantern posts. */
function ServiceAvenue() {
  return (
    <group>
      <mesh position={[0, 0.03, 0]} receiveShadow>
        <boxGeometry args={[7.6, 0.06, 62]} />
        <meshStandardMaterial color="#9c8976" roughness={0.95} />
      </mesh>
      {[-3.9, 3.9].map((x) => (
        <mesh key={x} position={[x, 0.07, 0]}>
          <boxGeometry args={[0.25, 0.14, 62]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.8} />
        </mesh>
      ))}
      {/* Lantern posts along the avenue */}
      {[-16, -2, 12].map((lz) =>
        [-4.3, 4.3].map((lx) => (
          <group key={`${lx}-${lz}`} position={[lx, 0, lz]}>
            <mesh position={[0, 1.5, 0]} castShadow>
              <cylinderGeometry args={[0.06, 0.09, 3.0, 8]} />
              <meshStandardMaterial color="#334155" roughness={0.6} metalness={0.3} />
            </mesh>
            <mesh position={[0, 3.1, 0]}>
              <sphereGeometry args={[0.22, 12, 10]} />
              <meshBasicMaterial color="#fde047" />
            </mesh>
          </group>
        ))
      )}
    </group>
  );
}

/** Infinite flat green pasture: the ground plane is the horizon — no hills,
 *  no white sky gap. Everything beyond the farm is grass. */

/** Cinematic multi-branched tropical rain tree (buttress roots + layered canopy). */
function RainTree({ scale, seed }: { scale: number; seed: number }) {
  const bark = <meshStandardMaterial color="#5a3d2b" roughness={0.92} />;
  const darkBark = <meshStandardMaterial color="#472f20" roughness={0.95} />;
  const leafMats = ["#2d5a27", "#3d7334", "#538d42", "#6aa350"].map((c) => (
    <meshStandardMaterial color={c} roughness={0.8} flatShading />
  ));
  const branches = [
    { angle: 0.0, tilt: 0.58, len: 2.3, rad: 1.55 },
    { angle: 1.25, tilt: 0.62, len: 2.1, rad: 1.45 },
    { angle: 2.51, tilt: 0.54, len: 2.4, rad: 1.6 },
    { angle: 3.77, tilt: 0.65, len: 2.0, rad: 1.4 },
    { angle: 5.02, tilt: 0.52, len: 2.2, rad: 1.5 },
  ];
  return (
    <group scale={scale}>
      {/* Buttress roots */}
      {[0, 1, 2, 3].map((r) => {
        const a = (r / 4) * Math.PI * 2 + 0.3;
        return (
          <mesh key={r} position={[Math.cos(a) * 0.38, 0.55, Math.sin(a) * 0.38]} rotation={[Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35]} castShadow>
            <coneGeometry args={[0.32, 1.3, 6]} />
            {darkBark}
          </mesh>
        );
      })}
      {/* Trunks */}
      <mesh position={[0, 1.15, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.38, 0.56, 2.3, 9]} />
        {bark}
      </mesh>
      <mesh position={[0.06, 2.95, -0.04]} rotation={[0, 0, -0.06]} castShadow>
        <cylinderGeometry args={[0.28, 0.39, 1.8, 8]} />
        {bark}
      </mesh>
      {/* Branches + canopy clusters */}
      {branches.map((bs, bIdx) => {
        const tipY = Math.cos(bs.tilt) * bs.len;
        const tipZ = Math.sin(bs.tilt) * bs.len;
        return (
          <group key={bIdx} position={[0, 3.3, 0]} rotation={[0, bs.angle + (seed % 3) * 0.2, 0]}>
            <mesh position={[0, Math.cos(bs.tilt) * (bs.len * 0.5), Math.sin(bs.tilt) * (bs.len * 0.5)]} rotation={[bs.tilt, 0, 0]} castShadow>
              <cylinderGeometry args={[0.11, 0.21, bs.len, 7]} />
              {bark}
            </mesh>
            <mesh position={[0, tipY + 0.35, tipZ]} scale={[1.22, 0.72, 1.22]} castShadow receiveShadow>
              <icosahedronGeometry args={[bs.rad, 1]} />
              {leafMats[bIdx % 4]}
            </mesh>
            <mesh position={[0.35, tipY + 0.85, tipZ * 0.82]} scale={[1.15, 0.68, 1.15]} castShadow>
              <icosahedronGeometry args={[bs.rad * 0.72, 1]} />
              {leafMats[(bIdx + 2) % 4]}
            </mesh>
          </group>
        );
      })}
      {/* Central umbrella crown */}
      <mesh position={[0, 5.25, 0]} scale={[1.35, 0.68, 1.35]} castShadow>
        <icosahedronGeometry args={[2.1, 1]} />
        {leafMats[2]}
      </mesh>
      <mesh position={[0.2, 5.85, 0.15]} scale={[1.2, 0.6, 1.2]}>
        <icosahedronGeometry args={[1.4, 1]} />
        {leafMats[3]}
      </mesh>
    </group>
  );
}

/** Malaysian coconut palm: curved ringed trunk, coconuts, arching fronds. */
function CoconutPalm({ scale, rotY }: { scale: number; rotY: number }) {
  const trunk = <meshStandardMaterial color="#7a6048" roughness={0.9} />;
  const ring = <meshStandardMaterial color="#5e4733" roughness={0.95} />;
  const frond = <meshStandardMaterial color="#488236" roughness={0.72} side={THREE.DoubleSide} />;
  const segments = useMemo(() => {
    const segs: Array<{ x: number; y: number; tilt: number; even: boolean }> = [];
    let curX = 0, curY = 0;
    for (let i = 0; i < 9; i++) {
      const t = i / 9;
      const tilt = Math.sin(t * Math.PI * 0.85) * 0.16;
      segs.push({ x: curX, y: curY + 0.31, tilt, even: i % 2 === 0 });
      curX += Math.sin(tilt) * 0.62 * 0.85;
      curY += Math.cos(tilt) * 0.62 * 0.96;
    }
    return { segs, crownX: curX, crownY: curY };
  }, []);
  return (
    <group scale={scale} rotation={[0, rotY, 0]}>
      {segments.segs.map((s, i) => (
        <mesh key={i} position={[s.x, s.y, 0]} rotation={[0, 0, -s.tilt]} castShadow>
          <cylinderGeometry args={[0.16, 0.18, 0.62, 8]} />
          {s.even ? trunk : ring}
        </mesh>
      ))}
      <group position={[segments.crownX, segments.crownY, 0]}>
        {/* Coconuts */}
        {[0, 1, 2, 3].map((c) => {
          const a = (c / 4) * Math.PI * 2;
          return (
            <mesh key={c} position={[Math.cos(a) * 0.22, -0.12, Math.sin(a) * 0.22]}>
              <sphereGeometry args={[0.16, 8, 8]} />
              <meshStandardMaterial color="#5c3a1e" roughness={0.7} />
            </mesh>
          );
        })}
        {/* 10 arching fronds */}
        {Array.from({ length: 10 }).map((_, f) => {
          const layerPitch = f % 2 === 0 ? 0.25 : 0.48;
          return (
            <group key={f} rotation={[0, (f / 10) * Math.PI * 2, 0]}>
              <group rotation={[layerPitch, 0, 0]}>
                <mesh position={[0, 0.12, 0.58]} rotation={[-0.18, 0, 0]} castShadow>
                  <boxGeometry args={[0.36, 0.04, 1.15]} />
                  {frond}
                </mesh>
                <mesh position={[0, 0.14, 1.72]} rotation={[0.24, 0, 0]} castShadow>
                  <boxGeometry args={[0.58, 0.03, 1.25]} />
                  {frond}
                </mesh>
                <mesh position={[0, -0.22, 2.65]} rotation={[Math.PI / 2 + 0.58, 0, 0]} scale={[1, 1, 0.22]} castShadow>
                  <coneGeometry args={[0.28, 1.05, 4]} />
                  {frond}
                </mesh>
              </group>
            </group>
          );
        })}
      </group>
    </group>
  );
}

/** Boulder + flowering shrub cluster. */
function RockShrubCluster({ seed }: { seed: number }) {
  const flowerColors = ["#f43f5e", "#f59e0b", "#ec4899", "#a855f7"];
  return (
    <group>
      <mesh position={[0, 0.35, 0]} castShadow>
        <dodecahedronGeometry args={[0.75, 0]} />
        <meshStandardMaterial color="#78716c" roughness={0.9} flatShading />
      </mesh>
      <mesh position={[0.8, 0.25, 0.3]} castShadow>
        <dodecahedronGeometry args={[0.4, 0]} />
        <meshStandardMaterial color="#78716c" roughness={0.9} flatShading />
      </mesh>
      <mesh position={[-0.6, 0.3, 0.5]} scale={[1.2, 0.75, 1.2]} castShadow>
        <dodecahedronGeometry args={[0.55, 1]} />
        <meshStandardMaterial color="#3f7a38" roughness={0.8} flatShading />
      </mesh>
      <mesh position={[-0.6, 0.75, 0.5]}>
        <sphereGeometry args={[0.12, 8, 8]} />
        <meshStandardMaterial color={flowerColors[seed % flowerColors.length]} roughness={0.6} />
      </mesh>
    </group>
  );
}

/** Floating pollen / firefly particles. */
function PollenParticles() {
  const geo = useMemo(() => {
    const count = 90;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 70;
      pos[i * 3 + 1] = 0.8 + Math.random() * 8.5;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 60;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);
  return (
    <points geometry={geo}>
      <pointsMaterial color="#fef08a" size={0.22} transparent opacity={0.75} />
    </points>
  );
}

/** Smart RFID + thermal gate portal at the south entrance (twin's gate). */
function SmartGatePortal() {
  return (
    <group position={[0, 0, 23.5]}>
      {[-3.6, 3.6].map((x) => (
        <mesh key={x} position={[x, 2.2, 0]} castShadow>
          <boxGeometry args={[0.45, 4.4, 0.45]} />
          <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.6} />
        </mesh>
      ))}
      {/* Crossbeam with scanning LEDs */}
      <mesh position={[0, 4.35, 0]} castShadow>
        <boxGeometry args={[7.8, 0.55, 0.65]} />
        <meshStandardMaterial color="#2a7b7e" roughness={0.3} metalness={0.3} />
      </mesh>
      {[-2.2, 0, 2.2].map((lx) => (
        <mesh key={lx} position={[lx, 4.35, 0.36]}>
          <sphereGeometry args={[0.09, 10, 10]} />
          <meshBasicMaterial color="#ef4444" />
        </mesh>
      ))}
      {/* Gate banner */}
      <mesh position={[0, 5.1, 0]}>
        <boxGeometry args={[7.4, 1.0, 0.1]} />
        <meshStandardMaterial color="#13363a" roughness={0.7} />
      </mesh>
      <Text position={[0, 5.15, 0.09]} fontSize={0.44} color="#ffffff" anchorX="center" outlineWidth={0.01} outlineColor="#2dd4bf">
        CapriGuard Smart Gate
      </Text>
      <Text position={[0, 4.75, 0.09]} fontSize={0.2} color="#5eead4" anchorX="center">
        FARM001 · RFID + Thermal Portal
      </Text>
      {/* CLOSED gate: two SOLID timber+steel leaves fully spanning the 6m
          opening between the portal pillars — unmistakably shut. */}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 3.45, 0, 0]}>
          {/* Solid thick leaf filling the half-opening */}
          <mesh position={[-side * 1.6, 1.05, 0]} castShadow>
            <boxGeometry args={[3.2, 2.1, 0.22]} />
            <meshStandardMaterial color="#9c7c59" roughness={0.85} />
          </mesh>
          {/* Three horizontal steel rails */}
          {[1.8, 1.05, 0.35].map((y) => (
            <mesh key={y} position={[-side * 1.6, y, 0.13]} castShadow>
              <boxGeometry args={[3.1, 0.13, 0.06]} />
              <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.6} />
            </mesh>
          ))}
          {/* Diagonal brace */}
          <mesh position={[-side * 1.6, 1.05, 0.13]} rotation={[0, 0, side * 0.58]} castShadow>
            <boxGeometry args={[3.6, 0.12, 0.06]} />
            <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.6} />
          </mesh>
          {/* Vertical pickets */}
          {[-1.25, -0.7, -0.15, 0.4, 0.95, 1.35].map((px) => (
            <mesh key={px} position={[-side * 1.6 + px * side, 1.05, 0.15]} castShadow>
              <boxGeometry args={[0.14, 2.0, 0.05]} />
              <meshStandardMaterial color="#8a6e54" roughness={0.85} />
            </mesh>
          ))}
        </group>
      ))}
      {/* Centre latch bar joining the two closed leaves */}
      <mesh position={[0, 1.05, 0.14]} castShadow>
        <boxGeometry args={[0.5, 0.16, 0.1]} />
        <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.6} />
      </mesh>
    </group>
  );
}

export function FarmEnvironment() {
  const grassTufts = useMemo(() => {
    const rnd = (s: number) => {
      let a = s >>> 0;
      return () => {
        a |= 0; a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    };
    const r = rnd(42);
    return Array.from({ length: 60 }, () => ({
      x: (r() - 0.5) * 48, z: (r() - 0.5) * 44, s: 0.8 + r() * 0.8, rot: r() * Math.PI,
    }));
  }, []);

  const rainTrees: Array<[number, number, number, number]> = [
    [-32, -24, 1.15, 0], [-34, -8, 1.0, 1], [-33, 10, 1.2, 2], [-31, 24, 0.95, 3],
    [32, -24, 1.1, 4], [34, -8, 1.22, 5], [33, 10, 1.05, 6], [31, 24, 1.12, 7],
    [-19, -28, 1.25, 8], [19, -28, 1.18, 9], [-8, -29, 0.92, 10], [8, -29, 1.04, 11],
  ];
  const palms: Array<[number, number, number, number]> = [
    [-28, -16, 1.05, 0.4], [-29, 2, 1.15, -0.3], [-27, 19, 0.95, 0.8],
    [28, -16, 1.1, 2.7], [29, 2, 1.0, 3.4], [27, 19, 1.12, 2.3],
    [-14, 27, 1.08, 1.2], [14, 27, 1.04, 1.9], [-24, -27, 0.95, 0.5], [24, -27, 1.1, 2.5],
  ];
  const rocks: Array<[number, number]> = [
    [-28, -22], [28, -22], [-29, 14], [29, 14], [-11, 26], [11, 26], [-27, -4], [27, -4],
  ];

  return (
    <group>
      <GrassGround />
      <ServiceAvenue />
      {rainTrees.map(([x, z, s, seed], i) => (
        <group key={`rt${i}`} position={[x, 0, z]} rotation={[0, (i * 1.7) % (Math.PI * 2), 0]}>
          <RainTree scale={s} seed={seed} />
        </group>
      ))}
      {palms.map(([x, z, s, rotY], i) => (
        <group key={`p${i}`} position={[x, 0, z]}>
          <CoconutPalm scale={s} rotY={rotY} />
        </group>
      ))}
      {rocks.map(([x, z], i) => (
        <group key={`r${i}`} position={[x, 0, z]}>
          <RockShrubCluster seed={i} />
        </group>
      ))}
      <SmartGatePortal />

      {/* Grass tufts */}
      {grassTufts.map((g, i) => (
        <mesh key={i} position={[g.x, 0.08, g.z]} rotation={[0, g.rot, 0]} scale={g.s}>
          <coneGeometry args={[0.08, 0.22, 5]} />
          <meshStandardMaterial color="#7fb35a" roughness={1} />
        </mesh>
      ))}
      <PollenParticles />

      {/* Outer perimeter: twin bounds ±26.5 × ±23.5 with south gate opening. */}
      <FenceLine start={{ x: -26.5, z: -23.5 }} end={{ x: 26.5, z: -23.5 }} postSpacing={2.5} />
      <FenceLine start={{ x: -26.5, z: 23.5 }} end={{ x: -26.5, z: -23.5 }} postSpacing={2.5} />
      <FenceLine start={{ x: 26.5, z: -23.5 }} end={{ x: 26.5, z: 23.5 }} postSpacing={2.5} />
      {/* South side split around the 6m gate opening (portal sits in it). */}
      <FenceLine start={{ x: -26.5, z: 23.5 }} end={{ x: -3.9, z: 23.5 }} postSpacing={2.5} />
      <FenceLine start={{ x: 3.9, z: 23.5 }} end={{ x: 26.5, z: 23.5 }} postSpacing={2.5} />
    </group>
  );
}
