import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Generates a tileable tangent-space normal map from a grayscale bump canvas
 * using Sobel gradients so surfaces catch realistic specular/diffuse grazing light.
 */
function buildNormalCanvasFromBump(bumpCanvas: HTMLCanvasElement, strength = 2.6): HTMLCanvasElement {
  const size = bumpCanvas.width;
  const bCtx = bumpCanvas.getContext('2d')!;
  const src = bCtx.getImageData(0, 0, size, size).data;

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const nCtx = normalCanvas.getContext('2d')!;
  const out = nCtx.createImageData(size, size);
  const dst = out.data;

  const sample = (x: number, y: number): number => {
    const wx = (x + size) % size;
    const wy = (y + size) % size;
    return src[(wy * size + wx) * 4] / 255;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);
      const dZ = 1.0 / strength;

      const invLen = 1.0 / Math.hypot(dX, dY, dZ);
      const nx = (-dX * invLen) * 0.5 + 0.5;
      const ny = (-dY * invLen) * 0.5 + 0.5;
      const nz = (dZ * invLen) * 0.5 + 0.5;

      const idx = (y * size + x) * 4;
      dst[idx] = Math.round(nx * 255);
      dst[idx + 1] = Math.round(ny * 255);
      dst[idx + 2] = Math.round(nz * 255);
      dst[idx + 3] = 255;
    }
  }

  nCtx.putImageData(out, 0, 0);
  return normalCanvas;
}

