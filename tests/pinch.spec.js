const { test, expect } = require('@playwright/test');

// Only Chromium can be sent two fingers at once. scripts/ipad_test.py and a real
// iPad are the check on Safari.
test.use({ hasTouch: true, viewport: { width: 1248, height: 936 } });

async function open(page) {
  await page.goto('index.html');
  await page.waitForFunction(() => window.Reveal && Reveal.isReady());
  const client = await page.context().newCDPSession(page);
  page.touch = (type, points = [], at = Date.now()) => client.send('Input.dispatchTouchEvent', {
    type, touchPoints: points.map(([x, y], id) => ({ x, y, id })), timestamp: at / 1000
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
// Until any zooming has finished.
const settle = page => page.evaluate(() => Promise.allSettled(document.getAnimations()
  .filter(animation => animation instanceof CSSTransition).map(animation => animation.finished)));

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

test('one finger moves a magnified slide, and turns the page of a whole one', async ({ page }) => {
  await open(page);
  await gesture(page, ...OUT);
  const before = await box(page);
  await gesture(page, [[700, 450]], [[600, 400]]);
  const after = await box(page);
  expect(before.x - after.x).toBeGreaterThan(70);
  expect(before.y - after.y).toBeGreaterThan(30);
  for (let i = 0; i < 4; i++) await gesture(page, [[1000, 450]], [[200, 450]]);
  expect(await slide(page), 'moving it was read as a swipe').toBe(0);
  expect(await zoomed(page)).toBe(true);
  // Past the edge there is nothing to drag back through.
  const edge = await box(page);
  await gesture(page, [[600, 450]], [[700, 450]]);
  expect((await box(page)).x - edge.x).toBeGreaterThan(70);

  await page.keyboard.press('z');
  await gesture(page, [[900, 450]], [[400, 450]]);
  await expect.poll(() => slide(page)).toBe(1);
});

test('the finger a pinch leaves behind moves the slide', async ({ page }) => {
  await open(page);
  await gesture(page, ...OUT, { lift: false });
  await page.touch('touchMove', [[400, 450]]);
  const before = await box(page);
  for (let y = 440; y >= 340; y -= 10) await page.touch('touchMove', [[400, y]]);
  await page.touch('touchEnd');
  expect(before.y - (await box(page)).y).toBeGreaterThan(70);
});

// Stamped with its own times, so that a busy computer cannot turn two quick
// taps into two slow ones.
async function tap(page, x, y, at = Date.now()) {
  await page.touch('touchStart', [[x, y]], at);
  await page.touch('touchEnd', [], at + 50);
  return at;
}

async function doubleTap(page, [x, y], [x2, y2] = [x, y]) {
  await tap(page, x2, y2, await tap(page, x, y) + 150);
}

test('a double tap shows the whole slide again, and one tap does not', async ({ page }) => {
  await open(page);
  await gesture(page, ...OUT);
  await tap(page, 600, 450);
  await page.waitForTimeout(700);
  await tap(page, 600, 450);
  await page.waitForTimeout(700);
  await doubleTap(page, [300, 450], [900, 450]);
  expect(await zoomed(page)).toBe(true);
  await page.waitForTimeout(700);
  await doubleTap(page, [600, 450], [605, 452]);
  expect(await zoomed(page)).toBe(false);
  await settle(page);
  expect((await box(page)).width).toBeCloseTo(1248, 0);
  expect(await slide(page)).toBe(0);
});

test('a double tap on a whole slide magnifies the spot, as Z does there', async ({ page }) => {
  await open(page);
  await page.mouse.move(400, 350);
  await page.keyboard.press('z');
  await settle(page);
  const z = await box(page);
  await page.keyboard.press('z');
  await settle(page);
  await page.mouse.move(900, 700);

  await tap(page, 400, 350);
  await page.waitForTimeout(700);
  await tap(page, 400, 350);
  expect(await zoomed(page), 'one tap magnified it').toBe(false);
  await page.waitForTimeout(700);
  await doubleTap(page, [400, 350]);
  expect(await zoomed(page)).toBe(true);
  await settle(page);
  expect(await box(page)).toEqual(z);
  expect(await slide(page)).toBe(0);

  await page.waitForTimeout(200);
  await doubleTap(page, [600, 450]);
  expect(await zoomed(page)).toBe(false);
});

test('a double tap on what a tap opens for typing closes it and zooms', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const code = document.createElement('code');
    code.style.cssText = 'position: absolute; inset: 0; z-index: 99';
    code.onclick = () => { code.contentEditable = true; code.focus(); };
    code.onblur = () => code.removeAttribute('contenteditable');
    Reveal.getCurrentSlide().append(code);
  });
  const typing = () => page.evaluate(() => document.activeElement.isContentEditable);
  let first = await tap(page, 600, 450);
  await expect.poll(typing).toBe(true);
  await tap(page, 600, 450, first + 150);
  await expect.poll(typing).toBe(false);
  expect(await zoomed(page)).toBe(true);
  await page.keyboard.press('z');
  await settle(page);

  await gesture(page, ...OUT);
  first = await tap(page, 600, 450);
  await expect.poll(typing).toBe(true);
  await tap(page, 600, 450, first + 150);
  await expect.poll(typing).toBe(false);
  expect(await zoomed(page)).toBe(false);

  // Once it is open, a double tap is the text's own.
  await settle(page);
  await gesture(page, ...OUT);
  await tap(page, 600, 450);
  await expect.poll(typing).toBe(true);
  await page.waitForTimeout(700);
  await doubleTap(page, [600, 450]);
  expect(await typing()).toBe(true);
  expect(await zoomed(page)).toBe(true);
});

