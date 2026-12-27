import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root not found in index.html');
}

createRoot(rootElement).render(
  <StrictMode>
    <main
      style={{
        fontFamily: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
        maxWidth: '640px',
        margin: '4rem auto',
        padding: '2rem',
        lineHeight: 1.6,
        color: '#1e293b',
      }}
    >
      <h1 style={{ fontSize: '1.75rem', fontWeight: 700, marginBottom: '0.75rem' }}>
        ADM_PRO — Administrasi Guru Profesional
      </h1>
      <p style={{ marginBottom: '1rem' }}>
        Proyek ini berhasil dijalankan di Vite (port 3000), tetapi direktori{' '}
        <code>src/</code> dari repositori <code>smpntigagangga-hub/ADM_PRO</code> tidak
        ditemukan pada hasil impor.
      </p>
      <p style={{ color: '#475569', fontSize: '0.95rem' }}>
        File konfigurasi yang tersedia: <code>index.html</code>, <code>package.json</code>,{' '}
        <code>vite.config.ts</code>, <code>tsconfig*.json</code>, dan <code>.env.example</code>.
        Silakan impor ulang atau unggah folder <code>src/</code> agar aplikasi asli dapat
        dijalankan.
      </p>
    </main>
  </StrictMode>
);
