const { test, expect } = require('@playwright/test');

/**
 * End-to-end tests for Word Battler RPG.
 *
 * Pure game rules are unit-tested in tests/logic.test.js (run with `npm run test:unit`).
 * These tests cover the DOM/controller layer and the full play loop. Where we need
 * determinism (a known word on the board, a fixed HP), we use the window.WordBattler
 * test hooks exposed by game.js.
 */

const CLOSE_HELP = async (page) => {
    const btn = page.locator('#start-game-btn');
    if (await btn.isVisible({ timeout: 1000 }).catch(() => false)) {
        await btn.click();
    }
};

// A continuous adjacency path that snakes through the whole 4x4 grid,
// so multi-letter words (4+) can be placed and selected legally.
//   0  1  2  3
//   4  5  6  7
//   8  9 10 11
//  12 13 14 15
// Path: row0 L->R, row1 R->L, row2 L->R, row3 R->L (every step is adjacent).
const SNAKE_PATH = [0, 1, 2, 3, 7, 6, 5, 4, 8, 9, 10, 11, 15, 14, 13, 12];

// Drive a known word through the real selectTile/submitWord path.
const playWord = (page, word) =>
    page.evaluate(({ word, path }) => {
        const w = window.WordBattler;
        const grid = new Array(16).fill('Q');           // filler (never selected)
        for (let i = 0; i < word.length; i++) grid[path[i]] = word[i].toUpperCase();
        w.setPlayerTurn(true);
        w.forceBoard(grid.join(''));
        w.setPlayerTurn(true);
        for (let i = 0; i < word.length; i++) w.selectTile(path[i]);
        w.submitWord();
    }, { word, path: SNAKE_PATH });

