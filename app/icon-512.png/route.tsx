import { ImageResponse } from 'next/og';

export function GET() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#1b102b',
          borderRadius: 136,
          border: '16px solid #09090b',
        }}
      >
        <div
          style={{
            width: 460,
            height: 460,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#e5e5e7',
            borderRadius: 118,
            border: '12px solid #c4b5fd',
          }}
        >
          <svg width="300" height="300" viewBox="0 0 512 512" fill="none">
            <rect x="142" y="128" width="56" height="256" rx="28" fill="#9d7df7" />
            <path
              d="M342 134C353 134 362 143 362 154V180C362 188 358 196 352 201L284 256L352 311C358 316 362 324 362 332V358C362 369 353 378 342 378C335 378 329 375 324 371L230 256L324 141C329 137 335 134 342 134Z"
              fill="#7c3aed"
            />
          </svg>
        </div>
      </div>
    ),
    { width: 512, height: 512 }
  );
}
