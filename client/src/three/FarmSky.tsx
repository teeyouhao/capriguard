import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Sky, Cloud, Clouds } from "@react-three/drei";
import * as THREE from "three";

/**
 * Day sky with drifting volumetric clouds. Clouds orbit slowly around the
 * farm; ambient sun via drei Sky.
 */
export function FarmSky() {
  const clouds = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (clouds.current) clouds.current.rotation.y = clock.elapsedTime * 0.01;
  });

  const cloudSpots: [number, number, number, number][] = [
    [-14, 9, -10, 2.6],
    [10, 11, -14, 3.2],
    [16, 8.5, 6, 2.2],
    [-8, 12, 12, 2.8],
    [4, 10.5, -18, 3.6],
    [-18, 9.5, 4, 2.4],
  ];

  return (
    <>
      <Sky sunPosition={[18, 22, 10]} turbidity={5} rayleigh={1.2} inclination={0.52} azimuth={0.25} />
      <group ref={clouds}>
        <Clouds limit={400} material={THREE.MeshLambertMaterial}>
          {cloudSpots.map(([x, y, z, s], i) => (
            <Cloud key={i} seed={i * 37 + 5} position={[x, y, z]} bounds={[5, 1.4, 3]} volume={s}
              color="#ffffff" opacity={0.55} speed={0.12} growth={0.4} fade={120} segments={22} />
          ))}
        </Clouds>
      </group>
    </>
  );
}