test.describe('Word Battler RPG', () => {
    test.beforeEach(async ({ page }) => {
        // Disable the service worker in tests: a live SW would intercept XHR/fetch
        // (e.g. /api/leaderboard) and bypass Playwright's request mocking.
        await page.addInitScript(() => {
            if (navigator.serviceWorker) {
                navigator.serviceWorker.register = () => Promise.reject(new Error('SW disabled in tests'));
            }
        });
        await page.goto('/');
        await CLOSE_HELP(page);
    });

    // ---- Initial render --------------------------------------------------
    test('loads with correct initial state', async ({ page }) => {
        await expect(page.locator('#player-hp-text')).toHaveText('100/100');
        await expect(page.locator('#enemy-hp-text')).toHaveText('50/50');
        await expect(page.locator('#score-value')).toHaveText('0');
        await expect(page.locator('#level-display')).toHaveText('1');
        await expect(page.locator('.tile')).toHaveCount(16);
        await expect(page.locator('#enemy-name')).not.toHaveText('');
        await expect(page.locator('#enemy-emoji')).not.toHaveText('');
        await expect(page.locator('#ui-overlay')).toHaveClass(/hidden/);
    });

    test('shows the help modal on first load and hides it on Start', async ({ page }) => {
        // Simulate a brand-new user (no saved game) so the tutorial shows.
        await page.evaluate(() => localStorage.clear());
        await page.goto('/');
        await expect(page.locator('#help-overlay')).toBeVisible();
        await page.locator('#start-game-btn').click();
        await expect(page.locator('#help-overlay')).toHaveClass(/hidden/);
    });

    test('tiles are accessible buttons with letter labels', async ({ page }) => {
        const first = page.locator('.tile').first();
        await expect(first).toHaveAttribute('type', 'button');
        const label = await first.getAttribute('aria-label');
        expect(label).toMatch(/Letter [A-Z]/);
    });

    // ---- Pointer selection ----------------------------------------------
    test('tapping a tile selects it (mouse)', async ({ page }) => {
        const first = page.locator('.tile').first();
        const box = await first.boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await expect(first).toHaveClass(/selected/);
        await page.mouse.up();
        // single tap keeps the selection open
        await expect(first).toHaveClass(/selected/);
    });

    test('submitting a too-short word shows an error toast', async ({ page }) => {
        const first = page.locator('.tile').first();
        const box = await first.boundingBox();
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        await page.mouse.click(cx, cy); // select
        await page.mouse.click(cx, cy); // tap last again -> submit (1 letter)
        await expect(page.locator('.toast')).toContainText(/Too Short/i);
    });

    // ---- Real combat -----------------------------------------------------
    test('a valid word deals damage, increases score, and counts the word', async ({ page }) => {
        const before = await page.evaluate(() => ({
            score: window.WordBattler.state.score,
            enemyHp: window.WordBattler.state.enemyHP,
            words: window.WordBattler.state.wordsMade,
            combo: window.WordBattler.state.combo
        }));
        await playWord(page, 'CAT');

        const after = await page.evaluate(() => ({
            score: window.WordBattler.state.score,
            enemyHp: window.WordBattler.state.enemyHP,
            words: window.WordBattler.state.wordsMade,
            combo: window.WordBattler.state.combo
        }));
        expect(after.score).toBeGreaterThan(before.score);
        expect(after.enemyHp).toBeLessThan(before.enemyHp);
        expect(after.words).toBe(before.words + 1);
        expect(after.combo).toBe(1);
    });

    test('longer words deal strictly more damage than short ones', async ({ page }) => {
        const scoreOf = async (word) => {
            await page.evaluate(() => window.WordBattler.initGame());
            await playWord(page, word);
            // score += damage on every hit, so the post-hit score is the damage dealt.
            return page.evaluate(() => window.WordBattler.state.score);
        };
        const short = await scoreOf('CAT');   // 3 letters (30, or 60 crit)
        const long = await scoreOf('DRAGON'); // 6 letters (90, or 180 crit)
        // 6-letter non-crit (90) always beats a 3-letter crit (60), so long > short.
        expect(long).toBeGreaterThan(short);
    });

    // ---- Combo system ----------------------------------------------------
    test('two valid words in a row build a combo and show the banner', async ({ page }) => {
        // Keep the player safe from the scheduled enemy turns while we chain.
        await page.evaluate(() => window.WordBattler.forcePlayerHp(9999));
        await playWord(page, 'CAT');
        await page.waitForTimeout(50);
        await playWord(page, 'DOG');

        const combo = await page.evaluate(() => window.WordBattler.state.combo);
        expect(combo).toBe(2);
        await expect(page.locator('#combo-display')).toBeVisible();
        await expect(page.locator('#combo-display')).toContainText(/x2/);
    });

    test('an invalid word resets the combo and shakes the board', async ({ page }) => {
        await page.evaluate(() => window.WordBattler.forcePlayerHp(9999));
        await playWord(page, 'CAT');              // combo = 1
        await page.evaluate(() => {
            const w = window.WordBattler;
            w.setPlayerTurn(true);
            w.forceBoard('QQQQQQQQQQQQQQQQ');     // guaranteed invalid
            w.selectTile(0); w.selectTile(1); w.selectTile(2);
            w.submitWord();                       // invalid -> combo resets
        });
        const combo = await page.evaluate(() => window.WordBattler.state.combo);
        expect(combo).toBe(0);
        await expect(page.locator('.toast')).toContainText(/Unknown Word|Too Short/i);
    });

    // ---- Reshuffle costs a turn -----------------------------------------
    test('reshuffle consumes the player turn (enemy attacks afterwards)', async ({ page }) => {
        await page.evaluate(() => {
            window.WordBattler.forcePlayerHp(100);
        });
        const before = await page.evaluate(() => ({
            turn: window.WordBattler.state.isPlayerTurn,
            hp: window.WordBattler.state.playerHP
        }));
        expect(before.turn).toBe(true);

        await page.locator('#reshuffle-btn').click();
        await expect(page.locator('.toast')).toContainText(/Reshuffled/i);

        // Turn is immediately yielded...
        const yielded = await page.evaluate(() => window.WordBattler.state.isPlayerTurn);
        expect(yielded).toBe(false);

        // ...and the enemy actually attacks within the enemy-turn window.
        await page.waitForFunction(
            () => window.WordBattler.state.playerHP < 100,
            null,
            { timeout: 5000 }
        );
        const hpAfter = await page.evaluate(() => window.WordBattler.state.playerHP);
        expect(hpAfter).toBeLessThan(100);
    });

    // ---- Victory / level up --------------------------------------------
    test('defeating an enemy levels up, swaps the monster, heals, and strengthens the player', async ({ page }) => {
        await page.evaluate(() => {
            window.WordBattler.forceEnemyHp(1); // one poke kills it
        });
        const before = await page.evaluate(() => ({
            level: window.WordBattler.state.level,
            enemy: window.WordBattler.state.enemy.name,
            maxHp: window.WordBattler.state.maxPlayerHP
        }));
        await playWord(page, 'CAT');

        // handleEnemyDefeat runs ~500ms after the kill.
        await page.waitForFunction(
            (prevLevel) => window.WordBattler.state.level === prevLevel + 1,
            before.level,
            { timeout: 5000 }
        );
        const after = await page.evaluate(() => ({
            level: window.WordBattler.state.level,
            enemy: window.WordBattler.state.enemy.name,
            maxHp: window.WordBattler.state.maxPlayerHP,
            enemyHp: window.WordBattler.state.enemyHP,
            maxEnemyHp: window.WordBattler.state.maxEnemyHP
        }));
        expect(after.level).toBe(before.level + 1);
        expect(after.enemy).not.toBe(before.enemy);
        expect(after.maxHp).toBeGreaterThan(before.maxHp); // player grew stronger
        expect(after.enemyHp).toBe(after.maxEnemyHp);      // new foe at full health
        await expect(page.locator('.toast')).toContainText(/LEVEL 2/);
    });

    // ---- Game over -------------------------------------------------------
    test('player death shows the game-over modal and persists the high score', async ({ page }) => {
        // Give a big score first, then drop HP to 1 and force the enemy attack.
        await page.evaluate(() => {
            const w = window.WordBattler;
            w.state.score = 1234;        // eslint-disable-line no-unused-expressions
            w.forcePlayerHp(1);
        });
        await page.evaluate(() => window.WordBattler.enemyTurn());

        await expect(page.locator('#ui-overlay')).toBeVisible({ timeout: 5000 });
        await expect(page.locator('#modal-title')).toHaveText('GAME OVER');
        await expect(page.locator('#modal-message')).toContainText('1234');

        const stored = await page.evaluate(() => localStorage.getItem('wordRpgHighScore'));
        expect(parseInt(stored, 10)).toBeGreaterThanOrEqual(1234);
    });

    test('high score survives a page reload (BEST display)', async ({ page }) => {
        await page.evaluate(() => localStorage.setItem('wordRpgHighScore', '4242'));
        await page.reload();
        await CLOSE_HELP(page);
        await expect(page.locator('#best-value')).toHaveText('4242');
    });

    test('restart button resets the board and stats', async ({ page }) => {
        await playWord(page, 'CAT'); // dirty the state a bit
        await page.evaluate(() => window.WordBattler.forcePlayerHp(9999));
        // open game over so the restart button is the obvious reset path
        await page.evaluate(() => {
            window.WordBattler.state.score = 500;
            window.WordBattler.forcePlayerHp(1);
            window.WordBattler.enemyTurn();
        });
        await expect(page.locator('#ui-overlay')).toBeVisible({ timeout: 5000 });
        await page.locator('#restart-btn').click();
        await expect(page.locator('#ui-overlay')).toHaveClass(/hidden/);
        await expect(page.locator('#score-value')).toHaveText('0');
        await expect(page.locator('#level-display')).toHaveText('1');
        await expect(page.locator('#player-hp-text')).toHaveText('100/100');
    });

    // ---- Keyboard / accessibility ---------------------------------------
    test('keyboard: focus a tile, Enter selects it', async ({ page }) => {
        const first = page.locator('.tile').nth(0);
        await first.focus();
        await expect(first).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(first).toHaveClass(/selected/);
    });

    test('keyboard: Backspace undoes the last letter', async ({ page }) => {
        await page.evaluate(() => {
            const w = window.WordBattler;
            w.setPlayerTurn(true);
            w.forceBoard('CATDOG..........');
            w.selectTile(0);
            w.selectTile(1);
        });
        const lenBefore = await page.evaluate(() => window.WordBattler.state.selectedIndices.length);
        expect(lenBefore).toBe(2);
        await page.locator('.tile').nth(1).focus();
        await page.keyboard.press('Backspace');
        const lenAfter = await page.evaluate(() => window.WordBattler.state.selectedIndices.length);
        expect(lenAfter).toBe(1);
    });

    test('keyboard: arrow keys move focus spatially across the grid', async ({ page }) => {
        const first = page.locator('.tile').nth(0);
        await first.focus();
        await page.keyboard.press('ArrowRight');
        await expect(page.locator('.tile').nth(1)).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(page.locator('.tile').nth(5)).toBeFocused(); // col1,row1 -> index 5
    });

    // ---- Visual feedback -------------------------------------------------
    test('a valid word highlights its tiles green while being built', async ({ page }) => {
        await page.evaluate(() => {
            const w = window.WordBattler;
            w.setPlayerTurn(true);
            w.forceBoard('CATDOG..........');
            w.selectTile(0); // C
            w.selectTile(1); // A
            w.selectTile(2); // T  -> "CAT" is valid
        });
        await expect(page.locator('.tile').nth(0)).toHaveClass(/valid-word/);
        await expect(page.locator('.tile').nth(2)).toHaveClass(/valid-word/);
    });
});
