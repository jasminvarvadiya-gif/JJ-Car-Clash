export type VehicleId = 'classic' | 'formula' | 'buggy' | 'interceptor';

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  subtitle: string;
  costCoins: number;
  freeMilestoneLabel: string;
  speedBonusPct: number;
  boostBonusPct: number;
  hullBonus: number;
  accentTag: string;
}

export const VEHICLES: VehicleSpec[] = [
  {
    id: 'classic',
    name: 'WAR RIG',
    subtitle: 'Juggernaut • Spiked plow, dual smokestacks & roof pods',
    costCoins: 0,
    freeMilestoneLabel: 'UNLOCKED',
    speedBonusPct: 0,
    boostBonusPct: 0,
    hullBonus: 0,
    accentTag: 'JUGGERNAUT',
  },
  {
    id: 'buggy',
    name: 'DREAD BUGGY',
    subtitle: 'Road Hunter • Steel roll-cage & side razor blades',
    costCoins: 0,
    freeMilestoneLabel: 'FREE — 5 KOs',
    speedBonusPct: 2,
    boostBonusPct: 4,
    hullBonus: 4,
    accentTag: 'ROAD HUNTER',
  },
  {
    id: 'formula',
    name: 'HELLHOUND TRUCK',
    subtitle: 'Demolition Beast • Armored hull & twin roof cannons',
    costCoins: 0,
    freeMilestoneLabel: 'FREE — 3 WINS',
    speedBonusPct: 1,
    boostBonusPct: 2,
    hullBonus: 12,
    accentTag: 'DEMOLITION',
  },
  {
    id: 'interceptor',
    name: 'APEX REAPER',
    subtitle: 'Death Interceptor • Jagged plow & red LED visor',
    costCoins: 0,
    freeMilestoneLabel: 'FREE — 1,000 PTS',
    speedBonusPct: 4,
    boostBonusPct: 6,
    hullBonus: 8,
    accentTag: 'INTERCEPTOR',
  },
];

export function isVehicleMilestoneMet(
  id: VehicleId,
  stats: { totalKills: number; totalWins: number; bestScore: number }
): boolean {
  if (id === 'classic') return true;
  if (id === 'buggy') return stats.totalKills >= 5;
  if (id === 'formula') return stats.totalWins >= 3;
  if (id === 'interceptor') return stats.bestScore >= 1000;
  return false;
}

export type UpgradeKey = 'speed' | 'boost' | 'armor';

export interface UpgradeTrack {
  key: UpgradeKey;
  name: string;
  description: string;
  maxLevel: number;
  costsByNextLevel: number[]; // index 0 = Lv1->Lv2, index 3 = Lv4->Lv5
  perLevelLabel: string;
}

export const UPGRADE_TRACKS: UpgradeTrack[] = [
  {
    key: 'speed',
    name: 'Top Speed',
    description: 'Fine-tuned drivetrain gearing',
    maxLevel: 5,
    costsByNextLevel: [120, 220, 360, 550],
    perLevelLabel: '+1.5% / Lv',
  },
  {
    key: 'boost',
    name: 'Boost Capacity',
    description: 'Extended drift & pad surge',
    maxLevel: 5,
    costsByNextLevel: [120, 220, 360, 550],
    perLevelLabel: '+6% / Lv',
  },
  {
    key: 'armor',
    name: 'Armor / Hull',
    description: 'Composite side-pod plating',
    maxLevel: 5,
    costsByNextLevel: [120, 220, 360, 550],
    perLevelLabel: '+5 HP / Lv',
  },
];

export interface BoostTrailSpec {
  id: string;
  name: string;
  subtitle: string;
  costCoins: number;
  costGems?: number;
  colors: number[];
  cssPreview: string;
}

export const BOOST_TRAILS: BoostTrailSpec[] = [
  {
    id: 'default',
    name: 'Standard Plasma',
    subtitle: 'Factory cyan exhaust',
    costCoins: 0,
    colors: [0x22d3ee, 0x38bdf8, 0xe0f2fe],
    cssPreview: 'linear-gradient(90deg, #22d3ee, #e0f2fe)',
  },
  {
    id: 'cobalt-flame',
    name: 'Cobalt Flame',
    subtitle: 'High-temp electric arc',
    costCoins: 250,
    colors: [0x2563eb, 0x60a5fa, 0x93c5fd],
    cssPreview: 'linear-gradient(90deg, #2563eb, #93c5fd)',
  },
  {
    id: 'amber-spark',
    name: 'Amber Spark',
    subtitle: 'Gold titanium embers',
    costCoins: 300,
    colors: [0xf59e0b, 0xfacc15, 0xfef08a],
    cssPreview: 'linear-gradient(90deg, #f59e0b, #fef08a)',
  },
  {
    id: 'emerald-smoke',
    name: 'Emerald Smoke',
    subtitle: 'Neon bio-vapor trail',
    costCoins: 350,
    costGems: 10,
    colors: [0x10b981, 0x34d399, 0xa7f3d0],
    cssPreview: 'linear-gradient(90deg, #10b981, #a7f3d0)',
  },
  {
    id: 'crimson-pulse',
    name: 'Crimson Pulse',
    subtitle: 'Overdrive ruby plasma',
    costCoins: 450,
    costGems: 15,
    colors: [0xe11d48, 0xfb7185, 0xfda4af],
    cssPreview: 'linear-gradient(90deg, #e11d48, #fda4af)',
  },
];

export interface PlayerUpgradeLevels {
  speed: number;
  boost: number;
  armor: number;
}

export interface ComputedKartModifiers {
  speedMult: number;
  boostDurationMult: number;
  maxHp: number;
}

export function getVehicleById(id: string): VehicleSpec {
  return VEHICLES.find((v) => v.id === id) ?? VEHICLES[0];
}

export function getBoostTrailById(id: string): BoostTrailSpec {
  return BOOST_TRAILS.find((t) => t.id === id) ?? BOOST_TRAILS[0];
}

export function getUpgradeCost(track: UpgradeTrack, currentLevel: number): number | null {
  if (currentLevel >= track.maxLevel) return null;
  const idx = Math.max(0, currentLevel - 1);
  return track.costsByNextLevel[idx] ?? null;
}

export function computeKartModifiers(
  vehicleId: string,
  upgrades: PlayerUpgradeLevels
): ComputedKartModifiers {
  const vehicle = getVehicleById(vehicleId);
  const speedLvl = Math.max(1, Math.min(5, upgrades.speed));
  const boostLvl = Math.max(1, Math.min(5, upgrades.boost));
  const armorLvl = Math.max(1, Math.min(5, upgrades.armor));

  // Subtle, balanced scaling so upgrades feel rewarding without breaking fairness
  const speedMult = 1 + vehicle.speedBonusPct / 100 + (speedLvl - 1) * 0.015;
  const boostDurationMult = 1 + vehicle.boostBonusPct / 100 + (boostLvl - 1) * 0.06;
  const maxHp = 100 + vehicle.hullBonus + (armorLvl - 1) * 5;

  return { speedMult, boostDurationMult, maxHp };
}
