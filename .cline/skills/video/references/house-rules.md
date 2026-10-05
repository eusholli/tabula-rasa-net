# House rules for a code-rendered film

Loaded before Phase 2. The rules on words were learned from drafts a user sent back, and they are
the ones a model breaks first. The rest are the defaults a model falls into when nothing stops it.

## Words on screen

1. A new line lands only when the picture is still or drifting slowly, never in the middle of a
   move. `review_film.py` measures this and fails the film when it is broken.
2. No move stops to show text. The picture keeps its own rhythm; the line waits for a still moment.
3. A line already on screen may stay while the picture moves.
4. Each line gets a short pause after it has been read before the next move starts. Allow about
   one second per five words, then half a second.
5. One caption colour for the whole film unless the brief names a second one and says why.
6. Every line reads at phone width (`phone.png`, 360 px). If it does not, it is too small or too
   long.

## Motion, by class of object

| Class | Behaviour |
|---|---|
| Small controls, toggles, cursors | Quick, a hair of overshoot at most |
| Panels, cards, containers | A controlled settle, no bounce |
| Camera | Slow enough that the viewer never loses their place; nearly invisible |
| Headlines | A fast entrance, then a stable hold long enough to read |
| Characters, mascots | Visible overshoot is allowed, and should look deliberate |

If everything overshoots, nothing looks precise. After every move, ask where the viewer should look
next; if the answer is unclear, the move is decoration.

## Banned defaults

- A title centred on a gradient.
- Everything fading in.
- Labels in the corners and frame borders, the giveaways of a generated film.
- Glows on interface chrome, generic particle bursts, bouncy easing on type.
- A beat of more than four seconds where nothing new happens, unless the brief asks for the hold.
- A drawn imitation of the product's interface where a real screenshot exists.

## Assets

The film shows the real logo, the real product and real figures with a source. A figure on screen
follows the evidence rules like a figure in a document. A missing asset stops the work and becomes
a question to the user.

## Audio

Any film published outside the team uses licensed or original audio. A temp track is labelled temp
in the delivery note until it is replaced.
