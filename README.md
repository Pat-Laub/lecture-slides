# lecture-slides

Lecture slides for Quarto that look the same on every screen.

![Moving through a deck, then opening the grid of all its slides and picking one](images/demo.gif)

Each slide is a fixed 16:9 page, which is scaled as a whole to fit the window. If it fits
on your laptop, it fits on the projector, on an iPad and on a student's phone.

![The same slide on a laptop, a tablet and a phone](images/every-screen.png)

## Getting started

In your project's folder, run

```sh
quarto add Pat-Laub/lecture-slides
```

and choose the format at the top of your `.qmd` file:

```yaml
format: lecture-slides-revealjs
```

Then preview it, giving the format's whole name:

```sh
quarto preview lecture.qmd --to lecture-slides-revealjs
```

## Keys

| Key | Does |
| --- | --- |
| <kbd>F</kbd> | Fullscreen |
| <kbd>O</kbd> or <kbd>Esc</kbd> | Show all the slides |
| <kbd>Z</kbd> | Zoom in (or double tap, or pinch) |
| <kbd>⌘P</kbd> / <kbd>Ctrl+P</kbd> | Save the slides as a PDF |

Use the keys to print, as the browser's File → Print menu only prints the screen.

## Options

All of these are off unless you ask for them:

```yaml
format:
  lecture-slides-revealjs:
    stage-chrome: auto-hide   # show the buttons only while the mouse moves
    progress-pop: true        # show the slide number briefly after each change
    deck-thumbs: true         # use pictures for the grid of slides
```

- **`stage-chrome: auto-hide`** suits a talk driven from a clicker. Touch screens always
  show the buttons.
- **`deck-thumbs`** helps long decks, which can crash Safari on an iPad when it shows
  every slide at once. You supply the pictures:
  [here is how](DEVELOPING.md#the-overview-grid).

## Adding your own look

The slides are plain white until you add a theme:

```yaml
format:
  lecture-slides-revealjs:
    theme: my-theme.scss
```

```scss
/*-- scss:defaults --*/
$stage-rail-background: #2f6f8f;            // the strip down the right-hand side
$stage-artwork-image: url("artwork.svg");   // behind the title slide
$stage-overview-bg: #e8e9e9;                // behind the grid of slides
```

Fonts and heading styles are the theme's to choose too.
[unsw-theme](https://github.com/Pat-Laub/unsw-theme) is a complete example.

## Goes well with

- [annotate](https://github.com/Pat-Laub/annotate), to draw on the slides
- [lecture-webpages](https://github.com/Pat-Laub/lecture-webpages), to publish the same
  lecture as a web page

Working on lecture-slides itself? See [DEVELOPING.md](DEVELOPING.md).
