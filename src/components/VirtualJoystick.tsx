import { useRef, useState } from 'react';

interface VirtualJoystickProps {
  onChange: (steerX: number, throttleY: number) => void;
}

const DEADZONE = 0.12;

export function VirtualJoystick({ onChange }: VirtualJoystickProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const updateFromClientPos = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const maxRadius = Math.max(24, rect.width * 0.36);

    const rawDx = clientX - centerX;
    const rawDy = clientY - centerY;
    const dist = Math.hypot(rawDx, rawDy);

    const clampedDist = Math.min(dist, maxRadius);
    const angle = Math.atan2(rawDy, rawDx);
    const clampedX = dist > 0 ? Math.cos(angle) * clampedDist : 0;
    const clampedY = dist > 0 ? Math.sin(angle) * clampedDist : 0;

    setKnobOffset({ x: clampedX, y: clampedY });

    const normX = clampedX / maxRadius;
    const normY = -clampedY / maxRadius; // push up = +1 forward, pull down = -1 brake/reverse

    const applyDeadzone = (val: number): number => {
      const abs = Math.abs(val);
      if (abs <= DEADZONE) return 0;
      const scaled = (abs - DEADZONE) / (1 - DEADZONE);
      return Math.sign(val) * Math.min(1, scaled);
    };

    onChange(applyDeadzone(normX), applyDeadzone(normY));
  };

  const resetStick = (pointerId?: number) => {
    if (
      pointerId !== undefined &&
      activePointerIdRef.current !== null &&
      pointerId !== activePointerIdRef.current
    ) {
      return;
    }
    activePointerIdRef.current = null;
    setIsDragging(false);
    setKnobOffset({ x: 0, y: 0 });
    onChange(0, 0);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== null) return;
    e.preventDefault();
    e.stopPropagation();
    activePointerIdRef.current = e.pointerId;
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    updateFromClientPos(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    updateFromClientPos(e.clientX, e.clientY);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    resetStick(e.pointerId);
  };

  return (
    <div
      ref={baseRef}
      role="application"
      aria-label="Virtual Steering Joystick"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={() => resetStick()}
      onContextMenu={(e) => e.preventDefault()}
      style={{ touchAction: 'none' }}
      className={
        isDragging
          ? 'relative flex h-[clamp(6.2rem,19vmin,8.2rem)] w-[clamp(6.2rem,19vmin,8.2rem)] touch-none items-center justify-center rounded-full border-2 border-cyan-300/80 bg-slate-900/55 shadow-[0_0_24px_rgba(34,211,238,0.35)] backdrop-blur-md'
          : 'relative flex h-[clamp(6.2rem,19vmin,8.2rem)] w-[clamp(6.2rem,19vmin,8.2rem)] touch-none items-center justify-center rounded-full border-2 border-white/35 bg-slate-900/45 shadow-xl backdrop-blur-md transition-colors'
      }
    >
      {/* Subtle geometric crosshair ticks */}
      <svg
        viewBox="0 0 100 100"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
        aria-hidden="true"
      >
        <circle cx="50" cy="50" r="34" fill="none" stroke="white" strokeWidth="1" strokeDasharray="3 4" />
        <path d="M50 8V16M50 84V92M8 50H16M84 50H92" stroke="white" strokeWidth="1.6" strokeLinecap="round" />
      </svg>

      {/* Draggable inner thumb knob */}
      <div
        style={{
          transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
        }}
        className={
          isDragging
            ? 'pointer-events-none h-[clamp(2.5rem,7.8vmin,3.3rem)] w-[clamp(2.5rem,7.8vmin,3.3rem)] rounded-full border-2 border-cyan-200 bg-gradient-to-br from-cyan-300/90 to-sky-500/85 shadow-[0_0_18px_rgba(34,211,238,0.75)]'
            : 'pointer-events-none h-[clamp(2.5rem,7.8vmin,3.3rem)] w-[clamp(2.5rem,7.8vmin,3.3rem)] rounded-full border-2 border-white/75 bg-white/35 shadow-lg transition-transform duration-100 ease-out'
        }
      />
    </div>
  );
}
