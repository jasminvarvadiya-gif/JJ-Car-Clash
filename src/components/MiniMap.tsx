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
}

interface MiniMapProps {
  getState: () => MiniMapState | null;
  size?: number;
}

const RADAR_RANGE = 76; // world units from player shown on radar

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

    const draw = () => {
      rafId = requestAnimationFrame(draw);
      const state = getState();

      ctx.clearRect(0, 0, size, size);

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();

      // Dark translucent radar glass backdrop
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
      grad.addColorStop(0, 'rgba(15, 23, 42, 0.72)');
      grad.addColorStop(1, 'rgba(2, 6, 23, 0.88)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Subtle concentric radar rings
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      for (const frac of [0.33, 0.66, 0.96]) {
        ctx.beginPath();
        ctx.arc(cx, cy, radius * frac, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Crosshair grid lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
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

        // Enemy karts (red dots — hidden when concealed in tall stealth grass!)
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

        // Center white dot (local player)
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx, cy, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      ctx.restore();

      // Crisp glass outer rim
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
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
