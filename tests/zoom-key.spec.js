const { test, expect } = require('@playwright/test');

const zoomed = page => page.evaluate(() => document.documentElement.classList.contains('zoomed'));

// Where the page is heading, whatever the transition has reached.
const target = page => page.evaluate(() => {
  const m = new DOMMatrix(document.body.style.transform);
  return [m.a, m.e, m.f];
});
const MODIFIER = process.platform === 'linux' ? 'Control' : 'Alt';

async function open(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('index.html');
  await page.waitForFunction(() => window.Reveal && Reveal.isReady());
  await page.mouse.move(400, 300);
}

test.describe('Z zooms at the pointer', () => {
  test('Z zooms in and Z again zooms out', async ({ page }) => {
    await open(page);
    await page.keyboard.press('z');
    await expect.poll(() => zoomed(page)).toBe(true);
    await page.keyboard.press('z');
    await expect.poll(() => zoomed(page)).toBe(false);
  });

  test('changing slide zooms back out', async ({ page }) => {
    await open(page);
    await page.keyboard.press('z');
    await expect.poll(() => zoomed(page)).toBe(true);
    await page.evaluate(() => Reveal.next());
    await expect.poll(() => zoomed(page)).toBe(false);
  });

  test('Alt-click zooms in and out too, bringing the pointer to the centre', async ({ page }) => {
    await open(page);
    const click = async () => {
      await page.keyboard.down(MODIFIER);
      await page.mouse.click(400, 300);
      await page.keyboard.up(MODIFIER);
    };
    await click();
    expect(await zoomed(page)).toBe(true);
    // scale(2) about (400, 300), moved to the middle of 1440 x 900.
    expect(await target(page)).toEqual([2, 720 - 800, 450 - 600]);
    await click();
    expect(await zoomed(page)).toBe(false);
  });

  test('the arrows pan a magnified slide, and Esc only leaves the zoom', async ({ page }) => {
    await open(page);
    await page.keyboard.press('z');
    const [, x, y] = await target(page);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    const [, panX, panY] = await target(page);
    expect(panX).toBeLessThan(x);
    expect(panY).toBeLessThan(y);
    expect(await page.evaluate(() => Reveal.getIndices().h)).toBe(0);
    await page.keyboard.press('Escape');
    expect(await zoomed(page)).toBe(false);
    expect(await page.evaluate(() => Reveal.isOverview())).toBe(false);
  });
});
