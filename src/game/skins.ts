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
];

export interface PlayerProfile {
  name: string;
  coins: number;
  selectedSkinId: string;
  selectedTopperId: TopperId;
  muted: boolean;
}

const STORAGE_KEY = 'kart_arena_profile_v1';

const GUEST_PREFIXES = ['Turbo', 'Drift', 'Nitro', 'Apex', 'Zoom', 'Speed', 'Boost', 'Blaze'];
const GUEST_SUFFIXES = ['Fox', 'Ace', 'Pilot', 'Racer', 'Star', 'Rex', 'Jet', 'Wave'];

function generateGuestName(): string {
  const prefix = GUEST_PREFIXES[Math.floor(Math.random() * GUEST_PREFIXES.length)];
  const suffix = GUEST_SUFFIXES[Math.floor(Math.random() * GUEST_SUFFIXES.length)];
  const num = Math.floor(10 + Math.random() * 89);
  return `${prefix}${suffix}${num}`;
}

const VALID_TOPPERS = new Set<TopperId>(['none', 'visor', 'crown', 'flag']);

export function getSkinById(id: string): KartSkin {
  return KART_SKINS.find((s) => s.id === id) ?? KART_SKINS[0];
}

export function loadPlayerProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const fresh: PlayerProfile = {
        name: generateGuestName(),
        coins: 0,
        selectedSkinId: KART_SKINS[0].id,
        selectedTopperId: 'visor',
        muted: false,
      };
      savePlayerProfile(fresh);
      return fresh;
    }

    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    const validSkin = KART_SKINS.some((s) => s.id === parsed.selectedSkinId)
      ? (parsed.selectedSkinId as string)
      : KART_SKINS[0].id;
    const validTopper: TopperId =
      typeof parsed.selectedTopperId === 'string' && VALID_TOPPERS.has(parsed.selectedTopperId as TopperId)
        ? (parsed.selectedTopperId as TopperId)
        : 'none';
    const name =
      typeof parsed.name === 'string' && parsed.name.trim().length > 0
        ? parsed.name.trim().slice(0, 16)
        : generateGuestName();

    return {
      name,
      coins: typeof parsed.coins === 'number' && parsed.coins >= 0 ? Math.floor(parsed.coins) : 0,
      selectedSkinId: validSkin,
      selectedTopperId: validTopper,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : false,
    };
  } catch {
    return {
      name: generateGuestName(),
      coins: 0,
      selectedSkinId: KART_SKINS[0].id,
      selectedTopperId: 'visor',
      muted: false,
    };
  }
}

export function savePlayerProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota or privacy mode errors
  }
}
