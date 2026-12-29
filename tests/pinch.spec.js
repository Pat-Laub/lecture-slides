const { test, expect } = require('@playwright/test');

// Only Chromium can be sent two fingers at once. scripts/ipad_test.py and a real
// iPad are the check on Safari.
test.skip(({ browserName }) => browserName !== 'chromium', 'needs real touches');
test.use({ hasTouch: true, viewport: { width: 1248, height: 936 } });

async function open(page) {
  await page.goto('index.html');
  await page.waitForFunction(() => window.Reveal && Reveal.isReady());
  const client = await page.context().newCDPSession(page);
  page.touch = (type, points = []) => client.send('Input.dispatchTouchEvent', {
    type, touchPoints: points.map(([x, y], id) => ({ x, y, id }))
  });
}

// Fingers that land `apart` ms after each other and slide from one place to another.
async function gesture(page, from, to, { apart = 0, lift = true } = {}) {
  if (apart) {
    await page.touch('touchStart', from.slice(0, 1));
    await page.waitForTimeout(apart);
  }
  await page.touch('touchStart', from);
  for (let i = 1; i <= 10; i++) {
    await page.touch('touchMove', from.map(([x, y], n) => [x + (to[n][0] - x) * i / 10, y + (to[n][1] - y) * i / 10]));
  }
  if (lift) await page.touch('touchEnd');
}

const zoomed = page => page.evaluate(() => document.documentElement.classList.contains('zoomed'));
const box = page => page.locator('.deck-stage').boundingBox();
const slide = page => page.evaluate(() => Reveal.getIndices().h);
const OUT = [[[500, 450], [600, 450]], [[400, 450], [700, 450]]];
const settle = page => page.waitForTimeout(300);

test('pinching out magnifies what is between the fingers', async ({ page }) => {
  await open(page);
  const before = await box(page);
  await gesture(page, ...OUT);
  expect(await zoomed(page)).toBe(true);
  const after = await box(page), z = after.width / before.width;
  expect(z).toBeGreaterThan(2);
  // The point of the page that was under the middle of the fingers still is.
  const under = b => (550 - b.x) / b.width;
  expect(Math.abs(under(after) - under(before))).toBeLessThan(0.02);
  expect(await slide(page), 'the pinch was read as a swipe').toBe(0);
});

test('two fingers move a magnified slide around, as far as its edges', async ({ page }) => {
  await open(page);
  await gesture(page, ...OUT);
  const before = await box(page);
  await gesture(page, [[600, 400], [700, 400]], [[500, 350], [600, 350]]);
  const after = await box(page);
  expect(after.width).toBeCloseTo(before.width, 0);
  expect(before.x - after.x).toBeGreaterThan(70);
  expect(before.y - after.y).toBeGreaterThan(30);
  expect(await slide(page), 'moving it was read as a swipe').toBe(0);

  for (let i = 0; i < 3; i++) await gesture(page, [[300, 300], [400, 300]], [[1100, 800], [1200, 800]]);
  expect((await box(page)).x).toBeCloseTo(0, 0);
});

test('pinching in goes back to normal, and a hair over normal counts as normal', async ({ page }) => {
  await open(page);
  await gesture(page, ...OUT);
  expect(await zoomed(page)).toBe(true);
  await gesture(page, OUT[1], OUT[0]);
  await gesture(page, OUT[1], OUT[0]);
  expect(await zoomed(page)).toBe(false);
  await settle(page);
  expect((await box(page)).width).toBeCloseTo(1248, 0);

  await gesture(page, [[400, 450], [700, 450]], [[390, 450], [715, 450]]);
  expect(await zoomed(page)).toBe(false);
});

test('two contacts that did not land together, or a third, are a hand and not a pinch', async ({ page }) => {
  await open(page);
  await gesture(page, ...OUT, { apart: 400 });
  expect(await zoomed(page)).toBe(false);

  await gesture(page, [...OUT[0], [900, 800]], [...OUT[1], [900, 800]]);
  expect(await zoomed(page)).toBe(false);
});

test('a finger left behind by a pinch does not turn the page', async ({ page }) => {
  await open(page);
  await gesture(page, ...OUT, { lift: false });
  for (let x = 380; x >= 60; x -= 40) await page.touch('touchMove', [[x, 450]]);
  await page.touch('touchEnd');
  expect(await slide(page)).toBe(0);
  expect(await zoomed(page)).toBe(true);
});

test('one finger still turns the page, which zooms back out', async ({ page }) => {
  await open(page);
  await gesture(page, ...OUT);
  await gesture(page, [[900, 450]], [[400, 450]]);
  await expect.poll(() => slide(page)).toBe(1);
  expect(await zoomed(page)).toBe(false);
});

test('a control that is dragged on keeps its touches', async ({ page }) => {
  await open(page);
  await page.evaluate(() => Reveal.getCurrentSlide().setAttribute('data-prevent-swipe', ''));
  await gesture(page, ...OUT);
  expect(await zoomed(page)).toBe(false);
});
