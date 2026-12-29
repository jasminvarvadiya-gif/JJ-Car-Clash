import { getDefaultServerUrl } from './network';
import type { MatchRules } from './roomManager';

export type TelemetryDeviceType = 'mobile' | 'tablet' | 'desktop';
export type TelemetryMatchMode = 'deathmatch' | 'elimination' | 'f1' | '4v4' | 'crownrush';
export type TelemetryRoomType = 'quickmatch' | 'private_code';

export function getAnalyticsApiBase(): string {
  const wsUrl = getDefaultServerUrl();
  return wsUrl
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://')
    .replace(/\/+$/, '');
}

function detectDevice(): TelemetryDeviceType {
  if (typeof window === 'undefined') return 'desktop';
  const ua = navigator.userAgent;
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
    return 'tablet';
  }
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  const isMobileUa = /Android|iPhone|iPod|Mobile/i.test(ua);
  if (isMobileUa) return 'mobile';
  if (coarse) {
    return Math.min(window.innerWidth, window.innerHeight) >= 600 ? 'tablet' : 'mobile';
  }
  return 'desktop';
}

function detectBrowserOs(): string {
  if (typeof navigator === 'undefined') return 'Unknown';
  const ua = navigator.userAgent;
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/CriOS\//i.test(ua)) browser = 'Chrome';
  else if (/FxiOS|Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let os = 'OS';
  if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `${browser} / ${os}`;
}

function detectReferrer(): string {
  if (typeof window === 'undefined') return '';
  const search = new URLSearchParams(window.location.search);
  const refParam = search.get('ref') || search.get('utm_source');
  if (refParam && refParam.trim().length > 0) return refParam.trim();
  return document.referrer || '';
}

export function toTelemetryMode(rules: MatchRules): TelemetryMatchMode {
  if (rules === 'elimination') return 'elimination';
  if (rules === 'grandprix') return 'f1';
  if (rules === 'team4v4') return '4v4';
  if (rules === 'crownrush') return 'crownrush';
  return 'deathmatch';
}

let currentSessionId: string | null = null;
let leaveHookAttached = false;
let heartbeatTimer: number | null = null;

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
    browser_os: detectBrowserOs(),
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
        startHeartbeat();
        return currentSessionId;
      }
    }
  } catch {
    // Gracefully ignore when backend is offline in local solo play
  }
  return null;
}

function startHeartbeat(): void {
  if (heartbeatTimer !== null || typeof window === 'undefined') return;
  heartbeatTimer = window.setInterval(() => {
    if (!currentSessionId || document.visibilityState === 'hidden') return;
    const base = getAnalyticsApiBase();
    void fetch(`${base}/api/analytics/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: currentSessionId }),
      keepalive: true,
    }).catch(() => {
      // Ignore transient network errors
    });
  }, 30_000);
}

export async function trackAnalyticsMatchEnd(params: {
  playerName: string;
  rules: MatchRules;
  roomType: TelemetryRoomType;
  roomCode?: string | null;
  kills: number;
  deaths: number;
  placement: number | null;
  teamWin: boolean | null;
  durationSec: number;
}): Promise<void> {
  const base = getAnalyticsApiBase();
  const payload = {
    session_id: currentSessionId || undefined,
    player_name: params.playerName,
    mode: toTelemetryMode(params.rules),
    room_type: params.roomType,
    room_code: params.roomCode || null,
    kills: Math.max(0, Math.round(params.kills)),
    deaths: Math.max(0, Math.round(params.deaths)),
    placement: params.placement,
    team_win: params.teamWin,
    duration_sec: Math.max(0, Math.round(params.durationSec)),
  };

  try {
    await fetch(`${base}/api/analytics/match`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    });
  } catch {
    // Ignore when backend is unreachable
  }
}

export function trackAnalyticsLeave(): void {
  if (!currentSessionId) return;
  const base = getAnalyticsApiBase();
  const body = JSON.stringify({ session_id: currentSessionId });
  try {
    let sent = false;
    if (navigator.sendBeacon) {
      sent = navigator.sendBeacon(
        `${base}/api/analytics/leave`,
        new Blob([body], { type: 'text/plain' })
      );
    }
    if (!sent) {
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
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      trackAnalyticsLeave();
    }
  });
}
