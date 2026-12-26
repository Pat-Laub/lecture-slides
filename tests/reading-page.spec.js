const { test, expect } = require('@playwright/test');

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

const columns = (page, id) => page.locator(`section#${id} .column`).evaluateAll(
  cols => cols.map(c => {
    const r = c.getBoundingClientRect();
    return { left: r.left, top: r.top, bottom: r.bottom, width: r.width };
  }));

test('nothing makes a page wider than a phone', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto('reading.html');
  await expect(page.locator('.katex').first()).toBeAttached();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBe(PHONE.width);
});

test('columns sit side by side on a desktop and stack on a phone', async ({ page }) => {
  await page.goto('reading.html');
  await page.setViewportSize(DESKTOP);
  let [a, b] = await columns(page, 'columns');
  expect(b.left).toBeGreaterThan(a.left);
  expect(b.top).toBeLessThan(a.bottom);
  expect(b.width / a.width).toBeCloseTo(70 / 30, 0);

  await page.setViewportSize(PHONE);
  [a, b] = await columns(page, 'columns');
  expect(b.top).toBeGreaterThanOrEqual(a.bottom);
  expect(a.width).toBeCloseTo(b.width, 0);
});

test('a column too narrow for its code goes under the others', async ({ page }) => {
  await page.goto('reading.html');
  await page.setViewportSize(DESKTOP);
  const [a, b] = await columns(page, 'wide-code');
  expect(b.top).toBeGreaterThanOrEqual(a.bottom);
  const clipped = await page.locator('section#wide-code pre').evaluate(p => p.scrollWidth - p.clientWidth);
  expect(clipped).toBeLessThanOrEqual(0);
});

test('spaces added by hand to a slide leave no gap', async ({ page }) => {
  await page.goto('reading.html');
  const gaps = await page.locator('section#spaces p', { hasText: /\w/ }).evaluateAll(
    ps => ps.slice(1).map((p, i) => p.getBoundingClientRect().top - ps[i].getBoundingClientRect().bottom));
  expect(gaps).toHaveLength(3);
  for (const gap of gaps) expect(gap).toBeCloseTo(gaps[0], 0);
});

// Where the middle of each column's content is, as text alone is shorter than its column.
const middles = (page, id) => page.locator(`section#${id} .column`).evaluateAll(
  cols => cols.map(c => {
    const boxes = [...c.children].filter(e => e.textContent.trim() || e.querySelector('img')).map(e => e.getBoundingClientRect());
    return (boxes[0].top + boxes.at(-1).bottom) / 2;
  }));

for (const id of ['blank-above', 'picture'])
  test(`a short column is centred: ${id}`, async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto('reading.html');
    const [a, b] = await middles(page, id);
    expect(Math.abs(a - b)).toBeLessThan(12);
  });

test('two columns of text line up at the top', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await page.goto('reading.html');
  const [a, b] = await page.locator('section#texts .column strong').evaluateAll(
    els => els.map(e => e.getBoundingClientRect().top));
  expect(a).toBeCloseTo(b, 0);
});

test('titles repeated from slide to slide appear once', async ({ page }) => {
  await page.goto('reading.html');
  const titles = await page.locator('main h2').allTextContents();
  expect(titles.slice(-3)).toEqual(['Repeated title', 'Next title', 'Title on both']);
  // Quarto 2 makes its contents list before the filter runs.
  if (!process.env.DECKS) await expect(page.locator('#TOC a', { hasText: 'Repeated title' })).toHaveCount(1);
  for (const id of ['second', 'third', 'blank']) await expect(page.locator(`#${id}`)).toHaveCount(1);
});
