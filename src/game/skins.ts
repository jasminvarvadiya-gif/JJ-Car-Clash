import { BOOST_TRAILS, VEHICLES, type PlayerUpgradeLevels, type VehicleId } from './garage';

export type TopperId = 'none' | 'visor' | 'crown' | 'flag';

export interface DriverTopper {
  id: TopperId;
  name: string;
  icon: string;
}

export const DRIVER_TOPPERS: DriverTopper[] = [
  { id: 'none', name: 'None', icon: 'none' },
  { id: 'visor', name: 'Visor', icon: 'visor' },
  { id: 'crown', name: 'Crown', icon: 'crown' },
  { id: 'flag', name: 'Flag', icon: 'flag' },
];

export interface KartSkin {
  id: string;
  name: string;
  bodyColor: number;
  accentColor: number;
  helmetColor: number;
  cssBody: string;
  cssAccent: string;
  premium?: boolean;
  costCoins?: number;
  costGems?: number;
  finishLabel?: string;
}

export const KART_SKINS: KartSkin[] = [
  {
    id: 'cyber-cyan',
    name: 'Cyber Cyan',
    bodyColor: 0x06b6d4,
    accentColor: 0xfef08a,
    helmetColor: 0xfacc15,
    cssBody: '#06b6d4',
    cssAccent: '#fef08a',
  },
  {
    id: 'crimson-racer',
    name: 'Crimson Racer',
    bodyColor: 0xef4444,
    accentColor: 0xffffff,
    helmetColor: 0xfef2f2,
    cssBody: '#ef4444',
    cssAccent: '#ffffff',
  },
  {
    id: 'solar-gold',
    name: 'Solar Gold',
    bodyColor: 0xf59e0b,
    accentColor: 0x1e293b,
    helmetColor: 0xfef08a,
    cssBody: '#f59e0b',
    cssAccent: '#1e293b',
  },
  {
    id: 'toxic-lime',
    name: 'Toxic Lime',
    bodyColor: 0x84cc16,
    accentColor: 0x0f172a,
    helmetColor: 0xd9f99d,
    cssBody: '#84cc16',
    cssAccent: '#0f172a',
  },
  {
    id: 'royal-violet',
    name: 'Royal Violet',
    bodyColor: 0x8b5cf6,
    accentColor: 0xf0abfc,
    helmetColor: 0xfdf4ff,
    cssBody: '#8b5cf6',
    cssAccent: '#f0abfc',
  },
  {
    id: 'coral-blaze',
    name: 'Coral Blaze',
    bodyColor: 0xf43f5e,
    accentColor: 0xfde047,
    helmetColor: 0xfff1f2,
    cssBody: '#f43f5e',
    cssAccent: '#fde047',
  },
  {
    id: 'titanium-chrome',
    name: 'Titanium Chrome',
    bodyColor: 0xcbd5e1,
    accentColor: 0x38bdf8,
    helmetColor: 0xf8fafc,
    cssBody: '#cbd5e1',
    cssAccent: '#38bdf8',
    premium: true,
    costCoins: 300,
    finishLabel: 'METALLIC FINISH',
  },
  {
    id: 'obsidian-gold',
    name: 'Obsidian Gold',
    bodyColor: 0x18181b,
    accentColor: 0xfacc15,
    helmetColor: 0xfde047,
    cssBody: '#18181b',
    cssAccent: '#facc15',
    premium: true,
    costCoins: 450,
    costGems: 15,
    finishLabel: 'PRO CARBON',
  },
  {
    id: 'emerald-carbon',
    name: 'Emerald Carbon',
    bodyColor: 0x059669,
    accentColor: 0xa7f3d0,
    helmetColor: 0xecfdf5,
    cssBody: '#059669',
    cssAccent: '#a7f3d0',
    premium: true,
    costCoins: 400,
    finishLabel: 'ANODIZED',
  },
  {
    id: 'cobalt-alloy',
    name: 'Cobalt Alloy',
    bodyColor: 0x1d4ed8,
    accentColor: 0x93c5fd,
    helmetColor: 0xeff6ff,
    cssBody: '#1d4ed8',
    cssAccent: '#93c5fd',
    premium: true,
    costCoins: 350,
    finishLabel: 'PEARL COAT',
  },
];

export const STARTER_SKINS = KART_SKINS.filter((s) => !s.premium);
export const PREMIUM_SKINS = KART_SKINS.filter((s) => s.premium);

export interface PlayerProfile {
  playerId: string;
  name: string;
  coins: number;
  gems: number;
  totalKills: number;
  bestScore: number;
  totalWins: number;
  selectedSkinId: string;
  selectedTopperId: TopperId;
  selectedVehicleId: VehicleId;
  unlockedVehicles: VehicleId[];
  unlockedSkins: string[];
  selectedTrailId: string;
  unlockedTrails: string[];
  upgrades: PlayerUpgradeLevels;
  muted: boolean;
}

const STORAGE_KEY = 'kart_arena_profile_v1';

function generatePlayerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const GUEST_PREFIXES = ['Turbo', 'Drift', 'Nitro', 'Apex', 'Zoom', 'Speed', 'Boost', 'Blaze'];
const GUEST_SUFFIXES = ['Fox', 'Ace', 'Pilot', 'Racer', 'Star', 'Rex', 'Jet', 'Wave'];

function generateGuestName(): string {
  const prefix = GUEST_PREFIXES[Math.floor(Math.random() * GUEST_PREFIXES.length)];
  const suffix = GUEST_SUFFIXES[Math.floor(Math.random() * GUEST_SUFFIXES.length)];
  const num = Math.floor(10 + Math.random() * 89);
  return `${prefix}${suffix}${num}`;
}

