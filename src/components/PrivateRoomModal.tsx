import { useState } from 'react';
import type { MatchRules, RoomPlayer } from '../game/roomManager';

interface PrivateRoomModalProps {
  roomCode: string | null;
  isHost: boolean;
  players: RoomPlayer[];
  matchRules: MatchRules;
  maxPlayers?: number;
  initialJoinCode?: string;
  errorMessage?: string | null;
  onChangeMatchRules: (rules: MatchRules) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onStartMatch: (fillBots: boolean) => void;
  onLeaveRoom: () => void;
  onClose: () => void;
}

export function PrivateRoomModal({
  roomCode,
  isHost,
  players,
  matchRules,
  maxPlayers = 10,
  initialJoinCode = '',
  errorMessage,
  onChangeMatchRules,
  onCreateRoom,
  onJoinRoom,
  onStartMatch,
  onLeaveRoom,
  onClose,
}: PrivateRoomModalProps) {
  const [joinInput, setJoinInput] = useState(initialJoinCode);
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [fillBots, setFillBots] = useState(matchRules === 'team4v4');

  const slotLimit = matchRules === 'team4v4' ? 4 : maxPlayers;
  const canStart = isHost && (fillBots || players.length >= 2);
  const emptyCount = Math.max(0, slotLimit - players.length);

  const handleCopy = () => {
    if (!roomCode) return;
    void navigator.clipboard?.writeText(roomCode);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  const inviteUrl = roomCode
    ? `${window.location.origin}/?room=${roomCode}`
    : '';

  const handleCopyInviteLink = () => {
    if (!inviteUrl) return;
    void navigator.clipboard?.writeText(inviteUrl);
    setLinkCopied(true);
    window.setTimeout(() => setLinkCopied(false), 1600);
  };

  const handleShareInvite = async () => {
    if (!inviteUrl || !roomCode) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Kart Legends — Join My Room!',
          text: `Join my Kart Legends room! Code: ${roomCode}`,
          url: inviteUrl,
        });
        return;
      } catch {
        // User cancelled or share unsupported; fall back to copy
      }
    }
    handleCopyInviteLink();
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = joinInput.trim().toUpperCase().replace(/\D/g, '').slice(0, 4);
    if (clean.length === 4) {
      onJoinRoom(clean);
    }
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/60 p-[clamp(0.5rem,2vw,1.25rem)] backdrop-blur-sm"
      style={{
        paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
      }}
    >
      <div className="flex max-h-[82dvh] w-[min(94vw,28rem)] max-w-[94vw] flex-col gap-[clamp(0.55rem,1.4dvh,0.9rem)] overflow-y-auto overscroll-contain touch-pan-y rounded-[var(--ui-radius)] border border-white/50 bg-slate-900/90 p-[clamp(0.75rem,2.2vw,1.35rem)] text-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[clamp(0.95rem,2.2vw,1.15rem)] font-black tracking-wide text-cyan-300 uppercase">
              Play With Friends
            </h2>
            <p className="text-[var(--fs-xs)] font-semibold text-white/65">
              Private Room · Invite Friends
            </p>
          </div>
          <button
            type="button"
            onClick={roomCode ? onLeaveRoom : onClose}
            className="touch-target-min cursor-pointer rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[var(--fs-xs)] font-bold text-white/85 transition hover:bg-white/20"
          >
            {roomCode ? 'Leave' : 'Close'}
          </button>
        </div>

        {/* Create or Join View */}
        {!roomCode ? (
          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={onCreateRoom}
              className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-cyan-400 to-sky-400 py-3.5 text-sm font-black tracking-widest text-slate-950 uppercase shadow-lg transition hover:brightness-110 active:scale-[0.98]"
            >
              Create Private Room
            </button>

            <div className="flex items-center gap-2 text-[10px] font-bold tracking-widest text-white/40 uppercase">
              <span className="h-px flex-1 bg-white/15" />
              <span>or join with code</span>
              <span className="h-px flex-1 bg-white/15" />
            </div>

            <form onSubmit={handleJoinSubmit} className="flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="4-digit code"
                className="flex-1 rounded-xl border border-white/30 bg-slate-950/70 px-4 py-2.5 text-center font-mono text-lg font-black tracking-[0.35em] text-white outline-none placeholder:text-xs placeholder:tracking-normal placeholder:text-white/40 focus:border-cyan-400"
              />
              <button
                type="submit"
                disabled={joinInput.length !== 4}
                className="cursor-pointer rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-black tracking-wide text-slate-950 uppercase shadow transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Join
              </button>
            </form>
            {errorMessage && (
              <div className="rounded-xl border border-rose-400/60 bg-rose-500/20 px-3 py-2 text-center text-xs font-bold text-rose-200">
                {errorMessage}
              </div>
            )}
          </div>
        ) : (
          /* Active 8-Slot Private Room Lobby */
          <div className="flex flex-col gap-3">
            {/* Room Code Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-cyan-300/50 bg-cyan-950/50 px-[clamp(0.75rem,2vw,1rem)] py-[clamp(0.5rem,1.4dvh,0.75rem)]">
              <div>
                <div className="text-[var(--fs-2xs)] font-bold tracking-widest text-cyan-200 uppercase">
                  Room Code
                </div>
                <div className="font-mono text-[clamp(1.35rem,3.5vw,1.875rem)] font-black tracking-[0.26em] text-white">
                  {roomCode}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="touch-target-min cursor-pointer rounded-xl border border-cyan-300/60 bg-cyan-400/20 px-3 py-1.5 text-[var(--fs-xs)] font-black text-cyan-100 transition hover:bg-cyan-400/35"
                >
                  {copied ? 'Copied!' : 'Copy Code'}
                </button>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyInviteLink}
                    className="touch-target-min cursor-pointer rounded-xl border border-white/25 bg-white/10 px-2.5 py-1 text-[var(--fs-2xs)] font-bold text-white transition hover:bg-white/20"
                  >
                    {linkCopied ? 'Link Copied!' : 'Copy Invite Link'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShareInvite()}
                    className="touch-target-min cursor-pointer rounded-xl border border-emerald-300/50 bg-emerald-500/20 px-2.5 py-1 text-[var(--fs-2xs)] font-bold text-emerald-200 transition hover:bg-emerald-500/35"
                  >
                    Share
                  </button>
                </div>
              </div>
            </div>

            {/* 8-Slot Player List (strictly real players + waiting slots, zero AI bots) */}
            <div className="flex max-h-60 flex-col gap-1.5 overflow-y-auto pr-0.5">
              {players.map((p, idx) => (
                <div
                  key={p.id}
                  className={
                    p.isLocal
                      ? 'flex items-center justify-between rounded-xl border border-cyan-300/55 bg-cyan-500/20 px-3 py-2 text-xs font-bold text-cyan-100'
                      : 'flex items-center justify-between rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-white'
                  }
                >
                  <div className="flex items-center gap-2">
                    <span className="w-4 font-mono text-[10px] text-white/55">{idx + 1}</span>
                    <span
                      className="h-3 w-3 rounded-full border border-white/50"
                      style={{ backgroundColor: `#${p.color.toString(16).padStart(6, '0')}` }}
                    />
                    <span>
                      {p.name}
                      {p.isLocal ? ' (You)' : ''}
                    </span>
                  </div>
                  <span className="rounded-full bg-white/15 px-2 py-0.5 text-[9px] font-black tracking-wider text-cyan-200 uppercase">
                    {p.isHost ? 'HOST' : 'READY'}
                  </span>
                </div>
              ))}

              {Array.from({ length: emptyCount }, (_, i) => (
                <div
                  key={`empty-${i}`}
                  className="flex items-center justify-between rounded-xl border border-dashed border-white/15 bg-slate-950/35 px-3 py-2 text-xs text-white/40"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-4 font-mono text-[10px]">{players.length + i + 1}</span>
                    <span className="h-2.5 w-2.5 rounded-full border border-white/25" />
                    <span className="italic">Empty Slot — Waiting for friend...</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Match Rules Toggle (Host controls; friends see synced mode) */}
            <div className="flex flex-col gap-1.5 rounded-2xl border border-white/15 bg-slate-950/50 p-2">
              <div className="flex items-center justify-between px-1 text-[10px] font-bold tracking-widest text-white/60 uppercase">
                <span>Game Mode</span>
                {!isHost && <span className="text-cyan-300">Host Controlled</span>}
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => onChangeMatchRules('deathmatch')}
                  className={
                    matchRules === 'deathmatch'
                      ? 'cursor-pointer rounded-xl border border-cyan-300/80 bg-cyan-500/25 py-2 text-[10px] font-black tracking-wider text-cyan-100 uppercase shadow disabled:cursor-default'
                      : 'cursor-pointer rounded-xl border border-white/15 bg-white/5 py-2 text-[10px] font-bold tracking-wider text-white/60 uppercase transition hover:bg-white/10 disabled:cursor-default'
                  }
                >
                  Deathmatch
                </button>
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => onChangeMatchRules('elimination')}
                  className={
                    matchRules === 'elimination'
                      ? 'cursor-pointer rounded-xl border border-rose-300/80 bg-rose-500/30 py-2 text-[10px] font-black tracking-wider text-rose-100 uppercase shadow disabled:cursor-default'
                      : 'cursor-pointer rounded-xl border border-white/15 bg-white/5 py-2 text-[10px] font-bold tracking-wider text-white/60 uppercase transition hover:bg-white/10 disabled:cursor-default'
                  }
                >
                  Elimination
                </button>
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => onChangeMatchRules('grandprix')}
                  className={
                    matchRules === 'grandprix'
                      ? 'cursor-pointer rounded-xl border border-amber-300/80 bg-amber-500/25 py-2 text-[10px] font-black tracking-wider text-amber-100 uppercase shadow disabled:cursor-default'
                      : 'cursor-pointer rounded-xl border border-white/15 bg-white/5 py-2 text-[10px] font-bold tracking-wider text-white/60 uppercase transition hover:bg-white/10 disabled:cursor-default'
                  }
                >
                  Grand Prix
                </button>
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => {
                    onChangeMatchRules('team4v4');
                    setFillBots(true);
                  }}
                  className={
                    matchRules === 'team4v4'
                      ? 'cursor-pointer rounded-xl border border-sky-300/80 bg-sky-500/25 py-2 text-[10px] font-black tracking-wider text-sky-100 uppercase shadow disabled:cursor-default'
                      : 'cursor-pointer rounded-xl border border-white/15 bg-white/5 py-2 text-[10px] font-bold tracking-wider text-white/60 uppercase transition hover:bg-white/10 disabled:cursor-default'
                  }
                >
                  4v4 Team
                </button>
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => {
                    onChangeMatchRules('crownrush');
                    setFillBots(false);
                  }}
                  className={
                    matchRules === 'crownrush'
                      ? 'col-span-2 cursor-pointer rounded-xl border border-yellow-300/90 bg-amber-500/30 py-2 text-[10px] font-black tracking-wider text-yellow-100 uppercase shadow sm:col-span-4 disabled:cursor-default'
                      : 'col-span-2 cursor-pointer rounded-xl border border-white/15 bg-white/5 py-2 text-[10px] font-bold tracking-wider text-amber-200/80 uppercase transition hover:bg-amber-500/15 sm:col-span-4 disabled:cursor-default'
                  }
                >
                  Crown Rush · First to 60 PTS (3m)
                </button>
              </div>
            </div>

            {/* Host Fill Empty Slots with Bots Toggle + Start Match Button */}
            {isHost ? (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={fillBots}
                  onClick={() => setFillBots((v) => !v)}
                  className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-left transition hover:border-cyan-300/50"
                >
                  <div>
                    <div className="text-[11px] font-black tracking-wide text-white uppercase">
                      Fill Empty Slots with Bots
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Start immediately even with 1–3 friends
                    </div>
                  </div>
                  <span
                    className={
                      fillBots
                        ? 'flex h-5 w-9 items-center justify-end rounded-full bg-emerald-400 p-0.5 transition'
                        : 'flex h-5 w-9 items-center justify-start rounded-full bg-slate-700 p-0.5 transition'
                    }
                  >
                    <span className="h-4 w-4 rounded-full bg-white shadow" />
                  </span>
                </button>
                <button
                  type="button"
                  disabled={!canStart}
                  onClick={() => onStartMatch(fillBots)}
                  className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-emerald-400 to-cyan-400 py-3.5 text-sm font-black tracking-widest text-slate-950 uppercase shadow-xl transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Start Match ({players.length}/{slotLimit})
                </button>
                {!canStart && (
                  <p className="text-center text-[11px] font-semibold text-amber-300">
                    Need at least 2 players to start (or enable Fill with Bots)
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-white/15 bg-white/5 py-2.5 text-center text-xs font-semibold text-sky-200">
                Waiting for Host to start match...
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
