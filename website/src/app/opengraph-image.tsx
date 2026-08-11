import { ImageResponse } from 'next/og';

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
          backgroundColor: '#0B0E14',
          color: '#FFFFFF',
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
        <div style={{ marginTop: 24, fontSize: 28, color: '#2F5CFF' }}>
          The marketing department of one
        </div>
      </div>
    ),
    { ...size }
  );
}
