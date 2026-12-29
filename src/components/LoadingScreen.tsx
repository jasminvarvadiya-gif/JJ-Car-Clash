import { useEffect, useState } from 'react';
import { ProfileAvatar } from './ProfileAvatar';

interface LoadingScreenProps {
  visible: boolean;
  progress: number; // 0..100
  statusText: string;
}

const PRO_TIPS = [
  'Hide in tall green grass to stay off enemy radar',
  'Hold DRIFT around corners to stay tight and charge boost',
  'Rain & Night rounds change visibility — use headlights & splashes',
  'Drive through glowing boost pads before hills for big airtime',
  'Shield blocks rockets, mines, and homing missiles for 5 seconds',
];

export function LoadingScreen({ visible, progress, statusText }: LoadingScreenProps) {
  const [tipIndex, setTipIndex] = useState(() => Math.floor(Math.random() * PRO_TIPS.length));
  const [shouldRender, setShouldRender] = useState(true);

  useEffect(() => {
    if (!visible) {
      const t = window.setTimeout(() => setShouldRender(false), 380);
      return () => window.clearTimeout(t);
    }
    setShouldRender(true);
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const id = window.setInterval(() => {
      setTipIndex((i) => (i + 1) % PRO_TIPS.length);
    }, 2400);
    return () => window.clearInterval(id);
  }, [visible]);

  if (!shouldRender) return null;

  const pct = Math.max(0, Math.min(100, Math.round(progress)));

  return (
    <div
      className={`fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col items-center justify-between overflow-hidden bg-gradient-to-b from-sky-200 via-sky-100 to-amber-50 p-6 transition-opacity duration-[350ms] select-none ${
        visible ? 'opacity-100' : 'pointer-events-none opacity-0'
      }`}
    >
      {/* Top subtle accent spacer */}
      <div className="flex items-center gap-2 rounded-full border border-slate-900/10 bg-white/60 px-3.5 py-1 text-[10px] font-black tracking-[0.22em] text-slate-600 uppercase shadow-sm backdrop-blur-md">
        <span className="h-2 w-2 animate-pulse rounded-full bg-cyan-500" />
        <span>3D Battle Arena</span>
      </div>

      {/* Centerpiece: Kart Legends Logo + Title + Progress Bar */}
      <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-3xl border border-white/80 bg-white/70 px-7 py-6 text-center shadow-[0_18px_50px_rgba(15,23,42,0.12)] backdrop-blur-xl">
        <ProfileAvatar
          name="KL"
          sizeClass="h-28 w-28"
          roundedClass="rounded-2xl"
          className="animate-bounce"
        />
        {/* Hidden legacy svg spacer removed cleanly */}
        <div className="hidden">
          <svg
            viewBox="0 0 96 64"
            fill="none"
            className="h-18 w-22 animate-bounce drop-shadow-md"
            aria-hidden="true"
          >
            {/* Kart Chassis */}
            <path
              d="M14 38H82L76 26H52L46 19H28L22 28L14 38Z"
              fill="#06b6d4"
              stroke="#0f172a"
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
            {/* Racing Stripe */}
            <path d="M36 26H68L72 34H36V26Z" fill="#facc15" />
            {/* Driver Helmet */}
            <circle cx="42" cy="18" r="8.5" fill="#fef08a" stroke="#0f172a" strokeWidth="2.6" />
            <rect x="43" y="14.5" width="7" height="4.5" rx="2" fill="#0f172a" />
            {/* Rear Spoiler */}
            <path d="M16 26V17H10" stroke="#0f172a" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
            {/* Spinning Wheels */}
            <g className="origin-[28px_42px] animate-spin" style={{ animationDuration: '1.1s' }}>
              <circle cx="28" cy="42" r="10.5" fill="#1e293b" stroke="#0f172a" strokeWidth="2" />
              <circle cx="28" cy="42" r="4.5" fill="#e2e8f0" />
              <line x1="28" y1="36" x2="28" y2="48" stroke="#06b6d4" strokeWidth="2" />
            </g>
            <g className="origin-[68px_42px] animate-spin" style={{ animationDuration: '1.1s' }}>
              <circle cx="68" cy="42" r="10.5" fill="#1e293b" stroke="#0f172a" strokeWidth="2" />
              <circle cx="68" cy="42" r="4.5" fill="#e2e8f0" />
              <line x1="68" y1="36" x2="68" y2="48" stroke="#06b6d4" strokeWidth="2" />
            </g>
          </svg>
        </div>

        <div>
          <h1 className="bg-gradient-to-r from-slate-900 via-sky-700 to-cyan-600 bg-clip-text text-3xl font-black tracking-tight text-transparent sm:text-4xl">
            KART ARENA
          </h1>
          <p className="mt-1.5 text-xs font-bold tracking-wide text-slate-600">
            {statusText}
          </p>
        </div>

        {/* Smooth Glowing Progress Bar */}
        <div className="flex w-full flex-col gap-1.5">
          <div className="h-3 w-full overflow-hidden rounded-full border border-slate-900/10 bg-slate-900/10 p-0.5">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-500 via-sky-500 to-amber-400 shadow-[0_0_14px_rgba(6,182,212,0.6)] transition-all duration-200 ease-out"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="flex justify-end font-mono text-[11px] font-black text-slate-500">
            {pct}%
          </div>
        </div>
      </div>

      {/* Bottom Rotating Pro Tip Bar */}
      <div className="flex max-w-md items-center gap-2 rounded-full border border-white/75 bg-white/65 px-4 py-2 text-center text-[11px] font-semibold text-slate-700 shadow-sm backdrop-blur-md">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true">
          <path d="M9 18H15" />
          <path d="M10 22H14" />
          <path d="M12 2A7 7 0 0 0 7 13.9C7.8 14.7 8.5 15.8 8.7 17H15.3C15.5 15.8 16.2 14.7 17 13.9A7 7 0 0 0 12 2Z" />
        </svg>
        <span>{PRO_TIPS[tipIndex]}</span>
      </div>
    </div>
  );
}
