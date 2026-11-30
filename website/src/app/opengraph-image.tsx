import { ImageResponse } from 'next/og';
import { ogColors } from '@/lib/og-colors';

export const alt = 'Tabula Rasa';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: ogColors.surface,
          color: ogColors.ink,
        }}
      >
        <div
          style={{
            fontSize: 72,
            fontWeight: 500,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
          }}
        >
          Tabula Rasa
        </div>
        <div style={{ marginTop: 24, fontSize: 28, color: ogColors.signal }}>
          Own your market. At machine speed.
        </div>
      </div>
    ),
    { ...size }
  );
}
