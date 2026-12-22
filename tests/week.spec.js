import { test, expect } from '@playwright/test';
import { openGame, cookFirstTacos, playUntil } from './helpers';

const DAY_MODAL = '#day-modal';

async function finishDay(page) {
  await playUntil(page, DAY_MODAL);
}

test('days get busier, previews name the rush, and the shop stops the clock', async ({ page }) => {
  await openGame(page);
  await cookFirstTacos(page);
  await finishDay(page);
  await expect(page.getByRole('heading', { name: 'Day 1 complete!' })).toBeVisible();
  await expect(page.locator('#day-modal-next')).toContainText('Tomorrow: 9 guests.');
  await expect(page.locator('#guests-left')).toHaveText('0');

  await page.clock.runFor(60000);
  await expect(page.locator('#day')).toHaveText('1');

  await page.getByRole('button', { name: 'Buy Faster Cooking for 40 coins' }).click();
  await expect(page.locator('#day-modal-coins')).toHaveText('0');
  await page.getByRole('button', { name: 'Start Day 2' }).click();
  await expect(page.locator('#day')).toHaveText('2');
  await expect(page.locator('#guests-left')).toHaveText('9');

  await playUntil(page, '#rush-preview:not(:empty)');
  await expect(page.locator('#rush-preview')).toContainText('Next rush: Group Arrival');
  await playUntil(page, '#rush-status:not(:empty)');
  await finishDay(page);
  await expect(page.locator('#day-modal-next')).toContainText('Tomorrow: 13 guests.');
});

test('Auto-Sort waits for new crates, leaves the held item alone, and can be switched off', async ({ page }) => {
  await openGame(page);
  await cookFirstTacos(page);
  await finishDay(page);
  await page.getByRole('button', { name: 'Start Day 2' }).click();
  await finishDay(page);
  await page.getByRole('button', { name: 'Buy Auto-Sort Assistant for 60 coins' }).click();
  await page.getByRole('button', { name: 'Start Day 3' }).click();

  const items = page.locator('.donation-item');
  const toggle = page.getByRole('button', { name: 'Auto-Sort', exact: true });
  await page.evaluate(() => {
    for (const item of document.querySelectorAll('.donation-item')) {
      item.click();
      document.querySelector(`#${item.dataset.type}-bin`).click();
    }
  });
  await page.clock.runFor(3000);
  await page.getByRole('button', { name: 'Accept Donation' }).click();
  const count = await items.count();
  await items.first().dispatchEvent('click');
  await page.clock.runFor(2900);
  await expect(items).toHaveCount(count);

  await page.clock.runFor(8000);
  await expect(items).toHaveCount(count - 1);
  await expect(items.first()).toHaveAttribute('aria-pressed', 'true');

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await page.clock.runFor(11000);
  await expect(items).toHaveCount(count - 1);
});

test('the menu changes, guests ask for its dishes, and substitutes earn less', async ({ page }) => {
  // Fixes the daily event, because the sponsored-tacos day puts tacos on the menu.
  await page.addInitScript(() => { Math.random = () => 0.4; });
  await openGame(page);
  await cookFirstTacos(page);
  await playUntil(page, DAY_MODAL);
  const preview = await page.locator('.menu-preview').textContent();
  expect(preview).not.toContain('Tacos');
  await page.getByRole('button', { name: 'Start Day 2' }).click();

  // Menu dishes are listed first, and guests only ask for those.
  const cards = page.locator('.recipe-card-new');
  const menu = [];
  for (let i = 0; i < 2; i++) {
    await expect(cards.nth(i)).toHaveClass(/on-menu/);
    menu.push(await cards.nth(i).getAttribute('data-recipe-id'));
    expect(preview).toContain(await cards.nth(i).locator('.recipe-name').textContent());
  }
  await expect(page.locator('.on-menu')).toHaveCount(2);

  // Cook tacos, which nobody asked for today.
  await page.evaluate(() => {
    for (const item of document.querySelectorAll('.donation-item')) {
      item.click();
      document.querySelector(`#${item.dataset.type}-bin`).click();
    }
  });
  const guest = page.locator('.guest:enabled:not(.dish-ready)').first();
  const tacos = page.locator('.meal', { hasText: 'Tacos' });
  for (let second = 0; second < 30 && !(await tacos.count() && await guest.count()); second++) {
    await page.evaluate(() => {
      document.querySelector('[data-recipe-id="recipe-0"]').click();
      document.querySelector('#accept-donation-btn').click();
      for (const item of document.querySelectorAll('.donation-item')) {
        item.click();
        document.querySelector(`#${item.dataset.type}-bin`).click();
      }
    });
    await page.clock.runFor(1000);
  }
  expect(menu).toContain(await guest.getAttribute('data-request'));

  const id = await guest.getAttribute('id');
  const coins = Number(await page.locator('#coins-display').textContent());
  await page.locator(`#${id}`).dispatchEvent('click');
  await expect(page.locator(`#${id}`)).toBeEnabled();
  await expect(page.getByText(/Cook it, or tap a ready dish first/)).toBeVisible();

  const streak = await page.locator('#happy-streak').textContent();
  await tacos.dispatchEvent('click');
  await expect(tacos).toHaveAttribute('aria-pressed', 'true');
  await page.locator(`#${id}`).dispatchEvent('click');
  await expect(page.locator(`#${id}`)).toBeDisabled();
  expect(Number(await page.locator('#coins-display').textContent()) - coins).toBeLessThan(5);
  await expect(page.locator('#happy-streak')).toHaveText(streak);
  await expect(page.locator('.meal[aria-pressed="true"]')).toHaveCount(0);
});

test('finishing day seven wins the game', async ({ page }) => {
  test.setTimeout(90000);
  await page.route('**/rest/v1/hopes_corner_leaderboard*', route => route.fulfill({ json: [] }));
  await openGame(page);
  await cookFirstTacos(page);
  for (let day = 1; day < 7; day++) {
    await finishDay(page);
    // Spend coins between days so the auto-player can keep up on day 7.
    for (const upgrade of ['extraSlot', 'guestPatience', 'fasterCooking']) {
      const buy = page.locator(`#day-modal [data-upgrade="${upgrade}"] button`);
      while (await buy.isEnabled()) await buy.click();
    }
    await page.getByRole('button', { name: `Start Day ${day + 1}` }).click();
  }
  await playUntil(page, '#game-over-modal');
  await expect(page.getByRole('heading', { name: 'You Did It!' })).toBeVisible();
  await expect(page.locator('#game-over-reason')).toContainText('You served all seven days!');
  await expect(page.locator('#final-days')).toHaveText('7 of 7');
  const score = await page.locator('#final-score').textContent();
  await page.clock.runFor(30000);
  await expect(page.locator('#score')).toHaveText(score);

  await page.getByRole('button', { name: 'Play Again' }).click();
  await expect(page.locator('#day')).toHaveText('1');
  await expect(page.locator('#score')).toHaveText('0');
});
