import * as THREE from 'three';
import type { WeaponState, WeaponType } from './weapons';
import type { TopperId } from './skins';
import { createContactShadowTexture } from './textures';

let sharedContactShadowTex: THREE.CanvasTexture | null = null;
function getContactShadowTexture(): THREE.CanvasTexture {
  if (!sharedContactShadowTex) {
    sharedContactShadowTex = createContactShadowTexture();
  }
  return sharedContactShadowTex;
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

  // Glossy painted metallic clearcoat body vs matte rubber tires & chrome exhausts
  const primaryMat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.25,
    metalness: 0.45,
    clearcoat: 0.72,
    clearcoatRoughness: 0.14,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.34,
    metalness: 0.22,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x1f2937,
    roughness: 0.85,
    metalness: 0.15,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    roughness: 0.14,
    metalness: 0.9,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.92,
    metalness: 0.05,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.22,
    metalness: 0.72,
  });
  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: helmetColor,
    roughness: 0.2,
    metalness: 0.25,
    clearcoat: 0.85,
    clearcoatRoughness: 0.1,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.12,
    metalness: 0.85,
  });

  // Smooth rounded/bevelled helper for polished arcade kart silhouette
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
      bevelSegments: 2,
      curveSegments: 4,
    });
    geo.rotateX(Math.PI / 2);
    geo.center();
    return geo;
  };

  // Main bevelled chassis floor
  const chassis = new THREE.Mesh(createRoundedBox(1.74, 0.4, 2.78, 0.24, 0.06), primaryMat);
  chassis.position.set(0, 0.56, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  bodyGroup.add(chassis);

  // Tapered rounded front nose
  const nose = new THREE.Mesh(createRoundedBox(1.26, 0.32, 0.88, 0.26, 0.05), primaryMat);
  nose.position.set(0, 0.5, 1.65);
  nose.rotation.x = 0.14;
  nose.castShadow = true;
  nose.receiveShadow = true;
  bodyGroup.add(nose);

  // White racing stripe on nose
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 2.3), accentMat);
  stripe.position.set(0, 0.76, 0.92);
  bodyGroup.add(stripe);

  // Rounded aerodynamic side pods
  const podGeo = createRoundedBox(0.38, 0.38, 1.58, 0.14, 0.05);
  const leftPod = new THREE.Mesh(podGeo, accentMat);
  leftPod.position.set(-0.98, 0.52, -0.05);
  leftPod.castShadow = true;
  bodyGroup.add(leftPod);

  const rightPod = new THREE.Mesh(podGeo, accentMat);
  rightPod.position.set(0.98, 0.52, -0.05);
  rightPod.castShadow = true;
  bodyGroup.add(rightPod);

  // Front & rear bumpers
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.2, 0.28), darkMat);
  frontBumper.position.set(0, 0.38, 2.02);
  frontBumper.castShadow = true;
  bodyGroup.add(frontBumper);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.24, 0.3), darkMat);
  rearBumper.position.set(0, 0.42, -1.48);
  rearBumper.castShadow = true;
  bodyGroup.add(rearBumper);

  // Engine block behind seat
  const engine = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 0.72), darkMat);
  engine.position.set(0, 0.88, -0.95);
  engine.castShadow = true;
  bodyGroup.add(engine);

  // Rear spoiler struts + wing
  const strutGeo = new THREE.BoxGeometry(0.12, 0.72, 0.22);
  const leftStrut = new THREE.Mesh(strutGeo, darkMat);
  leftStrut.position.set(-0.56, 1.12, -1.16);
  leftStrut.rotation.x = -0.18;
  leftStrut.castShadow = true;
  bodyGroup.add(leftStrut);

  const rightStrut = new THREE.Mesh(strutGeo, darkMat);
  rightStrut.position.set(0.56, 1.12, -1.16);
  rightStrut.rotation.x = -0.18;
  rightStrut.castShadow = true;
  bodyGroup.add(rightStrut);

  const spoilerWing = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.12, 0.56), primaryMat);
  spoilerWing.position.set(0, 1.5, -1.25);
  spoilerWing.rotation.x = 0.2;
  spoilerWing.castShadow = true;
  bodyGroup.add(spoilerWing);

  // Spoiler end plates
  const plateGeo = new THREE.BoxGeometry(0.08, 0.34, 0.62);
  const leftPlate = new THREE.Mesh(plateGeo, accentMat);
  leftPlate.position.set(-1.04, 1.52, -1.25);
  leftPlate.castShadow = true;
  bodyGroup.add(leftPlate);

  const rightPlate = new THREE.Mesh(plateGeo, accentMat);
  rightPlate.position.set(1.04, 1.52, -1.25);
  rightPlate.castShadow = true;
  bodyGroup.add(rightPlate);

  // Twin slightly angled chrome exhaust pipes
  const exhaustGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.62, 10);
  exhaustGeo.rotateX(Math.PI / 2 - 0.16);
  const leftExhaust = new THREE.Mesh(exhaustGeo, metalMat);
  leftExhaust.position.set(-0.36, 0.9, -1.44);
  leftExhaust.castShadow = true;
  bodyGroup.add(leftExhaust);

  const rightExhaust = new THREE.Mesh(exhaustGeo, metalMat);
  rightExhaust.position.set(0.36, 0.9, -1.44);
  rightExhaust.castShadow = true;
  bodyGroup.add(rightExhaust);

  // Boost flames (hidden when not boosting)
  const flameGeo = new THREE.ConeGeometry(0.16, 0.95, 8);
  flameGeo.rotateX(-Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const boostFlames: THREE.Mesh[] = [];
  for (const xOffset of [-0.34, 0.34]) {
    const flame = new THREE.Mesh(flameGeo, flameMat.clone());
    flame.position.set(xOffset, 0.86, -2.02);
    flame.visible = false;
    bodyGroup.add(flame);
    boostFlames.push(flame);
  }

  // Drift sparks behind rear tires
  const sparkGeo = new THREE.OctahedronGeometry(0.18, 0);
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfb923c });
  const driftSparks: THREE.Mesh[] = [];
  for (const xOffset of [-1.05, 1.05]) {
    const spark = new THREE.Mesh(sparkGeo, sparkMat.clone());
    spark.position.set(xOffset, 0.25, -1.35);
    spark.visible = false;
    bodyGroup.add(spark);
    driftSparks.push(spark);
  }

  // Seat + steering wheel
  const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.68, 0.2), darkMat);
  seatBack.position.set(0, 1.04, -0.45);
  seatBack.rotation.x = -0.22;
  seatBack.castShadow = true;
  bodyGroup.add(seatBack);

  const steeringWheel = new THREE.Mesh(
    new THREE.TorusGeometry(0.24, 0.045, 6, 12),
    darkMat
  );
  steeringWheel.position.set(0, 1.08, 0.62);
  steeringWheel.rotation.x = -0.35;
  bodyGroup.add(steeringWheel);

  // Driver torso + head + toppers grouped for dynamic cornering lean!
  const driverGroup = new THREE.Group();
  driverGroup.position.set(0, 0.78, -0.06);
  bodyGroup.add(driverGroup);

  const torso = new THREE.Mesh(createRoundedBox(0.78, 0.62, 0.56, 0.16, 0.05), accentMat);
  torso.position.set(0, 0.27, 0);
  torso.castShadow = true;
  driverGroup.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12), helmetMat);
  head.position.set(0, 0.84, 0.02);
  head.castShadow = true;
  driverGroup.add(head);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.58, 0.2, 0.28),
    visorMat
  );
  visor.position.set(0, 0.86, 0.34);
  driverGroup.add(visor);

  // Driver Toppers / Hats (procedural 3D options attached to driverGroup so they lean too!)
  const visorTopper = new THREE.Group();
  visorTopper.position.set(0, -0.78, 0.06);
  const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.42), accentMat);
  capBrim.position.set(0, 1.82, 0.34);
  capBrim.rotation.x = 0.12;
  capBrim.castShadow = true;
  const aeroFin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 0.56), primaryMat);
  aeroFin.position.set(0, 2.06, -0.06);
  aeroFin.rotation.x = -0.18;
  aeroFin.castShadow = true;
  visorTopper.add(capBrim, aeroFin);
  driverGroup.add(visorTopper);

  const crownTopper = new THREE.Group();
  crownTopper.position.set(0, -0.78, 0.06);
  const crownMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xca8a04,
    emissiveIntensity: 0.25,
    roughness: 0.22,
    metalness: 0.72,
  });
  const crownBand = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.22, 8), crownMat);
  crownBand.position.set(0, 2.06, -0.04);
  crownBand.castShadow = true;
  crownTopper.add(crownBand);
  const spikeGeo = new THREE.ConeGeometry(0.1, 0.26, 4);
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const spike = new THREE.Mesh(spikeGeo, crownMat);
    spike.position.set(Math.cos(angle) * 0.24, 2.25, -0.04 + Math.sin(angle) * 0.24);
    spike.castShadow = true;
    crownTopper.add(spike);
  }
  driverGroup.add(crownTopper);

  const flagTopper = new THREE.Group();
  flagTopper.position.set(0, -0.78, 0.06);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.6, roughness: 0.3 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.15, 6), poleMat);
  pole.position.set(0, 2.48, -0.18);
  pole.rotation.x = -0.15;
  pole.castShadow = true;
  const flagMat = new THREE.MeshBasicMaterial({ color: 0xf97316, side: THREE.DoubleSide });
  const flagCloth = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.56), flagMat);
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
  const shieldGeo = new THREE.SphereGeometry(2.48, 18, 14);
  const shieldMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const shieldBubble = new THREE.Mesh(shieldGeo, shieldMat);
  shieldBubble.position.set(0, 1.25, 0.05);
  shieldBubble.visible = false;
  // Subtle wireframe shell for sci-fi energy look
  const shieldWireGeo = new THREE.SphereGeometry(2.52, 12, 10);
  const shieldWireMat = new THREE.MeshBasicMaterial({
    color: 0xa5f3fc,
    wireframe: true,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const shieldWire = new THREE.Mesh(shieldWireGeo, shieldWireMat);
  shieldBubble.add(shieldWire);
  root.add(shieldBubble);

  // Lightweight procedural 3D weapon indicator props attached to the kart
  const propMountY = 1.66;
  const propMountX = 1.05;

  const rocketProp = new THREE.Group();
  const rTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.18, 0.95, 8),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.45, roughness: 0.35 })
  );
  rTube.rotation.x = Math.PI / 2;
  const rTip = new THREE.Mesh(
    new THREE.ConeGeometry(0.17, 0.35, 8),
    new THREE.MeshBasicMaterial({ color: 0xf97316 })
  );
  rTip.rotation.x = Math.PI / 2;
  rTip.position.z = 0.6;
  rocketProp.add(rTube, rTip);
  rocketProp.position.set(propMountX, propMountY, 0.15);

  const homingProp = new THREE.Group();
  const hPod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.2, 0.92, 8),
    new THREE.MeshStandardMaterial({ color: 0xf5d0fe, emissive: 0xc026d3, emissiveIntensity: 0.8 })
  );
  hPod.rotation.x = Math.PI / 2;
  const hTip = new THREE.Mesh(
    new THREE.ConeGeometry(0.19, 0.36, 8),
    new THREE.MeshBasicMaterial({ color: 0xe879f9 })
  );
  hTip.rotation.x = Math.PI / 2;
  hTip.position.z = 0.58;
  homingProp.add(hPod, hTip);
  homingProp.position.set(propMountX, propMountY, 0.15);

  const missileProp = new THREE.Group();
  const mBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.12, 0.72, 8),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.7, roughness: 0.3 })
  );
  mBody.rotation.x = Math.PI / 2;
  const mTip = new THREE.Mesh(
    new THREE.ConeGeometry(0.13, 0.28, 8),
    new THREE.MeshBasicMaterial({ color: 0xf97316 })
  );
  mTip.rotation.x = Math.PI / 2;
  mTip.position.z = 0.5;
  missileProp.add(mBody, mTip);
  missileProp.position.set(propMountX, propMountY, 0.2);

  const fireProp = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.28, 0),
    new THREE.MeshBasicMaterial({ color: 0xff5a1f })
  );
  fireProp.position.set(propMountX, propMountY, 0.2);

  const waterProp = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85 })
  );
  waterProp.position.set(propMountX, propMountY, 0.2);

  const thunderProp = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.3, 0),
    new THREE.MeshBasicMaterial({ color: 0xfacc15, wireframe: true })
  );
  thunderProp.position.set(0, 2.5, -0.8);

  const iceProp = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.28, 0),
    new THREE.MeshBasicMaterial({ color: 0xa5f3fc })
  );
  iceProp.scale.set(0.75, 0.75, 1.45);
  iceProp.position.set(propMountX, propMountY, 0.22);

  const megaProp = new THREE.Group();
  const mgBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.22, 1.05, 8),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.82, roughness: 0.25 })
  );
  mgBody.rotation.x = Math.PI / 2;
  const mgTip = new THREE.Mesh(
    new THREE.ConeGeometry(0.24, 0.42, 8),
    new THREE.MeshBasicMaterial({ color: 0xef4444 })
  );
  mgTip.rotation.x = Math.PI / 2;
  mgTip.position.z = 0.7;
  megaProp.add(mgBody, mgTip);
  megaProp.position.set(propMountX, propMountY + 0.05, 0.1);

  // Brutal Post-Apocalyptic Combat Rig Armor (shared low-poly heavy metal)
  const armorSteelMat = new THREE.MeshStandardMaterial({
    color: 0x27272a,
    roughness: 0.52,
    metalness: 0.82,
  });
  const spikeMat = new THREE.MeshStandardMaterial({
    color: 0xa1a1aa,
    roughness: 0.3,
    metalness: 0.9,
  });
  const redVisorMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  // 1. Jagged Front Spiked Ramming Plow
  const plowBar = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.48, 0.36), armorSteelMat);
  plowBar.position.set(0, 0.46, 1.88);
  bodyGroup.add(plowBar);
  const plowSpikeGeo = new THREE.ConeGeometry(0.11, 0.52, 5);
  plowSpikeGeo.rotateX(Math.PI / 2);
  for (let i = -3; i <= 3; i++) {
    const spike = new THREE.Mesh(plowSpikeGeo, spikeMat);
    spike.position.set(i * 0.32, 0.46, 2.26);
    bodyGroup.add(spike);
  }

  // 2. Dual Vertical Armored Smokestacks
  const stackGeo = new THREE.CylinderGeometry(0.1, 0.12, 1.55, 6);
  for (const side of [-0.72, 0.72]) {
    const stack = new THREE.Mesh(stackGeo, armorSteelMat);
    stack.position.set(side, 1.48, -0.78);
    stack.rotation.x = -0.14;
    bodyGroup.add(stack);
  }

  // 3. Barred Cockpit Roll-Cage + Glowing Red Visor Slits
  const cageGeo = new THREE.BoxGeometry(0.08, 0.85, 0.08);
  for (const sx of [-0.52, 0.52]) {
    for (const sz of [-0.1, 0.52]) {
      const bar = new THREE.Mesh(cageGeo, armorSteelMat);
      bar.position.set(sx, 1.45, sz);
      bodyGroup.add(bar);
    }
  }
  const cageTop = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.09, 0.7), armorSteelMat);
  cageTop.position.set(0, 1.86, 0.21);
  bodyGroup.add(cageTop);

  const visorSlit = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.12, 0.06), redVisorMat);
  visorSlit.position.set(0, 1.42, 0.56);
  bodyGroup.add(visorSlit);

  // 4. Side Armor Blades / Hazard Plating
  const bladeGeo = new THREE.BoxGeometry(0.14, 0.28, 1.65);
  for (const side of [-1.18, 1.18]) {
    const plate = new THREE.Mesh(bladeGeo, armorSteelMat);
    plate.position.set(side, 0.62, 0.05);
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

  // Dual front headlight beams / cones + glowing rear brake/tail lights (lit in Night/Rain/Monsoon!)
  const headlightsGroup = new THREE.Group();
  const lensGeo = new THREE.SphereGeometry(0.14, 8, 8);
  const lensMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const coneGeo = new THREE.ConeGeometry(1.55, 8.2, 10, 1, true);
  coneGeo.rotateX(-Math.PI / 2);
  coneGeo.translate(0, 0, 4.1);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xfef9c3,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (const xOff of [-0.56, 0.56]) {
    const lens = new THREE.Mesh(lensGeo, lensMat);
    lens.position.set(xOff, 0.54, 1.98);
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(xOff, 0.42, 2.02);
    headlightsGroup.add(lens, cone);
  }
  headlightsGroup.visible = false;
  bodyGroup.add(headlightsGroup);

  const tailLights: THREE.Mesh[] = [];
  const tailGeo = new THREE.BoxGeometry(0.28, 0.12, 0.08);
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  for (const xOff of [-0.62, 0.62]) {
    const tail = new THREE.Mesh(tailGeo, tailMat);
    tail.position.set(xOff, 0.56, -1.62);
    tail.visible = false;
    bodyGroup.add(tail);
    tailLights.push(tail);
  }

  // Soft grounded contact shadow / AO oval right under every kart
  const shadowGeo = new THREE.PlaneGeometry(3.2, 4.3);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.05;
  root.add(contactShadow);

  // Subtle player indicator ring on the ground for instant readability
  let playerRing: THREE.Mesh | undefined;
  if (isPlayer) {
    const ringGeo = new THREE.RingGeometry(1.75, 2.02, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    playerRing = new THREE.Mesh(ringGeo, ringMat);
    playerRing.position.y = 0.04;
    root.add(playerRing);
  }

  // 4 rotating wheels (front wheels in steering pivots)
  const frontWheelPivots: THREE.Group[] = [];
  const wheels: THREE.Mesh[] = [];

  const createWheel = (radius: number, width: number) => {
    const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 16);
    tireGeo.rotateZ(Math.PI / 2);
    const wheel = new THREE.Mesh(tireGeo, tireMat);
    wheel.castShadow = true;
    wheel.receiveShadow = true;

    const rimGeo = new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.04, 8);
    rimGeo.rotateZ(Math.PI / 2);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    wheel.add(rim);

    // Spoke bar so wheel spin is clearly visible
    const spokeGeo = new THREE.BoxGeometry(width + 0.08, radius * 0.9, radius * 0.24);
    const spoke = new THREE.Mesh(spokeGeo, primaryMat);
    wheel.add(spoke);

    return wheel;
  };

  // Front wheels
  const frontOffsets: Array<[number, number, number]> = [
    [-1.08, 0.42, 0.98],
    [1.08, 0.42, 0.98],
  ];
  for (const [x, y, z] of frontOffsets) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    const wheel = createWheel(0.42, 0.4);
    pivot.add(wheel);
    bodyGroup.add(pivot);
    frontWheelPivots.push(pivot);
    wheels.push(wheel);
  }

  // Rear wheels (slightly wider & chunkier for arcade kart silhouette)
  const rearOffsets: Array<[number, number, number]> = [
    [-1.14, 0.48, -0.92],
    [1.14, 0.48, -0.92],
  ];
  for (const [x, y, z] of rearOffsets) {
    const wheel = createWheel(0.48, 0.5);
    wheel.position.set(x, y, z);
    bodyGroup.add(wheel);
    wheels.push(wheel);
  }

  return {
    root,
    bodyGroup,
    driverGroup,
    frontWheelPivots,
    wheels,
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
  for (const tail of rig.tailLights) {
    tail.visible = headlightsOn;
  }
  // Wet sheen during Rain/Monsoon lowers paint roughness slightly for crisp sky reflections
  rig.primaryMat.roughness = THREE.MathUtils.lerp(0.25, 0.08, wetness);
  rig.primaryMat.clearcoatRoughness = THREE.MathUtils.lerp(0.14, 0.04, wetness);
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

  // Instant yet slightly smoothed steering (~0.20 lerp factor per 60Hz frame)
  const targetSteer = input.steer;
  const steerLerp = 1 - Math.pow(0.8, clampDt * 60);
  kart.steerAngle = THREE.MathUtils.lerp(kart.steerAngle, targetSteer, steerLerp);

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

  if (input.throttle > 0) {
    const accel = isBoosting ? ACCELERATION * 1.35 : ACCELERATION * speedMult;
    kart.speed += input.throttle * accel * clampDt;
  } else if (input.throttle < 0) {
    if (kart.speed > 0.5) {
      kart.speed += input.throttle * BRAKE_DECEL * clampDt;
    } else {
      kart.speed += input.throttle * (ACCELERATION * 0.78) * clampDt;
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
        kart.groundY = supportY;
        kart.vy = 0;
        kart.airborne = false;
      }
    } else {
      kart.groundY = THREE.MathUtils.lerp(kart.groundY, supportY, Math.min(1, clampDt * 20));
      kart.vy = 0;
    }

    const targetPitch = kart.airborne
      ? THREE.MathUtils.clamp(-kart.vy * 0.04, -0.25, 0.22)
      : -Math.atan2(hFront - hBack, probe * 2) * 0.9;
    const targetSlopeRoll = kart.airborne
      ? 0
      : Math.atan2(hRight - hLeft, probe * 2) * 0.65;

    kart.rig.bodyGroup.rotation.x = THREE.MathUtils.lerp(
      kart.rig.bodyGroup.rotation.x,
      targetPitch,
      Math.min(1, clampDt * 10)
    );
    kart.rig.bodyGroup.rotation.z = THREE.MathUtils.lerp(
      kart.rig.bodyGroup.rotation.z,
      targetSlopeRoll,
      Math.min(1, clampDt * 8)
    );
  }

  // Sync Three.js rig transforms
  syncKartVisuals(kart, clampDt);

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

