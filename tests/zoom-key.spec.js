const { test, expect } = require('@playwright/test');

const zoomed = page => page.evaluate(() => document.documentElement.classList.contains('zoomed'));

// Where the stage is heading, whatever the transition has reached.
const target = page => page.locator('.deck-stage').evaluate(stage => {
  const [x, y = 0] = stage.style.translate.split(' ');  // '0px 0px' reads back as '0px'
  return [stage.style.scale, x, y].map(parseFloat);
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

  test('nothing beyond the page is ever shown, and what is over the stage stays put', async ({ page }) => {
    await open(page);
    await page.mouse.move(5, 5);
    await page.keyboard.press('z');
    expect(await target(page)).toEqual([2, 0, 0]);
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
    expect(await target(page)).toEqual([2, 0, 0]);
    const box = await page.locator('.deck-overlay').boundingBox();
    expect(box.width).toBeCloseTo(1440, 0);
    expect(box.x).toBeCloseTo(0, 0);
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

  test('typing on a magnified slide keeps its arrows and Esc', async ({ page }) => {
    await open(page);
    await page.keyboard.press('z');
    const before = await target(page);
    await page.evaluate(() => {
      for (const html of ['<code contenteditable>1 + 1</code>', '<textarea>1 + 1</textarea>']) {
        Reveal.getCurrentSlide().insertAdjacentHTML('beforeend', html);
        Reveal.getCurrentSlide().lastElementChild.addEventListener('keydown', e => {
          e.stopPropagation();
          (window.typed ??= []).push(e.key, e.defaultPrevented);
        });
      }
    });
    for (const field of ['code[contenteditable]', 'textarea']) {
      await page.locator(`section.present ${field}`).last().evaluate(el => el.focus({ preventScroll: true }));
      for (const key of ['ArrowRight', 'ArrowDown', 'Escape']) await page.keyboard.press(key);
    }
    const keys = ['ArrowRight', false, 'ArrowDown', false, 'Escape', false];
    expect(await page.evaluate(() => window.typed)).toEqual([...keys, ...keys]);
    expect(await target(page)).toEqual(before);
  });
});
