import { useId } from 'react';
import { MARK } from '../brand';

/** The logo mark: gradient tile with the white canopy-"T" glyph. */
export function BrandMark({ size = 36, className }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 40 40" aria-hidden>
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={MARK.gradient[0]} />
          <stop offset="1" stopColor={MARK.gradient[1]} />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx={MARK.tileRadius} fill={`url(#${id}-g)`} />
      <path d="M0.5 12A11.5 11.5 0 0 1 12 0.5H28A11.5 11.5 0 0 1 39.5 12" fill="none" stroke="rgba(255,255,255,0.28)" />
      <g fill="#fff">
        <path d={MARK.roof} />
        <path d={MARK.band} />
        <path d={MARK.pole} />
      </g>
    </svg>
  );
}
