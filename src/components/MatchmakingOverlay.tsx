import { Client, type Room } from 'colyseus.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MAX_PLAYERS } from '../game/botManager';
import { getDefaultServerUrl } from '../game/network';
import type { MatchRules } from '../game/roomManager';
import { KartMiniIcon, TrophyIcon, WifiIcon } from './Icons';

function toServerMode(rules: MatchRules): string {
  if (rules === 'elimination') return 'ELIMINATION';
  if (rules === 'grandprix') return 'GRANDPRIX';
  if (rules === 'team4v4') return 'TEAM4V4';
  if (rules === 'crownrush') return 'CROWNRUSH';
  return 'DEATHMATCH';
}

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
  onComplete: (publicRoom?: Room | null) => void;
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
  { name: 'VortexIN', color: '#06b6d4' },
  { name: 'BlazeKart', color: '#10b981' },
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
  const [serverHumans, setServerHumans] = useState<MatchmakingSlot[]>(realPlayers);
  const [secondsLeft, setSecondsLeft] = useState(8);
  const [countdownText, setCountdownText] = useState<string | null>(null);
  const roomRef = useRef<Room | null>(null);
  const matchStartedRef = useRef(false);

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
    for (const rp of serverHumans) {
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
  }, [playerName, playerColor, serverHumans, slotTotal]);

  const [filledCount, setFilledCount] = useState(1);

  useEffect(() => {
    let cancelled = false;
    const timers: number[] = [];
    matchStartedRef.current = false;

    const triggerCountdown = () => {
      if (cancelled || matchStartedRef.current) return;
      matchStartedRef.current = true;
      setFilledCount(slotTotal);
      onFillRef.current?.(slotTotal);

      let elapsed = 0;
      const steps: Array<{ label: string; delay: number }> = [
        { label: '3', delay: 200 },
        { label: '2', delay: 480 },
        { label: '1', delay: 480 },
        { label: 'GO!', delay: 480 },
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

      elapsed += 380;
      const finishTimer = window.setTimeout(() => {
        if (!cancelled) onCompleteRef.current(roomRef.current);
      }, elapsed);
      timers.push(finishTimer);
    };

    // Local 8s fallback timer so matches ALWAYS start quickly even if server is offline
    let localSecs = 8;
    setSecondsLeft(8);
    onFillRef.current?.(1);
    const localInterval = window.setInterval(() => {
      if (cancelled || matchStartedRef.current) return;
      localSecs = Math.max(0, localSecs - 1);
      setSecondsLeft(localSecs);
      if (localSecs <= 0) {
        window.clearInterval(localInterval);
        triggerCountdown();
      }
    }, 1000);

    // Single-flight deferred join prevents StrictMode double-mounts from creating duplicate sockets
    let joinTimeoutId: number | null = null;
    const connectTimer = window.setTimeout(() => {
      if (cancelled || matchStartedRef.current) return;
      const client = new Client(getDefaultServerUrl());
      const joinPromise = client.joinOrCreate('arena', {
        isPrivate: false,
        name: playerName.trim() || 'You',
        mode: toServerMode(matchRules),
      });
      const timeoutPromise = new Promise<never>((_, reject) => {
        joinTimeoutId = window.setTimeout(() => reject(new Error('Matchmaking join timeout')), 5500);
      });
      void Promise.race([joinPromise, timeoutPromise])
        .then((room) => {
          if (joinTimeoutId !== null) window.clearTimeout(joinTimeoutId);
          if (cancelled) {
            void room.leave();
            return;
          }
          roomRef.current = room;

          room.onMessage(
            'roster',
            (payload: { players?: Array<{ id: string; name: string; color: number }> }) => {
              if (cancelled || !Array.isArray(payload?.players)) return;
              const list: MatchmakingSlot[] = payload.players.map((p) => ({
                id: p.id,
                name: p.name || 'Racer',
                color: `#${(p.color ?? 0x06b6d4).toString(16).padStart(6, '0')}`,
                isLocal: p.id === room.sessionId,
              }));
              setServerHumans(list);
              const humanCount = Math.max(1, list.length);
              setFilledCount((prev) => Math.max(prev, Math.min(slotTotal, humanCount)));
              onFillRef.current?.(Math.min(slotTotal, humanCount));
            }
          );

          room.onMessage(
            'matchmaking_status',
            (payload: { secondsLeft?: number; realPlayers?: number }) => {
              if (cancelled || matchStartedRef.current) return;
              if (typeof payload?.secondsLeft === 'number') {
                localSecs = payload.secondsLeft;
                setSecondsLeft(payload.secondsLeft);
              }
            }
          );

          room.onMessage('match_started', () => {
            window.clearInterval(localInterval);
            triggerCountdown();
          });
        })
        .catch(() => {
          // Server waking up / offline — local 8s fallback timer handles bot backfill seamlessly
          if (joinTimeoutId !== null) window.clearTimeout(joinTimeoutId);
        });
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(connectTimer);
      if (joinTimeoutId !== null) window.clearTimeout(joinTimeoutId);
      window.clearInterval(localInterval);
      for (const t of timers) window.clearTimeout(t);
    };
  }, [matchRules, playerName, slotTotal]);

  const handleCancelClick = () => {
    if (roomRef.current) {
      void roomRef.current.leave();
      roomRef.current = null;
    }
    onCancel();
  };

  const allFilled = filledCount >= targetSlots.length;
  const formattedTimer = `0:${String(secondsLeft).padStart(2, '0')}`;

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
                : `Finding players... ${formattedTimer}`}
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
                    : matchRules === 'crownrush'
                      ? 'Crown Rush'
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
              PLAYERS: {filledCount}/{targetSlots.length} · Waiting {formattedTimer}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Compact Roster Strip + Cancel */}
      <div className="pointer-events-auto mx-auto flex w-full max-w-2xl flex-col items-center gap-2 rounded-2xl border border-white/25 bg-slate-900/75 p-2.5 text-white shadow-2xl backdrop-blur-md">
        <div className="grid w-full grid-cols-2 gap-1.5 sm:grid-cols-5">
          {targetSlots.slice(0, slotTotal).map((slot, idx) => {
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
            onClick={handleCancelClick}
            className="cursor-pointer rounded-full border border-white/20 bg-white/5 px-4 py-1 text-[10px] font-bold tracking-widest text-white/75 uppercase transition hover:bg-white/15"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
