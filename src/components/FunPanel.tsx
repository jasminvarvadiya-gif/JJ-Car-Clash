import { useState } from 'react';
import { getProgress, MISSIONS } from '../game/missions';
import { CheckIcon } from './Icons';

const SEEN = 'jj_kart_tutorial_seen';
const STEPS = [
  'Left Joystick (or WASD / Arrows) to steer and drive.',
  'Right Fire button (or Left-Click / F / Space) to shoot.',
  'Collect glowing elemental crates for Fire, Water, Thunder, Ice & Mega shots.',
];

function firstVisit() {
  try {
    return !localStorage.getItem(SEEN);
  } catch {
    return false;
  }
}

export function FunPanel() {
  const [view, setView] = useState<'tutorial' | 'missions' | null>(() => (firstVisit() ? 'tutorial' : null));
  const close = () => {
    try {
      localStorage.setItem(SEEN, '1');
    } catch {
      /* ignore */
    }
    setView(null);
  };
  const progress = getProgress();

  return (
    <>
      <div
        className="fixed top-[clamp(2.85rem,6.5dvh,3.6rem)] right-[clamp(0.6rem,1.4vw,1.25rem)] z-30 flex items-center gap-1.5"
        style={{ paddingRight: 'env(safe-area-inset-right)' }}
      >
        <button
          type="button"
          onClick={() => setView('missions')}
          aria-label="Missions"
          title="Daily Missions"
          className="touch-target-min flex h-7 cursor-pointer items-center gap-1 rounded-full border border-white/25 bg-slate-900/80 px-2.5 text-[10px] font-black tracking-wider text-amber-200 uppercase shadow-lg backdrop-blur-md transition hover:border-amber-300/60 hover:bg-slate-800/90 sm:h-8"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 text-amber-300" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <circle cx="12" cy="12" r="5" />
            <circle cx="12" cy="12" r="1.5" fill="currentColor" />
          </svg>
          <span className="hidden sm:inline">Missions</span>
        </button>
        <button
          type="button"
          onClick={() => setView('tutorial')}
          aria-label="Help"
          title="Controls & Help"
          className="touch-target-min flex h-7 cursor-pointer items-center gap-1 rounded-full border border-white/25 bg-slate-900/80 px-2.5 text-[10px] font-black tracking-wider text-cyan-200 uppercase shadow-lg backdrop-blur-md transition hover:border-cyan-300/60 hover:bg-slate-800/90 sm:h-8"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M9.5 9.5a2.5 2.5 0 0 1 4.9.8c0 1.7-2.4 2.2-2.4 3.7" />
            <circle cx="12" cy="17" r="0.7" fill="currentColor" />
          </svg>
          <span className="hidden sm:inline">Help</span>
        </button>
      </div>

      {view && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          onClick={close}
        >
          <div
            className="w-[min(94vw,24rem)] max-h-[78dvh] overflow-y-auto rounded-2xl border border-white/20 bg-slate-950/95 p-5 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-black tracking-wider text-cyan-200 uppercase">
                {view === 'tutorial' ? 'Quick Controls' : 'Daily Missions'}
              </h2>
              <button
                type="button"
                onClick={close}
                className="cursor-pointer rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[10px] font-bold text-white/80 uppercase hover:bg-white/20"
              >
                Close
              </button>
            </div>
            <ul className="space-y-2 text-xs text-slate-200">
              {view === 'tutorial'
                ? STEPS.map((s) => (
                    <li key={s} className="rounded-lg border border-white/10 bg-slate-900/70 px-3 py-2">
                      {s}
                    </li>
                  ))
                : MISSIONS.map((m) => {
                    const done = progress[m.id] >= m.goal;
                    return (
                      <li
                        key={m.id}
                        className={
                          done
                            ? 'flex items-center justify-between gap-3 rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-2'
                            : 'flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-slate-900/70 px-3 py-2'
                        }
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={
                              done
                                ? 'flex h-4 w-4 items-center justify-center rounded border border-emerald-300 bg-emerald-400/25 text-emerald-200'
                                : 'h-4 w-4 rounded border border-white/25'
                            }
                          >
                            {done && <CheckIcon className="h-3 w-3" />}
                          </span>
                          <span>
                            {m.label}{' '}
                            <span className="font-mono text-amber-300">(+{m.reward})</span>
                          </span>
                        </div>
                        <span className="font-mono text-[11px] font-bold text-cyan-200">
                          {Math.min(progress[m.id], m.goal)}/{m.goal}
                        </span>
                      </li>
                    );
                  })}
            </ul>
            <button
              type="button"
              className="mt-4 w-full cursor-pointer rounded-xl bg-cyan-400 py-2 text-xs font-black tracking-widest text-slate-950 uppercase transition hover:brightness-110"
              onClick={close}
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
}
