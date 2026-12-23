import { useEffect, useMemo, useRef, useState } from 'react';
import { MAX_PLAYERS } from '../game/botManager';
import type { MatchRules } from '../game/roomManager';
import { KartMiniIcon, TrophyIcon, WifiIcon } from './Icons';

export interface MatchmakingSlot {
  id: string;
  name: string;
  color: string;
  isLocal?: boolean;
}

interface MatchmakingOverlayProps {
  playerName: string;
  playerColor: string;
  matchRules: MatchRules;
  realPlayers?: MatchmakingSlot[];
  onFillProgress?: (count: number) => void;
  onCountdownTick?: (label: string) => void;
  onComplete: () => void;
  onCancel: () => void;
}

const RACER_POOL: Array<{ name: string; color: string }> = [
  { name: 'Rohan_OP', color: '#ef4444' },
  { name: 'AaravX', color: '#ec4899' },
  { name: 'DriftKing', color: '#a855f7' },
  { name: 'Karan99', color: '#f59e0b' },
  { name: 'NitroVibe', color: '#14b8a6' },
  { name: 'ZoyaRace', color: '#84cc16' },
  { name: 'BoostRex', color: '#6366f1' },
  { name: 'PixelRider', color: '#f97316' },
];

export function MatchmakingOverlay({
  playerName,
  playerColor,
  matchRules,
  realPlayers = [],
  onFillProgress,
  onCountdownTick,
  onComplete,
  onCancel,
}: MatchmakingOverlayProps) {
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const onFillRef = useRef(onFillProgress);
  onFillRef.current = onFillProgress;
  const onTickRef = useRef(onCountdownTick);
  onTickRef.current = onCountdownTick;

  const slotTotal = matchRules === 'team4v4' ? 8 : MAX_PLAYERS;

  // Build ordered target slots: local player + any real connected players first, then varied AI racers
  const targetSlots = useMemo<MatchmakingSlot[]>(() => {
    const slots: MatchmakingSlot[] = [
      {
        id: 'local-player',
        name: playerName.trim() || 'You',
        color: playerColor,
        isLocal: true,
      },
    ];
    for (const rp of realPlayers) {
      if (slots.length >= slotTotal) break;
      if (!rp.isLocal) slots.push(rp);
    }
    const shuffled = [...RACER_POOL].sort(() => Math.random() - 0.5);
    let idx = 0;
    while (slots.length < slotTotal && idx < shuffled.length) {
      const candidate = shuffled[idx++];
      if (candidate.name.toLowerCase() === (playerName.trim() || 'You').toLowerCase()) {
        continue;
      }
      slots.push({
        id: `racer-${idx}`,
        name: candidate.name,
        color: candidate.color,
      });
    }
    return slots;
  }, [playerName, playerColor, realPlayers, slotTotal]);

  const [filledCount, setFilledCount] = useState(1);
  const [countdownText, setCountdownText] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timers: number[] = [];

    onFillRef.current?.(1);
    // Staggered slot-fill timings (360–640ms per slot)
    let elapsed = 0;
    for (let nextCount = 2; nextCount <= targetSlots.length; nextCount++) {
      const stepDelay = 360 + Math.floor(Math.random() * 280);
      elapsed += stepDelay;
      const t = window.setTimeout(() => {
        if (!cancelled) {
          setFilledCount(nextCount);
          onFillRef.current?.(nextCount);
        }
      }, elapsed);
      timers.push(t);
    }

    // Countdown sequence: 3 -> 2 -> 1 -> GO! -> enter arena
    const steps: Array<{ label: string; delay: number }> = [
      { label: '3', delay: 280 },
      { label: '2', delay: 540 },
      { label: '1', delay: 540 },
      { label: 'GO!', delay: 540 },
    ];
    for (const step of steps) {
      elapsed += step.delay;
      const t = window.setTimeout(() => {
        if (!cancelled) {
          setCountdownText(step.label);
          onTickRef.current?.(step.label);
        }
      }, elapsed);
      timers.push(t);
    }

    elapsed += 420;
    const finishTimer = window.setTimeout(() => {
      if (!cancelled) onCompleteRef.current();
    }, elapsed);
    timers.push(finishTimer);

    return () => {
      cancelled = true;
      for (const t of timers) window.clearTimeout(t);
    };
  }, [targetSlots.length]);

  const allFilled = filledCount >= targetSlots.length;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-3 sm:p-5"
      style={{
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
      }}
    >
      {/* Top Matchmaking Status & Countdown Banner (center 3D karts stay 100% visible!) */}
      <div className="mx-auto flex w-full max-w-md flex-col items-center gap-2 rounded-2xl border border-white/30 bg-slate-900/80 px-4 py-2.5 text-white shadow-2xl backdrop-blur-md">
        <div className="flex w-full items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={
                allFilled
                  ? 'h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.95)]'
                  : 'h-2.5 w-2.5 animate-pulse rounded-full bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.9)]'
              }
            />
            <span className="text-[11px] font-black tracking-wider text-cyan-200 uppercase sm:text-xs">
              {allFilled
                ? 'Match Found!'
                : `Joining room... ${filledCount}/${targetSlots.length}`}
            </span>
          </div>

          <div className="flex items-center gap-1.5 rounded-full border border-white/20 bg-slate-950/70 px-2.5 py-0.5 text-[10px] font-black tracking-wider text-sky-200 uppercase">
            <WifiIcon className="h-3 w-3 text-emerald-400" />
            <span>
              {matchRules === 'elimination'
                ? 'Elimination'
                : matchRules === 'team4v4'
                  ? '4v4 Team'
                  : matchRules === 'grandprix'
                    ? 'Grand Prix'
                    : 'Deathmatch'}
            </span>
          </div>
        </div>

        <div className="w-full rounded-xl border border-white/15 bg-slate-950/60 py-1.5 text-center">
          {countdownText ? (
            <div className="flex items-center justify-center gap-2">
              <TrophyIcon className="h-4 w-4 text-amber-300 sm:h-5 sm:w-5" />
              <span className="text-sm font-black tracking-wider text-white uppercase sm:text-lg">
                {countdownText === 'GO!' ? 'GO!' : `Starting in ${countdownText}...`}
              </span>
            </div>
          ) : (
            <div className="text-xs font-bold tracking-wide text-slate-200 sm:text-sm">
              Finding Players ({filledCount}/{targetSlots.length})
            </div>
          )}
        </div>
      </div>

      {/* Bottom Compact Roster Strip + Cancel */}
      <div className="pointer-events-auto mx-auto flex w-full max-w-2xl flex-col items-center gap-2 rounded-2xl border border-white/25 bg-slate-900/75 p-2.5 text-white shadow-2xl backdrop-blur-md">
        <div className="grid w-full grid-cols-3 gap-1.5 sm:grid-cols-6">
          {targetSlots.slice(0, 6).map((slot, idx) => {
            const joined = idx < filledCount;
            return (
              <div
                key={slot.id}
                className={
                  joined
                    ? slot.isLocal
                      ? 'animate-weapon-pop flex items-center gap-1.5 rounded-xl border border-cyan-300/80 bg-cyan-500/20 px-2 py-1.5'
                      : 'animate-weapon-pop flex items-center gap-1.5 rounded-xl border border-white/25 bg-slate-800/85 px-2 py-1.5'
                    : 'flex items-center gap-1.5 rounded-xl border border-dashed border-white/15 bg-slate-950/45 px-2 py-1.5 text-white/35'
                }
              >
                <span
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-white/30"
                  style={{
                    backgroundColor: joined ? slot.color : 'rgba(15,23,42,0.7)',
                  }}
                >
                  <KartMiniIcon className="h-3 w-3 text-white" />
                </span>
                <span className="truncate text-[9px] font-black text-white sm:text-[10px]">
                  {joined ? slot.name : `P${idx + 1}...`}
                </span>
              </div>
            );
          })}
        </div>

        {!countdownText && (
          <button
            type="button"
            onClick={onCancel}
            className="cursor-pointer rounded-full border border-white/20 bg-white/5 px-4 py-1 text-[10px] font-bold tracking-widest text-white/75 uppercase transition hover:bg-white/15"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
