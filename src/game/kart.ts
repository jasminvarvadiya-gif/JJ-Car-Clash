import * as THREE from 'three';
import type { WeaponState, WeaponType } from './weapons';
import type { TopperId } from './skins';
import {
  createBrushedSteelPBR,
  createCarPaintFlakeRoughness,
  createContactShadowTexture,
  createTireTreadPBR,
  type PBRTextureSet,
} from './textures';
import { instantiateCustomKartGLB } from './kartModelLoader';

let sharedPaintFlakeTex: THREE.CanvasTexture | null = null;
function getPaintFlakeTexture(): THREE.CanvasTexture {
  if (!sharedPaintFlakeTex) {
    sharedPaintFlakeTex = createCarPaintFlakeRoughness();
  }
  return sharedPaintFlakeTex;
}

let sharedContactShadowTex: THREE.CanvasTexture | null = null;
function getContactShadowTexture(): THREE.CanvasTexture {
  if (!sharedContactShadowTex) {
    sharedContactShadowTex = createContactShadowTexture();
  }
  return sharedContactShadowTex;
}

let sharedTirePBR: PBRTextureSet | null = null;
function getTirePBR(): PBRTextureSet {
  if (!sharedTirePBR) {
    sharedTirePBR = createTireTreadPBR();
  }
  return sharedTirePBR;
}

let sharedSteelPBR: PBRTextureSet | null = null;
function getSteelPBR(): PBRTextureSet {
  if (!sharedSteelPBR) {
    sharedSteelPBR = createBrushedSteelPBR(1, 1);
  }
  return sharedSteelPBR;
}

export interface KartInput {
  throttle: number; // -1 (reverse) to 1 (forward)
  steer: number; // -1 (left) to 1 (right)
  drift: boolean; // Spacebar held
  fire?: boolean; // F / E / Left Click held
}

export interface ArenaObstacle {
  id: string;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  height: number;
}

export interface KartMeshRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  driverGroup: THREE.Group;
  frontWheelPivots: THREE.Group[];
  wheels: THREE.Mesh[];
  steeringWheel?: THREE.Object3D;
  shockStruts?: THREE.Mesh[];
  lodDetailMeshes?: THREE.Object3D[];
  boostFlames: THREE.Mesh[];
  driftSparks: THREE.Mesh[];
  shieldBubble: THREE.Mesh;
  weaponProps: Record<WeaponType, THREE.Object3D>;
  headlightsGroup: THREE.Group;
  tailLights: THREE.Mesh[];
  playerRing?: THREE.Mesh;
  primaryMat: THREE.MeshPhysicalMaterial;
  accentMat: THREE.MeshStandardMaterial;
  helmetMat: THREE.MeshStandardMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  toppers: Record<Exclude<TopperId, 'none'>, THREE.Group>;
  contactShadow: THREE.Mesh;
}

export type TeamId = 'blue' | 'red';

export interface KartEntity {
  id: string;
  name: string;
  isPlayer: boolean;
  isBot: boolean;
  team?: TeamId;
  color: number;
  x: number;
  z: number;
  heading: number; // radians, 0 = +Z forward
  speed: number;
  steerAngle: number;
  driftDir: number; // -1, 0, or 1 while drifting
  driftCharge: number; // seconds charged
  isDrifting: boolean;
  boostTimer: number; // seconds remaining of boost
  boostPadTimer: number; // seconds remaining of speed boost pad burst (+45%)
  shieldTimer: number; // seconds remaining of cyan energy bubble shield
  slowTimer: number; // seconds remaining of EMP/water/ice slow effect
  burnTimer?: number; // seconds remaining of Inferno Blast burn DoT
  burnTickAccum?: number;
  burnOwnerId?: string;
  statusEffect?: '' | 'burning' | 'soaked' | 'shocked' | 'frozen';
  statusTimer?: number;
  hitFlashTimer?: number;
  visualSlipAngle: number;
  wheelSpin: number;
  hp: number;
  maxHp: number;
  kills: number;
  alive: boolean;
  respawnTimer: number;
  invulnTimer: number;
  weapon: WeaponState | null;
  fireCooldown: number;
  knockVx: number;
  knockVz: number;
  isHidden: boolean;
  revealTimer: number;
  inWater: boolean;
  groundY: number;
  vy: number;
  airborne: boolean;
  suspensionCompression?: number;
  suspOffset?: number;
  suspVel?: number;
  slopePitch?: number;
  slopeRoll?: number;
  lastOpacity?: number;
  prevSpeed?: number;
  throttleSmooth?: number;
  isBraking?: boolean;
  simTime?: number;
  // Render interpolation snapshots for fixed 60 Hz physics
  prevX?: number;
  prevZ?: number;
  prevHeading?: number;
  prevGroundY?: number;
  // Smooth remote multiplayer prediction & error-correction buffer
  remoteTargetX?: number;
  remoteTargetZ?: number;
  remoteTargetHeading?: number;
  remoteTargetSpeed?: number;
  remoteHasTarget?: boolean;
  rig: KartMeshRig;
}

export const ARENA_SIZE = 160;
export const ARENA_HALF_SIZE = ARENA_SIZE / 2;
export const KART_RADIUS = 1.65;
export const WALL_THICKNESS = 2.8;
export const MAX_HP = 100;
export const RESPAWN_DURATION = 3.0;
export const INVULN_DURATION = 2.0;

const MAX_FORWARD_SPEED = 18.5; // ~23% lower for smoother control
const MAX_REVERSE_SPEED = 8;
const BOOST_SPEED_BONUS = 4.2;  // gentle ~1.22x drift boost surge
const BOOST_PAD_MULT = 1.22;    // gentle ~1.22x boost pad surge
const ACCELERATION = 27;        // smooth, controllable takeoff
const BRAKE_DECEL = 40;         // crisp braking
const COAST_DRAG = 24;          // predictable damping on gas release
const TURN_RATE = 2.75;        // crisp, responsive arcade steering
const DRIFT_TURN_RATE = 3.2;   // tight, fun Spacebar drift
const DRIFT_MIN_SPEED = 7;
const DRIFT_CHARGE_THRESHOLD = 0.42;
const DRIFT_MAX_CHARGE = 1.25;
const BOOST_BASE_DURATION = 0.55;
const BOOST_BONUS_DURATION = 0.7;
const BOUNCE_RESTITUTION = 0.44;

export interface KartMeshOptions {
  color: number;
  accentColor?: number;
  helmetColor?: number;
  topper?: TopperId;
  isPlayer?: boolean;
}

