import { test, expect } from '@playwright/test';
import { openGame, cookFirstTacos } from './helpers';

test('the first crate covers tacos and guests arrive after cooking', async ({ page }) => {
  await openGame(page);
  await page.clock.runFor(20000);
  await expect(page.locator('#day')).toHaveText('1');
  await expect(page.locator('.guest')).toHaveCount(0);

  await page.getByRole('button', { name: 'Accept Donation' }).click();
  await page.clock.runFor(600);
  await expect(page.locator('.donation-item[data-type="protein"]')).toHaveCount(2);
  await expect(page.locator('.donation-item:focus')).toHaveCount(0);
  const beans = page.getByRole('button', { name: 'beans protein' });
  await beans.click();
  await page.locator('#veg-bin').click();
  await expect(beans).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#overwhelm-bar')).toHaveCSS('width', '0px');
  await page.locator('#protein-bin').click();

  await page.getByRole('button', { name: 'carrot produce' }).dragTo(page.locator('#veg-bin'));
  await expect(page.locator('#veg-count')).toHaveText('1');
  await page.getByRole('button', { name: 'bread carbs' }).click();
  await page.locator('#carbs-bin').click();
  await page.getByRole('button', { name: 'egg protein' }).click();
  await page.locator('#protein-bin').click();
  await expect(page.locator('#protein-count')).toHaveText('2');
  await page.locator('[data-recipe-id="recipe-0"]').click();
  await expect(page.locator('.guest')).toHaveCount(0);

  await page.clock.runFor(5100);
  const mei = page.getByRole('button', { name: 'Serve Mei' });
  await expect(mei.locator('.guest-portrait')).toHaveAttribute('src', /mei-arrived\.webp$/);
  await page.clock.runFor(14000);
  await expect(mei).toContainText('Waiting');
  await expect(mei.locator('.guest-portrait')).toHaveAttribute('src', /mei-waiting\.webp$/);
  await page.clock.runFor(18000);
  await expect(mei).toContainText('Serve soon');
  await expect(mei.locator('.guest-portrait')).toHaveAttribute('src', /mei-worried\.webp$/);

  await page.clock.runFor(8000);
  const previousScore = Number(await page.locator('#score').textContent());
  await page.locator('#guest-0').dispatchEvent('click');
  await expect(page.getByText('Just in Time! +5 points')).toBeVisible();
  await expect(page.locator('#score')).toHaveText(String(previousScore + 18));
  await expect(page.locator('#guests-served-today')).toHaveText('1');
  await expect(mei.locator('.guest-portrait')).toHaveAttribute('src', /mei-served\.webp$/);
});

test('three smiling guests in a row raise the combo', async ({ page }) => {
  await openGame(page);
  await cookFirstTacos(page);
  for (let guest = 0; guest < 3; guest++) {
    await expect(page.locator('#combo')).toBeEmpty();
    await page.locator(`#guest-${guest}`).dispatchEvent('click');
    // An empty line brings the next guest within two seconds.
    if (guest < 2) await page.clock.runFor(1700);
  }
  await expect(page.locator('#combo')).toHaveText('x2');
  await expect(page.getByText('Combo x2! Keep serving happy guests.')).toBeVisible();
});

test('pausing stops guests, cooking, and crates', async ({ page }) => {
  await openGame(page);
  await cookFirstTacos(page);
  const patience = page.locator('#guest-0 .satisfaction-bar');
  await page.getByRole('button', { name: 'Pause' }).click();
  const before = await patience.getAttribute('style');
  await page.clock.runFor(60000);
  expect(await patience.getAttribute('style')).toBe(before);
  await expect(page.locator('.guest')).toHaveCount(1);
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.clock.runFor(1000);
  expect(await patience.getAttribute('style')).not.toBe(before);
});

const phones = { portrait: { width: 390, height: 844 }, 'small portrait': { width: 360, height: 640 }, landscape: { width: 844, height: 390 }, 'small landscape': { width: 667, height: 331 } };

for (const [name, viewport] of Object.entries(phones)) {
  test.describe(`${name} phone`, () => {
    test.use({ viewport, isMobile: true, hasTouch: true });

    test('controls fit the screen and a finger can drag food to its bin', async ({ page }) => {
      await openGame(page);
      await page.getByRole('button', { name: 'Accept Donation' }).tap();
      await page.clock.runFor(600);

      const onScreen = ['.hud', '#pause-btn', '#sorting-area', '#veg-bin', '#protein-bin', '#carbs-bin', '.mobile-nav'];
      for (const selector of onScreen) {
        await expect(page.locator(selector)).toBeInViewport({ ratio: 0.99 });
      }
      const fits = await page.evaluate(() => {
        const station = document.querySelector('.station.active');
        return document.documentElement.scrollWidth <= innerWidth && station.scrollHeight <= station.clientHeight;
      });
      expect(fits).toBe(true);

      const center = async locator => {
        const box = await locator.boundingBox();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      const from = await center(page.getByRole('button', { name: 'beans protein' }));
      const to = await center(page.locator('#protein-bin'));
      const touch = await page.context().newCDPSession(page);
      const send = (type, point) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });
      await send('touchStart', from);
      for (let step = 1; step <= 5; step++) {
        await send('touchMove', { x: from.x + (to.x - from.x) * step / 5, y: from.y + (to.y - from.y) * step / 5 });
      }
      await expect(page.locator('.drag-ghost')).toBeVisible();
      await expect(page.locator('#protein-bin')).toHaveClass(/over/);
      await send('touchEnd');
      await expect(page.locator('#protein-count')).toHaveText('1');
      await expect(page.locator('.drag-ghost')).toHaveCount(0);
    });
  });
}

test.describe('rotation', () => {
  test.use({ viewport: phones.portrait, isMobile: true, hasTouch: true });

  test('rotation preserves the selected ingredient and makes room for the bins', async ({ page }) => {
    await openGame(page);
    await page.getByRole('button', { name: 'Accept Donation' }).tap();
    await page.clock.runFor(600);
    const beans = page.getByRole('button', { name: 'beans protein' });
    const proteinBin = page.locator('#protein-bin');
    await beans.tap();
    await expect(proteinBin).toHaveClass(/can-drop/);

    await page.setViewportSize(phones.landscape);
    await expect(beans).toHaveAttribute('aria-pressed', 'true');
    const tray = await page.locator('#sorting-area').boundingBox();
    const bin = await proteinBin.boundingBox();
    expect(bin.x).toBeGreaterThan(tray.x + tray.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(844);
    await proteinBin.tap();
    await expect(page.locator('#protein-count')).toHaveText('1');

    await page.getByRole('button', { name: 'Cook', exact: true }).tap();
    await expect(page.getByRole('heading', { name: 'Available Recipes' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Currently Cooking' })).toBeVisible();
  });
});
