import * as THREE from 'three';

export type WeatherType = 'MORNING' | 'RAIN' | 'MONSOON' | 'WINTER' | 'NIGHT' | 'EVENING';

export interface WeatherPreset {
  type: WeatherType;
  label: string;
  sky: number;
  fog: number;
  fogNear: number;
  fogFar: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  cloudColor: number;
  cloudEmissive: number;
  mistColor: number;
  mistOpacity: number;
  rainLevel: number; // 0..1
  wetness: number; // 0..1 (lowers terrain & kart roughness)
  snowActive: boolean;
  nightMode: boolean;
  pollenVisible: boolean;
  headlightsOn: boolean;
  skyZenith: number;
  skyHorizon: number;
  sunPower: number;
  sunOffset: [number, number, number];
}

export const WEATHER_PRESETS: Record<WeatherType, WeatherPreset> = {
  MORNING: {
    type: 'MORNING',
    label: 'MORNING',
    sky: 0x8fb0ca,
    fog: 0xcbd8e2,
    fogNear: 195,
    fogFar: 690,
    sunColor: 0xffe8c0,
    sunIntensity: 2.75,
    hemiSky: 0xbed2e2,
    hemiGround: 0x5c6148,
    hemiIntensity: 0.94,
    rimColor: 0xc4d4e0,
    rimIntensity: 0.46,
    cloudColor: 0xf4f2ec,
    cloudEmissive: 0xdce4ea,
    mistColor: 0xd4dee6,
    mistOpacity: 0.12,
    rainLevel: 0,
    wetness: 0,
    snowActive: false,
    nightMode: false,
    pollenVisible: true,
    headlightsOn: false,
    skyZenith: 0x3b6a9c,
    skyHorizon: 0xd6e1e8,
    sunPower: 1.48,
    sunOffset: [92, 46, 68],
  },
  EVENING: {
    type: 'EVENING',
    label: 'SUNSET',
    sky: 0xc69876,
    fog: 0xd9c0a6,
    fogNear: 180,
    fogFar: 640,
    sunColor: 0xffd2a0,
    sunIntensity: 2.9,
    hemiSky: 0xd9c4b2,
    hemiGround: 0x5d4a38,
    hemiIntensity: 0.9,
    rimColor: 0xd8bea2,
    rimIntensity: 0.52,
    cloudColor: 0xead5be,
    cloudEmissive: 0xcfa072,
    mistColor: 0xddc6b0,
    mistOpacity: 0.16,
    rainLevel: 0,
    wetness: 0,
    snowActive: false,
    nightMode: false,
    pollenVisible: true,
    headlightsOn: false,
    skyZenith: 0x435e80,
    skyHorizon: 0xe6be96,
    sunPower: 1.62,
    sunOffset: [104, 28, 62],
  },
  RAIN: {
    type: 'RAIN',
    label: 'RAIN',
    sky: 0x899aa8,
    fog: 0xaab6c0,
    fogNear: 135,
    fogFar: 480,
    sunColor: 0xe4eaef,
    sunIntensity: 1.55,
    hemiSky: 0xaebbc6,
    hemiGround: 0x475046,
    hemiIntensity: 1.12,
    rimColor: 0xc2cdd6,
    rimIntensity: 0.56,
    cloudColor: 0xb7c2cc,
    cloudEmissive: 0x768694,
    mistColor: 0xbac5ce,
    mistOpacity: 0.34,
    rainLevel: 0.65,
    wetness: 0.78,
    snowActive: false,
    nightMode: false,
    pollenVisible: false,
    headlightsOn: true,
    skyZenith: 0x5c7080,
    skyHorizon: 0xb2bec8,
    sunPower: 0.32,
    sunOffset: [68, 76, 56],
  },
  MONSOON: {
    type: 'MONSOON',
    label: 'MONSOON',
    sky: 0x3b4754,
    fog: 0x515d6b,
    fogNear: 68,
    fogFar: 255,
    sunColor: 0xc2cbd4,
    sunIntensity: 0.96,
    hemiSky: 0x62707f,
    hemiGround: 0x283033,
    hemiIntensity: 0.85,
    rimColor: 0x889cb0,
    rimIntensity: 0.45,
    cloudColor: 0x4e5966,
    cloudEmissive: 0x28313b,
    mistColor: 0x73808e,
    mistOpacity: 0.46,
    rainLevel: 1.0,
    wetness: 1.0,
    snowActive: false,
    nightMode: false,
    pollenVisible: false,
    headlightsOn: true,
    skyZenith: 0x2d3743,
    skyHorizon: 0x596674,
    sunPower: 0.08,
    sunOffset: [54, 72, 48],
  },
  WINTER: {
    type: 'WINTER',
    label: 'SNOW',
    sky: 0xb6c5d1,
    fog: 0xd0d9e0,
    fogNear: 140,
    fogFar: 500,
    sunColor: 0xf4eee6,
    sunIntensity: 1.9,
    hemiSky: 0xccdae5,
    hemiGround: 0x5d646b,
    hemiIntensity: 0.98,
    rimColor: 0xc9d5df,
    rimIntensity: 0.48,
    cloudColor: 0xdfe4e8,
    cloudEmissive: 0xc2cdd6,
    mistColor: 0xd3dbe2,
    mistOpacity: 0.4,
    rainLevel: 0,
    wetness: 0.25,
    snowActive: true,
    nightMode: false,
    pollenVisible: false,
    headlightsOn: false,
    skyZenith: 0x637a8e,
    skyHorizon: 0xd5dee5,
    sunPower: 0.72,
    sunOffset: [80, 48, 62],
  },
  NIGHT: {
    type: 'NIGHT',
    label: 'NIGHT',
    sky: 0x0f192d,
    fog: 0x1a263f,
    fogNear: 82,
    fogFar: 320,
    sunColor: 0xa6c1e0,
    sunIntensity: 0.72,
    hemiSky: 0x263f70,
    hemiGround: 0x141b28,
    hemiIntensity: 0.56,
    rimColor: 0x7398c4,
    rimIntensity: 0.42,
    cloudColor: 0x222c3c,
    cloudEmissive: 0x141c29,
    mistColor: 0x24365c,
    mistOpacity: 0.28,
    rainLevel: 0,
    wetness: 0,
    snowActive: false,
    nightMode: true,
    pollenVisible: false,
    headlightsOn: true,
    skyZenith: 0x0c1426,
    skyHorizon: 0x202d47,
    sunPower: 0.14,
    sunOffset: [-64, 62, -52],
  },
};