export function createKartMesh(options: KartMeshOptions): KartMeshRig {
  const {
    color,
    accentColor = 0xffffff,
    helmetColor = 0xfef08a,
    topper = 'none',
    isPlayer = false,
  } = options;

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const tirePBR = getTirePBR();
  const steelPBR = getSteelPBR();
  const flakeTex = getPaintFlakeTexture();

  // Metallic-flake automotive clearcoat paint (responds naturally to HDRI sun reflections)
  const primaryMat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.24,
    roughnessMap: flakeTex,
    metalness: 0.58,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.38,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.36,
    metalness: 0.35,
    envMapIntensity: 1.0,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x16191f,
    roughness: 0.72,
    metalness: 0.28,
  });
  const steelArmorMat = new THREE.MeshStandardMaterial({
    map: steelPBR.map,
    normalMap: steelPBR.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: steelPBR.roughnessMap,
    color: 0x8d96a2,
    roughness: 0.44,
    metalness: 0.86,
    envMapIntensity: 1.15,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xd9e1ea,
    roughness: 0.14,
    metalness: 0.96,
    envMapIntensity: 1.35,
  });
  const heatExhaustMat = new THREE.MeshStandardMaterial({
    color: 0x93a3b8,
    roughness: 0.22,
    metalness: 0.92,
    emissive: 0x2e1f14,
    emissiveIntensity: 0.15,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    map: tirePBR.map,
    normalMap: tirePBR.normalMap,
    normalScale: new THREE.Vector2(1.45, 1.45),
    roughnessMap: tirePBR.roughnessMap,
    color: 0xb6b8bc,
    roughness: 0.92,
    metalness: 0.03,
  });
  const sidewallMat = new THREE.MeshStandardMaterial({
    color: 0x1d1f23,
    roughness: 0.94,
    metalness: 0.02,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x20242b,
    roughness: 0.56,
    metalness: 0.24,
    envMapIntensity: 0.9,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x414854,
    roughness: 0.22,
    metalness: 0.92,
    envMapIntensity: 1.38,
  });
  const lodDetailMeshes: THREE.Object3D[] = [];
  const shockStruts: THREE.Mesh[] = [];
  const discRotorMat = new THREE.MeshStandardMaterial({
    color: 0xb0b7c2,
    roughness: 0.34,
    metalness: 0.88,
  });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.28,
    metalness: 0.55,
  });
  const coilSpringMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.32,
    metalness: 0.72,
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: helmetColor,
    roughness: 0.16,
    metalness: 0.45,
    envMapIntensity: 1.25,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x090f1a,
    roughness: 0.05,
    metalness: 0.94,
    envMapIntensity: 1.45,
  });
  const glassLensMat = new THREE.MeshStandardMaterial({
    color: 0xeef6ff,
    roughness: 0.08,
    metalness: 0.2,
    transparent: true,
    opacity: 0.72,
    envMapIntensity: 1.35,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xef4444,
    emissiveIntensity: 0.35,
    roughness: 0.18,
    metalness: 0.3,
  });

  // Smooth bevelled automotive chassis builder
  const createRoundedBox = (w: number, h: number, d: number, r = 0.1, bevel = 0.05) => {
    const hw = w / 2 - r;
    const hd = d / 2 - r;
    const shape = new THREE.Shape();
    shape.moveTo(-hw, -hd - r);
    shape.lineTo(hw, -hd - r);
    shape.quadraticCurveTo(hw + r, -hd - r, hw + r, -hd);
    shape.lineTo(hw + r, hd);
    shape.quadraticCurveTo(hw + r, hd + r, hw, hd + r);
    shape.lineTo(-hw, hd + r);
    shape.quadraticCurveTo(-hw - r, hd + r, -hw - r, hd);
    shape.lineTo(-hw - r, -hd);
    shape.quadraticCurveTo(-hw - r, -hd - r, -hw, -hd - r);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.05, h - bevel * 2),
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 3,
      curveSegments: 6,
    });
    geo.rotateX(Math.PI / 2);
    geo.center();
    return geo;
  };

  // Lower armored skid tub & wide floorpan
  const skidPlate = new THREE.Mesh(createRoundedBox(1.86, 0.16, 3.2, 0.2, 0.04), steelArmorMat);
  skidPlate.position.set(0, 0.36, 0.12);
  skidPlate.castShadow = true;
  skidPlate.receiveShadow = true;
  bodyGroup.add(skidPlate);

  // Main contoured wide-body chassis
  const chassis = new THREE.Mesh(createRoundedBox(1.82, 0.42, 2.86, 0.26, 0.07), primaryMat);
  chassis.position.set(0, 0.58, 0.02);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  bodyGroup.add(chassis);

  // Sculpted armored front hood + raised power-bulge air intake scoop
  const nose = new THREE.Mesh(createRoundedBox(1.36, 0.34, 1.05, 0.24, 0.06), primaryMat);
  nose.position.set(0, 0.62, 1.54);
  nose.rotation.x = 0.16;
  nose.castShadow = true;
  nose.receiveShadow = true;
  bodyGroup.add(nose);

  const scoop = new THREE.Mesh(createRoundedBox(0.62, 0.16, 0.72, 0.1, 0.03), steelArmorMat);
  scoop.position.set(0, 0.82, 1.24);
  scoop.rotation.x = 0.1;
  scoop.castShadow = true;
  bodyGroup.add(scoop);

  const scoopGrille = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.08), darkMat);
  scoopGrille.position.set(0, 0.82, 1.6);
  bodyGroup.add(scoopGrille);

  // Dual recessed racing stripes flanking hood scoop
  for (const sx of [-0.22, 0.22]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 1.28), accentMat);
    stripe.position.set(sx, 0.79, 1.15);
    stripe.rotation.x = 0.12;
    bodyGroup.add(stripe);
  }

  // Sculpted side-pods with flared armor fenders & intake vents
  const podGeo = createRoundedBox(0.36, 0.34, 1.56, 0.12, 0.05);
  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(podGeo, steelArmorMat);
    pod.position.set(side * 1.0, 0.54, -0.05);
    pod.castShadow = true;
    pod.receiveShadow = true;
    bodyGroup.add(pod);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 1.38), primaryMat);
    trim.position.set(side * 1.18, 0.62, -0.02);
    bodyGroup.add(trim);

    const sideVent = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.42), darkMat);
    sideVent.position.set(side * 1.12, 0.54, 0.42);
    bodyGroup.add(sideVent);
  }

  // Heavy welded rear diffuser + steel bumper
  const rearBumper = new THREE.Mesh(createRoundedBox(2.04, 0.26, 0.32, 0.08, 0.04), steelArmorMat);
  rearBumper.position.set(0, 0.44, -1.5);
  rearBumper.castShadow = true;
  bodyGroup.add(rearBumper);

  for (const fx of [-0.52, -0.18, 0.18, 0.52]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.36), darkMat);
    fin.position.set(fx, 0.36, -1.52);
    bodyGroup.add(fin);
  }

  // Detailed V8 Twin-Turbo Engine Bay behind cockpit
  const engineBlock = new THREE.Mesh(createRoundedBox(0.96, 0.44, 0.78, 0.08, 0.03), darkMat);
  engineBlock.position.set(0, 0.88, -0.94);
  engineBlock.castShadow = true;
  bodyGroup.add(engineBlock);

  const plenum = new THREE.Mesh(createRoundedBox(0.56, 0.18, 0.58, 0.06, 0.02), metalMat);
  plenum.position.set(0, 1.14, -0.94);
  plenum.castShadow = true;
  bodyGroup.add(plenum);

  for (const sx of [-0.36, 0.36]) {
    const valveCover = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.62), primaryMat);
    valveCover.position.set(sx, 1.08, -0.94);
    valveCover.rotation.z = sx < 0 ? 0.32 : -0.32;
    bodyGroup.add(valveCover);
    // Twin turbo compressor housings
    const turbo = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.16, 12), metalMat);
    turbo.rotation.z = Math.PI / 2;
    turbo.position.set(sx * 1.12, 1.02, -1.24);
    bodyGroup.add(turbo);
  }

  // Angled dual-plane carbon/metallic rear GT wing
  const strutGeo = new THREE.BoxGeometry(0.09, 0.78, 0.24);
  for (const sx of [-0.62, 0.62]) {
    const strut = new THREE.Mesh(strutGeo, steelArmorMat);
    strut.position.set(sx, 1.16, -1.22);
    strut.rotation.x = -0.22;
    strut.castShadow = true;
    bodyGroup.add(strut);
  }

  const spoilerMain = new THREE.Mesh(createRoundedBox(2.18, 0.1, 0.46, 0.05, 0.02), steelArmorMat);
  spoilerMain.position.set(0, 1.54, -1.32);
  spoilerMain.rotation.x = 0.2;
  spoilerMain.castShadow = true;
  bodyGroup.add(spoilerMain);

  const spoilerFlap = new THREE.Mesh(createRoundedBox(2.14, 0.07, 0.22, 0.04, 0.015), primaryMat);
  spoilerFlap.position.set(0, 1.66, -1.48);
  spoilerFlap.rotation.x = 0.38;
  spoilerFlap.castShadow = true;
  bodyGroup.add(spoilerFlap);

  const plateGeo = new THREE.BoxGeometry(0.07, 0.42, 0.68);
  for (const sx of [-1.1, 1.1]) {
    const endPlate = new THREE.Mesh(plateGeo, primaryMat);
    endPlate.position.set(sx, 1.58, -1.36);
    endPlate.castShadow = true;
    bodyGroup.add(endPlate);
  }

  // Twin rear horizontal + dual tilted armored smokestack exhaust pipes
  const exhaustGeo = new THREE.CylinderGeometry(0.1, 0.12, 0.68, 12);
  exhaustGeo.rotateX(Math.PI / 2 - 0.16);
  for (const sx of [-0.36, 0.36]) {
    const pipe = new THREE.Mesh(exhaustGeo, heatExhaustMat);
    pipe.position.set(sx, 0.9, -1.46);
    pipe.castShadow = true;
    bodyGroup.add(pipe);
    // Dark inner bore so exhaust looks hollow, not capped solid
    const bore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.075, 0.1, 10).rotateX(Math.PI / 2 - 0.16),
      darkMat
    );
    bore.position.set(sx, 0.85, -1.78);
    bodyGroup.add(bore);
  }

  // Visible Double-Wishbone Suspension Arms + Tilted Coilover Shocks (all 4 corners!)
  const armGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.68, 6);
  armGeo.rotateZ(Math.PI / 2);
  const shockGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.48, 8);
  for (const side of [-1, 1]) {
    for (const zOff of [0.98, -0.92]) {
      const upperArm = new THREE.Mesh(armGeo, steelArmorMat);
      upperArm.position.set(side * 0.78, 0.56, zOff);
      upperArm.rotation.z = side * 0.14;
      const lowerArm = new THREE.Mesh(armGeo, darkMat);
      lowerArm.position.set(side * 0.78, 0.38, zOff);
      lowerArm.rotation.z = -side * 0.08;
      const shock = new THREE.Mesh(shockGeo, coilSpringMat);
      shock.position.set(side * 0.74, 0.64, zOff);
      shock.rotation.z = side * 0.38;
      shockStruts.push(shock);
      bodyGroup.add(upperArm, lowerArm, shock);
    }
  }

  // Curved matte-carbon wheel arch fenders framing suspension travel above each corner
  const frontArchGeo = new THREE.TorusGeometry(0.56, 0.075, 8, 16, Math.PI * 0.92);
  frontArchGeo.rotateY(Math.PI / 2);
  const rearArchGeo = new THREE.TorusGeometry(0.63, 0.085, 8, 16, Math.PI * 0.92);
  rearArchGeo.rotateY(Math.PI / 2);
  for (const side of [-1, 1]) {
    const fArch = new THREE.Mesh(frontArchGeo, carbonMat);
    fArch.position.set(side * 1.12, 0.46, 0.98);
    fArch.rotation.z = 0.04;
    const rArch = new THREE.Mesh(rearArchGeo, carbonMat);
    rArch.position.set(side * 1.18, 0.52, -0.92);
    rArch.rotation.z = 0.04;
    bodyGroup.add(fArch, rArch);
  }

  // Boost flames (hidden when not boosting)
  const flameGeo = new THREE.ConeGeometry(0.16, 1.05, 10);
  flameGeo.rotateX(-Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 });
  const boostFlames: THREE.Mesh[] = [];
  for (const xOffset of [-0.36, 0.36]) {
    const flame = new THREE.Mesh(flameGeo, flameMat.clone());
    flame.position.set(xOffset, 0.85, -2.14);
    flame.visible = false;
    bodyGroup.add(flame);
    boostFlames.push(flame);
  }

  // Drift sparks behind rear tires
  const sparkGeo = new THREE.OctahedronGeometry(0.16, 0);
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfb923c });
  const driftSparks: THREE.Mesh[] = [];
  for (const xOffset of [-1.1, 1.1]) {
    const spark = new THREE.Mesh(sparkGeo, sparkMat.clone());
    spark.position.set(xOffset, 0.24, -1.36);
    spark.visible = false;
    bodyGroup.add(spark);
    driftSparks.push(spark);
  }

  // Contoured bucket racing seat + side bolsters + rotating steering wheel with 12-o'clock marker
  const seatBack = new THREE.Mesh(createRoundedBox(0.84, 0.76, 0.16, 0.12, 0.04), darkMat);
  seatBack.position.set(0, 1.04, -0.44);
  seatBack.rotation.x = -0.22;
  seatBack.castShadow = true;
  bodyGroup.add(seatBack);
  for (const side of [-1, 1]) {
    const bolster = new THREE.Mesh(createRoundedBox(0.14, 0.46, 0.32, 0.05, 0.02), carbonMat);
    bolster.position.set(side * 0.4, 0.96, -0.28);
    bolster.rotation.x = -0.18;
    bodyGroup.add(bolster);
  }

  const headrest = new THREE.Mesh(createRoundedBox(0.46, 0.28, 0.14, 0.08, 0.03), primaryMat);
  headrest.position.set(0, 1.46, -0.54);
  headrest.rotation.x = -0.18;
  bodyGroup.add(headrest);

  const dash = new THREE.Mesh(createRoundedBox(1.16, 0.22, 0.34, 0.06, 0.03), darkMat);
  dash.position.set(0, 0.92, 0.74);
  bodyGroup.add(dash);

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0, 1.08, 0.56);
  steeringWheel.rotation.x = -0.36;
  const wheelRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.22, 0.036, 8, 20),
    sidewallMat
  );
  const wheelMarker = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.042, 0.048), caliperMat);
  wheelMarker.position.set(0, 0.22, 0);
  const wheelSpokeH = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.04, 0.025), metalMat);
  const wheelSpokeV = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.2, 0.025), metalMat);
  wheelSpokeV.position.set(0, -0.1, 0);
  const wheelCenter = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.045, 10).rotateX(Math.PI / 2), carbonMat);
  steeringWheel.add(wheelRim, wheelMarker, wheelSpokeH, wheelSpokeV, wheelCenter);
  bodyGroup.add(steeringWheel);

  const steeringHub = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.26, 8).rotateX(Math.PI / 2 - 0.36), metalMat);
  steeringHub.position.set(0, 1.02, 0.68);
  bodyGroup.add(steeringHub);

  // Detailed Driver Character (racing suit, harness, padded shoulders, arms, helmet & reflective visor)
  const driverGroup = new THREE.Group();
  driverGroup.position.set(0, 0.78, -0.06);
  bodyGroup.add(driverGroup);

  const torso = new THREE.Mesh(createRoundedBox(0.74, 0.64, 0.5, 0.18, 0.05), accentMat);
  torso.position.set(0, 0.28, -0.02);
  torso.castShadow = true;
  driverGroup.add(torso);

  // Dual 4-point racing harness straps + metallic buckle
  for (const hx of [-0.16, 0.16]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.56, 0.52), caliperMat);
    strap.position.set(hx, 0.31, -0.02);
    driverGroup.add(strap);
  }
  const harnessBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.08), metalMat);
  harnessBuckle.position.set(0, 0.22, 0.25);
  driverGroup.add(harnessBuckle);
  lodDetailMeshes.push(harnessBuckle);

  // Shoulders & gloved arms gripping the steering wheel
  const armTubeGeo = new THREE.CapsuleGeometry(0.1, 0.42, 4, 8);
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), primaryMat);
    shoulder.position.set(side * 0.4, 0.5, -0.02);
    driverGroup.add(shoulder);

    const arm = new THREE.Mesh(armTubeGeo, darkMat);
    arm.position.set(side * 0.31, 0.39, 0.28);
    arm.rotation.x = Math.PI / 2 - 0.25;
    arm.rotation.z = side * 0.38;
    arm.castShadow = true;
    driverGroup.add(arm);

    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), primaryMat);
    glove.position.set(side * 0.2, 0.32, 0.54);
    driverGroup.add(glove);
  }

  // Ribbed neck collar (HANS device style)
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.075, 8, 16), darkMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.62, 0.0);
  driverGroup.add(collar);

  // Sculpted full-face motorsport helmet (aero shell + rear spoiler + intake vent + gasketed visor)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 24, 18), helmetMat);
  head.scale.set(0.95, 0.99, 1.12);
  head.position.set(0, 0.87, 0.02);
  head.castShadow = true;
  driverGroup.add(head);

  const chinGuard = new THREE.Mesh(createRoundedBox(0.46, 0.2, 0.3, 0.09, 0.03), helmetMat);
  chinGuard.position.set(0, 0.72, 0.29);
  driverGroup.add(chinGuard);

  const chinVent = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.06), carbonMat);
  chinVent.position.set(0, 0.7, 0.44);
  driverGroup.add(chinVent);

  const helmetSpoiler = new THREE.Mesh(createRoundedBox(0.44, 0.065, 0.22, 0.05, 0.015), carbonMat);
  helmetSpoiler.position.set(0, 1.0, -0.34);
  helmetSpoiler.rotation.x = 0.28;
  driverGroup.add(helmetSpoiler);

  const topVent = new THREE.Mesh(createRoundedBox(0.24, 0.05, 0.26, 0.04, 0.01), carbonMat);
  topVent.position.set(0, 1.24, 0.0);
  driverGroup.add(topVent);
  lodDetailMeshes.push(chinVent, topVent);

  const visorFrame = new THREE.Mesh(
    new THREE.SphereGeometry(0.348, 18, 10, -Math.PI * 0.37, Math.PI * 0.74, Math.PI * 0.31, Math.PI * 0.32),
    sidewallMat
  );
  visorFrame.position.set(0, 0.87, 0.1);
  visorFrame.rotation.y = Math.PI * 0.5;
  driverGroup.add(visorFrame);

  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.354, 18, 10, -Math.PI * 0.33, Math.PI * 0.66, Math.PI * 0.34, Math.PI * 0.25),
    visorMat
  );
  visor.position.set(0, 0.87, 0.11);
  visor.rotation.y = Math.PI * 0.5;
  driverGroup.add(visor);

  // Driver Toppers / Hats (refined metallic detailing)
  const visorTopper = new THREE.Group();
  visorTopper.position.set(0, -0.78, 0.06);
  const capBrim = new THREE.Mesh(createRoundedBox(0.56, 0.05, 0.38, 0.08, 0.015), steelArmorMat);
  capBrim.position.set(0, 1.82, 0.34);
  capBrim.rotation.x = 0.14;
  capBrim.castShadow = true;
  const aeroFin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.54), primaryMat);
  aeroFin.position.set(0, 2.02, -0.08);
  aeroFin.rotation.x = -0.2;
  aeroFin.castShadow = true;
  visorTopper.add(capBrim, aeroFin);
  driverGroup.add(visorTopper);

  const crownTopper = new THREE.Group();
  crownTopper.position.set(0, -0.78, 0.06);
  const crownMat = new THREE.MeshStandardMaterial({
    color: 0xf5c84c,
    emissive: 0x92400e,
    emissiveIntensity: 0.18,
    roughness: 0.2,
    metalness: 0.92,
  });
  const crownBand = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.29, 0.18, 16), crownMat);
  crownBand.position.set(0, 2.02, -0.04);
  crownBand.castShadow = true;
  crownTopper.add(crownBand);
  const spikeGeo = new THREE.ConeGeometry(0.08, 0.24, 6);
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const spike = new THREE.Mesh(spikeGeo, crownMat);
    spike.position.set(Math.cos(angle) * 0.25, 2.2, -0.04 + Math.sin(angle) * 0.25);
    spike.castShadow = true;
    crownTopper.add(spike);
  }
  driverGroup.add(crownTopper);

  const flagTopper = new THREE.Group();
  flagTopper.position.set(0, -0.78, 0.06);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.032, 1.18, 8), metalMat);
  pole.position.set(0, 2.46, -0.18);
  pole.rotation.x = -0.16;
  pole.castShadow = true;
  const flagMat = new THREE.MeshStandardMaterial({
    color: 0xea580c,
    roughness: 0.72,
    side: THREE.DoubleSide,
  });
  const flagCloth = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.3, 0.56), flagMat);
  flagCloth.position.set(0, 2.86, -0.52);
  flagTopper.add(pole, flagCloth);
  driverGroup.add(flagTopper);

  const toppers: Record<Exclude<TopperId, 'none'>, THREE.Group> = {
    visor: visorTopper,
    crown: crownTopper,
    flag: flagTopper,
  };
  visorTopper.visible = topper === 'visor';
  crownTopper.visible = topper === 'crown';
  flagTopper.visible = topper === 'flag';

  // Glowing translucent cyan energy shield bubble (visible when shieldTimer > 0)
  const shieldGeo = new THREE.SphereGeometry(2.52, 24, 18);
  const shieldMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const shieldBubble = new THREE.Mesh(shieldGeo, shieldMat);
  shieldBubble.position.set(0, 1.25, 0.05);
  shieldBubble.visible = false;
  const shieldWireGeo = new THREE.SphereGeometry(2.56, 16, 12);
  const shieldWireMat = new THREE.MeshBasicMaterial({
    color: 0xa5f3fc,
    wireframe: true,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });
  const shieldWire = new THREE.Mesh(shieldWireGeo, shieldWireMat);
  shieldBubble.add(shieldWire);
  root.add(shieldBubble);

  // Side-mounted detailed metallic weapon pods
  const propMountY = 1.62;
  const propMountX = 1.06;

  const missileProp = new THREE.Group();
  const mBody = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.78, 12), steelArmorMat);
  mBody.rotation.x = Math.PI / 2;
  const mTip = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.28, 12), caliperMat);
  mTip.rotation.x = Math.PI / 2;
  mTip.position.z = 0.52;
  missileProp.add(mBody, mTip);
  missileProp.position.set(propMountX, propMountY, 0.18);

  const fireProp = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.28, 1),
    new THREE.MeshStandardMaterial({ color: 0xff5a1f, emissive: 0xea580c, emissiveIntensity: 1.1, roughness: 0.3 })
  );
  fireProp.position.set(propMountX, propMountY, 0.18);

  const waterProp = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 14, 12),
    new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.06, metalness: 0.15, transparent: true, opacity: 0.85, clearcoat: 1 })
  );
  waterProp.position.set(propMountX, propMountY, 0.18);

  const thunderProp = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.3, 0),
    new THREE.MeshBasicMaterial({ color: 0xfacc15, wireframe: true })
  );
  thunderProp.position.set(0, 2.52, -0.82);

  const iceProp = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.28, 0),
    new THREE.MeshPhysicalMaterial({ color: 0xa5f3fc, roughness: 0.08, metalness: 0.35, clearcoat: 1 })
  );
  iceProp.scale.set(0.72, 0.72, 1.5);
  iceProp.position.set(propMountX, propMountY, 0.2);

  const megaProp = new THREE.Group();
  const mgBody = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 1.12, 12), steelArmorMat);
  mgBody.rotation.x = Math.PI / 2;
  const mgTip = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.44, 12), caliperMat);
  mgTip.rotation.x = Math.PI / 2;
  mgTip.position.z = 0.74;
  megaProp.add(mgBody, mgTip);
  megaProp.position.set(propMountX, propMountY + 0.05, 0.1);

  // Heavy Brushed-Steel Spiked Ramming Bullbar / Plow
  const redVisorMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 1.4,
    roughness: 0.15,
  });

  const plowBar = new THREE.Mesh(createRoundedBox(2.42, 0.44, 0.32, 0.06, 0.04), steelArmorMat);
  plowBar.position.set(0, 0.44, 1.94);
  plowBar.castShadow = true;
  bodyGroup.add(plowBar);

  // Curved steel tubular bullbar hoop over plow
  const hoopGeo = new THREE.CylinderGeometry(0.055, 0.055, 1.52, 8);
  hoopGeo.rotateZ(Math.PI / 2);
  const hoop = new THREE.Mesh(hoopGeo, metalMat);
  hoop.position.set(0, 0.78, 2.02);
  bodyGroup.add(hoop);
  for (const sx of [-0.74, 0.74]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.38, 8), metalMat);
    leg.position.set(sx, 0.62, 1.98);
    leg.rotation.x = 0.22;
    bodyGroup.add(leg);
  }

  const plowSpikeGeo = new THREE.ConeGeometry(0.1, 0.56, 8);
  plowSpikeGeo.rotateX(Math.PI / 2);
  for (let i = -3; i <= 3; i++) {
    const spike = new THREE.Mesh(plowSpikeGeo, metalMat);
    spike.position.set(i * 0.33, 0.44, 2.34);
    spike.castShadow = true;
    bodyGroup.add(spike);
  }

  // Dual Vertical Armored Smokestacks with tapered heat shields
  const stackGeo = new THREE.CylinderGeometry(0.09, 0.11, 1.62, 10);
  const shieldCollarGeo = new THREE.CylinderGeometry(0.135, 0.135, 0.85, 10);
  for (const side of [-0.74, 0.74]) {
    const stack = new THREE.Mesh(stackGeo, heatExhaustMat);
    stack.position.set(side, 1.52, -0.78);
    stack.rotation.x = -0.14;
    stack.castShadow = true;
    const guard = new THREE.Mesh(shieldCollarGeo, steelArmorMat);
    guard.position.set(side, 1.38, -0.76);
    guard.rotation.x = -0.14;
    bodyGroup.add(stack, guard);
  }

  // Tubular Armored Roll-Cage + Glowing Tactical Visor Slit
  const cageTubeGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.96, 8);
  for (const sx of [-0.54, 0.54]) {
    const rearPost = new THREE.Mesh(cageTubeGeo, steelArmorMat);
    rearPost.position.set(sx, 1.44, -0.16);
    rearPost.rotation.x = 0.12;
    rearPost.castShadow = true;
    const frontPost = new THREE.Mesh(cageTubeGeo, steelArmorMat);
    frontPost.position.set(sx, 1.42, 0.52);
    frontPost.rotation.x = -0.22;
    frontPost.castShadow = true;
    bodyGroup.add(rearPost, frontPost);
    // Top roof side rail
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.78, 8).rotateX(Math.PI / 2), steelArmorMat);
    rail.position.set(sx, 1.88, 0.18);
    bodyGroup.add(rail);
  }
  const cageRoof = new THREE.Mesh(createRoundedBox(1.16, 0.08, 0.72, 0.08, 0.02), steelArmorMat);
  cageRoof.position.set(0, 1.9, 0.18);
  cageRoof.castShadow = true;
  bodyGroup.add(cageRoof);

  const visorSlit = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.1, 0.06), redVisorMat);
  visorSlit.position.set(0, 1.44, 0.56);
  bodyGroup.add(visorSlit);

  // Side Brushed-Steel Armor Blades
  const bladeGeo = createRoundedBox(0.1, 0.24, 1.72, 0.04, 0.02);
  for (const side of [-1.22, 1.22]) {
    const plate = new THREE.Mesh(bladeGeo, steelArmorMat);
    plate.position.set(side, 0.62, 0.05);
    plate.castShadow = true;
    bodyGroup.add(plate);
  }

  const weaponProps: Record<WeaponType, THREE.Object3D> = {
    missile: missileProp,
    fire: fireProp,
    water: waterProp,
    thunder: thunderProp,
    ice: iceProp,
    mega: megaProp,
  };
  for (const prop of Object.values(weaponProps)) {
    prop.visible = false;
    bodyGroup.add(prop);
  }

  // Always-visible Recessed Glass Projector Headlights + Volumetric Beams (in Rain/Evening)
  const lensGeo = new THREE.SphereGeometry(0.13, 12, 10);
  const housingGeo = new THREE.CylinderGeometry(0.16, 0.18, 0.16, 12).rotateX(Math.PI / 2);
  for (const xOff of [-0.58, 0.58]) {
    const housing = new THREE.Mesh(housingGeo, steelArmorMat);
    housing.position.set(xOff, 0.66, 1.88);
    const lens = new THREE.Mesh(lensGeo, glassLensMat);
    lens.scale.set(1, 0.8, 0.45);
    lens.position.set(xOff, 0.66, 1.96);
    bodyGroup.add(housing, lens);
  }

  const headlightsGroup = new THREE.Group();
  const beamCoreMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const coneGeo = new THREE.ConeGeometry(1.75, 9.4, 16, 1, true);
  coneGeo.rotateX(-Math.PI / 2);
  coneGeo.translate(0, 0, 4.7);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xfff7d6,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (const xOff of [-0.58, 0.58]) {
    const glow = new THREE.Mesh(lensGeo, beamCoreMat);
    glow.position.set(xOff, 0.66, 1.97);
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(xOff, 0.54, 2.02);
    headlightsGroup.add(glow, cone);
  }
  headlightsGroup.visible = false;
  bodyGroup.add(headlightsGroup);

  // Full-width sculpted rear LED brake light bar (brightens dynamically when braking!)
  const tailLights: THREE.Mesh[] = [];
  const tailGeo = new THREE.BoxGeometry(0.42, 0.1, 0.08);
  for (const xOff of [-0.66, 0.66]) {
    const tail = new THREE.Mesh(tailGeo, brakeLightMat);
    tail.position.set(xOff, 0.62, -1.62);
    bodyGroup.add(tail);
    tailLights.push(tail);
  }
  const centerBrake = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.055, 0.06), brakeLightMat);
  centerBrake.position.set(0, 1.54, -1.56);
  bodyGroup.add(centerBrake);
  tailLights.push(centerBrake);

  // Soft grounded contact shadow / AO oval right under every kart
  const shadowGeo = new THREE.PlaneGeometry(3.55, 4.75);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.04;
  root.add(contactShadow);

  // Subtle player indicator ring on the ground for instant readability
  let playerRing: THREE.Mesh | undefined;
  if (isPlayer) {
    const ringGeo = new THREE.RingGeometry(1.88, 2.08, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf6c959,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    playerRing = new THREE.Mesh(ringGeo, ringMat);
    playerRing.position.y = 0.04;
    root.add(playerRing);
  }

  // 4 separate articulated wheel assemblies attached directly to `root` (NOT `bodyGroup`)
  // so tires remain firmly planted on the road while the chassis independently rolls, squats & dives!
  const frontWheelPivots: THREE.Group[] = [];
  const wheels: THREE.Mesh[] = [];

  const createWheel = (radius: number, width: number, isRightSide: boolean) => {
    const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 18);
    tireGeo.rotateZ(Math.PI / 2);
    const wheel = new THREE.Mesh(tireGeo, tireMat);
    wheel.castShadow = true;
    wheel.receiveShadow = false;

    // Rounded vulcanized matte-rubber sidewall bulges (eliminates sharp flat drum edges!)
    const wallGeo = new THREE.TorusGeometry(radius * 0.76, radius * 0.24, 8, 18);
    wallGeo.rotateY(Math.PI / 2);
    for (const wx of [-width * 0.34, width * 0.34]) {
      const wall = new THREE.Mesh(wallGeo, sidewallMat);
      wall.position.x = wx;
      wheel.add(wall);
    }

    // Recessed deep alloy rim barrel + machined chrome outer lip ring
    const rimGeo = new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.04, 14);
    rimGeo.rotateZ(Math.PI / 2);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    wheel.add(rim);

    const lipGeo = new THREE.TorusGeometry(radius * 0.57, 0.025, 6, 18);
    lipGeo.rotateY(Math.PI / 2);
    const outerLip = new THREE.Mesh(lipGeo, metalMat);
    outerLip.position.x = isRightSide ? width * 0.48 : -width * 0.48;
    wheel.add(outerLip);

    // 5 forged alloy spokes + center locknut cap (LOD-toggled at distance)
    const spokeGeo = new THREE.BoxGeometry(width + 0.05, radius * 0.54, radius * 0.12);
    for (let si = 0; si < 5; si++) {
      const ang = (si / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(spokeGeo, primaryMat);
      spoke.position.set(0, Math.cos(ang) * radius * 0.28, Math.sin(ang) * radius * 0.28);
      spoke.rotation.x = -ang;
      wheel.add(spoke);
    }
    const lockNut = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.15, radius * 0.18, width + 0.09, 6).rotateZ(Math.PI / 2),
      metalMat
    );
    wheel.add(lockNut);
    lodDetailMeshes.push(lockNut, outerLip);

    // Inner ventilated steel brake rotor disc (LOD-toggled at distance)
    const rotor = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.43, radius * 0.43, 0.06, 12).rotateZ(Math.PI / 2),
      discRotorMat
    );
    rotor.position.x = isRightSide ? -width * 0.22 : width * 0.22;
    wheel.add(rotor);
    lodDetailMeshes.push(rotor);

    return wheel;
  };

  // Front wheel knuckles mounted on `root` (stays grounded during body roll/dive/squat!)
  const frontOffsets: Array<[number, number, number, boolean]> = [
    [-1.12, 0.44, 0.98, false],
    [1.12, 0.44, 0.98, true],
  ];
  for (const [x, y, z, isRight] of frontOffsets) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    const wheel = createWheel(0.44, 0.44, isRight);
    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.18), caliperMat);
    caliper.position.set(isRight ? -0.1 : 0.1, 0.12, -0.16);
    lodDetailMeshes.push(caliper);
    pivot.add(wheel, caliper);
    root.add(pivot);
    frontWheelPivots.push(pivot);
    wheels.push(wheel);
  }

  // Wider rear traction wheels mounted on `root` (stays grounded!)
  const rearOffsets: Array<[number, number, number, boolean]> = [
    [-1.18, 0.5, -0.92, false],
    [1.18, 0.5, -0.92, true],
  ];
  for (const [x, y, z, isRight] of rearOffsets) {
    const wheel = createWheel(0.5, 0.56, isRight);
    wheel.position.set(x, y, z);
    root.add(wheel);
    wheels.push(wheel);
  }

  // Optional CC0 custom .glb kart drop-in (if public/models/kart.glb was loaded)
  const customGlb = instantiateCustomKartGLB(color, flakeTex, tirePBR.normalMap);
  if (customGlb) {
    bodyGroup.add(customGlb.scene);
    // Keep custom GLB body visible while preserving weapon pods, shield, ring & contact shadow
    chassis.visible = false;
    nose.visible = false;
    skidPlate.visible = false;
  }

  // Disable shadows on small micro-parts so only the vehicle silhouette casts shadows (3x faster shadow pass!)
  bodyGroup.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj !== chassis && obj !== nose && obj !== spoilerMain && obj !== torso && obj !== head) {
      obj.castShadow = false;
    }
  });

  return {
    root,
    bodyGroup,
    driverGroup,
    frontWheelPivots,
    wheels,
    steeringWheel: customGlb?.steeringWheelNode ?? steeringWheel,
    shockStruts,
    lodDetailMeshes,
    boostFlames,
    driftSparks,
    shieldBubble,
    weaponProps,
    headlightsGroup,
    tailLights,
    playerRing,
    primaryMat,
    accentMat,
    helmetMat,
    brakeLightMat,
    toppers,
    contactShadow,
  };
}

