import { getDefaultServerUrl } from './network';

export function getAnalyticsApiBase(): string {
  const wsUrl = getDefaultServerUrl();
  return wsUrl
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://')
    .replace(/\/+$/, '');
}

function detectDevice(): 'mobile' | 'desktop' {
  if (typeof window === 'undefined') return 'desktop';
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  const ua = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  return coarse || ua ? 'mobile' : 'desktop';
}

function detectReferrer(): string {
  if (typeof window === 'undefined') return '';
  const refParam = new URLSearchParams(window.location.search).get('ref');
  if (refParam && refParam.trim().length > 0) return refParam.trim();
  return document.referrer || '';
}

let currentSessionId: string | null = null;
let leaveHookAttached = false;

export async function trackAnalyticsJoin(params: {
  playerName: string;
  mode: 'quick' | 'private';
  roomCode?: string | null;
  weather?: string | null;
}): Promise<string | null> {
  const base = getAnalyticsApiBase();
  const payload = {
    session_id: currentSessionId || undefined,
    player_name: params.playerName,
    device: detectDevice(),
    referrer: detectReferrer(),
    mode: params.mode,
    room_code: params.roomCode || null,
    weather: params.weather || null,
  };

  try {
    const res = await fetch(`${base}/api/analytics/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const data = (await res.json()) as { session_id?: string };
      if (data.session_id) {
        currentSessionId = data.session_id;
        attachLeaveBeacon();
        return currentSessionId;
      }
    }
  } catch {
    // Gracefully ignore when backend is offline in local solo play
  }
  return null;
}

export function trackAnalyticsLeave(): void {
  if (!currentSessionId) return;
  const base = getAnalyticsApiBase();
  const body = JSON.stringify({ session_id: currentSessionId });
  try {
    if (navigator.sendBeacon) {
      navigator.sendBeacon(
        `${base}/api/analytics/leave`,
        new Blob([body], { type: 'text/plain' })
      );
    } else {
      void fetch(`${base}/api/analytics/leave`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      });
    }
  } catch {
    // Ignore unload errors
  }
}

function attachLeaveBeacon(): void {
  if (leaveHookAttached || typeof window === 'undefined') return;
  leaveHookAttached = true;
  window.addEventListener('pagehide', trackAnalyticsLeave);
  window.addEventListener('beforeunload', trackAnalyticsLeave);
}
