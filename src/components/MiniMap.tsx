import { useEffect, useRef } from 'react';
import type { ArenaHill, GrassPatch, PondConfig } from '../game/environment';

export interface MiniMapState {
  hills: ArenaHill[];
  pond: PondConfig;
  grassPatches: GrassPatch[];
  boostPads?: Array<{ x: number; z: number; heading: number }>;
  boxes: Array<{ x: number; z: number; active: boolean }>;
  healthBoxes: Array<{ x: number; z: number; active: boolean }>;
  karts: Array<{
    x: number;
    z: number;
    heading: number;
    isPlayer: boolean;
    alive: boolean;
    isHidden: boolean;
  }>;
  crown?: {
    x: number;
    z: number;
    holderId: string | null;
    isPlayerHolding?: boolean;
  };
  safeZone?: {
    radius: number;
    active: boolean;
  };
}

interface MiniMapProps {
  getState: () => MiniMapState | null;
  size?: number;
}

const RADAR_RANGE = 108; // world units from player shown on radar (scaled for 240x240 arena)

export function MiniMap({ getState, size = 112 }: MiniMapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const cx = size / 2;
    const cy = size / 2;
    const radius = size / 2 - 2;
    const scale = radius / RADAR_RANGE;

    let rafId = 0;
    let lastDrawMs = 0;

    const draw = (nowMs: number) => {
      rafId = requestAnimationFrame(draw);
      // Throttle 2D radar redraw to ~20 Hz to keep GPU/CPU locked onto 3D rendering
      if (nowMs - lastDrawMs < 50) return;
      lastDrawMs = nowMs;
      const state = getState();

      ctx.clearRect(0, 0, size, size);

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();

      // Dark tactical carbon-slate radar backdrop
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
      grad.addColorStop(0, 'rgba(18, 20, 24, 0.82)');
      grad.addColorStop(1, 'rgba(7, 9, 12, 0.94)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Crisp tactical concentric range rings
      ctx.strokeStyle = 'rgba(226, 200, 148, 0.16)';
      ctx.lineWidth = 0.9;
      for (const frac of [0.33, 0.66, 0.96]) {
        ctx.beginPath();
        ctx.arc(cx, cy, radius * frac, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Crosshair bearing lines
      ctx.strokeStyle = 'rgba(226, 200, 148, 0.14)';
      ctx.beginPath();
      ctx.moveTo(cx, cy - radius);
      ctx.lineTo(cx, cy + radius);
      ctx.moveTo(cx - radius, cy);
      ctx.lineTo(cx + radius, cy);
      ctx.stroke();

      if (state) {
        const player = state.karts.find((k) => k.isPlayer && k.alive);
        const px = player?.x ?? 0;
        const pz = player?.z ?? 0;
        const pHeading = player?.heading ?? 0;

        // Rotate radar relative to player's forward direction so UP = straight ahead
        const cosH = Math.cos(pHeading);
        const sinH = Math.sin(pHeading);
        const toRadar = (wx: number, wz: number) => {
          const dx = wx - px;
          const dz = wz - pz;
          // Project onto player's right (x) and forward (-y on canvas)
          const right = dx * cosH - dz * sinH;
          const fwd = dx * sinH + dz * cosH;
          return {
            rx: cx + right * scale,
            ry: cy - fwd * scale,
          };
        };

        // Subtle stealth grass zones (dark translucent green circles)
        ctx.fillStyle = 'rgba(52, 211, 153, 0.14)';
        for (const patch of state.grassPatches) {
          const pt = toRadar(patch.x, patch.z);
          ctx.beginPath();
          ctx.arc(pt.rx, pt.ry, patch.radius * scale, 0, Math.PI * 2);
          ctx.fill();
        }

        // Shallow pond indicator
        const pondPt = toRadar(state.pond.x, state.pond.z);
        ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
        ctx.beginPath();
        ctx.arc(pondPt.rx, pondPt.ry, state.pond.radius * scale, 0, Math.PI * 2);
        ctx.fill();

        // Active Health Boxes & Weapon Boxes (green dots = safe pickups)
        ctx.fillStyle = '#4ade80';
        for (const hb of state.healthBoxes) {
          if (!hb.active) continue;
          const pt = toRadar(hb.x, hb.z);
          ctx.beginPath();
          ctx.arc(pt.rx, pt.ry, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#86efac';
        for (const box of state.boxes) {
          if (!box.active) continue;
          const pt = toRadar(box.x, box.z);
          ctx.beginPath();
          ctx.arc(pt.rx, pt.ry, 2.0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Enemy karts (red dots — hidden when concealed in tall stealth grass, EXCEPT crown holder!)
        for (const k of state.karts) {
          if (k.isPlayer || !k.alive || k.isHidden) continue;
          const pt = toRadar(k.x, k.z);
          // Clamp distant enemies softly to radar rim
          const dist = Math.hypot(pt.rx - cx, pt.ry - cy);
          const clampedX = dist > radius - 4 ? cx + ((pt.rx - cx) / dist) * (radius - 4) : pt.rx;
          const clampedY = dist > radius - 4 ? cy + ((pt.ry - cy) / dist) * (radius - 4) : pt.ry;
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(clampedX, clampedY, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.75)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }

        // Crown Rush / Golden Crown marker (always visible, pulsing halo, clamped to rim)
        if (state.crown) {
          const cpt = toRadar(state.crown.x, state.crown.z);
          const dist = Math.hypot(cpt.rx - cx, cpt.ry - cy);
          const gx = dist > radius - 7 ? cx + ((cpt.rx - cx) / dist) * (radius - 7) : cpt.rx;
          const gy = dist > radius - 7 ? cy + ((cpt.ry - cy) / dist) * (radius - 7) : cpt.ry;
          const pulse = 0.55 + Math.sin(nowMs * 0.009) * 0.35;

          ctx.fillStyle = `rgba(250, 204, 21, ${0.28 * pulse})`;
          ctx.beginPath();
          ctx.arc(gx, gy, 8 + pulse * 3, 0, Math.PI * 2);
          ctx.fill();

          // Crisp 3-point geometric crown icon
          ctx.fillStyle = '#facc15';
          ctx.strokeStyle = '#422006';
          ctx.lineWidth = 1.0;
          ctx.beginPath();
          ctx.moveTo(gx - 4.6, gy + 3.0);
          ctx.lineTo(gx - 5.2, gy - 2.6);
          ctx.lineTo(gx - 1.8, gy + 0.2);
          ctx.lineTo(gx, gy - 4.2);
          ctx.lineTo(gx + 1.8, gy + 0.2);
          ctx.lineTo(gx + 5.2, gy - 2.6);
          ctx.lineTo(gx + 4.6, gy + 3.0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        // Shrinking danger zone ring (crimson outline + faint outside tint)
        if (state.safeZone?.active) {
          const centerPt = toRadar(0, 0);
          const zr = state.safeZone.radius * scale;
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, size, size);
          ctx.arc(centerPt.rx, centerPt.ry, Math.max(0.5, zr), 0, Math.PI * 2, true);
          ctx.fillStyle = 'rgba(225, 29, 72, 0.22)';
          ctx.fill('evenodd');
          ctx.beginPath();
          ctx.arc(centerPt.rx, centerPt.ry, Math.max(0.5, zr), 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(251, 113, 133, 0.92)';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.restore();
        }

        // Center directional player chevron
        ctx.fillStyle = '#f5c84c';
        ctx.beginPath();
        ctx.moveTo(cx, cy - 5.2);
        ctx.lineTo(cx + 3.6, cy + 3.6);
        ctx.lineTo(cx, cy + 1.8);
        ctx.lineTo(cx - 3.6, cy + 3.6);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 1.0;
        ctx.stroke();
      }

      ctx.restore();

      // Brushed titanium + warm amber outer bezel ring
      ctx.strokeStyle = 'rgba(212, 168, 86, 0.55)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      // Cardinal compass tick marks
      ctx.strokeStyle = 'rgba(255, 244, 214, 0.5)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 4; i++) {
        const ang = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * (radius - 5), cy + Math.sin(ang) * (radius - 5));
        ctx.lineTo(cx + Math.cos(ang) * (radius - 1), cy + Math.sin(ang) * (radius - 1));
        ctx.stroke();
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [getState, size]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size }}
      className="rounded-full shadow-[0_8px_28px_rgba(2,6,23,0.6)] backdrop-blur-md"
    />
  );
}
