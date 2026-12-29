import * as THREE from 'three';

/** Shared wind clock, advanced by the environment update. */
export const windTime = { value: 0 };

const rand = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

function sprigTexture(kind: 'needle' | 'leaf'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#6b5a44';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(128, 256);
  g.lineTo(128, 24);
  g.stroke();
  const n = kind === 'needle' ? 680 : 145;
  for (let i = 0; i < n; i++) {
    const t = rand(i);
    const side = i % 2 ? 1 : -1;
    const tone = 152 + Math.floor(rand(i + 7) * 102);
    const sunEdge = kind === 'leaf' && t > 0.65 ? 16 : 0;
    const color = `rgb(${Math.min(255, tone - 18 + sunEdge)},${Math.min(255, tone + Math.round(sunEdge * 0.6))},${Math.max(40, tone - 48)})`;
    if (kind === 'needle') {
      const y = 18 + t * 228;
      const len = (28 + t * 92) * (0.62 + 0.42 * rand(i + 3));
      g.strokeStyle = color;
      g.lineWidth = 3.2;
      g.beginPath();
      g.moveTo(128, y);
      g.lineTo(128 + side * len, y + 10 + rand(i + 5) * 20);
      g.stroke();
    } else {
      const a = rand(i + 2) * Math.PI * 2;
      const r = Math.sqrt(t) * 108;
      g.fillStyle = color;
      g.beginPath();
      g.ellipse(128 + Math.cos(a) * r, 122 + Math.sin(a) * r, 26, 13, a + rand(i + 9), 0, Math.PI * 2);
      g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

class CardBuilder {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  uv: number[] = [];

  /** Quad with corners a,b (stem end) and c,d (tip end). */
  quad(p: THREE.Vector3[], normal: THREE.Vector3, color: THREE.Color) {
    const uvs = [[0, 0], [1, 0], [0, 1], [1, 1]];
    for (const i of [0, 1, 2, 2, 1, 3]) {
      this.pos.push(p[i].x, p[i].y, p[i].z);
      this.nor.push(normal.x, normal.y, normal.z);
      this.col.push(color.r, color.g, color.b);
      this.uv.push(uvs[i][0], uvs[i][1]);
    }
  }

  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.computeBoundingSphere();
    return geo;
  }
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Whorls of drooping needle boughs around the trunk (optimized 8x5 lush cards for smooth FPS). */
export function buildConiferCanopy(): THREE.BufferGeometry {
  const b = new CardBuilder();
  const tiers = 8;
  for (let t = 0; t < tiers; t++) {
    const h = t / (tiers - 1);
    const y = 2.0 + h * 8.4;
    const len = 4.6 * (1 - h) + 1.15;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + t * 0.95 + rand(t * 9 + i) * 0.48;
      const l = len * (0.85 + rand(t + i * 13) * 0.3);
      const dir = V(Math.cos(a), 0, Math.sin(a));
      const side = V(-dir.z, 0, dir.x).multiplyScalar(l * 0.56);
      const root = V(0, y + 0.65, 0);
      const tip = dir.clone().multiplyScalar(l).setY(y - 0.38 - l * 0.12);
      const color = new THREE.Color(0x344d33).lerp(new THREE.Color(0x789258), h * 0.72 + rand(i + t) * 0.28);
      b.quad(
        [root.clone().sub(side), root.clone().add(side), tip.clone().sub(side), tip.clone().add(side)],
        dir.clone().setY(0.9).normalize(),
        color
      );
    }
  }
  // Leader tip
  for (const s of [V(0.6, 0, 0), V(0, 0, 0.6)]) {
    const base = V(0, 9.8, 0);
    const top = V(0, 11.9, 0);
    b.quad(
      [base.clone().sub(s), base.clone().add(s), top.clone().sub(s), top.clone().add(s)],
      V(0, 1, 0),
      new THREE.Color(0x789258)
    );
  }
  return b.build();
}

/** Leaf clusters scattered through five lush crown lobes (optimized card count for 60 FPS). */
export function buildBroadleafCanopy(): THREE.BufferGeometry {
  const b = new CardBuilder();
  const lobes = [
    [0, 6.4, 0, 3.3], [-2.1, 5.5, 1.1, 2.3], [2.0, 5.6, -1.0, 2.4],
    [0.6, 5.2, 2.1, 2.1], [-0.9, 7.4, -0.7, 2.15],
  ];
  lobes.forEach(([x, y, z, r], li) => {
    const count = Math.round(r * 5.2);
    for (let i = 0; i < count; i++) {
      const k = li * 101 + i;
      const u = rand(k) * 2 - 1;
      const a = rand(k + 1) * Math.PI * 2;
      const q = Math.sqrt(1 - u * u);
      const out = V(q * Math.cos(a), u * 0.78, q * Math.sin(a));
      const depth = 0.55 + rand(k + 2) * 0.45;
      const mid = V(x, y, z).addScaledVector(out, r * depth);
      const right = V(rand(k + 3) - 0.5, rand(k + 4) - 0.5, rand(k + 5) - 0.5).normalize().multiplyScalar(1.38);
      const up = new THREE.Vector3().crossVectors(out, right).normalize().multiplyScalar(1.38);
      const hT = THREE.MathUtils.clamp((mid.y - 3.6) / 5.4, 0, 1);
      const color = new THREE.Color(0x3a4f32).lerp(new THREE.Color(0x889e58), hT * depth);
      b.quad(
        [
          mid.clone().sub(right).sub(up), mid.clone().add(right).sub(up),
          mid.clone().sub(right).add(up), mid.clone().add(right).add(up),
        ],
        out.clone().setY(out.y + 0.35).normalize(),
        color
      );
    }
  });
  return b.build();
}

/** Sways vertices in the vertex shader; motion grows with height above baseY. */
export function addWind(mat: THREE.MeshStandardMaterial, strength: number, baseY: number) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windTime;
    shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float phase = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;
      #else
        float phase = 0.0;
      #endif
      float bend = max(position.y - ${baseY.toFixed(2)}, 0.0) * ${strength.toFixed(3)};
      transformed.x += sin(uWindTime * 1.6 + phase + position.z) * bend;
      transformed.z += cos(uWindTime * 1.2 + phase + position.x) * bend * 0.6;`
    );
    // Keep crown-facing normals on back faces so double-sided cards don't go black
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      `#include <normal_fragment_begin>
      #ifdef DOUBLE_SIDED
        normal *= faceDirection;
      #endif`
    );
  };
  mat.customProgramCacheKey = () => `wind-${strength}-${baseY}`;
}

export function foliageMaterial(kind: 'needle' | 'leaf'): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    map: sprigTexture(kind),
    vertexColors: true,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    roughness: 0.9,
    metalness: 0,
  });
  addWind(mat, 0.018, 3);
  return mat;
}
