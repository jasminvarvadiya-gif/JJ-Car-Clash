export interface PersistentProfileRecord {
  player_id: string;
  nickname: string;
  coins: number;
  gems: number;
  unlocked_karts: string[];
  unlocked_skins: string[];
  unlocked_trails: string[];
  upgrades: { speed: number; boost: number; armor: number };
  equipped_kart: string;
  equipped_skin: string;
  equipped_trail: string;
  total_kills: number;
  best_score: number;
  total_wins: number;
  updated_at: string;
}

const VEHICLE_COSTS: Record<string, number> = {
  classic: 0,
  formula: 350,
  buggy: 500,
  interceptor: 850,
};

const SKIN_COSTS: Record<string, { coins: number; gems?: number }> = {
  'cyber-cyan': { coins: 0 },
  'crimson-racer': { coins: 0 },
  'solar-gold': { coins: 0 },
  'toxic-lime': { coins: 0 },
  'royal-violet': { coins: 0 },
  'coral-blaze': { coins: 0 },
  'titanium-chrome': { coins: 300 },
  'obsidian-gold': { coins: 450, gems: 15 },
  'emerald-carbon': { coins: 400 },
  'cobalt-alloy': { coins: 350 },
};

const TRAIL_COSTS: Record<string, { coins: number; gems?: number }> = {
  default: { coins: 0 },
  'cobalt-flame': { coins: 250 },
  'amber-spark': { coins: 300 },
  'emerald-smoke': { coins: 350, gems: 10 },
  'crimson-pulse': { coins: 450, gems: 15 },
};

const UPGRADE_COSTS = [120, 220, 360, 550];
const VALID_UPGRADES = new Set(['speed', 'boost', 'armor']);

const memoryProfiles = new Map<string, PersistentProfileRecord>();

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_KEY?.trim();
  if (!url || !key) return null;
  return { url, key };
}

function defaultProfile(playerId: string, nickname = 'Racer'): PersistentProfileRecord {
  return {
    player_id: playerId,
    nickname: nickname.trim().slice(0, 16) || 'Racer',
    coins: 0,
    gems: 0,
    unlocked_karts: ['classic'],
    unlocked_skins: [
      'cyber-cyan',
      'crimson-racer',
      'solar-gold',
      'toxic-lime',
      'royal-violet',
      'coral-blaze',
    ],
    unlocked_trails: ['default'],
    upgrades: { speed: 1, boost: 1, armor: 1 },
    equipped_kart: 'classic',
    equipped_skin: 'cyber-cyan',
    equipped_trail: 'default',
    total_kills: 0,
    best_score: 0,
    total_wins: 0,
    updated_at: new Date().toISOString(),
  };
}

async function upsertSupabaseProfile(rec: PersistentProfileRecord): Promise<void> {
  const cfg = getSupabaseConfig();
  if (!cfg) return;
  try {
    await fetch(`${cfg.url}/rest/v1/player_profiles`, {
      method: 'POST',
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify(rec),
    });
  } catch {
    // Fallback to memory if table isn't provisioned yet
  }
}

