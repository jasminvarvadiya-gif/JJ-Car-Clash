import { useCallback, useEffect, useState } from 'react';
import { getAnalyticsApiBase } from '../game/analyticsClient';

interface SessionRow {
  session_id: string;
  player_name: string;
  ip?: string;
  device: 'mobile' | 'tablet' | 'desktop';
  browser_os?: string;
  country: string;
  city: string;
  referrer: string;
  mode: 'quick' | 'private';
  room_code: string | null;
  weather: string | null;
  joined_at: string;
  left_at: string | null;
  duration_sec: number;
  active: boolean;
}

interface MatchRow {
  match_id: string;
  player_name: string;
  mode: string;
  room_type: string;
  room_code: string | null;
  kills: number;
  deaths: number;
  placement: number | null;
  team_win: boolean | null;
  duration_sec: number;
  ended_at: string;
}

interface AdminStats {
  livePlayers: number;
  activeRooms: number;
  quickMatches: number;
  privateRooms: number;
  totalSessionsToday: number;
  totalMatchesToday?: number;
  avgPlaytimeSec: number;
  totalPlaytimeSec: number;
  topCountries: Array<{ label: string; count: number }>;
  topReferrers: Array<{ label: string; count: number }>;
  modeBreakdown?: Array<{ label: string; count: number }>;
  deviceSplit: { mobile: number; tablet?: number; desktop: number };
  storageMode: 'supabase' | 'memory';
  recentSessions: SessionRow[];
  recentMatches?: MatchRow[];
}

const TOKEN_STORAGE_KEY = 'jj_clash_admin_token';

