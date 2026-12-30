const { test, expect } = require('@playwright/test');

// Each printed page is the whole authored stage, laid out as the live deck is.

test('a slide background fills the stage on screen', async ({ page }) => {
  await page.goto('print.html#/print-coloured');
  await page.waitForFunction(() => window.Reveal && Reveal.isReady());
  const [stage, background] = await page.evaluate(() => ['.deck-stage', '.slide-background.present'].map(q => {
    const r = document.querySelector(q).getBoundingClientRect();
    return [r.left, r.top, r.width, r.height].map(Math.round);
  }));
  expect(background).toEqual(stage);
});

test.describe('the print view', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('print.html?print-pdf');
    await page.waitForFunction(() => document.querySelector('.pdf-page .deck-print-chrome'));
  });

  test('prints each slide on a page the size of the stage', async ({ page }) => {
    const pages = await page.evaluate(() => [...document.querySelectorAll('.pdf-page')].map(p => [p.offsetWidth, p.offsetHeight]));
    expect(pages.length).toBe(4);
    for (const size of pages) expect(size).toEqual([1248, 703]);
  });

  test('a slide background fills the printed page', async ({ page }) => {
    const sizes = await page.evaluate(() => {
      const bg = document.querySelector('.pdf-page:nth-child(2) .slide-background');
      return [bg.offsetLeft, bg.offsetTop, bg.offsetWidth, bg.offsetHeight];
    });
    expect(sizes).toEqual([0, 0, 1248, 703]);
  });

  test('each page prints its own footer, or else the deck footer', async ({ page }) => {
    const footers = await page.evaluate(() => [...document.querySelectorAll('.pdf-page')]
      .map(p => [...p.querySelectorAll('.footer')].filter(f => f.checkVisibility())
        .map(f => f.textContent.trim())));
    expect(footers.slice(1)).toEqual([["The deck’s footer"], ["This slide’s own footer."], []]);
  });

  test('pages keep the theme\'s background', async ({ page }) => {
    await page.addStyleTag({ content: 'html.reveal-print .pdf-page { background: rgb(20, 24, 27); }' });
    await expect(page.locator('.pdf-page').first()).toHaveCSS('background-color', 'rgb(20, 24, 27)');
  });
});

test('the print view draws no scrollbars on scrollable boxes', async ({ page }) => {
  await page.goto('print.html?print-pdf');
  await page.waitForFunction(() => document.querySelector('.pdf-page .deck-print-chrome'));
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.pdf-page')).scrollbarWidth)).toBe('none');
});
