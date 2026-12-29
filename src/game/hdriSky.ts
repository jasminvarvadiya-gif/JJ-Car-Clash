import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import type { WeatherType } from './weather';

export type HdriSkySlot = 'morning' | 'evening' | 'rain';

export interface HdriSkyMetadata {
  slot: HdriSkySlot;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  horizonColor: THREE.Color;
  exposure: number;
  sunIntensity: number;
}

interface LoadedHdriEntry {
  slot: HdriSkySlot;
  equirect: THREE.DataTexture;
  pmremRT: THREE.WebGLRenderTarget;
  meta: HdriSkyMetadata;
}

const TRANSITION_DURATION_SEC = 1.6;
const HDRI_MAGIC_RADIANCE = '#?RADIANCE';
const HDRI_MAGIC_RGBE = '#?RGBE';

export function getHdriSlotForWeather(weather: WeatherType): HdriSkySlot | null {
  if (weather === 'MORNING') return 'morning';
  if (weather === 'EVENING') return 'evening';
  if (weather === 'RAIN' || weather === 'MONSOON' || weather === 'WINTER') return 'rain';
  return null;
}

function hasRgbeHeader(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 10) return false;
  const bytes = new Uint8Array(buffer, 0, Math.min(16, buffer.byteLength));
  let header = '';
  for (let i = 0; i < bytes.length; i++) {
    header += String.fromCharCode(bytes[i]);
  }
  return header.startsWith(HDRI_MAGIC_RADIANCE) || header.startsWith(HDRI_MAGIC_RGBE);
}

/**
 * Samples the parsed HDRI buffer in a fast downsampled pass (<0.5ms) to derive:
 * - Sun direction matching Three.js equirectUv() convention
 * - Softened sun colour tint
 * - Average horizon colour for seamless fog matching
 * - Balanced exposure so bright skies never wash out the scene
 */
function analyzeHdriTexture(
  slot: HdriSkySlot,
  width: number,
  height: number,
  data: Uint16Array | Float32Array | Uint8Array,
  isHalfFloat: boolean
): HdriSkyMetadata {
  const readChan = (idx: number): number => {
    const raw = data[idx];
    return isHalfFloat ? THREE.DataUtils.fromHalfFloat(raw) : raw;
  };

  const stepX = Math.max(1, Math.floor(width / 96));
  const stepY = Math.max(1, Math.floor(height / 48));

  let bestLum = -1;
  let bestU = 0.5;
  let bestV = 0.72;
  let peakR = 1;
  let peakG = 0.96;
  let peakB = 0.88;

  let horizR = 0;
  let horizG = 0;
  let horizB = 0;
  let horizCount = 0;

  let skyLumSum = 0;
  let skyCount = 0;

  for (let row = 0; row < height; row += stepY) {
    // RGBELoader sets flipY = true, so row 0 is the top of the sky (v = 1)
    const v = 1 - (row + 0.5) / height;
    const theta = (v - 0.5) * Math.PI;
    const sinT = Math.sin(theta);

    for (let col = 0; col < width; col += stepX) {
      const idx = (row * width + col) * 4;
      const r = Math.max(0, Math.min(80, readChan(idx)));
      const g = Math.max(0, Math.min(80, readChan(idx + 1)));
      const b = Math.max(0, Math.min(80, readChan(idx + 2)));
      const lum = r * 0.2126 + g * 0.7152 + b * 0.0722;

      if (sinT > 0.08) {
        skyLumSum += Math.min(lum, 6);
        skyCount++;
        if (lum > bestLum) {
          bestLum = lum;
          bestU = (col + 0.5) / width;
          bestV = v;
          peakR = r;
          peakG = g;
          peakB = b;
        }
      }

      if (sinT >= -0.04 && sinT <= 0.14) {
        horizR += Math.min(r, 2.5);
        horizG += Math.min(g, 2.5);
        horizB += Math.min(b, 2.5);
        horizCount++;
      }
    }
  }

  // Exact inverse of Three.js common.glsl equirectUv()
  const phi = (bestU - 0.5) * Math.PI * 2;
  const sunTheta = Math.max(0.24, Math.min(1.18, (bestV - 0.5) * Math.PI));
  const cosT = Math.cos(sunTheta);
  const sunDir = new THREE.Vector3(cosT * Math.cos(phi), Math.sin(sunTheta), cosT * Math.sin(phi)).normalize();

  const maxPeak = Math.max(peakR, peakG, peakB, 0.001);
  const sunColor = new THREE.Color().setRGB(
    THREE.MathUtils.clamp(peakR / maxPeak, 0.65, 1.0),
    THREE.MathUtils.clamp(peakG / maxPeak, 0.58, 1.0),
    THREE.MathUtils.clamp(peakB / maxPeak, 0.46, 1.0),
    THREE.LinearSRGBColorSpace
  );

  const hDiv = Math.max(1, horizCount);
  const horizonColor = new THREE.Color().setRGB(
    THREE.MathUtils.clamp(horizR / hDiv, 0.08, 0.92),
    THREE.MathUtils.clamp(horizG / hDiv, 0.08, 0.92),
    THREE.MathUtils.clamp(horizB / hDiv, 0.08, 0.94),
    THREE.LinearSRGBColorSpace
  );

  const avgLum = skyCount > 0 ? skyLumSum / skyCount : 0.75;
  const targetExposure = THREE.MathUtils.clamp(0.76 / Math.sqrt(Math.max(0.25, avgLum)), 0.72, 1.08);
  const sunIntensity =
    slot === 'rain' ? 1.05 : slot === 'evening' ? 2.45 : 2.35;

  return {
    slot,
    sunDir,
    sunColor,
    horizonColor,
    exposure: slot === 'rain' ? Math.min(targetExposure, 0.96) : targetExposure,
    sunIntensity,
  };
}

