const KEY = 'jj_kart_missions_v1';

export const MISSIONS = [
  { id: 'kills', label: '10 kills karo', goal: 10, reward: 100 },
  { id: 'wins', label: '2 match jeeto', goal: 2, reward: 150 },
  { id: 'matches', label: '3 match khelo', goal: 3, reward: 50 },
] as const;

type Progress = Record<(typeof MISSIONS)[number]['id'], number>;

export function getProgress(): Progress {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    if (saved.day === new Date().toDateString()) return saved.progress;
  } catch {
    /* storage band ho to zero se */
  }
  return { kills: 0, wins: 0, matches: 0 };
}

/** Match ke baad progress badhao; naye poore hue missions ke coins lautao. */
export function recordMatch(kills: number, won: boolean): number {
  const p = getProgress();
  const add: Progress = { kills, wins: won ? 1 : 0, matches: 1 };
  let coins = 0;
  for (const m of MISSIONS) {
    const before = p[m.id];
    p[m.id] = before + add[m.id];
    if (before < m.goal && p[m.id] >= m.goal) coins += m.reward;
  }
  try {
    localStorage.setItem(KEY, JSON.stringify({ day: new Date().toDateString(), progress: p }));
  } catch {
    /* ignore */
  }
  return coins;
}
