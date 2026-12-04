import { Component, ReactNode, useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

interface ModelBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

interface ModelBoundaryState {
  hasError: boolean;
}

class ModelErrorBoundary extends Component<ModelBoundaryProps, ModelBoundaryState> {
  state: ModelBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ModelBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

const gltfCache = new Map<string, Promise<THREE.Group>>();

function loadCachedGLTF(url: string): Promise<THREE.Group> {
  const existing = gltfCache.get(url);
  if (existing) return existing;

  const loader = new GLTFLoader();
  const promise = new Promise<THREE.Group>((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        // Normalize bounding box to unit scale & center at origin
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const normScale = 1 / maxDim;

        root.position.sub(center);
        const wrapper = new THREE.Group();
        wrapper.add(root);
        wrapper.scale.setScalar(normScale);

        // Optimize materials for smooth 60fps (disable shadow maps and expensive full-scene transmission passes)
        wrapper.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = false;
            obj.receiveShadow = false;
            const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const mat of materials) {
              if (mat instanceof THREE.MeshStandardMaterial) {
                mat.envMapIntensity = 1.25;
              }
              if (mat instanceof THREE.MeshPhysicalMaterial && mat.transmission > 0) {
                mat.transmission = 0;
                mat.dispersion = 0;
                mat.transparent = true;
                mat.opacity = Math.min(mat.opacity || 1, 0.78);
              }
            }
          }
        });

        resolve(wrapper);
      },
      undefined,
      (err) => {
        gltfCache.delete(url);
        reject(err);
      }
    );
  });

  gltfCache.set(url, promise);
  return promise;
}

interface GLTFModelProps {
  url: string;
  scale?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  fallbackColor?: string;
}

function GLTFModelInner({
  url,
  scale = 1,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  fallbackColor = '#8B5CF6',
}: GLTFModelProps) {
  const [sceneGroup, setSceneGroup] = useState<THREE.Group | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    loadCachedGLTF(url)
      .then((loaded) => {
        if (!active) return;
        // Clone so multiple instances can be placed independently
        setSceneGroup(loaded.clone(true));
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [url]);

  const cloned = useMemo(() => sceneGroup, [sceneGroup]);

  if (failed || !cloned) {
    return (
      <mesh position={position} rotation={rotation} scale={scale * 0.45}>
        <octahedronGeometry args={[1, 0]} />
        <meshStandardMaterial
          color={fallbackColor}
          emissive={fallbackColor}
          emissiveIntensity={0.4}
          metalness={0.85}
          roughness={0.2}
          wireframe={!failed}
        />
      </mesh>
    );
  }

  return <primitive object={cloned} position={position} rotation={rotation} scale={scale} />;
}

export function GLTFModel(props: GLTFModelProps) {
  return (
    <ModelErrorBoundary
      fallback={
        <mesh position={props.position} rotation={props.rotation} scale={(props.scale ?? 1) * 0.45}>
          <octahedronGeometry args={[1, 0]} />
          <meshStandardMaterial
            color={props.fallbackColor || '#8B5CF6'}
            metalness={0.85}
            roughness={0.2}
          />
        </mesh>
      }
    >
      <GLTFModelInner {...props} />
    </ModelErrorBoundary>
  );
}
