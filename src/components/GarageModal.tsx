import { useState } from 'react';
import {
  BOOST_TRAILS,
  UPGRADE_TRACKS,
  VEHICLES,
  getUpgradeCost,
  type BoostTrailSpec,
  type UpgradeKey,
  type VehicleSpec,
} from '../game/garage';
import {
  DRIVER_TOPPERS,
  PREMIUM_SKINS,
  type KartSkin,
  type PlayerProfile,
  type TopperId,
} from '../game/skins';
import {
  CheckIcon,
  CoinIcon,
  FlameIcon,
  GaugeIcon,
  GemIcon,
  KartMiniIcon,
  LockIcon,
  ShieldIcon,
  StoreIcon,
  TopperIcon,
  WrenchIcon,
} from './Icons';

export type GarageTab = 'vehicles' | 'custom' | 'store';

interface GarageModalProps {
  initialTab: GarageTab;
  profile: PlayerProfile;
  onClose: () => void;
  onPurchaseVehicle: (vehicle: VehicleSpec) => { ok: boolean; message: string };
  onSelectVehicle: (vehicle: VehicleSpec) => void;
  onUpgradeStat: (key: UpgradeKey) => { ok: boolean; message: string };
  onSelectTopper: (topper: TopperId) => void;
  onPurchaseSkin: (skin: KartSkin, currency: 'coins' | 'gems') => { ok: boolean; message: string };
  onSelectSkin: (skin: KartSkin) => void;
  onPurchaseTrail: (trail: BoostTrailSpec, currency: 'coins' | 'gems') => { ok: boolean; message: string };
  onSelectTrail: (trail: BoostTrailSpec) => void;
}

