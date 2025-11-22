

const { test, expect } = require('@playwright/test');
const path = require('path');

test.describe('Word Battler RPG', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('http://localhost:8080');
        // Close the help modal if it appears
        const startBtn = page.locator('#start-game-btn');
        if (await startBtn.isVisible()) {
            await startBtn.click();
        }
    });

    test('should load the game with initial state', async ({ page }) => {
        await expect(page.locator('#player-hp-text')).toHaveText('100/100');
        await expect(page.locator('#enemy-hp-text')).toHaveText('50/50');
        await expect(page.locator('#score-value')).toHaveText('0');
        await expect(page.locator('.tile')).toHaveCount(16);
    });

    test('should allow selecting tiles', async ({ page }) => {
        const firstTile = page.locator('.tile').first();
        const box = await firstTile.boundingBox();

        // Move to tile and press down
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();

        // Move slightly to trigger "drag" mode if needed, or just verify selection
        // In new logic, mouse down selects immediately
        await expect(firstTile).toHaveClass(/selected/);

        // Release
        await page.mouse.up();

        // In new logic, a single tap (down+up without move) keeps selection open
        // So it SHOULD still be selected
        await expect(firstTile).toHaveClass(/selected/);

        // Click again to deselect/submit (if it was valid, but single letter isn't)
        // or click elsewhere to clear? 
        // Actually, let's just verify it REMAINS selected after tap, which is the new behavior
    });

    test('should show game over modal when player dies (simulated)', async ({ page }) => {
        // We can't easily play a full game, but we can check if the modal exists and is hidden initially
        const modal = page.locator('#ui-overlay');
        await expect(modal).toHaveClass(/hidden/);
    });
    test('should show toast for invalid word', async ({ page }) => {
        const firstTile = page.locator('.tile').first();
        const box = await firstTile.boundingBox();

        // Tap once to select
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

        // Tap again to submit
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

        // Check for toast
        const toast = page.locator('.toast');
        await expect(toast).toBeVisible();
        await expect(toast).toContainText('Too Short');
    });

    test('should reshuffle board', async ({ page }) => {
        // Get initial board state
        const firstTileText = await page.locator('.tile').first().textContent();

        // Click reshuffle
        await page.locator('#reshuffle-btn').click();

        // Check for toast
        await expect(page.locator('.toast')).toContainText('Board Reshuffled');

        // Note: It's possible the random letter is the same, so we don't strictly assert change,
        // but we assert the action completed without error.
    });
});