export const WEATHER_LIST: WeatherType[] = [
  'MORNING',
  'EVENING',
  'RAIN',
  'MONSOON',
  'WINTER',
  'NIGHT',
];

export function pickRandomWeather(): WeatherType {
  return WEATHER_LIST[Math.floor(Math.random() * WEATHER_LIST.length)];
}

interface SplashRipple {
  mesh: THREE.Mesh;
  active: boolean;
  age: number;
  maxAge: number;
}

const RAIN_COUNT = 260;
const SNOW_COUNT = 240;
const STAR_COUNT = 220;
const RIPPLE_POOL_SIZE = 28;
const VOLUME_W = 54;
const VOLUME_H = 26;

export class WeatherSystem {
  private scene: THREE.Scene;
  private active: WeatherType = 'MORNING';

  // Angled falling rain streaks (LineSegments recycled tightly around camera)
  private rainLines: THREE.LineSegments;
  private rainPositions: Float32Array;
  private rainOffsets: Float32Array;

  // Expanding ground/pond splash ripples
  private ripples: SplashRipple[] = [];
  private rippleCursor = 0;
  private rippleSpawnTimer = 0;
  private rippleGeo: THREE.RingGeometry;
  private rippleMat: THREE.MeshBasicMaterial;

  // Fluffy swaying snowflakes
  private snowPoints: THREE.Points;
  private snowPositions: Float32Array;
  private snowSeeds: Float32Array;

  // Twinkling overhead starfield (Night mode)
  private starPoints: THREE.Points;
  private starMat: THREE.PointsMaterial;

  // Monsoon thunder & lightning timer
  private thunderTimer = 9;
  private lightningFlash = 0;
  private time = 0;
  private rainCount: number;
  private snowCount: number;
  private ripplePoolSize: number;

