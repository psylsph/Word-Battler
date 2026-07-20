const { test, expect, describe } = require('@playwright/test');

/**
 * Tests for local save/resume and the server-backed leaderboard.
 * The leaderboard API (/api/leaderboard) is mocked with page.route so these
 * run without the Netlify Function runtime. The pure merge/validation rules
 * are unit-tested in tests/leaderboard.test.js.
 */

// Same snaking adjacency path used in game.spec.js (every step is adjacent).
const SNAKE_PATH = [0, 1, 2, 3, 7, 6, 5, 4, 8, 9, 10, 11, 15, 14, 13, 12];

const playWord = (page, word) =>
    page.evaluate(({ word, path }) => {
        const w = window.WordBattler;
        const grid = new Array(16).fill('Q');
        for (let i = 0; i < word.length; i++) grid[path[i]] = word[i].toUpperCase();
        w.setPlayerTurn(true);
        w.forceBoard(grid.join(''));
        w.setPlayerTurn(true);
        for (let i = 0; i < word.length; i++) w.selectTile(path[i]);
        w.submitWord();
    }, { word, path: SNAKE_PATH });

const CLOSE_HELP = async (page) => {
    const btn = page.locator('#start-game-btn');
    if (await btn.isVisible({ timeout: 1000 }).catch(() => false)) {
        await btn.click();
    }
};

