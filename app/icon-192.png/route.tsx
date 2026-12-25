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
          background: 'linear-gradient(135deg, #21143f 0%, #111019 55%, #09090b 100%)',
        }}
      >
        <div
          style={{
            width: 132,
            height: 132,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 34,
            background: 'radial-gradient(circle, rgba(139,92,246,0.28) 0%, rgba(139,92,246,0) 72%)',
          }}
        >
          <svg width="108" height="108" viewBox="0 0 512 512" fill="none">
            <rect x="148" y="128" width="58" height="256" rx="29" fill="#f5f3ff" />
            <path
              d="M342 134C353 134 362 143 362 154V180C362 188 358 196 352 201L284 256L352 311C358 316 362 324 362 332V358C362 369 353 378 342 378C335 378 329 375 324 371L230 256L324 141C329 137 335 134 342 134Z"
              fill="#8b5cf6"
            />
          </svg>
        </div>
      </div>
    ),
    { width: 192, height: 192 }
  );
}