/**
 * Loads local Poly Haven CC0 HDRIs from `public/hdri/`, converts them via PMREMGenerator
 * for both `scene.background` and `scene.environment`, handles smooth cross-fade transitions
 * between weather slots, disposes unused textures, and degrades gracefully when missing.
 */
export class HdriSkyManager {
  private readonly scene: THREE.Scene;
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly rgbeLoader = new RGBELoader();
  private readonly isMobile: boolean;

  private activeEntry: LoadedHdriEntry | null = null;
  private pendingEntry: LoadedHdriEntry | null = null;
  private failedSlots = new Set<HdriSkySlot>();
  private requestSeq = 0;

  // Lightweight BackSide cross-fade sphere shown only during active HDRI transitions
  private transitionMesh: THREE.Mesh;
  private transitionMat: THREE.ShaderMaterial;
  private transitionElapsed = 0;
  private transitioning = false;

  constructor(scene: THREE.Scene, pmrem: THREE.PMREMGenerator, isMobile: boolean) {
    this.scene = scene;
    this.pmrem = pmrem;
    this.isMobile = isMobile;
    this.rgbeLoader.setDataType(THREE.HalfFloatType);

    this.transitionMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTexA: { value: null },
        uTexB: { value: null },
        uBlend: { value: 0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D uTexA;
        uniform sampler2D uTexB;
        uniform float uBlend;
        varying vec3 vWorldDir;
        #include <common>
        void main() {
          vec3 dir = normalize(vWorldDir);
          vec2 uv = equirectUv(dir);
          vec4 colA = texture2D(uTexA, uv);
          vec4 colB = texture2D(uTexB, uv);
          gl_FragColor = mix(colA, colB, uBlend);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.transitionMesh = new THREE.Mesh(
      new THREE.SphereGeometry(720, 24, 16),
      this.transitionMat
    );
    this.transitionMesh.visible = false;
    this.transitionMesh.frustumCulled = false;
    this.scene.add(this.transitionMesh);
  }

  public isActive(): boolean {
    return this.activeEntry !== null || this.pendingEntry !== null;
  }

  public getActiveMetadata(): HdriSkyMetadata | null {
    return (this.pendingEntry ?? this.activeEntry)?.meta ?? null;
  }

  private getSlotUrl(slot: HdriSkySlot): string {
    const res = this.isMobile ? '1k' : '2k';
    return `${import.meta.env.BASE_URL}hdri/${slot}_${res}.hdr`;
  }

  private disposeEntry(entry: LoadedHdriEntry | null): void {
    if (!entry) return;
    entry.equirect.dispose();
    entry.pmremRT.dispose();
  }

  /**
   * Loads and transitions to the HDRI matching `weather`.
   * Resolves with extracted metadata on success, or `null` if unavailable (caller keeps fallback sky).
   */
  public async transitionToWeather(weather: WeatherType): Promise<HdriSkyMetadata | null> {
    const slot = getHdriSlotForWeather(weather);
    if (!slot) {
      this.releaseToFallback();
      return null;
    }

    if (this.pendingEntry?.slot === slot) return this.pendingEntry.meta;
    if (!this.pendingEntry && this.activeEntry?.slot === slot) return this.activeEntry.meta;
    if (this.failedSlots.has(slot)) return null;

    const seq = ++this.requestSeq;
    const url = this.getSlotUrl(slot);

    try {
      const res = await fetch(url, { method: 'GET', cache: 'force-cache' });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || contentType.includes('text/html')) {
        this.failedSlots.add(slot);
        return null;
      }

      const buf = await res.arrayBuffer();
      if (seq !== this.requestSeq) return null;
      if (!hasRgbeHeader(buf)) {
        this.failedSlots.add(slot);
        return null;
      }

      const parsed = this.rgbeLoader.parse(buf);
      const rawData = parsed.data as unknown as Uint16Array | Float32Array;
      const tex = new THREE.DataTexture(
        rawData,
        parsed.width,
        parsed.height,
        THREE.RGBAFormat,
        parsed.type
      );
      tex.mapping = THREE.EquirectangularReflectionMapping;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      tex.flipY = true;
      tex.colorSpace = THREE.LinearSRGBColorSpace;
      tex.needsUpdate = true;

      const meta = analyzeHdriTexture(
        slot,
        parsed.width,
        parsed.height,
        rawData,
        parsed.type === THREE.HalfFloatType
      );
      const pmremRT = this.pmrem.fromEquirectangular(tex);
      const entry: LoadedHdriEntry = { slot, equirect: tex, pmremRT, meta };

      if (seq !== this.requestSeq) {
        this.disposeEntry(entry);
        return null;
      }

      if (!this.activeEntry) {
        this.activeEntry = entry;
        this.transitionMesh.visible = false;
        this.transitioning = false;
        this.scene.background = entry.pmremRT.texture;
        this.scene.environment = entry.pmremRT.texture;
        this.scene.backgroundBlurriness = 0;
        this.scene.backgroundIntensity = 1.0;
        return entry.meta;
      }

      // Discard any superseded intermediate transition target cleanly
      if (this.pendingEntry) {
        this.disposeEntry(this.pendingEntry);
        this.pendingEntry = null;
      }

      this.pendingEntry = entry;
      this.transitionMat.uniforms.uTexA.value = this.activeEntry.equirect;
      this.transitionMat.uniforms.uTexB.value = entry.equirect;
      this.transitionMat.uniforms.uBlend.value = 0;
      this.transitionElapsed = 0;
      this.transitioning = true;
      this.transitionMesh.visible = true;
      // Switch environment lighting to the incoming HDRI at the start of the fade
      this.scene.environment = entry.pmremRT.texture;
      return entry.meta;
    } catch {
      this.failedSlots.add(slot);
      return null;
    }
  }

  public update(dt: number): void {
    if (!this.transitioning || !this.pendingEntry) return;
    this.transitionElapsed += dt;
    const t = Math.min(1, this.transitionElapsed / TRANSITION_DURATION_SEC);
    const smooth = t * t * (3 - 2 * t);
    this.transitionMat.uniforms.uBlend.value = smooth;

    if (t >= 1) {
      const finished = this.pendingEntry;
      const old = this.activeEntry;
      this.activeEntry = finished;
      this.pendingEntry = null;
      this.transitioning = false;
      this.transitionMesh.visible = false;
      this.transitionMat.uniforms.uTexA.value = null;
      this.transitionMat.uniforms.uTexB.value = null;
      this.scene.background = finished.pmremRT.texture;
      this.scene.environment = finished.pmremRT.texture;
      this.disposeEntry(old);
    }
  }

  public releaseToFallback(): void {
    this.requestSeq++;
    this.transitioning = false;
    this.transitionMesh.visible = false;
    this.transitionMat.uniforms.uTexA.value = null;
    this.transitionMat.uniforms.uTexB.value = null;
    this.disposeEntry(this.pendingEntry);
    this.disposeEntry(this.activeEntry);
    this.pendingEntry = null;
    this.activeEntry = null;
  }

  public dispose(): void {
    this.releaseToFallback();
    this.scene.remove(this.transitionMesh);
    this.transitionMesh.geometry.dispose();
    this.transitionMat.dispose();
  }
}