describe('Word Battler RPG — persistence & leaderboard', () => {
    test.beforeEach(async ({ page }) => {
        // Disable the service worker so XHR/fetch (e.g. /api/leaderboard) can be
        // mocked with page.route instead of being intercepted by the SW.
        await page.addInitScript(() => {
            if (navigator.serviceWorker) {
                navigator.serviceWorker.register = () => Promise.reject(new Error('SW disabled in tests'));
            }
        });
        await page.goto('/');
        await CLOSE_HELP(page);
    });

    // ---------- Local save / resume ----------
    test('resumes the saved game after a page reload', async ({ page }) => {
        await page.evaluate(() => window.WordBattler.forcePlayerHp(9999)); // survive the enemy turn
        await playWord(page, 'CAT');

        const saved = await page.evaluate(() => window.WordBattler.loadSave());
        assertOk(saved && Array.isArray(saved.grid), 'a save should exist');
        expect(saved.score).toBeGreaterThan(0);

        await page.reload();

        // Returning user skips the tutorial...
        await expect(page.locator('#help-overlay')).toHaveClass(/hidden/);
        // ...and the score / level / board are restored.
        await expect(page.locator('#score-value')).toHaveText(String(saved.score));
        await expect(page.locator('#level-display')).toHaveText(String(saved.level));
        const tiles = await page.evaluate(() =>
            Array.from(document.querySelectorAll('.tile')).map((t) => t.textContent));
        expect(tiles).toEqual(saved.grid);
    });

    test('restart clears the saved run and starts fresh', async ({ page }) => {
        await page.evaluate(() => window.WordBattler.forcePlayerHp(9999));
        await playWord(page, 'CAT');
        const before = await page.evaluate(() => window.WordBattler.loadSave());
        expect(before.score).toBeGreaterThan(0);

        // trigger game over then restart
        await page.evaluate(() => {
            window.WordBattler.state.score = 500;
            window.WordBattler.forcePlayerHp(1);
            window.WordBattler.enemyTurn();
        });
        await expect(page.locator('#ui-overlay')).toBeVisible({ timeout: 5000 });
        await page.locator('#restart-btn').click();

        await expect(page.locator('#score-value')).toHaveText('0');
        await expect(page.locator('#level-display')).toHaveText('1');
    });

    // ---------- Name entry on game over ----------
    test('shows the name-entry row only when the score is above zero', async ({ page }) => {
        await page.evaluate(() => {
            window.WordBattler.state.score = 250;
            window.WordBattler.forcePlayerHp(1);
            window.WordBattler.enemyTurn();
        });
        await expect(page.locator('#ui-overlay')).toBeVisible({ timeout: 5000 });
        await expect(page.locator('#submit-score-row')).toBeVisible();
    });

    test('hides the name-entry row on a zero-score game over', async ({ page }) => {
        await page.evaluate(() => {
            window.WordBattler.forcePlayerHp(1);
            window.WordBattler.enemyTurn();
        });
        await expect(page.locator('#ui-overlay')).toBeVisible({ timeout: 5000 });
        await expect(page.locator('#submit-score-row')).toHaveClass(/hidden/);
    });

    // ---------- Leaderboard UI (mocked API) ----------
    test('the trophy button opens the leaderboard with mocked scores', async ({ page }) => {
        await page.route('**/api/leaderboard', (route) => route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ scores: [
                { name: 'ACE', score: 999, level: 5, date: 1 },
                { name: 'BOO', score: 10, level: 1, date: 2 }
            ] })
        }));
        await page.locator('#leaderboard-btn').click();
        await expect(page.locator('#leaderboard-overlay')).toBeVisible();
        await expect(page.locator('#leaderboard-list')).toContainText('ACE');
        await expect(page.locator('#leaderboard-list')).toContainText('999');
        await expect(page.locator('.lb-row').first()).toHaveClass(/lb-first/); // gold top row
    });

    test('leaderboard opens as a real overlay on top of the game-over modal', async ({ page }) => {
        await page.route('**/api/*', (route) => route.fulfill({
            status: 200, contentType: 'application/json',
            body: JSON.stringify({ scores: [{ name: 'ACE', score: 1, level: 1, date: 1 }] })
        }));
        // reach game over with a score
        await page.evaluate(() => {
            window.WordBattler.state.score = 50;
            window.WordBattler.forcePlayerHp(1);
            window.WordBattler.enemyTurn();
        });
        await expect(page.locator('#ui-overlay')).toBeVisible({ timeout: 5000 });

        // Clicking LEADERBOARD from inside the game-over modal must open a real overlay...
        await page.locator('#view-leaderboard-btn').click();
        await expect(page.locator('#leaderboard-overlay')).toBeVisible();
        const stacking = await page.evaluate(() => ({
            pos: getComputedStyle(document.getElementById('leaderboard-overlay')).position,
            lbZ: parseInt(getComputedStyle(document.getElementById('leaderboard-overlay')).zIndex, 10),
            uiZ: parseInt(getComputedStyle(document.getElementById('ui-overlay')).zIndex, 10)
        }));
        expect(stacking.pos).toBe('absolute');
        expect(stacking.lbZ).toBeGreaterThan(stacking.uiZ); // above the game-over modal

        // ...and after closing it, name entry on the game-over modal must work.
        await page.locator('#lb-close-btn').click();
        await expect(page.locator('#leaderboard-overlay')).toHaveClass(/hidden/);
        await expect(page.locator('#submit-score-row')).toBeVisible();
        await page.locator('#player-name').fill('STU');
        await expect(page.locator('#player-name')).toHaveValue('STU');
    });

    test('close button hides the leaderboard', async ({ page }) => {
        await page.route('**/api/leaderboard', (route) => route.fulfill({
            status: 200, contentType: 'application/json', body: '{"scores":[]}'
        }));
        await page.locator('#leaderboard-btn').click();
        await expect(page.locator('#leaderboard-overlay')).toBeVisible();
        await page.locator('#lb-close-btn').click();
        await expect(page.locator('#leaderboard-overlay')).toHaveClass(/hidden/);
    });

    test('shows a graceful message when the API errors', async ({ page }) => {
        await page.route('**/api/leaderboard', (route) => route.fulfill({ status: 500 }));
        await page.locator('#leaderboard-btn').click();
        await expect(page.locator('#leaderboard-list')).toContainText(/unavailable/i);
    });

    test('submitting a score posts to the API and appears on the board', async ({ page }) => {
        const store = [];
        await page.route('**/api/leaderboard', async (route) => {
            const req = route.request();
            if (req.method() === 'GET') {
                await route.fulfill({
                    status: 200, contentType: 'application/json',
                    body: JSON.stringify({ scores: store.slice(0, 20) })
                });
            } else if (req.method() === 'POST') {
                const body = req.postDataJSON();
                store.push(Object.assign({}, body, { date: Date.now() }));
                store.sort((a, b) => b.score - a.score);
                await route.fulfill({
                    status: 200, contentType: 'application/json',
                    body: JSON.stringify({ ok: true, scores: store.slice(0, 20) })
                });
            } else {
                await route.fallback();
            }
        });

        await page.evaluate(() => {
            window.WordBattler.state.score = 424;
            window.WordBattler.forcePlayerHp(1);
            window.WordBattler.enemyTurn();
        });
        await expect(page.locator('#ui-overlay')).toBeVisible({ timeout: 5000 });
        await expect(page.locator('#submit-score-row')).toBeVisible();

        await page.locator('#player-name').fill('STU');
        await page.locator('#submit-score-btn').click();

        await expect(page.locator('.toast')).toContainText(/submitted/i);
        await expect(page.locator('#leaderboard-overlay')).toBeVisible();
        await expect(page.locator('#leaderboard-list')).toContainText('STU');
        await expect(page.locator('#leaderboard-list')).toContainText('424');
        // the just-submitted row is highlighted so it's obviously present
        await expect(page.locator('.lb-mine')).toContainText('STU');

        // submitting again is blocked (one submission per game)
        await expect(page.locator('#submit-score-row')).toHaveClass(/hidden/);
    });

    test('a name with HTML is sanitized before display (XSS safety)', async ({ page }) => {
        const store = [];
        await page.route('**/api/leaderboard', async (route) => {
            const req = route.request();
            if (req.method() === 'POST') {
                const body = req.postDataJSON();
                store.push(Object.assign({}, body, { date: Date.now() }));
                await route.fulfill({
                    status: 200, contentType: 'application/json',
                    body: JSON.stringify({ ok: true, scores: store })
                });
            } else {
                await route.fulfill({
                    status: 200, contentType: 'application/json',
                    body: JSON.stringify({ scores: store })
                });
            }
        });

        await page.evaluate(() => {
            window.WordBattler.state.score = 111;
            window.WordBattler.forcePlayerHp(1);
            window.WordBattler.enemyTurn();
        });
        await expect(page.locator('#ui-overlay')).toBeVisible({ timeout: 5000 });
        await page.locator('#player-name').fill('<b>EVIL</b>');
        await page.locator('#submit-score-btn').click();
        await expect(page.locator('#leaderboard-overlay')).toBeVisible();
        // The sanitized name ("bEVILb") must be rendered as text, not parsed as HTML.
        await expect(page.locator('#leaderboard-list')).toContainText('bEVILb');
        const evilBold = await page.locator('#leaderboard-list b').count();
        expect(evilBold).toBe(0);
    });
});

function assertOk(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
