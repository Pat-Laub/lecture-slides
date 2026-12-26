const { test, expect } = require('@playwright/test');

// The stage draws the page furniture but owns none of its colour. A deck that
// loads the format extension and no theme layer must still lay out in authored
// units, and must come out unbranded -- that is the contract an unbranded
// consumer (scribble) relies on.

const BARE = 'bare.html';
const THEMED = 'index.html';

async function geometry(page) {
  await page.waitForFunction(() => window.Reveal && Reveal.isReady());
  return page.evaluate(() => {
    const stage = document.querySelector('[data-deck-stage]');
    const reveal = document.querySelector('.reveal');
    const paint = element => {
      const style = getComputedStyle(element);
      return { background: style.backgroundColor, image: style.backgroundImage };
    };
    return {
      stage: [stage.offsetWidth, stage.offsetHeight],
      content: [reveal.offsetWidth, reveal.offsetHeight],
      inset: [reveal.offsetLeft, reveal.offsetTop],
      rootFontSize: parseFloat(getComputedStyle(reveal).fontSize),
      rail: paint(document.querySelector('[data-deck-stage]')) &&
        (() => {
          const style = getComputedStyle(stage, '::after');
          return { background: style.backgroundColor, width: style.width };
        })(),
      artwork: (() => {
        const style = getComputedStyle(stage, '::before');
        return { image: style.backgroundImage };
      })()
    };
  });
}

test('the bare stage lays out in the same authored units as a themed deck', async ({ page }) => {
  await page.goto(BARE);
  const bare = await geometry(page);
  await page.goto(THEMED);
  const themed = await geometry(page);

  expect(bare.stage).toEqual([3744, 2106]);
  expect(bare.stage).toEqual(themed.stage);
  expect(bare.content).toEqual(themed.content);
  expect(bare.inset).toEqual(themed.inset);
  expect(bare.rootFontSize).toBeCloseTo(themed.rootFontSize, 0);
  // The rail is page furniture, so it occupies its width either way; only its
  // colour is the theme's business.
  expect(bare.rail.width).toBe(themed.rail.width);
});

test('the bare stage carries no branding', async ({ page }) => {
  await page.goto(BARE);
  const bare = await geometry(page);
  // `transparent` computes to rgba(0, 0, 0, 0).
  expect(bare.rail.background).toBe('rgba(0, 0, 0, 0)');
  expect(bare.artwork.image).toBe('none');
});

test('the themed deck does carry the branding', async ({ page }) => {
  await page.goto(THEMED);
  const themed = await geometry(page);
  expect(themed.rail.background).toBe('rgb(47, 111, 143)');
  expect(themed.artwork.image).toContain('svg');
});

// The stylesheet is the single source of truth for the authored page: it
// publishes --deck-width / --deck-height on the stage and deck-stage.html
// reads them back. Before that they were independent constants, so overriding
// the SCSS moved the CSS box while the fit transform kept scaling the old
// rectangle -- a deck that letterboxes wrongly with every assertion still green.
test('overriding the authored size moves the box and the transform together', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto('resized.html');
  await page.waitForFunction(() => window.Reveal && Reveal.isReady());

  const measured = await page.evaluate(() => {
    const stage = document.querySelector('[data-deck-stage]');
    const style = getComputedStyle(stage);
    return {
      authored: [stage.offsetWidth, stage.offsetHeight],
      custom: [
        parseFloat(style.getPropertyValue('--deck-width')),
        parseFloat(style.getPropertyValue('--deck-height'))
      ],
      // What the fit calculation believes the page is: at a scale of 1 the
      // rectangle it fits is exactly the authored page.
      fitAt: stage.deckFitForViewport(1920, 1080)
    };
  });

  expect(measured.authored).toEqual([1920, 1080]);
  expect(measured.custom).toEqual([1920, 1080]);
  // A viewport exactly the authored size must come out at scale 1: that only
  // holds if the transform is fitting the same rectangle the CSS box drew.
  expect(measured.fitAt.scale).toBeCloseTo(1, 3);
  expect(measured.fitAt.rotate).toBe(false);

  // And it still fills the viewport it is actually given.
  const box = await page.locator('[data-deck-stage]').boundingBox();
  expect(box.width / box.height).toBeCloseTo(16 / 9, 2);
  expect(Math.max(box.width / 1440, box.height / 900)).toBeCloseTo(1, 2);
  await context.close();
});

// Quarto's own footer CSS is absolute pixels chosen for a deck a third of this
// one's size, so an unstyled footer reads as a third of the intended type.
test('a slide footer is legible on the authored canvas', async ({ page }) => {
  await page.goto(BARE + '#/bare-footer');
  await page.waitForFunction(() => window.Reveal && Reveal.isReady());

  const fontSize = await page.evaluate(() => parseFloat(getComputedStyle(
    document.querySelector('.reveal .present > .footer')).fontSize));
  const rootFontSize = await page.evaluate(
    () => parseFloat(getComputedStyle(document.querySelector('.reveal')).fontSize)
  );
  expect(fontSize / rootFontSize).toBeCloseTo(18 / 28, 2);

  // Centred on the whole page, not on the inset frame Reveal itself occupies.
  const { footer, stage } = await page.evaluate(() => {
    const box = el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right }; };
    return {
      footer: box(document.querySelector('.reveal .present > .footer')),
      stage: box(document.querySelector('[data-deck-stage]'))
    };
  });
  expect((footer.left + footer.right) / 2).toBeCloseTo((stage.left + stage.right) / 2, 0);
  expect(footer.left).toBeGreaterThanOrEqual(stage.left - 1);
  expect(footer.right).toBeLessThanOrEqual(stage.right + 1);
});

