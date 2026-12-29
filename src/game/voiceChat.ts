import { Client, type Room } from 'colyseus.js';
import { getDefaultServerUrl } from './network';
import type { MatchRules } from './roomManager';

export interface VoicePeerState {
  id: string;
  name: string;
  team: string;
  micOn: boolean;
  mutedByMe: boolean;
  reportedByMe: boolean;
  connected: boolean;
}

export interface VoiceChatSnapshot {
  connected: boolean;
  micEnabled: boolean;
  deafened: boolean;
  isTeamOnly: boolean;
  myTeam: string;
  error: string | null;
  peers: VoicePeerState[];
}

interface SignalPayload {
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

interface PeerConnectionEntry {
  id: string;
  name: string;
  team: string;
  micOn: boolean;
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement | null;
  makingOffer: boolean;
  ignoreOffer: boolean;
  connected: boolean;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

function toServerMode(rules: MatchRules): string {
  if (rules === 'elimination') return 'ELIMINATION';
  if (rules === 'grandprix') return 'GRANDPRIX';
  if (rules === 'team4v4') return 'TEAM4V4';
  if (rules === 'crownrush') return 'CROWNRUSH';
  return 'DEATHMATCH';
}

export class VoiceChatManager {
  private room: Room | null = null;
  private ownsRoom = false;
  private localStream: MediaStream | null = null;
  private micEnabled = false; // Mic starts OFF by default
  private deafened = false;
  private isTeamOnly = false;
  private myTeam = 'blue';
  private error: string | null = null;

  private peers = new Map<string, PeerConnectionEntry>();
  private mutedPeers = new Set<string>();
  private reportedPeers = new Set<string>();
  private onChange?: (snapshot: VoiceChatSnapshot) => void;

  constructor(onChange?: (snapshot: VoiceChatSnapshot) => void) {
    this.onChange = onChange;
  }

  public setOnChange(cb: (snapshot: VoiceChatSnapshot) => void): void {
    this.onChange = cb;
    this.emit();
  }

  public getSnapshot(): VoiceChatSnapshot {
    const peerList: VoicePeerState[] = [];
    for (const p of this.peers.values()) {
      peerList.push({
        id: p.id,
        name: p.name,
        team: p.team,
        micOn: p.micOn,
        mutedByMe: this.mutedPeers.has(p.id),
        reportedByMe: this.reportedPeers.has(p.id),
        connected: p.connected,
      });
    }
    return {
      connected: Boolean(this.room),
      micEnabled: this.micEnabled,
      deafened: this.deafened,
      isTeamOnly: this.isTeamOnly,
      myTeam: this.myTeam,
      error: this.error,
      peers: peerList,
    };
  }

  /**
   * Connect to a public Colyseus ArenaRoom for Voice Chat when not already
   * inside a Private Room. Fails gracefully if server is offline.
   */
  public async connectPublicRoom(
    playerName: string,
    color: number,
    rules: MatchRules
  ): Promise<void> {
    this.disconnect();
    this.isTeamOnly = rules === 'team4v4';
    try {
      const client = new Client(getDefaultServerUrl());
      const room = await client.joinOrCreate('arena', {
        isPrivate: false,
        name: playerName || 'Racer',
        color,
        mode: toServerMode(rules),
      });
      this.attachRoom(room, true, rules);
    } catch {
      this.error = 'Voice offline (no server)';
      this.emit();
    }
  }

  /**
   * Attach an already-connected Colyseus room (e.g. from PrivateRoomManager).
   */
  public attachRoom(room: Room, ownsRoom = false, rules?: MatchRules): void {
    if (this.room === room) return;
    this.disconnect();
    this.room = room;
    this.ownsRoom = ownsRoom;
    this.isTeamOnly = rules === 'team4v4';
    this.error = null;

    room.onMessage(
      'roster',
      (payload: {
        mode?: string;
        players?: Array<{
          id: string;
          name: string;
          team?: string;
          micOn?: boolean;
        }>;
      }) => {
        if (!payload) return;
        this.isTeamOnly = payload.mode === 'TEAM4V4';
        const players = Array.isArray(payload.players) ? payload.players : [];
        const self = players.find((p) => p.id === room.sessionId);
        if (self?.team) {
          this.myTeam = self.team;
        }

        const activeIds = new Set<string>();
        for (const p of players) {
          if (p.id === room.sessionId) continue;
          const peerTeam = p.team || 'blue';
          if (this.isTeamOnly && peerTeam !== this.myTeam) continue;

          activeIds.add(p.id);
          const existing = this.peers.get(p.id);
          if (existing) {
            existing.name = p.name || 'Racer';
            existing.team = peerTeam;
            existing.micOn = Boolean(p.micOn);
          } else {
            this.createPeer(p.id, p.name || 'Racer', peerTeam, Boolean(p.micOn));
          }
        }

        for (const id of Array.from(this.peers.keys())) {
          if (!activeIds.has(id)) {
            this.removePeer(id);
          }
        }
        this.emit();
      }
    );

    room.onMessage(
      'voice_signal',
      async (payload: {
        from: string;
        fromName?: string;
        team?: string;
        signal: SignalPayload;
      }) => {
        if (!payload?.from || !payload.signal) return;
        if (this.isTeamOnly && payload.team && payload.team !== this.myTeam) return;

        let entry = this.peers.get(payload.from);
        if (!entry) {
          entry = this.createPeer(
            payload.from,
            payload.fromName || 'Racer',
            payload.team || this.myTeam,
            false
          );
        }

        const pc = entry.pc;
        const polite = room.sessionId > payload.from;
        try {
          if (payload.signal.sdp) {
            const offerCollision =
              payload.signal.sdp.type === 'offer' &&
              (entry.makingOffer || pc.signalingState !== 'stable');
            entry.ignoreOffer = !polite && offerCollision;
            if (entry.ignoreOffer) return;

            await pc.setRemoteDescription(new RTCSessionDescription(payload.signal.sdp));
            if (payload.signal.sdp.type === 'offer') {
              await pc.setLocalDescription();
              if (pc.localDescription) {
                this.sendSignal(payload.from, { sdp: pc.localDescription.toJSON() });
              }
            }
          } else if (payload.signal.candidate) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(payload.signal.candidate));
            } catch (err) {
              if (!entry.ignoreOffer) throw err;
            }
          }
        } catch {
          // Ignore transient WebRTC negotiation race
        }
      }
    );

