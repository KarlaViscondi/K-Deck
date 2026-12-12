import { useId } from 'react';

export function KDeckLogo({ size = 36 }: { size?: number }) {
  const uid = useId();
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
        <linearGradient id={barId} x1="142" y1="128" x2="198" y2="384" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#b49df9" />
          <stop offset="100%" stopColor="#8b5cf6" />
        </linearGradient>
        <linearGradient
          id={chevronId}
          x1="230"
          y1="134"
          x2="362"
          y2="378"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#8b5cf6" />
          <stop offset="100%" stopColor="#6d28d9" />
        </linearGradient>
      </defs>
      <rect
        x="8"
        y="8"
        width="496"
        height="496"
        rx="136"
        fill="#1b102b"
        stroke="#09090b"
        strokeWidth="16"
      />
      <rect
        x="20"
        y="20"
        width="472"
        height="472"
        rx="124"
        fill="#e5e5e7"
        stroke="#c4b5fd"
        strokeWidth="12"
      />
      <rect x="142" y="128" width="56" height="256" rx="28" fill={`url(#${barId})`} />
      <path
        d="M342 134C353 134 362 143 362 154V180C362 188 358 196 352 201L284 256L352 311C358 316 362 324 362 332V358C362 369 353 378 342 378C335 378 329 375 324 371L230 256L324 141C329 137 335 134 342 134Z"
        fill={`url(#${chevronId})`}
      />
    </svg>
  );
}