function finalizeTextureSet(
  albedoCanvas: HTMLCanvasElement,
  bumpCanvas: HTMLCanvasElement,
  roughCanvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  normalStrength = 2.6,
  anisotropy = 4
): PBRTextureSet {
  const normalCanvas = buildNormalCanvasFromBump(bumpCanvas, normalStrength);
  const isMobile =
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 768);
  const effAniso = isMobile ? Math.min(2, anisotropy) : anisotropy;

  const configure = (canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = effAniso;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const map = configure(albedoCanvas, true);
  const normalMap = configure(normalCanvas, false);
  const roughnessMap = configure(roughCanvas, false);
  // Reuse normalMap in unused bumpMap field to save ~25% GPU VRAM across all PBR sets
  const bumpMap = normalMap;

  return {
    map,
    normalMap,
    bumpMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Natural photorealistic forest meadow turf (desaturated olive/forest greens,
 * warm soil patches, moss variation, micro blades, Sobel normal map).
 */
export function createMeadowGrassPBR(repeatX = 14, repeatY = 14): PBRTextureSet {
  const size = 256;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  // Natural sunlit countryside meadow base (real sage-olive green, NOT neon, NOT muddy)
  aCtx.fillStyle = '#6c8c4a';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#7e7e7e';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);

  // Seamless organic moss, loam dirt, dry grass & shadow variation patches
  for (let i = 0; i < 88; i++) {
    const x = hash(i * 1.13) * size;
    const y = hash(i * 2.17) * size;
    const rad = 24 + hash(i * 3.07) * 76;
    const mode = i % 5;

    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + rad < 0 || x + ox - rad > size || y + oy + rad < 0 || y + oy - rad > size) continue;
        const g = aCtx.createRadialGradient(x + ox, y + oy, 3, x + ox, y + oy, rad);
        if (mode === 0) {
          // Loam earth / packed trail patch
          g.addColorStop(0, 'rgba(98, 82, 58, 0.34)');
          g.addColorStop(1, 'rgba(98, 82, 58, 0)');
        } else if (mode === 1) {
          // Sun-warmed dry straw grass
          g.addColorStop(0, 'rgba(116, 114, 62, 0.28)');
          g.addColorStop(1, 'rgba(116, 114, 62, 0)');
        } else if (mode === 2) {
          // Deep shaded mossy turf
          g.addColorStop(0, 'rgba(42, 62, 32, 0.30)');
          g.addColorStop(1, 'rgba(42, 62, 32, 0)');
        } else {
          // Healthy sunlit alpine grass
          g.addColorStop(0, 'rgba(84, 112, 52, 0.24)');
          g.addColorStop(1, 'rgba(84, 112, 52, 0)');
        }
        aCtx.fillStyle = g;
        aCtx.beginPath();
        aCtx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        aCtx.fill();

        const bg = bCtx.createRadialGradient(x + ox, y + oy, 3, x + ox, y + oy, rad);
        bg.addColorStop(0, mode === 0 ? 'rgba(92,92,92,0.34)' : 'rgba(154,154,154,0.22)');
        bg.addColorStop(1, 'rgba(128,128,128,0)');
        bCtx.fillStyle = bg;
        bCtx.beginPath();
        bCtx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        bCtx.fill();

        if (mode === 0) {
          // Damp soil slightly less rough than grass blades
          const rg = rCtx.createRadialGradient(x + ox, y + oy, 4, x + ox, y + oy, rad);
          rg.addColorStop(0, 'rgba(175, 175, 175, 0.5)');
          rg.addColorStop(1, 'rgba(220, 220, 220, 0)');
          rCtx.fillStyle = rg;
          rCtx.beginPath();
          rCtx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
          rCtx.fill();
        }
      }
    }
  }

  // Dense fine micro grass blades + pebble specks
  for (let i = 0; i < 4200; i++) {
    const gx = hash(i * 4.31) * size;
    const gy = hash(i * 5.73) * size;
    const gh = 3.5 + hash(i * 6.11) * 7.5;
    const tilt = (hash(i * 7.29) - 0.5) * 3.8;
    const shade = hash(i * 8.43);

    aCtx.strokeStyle =
      shade < 0.28
        ? 'rgba(66, 92, 42, 0.5)'
        : shade < 0.62
          ? 'rgba(104, 134, 64, 0.46)'
          : shade < 0.88
            ? 'rgba(138, 158, 82, 0.42)'
            : 'rgba(168, 154, 96, 0.38)';
    aCtx.lineWidth = 1.15;
    aCtx.beginPath();
    aCtx.moveTo(gx, gy);
    aCtx.lineTo(gx + tilt, gy - gh);
    aCtx.stroke();

    bCtx.strokeStyle = shade < 0.5 ? 'rgba(205,205,205,0.48)' : 'rgba(65,65,65,0.42)';
    bCtx.lineWidth = 1.1;
    bCtx.beginPath();
    bCtx.moveTo(gx, gy);
    bCtx.lineTo(gx + tilt, gy - gh);
    bCtx.stroke();
  }

  // Tiny scattered grit & mineral pebbles
  for (let i = 0; i < 240; i++) {
    const px = hash(i * 11.7) * size;
    const py = hash(i * 13.3) * size;
    const ps = 0.8 + hash(i * 17.9) * 2.1;
    aCtx.fillStyle = i % 2 === 0 ? 'rgba(128,120,108,0.45)' : 'rgba(74,66,58,0.45)';
    aCtx.fillRect(px, py, ps, ps);
    bCtx.fillStyle = 'rgba(235,235,235,0.6)';
    bCtx.fillRect(px, py, ps, ps);
  }

  return finalizeTextureSet(albedoCanvas, bumpCanvas, roughCanvas, repeatX, repeatY, 2.8);
}

/**
 * Craggy layered granite / basalt rock with mineral flecks & normal-mapped strata.
 */
