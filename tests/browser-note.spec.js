const { test, expect } = require('@playwright/test');

const note = page => page.locator('.browser-note');

async function ready(page, url = 'index.html') {
  await page.goto(url);
  await page.waitForFunction(() => window.Reveal && Reveal.isReady());
  await page.waitForTimeout(300);
}

test('only Safari on a Mac suggests another browser, and only for a while', async ({ page, browserName }) => {
  await ready(page);
  if (browserName !== 'webkit') return expect(note(page)).toHaveCount(0);
  await expect(note(page)).toBeVisible();
  await expect(note(page)).toContainText('Chrome or Firefox');
  const seconds = await note(page).evaluate(el => {
    const [fade] = el.getAnimations();
    const { endTime } = fade.effect.getComputedTiming();
    fade.finish();
    return endTime / 1000;
  });
  expect(seconds).toBeLessThan(12);
  await expect(note(page)).toHaveCount(0);
});

test('an iPad is not told to change browser', async ({ page }) => {
  // iPadOS Safari calls itself a Mac, but unlike a Mac it can be turned round.
  await page.addInitScript(() => { window.orientation = 0; });
  await ready(page);
  await expect(note(page)).toHaveCount(0);
});

test('a Mac with a touch screen is still a Mac', async ({ page, browserName }) => {
  test.skip(browserName !== 'webkit', 'Safari only');
  await page.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 10 }));
  await ready(page);
  await expect(note(page)).toBeVisible();
});

test('the print view does not suggest another browser', async ({ page }) => {
  await page.goto('index.html?print-pdf');
  await page.waitForFunction(() => document.querySelector('.pdf-page'));
  await expect(note(page)).toHaveCount(0);
});
