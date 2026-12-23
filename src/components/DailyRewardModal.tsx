import {
  DAILY_REWARD_AMOUNTS,
  formatRemainingCooldown,
  type DailyRewardStatus,
} from '../game/dailyRewards';
import { CoinIcon } from './Icons';

interface DailyRewardModalProps {
  status: DailyRewardStatus;
  onClaim: () => void;
  onClose: () => void;
}

export function DailyRewardModal({ status, onClaim, onClose }: DailyRewardModalProps) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-sm sm:p-4">
      <div className="flex w-full max-w-md flex-col gap-3.5 rounded-3xl border border-amber-300/50 bg-slate-900/95 p-5 text-white shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-black tracking-wide text-amber-300 uppercase sm:text-lg">
              7-Day Daily Streak
            </h2>
            <p className="text-[11px] font-medium text-white/65">
              Play every day to unlock bigger coin bonuses!
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-bold text-white/80 transition hover:bg-white/20"
          >
            Close
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {DAILY_REWARD_AMOUNTS.map((amount, idx) => {
            const day = idx + 1;
            const isPast =
              status.claimedToday ? day <= status.currentDay : day < status.currentDay;
            const isActive = !status.claimedToday && day === status.currentDay;
            return (
              <div
                key={day}
                className={
                  day === 7
                    ? `col-span-2 flex flex-col items-center justify-center gap-1 rounded-2xl border p-2.5 ${
                        isActive
                          ? 'border-amber-300 bg-amber-500/25 shadow-[0_0_18px_rgba(251,191,36,0.45)]'
                          : isPast
                            ? 'border-emerald-400/50 bg-emerald-500/15'
                            : 'border-white/15 bg-slate-950/55'
                      }`
                    : `flex flex-col items-center justify-center gap-1 rounded-2xl border p-2.5 ${
                        isActive
                          ? 'border-amber-300 bg-amber-500/25 shadow-[0_0_18px_rgba(251,191,36,0.45)]'
                          : isPast
                            ? 'border-emerald-400/50 bg-emerald-500/15'
                            : 'border-white/15 bg-slate-950/55'
                      }`
                }
              >
                <span className="text-[9px] font-black tracking-wider text-white/70 uppercase">
                  Day {day}
                </span>
                <div className="flex items-center gap-1 font-mono text-xs font-black text-amber-300">
                  <CoinIcon className="h-3.5 w-3.5" />
                  <span>+{amount}</span>
                </div>
                <span className="text-[8px] font-bold uppercase text-emerald-300">
                  {isPast ? 'Claimed' : isActive ? 'Today' : 'Locked'}
                </span>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          disabled={!status.canClaim}
          onClick={onClaim}
          className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-cyan-300 py-3 text-sm font-black tracking-widest text-slate-950 uppercase shadow-xl transition hover:brightness-110 active:scale-[0.98] disabled:cursor-default disabled:opacity-50"
        >
          {status.canClaim
            ? `Claim Day ${status.currentDay} (+${status.rewardCoins} Coins)`
            : `Next Reward in ${formatRemainingCooldown(status.nextClaimInMs)}`}
        </button>
      </div>
    </div>
  );
}
