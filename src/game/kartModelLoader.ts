import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface LoadedKartGLB {
  scene: THREE.Group;
  bodyNode: THREE.Object3D;
  driverNode: THREE.Object3D | null;
  steeringWheelNode: THREE.Object3D | null;
  wheelFL: THREE.Object3D | null;
  wheelFR: THREE.Object3D | null;
  wheelRL: THREE.Object3D | null;
  wheelRR: THREE.Object3D | null;
  paintMaterials: THREE.MeshPhysicalMaterial[];
}

const DEFAULT_GLB_URL = '/models/kart.glb';
const GLB_MAGIC_BYTES = [0x67, 0x6c, 0x54, 0x46]; // ASCII "glTF"

let cachedTemplate: THREE.Group | null = null;
let loadAttempted = false;
let loadPromise: Promise<boolean> | null = null;

function isValidGLBBuffer(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 12) return false;
  const view = new Uint8Array(buf, 0, 4);
  for (let i = 0; i < 4; i++) {
    if (view[i] !== GLB_MAGIC_BYTES[i]) return false;
  }
  return true;
}

/**
 * Checks if an optional CC0 .glb kart model exists at `/models/kart.glb` without
 * triggering console 404/parse errors when Vite returns index.html SPA fallback.
 */
export function preloadCustomKartGLB(url = DEFAULT_GLB_URL): Promise<boolean> {
  if (loadAttempted) return Promise.resolve(cachedTemplate !== null);
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      const res = await fetch(url, { method: 'GET', cache: 'force-cache' });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || contentType.includes('text/html')) {
        loadAttempted = true;
        return false;
      }
      const buf = await res.arrayBuffer();
      if (!isValidGLBBuffer(buf)) {
        loadAttempted = true;
        return false;
      }
      const loader = new GLTFLoader();
      const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
        loader.parse(buf, '', resolve, reject);
      });
      const root = gltf.scene;
      // Normalize scale to ~3.4m kart length and sit wheels flush on y = 0
      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const maxSpan = Math.max(size.x, size.z, 0.001);
      const scale = 3.45 / maxSpan;
      root.scale.setScalar(scale);
      root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
      cachedTemplate = root;
      loadAttempted = true;
      return true;
    } catch {
      loadAttempted = true;
      return false;
    }
  })();

  return loadPromise;
}

export function hasLoadedKartGLB(): boolean {
  return cachedTemplate !== null;
}

/**
 * Clones the cached CC0 GLB kart template, wires paint/rubber/metal PBR materials,
 * and resolves separate wheel/steering/driver nodes by common naming conventions.
 */
export function instantiateCustomKartGLB(
  paintColor: number,
  flakeRoughMap: THREE.Texture,
  tireNormalMap?: THREE.Texture
): LoadedKartGLB | null {
  if (!cachedTemplate) return null;

  const clone = cachedTemplate.clone(true);
  const paintMaterials: THREE.MeshPhysicalMaterial[] = [];

  let wheelFL: THREE.Object3D | null = null;
  let wheelFR: THREE.Object3D | null = null;
  let wheelRL: THREE.Object3D | null = null;
  let wheelRR: THREE.Object3D | null = null;
  let driverNode: THREE.Object3D | null = null;
  let steeringWheelNode: THREE.Object3D | null = null;
  let bodyNode: THREE.Object3D = clone;

  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x1b1d21,
    roughness: 0.92,
    metalness: 0.03,
    normalMap: tireNormalMap,
    normalScale: new THREE.Vector2(1.1, 1.1),
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x8d96a2,
    roughness: 0.34,
    metalness: 0.88,
    envMapIntensity: 1.25,
  });

  clone.traverse((obj) => {
    const n = obj.name.toLowerCase();
    if (!wheelFL && /(wheel|tire)[_\-\s]*(fl|front[_\-\s]*l|lf)/.test(n)) wheelFL = obj;
    else if (!wheelFR && /(wheel|tire)[_\-\s]*(fr|front[_\-\s]*r|rf)/.test(n)) wheelFR = obj;
    else if (!wheelRL && /(wheel|tire)[_\-\s]*(rl|rear[_\-\s]*l|bl|lr)/.test(n)) wheelRL = obj;
    else if (!wheelRR && /(wheel|tire)[_\-\s]*(rr|rear[_\-\s]*r|br|rr)/.test(n)) wheelRR = obj;
    else if (!driverNode && /driver|pilot|racer|helmet/.test(n)) driverNode = obj;
    else if (!steeringWheelNode && /steer/.test(n)) steeringWheelNode = obj;
    else if (bodyNode === clone && /body|chassis|hull/.test(n)) bodyNode = obj;

    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      const matName = Array.isArray(obj.material)
        ? obj.material.map((m) => m.name).join(' ').toLowerCase()
        : (obj.material?.name || '').toLowerCase();
      const key = `${n} ${matName}`;

      if (/tire|rubber|tyre/.test(key)) {
        obj.material = rubberMat;
      } else if (/metal|chrome|steel|rim|exhaust|brake|rotor|alloy/.test(key)) {
        obj.material = metalMat;
      } else if (/paint|body|chassis|hull|wing|spoiler|fender|hood/.test(key)) {
        const pMat = new THREE.MeshPhysicalMaterial({
          color: paintColor,
          roughness: 0.24,
          roughnessMap: flakeRoughMap,
          metalness: 0.56,
          clearcoat: 1.0,
          clearcoatRoughness: 0.08,
          envMapIntensity: 1.35,
        });
        obj.material = pMat;
        paintMaterials.push(pMat);
      }
    }
  });

  return {
    scene: clone,
    bodyNode,
    driverNode,
    steeringWheelNode,
    wheelFL,
    wheelFR,
    wheelRL,
    wheelRR,
    paintMaterials,
  };
}
