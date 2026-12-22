import type { WeaponType } from '../game/weapons';

interface WeaponIconProps {
  type: WeaponType;
  className?: string;
}

export function WeaponIcon({ type, className = 'h-7 w-7' }: WeaponIconProps) {
  switch (type) {
    case 'rocket':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M24 8C20 8 15 11 12 14L18 20C21 17 24 12 24 8Z" fill="#fdba74" stroke="#f97316" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M12 14L7 15L11 19L12 14Z" fill="#fb923c" />
          <path d="M18 20L17 25L13 21L18 20Z" fill="#fb923c" />
          <path d="M9 23C6.5 23.5 5 26 5 27C6 27 8.5 25.5 9 23Z" fill="#fef08a" stroke="#f97316" strokeWidth="1.2" />
          <circle cx="18.5" cy="13.5" r="2.2" fill="#0f172a" stroke="#fff" strokeWidth="1.2" />
        </svg>
      );
    case 'homing':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <circle cx="16" cy="16" r="10.5" stroke="#e879f9" strokeWidth="2" strokeDasharray="4 3" />
          <circle cx="16" cy="16" r="5" stroke="#f5d0fe" strokeWidth="2" />
          <circle cx="16" cy="16" r="2.2" fill="#e879f9" />
          <path d="M16 3V7M16 25V29M3 16H7M25 16H29" stroke="#f0abfc" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'mg':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <rect x="4" y="12" width="18" height="7" rx="2" fill="#fde047" stroke="#ca8a04" strokeWidth="1.6" />
          <rect x="20" y="13.5" width="8" height="4" rx="1" fill="#fef9c3" stroke="#ca8a04" strokeWidth="1.4" />
          <path d="M9 19L7.5 26H12L13 19" fill="#f59e0b" stroke="#92400e" strokeWidth="1.4" strokeLinejoin="round" />
          <rect x="7" y="9" width="5" height="3" rx="1" fill="#fbbf24" />
        </svg>
      );
    case 'emp':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <circle cx="16" cy="16" r="12" stroke="#38bdf8" strokeWidth="1.8" strokeOpacity="0.65" />
          <circle cx="16" cy="16" r="8" stroke="#67e8f9" strokeWidth="1.8" strokeOpacity="0.85" />
          <path d="M18 6L10 17H15.5L14 26L22 15H16.5L18 6Z" fill="#e0f2fe" stroke="#06b6d4" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      );
    case 'disc':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <circle cx="16" cy="16" r="11" fill="#f97316" stroke="#fef08a" strokeWidth="2.2" />
          <circle cx="16" cy="16" r="4.5" fill="#431407" stroke="#fde047" strokeWidth="1.6" />
          <path d="M16 5L18.5 9M27 16L23 18.5M16 27L13.5 23M5 16L9 13.5" stroke="#fff7ed" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'spread':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M5 16H14" stroke="#fca5a5" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="24" cy="7" r="2.6" fill="#fef08a" stroke="#ef4444" strokeWidth="1.4" />
          <circle cx="26" cy="16" r="2.8" fill="#fef08a" stroke="#ef4444" strokeWidth="1.4" />
          <circle cx="24" cy="25" r="2.6" fill="#fef08a" stroke="#ef4444" strokeWidth="1.4" />
          <circle cx="19" cy="11" r="2.2" fill="#fb7185" />
          <circle cx="19" cy="21" r="2.2" fill="#fb7185" />
        </svg>
      );
    case 'mine':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <ellipse cx="16" cy="21" rx="11" ry="5.5" fill="#334155" stroke="#94a3b8" strokeWidth="1.8" />
          <ellipse cx="16" cy="18.5" rx="7.5" ry="3.2" fill="#475569" />
          <circle cx="16" cy="14" r="4.2" fill="#ef4444" stroke="#fecaca" strokeWidth="1.5" />
          <circle cx="16" cy="14" r="1.6" fill="#fef08a" />
        </svg>
      );
    case 'shield':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path
            d="M16 4L26 8.5V15.5C26 21.8 21.7 26.8 16 28.5C10.3 26.8 6 21.8 6 15.5V8.5L16 4Z"
            fill="#06b6d4"
            fillOpacity="0.45"
            stroke="#a5f3fc"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M16 9V23M10.5 14.5H21.5" stroke="#ecfeff" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
  }
}

export function getWeaponDisplayName(type: WeaponType): string {
  switch (type) {
    case 'rocket':
      return 'ROCKET LAUNCHER';
    case 'homing':
      return 'HOMING MISSILE';
    case 'mg':
      return 'MACHINE GUN';
    case 'emp':
      return 'EMP PULSE';
    case 'disc':
      return 'ENERGY DISC';
    case 'spread':
      return 'SHOTGUN BURST';
    case 'mine':
      return 'LAND MINE';
    case 'shield':
      return 'ENERGY SHIELD';
  }
}
