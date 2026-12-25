import type { WeaponType } from '../game/weapons';

interface WeaponIconProps {
  type: WeaponType;
  className?: string;
}

export function WeaponIcon({ type, className = 'h-7 w-7' }: WeaponIconProps) {
  switch (type) {
    case 'missile':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M23 9C19 9 14.5 11.5 11.5 14.5L17.5 20.5C20.5 17.5 23 13 23 9Z" fill="#cbd5e1" stroke="#f8fafc" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M11.5 14.5L7 15.5L10.5 19L11.5 14.5Z" fill="#f97316" />
          <path d="M17.5 20.5L16.5 25L13 21.5L17.5 20.5Z" fill="#f97316" />
          <path d="M9.5 22.5C7 23 5.5 25.5 5 27C6.5 26.5 9 25 9.5 22.5Z" fill="#facc15" />
        </svg>
      );
    case 'fire':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path
            d="M16 4C16 4 9 11 9 18C9 22.5 12.1 26.5 16 26.5C19.9 26.5 23 22.5 23 18C23 14.8 21.3 12 19.5 10C19.2 12.5 17.7 13.8 16.2 13.8C16 10.6 16 4 16 4Z"
            fill="#f97316"
            stroke="#fef08a"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M16 15C16 15 13 18 13 20.8C13 22.5 14.3 24 16 24C17.7 24 19 22.5 19 20.8C19 18 16 15 16 15Z"
            fill="#fef08a"
          />
        </svg>
      );
    case 'water':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path
            d="M16 4C16 4 7.5 14 7.5 20C7.5 24.7 11.3 28 16 28C20.7 28 24.5 24.7 24.5 20C24.5 14 16 4 16 4Z"
            fill="#0ea5e9"
            stroke="#e0f2fe"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path d="M12.5 20C12.5 22 14 23.5 16 23.5" stroke="#e0f2fe" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'thunder':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <circle cx="16" cy="16" r="11.5" stroke="#38bdf8" strokeWidth="1.6" strokeOpacity="0.6" />
          <path
            d="M18.5 5L10 17H15.5L13.5 27L22 15H16.5L18.5 5Z"
            fill="#facc15"
            stroke="#fef9c3"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'ice':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M16 4V28M5.6 10L26.4 22M26.4 10L5.6 22" stroke="#a5f3fc" strokeWidth="2.2" strokeLinecap="round" />
          <polygon points="16,10 21,13 21,19 16,22 11,19 11,13" fill="#22d3ee" stroke="#e0f2fe" strokeWidth="1.5" />
        </svg>
      );
    case 'mega':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <circle cx="16" cy="16" r="11" stroke="#ef4444" strokeWidth="2" strokeDasharray="4 2.5" />
          <path d="M23.5 8.5C18.5 8.5 13 11.5 10 14.5L17.5 22C20.5 19 23.5 13.5 23.5 8.5Z" fill="#ef4444" stroke="#fef08a" strokeWidth="1.6" strokeLinejoin="round" />
          <circle cx="18" cy="14" r="2.2" fill="#fef08a" />
        </svg>
      );
  }
}

export function getWeaponDisplayName(type: WeaponType): string {
  switch (type) {
    case 'missile':
      return 'STANDARD MISSILE';
    case 'fire':
      return 'INFERNO BLAST';
    case 'water':
      return 'HYDRO SURGE';
    case 'thunder':
      return 'STORM ARC';
    case 'ice':
      return 'FROST SHARD';
    case 'mega':
      return 'MEGA MISSILE';
  }
}
