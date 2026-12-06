import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { serviceWorker } from './build/vite-plugin-service-worker';
export default defineConfig({ plugins: [react(), serviceWorker()] });
