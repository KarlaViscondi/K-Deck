import { useId } from 'react';

export function KDeckLogo({ size = 36 }: { size?: number }) {
  const uid = useId();
  const bgId = `k-bg-${uid}`;
  const glowId = `k-glow-${uid}`;
  const barId = `k-bar-${uid}`;
  const chevronId = `k-chevron-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      aria-hidden="true"
      style={{ flexShrink: 0, display: 'block' }}
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1e1338" />
          <stop offset="55%" stopColor="#111019" />
          <stop offset="100%" stopColor="#09090b" />
        </linearGradient>
        <radialGradient id={glowId} cx="50%" cy="45%" r="52%">
          <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={barId} x1="152" y1="132" x2="206" y2="380" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f5f3ff" />
          <stop offset="100%" stopColor="#c4b5fd" />
        </linearGradient>
        <linearGradient
          id={chevronId}
          x1="234"
          y1="136"
          x2="362"
          y2="376"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#a78bfa" />
          <stop offset="50%" stopColor="#8b5cf6" />
          <stop offset="100%" stopColor="#6d28d9" />
        </linearGradient>
      </defs>
      <rect x="8" y="8" width="496" height="496" rx="132" fill={`url(#${bgId})`} />
      <rect x="8" y="8" width="496" height="496" rx="132" fill={`url(#${glowId})`} />
      <rect
        x="14"
        y="14"
        width="484"
        height="484"
        rx="126"
        stroke="#a78bfa"
        strokeOpacity="0.35"
        strokeWidth="10"
      />
      <rect x="152" y="132" width="54" height="248" rx="27" fill={`url(#${barId})`} />
      <path
        d="M342 138C353 138 362 147 362 158V182C362 190 358 198 352 203L286 256L352 309C358 314 362 322 362 330V354C362 365 353 374 342 374C335 374 329 371 324 367L234 256L324 145C329 141 335 138 342 138Z"
        fill={`url(#${chevronId})`}
      />
    </svg>
  );
}
