import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:5000',
        changeOrigin: true,
        secure: false,
        configure: (proxy, _options) => {
          proxy.on('error', (err, req, res) => {
            if (!res.headersSent) {
              res.writeHead(503, {
                'Content-Type': 'application/json',
                'Retry-After': '1',
              });
              res.end(
                JSON.stringify({
                  success: false,
                  error: {
                    code: 'BACKEND_RESTARTING',
                    message: 'Backend server is momentarily restarting or busy. Retrying...',
                  },
                })
              );
            }
          });
        },
      },
    },
  },
});
