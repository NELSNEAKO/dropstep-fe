import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';

// In development, /api and /uploads are forwarded to the backend so the browser sees one
// origin (cookies and CSRF work exactly as they do behind a hosting rewrite).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const backend = env.BACKEND_URL || 'http://localhost:4000';
  return {
    plugins: [vue()],
    // Two pages: the store (/) and the admin (/admin/). Each has its own Vue app and CSS.
    build: {
      rollupOptions: {
        input: {
          store: fileURLToPath(new URL('./index.html', import.meta.url)),
          admin: fileURLToPath(new URL('./admin/index.html', import.meta.url))
        }
      }
    },
    server: {
      port: 3000,
      strictPort: true,
      proxy: {
        '/api': { target: backend, changeOrigin: true },
        '/uploads': { target: backend, changeOrigin: true }
      }
    },
    preview: { port: 3000 }
  };
});