export function createRockPBR(repeatX = 2, repeatY = 2): PBRTextureSet {
  const size = 256;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  aCtx.fillStyle = '#9e978a';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#cfcfcf';
  rCtx.fillRect(0, 0, size, size);

  // Horizontal weathered sedimentary strata bands & dark fracture lines
  for (let i = 0; i < 32; i++) {
    const y = (i / 32) * size;
    const h = 3 + hash(i * 2.3) * 11;
    const tone = i % 3;
    aCtx.fillStyle =
      tone === 0 ? 'rgba(92, 84, 74, 0.34)' : tone === 1 ? 'rgba(64, 68, 72, 0.3)' : 'rgba(128, 122, 114, 0.25)';
    aCtx.fillRect(0, y, size, h);
    bCtx.fillStyle = tone === 0 ? 'rgba(182,182,182,0.34)' : 'rgba(54,54,54,0.35)';
    bCtx.fillRect(0, y, size, h);
  }

  // Angular fractures
  aCtx.strokeStyle = 'rgba(32, 30, 28, 0.52)';
  bCtx.strokeStyle = 'rgba(20, 20, 20, 0.72)';
  for (let i = 0; i < 24; i++) {
    const sx = hash(i * 7.1) * size;
    const sy = hash(i * 9.3) * size;
    const len = 18 + hash(i * 5.7) * 44;
    const ang = (hash(i * 11.1) - 0.5) * 1.4;
    aCtx.lineWidth = 1.2 + hash(i * 3.3) * 1.8;
    bCtx.lineWidth = aCtx.lineWidth + 0.5;
    aCtx.beginPath();
    aCtx.moveTo(sx, sy);
    aCtx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    aCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(sx, sy);
    bCtx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    bCtx.stroke();
  }

  // Fine mineral grain & subtle lichen patches
  for (let i = 0; i < 1600; i++) {
    const rx = hash(i * 3.17) * size;
    const ry = hash(i * 6.41) * size;
    const rs = 1.0 + hash(i * 9.13) * 4.2;
    const tone = hash(i * 4.77);

    aCtx.fillStyle =
      tone < 0.35
        ? 'rgba(46,48,50,0.38)'
        : tone < 0.76
          ? 'rgba(136,130,122,0.3)'
          : tone < 0.94
            ? 'rgba(182,176,168,0.28)'
            : 'rgba(82,98,64,0.32)';
    aCtx.fillRect(rx, ry, rs, rs * 0.72);
    bCtx.fillStyle = tone < 0.45 ? 'rgba(42,42,42,0.48)' : 'rgba(218,218,218,0.4)';
    bCtx.fillRect(rx, ry, rs, rs * 0.72);
    rCtx.fillStyle = tone > 0.8 ? 'rgba(110,110,110,0.42)' : 'rgba(235,235,235,0.42)';
    rCtx.fillRect(rx, ry, rs, rs * 0.72);
  }

  return finalizeTextureSet(albedoCanvas, bumpCanvas, roughCanvas, repeatX, repeatY, 3.6);
}

/**
 * Deeply furrowed conifer / oak bark PBR maps for realistic tree trunks & fallen logs.
 */
export function createBarkPBR(repeatX = 1, repeatY = 2): PBRTextureSet {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  aCtx.fillStyle = '#6b5039';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#606060';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e6e6e6';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 480; i++) {
    const x = hash(i * 2.13) * size;
    const y = hash(i * 4.71) * size;
    const w = 2 + hash(i * 3.19) * 6.5;
    const h = 18 + hash(i * 5.37) * 58;
    const shade = hash(i * 7.11);

    aCtx.fillStyle =
      shade < 0.35
        ? 'rgba(34, 24, 18, 0.56)'
        : shade < 0.78
          ? 'rgba(84, 64, 46, 0.45)'
          : 'rgba(110, 92, 70, 0.34)';
    aCtx.fillRect(x, y, w, h);

    bCtx.fillStyle = shade < 0.38 ? 'rgba(26,26,26,0.6)' : 'rgba(210,210,210,0.48)';
    bCtx.fillRect(x, y, w, h);
  }

  // Subtle vertical mossy highlights
  for (let i = 0; i < 36; i++) {
    const mx = hash(i * 9.1) * size;
    const my = hash(i * 11.7) * size;
    const rad = 8 + hash(i * 13.9) * 18;
    const g = aCtx.createRadialGradient(mx, my, 1, mx, my, rad);
    g.addColorStop(0, 'rgba(66, 86, 48, 0.32)');
    g.addColorStop(1, 'rgba(66, 86, 48, 0)');
    aCtx.fillStyle = g;
    aCtx.beginPath();
    aCtx.arc(mx, my, rad, 0, Math.PI * 2);
    aCtx.fill();
  }

  return finalizeTextureSet(albedoCanvas, bumpCanvas, roughCanvas, repeatX, repeatY, 4.2);
}

