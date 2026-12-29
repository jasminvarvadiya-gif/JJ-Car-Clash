import { useState } from 'react';

interface ProfileAvatarProps {
  name: string;
  sizeClass?: string;
  roundedClass?: string;
  className?: string;
  alt?: string;
}

/**
 * Resilient avatar/logo badge using BASE_URL-aware `/logo.jpg`.
 * Eliminates white-box flashes and falls back cleanly to a crisp monogram
 * if the image fails to load on slow networks or subpath deployments.
 */
export function ProfileAvatar({
  name,
  sizeClass = 'h-8 w-8',
  roundedClass = 'rounded-xl',
  className = '',
  alt = 'Kart Legends',
}: ProfileAvatarProps) {
  const [failed, setFailed] = useState(false);
  const src = `${import.meta.env.BASE_URL}logo.jpg`;
  const initial = (name.trim().charAt(0) || 'K').toUpperCase();

  if (failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex shrink-0 items-center justify-center border border-amber-300/45 bg-gradient-to-br from-slate-800 to-slate-950 font-black tracking-tight text-amber-200 shadow-md ${sizeClass} ${roundedClass} ${className}`}
      >
        <span className="text-[clamp(0.7rem,1.8vmin,1.1rem)] leading-none">{initial}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      className={`shrink-0 border border-amber-300/35 bg-slate-900/90 object-cover shadow-md ${sizeClass} ${roundedClass} ${className}`}
    />
  );
}
