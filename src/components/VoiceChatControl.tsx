import { useState } from 'react';
import type { VoiceChatSnapshot } from '../game/voiceChat';
import {
  FlagReportIcon,
  HeadphonesIcon,
  MicIcon,
  MicOffIcon,
  VolumeOffIcon,
  VolumeOnIcon,
} from './Icons';

interface VoiceChatControlProps {
  snapshot: VoiceChatSnapshot;
  onToggleMic: () => void;
  onToggleDeafen: () => void;
  onToggleMutePeer: (peerId: string) => void;
  onReportPeer: (peerId: string) => void;
  alignRight?: boolean;
  compact?: boolean;
}

export function VoiceChatControl({
  snapshot,
  onToggleMic,
  onToggleDeafen,
  onToggleMutePeer,
  onReportPeer,
  alignRight = false,
  compact = false,
}: VoiceChatControlProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative flex shrink-0 items-center gap-1">
      {/* Mic Toggle (Starts OFF by default) */}
      <button
        type="button"
        onClick={onToggleMic}
        aria-label={snapshot.micEnabled ? 'Mute microphone' : 'Unmute microphone'}
        title={snapshot.micEnabled ? 'Mic ON (tap to mute)' : 'Mic OFF (tap to speak)'}
        className={
          snapshot.micEnabled
            ? 'aaa-hud-panel flex h-8 cursor-pointer items-center justify-center gap-1 rounded-lg border-emerald-400/70 px-2 text-[10px] font-black tracking-wider text-emerald-100 uppercase transition hover:brightness-110 active:scale-95'
            : 'aaa-hud-panel flex h-8 cursor-pointer items-center justify-center gap-1 rounded-lg px-2 text-[10px] font-black tracking-wider text-slate-300 uppercase transition hover:border-amber-300/60 active:scale-95'
        }
      >
        {snapshot.micEnabled ? (
          <MicIcon className="h-3.5 w-3.5 text-emerald-300" />
        ) : (
          <MicOffIcon className="h-3.5 w-3.5 text-rose-300" />
        )}
        {!compact && (
          <span className="hidden sm:inline">{snapshot.micEnabled ? 'MIC ON' : 'MIC OFF'}</span>
        )}
      </button>

      {/* Voice Room / Mute & Report Drawer Toggle */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Voice chat settings"
        className={
          open
            ? 'aaa-hud-panel-active flex h-8 cursor-pointer items-center justify-center gap-1 rounded-lg px-2 text-[10px] font-black tracking-wider text-amber-100 uppercase'
            : 'aaa-hud-panel flex h-8 cursor-pointer items-center justify-center gap-1 rounded-lg px-2 text-[10px] font-black tracking-wider text-white/85 uppercase transition hover:border-amber-300/60'
        }
      >
        <HeadphonesIcon className="h-3.5 w-3.5 text-amber-300" />
        <span className="font-mono">{snapshot.peers.length}</span>
      </button>

      {open && (
        <div
          className={`absolute top-10 z-50 w-[min(86vw,16rem)] rounded-xl border border-amber-300/35 bg-slate-950/95 p-2.5 text-white shadow-2xl backdrop-blur-xl ${
            alignRight ? 'right-0' : 'left-0'
          }`}
        >
          <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
            <div>
              <div className="text-[10px] font-black tracking-wider text-cyan-200 uppercase">
                {snapshot.isTeamOnly ? `TEAM VOICE (${snapshot.myTeam})` : 'ROOM VOICE'}
              </div>
              <div className="text-[9px] font-semibold text-slate-400">
                {snapshot.connected
                  ? `${snapshot.peers.length} peer${snapshot.peers.length === 1 ? '' : 's'} in channel`
                  : 'Offline / Bots only'}
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleDeafen}
              className={
                snapshot.deafened
                  ? 'cursor-pointer rounded-md border border-rose-300/60 bg-rose-500/25 px-2 py-1 text-[9px] font-black tracking-wider text-rose-100 uppercase'
                  : 'cursor-pointer rounded-md border border-white/20 bg-white/10 px-2 py-1 text-[9px] font-bold tracking-wider text-slate-200 uppercase hover:bg-white/15'
              }
            >
              {snapshot.deafened ? 'Unmute All' : 'Mute All'}
            </button>
          </div>

          {snapshot.error && (
            <div className="mb-2 rounded-lg border border-amber-300/40 bg-amber-500/15 px-2 py-1 text-[10px] font-bold text-amber-200">
              {snapshot.error}
            </div>
          )}

          {snapshot.peers.length === 0 ? (
            <div className="py-2 text-center text-[10px] font-medium text-slate-400">
              No other real players in voice channel yet.
            </div>
          ) : (
            <div className="flex max-h-40 flex-col gap-1.5 overflow-y-auto">
              {snapshot.peers.map((peer) => (
                <div
                  key={peer.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-900/80 px-2 py-1.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11px] font-bold text-white">{peer.name}</div>
                    <div className="text-[9px] font-semibold text-slate-400 uppercase">
                      {peer.micOn ? 'Mic Active' : 'Muted'}
                      {peer.connected ? ' · Live' : ''}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onToggleMutePeer(peer.id)}
                      title={peer.mutedByMe ? 'Unmute player' : 'Mute player'}
                      aria-label={peer.mutedByMe ? `Unmute ${peer.name}` : `Mute ${peer.name}`}
                      className={
                        peer.mutedByMe
                          ? 'flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-rose-300/60 bg-rose-500/25 text-rose-200'
                          : 'flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-white/20 bg-white/10 text-emerald-300 hover:bg-white/20'
                      }
                    >
                      {peer.mutedByMe ? (
                        <VolumeOffIcon className="h-3 w-3" />
                      ) : (
                        <VolumeOnIcon className="h-3 w-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={peer.reportedByMe}
                      onClick={() => onReportPeer(peer.id)}
                      title={peer.reportedByMe ? 'Reported' : 'Report player'}
                      aria-label={`Report ${peer.name}`}
                      className={
                        peer.reportedByMe
                          ? 'flex h-6 w-6 items-center justify-center rounded border border-amber-400/40 bg-amber-500/20 text-amber-300 opacity-70'
                          : 'flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-white/20 bg-white/10 text-slate-300 hover:border-rose-300/60 hover:text-rose-300'
                      }
                    >
                      <FlagReportIcon className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