export function GarageModal({
  initialTab,
  profile,
  onClose,
  onPurchaseVehicle,
  onSelectVehicle,
  onUpgradeStat,
  onSelectTopper,
  onPurchaseSkin,
  onSelectSkin,
  onPurchaseTrail,
  onSelectTrail,
}: GarageModalProps) {
  const [tab, setTab] = useState<GarageTab>(initialTab);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const showFeedback = (ok: boolean, text: string) => {
    setFeedback({ ok, text });
  };

  const renderUpgradeIcon = (key: UpgradeKey) => {
    if (key === 'speed') return <GaugeIcon className="h-4 w-4 text-cyan-300" />;
    if (key === 'boost') return <FlameIcon className="h-4 w-4 text-amber-300" />;
    return <ShieldIcon className="h-4 w-4 text-emerald-300" />;
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 p-[clamp(0.5rem,2vw,1.25rem)] backdrop-blur-sm"
      style={{
        paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
      }}
      onClick={onClose}
    >
      <div
        className="flex w-[min(94vw,42rem)] max-w-[94vw] max-h-[78dvh] flex-col overflow-y-auto overscroll-contain touch-pan-y rounded-2xl border border-white/20 bg-slate-950/95 text-white shadow-[0_24px_64px_rgba(2,6,23,0.9)] backdrop-blur-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-900/80 px-[clamp(0.75rem,2vw,1.25rem)] py-[clamp(0.6rem,1.4dvh,0.85rem)]">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-cyan-400/40 bg-cyan-500/15 text-cyan-300">
              {tab === 'vehicles' ? (
                <KartMiniIcon className="h-4 w-4" />
              ) : tab === 'custom' ? (
                <WrenchIcon className="h-4 w-4" />
              ) : (
                <StoreIcon className="h-4 w-4" />
              )}
            </div>
            <div>
              <h2 className="text-[var(--fs-sm)] font-black tracking-wider uppercase">
                ARMORY &amp; GARAGE
              </h2>
              <p className="text-[10px] font-semibold tracking-wide text-slate-400 uppercase">
                {tab === 'vehicles'
                  ? 'Chassis & Handling Specs'
                  : tab === 'custom'
                    ? 'Balanced Performance Tuning'
                    : 'Metallic Finishes & Boost Trails'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2 py-1 text-[var(--fs-2xs)] font-black text-amber-200">
              <CoinIcon className="h-3.5 w-3.5" />
              <span className="font-mono">{profile.coins.toLocaleString()}</span>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-fuchsia-400/35 bg-fuchsia-500/15 px-2 py-1 text-[var(--fs-2xs)] font-black text-fuchsia-200">
              <GemIcon className="h-3.5 w-3.5" />
              <span className="font-mono">{profile.gems.toLocaleString()}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="touch-target-min cursor-pointer rounded-lg border border-white/15 bg-white/8 px-2.5 py-1 text-[var(--fs-2xs)] font-black tracking-wider text-slate-200 uppercase transition hover:bg-white/15"
            >
              Close
            </button>
          </div>
        </div>

        {/* Esports Sub-Navigation */}
        <div className="grid grid-cols-3 gap-1.5 border-b border-white/10 bg-slate-900/50 px-[clamp(0.75rem,2vw,1.25rem)] py-2">
          <button
            type="button"
            onClick={() => {
              setTab('vehicles');
              setFeedback(null);
            }}
            className={
              tab === 'vehicles'
                ? 'touch-target-min flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-cyan-300/70 bg-cyan-400/20 py-1.5 text-[var(--fs-2xs)] font-black tracking-wider text-cyan-100 uppercase'
                : 'touch-target-min flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 py-1.5 text-[var(--fs-2xs)] font-bold tracking-wider text-slate-300 uppercase transition hover:bg-white/10'
            }
          >
            <KartMiniIcon className="h-3.5 w-3.5" />
            <span>Vehicles</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('custom');
              setFeedback(null);
            }}
            className={
              tab === 'custom'
                ? 'touch-target-min flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-cyan-300/70 bg-cyan-400/20 py-1.5 text-[var(--fs-2xs)] font-black tracking-wider text-cyan-100 uppercase'
                : 'touch-target-min flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 py-1.5 text-[var(--fs-2xs)] font-bold tracking-wider text-slate-300 uppercase transition hover:bg-white/10'
            }
          >
            <WrenchIcon className="h-3.5 w-3.5" />
            <span>Custom</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('store');
              setFeedback(null);
            }}
            className={
              tab === 'store'
                ? 'touch-target-min flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-cyan-300/70 bg-cyan-400/20 py-1.5 text-[var(--fs-2xs)] font-black tracking-wider text-cyan-100 uppercase'
                : 'touch-target-min flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 py-1.5 text-[var(--fs-2xs)] font-bold tracking-wider text-slate-300 uppercase transition hover:bg-white/10'
            }
          >
            <StoreIcon className="h-3.5 w-3.5" />
            <span>Store</span>
          </button>
        </div>

        {/* Status Feedback Banner */}
        {feedback && (
          <div
            className={
              feedback.ok
                ? 'border-b border-emerald-400/25 bg-emerald-500/15 px-[clamp(0.75rem,2vw,1.25rem)] py-1.5 text-[var(--fs-2xs)] font-bold tracking-wide text-emerald-200 uppercase'
                : 'border-b border-rose-400/25 bg-rose-500/15 px-[clamp(0.75rem,2vw,1.25rem)] py-1.5 text-[var(--fs-2xs)] font-bold tracking-wide text-rose-200 uppercase'
            }
          >
            {feedback.text}
          </div>
        )}

        {/* Scrollable Content */}
        <div
          className="max-h-[58dvh] overflow-y-auto overscroll-contain touch-pan-y p-[clamp(0.75rem,2vw,1.25rem)]"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {tab === 'vehicles' && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {VEHICLES.map((v) => {
                const unlocked = profile.unlockedVehicles.includes(v.id);
                const equipped = profile.selectedVehicleId === v.id;

                return (
                  <div
                    key={v.id}
                    className={
                      equipped
                        ? 'flex flex-col justify-between gap-2.5 rounded-xl border border-cyan-400/70 bg-cyan-500/10 p-3'
                        : 'flex flex-col justify-between gap-2.5 rounded-xl border border-white/12 bg-slate-900/70 p-3'
                    }
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="inline-block rounded border border-white/15 bg-white/8 px-1.5 py-0.5 text-[9px] font-black tracking-widest text-cyan-200 uppercase">
                          {v.accentTag}
                        </span>
                        <h3 className="mt-1 text-[var(--fs-sm)] font-black tracking-wide uppercase">
                          {v.name}
                        </h3>
                        <p className="text-[var(--fs-2xs)] text-slate-400">{v.subtitle}</p>
                      </div>
                      <KartMiniIcon className="h-5 w-5 shrink-0 text-slate-300" />
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 text-[10px] font-bold">
                      <div className="rounded-lg border border-white/10 bg-slate-950/70 px-2 py-1 text-center">
                        <div className="text-slate-400">SPD</div>
                        <div className="font-mono text-cyan-200">+{v.speedBonusPct}%</div>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-slate-950/70 px-2 py-1 text-center">
                        <div className="text-slate-400">BOOST</div>
                        <div className="font-mono text-amber-200">+{v.boostBonusPct}%</div>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-slate-950/70 px-2 py-1 text-center">
                        <div className="text-slate-400">HULL</div>
                        <div className="font-mono text-emerald-200">+{v.hullBonus} HP</div>
                      </div>
                    </div>

                    {equipped ? (
                      <div className="flex items-center justify-center gap-1.5 rounded-lg border border-cyan-300/60 bg-cyan-400/20 py-2 text-[var(--fs-2xs)] font-black tracking-wider text-cyan-100 uppercase">
                        <CheckIcon className="h-3.5 w-3.5" />
                        <span>Equipped</span>
                      </div>
                    ) : unlocked ? (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectVehicle(v);
                          showFeedback(true, `${v.name} equipped`);
                        }}
                        className="touch-target-min cursor-pointer rounded-lg border border-white/25 bg-white/10 py-2 text-[var(--fs-2xs)] font-black tracking-wider text-white uppercase transition hover:bg-white/20"
                      >
                        Equip Chassis
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          const res = onPurchaseVehicle(v);
                          showFeedback(res.ok, res.message);
                        }}
                        className="touch-target-min flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-amber-300/50 bg-amber-500/15 py-2 text-[var(--fs-2xs)] font-black tracking-wider text-amber-200 uppercase transition hover:brightness-110"
                      >
                        <LockIcon className="h-3.5 w-3.5" />
                        <span>{v.freeMilestoneLabel}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'custom' && (
            <div className="flex flex-col gap-3">
              {/* Balanced L1-L5 Stat Upgrades */}
              <div className="flex flex-col gap-2">
                {UPGRADE_TRACKS.map((track) => {
                  const level = profile.upgrades[track.key] ?? 1;
                  const nextCost = getUpgradeCost(track, level);
                  const isMax = nextCost === null;
                  const canAfford = nextCost !== null && profile.coins >= nextCost;

                  return (
                    <div
                      key={track.key}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/12 bg-slate-900/75 p-3"
                    >
                      <div className="min-w-[11rem] flex-1">
                        <div className="flex items-center gap-2">
                          {renderUpgradeIcon(track.key)}
                          <span className="text-[var(--fs-xs)] font-black tracking-wide uppercase">
                            {track.name}
                          </span>
                          <span className="rounded border border-cyan-400/35 bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-200">
                            LV {level}/{track.maxLevel}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {track.description} ({track.perLevelLabel})
                        </p>

                        {/* 5-segment progress bar */}
                        <div className="mt-2 grid grid-cols-5 gap-1">
                          {Array.from({ length: track.maxLevel }, (_, idx) => {
                            const active = idx < level;
                            return (
                              <div
                                key={idx}
                                className={
                                  active
                                    ? 'h-1.5 rounded-sm bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.6)]'
                                    : 'h-1.5 rounded-sm bg-white/12'
                                }
                              />
                            );
                          })}
                        </div>
                      </div>

                      {isMax ? (
                        <div className="flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-[var(--fs-2xs)] font-black tracking-wider text-emerald-200 uppercase">
                          <CheckIcon className="h-3.5 w-3.5" />
                          <span>Maxed</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            const res = onUpgradeStat(track.key);
                            showFeedback(res.ok, res.message);
                          }}
                          className={
                            canAfford
                              ? 'touch-target-min flex cursor-pointer items-center gap-1.5 rounded-lg border border-amber-300/70 bg-amber-500/25 px-3 py-2 text-[var(--fs-2xs)] font-black tracking-wider text-amber-100 uppercase transition hover:brightness-110'
                              : 'touch-target-min flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-[var(--fs-2xs)] font-black tracking-wider text-rose-200 uppercase'
                          }
                        >
                          <CoinIcon className="h-3.5 w-3.5" />
                          <span>{canAfford ? `Upgrade • ${nextCost}` : `Need ${nextCost}`}</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Driver Toppers */}
              <div className="rounded-xl border border-white/12 bg-slate-900/75 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[var(--fs-2xs)] font-black tracking-wider text-slate-300 uppercase">
                    Driver Helmet Accessory
                  </span>
                  <span className="text-[10px] font-bold text-cyan-300 uppercase">Included</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {DRIVER_TOPPERS.map((topper) => {
                    const active = profile.selectedTopperId === topper.id;
                    return (
                      <button
                        key={topper.id}
                        type="button"
                        onClick={() => {
                          onSelectTopper(topper.id);
                          showFeedback(true, `Topper set to ${topper.name}`);
                        }}
                        className={
                          active
                            ? 'touch-target-min flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-cyan-300 bg-cyan-400/25 px-2 py-2 text-[var(--fs-2xs)] font-black text-cyan-100 uppercase'
                            : 'touch-target-min flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2 py-2 text-[var(--fs-2xs)] font-bold text-slate-300 uppercase transition hover:bg-white/12'
                        }
                      >
                        <TopperIcon id={topper.id} className="h-3.5 w-3.5" />
                        <span>{topper.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'store' && (
            <div className="flex flex-col gap-4">
              {/* Boost Trails */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-[var(--fs-2xs)] font-black tracking-widest text-cyan-200 uppercase">
                    Boost Trails
                  </h3>
                  <span className="text-[10px] font-semibold text-slate-400 uppercase">
                    Active on Pads &amp; Drift Boost
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {BOOST_TRAILS.map((trail) => {
                    const unlocked = profile.unlockedTrails.includes(trail.id);
                    const equipped = profile.selectedTrailId === trail.id;
                    const canCoins = profile.coins >= trail.costCoins;
                    const canGems = trail.costGems ? profile.gems >= trail.costGems : false;

                    return (
                      <div
                        key={trail.id}
                        className={
                          equipped
                            ? 'flex flex-col gap-2 rounded-xl border border-cyan-400/70 bg-cyan-500/10 p-3'
                            : 'flex flex-col gap-2 rounded-xl border border-white/12 bg-slate-900/70 p-3'
                        }
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="text-[var(--fs-xs)] font-black uppercase">{trail.name}</div>
                            <div className="text-[10px] text-slate-400">{trail.subtitle}</div>
                          </div>
                          <FlameIcon className="h-4 w-4 text-slate-300" />
                        </div>
                        <div
                          className="h-2 w-full rounded-full border border-white/20"
                          style={{ background: trail.cssPreview }}
                        />
                        {equipped ? (
                          <div className="flex items-center justify-center gap-1 rounded-lg border border-cyan-300/60 bg-cyan-400/20 py-1.5 text-[var(--fs-2xs)] font-black text-cyan-100 uppercase">
                            <CheckIcon className="h-3.5 w-3.5" />
                            <span>Equipped</span>
                          </div>
                        ) : unlocked ? (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectTrail(trail);
                              showFeedback(true, `${trail.name} trail equipped`);
                            }}
                            className="touch-target-min cursor-pointer rounded-lg border border-white/25 bg-white/10 py-1.5 text-[var(--fs-2xs)] font-black text-white uppercase transition hover:bg-white/20"
                          >
                            Equip Trail
                          </button>
                        ) : (
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const res = onPurchaseTrail(trail, 'coins');
                                showFeedback(res.ok, res.message);
                              }}
                              className={
                                canCoins
                                  ? 'touch-target-min flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-amber-300/70 bg-amber-500/25 py-1.5 text-[var(--fs-2xs)] font-black text-amber-100 uppercase hover:brightness-110'
                                  : 'touch-target-min flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/15 py-1.5 text-[var(--fs-2xs)] font-black text-rose-200 uppercase'
                              }
                            >
                              <CoinIcon className="h-3 w-3" />
                              <span>{trail.costCoins}</span>
                            </button>
                            {trail.costGems && (
                              <button
                                type="button"
                                onClick={() => {
                                  const res = onPurchaseTrail(trail, 'gems');
                                  showFeedback(res.ok, res.message);
                                }}
                                className={
                                  canGems
                                    ? 'touch-target-min flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-fuchsia-300/70 bg-fuchsia-500/25 px-3 py-1.5 text-[var(--fs-2xs)] font-black text-fuchsia-100 uppercase hover:brightness-110'
                                    : 'touch-target-min flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-[var(--fs-2xs)] font-bold text-slate-400 uppercase'
                                }
                              >
                                <GemIcon className="h-3 w-3" />
                                <span>{trail.costGems}</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Premium Paint Finishes */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-[var(--fs-2xs)] font-black tracking-widest text-cyan-200 uppercase">
                    Premium Metallic Finishes
                  </h3>
                  <span className="text-[10px] font-semibold text-slate-400 uppercase">
                    Pro Esports Liveries
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {PREMIUM_SKINS.map((skin) => {
                    const unlocked = profile.unlockedSkins.includes(skin.id);
                    const equipped = profile.selectedSkinId === skin.id;
                    const costCoins = skin.costCoins ?? 300;
                    const canCoins = profile.coins >= costCoins;
                    const canGems = skin.costGems ? profile.gems >= skin.costGems : false;

                    return (
                      <div
                        key={skin.id}
                        className={
                          equipped
                            ? 'flex flex-col gap-2 rounded-xl border border-cyan-400/70 bg-cyan-500/10 p-3'
                            : 'flex flex-col gap-2 rounded-xl border border-white/12 bg-slate-900/70 p-3'
                        }
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="text-[9px] font-black tracking-widest text-slate-400 uppercase">
                              {skin.finishLabel ?? 'METALLIC'}
                            </span>
                            <div className="text-[var(--fs-xs)] font-black uppercase">{skin.name}</div>
                          </div>
                          <div
                            className="relative h-7 w-10 overflow-hidden rounded-lg border border-white/30"
                            style={{ backgroundColor: skin.cssBody }}
                          >
                            <span
                              className="absolute right-0 bottom-0 left-0 h-2"
                              style={{ backgroundColor: skin.cssAccent }}
                            />
                          </div>
                        </div>

                        {equipped ? (
                          <div className="flex items-center justify-center gap-1 rounded-lg border border-cyan-300/60 bg-cyan-400/20 py-1.5 text-[var(--fs-2xs)] font-black text-cyan-100 uppercase">
                            <CheckIcon className="h-3.5 w-3.5" />
                            <span>Equipped</span>
                          </div>
                        ) : unlocked ? (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectSkin(skin);
                              showFeedback(true, `${skin.name} finish equipped`);
                            }}
                            className="touch-target-min cursor-pointer rounded-lg border border-white/25 bg-white/10 py-1.5 text-[var(--fs-2xs)] font-black text-white uppercase transition hover:bg-white/20"
                          >
                            Equip Finish
                          </button>
                        ) : (
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const res = onPurchaseSkin(skin, 'coins');
                                showFeedback(res.ok, res.message);
                              }}
                              className={
                                canCoins
                                  ? 'touch-target-min flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-amber-300/70 bg-amber-500/25 py-1.5 text-[var(--fs-2xs)] font-black text-amber-100 uppercase hover:brightness-110'
                                  : 'touch-target-min flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/15 py-1.5 text-[var(--fs-2xs)] font-black text-rose-200 uppercase'
                              }
                            >
                              <CoinIcon className="h-3 w-3" />
                              <span>{costCoins}</span>
                            </button>
                            {skin.costGems && (
                              <button
                                type="button"
                                onClick={() => {
                                  const res = onPurchaseSkin(skin, 'gems');
                                  showFeedback(res.ok, res.message);
                                }}
                                className={
                                  canGems
                                    ? 'touch-target-min flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-fuchsia-300/70 bg-fuchsia-500/25 px-3 py-1.5 text-[var(--fs-2xs)] font-black text-fuchsia-100 uppercase hover:brightness-110'
                                    : 'touch-target-min flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-[var(--fs-2xs)] font-bold text-slate-400 uppercase'
                                }
                              >
                                <GemIcon className="h-3 w-3" />
                                <span>{skin.costGems}</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