export function setKartTopper(rig: KartMeshRig, topper: TopperId): void {
  rig.toppers.visor.visible = topper === 'visor';
  rig.toppers.crown.visible = topper === 'crown';
  rig.toppers.flag.visible = topper === 'flag';
}

export function setKartColors(
  rig: KartMeshRig,
  bodyColor: number,
  accentColor: number,
  helmetColor: number
): void {
  rig.primaryMat.color.setHex(bodyColor);
  rig.accentMat.color.setHex(accentColor);
  rig.helmetMat.color.setHex(helmetColor);
}

export function setKartWeatherVisuals(
  rig: KartMeshRig,
  headlightsOn: boolean,
  wetness: number
): void {
  rig.headlightsGroup.visible = headlightsOn;
  // Wet sheen during Rain/Monsoon lowers paint roughness slightly for crisp sky reflections
  rig.primaryMat.roughness = THREE.MathUtils.lerp(0.22, 0.06, wetness);
  rig.primaryMat.clearcoatRoughness = THREE.MathUtils.lerp(0.08, 0.02, wetness);
  rig.brakeLightMat.emissiveIntensity = headlightsOn ? 1.15 : 0.35;
}

export function updateKartPhysics(
  kart: KartEntity,
  input: KartInput,
  obstacles: ArenaObstacle[],
  dt: number,
  getGroundHeightFn?: (x: number, z: number) => number,
  speedMult = 1.0,
  boostDurationMult = 1.0
): boolean {
  let collided = false;
  // Strict dt clamp so frame drops never cause speed spikes or over-rotation
  const clampDt = Math.min(Math.max(dt, 0), 0.05);

  // Update boost, shield & combat timers
  if (kart.boostTimer > 0) {
    kart.boostTimer = Math.max(0, kart.boostTimer - clampDt);
  }
  if (kart.boostPadTimer > 0) {
    kart.boostPadTimer = Math.max(0, kart.boostPadTimer - clampDt);
  }
  if (kart.shieldTimer > 0) {
    kart.shieldTimer = Math.max(0, kart.shieldTimer - clampDt);
  }
  if (kart.slowTimer > 0) {
    kart.slowTimer = Math.max(0, kart.slowTimer - clampDt);
  }
  if (kart.fireCooldown > 0) {
    kart.fireCooldown = Math.max(0, kart.fireCooldown - clampDt);
  }
  if (kart.invulnTimer > 0) {
    kart.invulnTimer = Math.max(0, kart.invulnTimer - clampDt);
  }
  if (kart.revealTimer > 0) {
    kart.revealTimer = Math.max(0, kart.revealTimer - clampDt);
  }

  // Smooth eased steering (frame-rate independent, crisp tap response, zero snapping)
  const targetSteer = input.steer;
  const steerLerp = 1 - Math.exp(-14.5 * clampDt);
  kart.steerAngle = THREE.MathUtils.lerp(kart.steerAngle, targetSteer, steerLerp);

  // Smooth eased throttle/brake (prevents harsh snap while preserving instant feel)
  const throttleRate = input.throttle < 0 ? 20.0 : input.throttle > 0 ? 15.5 : 18.0;
  const curThrottle = kart.throttleSmooth ?? 0;
  kart.throttleSmooth = THREE.MathUtils.lerp(
    curThrottle,
    input.throttle,
    1 - Math.exp(-throttleRate * clampDt)
  );
  const easedThrottle = Math.abs(kart.throttleSmooth) < 0.015 ? 0 : kart.throttleSmooth;

  // Drift state machine (snaps cleanly back to full grip the moment Space is released)
  const canDrift = kart.speed > DRIFT_MIN_SPEED && input.drift;
  if (canDrift) {
    if (!kart.isDrifting) {
      kart.isDrifting = true;
      kart.driftDir = Math.abs(input.steer) > 0.15 ? Math.sign(input.steer) : 0;
    }
    if (kart.driftDir === 0 && Math.abs(input.steer) > 0.15) {
      kart.driftDir = Math.sign(input.steer);
    }
    kart.driftCharge = Math.min(DRIFT_MAX_CHARGE, kart.driftCharge + clampDt);
  } else {
    if (kart.isDrifting && kart.driftCharge >= DRIFT_CHARGE_THRESHOLD) {
      const chargeRatio = THREE.MathUtils.clamp(
        (kart.driftCharge - DRIFT_CHARGE_THRESHOLD) /
          (DRIFT_MAX_CHARGE - DRIFT_CHARGE_THRESHOLD),
        0,
        1
      );
      kart.boostTimer = Math.max(
        kart.boostTimer,
        (BOOST_BASE_DURATION + chargeRatio * BOOST_BONUS_DURATION) * boostDurationMult
      );
      kart.speed = Math.min(
        MAX_FORWARD_SPEED + BOOST_SPEED_BONUS,
        Math.max(kart.speed + 5.5, MAX_FORWARD_SPEED * 1.15)
      );
    }
    kart.isDrifting = false;
    kart.driftDir = 0;
    kart.driftCharge = 0;
  }

  // Physical weight-transfer tracking (braking dive, acceleration squat & landing suspension bounce)
  const prevSpd = kart.prevSpeed ?? kart.speed;
  const accelRate = clampDt > 0.0001 ? (kart.speed - prevSpd) / clampDt : 0;
  kart.prevSpeed = kart.speed;
  kart.isBraking = input.throttle < -0.1 && kart.speed > 0.4;
  kart.simTime = (kart.simTime ?? 0) + clampDt;

  // Acceleration / braking / firm coast damping
  const isBoosting = kart.boostTimer > 0 || kart.boostPadTimer > 0;
  const waterMult = kart.inWater ? 0.85 : 1.0;
  const slowMult = kart.slowTimer > 0 ? 0.6 : 1.0;
  const padMult = kart.boostPadTimer > 0 ? BOOST_PAD_MULT : 1.0;
  const boostCap =
    kart.boostTimer > 0 || kart.boostPadTimer > 0
      ? MAX_FORWARD_SPEED * Math.max(padMult, 1.27)
      : MAX_FORWARD_SPEED;
  const currentMaxForward = boostCap * speedMult * waterMult * slowMult;

  if (easedThrottle > 0) {
    const accel = isBoosting ? ACCELERATION * 1.35 : ACCELERATION * speedMult;
    kart.speed += easedThrottle * accel * clampDt;
  } else if (easedThrottle < 0) {
    if (kart.speed > 0.5) {
      kart.speed += easedThrottle * BRAKE_DECEL * clampDt;
    } else {
      kart.speed += easedThrottle * (ACCELERATION * 0.78) * clampDt;
    }
  } else {
    const dragStep = COAST_DRAG * clampDt;
    if (Math.abs(kart.speed) <= dragStep) {
      kart.speed = 0;
    } else {
      kart.speed -= Math.sign(kart.speed) * dragStep;
    }
  }

  // Smooth decay back down to MAX_SPEED after boost ends, plus hard ceiling clamp
  if (kart.speed > currentMaxForward) {
    kart.speed = THREE.MathUtils.lerp(kart.speed, currentMaxForward, Math.min(1, clampDt * 7.5));
  }
  const hardCeiling = MAX_FORWARD_SPEED * BOOST_PAD_MULT * speedMult;
  if (kart.speed > hardCeiling) {
    kart.speed = hardCeiling;
  }
  if (kart.speed < -MAX_REVERSE_SPEED) {
    kart.speed = -MAX_REVERSE_SPEED;
  }

  // Crisp heading rotation: effortless at zero/low speed, slightly wider arc at top speed
  const speedNorm = THREE.MathUtils.clamp(Math.abs(kart.speed) / MAX_FORWARD_SPEED, 0, 1);
  const lowSpeedAgility = THREE.MathUtils.lerp(1.0, 0.84, speedNorm);
  const reverseFlip = kart.speed >= -0.05 ? 1 : -1;

  if (kart.isDrifting) {
    const driftSteer = kart.driftDir !== 0
      ? kart.driftDir * 0.45 + kart.steerAngle * 0.78
      : kart.steerAngle;
    kart.heading -= driftSteer * DRIFT_TURN_RATE * clampDt;
  } else {
    kart.heading -= kart.steerAngle * TURN_RATE * lowSpeedAgility * reverseFlip * clampDt;
  }

  // Velocity direction (slight slip when drifting)
  const forwardX = Math.sin(kart.heading);
  const forwardZ = Math.cos(kart.heading);

  const nextX = kart.x + (forwardX * kart.speed + kart.knockVx) * clampDt;
  const nextZ = kart.z + (forwardZ * kart.speed + kart.knockVz) * clampDt;

  // Smooth knockback decay
  const knockDecay = Math.exp(-5.5 * clampDt);
  kart.knockVx *= knockDecay;
  kart.knockVz *= knockDecay;
  if (Math.abs(kart.knockVx) < 0.08) kart.knockVx = 0;
  if (Math.abs(kart.knockVz) < 0.08) kart.knockVz = 0;

  let vx = forwardX * kart.speed;
  let vz = forwardZ * kart.speed;

  kart.x = nextX;
  kart.z = nextZ;

  // Arena boundary wall collisions with bounce
  const limit = ARENA_HALF_SIZE - KART_RADIUS;
  if (kart.x > limit) {
    kart.x = limit;
    if (vx > 0) {
      vx = -vx * BOUNCE_RESTITUTION;
      kart.speed *= 0.62;
      collided = true;
    }
  } else if (kart.x < -limit) {
    kart.x = -limit;
    if (vx < 0) {
      vx = -vx * BOUNCE_RESTITUTION;
      kart.speed *= 0.62;
      collided = true;
    }
  }

  if (kart.z > limit) {
    kart.z = limit;
    if (vz > 0) {
      vz = -vz * BOUNCE_RESTITUTION;
      kart.speed *= 0.62;
      collided = true;
    }
  } else if (kart.z < -limit) {
    kart.z = -limit;
    if (vz < 0) {
      vz = -vz * BOUNCE_RESTITUTION;
      kart.speed *= 0.62;
      collided = true;
    }
  }

  // Symmetrical cover pillar collisions (circle vs AABB)
  for (const obs of obstacles) {
    const minX = obs.x - obs.halfW;
    const maxX = obs.x + obs.halfW;
    const minZ = obs.z - obs.halfD;
    const maxZ = obs.z + obs.halfD;

    const closestX = Math.max(minX, Math.min(kart.x, maxX));
    const closestZ = Math.max(minZ, Math.min(kart.z, maxZ));
    const dx = kart.x - closestX;
    const dz = kart.z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < KART_RADIUS * KART_RADIUS) {
      collided = true;
      let nx = 0;
      let nz = 0;
      let overlap = 0;

      if (distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        nx = dx / dist;
        nz = dz / dist;
        overlap = KART_RADIUS - dist;
      } else {
        // Fallback if center is inside AABB
        const penX = Math.min(Math.abs(kart.x - minX), Math.abs(maxX - kart.x));
        const penZ = Math.min(Math.abs(kart.z - minZ), Math.abs(maxZ - kart.z));
        if (penX < penZ) {
          nx = kart.x < obs.x ? -1 : 1;
          overlap = penX + KART_RADIUS;
        } else {
          nz = kart.z < obs.z ? -1 : 1;
          overlap = penZ + KART_RADIUS;
        }
      }

      kart.x += nx * overlap;
      kart.z += nz * overlap;

      const dot = vx * nx + vz * nz;
      if (dot < 0) {
        const bounceSpeed = Math.max(5.5, Math.abs(dot) * BOUNCE_RESTITUTION);
        kart.x += nx * bounceSpeed * clampDt * 0.6;
        kart.z += nz * bounceSpeed * clampDt * 0.6;
        // Reflect heading subtly off impact normal so player doesn't stay pinned
        const rx = vx - (1 + BOUNCE_RESTITUTION) * dot * nx;
        const rz = vz - (1 + BOUNCE_RESTITUTION) * dot * nz;
        const reflSpeed = Math.hypot(rx, rz);
        if (reflSpeed > 2) {
          kart.speed = Math.min(kart.speed * 0.58, reflSpeed * 0.65);
        } else {
          kart.speed *= 0.45;
        }
        // Gentle kick away along normal
        kart.speed = Math.sign(kart.speed || 1) * Math.max(Math.abs(kart.speed), 3.5);
        // Nudge position slightly further on hard bounce
        kart.x += nx * 0.14;
        kart.z += nz * 0.14;
      }
    }
  }

  // Crisp visual drift slip (snaps straight back to full grip when Space is released)
  const targetSlip = kart.isDrifting
    ? -(kart.driftDir !== 0 ? kart.driftDir : kart.steerAngle) * 0.3
    : 0;
  kart.visualSlipAngle = THREE.MathUtils.lerp(
    kart.visualSlipAngle,
    targetSlip,
    Math.min(1, clampDt * (kart.isDrifting ? 11 : 18))
  );

  // Sync smooth driveable terrain elevation, mini crest airtime jumps & slope pitch/roll tilt
  if (getGroundHeightFn) {
    const probe = 1.6;
    const rightX = Math.cos(kart.heading);
    const rightZ = -Math.sin(kart.heading);
    const hCenter = getGroundHeightFn(kart.x, kart.z);
    const hFront = getGroundHeightFn(kart.x + forwardX * probe, kart.z + forwardZ * probe);
    const hBack = getGroundHeightFn(kart.x - forwardX * probe, kart.z - forwardZ * probe);
    const hRight = getGroundHeightFn(kart.x + rightX * probe, kart.z + rightZ * probe);
    const hLeft = getGroundHeightFn(kart.x - rightX * probe, kart.z - rightZ * probe);
    // Use highest support height across center & wheel axes so tires never sink into curved hill meshes
    const supportY = Math.max(hCenter, (hFront + hBack) * 0.5, (hLeft + hRight) * 0.5);
    const prevGroundY = kart.groundY;
    const prevSpeed = Math.abs(kart.speed);

    // Smooth bridge/ramp drop-off & crest launch airtime
    if (!kart.airborne && prevGroundY > supportY + 0.35) {
      kart.airborne = true;
      kart.vy = prevSpeed > 12 ? Math.min(7.5, prevSpeed * 0.2) : 0;
    }

    if (kart.airborne) {
      kart.vy -= 28 * clampDt;
      kart.groundY += kart.vy * clampDt;
      if (kart.groundY <= supportY) {
        // Trigger damped harmonic spring bounce proportional to landing impact
        kart.suspVel = (kart.suspVel ?? 0) + Math.min(2.8, Math.abs(kart.vy) * 0.34);
        kart.groundY = supportY;
        kart.vy = 0;
        kart.airborne = false;
      }
    } else {
      kart.groundY = THREE.MathUtils.lerp(kart.groundY, supportY, 1 - Math.exp(-20 * clampDt));
      kart.vy = 0;
    }

    // Integrate damped harmonic suspension spring (x'' = -k*x - c*v)
    let sOff = kart.suspOffset ?? 0;
    let sVel = kart.suspVel ?? 0;
    if (Math.abs(sOff) > 0.0005 || Math.abs(sVel) > 0.001) {
      const springForce = -135 * sOff - 13.5 * sVel;
      sVel += springForce * clampDt;
      sOff += sVel * clampDt;
      kart.suspOffset = THREE.MathUtils.clamp(sOff, -0.14, 0.28);
      kart.suspVel = sVel;
    } else {
      kart.suspOffset = 0;
      kart.suspVel = 0;
    }

    // Weight-transfer pitch: dive forward when braking, squat back on hard acceleration
    const weightPitch = kart.airborne
      ? 0
      : THREE.MathUtils.clamp(-accelRate * 0.0032, -0.09, 0.078);

    const targetPitch =
      (kart.airborne
        ? THREE.MathUtils.clamp(-kart.vy * 0.04, -0.25, 0.22)
        : -Math.atan2(hFront - hBack, probe * 2) * 0.9) + weightPitch;
    const targetSlopeRoll = kart.airborne
      ? 0
      : Math.atan2(hRight - hLeft, probe * 2) * 0.65;

    // Store slope pitch/roll targets cleanly so syncKartVisuals combines with corner roll without fighting
    kart.slopePitch = targetPitch;
    kart.slopeRoll = targetSlopeRoll;
  }

  // Advance deterministic wheel spin on the fixed physics tick
  kart.wheelSpin += (kart.speed / 0.44) * clampDt;

  return collided;
}