function formatDuration(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function AdminPanel() {
  const [token, setToken] = useState(() => {
    try {
      return sessionStorage.getItem(TOKEN_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [tokenInput, setTokenInput] = useState('');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  const fetchStats = useCallback(async (activeToken: string) => {
    if (!activeToken) return;
    setLoading(true);
    setError(null);
    try {
      const apiBase = getAnalyticsApiBase();
      const res = await fetch(`${apiBase}/api/admin/stats`, {
        headers: { 'x-admin-token': activeToken },
      });
      const json = (await res.json()) as AdminStats & { ok?: boolean; error?: string };
      if (!res.ok) {
        if (res.status === 401) {
          setError('Invalid admin token. Please check and sign in again.');
          sessionStorage.removeItem(TOKEN_STORAGE_KEY);
          setToken('');
          setStats(null);
        } else {
          setError(json.error || `Server error (${res.status})`);
        }
        return;
      }
      setStats(json);
      setLastUpdated(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } catch {
      setError(`Unable to reach analytics server at ${getAnalyticsApiBase()}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    void fetchStats(token);
    const id = window.setInterval(() => void fetchStats(token), 10_000);
    return () => window.clearInterval(id);
  }, [token, fetchStats]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tokenInput.trim();
    if (!cleaned) return;
    try {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, cleaned);
    } catch {
      // Ignore storage error
    }
    setToken(cleaned);
    setTokenInput('');
  };

  const handleLogout = () => {
    try {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // Ignore
    }
    setToken('');
    setStats(null);
    setError(null);
  };

  // Warm-ivory daylight token login screen
  if (!token) {
    return (
      <div className="flex min-h-[100dvh] w-screen items-center justify-center bg-[#FAF9F6] p-6 text-slate-900 select-text">
        <form
          onSubmit={handleLogin}
          className="flex w-full max-w-sm flex-col gap-4 rounded-3xl border border-stone-200 bg-white p-7 shadow-xl"
        >
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-xl font-black tracking-tight text-slate-900">
                JJ Car Clash
              </h1>
              <p className="text-xs font-semibold text-stone-500">
                Admin Analytics Console
              </p>
            </div>
            <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-black tracking-wider text-amber-800 uppercase">
              Protected
            </span>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-bold text-stone-600">
              Admin Token
            </label>
            <input
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Enter ADMIN_TOKEN..."
              autoFocus
              className="w-full rounded-xl border border-stone-300 bg-[#FAF9F6] px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-500/20"
            />
          </div>

          <button
            type="submit"
            className="w-full cursor-pointer rounded-xl bg-slate-900 py-3 text-sm font-black tracking-wide text-white transition hover:bg-slate-800 active:scale-[0.98]"
          >
            Sign In
          </button>

          <a
            href="#/"
            className="text-center text-xs font-semibold text-stone-500 hover:text-slate-800"
          >
            Back to Game
          </a>
        </form>
      </div>
    );
  }

  const totalDevices = (stats?.deviceSplit.mobile || 0) + (stats?.deviceSplit.desktop || 0);
  const mobilePct = totalDevices > 0 ? Math.round(((stats?.deviceSplit.mobile || 0) / totalDevices) * 100) : 0;
  const desktopPct = totalDevices > 0 ? 100 - mobilePct : 0;

  return (
    <div className="h-[100dvh] w-screen overflow-y-auto bg-[#FAF9F6] text-slate-900 select-text touch-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-6">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-black tracking-tight text-slate-900">
                JJ Car Clash Analytics
              </h1>
              <span
                className={
                  stats?.storageMode === 'supabase'
                    ? 'rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-black tracking-wider text-emerald-800 uppercase'
                    : 'rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-black tracking-wider text-amber-800 uppercase'
                }
              >
                {stats?.storageMode === 'supabase' ? 'Supabase DB' : 'In-Memory'}
              </span>
            </div>
            <p className="mt-0.5 text-xs font-medium text-stone-500">
              Auto-refreshes every 10s {lastUpdated ? `· Updated ${lastUpdated}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchStats(token)}
              disabled={loading}
              className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 shadow-sm transition hover:bg-stone-50 disabled:opacity-50"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}>
                <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
                <path d="M21 3v5h-5" />
              </svg>
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="cursor-pointer rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-stone-600 transition hover:bg-rose-50 hover:text-rose-700"
            >
              Sign Out
            </button>
            <a
              href="#/"
              className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-slate-800"
            >
              Game
            </a>
          </div>
        </header>

        {error && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}

        {/* Top KPI Cards */}
        <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold tracking-wider text-stone-500 uppercase">
              Live Players
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono text-3xl font-black text-emerald-600">
                {stats?.livePlayers ?? '—'}
              </span>
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)]" />
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold tracking-wider text-stone-500 uppercase">
              Active Rooms
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono text-3xl font-black text-slate-900">
                {stats?.activeRooms ?? '—'}
              </span>
              <span className="text-[11px] font-semibold text-stone-500">
                {stats ? `${stats.quickMatches} Quick · ${stats.privateRooms} Private` : ''}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold tracking-wider text-stone-500 uppercase">
              Today&apos;s Sessions
            </div>
            <div className="mt-1.5 font-mono text-3xl font-black text-cyan-700">
              {stats?.totalSessionsToday ?? '—'}
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold tracking-wider text-stone-500 uppercase">
              Avg Playtime
            </div>
            <div className="mt-1.5 font-mono text-3xl font-black text-amber-600">
              {stats ? formatDuration(stats.avgPlaytimeSec) : '—'}
            </div>
          </div>
        </section>

        {/* Breakdown Cards */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {/* Top Countries / Cities */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-xs font-black tracking-widest text-stone-500 uppercase">
              Top Countries &amp; Cities
            </h2>
            <div className="flex flex-col gap-2">
              {stats?.topCountries.length ? (
                stats.topCountries.map((row) => (
                  <div key={row.label} className="flex items-center justify-between text-xs">
                    <span className="truncate font-semibold text-slate-800">{row.label}</span>
                    <span className="rounded-full bg-stone-100 px-2 py-0.5 font-mono font-bold text-slate-700">
                      {row.count}
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-xs text-stone-400">No session data yet</p>
              )}
            </div>
          </div>

          {/* Traffic Sources */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-xs font-black tracking-widest text-stone-500 uppercase">
              Traffic Sources
            </h2>
            <div className="flex flex-col gap-2">
              {stats?.topReferrers.length ? (
                stats.topReferrers.map((row) => (
                  <div key={row.label} className="flex items-center justify-between text-xs">
                    <span className="truncate font-semibold text-slate-800">{row.label}</span>
                    <span className="rounded-full bg-cyan-50 px-2 py-0.5 font-mono font-bold text-cyan-800">
                      {row.count}
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-xs text-stone-400">No referrer data yet</p>
              )}
            </div>
          </div>

          {/* Mobile vs Desktop Split */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-xs font-black tracking-widest text-stone-500 uppercase">
              Mobile vs Desktop
            </h2>
            <div className="flex flex-col gap-3">
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-stone-100">
                <div className="bg-cyan-500 transition-all" style={{ width: `${mobilePct}%` }} />
                <div className="bg-slate-800 transition-all" style={{ width: `${desktopPct}%` }} />
              </div>
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="flex items-center gap-1.5 text-cyan-700">
                  <span className="h-2.5 w-2.5 rounded-full bg-cyan-500" />
                  Mobile: {stats?.deviceSplit.mobile ?? 0} ({mobilePct}%)
                </span>
                <span className="flex items-center gap-1.5 text-slate-800">
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-800" />
                  Desktop: {stats?.deviceSplit.desktop ?? 0} ({desktopPct}%)
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Recent Players / Sessions Table */}
        <section className="rounded-2xl border border-stone-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-stone-200 px-5 py-3.5">
            <h2 className="text-xs font-black tracking-widest text-stone-500 uppercase">
              Recent Players &amp; Sessions (Latest 50)
            </h2>
            <span className="font-mono text-[11px] font-bold text-stone-500">
              {stats?.recentSessions.length ?? 0} rows
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-stone-200 bg-[#FAF9F6] text-[10px] font-black tracking-wider text-stone-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Player</th>
                  <th className="px-4 py-2.5">IP Address</th>
                  <th className="px-4 py-2.5">Location</th>
                  <th className="px-4 py-2.5">Source</th>
                  <th className="px-4 py-2.5">Device</th>
                  <th className="px-4 py-2.5">Browser / OS</th>
                  <th className="px-4 py-2.5">Mode</th>
                  <th className="px-4 py-2.5">Playtime</th>
                  <th className="px-4 py-2.5">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {stats?.recentSessions.length ? (
                  stats.recentSessions.map((s) => (
                    <tr key={s.session_id} className="hover:bg-stone-50/70">
                      <td className="px-4 py-2.5">
                        <span
                          className={
                            s.active
                              ? 'inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-800 uppercase'
                              : 'inline-flex rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-500 uppercase'
                          }
                        >
                          {s.active ? 'Live' : 'Ended'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-bold text-slate-900">
                        {s.player_name || 'Racer'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-stone-600">
                        {s.ip || 'Unknown'}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-800">
                        {s.city && s.city !== 'Unknown' ? `${s.city}, ${s.country}` : s.country}
                      </td>
                      <td className="px-4 py-2.5 text-stone-600">{s.referrer}</td>
                      <td className="px-4 py-2.5 capitalize text-stone-600">{s.device}</td>
                      <td className="px-4 py-2.5 text-stone-600">{s.browser_os || 'Unknown'}</td>
                      <td className="px-4 py-2.5">
                        <span className="font-semibold text-slate-700">
                          {s.mode === 'private'
                            ? `Private${s.room_code ? ` #${s.room_code}` : ''}`
                            : 'Quick'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-stone-700">
                        {formatDuration(s.duration_sec)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-stone-500">
                        {formatTime(s.joined_at)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-stone-400">
                      No sessions recorded yet. Open the game to start tracking!
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Recent Matches Table */}
        <section className="rounded-2xl border border-stone-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-stone-200 px-5 py-3.5">
            <h2 className="text-xs font-black tracking-widest text-stone-500 uppercase">
              Recent Matches (Today: {stats?.totalMatchesToday ?? 0})
            </h2>
            <span className="font-mono text-[11px] font-bold text-stone-500">
              {stats?.recentMatches?.length ?? 0} rows
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-stone-200 bg-[#FAF9F6] text-[10px] font-black tracking-wider text-stone-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Player</th>
                  <th className="px-4 py-2.5">Mode</th>
                  <th className="px-4 py-2.5">Room</th>
                  <th className="px-4 py-2.5">Kills / Deaths</th>
                  <th className="px-4 py-2.5">Result</th>
                  <th className="px-4 py-2.5">Duration</th>
                  <th className="px-4 py-2.5">Ended</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {stats?.recentMatches?.length ? (
                  stats.recentMatches.map((m) => (
                    <tr key={m.match_id} className="hover:bg-stone-50/70">
                      <td className="px-4 py-2.5 font-bold text-slate-900">{m.player_name}</td>
                      <td className="px-4 py-2.5 font-semibold uppercase text-cyan-700">{m.mode}</td>
                      <td className="px-4 py-2.5 text-stone-600">
                        {m.room_type === 'private_code'
                          ? `Private${m.room_code ? ` #${m.room_code}` : ''}`
                          : 'Quickmatch'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-stone-700">
                        {m.kills} / {m.deaths}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-800">
                        {m.team_win !== null
                          ? m.team_win
                            ? 'Team Win'
                            : 'Team Loss'
                          : m.placement
                            ? `#${m.placement}`
                            : '-'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-stone-700">
                        {formatDuration(m.duration_sec)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-stone-500">
                        {formatTime(m.ended_at)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-stone-400">
                      No completed matches recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