test('the keyboard waits until a second tap would be too late', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    window.ongesturestart = null; // as on an iPad
    const code = document.createElement('code');
    code.style.cssText = 'position: absolute; inset: 0; z-index: 99';
    code.onclick = () => { code.contentEditable = true; code.focus(); };
    window.modes = [];
    new MutationObserver(() => modes.push(code.inputMode)).observe(code, { attributeFilter: ['inputmode'] });
    Reveal.getCurrentSlide().append(code);
  });
  await tap(page, 600, 450);
  await expect.poll(() => page.evaluate(() => modes)).toEqual(['none', '']);
  expect(await page.evaluate(() => document.activeElement.isContentEditable)).toBe(true);
});

test('a double tap on a button is two presses of it', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const button = document.createElement('button');
    button.style.cssText = 'position: absolute; inset: 0; z-index: 99';
    button.onclick = () => { window.presses = (window.presses || 0) + 1; };
    Reveal.getCurrentSlide().append(button);
  });
  const presses = () => page.evaluate(() => window.presses);
  await doubleTap(page, [600, 450]);
  await expect.poll(presses).toBe(2);
  expect(await zoomed(page)).toBe(false);
  await gesture(page, ...OUT);
  await doubleTap(page, [600, 450]);
  await expect.poll(presses).toBe(4);
  expect(await zoomed(page)).toBe(true);
});

test('a double tap on a video magnifies it, unless it has controls', async ({ page }) => {
  await open(page);
  await page.evaluate(() => Reveal.getCurrentSlide().insertAdjacentHTML('beforeend',
    '<video controls style="position: absolute; inset: 0; width: 100%; height: 100%; z-index: 99"></video>'));
  await doubleTap(page, [600, 450]);
  expect(await zoomed(page)).toBe(false);
  await page.waitForTimeout(700);
  await page.locator('video').evaluate(el => { el.controls = false; });
  await doubleTap(page, [600, 450]);
  expect(await zoomed(page)).toBe(true);
});

test('a finger on long output scrolls it, and not the slide', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    Reveal.getCurrentSlide().insertAdjacentHTML('beforeend',
      '<div class="long" style="position: absolute; inset: 0; z-index: 99; overflow: auto"><div style="height: 5000px"></div></div>');
  });
  await gesture(page, ...OUT);
  const before = await box(page);
  await gesture(page, [[600, 600]], [[600, 300]]);
  await expect.poll(() => page.locator('.long').evaluate(el => el.scrollTop)).toBeGreaterThan(50);
  expect(await box(page)).toEqual(before);
});

// No browser here can be sent a pencil, so these events are made in the page.
test('a hand resting on a magnified slide does not move it while the pencil is in use', async ({ page }) => {
  await open(page);
  await gesture(page, ...OUT);
  const moved = await page.evaluate(async () => {
    const stage = document.querySelector('.deck-stage');
    const send = (type, changed, touches = changed) => stage.dispatchEvent(Object.assign(
      new Event(type, { bubbles: true, cancelable: true }), { changedTouches: changed, touches }));
    const palm = x => ({ clientX: x, clientY: 500, touchType: 'direct' });
    const pencil = { clientX: 300, clientY: 300, touchType: 'stylus' };
    const drag = () => { for (let x = 700; x >= 600; x -= 20) send('touchmove', [palm(x)]); };
    const during = act => { const from = stage.style.translate; act(); return stage.style.translate !== from; };
    const rest = during(() => { send('touchstart', [palm(700)]); drag(); });
    const writing = during(() => {
      send('touchstart', [pencil], [palm(600), pencil]);
      send('touchend', [pencil], [palm(600)]);
      drag();
    });
    send('touchend', [palm(600)], []);
    const between = during(() => { send('touchstart', [palm(700)]); drag(); send('touchend', [palm(600)], []); });
    await new Promise(done => setTimeout(done, 1100));
    const after = during(() => { send('touchstart', [palm(700)]); drag(); send('touchend', [palm(600)], []); });
    return { rest, writing, between, after };
  });
  expect(moved).toEqual({ rest: true, writing: false, between: false, after: true });
});

test('a control that is dragged on keeps its touches', async ({ page }) => {
  await open(page);
  await page.evaluate(() => Reveal.getCurrentSlide().setAttribute('data-prevent-swipe', ''));
  await gesture(page, ...OUT);
  expect(await zoomed(page)).toBe(false);

  await page.mouse.move(600, 450);
  await page.keyboard.press('z');
  await settle(page);
  const before = await box(page);
  await page.evaluate(() => {
    Reveal.getCurrentSlide().addEventListener('pointermove', () => { window.dragged = true; });
  });
  await gesture(page, [[700, 450]], [[600, 400]]);
  expect(await page.evaluate(() => window.dragged)).toBe(true);
  expect(await box(page)).toEqual(before);
});
