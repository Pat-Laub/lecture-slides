# Developing lecture-slides

Notes for working on the extension itself. To use it, start with the [README](README.md).

## How the stage works

A deck is authored at 1248 x 702 and scaled to fit whatever viewport it lands
on by a single uniform transform. Nothing else is scaled: Reveal runs embedded
inside an inset content frame and does no scaling of its own, which is what
keeps layout and annotation coordinates identical on a laptop, a projector and
an iPad. On a narrow portrait phone the outer stage rotates, while Reveal
continues to see the same unrotated logical frame.

CSS `zoom` is deliberately never used to fit the stage. It cancels out against the fit transform
on desktop, so every desktop test and screenshot looks right, but iOS scales the
layout boxes without scaling the type with them and the deck renders full size
with glyphs at a fraction of their authored size.

## Changing the geometry

The geometry is `!default` throughout — `$deck-width`, `$deck-height`,
`$content-left/top/right/bottom`, `$rail-width`, `$artwork-inset`. The stylesheet
is the single source of truth: it publishes `--deck-width` / `--deck-height` on
the stage element and `deck-stage.html` reads them back, so the CSS box and
the fit transform cannot drift apart. `resized.qmd` is a fixture at 1920 x 1080
that holds them together.

## Printing

Press <kbd>⌘P</kbd>/<kbd>Ctrl+P</kbd> on the deck and choose "Save as PDF". The
deck loads its own `?print-pdf` view in a hidden frame and opens the print
dialog on that once the fonts and images are in, so each page is the whole
1248 × 702 stage -- rail, title artwork, slide backgrounds and footer included
-- rather than a screenshot of the browser window. Only the shortcut is caught;
the browser's File → Print menu still prints the screen.

`print-view.html` does the page composition, so a script that loads
`?print-pdf` in headless Chrome gets the same pages without asking for the
dialog.

## The overview grid

Reveal's own overview lays the deck out as a scaled 2-D map of live sections.
Each cell is therefore the whole authored canvas, and a fifty-slide deck is
fifty of them at once: on an iPad Pro that kills Safari's web process a few
seconds after the grid opens, every time, before you have scrolled anywhere.

So the stage can show pictures instead. A deck opts in with

```yaml
format:
  lecture-slides-revealjs:
    deck-thumbs: true
```

and then, if a directory sits beside the deck named after it with the final `.html` replaced by `.thumbs`, the grid button
and the Esc and O keys open a plain scroller of those images rather than
reveal's overview. No section is transformed, unloaded or touched, and
`loading="lazy"` leaves the browser decoding only the cards on screen. The
arrows and h/j/k/l move around it a card at a time, as they do reveal's. With
annotate's multiplex, every screen following the lecture opens and closes it
together.

    module-1-1.slides.html
    module-1-1.slides.thumbs/
        index.json          {"count": 50, "width": 520}
        001.jpg             one per slide, in document order
        002.jpg
        ...

`count` must equal the number of leaf `<section>` elements in the deck. The
images are addressed by position, so a directory that disagrees with the deck
is stale and would point every card at the wrong slide; the mismatch is
reported to the console and the live overview is used instead.

This is opt-in and the extension bakes nothing. Without the directory it
installs no panel and the overview behaves exactly as it did before, which is
what every fixture deck here does apart from the ones the thumbnail tests
stand a directory for. Consumers generate the images however suits them --
ACTL2131 runs `pdftoppm` over the print-pdf capture it already makes, which
gives one page per slide with the fragments revealed.

## Quarto 2

The same decks render with Quarto 1 and with Quarto 2 (`q2`, tested on 2.0.56),
and the tests run on both. A deck meant for both has to allow for `q2`:

- reading `a.` and `i.` lists as plain paragraphs
- ignoring `output-ext`, so a deck is always `name.html`
- refusing revealjs format extensions in its live preview; use
  `q2 preview --static`

## Layout

```
_extensions/Pat-Laub/lecture-slides/
    _extension.yml          the revealjs format and its baseline config
    deck-stage.html         puts the stage round the deck: the fit transform, F to fullscreen
    reveal-fixes.html       independent reveal.js patches, and zooming with Z, a double tap or a pinch
    browser-note.html       suggests Chrome or Firefox to Safari on a Mac, for ten seconds
    deck-thumbs.html        the overview grid, from baked slide images
    lecture-slides.scss     authoring geometry and structure, no branding
fixture-theme.scss          a plain theme layer, used by index.qmd
index.qmd                   the themed fixture the geometry tests measure
bare.qmd                    the same stage with no theme layer at all
resized.qmd                 the same stage at a different authored size
tests/                      Playwright, cross-browser
```

## Testing

```sh
npm install         # first time
npx playwright install chromium firefox webkit
npm run render      # quarto render, into docs/
npm test            # chromium, firefox, webkit
npm run render:q2   # the same decks from Quarto 2, into build/q2/
npm run test:q2     # the same tests, on those
```

Playwright's output goes to `build/test-results` (`scripts/buildpaths.js`;
`$BUILD_ROOT` overrides).

`tests/layout.spec.js` and `tests/overview.spec.js` assert the authored geometry
reached the content. `tests/bare-stage.spec.js` is the theme-neutrality
contract: the unthemed deck must lay out identically and carry no branding.
`tests/screenshots.spec.js` holds image baselines at six viewport sizes and
aspect ratios, including the portrait phone that rotates the stage — geometry
regressions do not fail assertions, so these are what catch a deck that
letterboxes wrongly or loses its rail.

Baselines are per-platform and only the darwin ones are committed, so the image
comparisons run on macOS in CI and the assertions run everywhere. See
`.github/workflows/ci.yml`.

## Releasing

Raise the version in `_extension.yml` and commit it, then run `release-extension`,
which tags the extension's folder on its own as `vX.Y.Z`. Projects pick the release up
with `update-extensions`.

## Note on extension resolution

Quarto looks for `_extensions/` from the project root down, and does **not**
walk above it. A sibling directory with its own `_quarto.yml` becomes its own
project and will not find an `_extensions/` in the parent — which is why every
consumer needs the extension inside its own tree, and why `bare.qmd` is part of
this project rather than a subproject.