// Quarto's footer is a viewport-fixed clone, which in overview would float
// over the whole grid instead of belonging to a card.
test('a slide footer sits inside its own card in overview', async ({ page }) => {
  await page.goto(BARE + '#/bare-footer');
  await page.waitForFunction(() => window.Reveal && Reveal.isReady());
  await page.evaluate(() => Reveal.toggleOverview(true));
  await page.waitForFunction(() => document.querySelector('.reveal.overview'));
  await page.waitForTimeout(500);

  const geometry = await page.evaluate(() => {
    const clones = [...document.querySelectorAll('.reveal > .footer')]
      .filter(el => el.textContent.trim() && getComputedStyle(el).display !== 'none');
    const section = document.querySelector('.reveal .slides section:not(.stack).present');
    const footer = [...section.querySelectorAll(':scope > .footer')]
      .find(el => getComputedStyle(el).display !== 'none');
    if (!footer) return { visibleClones: clones.length, footer: null };
    // Measure where the text lands, in page pixels. Comparing the footer's own
    // CSS box against the card's proves nothing: a card's children are zoomed,
    // so equal declared values are not equal painted ones.
    const card = getComputedStyle(section, '::before');
    const px = v => parseFloat(v);
    const secBox = section.getBoundingClientRect();
    const scale = secBox.width / px(getComputedStyle(section).width);
    const range = document.createRange();
    range.selectNodeContents(footer);
    const text = range.getBoundingClientRect();
    return {
      visibleClones: clones.length,
      textCentre: (text.left + text.right) / 2,
      textBottom: text.bottom,
      cardCentre: secBox.left + (px(card.left) + px(card.width) / 2) * scale,
      cardBottom: secBox.top + (px(card.top) + px(card.height)) * scale,
      cardWidth: px(card.width) * scale
    };
  });

  expect(geometry.visibleClones).toBe(0);
  // Within a thousandth of the card's width of its centre line.
  expect(Math.abs(geometry.textCentre - geometry.cardCentre))
    .toBeLessThan(geometry.cardWidth / 1000);
  // Inside the card, not hanging below it.
  expect(geometry.textBottom).toBeLessThan(geometry.cardBottom);
  expect(geometry.cardBottom - geometry.textBottom).toBeLessThan(geometry.cardWidth / 20);
});

const footers = page => page.evaluate(() => [...document.querySelectorAll('.footer')]
  .filter(el => el.textContent.trim() && el.checkVisibility({ visibilityProperty: true }))
  .map(el => el.textContent.trim()));
const go = (page, id) => page.evaluate(id =>
  Reveal.slide(Reveal.getIndices(document.getElementById(id)).h), id);

test('a slide footer shows on its own slide only', async ({ page }) => {
  await page.goto(BARE + '#/bare-footer');
  await page.waitForFunction(() => window.Reveal && Reveal.isReady());
  expect(await footers(page)).toEqual(['Source: a reference given in passing, not part of the argument.']);
  await go(page, 'bare-no-footer');
  expect(await footers(page)).toEqual([]);
  await go(page, 'bare-footer-2');
  expect(await footers(page)).toEqual(['Source: a second reference.']);
});

test('the deck footer gives way to a slide with its own, or with none', async ({ page }) => {
  await page.goto('print.html#/print-own-footer');
  await page.waitForFunction(() => window.Reveal && Reveal.isReady());
  expect(await footers(page)).toEqual(['This slide’s own footer.']);
  await go(page, 'print-coloured');
  expect(await footers(page)).toEqual(['The deck’s footer']);
  await go(page, 'print-no-footer');
  expect(await footers(page)).toEqual([]);
});

// Folding is for the web page: a click on a slide goes to whoever is presenting.
test('folded code takes no room on a slide, and long output stays on it', async ({ page }) => {
  await page.goto(BARE + '#/bare-code');
  await page.waitForFunction(() => window.Reveal && Reveal.isReady());
  const [fold, output] = await page.locator('#bare-code').evaluate(slide =>
    ['.code-fold', '.cell-output'].map(name => slide.querySelector(name).offsetHeight));
  expect(fold).toBe(0);
  expect(output).toBeLessThanOrEqual(1845);
});

// Quarto writes a plot's size in pixels, for a slide 1050 wide.
test('a plot from code is as wide as on an ordinary slide', async ({ page }) => {
  await page.goto(BARE + '#/bare-plot');
  await page.waitForFunction(() => window.Reveal && Reveal.isReady());
  const share = await page.locator('#bare-plot').evaluate(slide =>
    slide.querySelector('img').getBoundingClientRect().width / slide.getBoundingClientRect().width);
  expect(share).toBeCloseTo(0.5, 1);
});
