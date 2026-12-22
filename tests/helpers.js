import { expect } from '@playwright/test';

// Freezes the clock so that game time moves only when a test calls runFor.
export async function openGame(page) {
  await page.clock.install({ time: 0 });
  await page.goto('/');
  await page.clock.pauseAt(60000);
  await page.getByRole('button', { name: 'Play Now' }).click();
}

export async function cookFirstTacos(page) {
  await page.getByRole('button', { name: 'Accept Donation' }).click();
  await page.evaluate(() => {
    for (const item of document.querySelectorAll('.donation-item')) {
      item.click();
      document.querySelector(`#${item.dataset.type}-bin`).click();
    }
    document.querySelector('[data-recipe-id="recipe-0"]').click();
  });
  await page.clock.runFor(5200);
  await expect(page.locator('#guest-0')).toBeAttached();
}

// Plays until the given condition holds. Runs in the page, so a whole day takes one round trip per game second.
export async function playUntil(page, selector) {
  for (let second = 0; second < 240; second++) {
    if (await page.locator(selector).isVisible()) return;
    await page.evaluate(() => {
      const find = query => document.querySelector(query);
      for (let i = 0; i < 4; i++) {
        find('.guest.dish-ready:enabled')?.click();
      }
      const dishes = [...document.querySelectorAll('.on-menu:enabled')];
      (dishes.find(card => card.querySelector('.wanted')) || dishes[0])?.click();
      for (const item of document.querySelectorAll('.donation-item')) {
        item.click();
        find(`#${item.dataset.type}-bin`).click();
      }
      find('#accept-donation-btn').click();
    });
    await page.clock.runFor(1000);
  }
  await expect(page.locator(selector)).toBeVisible();
}