export function syncKartVisuals(kart: KartEntity, dt: number): void {
  const { rig } = kart;
  rig.root.position.set(kart.x, kart.groundY, kart.z);
  rig.root.rotation.y = kart.heading;

  // Drift chassis slip + cornering body roll
  rig.bodyGroup.rotation.y = kart.visualSlipAngle;
  const targetRoll = -kart.steerAngle * THREE.MathUtils.clamp(kart.speed / 24, 0, 1) * 0.1;
  rig.bodyGroup.rotation.z = THREE.MathUtils.lerp(
    rig.bodyGroup.rotation.z,
    targetRoll,
    Math.min(1, dt * 10)
  );

  // Exact pitch/roll lift compensation so front/rear/side tires NEVER clip/sink into the ground!
  const pitchDrop = Math.abs(Math.sin(rig.bodyGroup.rotation.x)) * 1.02;
  const rollDrop = Math.abs(Math.sin(rig.bodyGroup.rotation.z)) * 1.14;
  const bounce = Math.sin(performance.now() * 0.025 + kart.heading) * 0.015 * (Math.abs(kart.speed) / 20);
  rig.bodyGroup.position.y = Math.max(0.08, pitchDrop + rollDrop + 0.04) + Math.abs(bounce);

  // Keep grounded contact shadow flush on the grass beneath the kart
  rig.contactShadow.position.y = 0.05;

  // Rotate front wheel pivots for steering
  for (const pivot of rig.frontWheelPivots) {
    pivot.rotation.y = -kart.steerAngle * 0.45;
  }

  // Dynamic driver lean into turns & slight lean back on boost
  const targetDriverRoll = -kart.steerAngle * 0.22;
  const targetDriverPitch = kart.boostTimer > 0 || kart.boostPadTimer > 0 ? -0.16 : 0;
  rig.driverGroup.rotation.z = THREE.MathUtils.lerp(
    rig.driverGroup.rotation.z,
    targetDriverRoll,
    Math.min(1, dt * 12)
  );
  rig.driverGroup.rotation.x = THREE.MathUtils.lerp(
    rig.driverGroup.rotation.x,
    targetDriverPitch,
    Math.min(1, dt * 10)
  );

  // Spin all 4 wheels according to kart speed
  kart.wheelSpin += (kart.speed / 0.44) * dt;
  for (const wheel of rig.wheels) {
    wheel.rotation.x = kart.wheelSpin;
  }

  // Boost exhaust flames
  const isBoosting = kart.boostTimer > 0 || kart.boostPadTimer > 0;
  for (const flame of rig.boostFlames) {
    flame.visible = isBoosting;
    if (isBoosting) {
      const flicker = (kart.boostPadTimer > 0 ? 1.15 : 0.8) + Math.random() * 0.55;
      flame.scale.set(1, 1, flicker);
      const mat = flame.material as THREE.MeshBasicMaterial;
      mat.color.setHex(
        kart.boostPadTimer > 0 ? 0x22d3ee : flicker > 1.1 ? 0xfef08a : 0x38bdf8
      );
    }
  }

  // Cyan energy Shield bubble pulse
  const shieldActive = kart.shieldTimer > 0;
  rig.shieldBubble.visible = shieldActive;
  if (shieldActive) {
    const t = performance.now() * 0.008;
    const pulse = 1 + Math.sin(t * 2.2) * 0.04;
    rig.shieldBubble.scale.setScalar(pulse);
    rig.shieldBubble.rotation.y += dt * 1.4;
    const bubbleMat = rig.shieldBubble.material as THREE.MeshBasicMaterial;
    // Subtle blink in final 1.2s so player knows shield is expiring
    if (kart.shieldTimer < 1.2) {
      bubbleMat.opacity = Math.sin(t * 6) > 0 ? 0.34 : 0.1;
    } else {
      bubbleMat.opacity = 0.28 + Math.sin(t) * 0.05;
    }
  }

  // Drift spark indicators
  const showSparks = kart.isDrifting && kart.speed > DRIFT_MIN_SPEED;
  for (const spark of rig.driftSparks) {
    spark.visible = showSparks;
    if (showSparks) {
      const isCharged = kart.driftCharge >= DRIFT_CHARGE_THRESHOLD;
      const mat = spark.material as THREE.MeshBasicMaterial;
      mat.color.setHex(isCharged ? 0x38bdf8 : 0xfb923c);
      const s = (isCharged ? 1.35 : 0.85) + Math.random() * 0.45;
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

  // Grounded elemental status feedback, hit flash & spawn-protection tint (zero extra meshes!)
  const mat = rig.primaryMat;
  if (kart.hitFlashTimer && kart.hitFlashTimer > 0) {
    kart.hitFlashTimer = Math.max(0, kart.hitFlashTimer - dt);
    mat.emissive.setHex(0xffffff);
    mat.emissiveIntensity = 0.85;
  } else if (kart.invulnTimer > 0 && kart.alive) {
    const pulse = 0.22 + 0.18 * Math.sin(performance.now() * 0.02);
    mat.emissive.setHex(0xe0f2fe);
    mat.emissiveIntensity = pulse;
  } else if (kart.statusEffect === 'burning' && (kart.burnTimer ?? 0) > 0) {
    mat.emissive.setHex(0xff5a1f);
    mat.emissiveIntensity = 0.35 + 0.2 * Math.sin(performance.now() * 0.025);
  } else if (kart.statusEffect === 'frozen' && kart.slowTimer > 0) {
    mat.emissive.setHex(0x67e8f9);
    mat.emissiveIntensity = 0.38;
  } else if (kart.statusEffect === 'shocked' && kart.slowTimer > 0) {
    mat.emissive.setHex(0xfacc15);
    mat.emissiveIntensity = Math.random() > 0.5 ? 0.42 : 0.12;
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
  rig.root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m.dispose());
      } else {
        obj.material.dispose();
      }
    }
  });
}
