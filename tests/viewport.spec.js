const { test, expect } = require('@playwright/test');

// The app must always FIT the available screen in both dimensions — never scroll.
// iPhone 12 (390x844), plus shorter effective viewports (browser chrome / landscape).
const CASES = [
    { name: 'iPhone 12', width: 390, height: 844 },
    { name: 'iPhone 12 with browser chrome (~660 visible)', width: 390, height: 660 },
    { name: 'iPhone SE', width: 375, height: 667 },
    { name: 'landscape', width: 844, height: 390 },
];

for (const c of CASES) {
    test(`layout fits viewport without scrolling: ${c.name}`, async ({ page }) => {
        await page.setViewportSize({ width: c.width, height: c.height });
        await page.goto('/');
        await page.click('#start-game-btn');
        await page.waitForTimeout(200);

        const m = await page.evaluate(() => {
            const r = (sel) => {
                const b = document.querySelector(sel).getBoundingClientRect();
                return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, h: b.height, w: b.width };
            };
            return {
                innerH: window.innerHeight, innerW: window.innerWidth,
                scrollH: document.documentElement.scrollHeight,
                bodyOverflowY: getComputedStyle(document.body).overflowY,
                reshuffle: r('#reshuffle-btn'),
                board: r('#board'),
                lastTile: r('.tile:nth-child(16)'),
                firstTile: r('.tile:nth-child(1)'),
                gameContainer: r('#game-container'),
            };
        });
        console.log(c.name, JSON.stringify(m));

        // 1. Page produces no overflow (fits = no scroll needed, hidden or otherwise)
        expect(m.scrollH, 'document height should not exceed viewport').toBeLessThanOrEqual(m.innerH + 1);

        // 2. Board and all 16 tiles fully on screen
        expect(m.lastTile.bottom).toBeLessThanOrEqual(m.innerH + 1);
        expect(m.firstTile.top).toBeGreaterThanOrEqual(0);
        expect(m.lastTile.right).toBeLessThanOrEqual(m.innerW + 1);
        expect(m.reshuffle.bottom).toBeLessThanOrEqual(m.innerH + 1);
        expect(m.reshuffle.h).toBeGreaterThan(30); // tiles still usable, not crushed to zero

        // 3. Arena (top half) not squeezed out of existence
        expect(m.board.h).toBeGreaterThanOrEqual(90);
    });

    test(`start screen (help modal) fits viewport: ${c.name}`, async ({ page }) => {
        await page.setViewportSize({ width: c.width, height: c.height });
        await page.goto('/');
        await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
        await page.reload();
        // Help overlay is shown on first load; modal must fit entirely
        await expect(page.locator('#help-overlay .modal')).toBeVisible();
        await page.waitForTimeout(450); // let the popIn animation finish

        const m = await page.evaluate(() => {
            const modal = document.querySelector('#help-overlay .modal').getBoundingClientRect();
            const btn = document.querySelector('#start-game-btn').getBoundingClientRect();
            return {
                innerH: window.innerHeight,
                modalTop: modal.top, modalBottom: modal.bottom,
                btnTop: btn.top, btnBottom: btn.bottom, btnH: btn.height,
            };
        });

        expect(m.modalTop).toBeGreaterThanOrEqual(0);
        expect(m.modalBottom).toBeLessThanOrEqual(m.innerH + 1);
        // START button fully visible and tappable
        expect(m.btnBottom).toBeLessThanOrEqual(m.innerH + 1);
        expect(m.btnH).toBeGreaterThan(20);
    });
}
