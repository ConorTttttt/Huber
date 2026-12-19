import { useState } from 'react';
import { User } from 'lucide-react';

interface PeerAvatarProps {
  src: string;
  name: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function PeerAvatar({ src, name, size = 'md', className = '' }: PeerAvatarProps) {
  const [failed, setFailed] = useState(false);

  const dims =
    size === 'sm'
      ? 'h-9 w-9 text-xs'
      : size === 'lg'
      ? 'h-14 w-14 text-base'
      : 'h-11 w-11 text-sm';

  const initials = name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  if (failed || !src) {
    return (
      <div
        aria-label={name}
        className={`flex shrink-0 items-center justify-center rounded-full bg-slate-200 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200 ${dims} ${className}`}
      >
        {initials || <User className="h-4 w-4" />}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/10 ${dims} ${className}`}
    />
  );
}
