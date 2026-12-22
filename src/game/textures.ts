import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Generates seamless procedural PBR maps (Albedo + Bump + Roughness) for
 * natural meadow grass with organic tufts and subtle earthy dirt patches.
 * Zero checkerboard, zero external downloads.
 */
export function createMeadowGrassPBR(repeatX = 12, repeatY = 12): PBRTextureSet {
  const size = 512;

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

  // Rich healthy daylight meadow base (no checkerboard!)
  aCtx.fillStyle = '#48a84f';
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // High roughness default for grass
  rCtx.fillStyle = '#e0e0e0';
  rCtx.fillRect(0, 0, size, size);

  // Soft sunlit & shaded meadow variation clouds (wrapped across edges)
  for (let i = 0; i < 64; i++) {
    const x = hash(i * 1.13) * size;
    const y = hash(i * 2.17) * size;
    const rad = 28 + hash(i * 3.07) * 68;
    const isLight = i % 3 === 0;
    const isDirt = i % 9 === 0;

    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + rad < 0 || x + ox - rad > size || y + oy + rad < 0 || y + oy - rad > size) continue;
        const g = aCtx.createRadialGradient(x + ox, y + oy, 4, x + ox, y + oy, rad);
        if (isDirt) {
          g.addColorStop(0, 'rgba(132, 108, 72, 0.28)');
          g.addColorStop(1, 'rgba(132, 108, 72, 0)');
        } else if (isLight) {
          g.addColorStop(0, 'rgba(148, 224, 96, 0.24)');
          g.addColorStop(1, 'rgba(148, 224, 96, 0)');
        } else {
          g.addColorStop(0, 'rgba(34, 112, 52, 0.22)');
          g.addColorStop(1, 'rgba(34, 112, 52, 0)');
        }
        aCtx.fillStyle = g;
        aCtx.beginPath();
        aCtx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        aCtx.fill();

        if (isDirt) {
          const rg = rCtx.createRadialGradient(x + ox, y + oy, 4, x + ox, y + oy, rad);
          rg.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
          rg.addColorStop(1, 'rgba(255, 255, 255, 0)');
          rCtx.fillStyle = rg;
          rCtx.beginPath();
          rCtx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
          rCtx.fill();
        }
      }
    }
  }

  // Crisp micro grass blades & organic grain across all 3 maps
  for (let i = 0; i < 2400; i++) {
    const gx = hash(i * 4.31) * size;
    const gy = hash(i * 5.73) * size;
    const gh = 4 + hash(i * 6.11) * 7;
    const tilt = (hash(i * 7.29) - 0.5) * 3.2;

    const shade = hash(i * 8.43);
    aCtx.strokeStyle =
      shade < 0.35
        ? 'rgba(38, 128, 54, 0.42)'
        : shade < 0.72
          ? 'rgba(98, 198, 86, 0.38)'
          : 'rgba(168, 232, 108, 0.36)';
    aCtx.lineWidth = 1.4;
    aCtx.beginPath();
    aCtx.moveTo(gx, gy);
    aCtx.lineTo(gx + tilt, gy - gh);
    aCtx.stroke();

    bCtx.strokeStyle = shade < 0.5 ? 'rgba(185,185,185,0.45)' : 'rgba(90,90,90,0.4)';
    bCtx.lineWidth = 1.3;
    bCtx.beginPath();
    bCtx.moveTo(gx, gy);
    bCtx.lineTo(gx + tilt, gy - gh);
    bCtx.stroke();
  }

  const configure = (canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 4;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const map = configure(albedoCanvas, true);
  const bumpMap = configure(bumpCanvas, false);
  const roughnessMap = configure(roughCanvas, false);

  return {
    map,
    bumpMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Generates seamless procedural granite / layered rock PBR maps for
 * boulders, pond stones, and valley rim rocks.
 */
export function createRockPBR(): PBRTextureSet {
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

  aCtx.fillStyle = '#8b8d8e';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, size, size);

  // Subtle horizontal sedimentary strata bands
  for (let i = 0; i < 24; i++) {
    const y = (i / 24) * size;
    const h = 4 + hash(i * 2.3) * 10;
    const warm = i % 2 === 0;
    aCtx.fillStyle = warm ? 'rgba(130, 118, 106, 0.25)' : 'rgba(92, 98, 106, 0.22)';
    aCtx.fillRect(0, y, size, h);
    bCtx.fillStyle = warm ? 'rgba(165,165,165,0.28)' : 'rgba(75,75,75,0.25)';
    bCtx.fillRect(0, y, size, h);
  }

  // Granite mineral speckles & craggy crevices
  for (let i = 0; i < 950; i++) {
    const rx = hash(i * 3.17) * size;
    const ry = hash(i * 6.41) * size;
    const rs = 1.2 + hash(i * 9.13) * 4.5;
    const tone = hash(i * 4.77);

    aCtx.fillStyle =
      tone < 0.4 ? 'rgba(65,68,72,0.34)' : tone < 0.8 ? 'rgba(168,164,158,0.28)' : 'rgba(220,218,214,0.26)';
    aCtx.fillRect(rx, ry, rs, rs * 0.75);

    bCtx.fillStyle = tone < 0.45 ? 'rgba(55,55,55,0.45)' : 'rgba(205,205,205,0.38)';
    bCtx.fillRect(rx, ry, rs, rs * 0.75);

    rCtx.fillStyle = tone > 0.78 ? 'rgba(120,120,120,0.45)' : 'rgba(235,235,235,0.4)';
    rCtx.fillRect(rx, ry, rs, rs * 0.75);
  }

  const configure = (canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.anisotropy = 4;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const map = configure(albedoCanvas, true);
  const bumpMap = configure(bumpCanvas, false);
  const roughnessMap = configure(roughCanvas, false);

  return {
    map,
    bumpMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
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

  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(10, 20, 14, 0.56)');
  grad.addColorStop(0.58, 'rgba(10, 20, 14, 0.28)');
  grad.addColorStop(1, 'rgba(10, 20, 14, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}