const VALID_TOPPERS = new Set<TopperId>(['none', 'visor', 'crown', 'flag']);
const VALID_VEHICLES = new Set<VehicleId>(VEHICLES.map((v) => v.id));
const DEFAULT_UNLOCKED_SKINS = STARTER_SKINS.map((s) => s.id);

function clampUpgradeLevel(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 1;
  return Math.max(1, Math.min(5, Math.floor(val)));
}

export function getSkinById(id: string): KartSkin {
  return KART_SKINS.find((s) => s.id === id) ?? KART_SKINS[0];
}

function createDefaultProfile(): PlayerProfile {
  return {
    playerId: generatePlayerId(),
    name: generateGuestName(),
    coins: 0,
    gems: 0,
    totalKills: 0,
    bestScore: 0,
    totalWins: 0,
    selectedSkinId: KART_SKINS[0].id,
    selectedTopperId: 'visor',
    selectedVehicleId: 'classic',
    unlockedVehicles: ['classic'],
    unlockedSkins: [...DEFAULT_UNLOCKED_SKINS],
    selectedTrailId: 'default',
    unlockedTrails: ['default'],
    upgrades: { speed: 1, boost: 1, armor: 1 },
    muted: false,
  };
}

export function loadPlayerProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const fresh = createDefaultProfile();
      savePlayerProfile(fresh);
      return fresh;
    }

    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    const unlockedSkinsSet = new Set<string>(DEFAULT_UNLOCKED_SKINS);
    if (Array.isArray(parsed.unlockedSkins)) {
      for (const s of parsed.unlockedSkins) {
        if (typeof s === 'string' && KART_SKINS.some((k) => k.id === s)) {
          unlockedSkinsSet.add(s);
        }
      }
    }

    const unlockedVehiclesSet = new Set<VehicleId>(['classic']);
    if (Array.isArray(parsed.unlockedVehicles)) {
      for (const v of parsed.unlockedVehicles) {
        if (typeof v === 'string' && VALID_VEHICLES.has(v as VehicleId)) {
          unlockedVehiclesSet.add(v as VehicleId);
        }
      }
    }

    const unlockedTrailsSet = new Set<string>(['default']);
    if (Array.isArray(parsed.unlockedTrails)) {
      for (const t of parsed.unlockedTrails) {
        if (typeof t === 'string' && BOOST_TRAILS.some((tr) => tr.id === t)) {
          unlockedTrailsSet.add(t);
        }
      }
    }

    const validSkin =
      typeof parsed.selectedSkinId === 'string' && unlockedSkinsSet.has(parsed.selectedSkinId)
        ? parsed.selectedSkinId
        : KART_SKINS[0].id;
    const validTopper: TopperId =
      typeof parsed.selectedTopperId === 'string' && VALID_TOPPERS.has(parsed.selectedTopperId as TopperId)
        ? (parsed.selectedTopperId as TopperId)
        : 'none';
    const validVehicle: VehicleId =
      typeof parsed.selectedVehicleId === 'string' &&
      unlockedVehiclesSet.has(parsed.selectedVehicleId as VehicleId)
        ? (parsed.selectedVehicleId as VehicleId)
        : 'classic';
    const validTrail =
      typeof parsed.selectedTrailId === 'string' && unlockedTrailsSet.has(parsed.selectedTrailId)
        ? parsed.selectedTrailId
        : 'default';

    const name =
      typeof parsed.name === 'string' && parsed.name.trim().length > 0
        ? parsed.name.trim().slice(0, 16)
        : generateGuestName();

    const playerId =
      typeof parsed.playerId === 'string' && parsed.playerId.trim().length >= 6
        ? parsed.playerId.trim().slice(0, 48)
        : generatePlayerId();

    const loaded: PlayerProfile = {
      playerId,
      name,
      coins: typeof parsed.coins === 'number' && parsed.coins >= 0 ? Math.floor(parsed.coins) : 0,
      gems: typeof parsed.gems === 'number' && parsed.gems >= 0 ? Math.floor(parsed.gems) : 0,
      totalKills:
        typeof parsed.totalKills === 'number' && parsed.totalKills >= 0
          ? Math.floor(parsed.totalKills)
          : 0,
      bestScore:
        typeof parsed.bestScore === 'number' && parsed.bestScore >= 0
          ? Math.floor(parsed.bestScore)
          : 0,
      totalWins:
        typeof parsed.totalWins === 'number' && parsed.totalWins >= 0
          ? Math.floor(parsed.totalWins)
          : 0,
      selectedSkinId: validSkin,
      selectedTopperId: validTopper,
      selectedVehicleId: validVehicle,
      unlockedVehicles: Array.from(unlockedVehiclesSet),
      unlockedSkins: Array.from(unlockedSkinsSet),
      selectedTrailId: validTrail,
      unlockedTrails: Array.from(unlockedTrailsSet),
      upgrades: {
        speed: clampUpgradeLevel(parsed.upgrades?.speed),
        boost: clampUpgradeLevel(parsed.upgrades?.boost),
        armor: clampUpgradeLevel(parsed.upgrades?.armor),
      },
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : false,
    };
    if (!parsed.playerId) {
      savePlayerProfile(loaded);
    }
    return loaded;
  } catch {
    return createDefaultProfile();
  }
}

export function savePlayerProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota or privacy mode errors
  }
}