  constructor(scene: THREE.Scene, isMobile = false) {
    this.scene = scene;
    this.rainCount = isMobile ? Math.round(RAIN_COUNT * 0.55) : RAIN_COUNT;
    this.snowCount = isMobile ? Math.round(SNOW_COUNT * 0.55) : SNOW_COUNT;
    this.ripplePoolSize = isMobile ? Math.round(RIPPLE_POOL_SIZE * 0.5) : RIPPLE_POOL_SIZE;

    // 1. Rain streaks (1 single LineSegments draw call)
    this.rainPositions = new Float32Array(this.rainCount * 2 * 3);
    this.rainOffsets = new Float32Array(this.rainCount * 3);
    for (let i = 0; i < this.rainCount; i++) {
      this.rainOffsets[i * 3] = (Math.random() - 0.5) * VOLUME_W;
      this.rainOffsets[i * 3 + 1] = Math.random() * VOLUME_H;
      this.rainOffsets[i * 3 + 2] = (Math.random() - 0.5) * VOLUME_W;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    scene.add(this.rainLines);

    // 2. Pooled ground & pond splash ripples
    this.rippleGeo = new THREE.RingGeometry(0.18, 0.34, 14);
    this.rippleGeo.rotateX(-Math.PI / 2);
    this.rippleMat = new THREE.MeshBasicMaterial({
      color: 0xf0f9ff,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (let i = 0; i < this.ripplePoolSize; i++) {
      const mat = this.rippleMat.clone();
      const mesh = new THREE.Mesh(this.rippleGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.ripples.push({ mesh, active: false, age: 0, maxAge: 0.38 });
    }

    // 3. Drifting fluffy snowflakes (1 single Points draw call)
    this.snowPositions = new Float32Array(this.snowCount * 3);
    this.snowSeeds = new Float32Array(this.snowCount);
    for (let i = 0; i < this.snowCount; i++) {
      this.snowPositions[i * 3] = (Math.random() - 0.5) * VOLUME_W;
      this.snowPositions[i * 3 + 1] = Math.random() * VOLUME_H;
      this.snowPositions[i * 3 + 2] = (Math.random() - 0.5) * VOLUME_W;
      this.snowSeeds[i] = Math.random() * Math.PI * 2;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    const snowCanvas = document.createElement('canvas');
    snowCanvas.width = 32;
    snowCanvas.height = 32;
    const sCtx = snowCanvas.getContext('2d')!;
    const sGrad = sCtx.createRadialGradient(16, 16, 1, 16, 16, 15);
    sGrad.addColorStop(0, 'rgba(255,255,255,0.9)');
    sGrad.addColorStop(0.5, 'rgba(226,232,240,0.45)');
    sGrad.addColorStop(1, 'rgba(226,232,240,0)');
    sCtx.fillStyle = sGrad;
    sCtx.fillRect(0, 0, 32, 32);
    const snowTex = new THREE.CanvasTexture(snowCanvas);
    const snowMat = new THREE.PointsMaterial({
      color: 0xffffff,
      map: snowTex,
      size: 0.48,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      alphaTest: 0.02,
    });
    this.snowPoints = new THREE.Points(snowGeo, snowMat);
    this.snowPoints.frustumCulled = false;
    this.snowPoints.visible = false;
    scene.add(this.snowPoints);

    // 4. Twinkling Night starfield dome (1 single Points draw call)
    const starPos = new Float32Array(STAR_COUNT * 3);
    for (let i = 0; i < STAR_COUNT; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42; // upper sky hemisphere
      const r = 340;
      starPos[i * 3] = Math.cos(theta) * Math.sin(phi) * r;
      starPos[i * 3 + 1] = Math.cos(phi) * r + 40;
      starPos[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starMat = new THREE.PointsMaterial({
      color: 0xfef9c3,
      size: 2.1,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      fog: false,
    });
    this.starPoints = new THREE.Points(starGeo, this.starMat);
    this.starPoints.visible = false;
    scene.add(this.starPoints);
  }

  public setWeather(type: WeatherType): void {
    this.active = type;
    const preset = WEATHER_PRESETS[type];
    this.rainLines.visible = preset.rainLevel > 0;
    this.snowPoints.visible = preset.snowActive;
    this.starPoints.visible = preset.nightMode;
    if (preset.rainLevel <= 0) {
      for (const r of this.ripples) {
        r.active = false;
        r.mesh.visible = false;
      }
    }
    if (type === 'MONSOON') {
      this.thunderTimer = 5 + Math.random() * 5;
    }
  }

  public getWeather(): WeatherType {
    return this.active;
  }

  public getPreset(): WeatherPreset {
    return WEATHER_PRESETS[this.active];
  }

  /**
   * Updates weather particles tightly around the camera.
   * Returns { lightningFlash, thunderTriggered } for Monsoon sky flashes & SFX.
   */
  public update(
    dt: number,
    camX: number,
    camZ: number,
    getHeightFn: (x: number, z: number) => number
  ): { lightningFlash: number; thunderTriggered: boolean } {
    this.time += dt;
    const preset = WEATHER_PRESETS[this.active];
    let thunderTriggered = false;

    // 1. Rain streaks & ground splash ripples
    if (preset.rainLevel > 0) {
      const fallSpeed = 32 + preset.rainLevel * 18;
      const windX = preset.type === 'MONSOON' ? 6.5 : 3.2;
      const streakLen = preset.type === 'MONSOON' ? 2.3 : 1.7;

      const activeCount = Math.floor(this.rainCount * preset.rainLevel);
      for (let i = 0; i < this.rainCount; i++) {
        const ox = this.rainOffsets[i * 3];
        let oy = this.rainOffsets[i * 3 + 1];
        const oz = this.rainOffsets[i * 3 + 2];

        oy -= fallSpeed * dt;
        if (oy < 0) oy += VOLUME_H;
        this.rainOffsets[i * 3 + 1] = oy;

        const base = i * 6;
        if (i < activeCount) {
          const wx = camX + ox;
          const wz = camZ + oz;
          this.rainPositions[base] = wx;
          this.rainPositions[base + 1] = oy;
          this.rainPositions[base + 2] = wz;
          this.rainPositions[base + 3] = wx - windX * 0.08;
          this.rainPositions[base + 4] = oy + streakLen;
          this.rainPositions[base + 5] = wz;
        } else {
          this.rainPositions[base + 1] = -999;
          this.rainPositions[base + 4] = -999;
        }
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;

      // Spawn expanding ground/pond splash ripples
      this.rippleSpawnTimer -= dt;
      if (this.rippleSpawnTimer <= 0) {
        this.rippleSpawnTimer = preset.type === 'MONSOON' ? 0.032 : 0.055;
        const r = this.ripples[this.rippleCursor];
        this.rippleCursor = (this.rippleCursor + 1) % this.ripplePoolSize;
        const rx = camX + (Math.random() - 0.5) * 44;
        const rz = camZ + (Math.random() - 0.5) * 44;
        const ry = Math.max(-0.08, getHeightFn(rx, rz)) + 0.09;
        r.active = true;
        r.age = 0;
        r.maxAge = 0.34 + Math.random() * 0.14;
        r.mesh.position.set(rx, ry, rz);
        r.mesh.scale.setScalar(0.5);
        r.mesh.visible = true;
      }

      // Monsoon thunder + lightning flash
      if (this.active === 'MONSOON') {
        this.thunderTimer -= dt;
        if (this.thunderTimer <= 0) {
          this.thunderTimer = 9 + Math.random() * 9;
          this.lightningFlash = 0.9;
          thunderTriggered = true;
        }
      }
    }

    // Update splash ripples
    for (const r of this.ripples) {
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.maxAge) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const t = r.age / r.maxAge;
      r.mesh.scale.setScalar(0.6 + t * 2.8);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.55;
    }

    // 2. Fluffy drifting snowflakes
    if (preset.snowActive) {
      for (let i = 0; i < this.snowCount; i++) {
        const s = this.snowSeeds[i];
        let sx = this.snowPositions[i * 3];
        let sy = this.snowPositions[i * 3 + 1];
        let sz = this.snowPositions[i * 3 + 2];

        sy -= (3.2 + (i % 5) * 0.55) * dt;
        sx += Math.sin(this.time * 1.1 + s) * 1.8 * dt;
        sz += Math.cos(this.time * 0.8 + s) * 1.4 * dt;

        if (sy < 0) sy += VOLUME_H;
        // Wrap around camera horizontally
        if (sx < camX - VOLUME_W / 2) sx += VOLUME_W;
        if (sx > camX + VOLUME_W / 2) sx -= VOLUME_W;
        if (sz < camZ - VOLUME_W / 2) sz += VOLUME_W;
        if (sz > camZ + VOLUME_W / 2) sz -= VOLUME_W;

        this.snowPositions[i * 3] = sx;
        this.snowPositions[i * 3 + 1] = sy;
        this.snowPositions[i * 3 + 2] = sz;
      }
      this.snowPoints.geometry.attributes.position.needsUpdate = true;
    }

    // 3. Gentle star twinkle at Night
    if (preset.nightMode) {
      this.starMat.opacity = 0.72 + Math.sin(this.time * 2.2) * 0.22;
      this.starPoints.rotation.y += dt * 0.004;
    }

    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.8);
    }

    return { lightningFlash: this.lightningFlash, thunderTriggered };
  }

  public dispose(): void {
    this.scene.remove(this.rainLines);
    this.rainLines.geometry.dispose();
    (this.rainLines.material as THREE.Material).dispose();
    for (const r of this.ripples) {
      this.scene.remove(r.mesh);
      (r.mesh.material as THREE.Material).dispose();
    }
    this.rippleGeo.dispose();
    this.rippleMat.dispose();
    this.scene.remove(this.snowPoints);
    this.snowPoints.geometry.dispose();
    (this.snowPoints.material as THREE.Material).dispose();
    this.scene.remove(this.starPoints);
    this.starPoints.geometry.dispose();
    this.starMat.dispose();
  }
}