/**
 * Weathered architectural concrete / worn tarmac PBR maps for ramps, bridges & ruins.
 */
export function createConcretePBR(repeatX = 2, repeatY = 2, darkTarmac = false): PBRTextureSet {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  aCtx.fillStyle = darkTarmac ? '#56595e' : '#b5afa4';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = darkTarmac ? '#bdbdbd' : '#d2d2d2';
  rCtx.fillRect(0, 0, size, size);

  // Subtle grime & aggregate mottling
  for (let i = 0; i < 42; i++) {
    const x = hash(i * 3.1) * size;
    const y = hash(i * 5.7) * size;
    const rad = 16 + hash(i * 7.3) * 44;
    const g = aCtx.createRadialGradient(x, y, 2, x, y, rad);
    const dark = i % 2 === 0;
    g.addColorStop(0, dark ? 'rgba(24,26,28,0.2)' : 'rgba(180,176,168,0.16)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    aCtx.fillStyle = g;
    aCtx.beginPath();
    aCtx.arc(x, y, rad, 0, Math.PI * 2);
    aCtx.fill();

    const rg = rCtx.createRadialGradient(x, y, 2, x, y, rad);
    rg.addColorStop(0, dark ? 'rgba(155,155,155,0.45)' : 'rgba(235,235,235,0.4)');
    rg.addColorStop(1, 'rgba(200,200,200,0)');
    rCtx.fillStyle = rg;
    rCtx.beginPath();
    rCtx.arc(x, y, rad, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Fine stone aggregate grain
  for (let i = 0; i < 2600; i++) {
    const gx = hash(i * 1.91) * size;
    const gy = hash(i * 3.47) * size;
    const gs = 0.9 + hash(i * 6.03) * 2.2;
    const v = hash(i * 8.17);
    aCtx.fillStyle = v < 0.5 ? 'rgba(20,22,25,0.24)' : 'rgba(215,212,204,0.18)';
    aCtx.fillRect(gx, gy, gs, gs);
    bCtx.fillStyle = v < 0.5 ? 'rgba(85,85,85,0.45)' : 'rgba(195,195,195,0.45)';
    bCtx.fillRect(gx, gy, gs, gs);
  }

  if (!darkTarmac) {
    // Architectural panel seams
    aCtx.strokeStyle = 'rgba(42,40,38,0.34)';
    aCtx.lineWidth = 2;
    bCtx.strokeStyle = 'rgba(30,30,30,0.65)';
    bCtx.lineWidth = 2.5;
    aCtx.strokeRect(2, 2, size - 4, size - 4);
    bCtx.strokeRect(2, 2, size - 4, size - 4);
    aCtx.beginPath();
    aCtx.moveTo(0, size / 2);
    aCtx.lineTo(size, size / 2);
    aCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, size / 2);
    bCtx.lineTo(size, size / 2);
    bCtx.stroke();
  }

  return finalizeTextureSet(albedoCanvas, bumpCanvas, roughCanvas, repeatX, repeatY, 2.2);
}

/**
 * Off-road deep knobby chevron rubber tire tread PBR texture set.
 */
export function createTireTreadPBR(): PBRTextureSet {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  aCtx.fillStyle = '#141517';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#282828';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e5e5e5';
  rCtx.fillRect(0, 0, size, size);

  // Raised aggressive chevron off-road lugs
  const rows = 8;
  const rowH = size / rows;
  for (let i = 0; i < rows; i++) {
    const y = i * rowH;
    aCtx.fillStyle = '#26282c';
    bCtx.fillStyle = '#f0f0f0';
    rCtx.fillStyle = '#bebebe';
    // Left angled lug
    aCtx.beginPath();
    aCtx.moveTo(12, y + 6);
    aCtx.lineTo(size * 0.46, y + rowH * 0.62);
    aCtx.lineTo(size * 0.46, y + rowH * 0.9);
    aCtx.lineTo(12, y + rowH * 0.34);
    aCtx.closePath();
    aCtx.fill();
    bCtx.beginPath();
    bCtx.moveTo(12, y + 6);
    bCtx.lineTo(size * 0.46, y + rowH * 0.62);
    bCtx.lineTo(size * 0.46, y + rowH * 0.9);
    bCtx.lineTo(12, y + rowH * 0.34);
    bCtx.closePath();
    bCtx.fill();
    // Right staggered lug
    aCtx.beginPath();
    aCtx.moveTo(size - 12, y + rowH * 0.34);
    aCtx.lineTo(size * 0.54, y + rowH * 0.9);
    aCtx.lineTo(size * 0.54, y + rowH * 0.62);
    aCtx.lineTo(size - 12, y + 6);
    aCtx.closePath();
    aCtx.fill();
    bCtx.beginPath();
    bCtx.moveTo(size - 12, y + rowH * 0.34);
    bCtx.lineTo(size * 0.54, y + rowH * 0.9);
    bCtx.lineTo(size * 0.54, y + rowH * 0.62);
    bCtx.lineTo(size - 12, y + 6);
    bCtx.closePath();
    bCtx.fill();
    // Center rib blocks
    aCtx.fillRect(size * 0.46, y + 4, size * 0.08, rowH * 0.52);
    bCtx.fillRect(size * 0.46, y + 4, size * 0.08, rowH * 0.52);
  }

  // Subtle dusty sidewall/groove grit
  for (let i = 0; i < 420; i++) {
    const x = hash(i * 4.1) * size;
    const y = hash(i * 8.3) * size;
    aCtx.fillStyle = 'rgba(116, 102, 82, 0.16)';
    aCtx.fillRect(x, y, 2, 2);
  }

  return finalizeTextureSet(albedoCanvas, bumpCanvas, roughCanvas, 1, 3, 4.5);
}

/**
 * Brushed riveted combat gunmetal steel PBR texture set for vehicle armor & bullbars.
 */
export function createBrushedSteelPBR(repeatX = 1, repeatY = 1): PBRTextureSet {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  aCtx.fillStyle = '#3a3f46';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#6c6c6c';
  rCtx.fillRect(0, 0, size, size);

  // Horizontal brushed grain & faint combat scratches
  for (let i = 0; i < 360; i++) {
    const y = hash(i * 3.17) * size;
    const w = 40 + hash(i * 7.21) * 180;
    const x = hash(i * 5.13) * size;
    const bright = hash(i * 9.41) > 0.55;
    aCtx.fillStyle = bright ? 'rgba(155,165,178,0.12)' : 'rgba(18,20,24,0.18)';
    aCtx.fillRect(x, y, w, 1.2);
    rCtx.fillStyle = bright ? 'rgba(70,70,70,0.22)' : 'rgba(160,160,160,0.2)';
    rCtx.fillRect(x, y, w, 1.4);
  }

  // Welded panel edges + corner rivets
  aCtx.strokeStyle = 'rgba(20, 22, 26, 0.55)';
  aCtx.lineWidth = 3;
  aCtx.strokeRect(4, 4, size - 8, size - 8);
  bCtx.strokeStyle = 'rgba(40,40,40,0.65)';
  bCtx.lineWidth = 3;
  bCtx.strokeRect(4, 4, size - 8, size - 8);

  const rivets = [18, size * 0.34, size * 0.66, size - 18];
  for (const pos of rivets) {
    for (const [rx, ry] of [[pos, 14], [pos, size - 14], [14, pos], [size - 14, pos]]) {
      aCtx.fillStyle = '#5c6470';
      aCtx.beginPath();
      aCtx.arc(rx, ry, 3.8, 0, Math.PI * 2);
      aCtx.fill();
      bCtx.fillStyle = '#f2f2f2';
      bCtx.beginPath();
      bCtx.arc(rx, ry, 3.8, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  return finalizeTextureSet(albedoCanvas, bumpCanvas, roughCanvas, repeatX, repeatY, 2.4);
}

/**
 * Tileable dual-octave water ripple normal map for realistic sky/sun specular reflections.
 */
export function createWaterNormalMap(): THREE.CanvasTexture {
  const size = 256;
  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const ctx = bump.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const w1 = Math.sin(u * 4 + v * 2) * 0.36;
      const w2 = Math.cos(u * 3 - v * 5 + 1.2) * 0.28;
      const w3 = Math.sin(u * 8 + v * 7 - 0.7) * 0.16;
      const w4 = Math.cos(u * 6 - v * 9 + 2.4) * 0.12;
      const val = THREE.MathUtils.clamp(0.5 + (w1 + w2 + w3 + w4) * 0.45, 0, 1);
      const byte = Math.round(val * 255);
      const idx = (y * size + x) * 4;
      data[idx] = byte;
      data[idx + 1] = byte;
      data[idx + 2] = byte;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const normalCanvas = buildNormalCanvasFromBump(bump, 2.1);
  const tex = new THREE.CanvasTexture(normalCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

/**
 * Soft radial sprite texture for realistic smoke puffs, muzzle flash, fire embers, and steam.
 */
export function createSoftParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.38, 'rgba(255,255,255,0.72)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.18)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft radial contact-shadow / ambient-occlusion texture placed right beneath every kart
 * so vehicles always feel firmly grounded on grass, dirt, and sloped hills.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(5, 10, 8, 0.72)');
  grad.addColorStop(0.55, 'rgba(5, 10, 8, 0.36)');
  grad.addColorStop(1, 'rgba(5, 10, 8, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  return new THREE.CanvasTexture(canvas);
}

/**
 * Realistic conifer pine-needle spray alpha cutout texture for lush layered tree boughs.
 */
export function createPineNeedleTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Subtle woody center twig
  ctx.strokeStyle = 'rgba(52, 38, 24, 0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.96);
  ctx.lineTo(size * 0.5, size * 0.08);
  ctx.stroke();

  // Radiating layered evergreen needle sprays
  for (let i = 0; i < 64; i++) {
    const t = i / 64;
    const baseY = size * (0.9 - t * 0.8);
    const spread = (1 - t * 0.72) * size * 0.44;
    const dir = i % 2 === 0 ? -1 : 1;
    const len = spread * (0.72 + hash(i * 3.1) * 0.36);
    const tipY = baseY - len * (0.35 + t * 0.35);
    const tone = hash(i * 5.7);
    ctx.strokeStyle =
      tone < 0.35 ? '#1b3520' : tone < 0.75 ? '#2c4f2b' : '#43693a';
    ctx.lineWidth = 2.6 + (1 - t) * 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(size * 0.5, baseY);
    ctx.lineTo(size * 0.5 + dir * len, tipY);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Seamless packed dirt / loam soil PBR texture set for worn kart tracks & paths.
 */
export function createDirtPBR(repeatX = 16, repeatY = 16): PBRTextureSet {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  aCtx.fillStyle = '#8b7355';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dedede';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 46; i++) {
    const x = hash(i * 1.7) * size;
    const y = hash(i * 3.1) * size;
    const rad = 16 + hash(i * 5.3) * 40;
    const dark = i % 2 === 0;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + rad < 0 || x + ox - rad > size || y + oy + rad < 0 || y + oy - rad > size) continue;
        const g = aCtx.createRadialGradient(x + ox, y + oy, 2, x + ox, y + oy, rad);
        g.addColorStop(0, dark ? 'rgba(92, 72, 48, 0.34)' : 'rgba(164, 140, 106, 0.28)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        aCtx.fillStyle = g;
        aCtx.beginPath();
        aCtx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        aCtx.fill();
      }
    }
  }

  for (let i = 0; i < 1800; i++) {
    const px = hash(i * 2.9) * size;
    const py = hash(i * 4.3) * size;
    const ps = 0.8 + hash(i * 6.7) * 2.4;
    const t = hash(i * 9.1);
    aCtx.fillStyle = t < 0.38 ? 'rgba(68, 52, 34, 0.45)' : t < 0.8 ? 'rgba(138, 114, 82, 0.35)' : 'rgba(176, 158, 132, 0.38)';
    aCtx.fillRect(px, py, ps, ps);
    bCtx.fillStyle = t < 0.45 ? 'rgba(64,64,64,0.45)' : 'rgba(196,196,196,0.45)';
    bCtx.fillRect(px, py, ps, ps);
  }

  return finalizeTextureSet(albedoCanvas, bumpCanvas, roughCanvas, repeatX, repeatY, 2.5, 2);
}

/**
 * Seamless damp dark-brown mud / silt PBR texture set (wet sheen puddles around pond).
 */
export function createMudPBR(repeatX = 14, repeatY = 14): PBRTextureSet {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  aCtx.fillStyle = '#5a4633';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#7a7a7a';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#8e8e8e';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 42; i++) {
    const x = hash(i * 2.1) * size;
    const y = hash(i * 3.9) * size;
    const rad = 14 + hash(i * 6.1) * 38;
    const wet = i % 3 === 0;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + rad < 0 || x + ox - rad > size || y + oy + rad < 0 || y + oy - rad > size) continue;
        const g = aCtx.createRadialGradient(x + ox, y + oy, 2, x + ox, y + oy, rad);
        g.addColorStop(0, wet ? 'rgba(56, 44, 30, 0.48)' : 'rgba(116, 92, 66, 0.28)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        aCtx.fillStyle = g;
        aCtx.beginPath();
        aCtx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        aCtx.fill();

        if (wet) {
          const rg = rCtx.createRadialGradient(x + ox, y + oy, 2, x + ox, y + oy, rad);
          rg.addColorStop(0, 'rgba(42, 42, 42, 0.72)');
          rg.addColorStop(1, 'rgba(140, 140, 140, 0)');
          rCtx.fillStyle = rg;
          rCtx.beginPath();
          rCtx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
          rCtx.fill();
        }
      }
    }
  }

  for (let i = 0; i < 1200; i++) {
    const px = hash(i * 3.7) * size;
    const py = hash(i * 5.9) * size;
    const ps = 1.0 + hash(i * 7.3) * 2.5;
    aCtx.fillStyle = i % 2 === 0 ? 'rgba(42,32,22,0.4)' : 'rgba(108,86,62,0.32)';
    aCtx.fillRect(px, py, ps, ps * 0.8);
    bCtx.fillStyle = i % 2 === 0 ? 'rgba(52,52,52,0.5)' : 'rgba(182,182,182,0.38)';
    bCtx.fillRect(px, py, ps, ps * 0.8);
  }

  return finalizeTextureSet(albedoCanvas, bumpCanvas, roughCanvas, repeatX, repeatY, 2.2, 2);
}

/**
 * Seamless crushed stone gravel PBR texture set for hill flanks, ramp aprons & track edges.
 */
export function createGravelPBR(repeatX = 18, repeatY = 18): PBRTextureSet {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  aCtx.fillStyle = '#8d887e';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e8e8e8';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2400; i++) {
    const px = hash(i * 4.13) * size;
    const py = hash(i * 7.29) * size;
    const rx = 1.4 + hash(i * 2.57) * 3.8;
    const ry = 1.1 + hash(i * 5.83) * 2.8;
    const tone = hash(i * 9.31);
    aCtx.fillStyle =
      tone < 0.25
        ? '#5f5c55'
        : tone < 0.55
          ? '#8a857b'
          : tone < 0.85
            ? '#aba59a'
            : '#c4bfb4';
    aCtx.fillRect(px, py, rx, ry);
    bCtx.fillStyle = tone < 0.35 ? '#424242' : tone < 0.72 ? '#989898' : '#e4e4e4';
    bCtx.fillRect(px, py, rx, ry);
  }

  return finalizeTextureSet(albedoCanvas, bumpCanvas, roughCanvas, repeatX, repeatY, 3.8, 2);
}

/**
 * Natural weathered granite rock with olive moss pockets for buried boulders & outcrops.
 */
export function createMossyRockPBR(repeatX = 2, repeatY = 2): PBRTextureSet {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  aCtx.fillStyle = '#8b867b';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);

  // Layered rock strata & hairline cracks
  for (let i = 0; i < 28; i++) {
    const y = (i / 28) * size;
    const h = 4 + hash(i * 2.1) * 11;
    aCtx.fillStyle = i % 2 === 0 ? 'rgba(104, 98, 88, 0.32)' : 'rgba(156, 150, 140, 0.24)';
    aCtx.fillRect(0, y, size, h);
    bCtx.fillStyle = i % 2 === 0 ? 'rgba(64,64,64,0.34)' : 'rgba(192,192,192,0.32)';
    bCtx.fillRect(0, y, size, h);
  }

  // Organic damp moss & lichen patches
  for (let i = 0; i < 34; i++) {
    const mx = hash(i * 6.3) * size;
    const my = hash(i * 8.9) * size;
    const rad = 10 + hash(i * 4.7) * 26;
    const g = aCtx.createRadialGradient(mx, my, 2, mx, my, rad);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(84, 106, 56, 0.52)' : 'rgba(108, 122, 68, 0.42)');
    g.addColorStop(1, 'rgba(84, 106, 56, 0)');
    aCtx.fillStyle = g;
    aCtx.beginPath();
    aCtx.arc(mx, my, rad, 0, Math.PI * 2);
    aCtx.fill();
  }

  // Fine mineral grain
  for (let i = 0; i < 1400; i++) {
    const rx = hash(i * 3.17) * size;
    const ry = hash(i * 6.41) * size;
    const rs = 1.0 + hash(i * 9.13) * 3.4;
    const tone = hash(i * 4.77);
    aCtx.fillStyle = tone < 0.35 ? 'rgba(54,52,48,0.34)' : tone < 0.78 ? 'rgba(148,142,132,0.28)' : 'rgba(194,188,176,0.24)';
    aCtx.fillRect(rx, ry, rs, rs * 0.72);
    bCtx.fillStyle = tone < 0.45 ? 'rgba(48,48,48,0.45)' : 'rgba(212,212,212,0.4)';
    bCtx.fillRect(rx, ry, rs, rs * 0.72);
  }

  return finalizeTextureSet(albedoCanvas, bumpCanvas, roughCanvas, repeatX, repeatY, 3.6, 2);
}

/**
 * Subtle metallic-flake roughness texture (128x128) so automotive clearcoat paint
 * sparkles naturally under directional sunlight and HDRI reflections.
 */
export function createCarPaintFlakeRoughness(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#383838';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 2400; i++) {
    const x = hash(i * 5.13) * size;
    const y = hash(i * 8.47) * size;
    const v = 32 + Math.floor(hash(i * 3.71) * 58);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 1.3, 1.3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}
