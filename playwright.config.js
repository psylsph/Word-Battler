// @ts-check
const { defineConfig } = require('@playwright/test');

/**
 * Playwright configuration.
 * `webServer` spins up the zero-dependency static server in tests/server.js,
 * so `npx playwright test` works with no manual setup.
 */
module.exports = defineConfig({
    testDir: './tests',
    testMatch: /.*\.spec\.js$/,
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 0,
    workers: process.env.CI ? 1 : undefined,
    reporter: 'list',
    timeout: 30000,
    expect: { timeout: 5000 },
    use: {
        baseURL: 'http://localhost:8080',
        trace: 'on-first-retry',
        actionTimeout: 5000
    },
    webServer: {
        command: 'node tests/server.js',
        port: 8080,
        reuseExistingServer: !process.env.CI,
        timeout: 30000
    }
});
