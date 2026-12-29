import * as THREE from 'three';

export type LobbyCameraView = 'home' | 'garage' | 'store' | 'rank' | 'friends';

export const GARAGE_ORIGIN_Y = 140;
export const GARAGE_PLATFORM_TOP_Y = GARAGE_ORIGIN_Y + 0.24;

interface CameraPreset {
  pos: THREE.Vector3;
  look: THREE.Vector3;
}

const CAMERA_PRESETS: Record<LobbyCameraView, CameraPreset> = {
  home: {
    pos: new THREE.Vector3(2.8, GARAGE_PLATFORM_TOP_Y + 2.35, 6.9),
    look: new THREE.Vector3(0, GARAGE_PLATFORM_TOP_Y + 0.95, 0),
  },
  garage: {
    pos: new THREE.Vector3(-4.1, GARAGE_PLATFORM_TOP_Y + 1.55, 4.3),
    look: new THREE.Vector3(0, GARAGE_PLATFORM_TOP_Y + 0.72, 0.2),
  },
  store: {
    pos: new THREE.Vector3(3.4, GARAGE_PLATFORM_TOP_Y + 2.95, -5.6),
    look: new THREE.Vector3(0, GARAGE_PLATFORM_TOP_Y + 0.95, -0.2),
  },
  rank: {
    pos: new THREE.Vector3(0.4, GARAGE_PLATFORM_TOP_Y + 3.4, 9.8),
    look: new THREE.Vector3(0, GARAGE_PLATFORM_TOP_Y + 0.9, 0),
  },
  friends: {
    pos: new THREE.Vector3(0.0, GARAGE_PLATFORM_TOP_Y + 4.0, 11.2),
    look: new THREE.Vector3(0, GARAGE_PLATFORM_TOP_Y + 0.85, -1.2),
  },
};

function createShowroomFloorTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const g = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size * 0.5);
  g.addColorStop(0, '#3a414b');
  g.addColorStop(0.42, '#22272e');
  g.addColorStop(1, '#12151a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Subtle architectural tile seams
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 8; i++) {
    const p = (i / 8) * size;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Isolated 3D racing garage showroom placed at y = 140 (completely clear of all arena geometry,
 * bridges, ramps, hills & particles). Features a slowly rotating hero turntable, recessed LED rings,
 * bay pads for friends' karts, industrial arch ribs, dramatic 3-point studio lighting, and smooth
 * menu-driven camera presets.
 */
export class GarageShowroom {
  public readonly group = new THREE.Group();
  public turntableAngle = 0.25;

  private readonly floorTex: THREE.CanvasTexture;
  private readonly turntableGroup = new THREE.Group();
  private readonly friendBayPads: THREE.Mesh[] = [];
  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.HemisphereLight;
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private readonly lookCurrent = new THREE.Vector3(0, GARAGE_PLATFORM_TOP_Y + 0.95, 0);

  private view: LobbyCameraView = 'home';
  private userOrbitOffset = 0;

  constructor(scene: THREE.Scene, isMobile: boolean) {
    this.group.position.set(0, GARAGE_ORIGIN_Y, 0);
    this.group.visible = false;

    // 1. Dark-slate studio cyclorama dome (masks arena HDRI cleanly only while inside garage)
    const domeGeo = new THREE.SphereGeometry(34, 24, 16);
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vLocal;
        void main() { vLocal = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        varying vec3 vLocal;
        void main() {
          float h = clamp(vLocal.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 low = vec3(0.055, 0.066, 0.084);
          vec3 mid = vec3(0.11, 0.13, 0.165);
          vec3 top = vec3(0.032, 0.04, 0.058);
          vec3 col = h < 0.45 ? mix(low, mid, h / 0.45) : mix(mid, top, (h - 0.45) / 0.55);
          // Subtle warm key glow behind hero side + cool back accent
          float warm = pow(max(dot(vLocal, normalize(vec3(0.4, 0.25, 0.85))), 0.0), 4.0);
          col += vec3(0.24, 0.17, 0.09) * warm * 0.35;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const dome = new THREE.Mesh(domeGeo, domeMat);
    this.group.add(dome);

    // 2. Showroom concrete floor
    this.floorTex = createShowroomFloorTexture();
    const floorGeo = new THREE.CircleGeometry(24, 48);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.floorTex,
      roughness: 0.44,
      metalness: 0.28,
      envMapIntensity: 0.65,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = !isMobile;
    this.group.add(floor);

    // 3. Slowly rotating hero turntable platform
    const platMat = new THREE.MeshStandardMaterial({
      color: 0x262b33,
      roughness: 0.32,
      metalness: 0.72,
      envMapIntensity: 1.15,
    });
    const platTop = new THREE.Mesh(new THREE.CylinderGeometry(3.05, 3.22, 0.24, 40), platMat);
    platTop.position.y = 0.12;
    platTop.receiveShadow = !isMobile;
    this.turntableGroup.add(platTop);

    const rimGlowMat = new THREE.MeshBasicMaterial({
      color: 0xf5c84c,
      transparent: true,
      opacity: 0.82,
    });
    const ledRing = new THREE.Mesh(new THREE.TorusGeometry(3.16, 0.045, 8, 48), rimGlowMat);
    ledRing.rotation.x = Math.PI / 2;
    ledRing.position.y = 0.22;
    this.turntableGroup.add(ledRing);

    const tickGeo = new THREE.BoxGeometry(0.14, 0.02, 0.62);
    const tickMat = new THREE.MeshBasicMaterial({ color: 0xd9a246, transparent: true, opacity: 0.62 });
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const tick = new THREE.Mesh(tickGeo, tickMat);
      tick.position.set(Math.sin(ang) * 2.58, 0.246, Math.cos(ang) * 2.58);
      tick.rotation.y = ang;
      this.turntableGroup.add(tick);
    }
    this.group.add(this.turntableGroup);

    // 4. Secondary glowing bay pads for friends' karts (visible when friendCount > 1)
    const bayGeo = new THREE.RingGeometry(1.75, 1.98, 32);
    bayGeo.rotateX(-Math.PI / 2);
    const bayMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const bayOffsets: Array<[number, number]> = [
      [-3.85, -1.6],
      [3.85, -1.6],
      [-7.2, -3.4],
      [7.2, -3.4],
      [0, -5.2],
      [-5.6, -5.4],
      [5.6, -5.4],
      [-9.2, -6.4],
      [9.2, -6.4],
    ];
    for (const [bx, bz] of bayOffsets) {
      const pad = new THREE.Mesh(bayGeo, bayMat);
      pad.position.set(bx, 0.03, bz);
      pad.visible = false;
      this.group.add(pad);
      this.friendBayPads.push(pad);
    }

    // 5. Industrial arched garage ribs + overhead light bars
    const ribMat = new THREE.MeshStandardMaterial({
      color: 0x1a1e24,
      roughness: 0.58,
      metalness: 0.65,
    });
    const ribGeo = new THREE.TorusGeometry(10.8, 0.28, 8, 36, Math.PI);
    const stripGeo = new THREE.BoxGeometry(4.8, 0.1, 0.28);
    const stripMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
    for (const rz of [-7.2, -1.8, 3.6]) {
      const rib = new THREE.Mesh(ribGeo, ribMat);
      rib.position.set(0, 0, rz);
      this.group.add(rib);

      const bar = new THREE.Mesh(stripGeo, stripMat);
      bar.position.set(0, 10.2, rz);
      this.group.add(bar);
    }

    // 6. Dramatic 3-point studio lighting (toggled active only while in garage!)
    this.fillLight = new THREE.HemisphereLight(0xc2d5ea, 0x3a2f26, 0.72);
    this.group.add(this.fillLight);

    this.keyLight = new THREE.DirectionalLight(0xffe8c2, 2.5);
    this.keyLight.position.set(6, 10, 7);
    this.keyLight.target.position.set(0, 0.6, 0);
    this.keyLight.castShadow = false;
    this.group.add(this.keyLight, this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight(0x8bbef0, 1.55);
    this.rimLight.position.set(-7, 5, -8);
    this.rimLight.target.position.set(0, 0.8, 0);
    this.rimLight.castShadow = false;
    this.group.add(this.rimLight, this.rimLight.target);

    scene.add(this.group);
  }

  public setView(view: LobbyCameraView): void {
    if (this.view !== view) {
      this.view = view;
      this.userOrbitOffset = 0;
    }
  }

  public addOrbitDrag(dxPixels: number): void {
    this.userOrbitOffset -= dxPixels * 0.008;
    this.userOrbitOffset = THREE.MathUtils.clamp(this.userOrbitOffset, -1.35, 1.35);
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
    this.keyLight.visible = visible;
    this.rimLight.visible = visible;
    this.fillLight.visible = visible;
  }

  /**
   * Computes world-space placement for lobby karts (index 0 = local player on hero turntable).
   */
  public getKartPlacement(
    index: number,
    totalCount: number
  ): { x: number; y: number; z: number; heading: number } {
    if (index === 0) {
      return {
        x: 0,
        y: GARAGE_PLATFORM_TOP_Y,
        z: 0,
        heading: totalCount === 1 ? this.turntableAngle : 0.08,
      };
    }
    const bays: Array<[number, number, number]> = [
      [-3.85, -1.6, 0.24],
      [3.85, -1.6, -0.24],
      [-7.2, -3.4, 0.36],
      [7.2, -3.4, -0.36],
      [0, -5.2, 0.0],
      [-5.6, -5.4, 0.22],
      [5.6, -5.4, -0.22],
      [-9.2, -6.4, 0.4],
      [9.2, -6.4, -0.4],
    ];
    const [bx, bz, bh] = bays[(index - 1) % bays.length];
    return {
      x: bx,
      y: GARAGE_ORIGIN_Y + 0.02,
      z: bz,
      heading: bh,
    };
  }

  public update(dt: number, totalKarts: number, camera: THREE.PerspectiveCamera, rawDt: number): void {
    // Slowly rotate the hero turntable when viewing solo (pauses smoothly for friend lineups)
    if (totalKarts <= 1) {
      this.turntableAngle += dt * 0.28;
      this.turntableGroup.rotation.y = this.turntableAngle;
    } else {
      this.turntableGroup.rotation.y = THREE.MathUtils.lerp(
        this.turntableGroup.rotation.y,
        0,
        1 - Math.exp(-5 * dt)
      );
    }

    const extraFriends = Math.max(0, totalKarts - 1);
    for (let i = 0; i < this.friendBayPads.length; i++) {
      this.friendBayPads[i].visible = i < extraFriends;
    }

    const activeView: LobbyCameraView =
      totalKarts > 1 && this.view === 'home' ? 'friends' : this.view;
    const preset = CAMERA_PRESETS[activeView];

    const orbitActive = activeView === 'home' || activeView === 'garage' || activeView === 'store';
    if (orbitActive && Math.abs(this.userOrbitOffset) > 0.001) {
      const rx = preset.pos.x;
      const rz = preset.pos.z;
      const radius = Math.hypot(rx, rz);
      const baseAngle = Math.atan2(rx, rz) + this.userOrbitOffset;
      this.desiredPos.set(Math.sin(baseAngle) * radius, preset.pos.y, Math.cos(baseAngle) * radius);
    } else {
      this.desiredPos.copy(preset.pos);
    }
    this.desiredLook.copy(preset.look);

    const camLerp = 1 - Math.exp(-5.5 * rawDt);
    // Subtle breathing cinema sway when idle so the garage showroom feels alive
    if (orbitActive) {
      const t = performance.now() * 0.0006;
      this.desiredPos.x += Math.sin(t) * 0.28;
      this.desiredPos.y += Math.sin(t * 1.4) * 0.08;
      this.rimLight.intensity = 4.2 + Math.sin(t * 2.2) * 0.65;
    }
    camera.position.lerp(this.desiredPos, camLerp);
    this.lookCurrent.lerp(this.desiredLook, camLerp);
    camera.lookAt(this.lookCurrent);
  }

  public dispose(): void {
    this.floorTex.dispose();
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m.dispose();
      }
    });
  }
}
