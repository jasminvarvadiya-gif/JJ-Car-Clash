import { useEffect, useState } from 'react';
import {
  fetchGlobalLeaderboard,
  type GlobalLeaderboardRow,
  type LeaderboardModeFilter,
  type LeaderboardPeriodFilter,
} from '../game/leaderboardClient';
import type { PlayerProfile } from '../game/skins';
import { TrophyIcon } from './Icons';

interface LeaderboardModalProps {
  profile: PlayerProfile;
  onClose: () => void;
}

const MODE_FILTERS: Array<{ id: LeaderboardModeFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'deathmatch', label: 'Deathmatch' },
  { id: 'elimination', label: 'Elimination' },
  { id: 'f1', label: 'F1' },
  { id: '4v4', label: '4v4 Team' },
  { id: 'crownrush', label: 'Crown Rush' },
];

const PERIOD_FILTERS: Array<{ id: LeaderboardPeriodFilter; label: string }> = [
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'lifetime', label: 'Lifetime' },
];

function getRankBadgeClass(rank: number): string {
  if (rank === 1) {
    return 'inline-flex min-w-[2rem] items-center justify-center rounded-md border border-amber-300/80 bg-amber-400/25 px-1.5 py-0.5 font-mono font-black text-amber-200';
  }
  if (rank === 2) {
    return 'inline-flex min-w-[2rem] items-center justify-center rounded-md border border-slate-300/70 bg-slate-300/20 px-1.5 py-0.5 font-mono font-black text-slate-100';
  }
  if (rank === 3) {
    return 'inline-flex min-w-[2rem] items-center justify-center rounded-md border border-orange-400/70 bg-orange-500/20 px-1.5 py-0.5 font-mono font-black text-orange-200';
  }
  return 'inline-flex min-w-[2rem] items-center justify-center font-mono font-bold text-white/70';
}