export function resolveKartCollisions(karts: KartEntity[]): void {
  const minDist = KART_RADIUS * 1.95;
  const minDistSq = minDist * minDist;

  for (let i = 0; i < karts.length; i++) {
    if (!karts[i].alive) continue;
    for (let j = i + 1; j < karts.length; j++) {
      if (!karts[j].alive) continue;
      const a = karts[i];
      const b = karts[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const distSq = dx * dx + dz * dz;

      if (distSq < minDistSq) {
        const dist = distSq > 0.0001 ? Math.sqrt(distSq) : 0.01;
        const nx = dx / dist;
        const nz = dz / dist;
        const push = (minDist - dist) * 0.5;

        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;

        // Soft arcade bump speed adjustment
        const avgSpeed = (a.speed + b.speed) * 0.5;
        a.speed = THREE.MathUtils.lerp(a.speed, avgSpeed, 0.25);
        b.speed = THREE.MathUtils.lerp(b.speed, avgSpeed, 0.25);
      }
    }
  }
}

export function syncKartVisuals(
  kart: KartEntity,
  dt: number,
  renderX?: number,
  renderZ?: number,
  renderHeading?: number,
  renderGroundY?: number,
  surfaceY?: number,
  sunDirX?: number,
  sunDirZ?: number,
  camDistSq?: number
): void {
  const { rig } = kart;
  const rx = renderX ?? kart.x;
  const rz = renderZ ?? kart.z;
  const rHeading = renderHeading ?? kart.heading;
  const rGroundY = renderGroundY ?? kart.groundY;
  const tNow = kart.simTime ?? 0;

  const visualHeading = rHeading + kart.visualSlipAngle;
  rig.root.position.set(rx, rGroundY, rz);
  rig.root.rotation.y = visualHeading;

  // Frame-rate independent pitch/roll with physical weight transfer
  // (chassis + driver roll, squat & dive independently while wheels stay aligned inside arches on `root`!)
  rig.bodyGroup.rotation.y = 0;
  const accel = kart.throttleSmooth ?? 0;
  const weightPitch = kart.isBraking
    ? 0.085
    : kart.boostTimer > 0 || kart.boostPadTimer > 0
      ? -0.075
      : -accel * 0.048;
  const targetPitch = (kart.slopePitch ?? 0) + weightPitch;
  const cornerRoll = -kart.steerAngle * THREE.MathUtils.clamp(kart.speed / 22, 0, 1) * 0.145;
  const targetRoll = (kart.slopeRoll ?? 0) + cornerRoll;
  rig.bodyGroup.rotation.x = THREE.MathUtils.lerp(
    rig.bodyGroup.rotation.x,
    targetPitch,
    1 - Math.exp(-11 * dt)
  );
  rig.bodyGroup.rotation.z = THREE.MathUtils.lerp(
    rig.bodyGroup.rotation.z,
    targetRoll,
    1 - Math.exp(-10 * dt)
  );

  // Suspension travel lowers/bounces the sprung body while wheels remain firmly planted on road
  const roadRipple = Math.sin(tNow * 24 + rHeading) * 0.012 * (Math.abs(kart.speed) / 20);
  const compDrop = kart.suspOffset ?? 0;
  rig.bodyGroup.position.y = THREE.MathUtils.clamp(-compDrop + roadRipple, -0.14, 0.14);

  // Subtle coilover strut compression reacting to suspension bounce
  if (rig.shockStruts && rig.shockStruts.length > 0) {
    const strutScale = THREE.MathUtils.clamp(1 - compDrop * 2.1, 0.72, 1.18);
    for (const strut of rig.shockStruts) {
      strut.scale.y = strutScale;
    }
  }

  // Rotate cockpit steering wheel proportionally with front-wheel steering angle
  if (rig.steeringWheel) {
    rig.steeringWheel.rotation.z = -kart.steerAngle * 0.92;
  }

  // Lightweight distance LOD for mobile/desktop fillrate savings
  if (camDistSq !== undefined && rig.lodDetailMeshes && rig.lodDetailMeshes.length > 0) {
    const showDetail = camDistSq < 3025; // ~55m threshold
    for (const m of rig.lodDetailMeshes) {
      if (m.visible !== showDetail) m.visible = showDetail;
    }
  }

  // Dynamic rear LED brake bar intensity (bright red glow when braking)
  const targetBrakeGlow = kart.isBraking ? 2.6 : rig.headlightsGroup.visible ? 1.15 : 0.35;
  rig.brakeLightMat.emissiveIntensity = THREE.MathUtils.lerp(
    rig.brakeLightMat.emissiveIntensity,
    targetBrakeGlow,
    1 - Math.exp(-16 * dt)
  );

  // Dynamic grounded contact shadow: stays flush on the surface underneath,
  // softens & expands while airborne, respects stealth fade, and nudges away from the sun!
  const airHeight = surfaceY !== undefined ? Math.max(0, rGroundY - surfaceY) : 0;
  rig.contactShadow.position.y = Math.min(
    0.045,
    (surfaceY !== undefined ? surfaceY - rGroundY : 0) + 0.045
  );
  if (sunDirX !== undefined && sunDirZ !== undefined) {
    const off = 0.28 + airHeight * 0.24;
    const wx = -sunDirX * off;
    const wz = -sunDirZ * off;
    const cH = Math.cos(visualHeading);
    const sH = Math.sin(visualHeading);
    rig.contactShadow.position.x = wx * cH - wz * sH;
    rig.contactShadow.position.z = wx * sH + wz * cH;
  }
  const sScale = 1 + Math.min(airHeight * 0.14, 0.55);
  rig.contactShadow.scale.set(sScale, 1, sScale);
  const sMat = rig.contactShadow.material as THREE.MeshBasicMaterial;
  const targetAlpha = Math.max(0.16, 0.82 - airHeight * 0.12) * (kart.lastOpacity ?? 1);
  if (Math.abs(sMat.opacity - targetAlpha) > 0.01) {
    sMat.opacity = targetAlpha;
  }

  // Rotate front wheel pivots for steering
  for (const pivot of rig.frontWheelPivots) {
    pivot.rotation.y = -kart.steerAngle * 0.45;
  }

  // Dynamic driver lean into turns & slight lean back on boost
  const targetDriverRoll = -kart.steerAngle * 0.24;
  const targetDriverPitch = kart.boostTimer > 0 || kart.boostPadTimer > 0 ? -0.18 : kart.isBraking ? 0.1 : 0;
  rig.driverGroup.rotation.z = THREE.MathUtils.lerp(
    rig.driverGroup.rotation.z,
    targetDriverRoll,
    1 - Math.exp(-12 * dt)
  );
  rig.driverGroup.rotation.x = THREE.MathUtils.lerp(
    rig.driverGroup.rotation.x,
    targetDriverPitch,
    1 - Math.exp(-10 * dt)
  );

  // Apply deterministic wheel spin accumulated in fixed physics step
  for (const wheel of rig.wheels) {
    wheel.rotation.x = kart.wheelSpin;
  }

  // Boost exhaust flames (frame-rate independent warm flicker)
  const isBoosting = kart.boostTimer > 0 || kart.boostPadTimer > 0;
  for (let fi = 0; fi < rig.boostFlames.length; fi++) {
    const flame = rig.boostFlames[fi];
    flame.visible = isBoosting;
    if (isBoosting) {
      const wave = 0.5 + 0.5 * Math.sin(tNow * 58 + fi * 1.9);
      const flicker = (kart.boostPadTimer > 0 ? 1.15 : 0.85) + wave * 0.5;
      flame.scale.set(1, 1, flicker);
      const mat = flame.material as THREE.MeshBasicMaterial;
      mat.color.setHex(wave > 0.65 ? 0xfef08a : 0xf97316);
    }
  }

  // Translucent energy Shield bubble pulse (deterministic simTime)
  const shieldActive = kart.shieldTimer > 0;
  rig.shieldBubble.visible = shieldActive;
  if (shieldActive) {
    const t = tNow * 8.0;
    const pulse = 1 + Math.sin(t * 2.2) * 0.04;
    rig.shieldBubble.scale.setScalar(pulse);
    rig.shieldBubble.rotation.y += dt * 1.4;
    const bubbleMat = rig.shieldBubble.material as THREE.MeshBasicMaterial;
    if (kart.shieldTimer < 1.2) {
      bubbleMat.opacity = Math.sin(t * 6) > 0 ? 0.32 : 0.1;
    } else {
      bubbleMat.opacity = 0.24 + Math.sin(t) * 0.05;
    }
  }

  // Drift spark indicators
  const showSparks = kart.isDrifting && kart.speed > DRIFT_MIN_SPEED;
  for (let si = 0; si < rig.driftSparks.length; si++) {
    const spark = rig.driftSparks[si];
    spark.visible = showSparks;
    if (showSparks) {
      const isCharged = kart.driftCharge >= DRIFT_CHARGE_THRESHOLD;
      const mat = spark.material as THREE.MeshBasicMaterial;
      mat.color.setHex(isCharged ? 0xf5c84c : 0xf97316);
      const s = (isCharged ? 1.25 : 0.8) + 0.35 * (0.5 + 0.5 * Math.sin(tNow * 45 + si));
      spark.scale.setScalar(s);
      spark.rotation.x += dt * 14;
      spark.rotation.y += dt * 11;
    }
  }

  // Sync miniature 3D weapon prop attachment on kart
  const heldType = kart.alive && kart.weapon ? kart.weapon.type : null;
  for (const [wType, prop] of Object.entries(rig.weaponProps) as Array<[WeaponType, THREE.Object3D]>) {
    prop.visible = wType === heldType;
    if (prop.visible) {
      if (wType === 'fire' || wType === 'ice') {
        prop.rotation.y += dt * 4.5;
        prop.rotation.x += dt * 2.0;
      } else if (wType === 'thunder') {
        prop.rotation.y += dt * 6.0;
        prop.rotation.z += dt * 3.0;
      }
    }
  }

  // Grounded elemental status feedback, hit flash & spawn-protection tint
  const mat = rig.primaryMat;
  if (kart.hitFlashTimer && kart.hitFlashTimer > 0) {
    kart.hitFlashTimer = Math.max(0, kart.hitFlashTimer - dt);
    mat.emissive.setHex(0xffffff);
    mat.emissiveIntensity = 0.85;
  } else if (kart.invulnTimer > 0 && kart.alive) {
    const pulse = 0.2 + 0.16 * Math.sin(tNow * 20);
    mat.emissive.setHex(0xe8d5a8);
    mat.emissiveIntensity = pulse;
  } else if (kart.statusEffect === 'burning' && (kart.burnTimer ?? 0) > 0) {
    mat.emissive.setHex(0xff5a1f);
    mat.emissiveIntensity = 0.35 + 0.2 * Math.sin(tNow * 25);
  } else if (kart.statusEffect === 'frozen' && kart.slowTimer > 0) {
    mat.emissive.setHex(0x67e8f9);
    mat.emissiveIntensity = 0.38;
  } else if (kart.statusEffect === 'shocked' && kart.slowTimer > 0) {
    mat.emissive.setHex(0xf5c84c);
    mat.emissiveIntensity = Math.sin(tNow * 40) > 0 ? 0.42 : 0.12;
  } else if (kart.statusEffect === 'soaked' && kart.slowTimer > 0) {
    mat.emissive.setHex(0x0284c7);
    mat.emissiveIntensity = 0.28;
  } else if (mat.emissiveIntensity !== 0) {
    mat.emissive.setHex(0x000000);
    mat.emissiveIntensity = 0;
  }
}

export function setKartOpacity(rig: KartMeshRig, opacity: number): void {
  const transparent = opacity < 0.99;
  rig.root.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh &&
      obj !== rig.playerRing &&
      obj !== rig.contactShadow &&
      obj !== rig.shieldBubble &&
      obj.parent !== rig.shieldBubble
    ) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (mat.transparent !== transparent) {
          mat.transparent = transparent;
          mat.needsUpdate = true;
        }
        mat.opacity = opacity;
      }
    }
  });
}

export function disposeKartRig(rig: KartMeshRig): void {
  const sharedMaps = new Set<THREE.Texture>([
    getContactShadowTexture(),
    getPaintFlakeTexture(),
    getTirePBR().map,
    getTirePBR().normalMap,
    getTirePBR().bumpMap,
    getTirePBR().roughnessMap,
    getSteelPBR().map,
    getSteelPBR().normalMap,
    getSteelPBR().bumpMap,
    getSteelPBR().roughnessMap,
  ]);
  rig.root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if ('map' in m && m.map instanceof THREE.Texture && !sharedMaps.has(m.map)) {
          m.map.dispose();
        }
        m.dispose();
      }
    }
  });
}