async function fetchSupabaseProfile(playerId: string): Promise<PersistentProfileRecord | null> {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/player_profiles?player_id=eq.${encodeURIComponent(playerId)}&limit=1`,
      {
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
      }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<Partial<PersistentProfileRecord>>;
    if (!rows[0]) return null;
    const r = rows[0];
    return {
      player_id: String(r.player_id || playerId),
      nickname: String(r.nickname || 'Racer').slice(0, 16),
      coins: Math.max(0, Number(r.coins || 0)),
      gems: Math.max(0, Number(r.gems || 0)),
      unlocked_karts: Array.isArray(r.unlocked_karts) ? r.unlocked_karts : ['classic'],
      unlocked_skins: Array.isArray(r.unlocked_skins)
        ? r.unlocked_skins
        : defaultProfile(playerId).unlocked_skins,
      unlocked_trails: Array.isArray(r.unlocked_trails) ? r.unlocked_trails : ['default'],
      upgrades: {
        speed: Math.max(1, Math.min(5, Number(r.upgrades?.speed || 1))),
        boost: Math.max(1, Math.min(5, Number(r.upgrades?.boost || 1))),
        armor: Math.max(1, Math.min(5, Number(r.upgrades?.armor || 1))),
      },
      equipped_kart: String(r.equipped_kart || 'classic'),
      equipped_skin: String(r.equipped_skin || 'cyber-cyan'),
      equipped_trail: String(r.equipped_trail || 'default'),
      total_kills: Math.max(0, Number(r.total_kills || 0)),
      best_score: Math.max(0, Number(r.best_score || 0)),
      total_wins: Math.max(0, Number(r.total_wins || 0)),
      updated_at: String(r.updated_at || new Date().toISOString()),
    };
  } catch {
    return null;
  }
}

export async function getOrCreateProfile(
  playerId: string,
  nickname?: string
): Promise<PersistentProfileRecord> {
  const existingMem = memoryProfiles.get(playerId);
  if (existingMem) return existingMem;

  const fromDb = await fetchSupabaseProfile(playerId);
  if (fromDb) {
    memoryProfiles.set(playerId, fromDb);
    return fromDb;
  }

  const fresh = defaultProfile(playerId, nickname);
  memoryProfiles.set(playerId, fresh);
  await upsertSupabaseProfile(fresh);
  return fresh;
}

export async function updateProfilePreferences(
  playerId: string,
  patch: {
    nickname?: string;
    equipped_kart?: string;
    equipped_skin?: string;
    equipped_trail?: string;
  }
): Promise<PersistentProfileRecord> {
  const profile = await getOrCreateProfile(playerId, patch.nickname);
  if (typeof patch.nickname === 'string' && patch.nickname.trim()) {
    profile.nickname = patch.nickname.trim().slice(0, 16);
  }
  if (patch.equipped_kart && profile.unlocked_karts.includes(patch.equipped_kart)) {
    profile.equipped_kart = patch.equipped_kart;
  }
  if (patch.equipped_skin && profile.unlocked_skins.includes(patch.equipped_skin)) {
    profile.equipped_skin = patch.equipped_skin;
  }
  if (patch.equipped_trail && profile.unlocked_trails.includes(patch.equipped_trail)) {
    profile.equipped_trail = patch.equipped_trail;
  }
  profile.updated_at = new Date().toISOString();
  memoryProfiles.set(playerId, profile);
  await upsertSupabaseProfile(profile);
  return profile;
}

export async function purchaseProfileItem(params: {
  playerId: string;
  itemType: 'vehicle' | 'skin' | 'trail' | 'upgrade';
  itemId: string;
  currency?: 'coins' | 'gems';
}): Promise<{ ok: boolean; error?: string; profile: PersistentProfileRecord }> {
  const profile = await getOrCreateProfile(params.playerId);
  const currency = params.currency === 'gems' ? 'gems' : 'coins';

  if (params.itemType === 'vehicle') {
    const cost = VEHICLE_COSTS[params.itemId];
    if (cost === undefined) return { ok: false, error: 'Unknown vehicle.', profile };
    if (profile.unlocked_karts.includes(params.itemId)) {
      profile.equipped_kart = params.itemId;
      await upsertSupabaseProfile(profile);
      return { ok: true, profile };
    }
    if (profile.coins < cost) return { ok: false, error: 'Insufficient coins.', profile };
    profile.coins -= cost;
    profile.unlocked_karts.push(params.itemId);
    profile.equipped_kart = params.itemId;
  } else if (params.itemType === 'skin') {
    const spec = SKIN_COSTS[params.itemId];
    if (!spec) return { ok: false, error: 'Unknown skin.', profile };
    if (profile.unlocked_skins.includes(params.itemId)) {
      profile.equipped_skin = params.itemId;
      await upsertSupabaseProfile(profile);
      return { ok: true, profile };
    }
    if (currency === 'gems') {
      const gCost = spec.gems ?? 15;
      if (profile.gems < gCost) return { ok: false, error: 'Insufficient gems.', profile };
      profile.gems -= gCost;
    } else {
      if (profile.coins < spec.coins) return { ok: false, error: 'Insufficient coins.', profile };
      profile.coins -= spec.coins;
    }
    profile.unlocked_skins.push(params.itemId);
    profile.equipped_skin = params.itemId;
  } else if (params.itemType === 'trail') {
    const spec = TRAIL_COSTS[params.itemId];
    if (!spec) return { ok: false, error: 'Unknown boost trail.', profile };
    if (profile.unlocked_trails.includes(params.itemId)) {
      profile.equipped_trail = params.itemId;
      await upsertSupabaseProfile(profile);
      return { ok: true, profile };
    }
    if (currency === 'gems') {
      const gCost = spec.gems ?? 10;
      if (profile.gems < gCost) return { ok: false, error: 'Insufficient gems.', profile };
      profile.gems -= gCost;
    } else {
      if (profile.coins < spec.coins) return { ok: false, error: 'Insufficient coins.', profile };
      profile.coins -= spec.coins;
    }
    profile.unlocked_trails.push(params.itemId);
    profile.equipped_trail = params.itemId;
  } else if (params.itemType === 'upgrade') {
    if (!VALID_UPGRADES.has(params.itemId)) return { ok: false, error: 'Invalid upgrade.', profile };
    const key = params.itemId as 'speed' | 'boost' | 'armor';
    const currentLvl = profile.upgrades[key] ?? 1;
    if (currentLvl >= 5) return { ok: false, error: 'Upgrade already maxed.', profile };
    const cost = UPGRADE_COSTS[currentLvl - 1];
    if (profile.coins < cost) return { ok: false, error: 'Insufficient coins.', profile };
    profile.coins -= cost;
    profile.upgrades[key] = currentLvl + 1;
  } else {
    return { ok: false, error: 'Invalid itemType.', profile };
  }

  profile.updated_at = new Date().toISOString();
  memoryProfiles.set(params.playerId, profile);
  await upsertSupabaseProfile(profile);
  return { ok: true, profile };
}

export async function creditBoundedReward(params: {
  playerId: string;
  coinsDelta: number;
  gemsDelta: number;
}): Promise<{ ok: boolean; error?: string; profile: PersistentProfileRecord }> {
  const profile = await getOrCreateProfile(params.playerId);
  const coinsDelta = Math.round(params.coinsDelta || 0);
  const gemsDelta = Math.round(params.gemsDelta || 0);
  if (coinsDelta < 0 || coinsDelta > 500 || gemsDelta < 0 || gemsDelta > 25) {
    return { ok: false, error: 'Reward delta out of allowed bounds.', profile };
  }
  profile.coins += coinsDelta;
  profile.gems += gemsDelta;
  profile.updated_at = new Date().toISOString();
  memoryProfiles.set(params.playerId, profile);
  await upsertSupabaseProfile(profile);
  return { ok: true, profile };
}