    room.onLeave(() => {
      if (this.room === room) {
        this.cleanupPeers();
        this.room = null;
        this.emit();
      }
    });

    // Ensure server knows mic starts OFF
    room.send('voice_state', { micOn: this.micEnabled });
    this.emit();
  }

  public async toggleMic(): Promise<boolean> {
    if (this.micEnabled) {
      this.setMicTracksEnabled(false);
      this.micEnabled = false;
      this.room?.send('voice_state', { micOn: false });
      this.emit();
      return false;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      this.error = 'Mic requires HTTPS';
      this.emit();
      return false;
    }

    try {
      if (!this.localStream) {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        for (const entry of this.peers.values()) {
          for (const track of this.localStream.getAudioTracks()) {
            const alreadyAdded = entry.pc
              .getSenders()
              .some((s) => s.track && s.track.id === track.id);
            if (!alreadyAdded) {
              entry.pc.addTrack(track, this.localStream);
            }
          }
        }
      }
      this.setMicTracksEnabled(true);
      this.micEnabled = true;
      this.error = null;
      this.room?.send('voice_state', { micOn: true });
      this.emit();
      return true;
    } catch {
      this.error = 'Mic permission denied';
      this.micEnabled = false;
      this.emit();
      return false;
    }
  }

  public toggleDeafen(): boolean {
    this.deafened = !this.deafened;
    for (const entry of this.peers.values()) {
      if (entry.audioEl) {
        entry.audioEl.muted = this.deafened || this.mutedPeers.has(entry.id);
      }
    }
    this.emit();
    return this.deafened;
  }

  public toggleMutePeer(peerId: string): void {
    if (this.mutedPeers.has(peerId)) {
      this.mutedPeers.delete(peerId);
    } else {
      this.mutedPeers.add(peerId);
    }
    const entry = this.peers.get(peerId);
    if (entry?.audioEl) {
      entry.audioEl.muted = this.deafened || this.mutedPeers.has(peerId);
    }
    this.emit();
  }

  public reportPeer(peerId: string, reason = 'voice_abuse'): void {
    this.reportedPeers.add(peerId);
    this.mutedPeers.add(peerId);
    const entry = this.peers.get(peerId);
    if (entry?.audioEl) {
      entry.audioEl.muted = true;
    }
    this.room?.send('voice_report', { targetId: peerId, reason });
    this.emit();
  }

  public disconnect(): void {
    this.cleanupPeers();
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }
    this.micEnabled = false;
    if (this.room && this.ownsRoom) {
      void this.room.leave();
    }
    this.room = null;
    this.ownsRoom = false;
    this.error = null;
    this.emit();
  }

  private setMicTracksEnabled(enabled: boolean): void {
    if (!this.localStream) return;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = enabled;
    }
  }

  private sendSignal(to: string, signal: SignalPayload): void {
    this.room?.send('voice_signal', { to, signal });
  }

  private createPeer(
    id: string,
    name: string,
    team: string,
    micOn: boolean
  ): PeerConnectionEntry {
    const pc = new RTCPeerConnection(RTC_CONFIG);
    const entry: PeerConnectionEntry = {
      id,
      name,
      team,
      micOn,
      pc,
      audioEl: null,
      makingOffer: false,
      ignoreOffer: false,
      connected: false,
    };
    this.peers.set(id, entry);

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.sendSignal(id, { candidate: e.candidate.toJSON() });
      }
    };

    pc.onnegotiationneeded = async () => {
      try {
        entry.makingOffer = true;
        await pc.setLocalDescription();
        if (pc.localDescription) {
          this.sendSignal(id, { sdp: pc.localDescription.toJSON() });
        }
      } catch {
        // Ignore negotiation race
      } finally {
        entry.makingOffer = false;
      }
    };

    pc.onconnectionstatechange = () => {
      entry.connected = pc.connectionState === 'connected';
      this.emit();
    };

    pc.ontrack = (e) => {
      const stream = e.streams[0];
      if (!stream) return;
      if (!entry.audioEl) {
        const audio = document.createElement('audio');
        audio.autoplay = true;
        audio.setAttribute('playsinline', 'true');
        entry.audioEl = audio;
      }
      entry.audioEl.srcObject = stream;
      entry.audioEl.muted = this.deafened || this.mutedPeers.has(id);
      void entry.audioEl.play().catch(() => {
        // Autoplay may wait for next tap on iOS Safari
      });
    };

    return entry;
  }

  private removePeer(id: string): void {
    const entry = this.peers.get(id);
    if (!entry) return;
    entry.pc.close();
    if (entry.audioEl) {
      entry.audioEl.srcObject = null;
    }
    this.peers.delete(id);
  }

  private cleanupPeers(): void {
    for (const id of Array.from(this.peers.keys())) {
      this.removePeer(id);
    }
  }

  private emit(): void {
    this.onChange?.(this.getSnapshot());
  }
}
