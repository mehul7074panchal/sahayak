import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests against the running kiosk (docker compose up → http://localhost:8080).
 * Uses the installed Chrome (no browser download), a fake mic/camera, and the dev fake-speech
 * input (?dev=1&speech=fake). BASE_URL overrides the address.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env['BASE_URL'] ?? 'http://localhost:8080',
    channel: 'chrome',
    headless: true,
    viewport: { width: 1024, height: 768 },
    permissions: ['microphone', 'camera'],
    launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] },
  },
});