export function LeaderboardModal({ profile, onClose }: LeaderboardModalProps) {
  const [period, setPeriod] = useState<LeaderboardPeriodFilter>('lifetime');
  const [mode, setMode] = useState<LeaderboardModeFilter>('all');
  const [entries, setEntries] = useState<GlobalLeaderboardRow[]>([]);
  const [myRank, setMyRank] = useState<GlobalLeaderboardRow | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void fetchGlobalLeaderboard(mode, 100, profile.playerId, period).then((res) => {
      if (!active) return;
      setEntries(res.entries);
      setMyRank(res.myRank);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [mode, period, profile.playerId]);

  const selfInList = myRank ?? entries.find((e) => e.player_id === profile.playerId) ?? null;
  const displayRank = selfInList ? `#${selfInList.rank}` : 'Unranked';
  const displayKills = selfInList?.total_kills ?? profile.totalKills;
  const displayWins = selfInList?.total_wins ?? profile.totalWins;
  const displayScore = selfInList?.best_score ?? profile.bestScore;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-[clamp(0.5rem,2vw,1.25rem)] backdrop-blur-sm"
      style={{
        paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
      }}
      onClick={onClose}
    >
      <div
        className="flex max-h-[78dvh] w-[min(94vw,34rem)] max-w-[94vw] flex-col gap-[clamp(0.5rem,1.3dvh,0.85rem)] overflow-y-auto overscroll-contain touch-pan-y rounded-[var(--ui-radius)] border border-cyan-300/45 bg-slate-900/95 p-[clamp(0.75rem,2.2vw,1.25rem)] text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrophyIcon className="h-[clamp(1.1rem,2.4vw,1.4rem)] w-[clamp(1.1rem,2.4vw,1.4rem)] text-amber-300" />
            <div>
              <h2 className="text-[clamp(0.9rem,2vw,1.15rem)] font-black tracking-wide text-white uppercase">
                Rank &amp; Scores
              </h2>
              <p className="text-[var(--fs-2xs)] font-semibold text-cyan-200/80 uppercase">
                Global Leaderboard
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="touch-target-min cursor-pointer rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[var(--fs-xs)] font-bold text-white/85 transition hover:bg-white/20"
          >
            Close
          </button>
        </div>

        {/* Period Filter Tabs (Daily / Weekly / Lifetime) */}
        <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-slate-950/60 p-1">
          {PERIOD_FILTERS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={
                period === p.id
                  ? 'touch-target-min cursor-pointer rounded-lg bg-amber-400 py-1 text-[var(--fs-2xs)] font-black tracking-wider text-slate-950 uppercase shadow'
                  : 'touch-target-min cursor-pointer rounded-lg py-1 text-[var(--fs-2xs)] font-bold tracking-wider text-white/70 uppercase transition hover:bg-white/10'
              }
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Mode Filter Tabs */}
        <div className="flex flex-wrap gap-1.5">
          {MODE_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setMode(f.id)}
              className={
                mode === f.id
                  ? 'touch-target-min cursor-pointer rounded-xl bg-cyan-400 px-2.5 py-1 text-[var(--fs-2xs)] font-black tracking-wider text-slate-950 uppercase shadow'
                  : 'touch-target-min cursor-pointer rounded-xl bg-white/8 px-2.5 py-1 text-[var(--fs-2xs)] font-bold tracking-wider text-white/75 uppercase transition hover:bg-white/15'
              }
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Smooth Scrollable Leaderboard List */}
        <div
          className="max-h-[60dvh] flex-1 overflow-y-auto overscroll-contain touch-pan-y rounded-2xl border border-white/15 bg-slate-950/65"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <table className="w-full text-left text-[var(--fs-xs)]">
            <thead className="sticky top-0 z-10 border-b border-white/15 bg-slate-950 text-[var(--fs-2xs)] font-black tracking-wider text-white/55 uppercase">
              <tr>
                <th className="px-3 py-2">Rank</th>
                <th className="px-3 py-2">Player</th>
                <th className="px-3 py-2 text-right">Kills</th>
                <th className="px-3 py-2 text-right">Wins</th>
                <th className="px-3 py-2 text-right">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-white/55">
                    Loading rankings...
                  </td>
                </tr>
              ) : entries.length > 0 ? (
                entries.map((row) => {
                  const isSelf = row.player_id === profile.playerId;
                  return (
                    <tr
                      key={row.player_id}
                      className={
                        isSelf
                          ? 'bg-cyan-500/20 font-bold text-cyan-100 ring-1 ring-inset ring-cyan-300/45'
                          : 'hover:bg-white/5'
                      }
                    >
                      <td className="px-3 py-2">
                        <span className={getRankBadgeClass(row.rank)}>#{row.rank}</span>
                      </td>
                      <td className="max-w-[9.5rem] truncate px-3 py-2 font-bold">
                        {row.player_name}
                        {isSelf ? ' (You)' : ''}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-cyan-200">
                        {row.total_kills.toLocaleString()}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-emerald-300">
                        {row.total_wins.toLocaleString()}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-amber-300">
                        {row.best_score.toLocaleString()}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-white/50">
                    No online scores recorded yet. Play a match to claim #1!
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Sticky Bottom "YOUR RANK" Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300/60 bg-amber-500/15 px-3 py-2 text-[var(--fs-xs)]">
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-amber-400 px-2 py-0.5 font-mono text-[var(--fs-2xs)] font-black text-slate-950 uppercase">
              YOUR RANK: {displayRank}
            </span>
            <span className="max-w-[8rem] truncate font-bold text-amber-100">
              {profile.name}
            </span>
          </div>
          <div className="flex items-center gap-3 font-mono font-bold">
            <span className="text-cyan-200">Kills: {displayKills.toLocaleString()}</span>
            <span className="text-emerald-300">Wins: {displayWins.toLocaleString()}</span>
            <span className="text-amber-300">Score: {displayScore.toLocaleString()}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
