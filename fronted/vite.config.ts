import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import uiMock from './ui-mock';
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'uimock' || process.env.UI_MOCK === '1' ? [uiMock()] : [])],
  server: {
    port: 5173,
    proxy: {
      '/api': process.env.LOCAL_API_URL ?? 'http://127.0.0.1:8080',
      '/actuator': process.env.LOCAL_API_URL ?? 'http://127.0.0.1:8080',
    },
  },
  build: { sourcemap: false },
}));
