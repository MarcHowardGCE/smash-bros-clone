import { defineConfig } from '@playwright/test';
// Dedicated Vite process avoids silently reusing another project on port 5173.
export default defineConfig({
 testDir: './apps/client/e2e', testMatch: 'online-smoothness.spec.ts',
 workers: 1, fullyParallel: false, timeout: 180000,
 use: { baseURL: 'http://127.0.0.1:5197', browserName: 'chromium', headless: true, viewport: {width:960,height:540}, deviceScaleFactor:1 },
 webServer: {command:'pnpm -F @smash/client exec vite --host 127.0.0.1 --port 5197 --strictPort',url:'http://127.0.0.1:5197',reuseExistingServer:false,timeout:120000},
 reporter: [['list']],
});
