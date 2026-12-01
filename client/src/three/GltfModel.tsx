import { Suspense } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";

/**
 * Renders a Blender-authored GLB with an optional flat status tint applied
 * to all meshes (goat status lighting). useGLTF caches each URL, so the GLB
 * is parsed once regardless of how many goats reference it.
 */
function LoadedModel({ url, tint, onClick }: { url: string; tint?: string; onClick?: () => void }) {
  const { scene } = useGLTF(url);
  const cloned = scene.clone(true);
  if (tint) {
    cloned.traverse((obj: THREE.Object3D) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial | undefined;
        if (mat) {
          const m = mat.clone();
          m.emissive = new THREE.Color(tint);
          m.emissiveIntensity = 0.35;
          mesh.material = m;
        }
      }
    });
  }
  return <primitive object={cloned} onClick={onClick} />;
}

export function GltfModel(props: { url: string; tint?: string; onClick?: () => void }) {
  return (
    <Suspense fallback={null}>
      <LoadedModel {...props} />
    </Suspense>
  );
}
