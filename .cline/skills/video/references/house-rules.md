# House rules for a code-rendered film

Loaded before Phase 2. The rules on words and on the picture were learned from what a user sent
back over one film's long revision, and they are the ones a model breaks first. The rest are the defaults a model falls into when nothing stops it. A brief may overrule any of them for
its own film, saying why.

## The picture

1. The picture carries the idea, and the words name what the picture shows. A list, a chart or an
   interface card laid over the world is a diagram, not a film. Use one only where the brief asks
   for it.
2. Fill the frame. The world runs to the edges; a small object in a field of empty space shrinks the
   stakes. When the film pulls back, the viewer should feel the scale, not lose it.
3. Each act has its own lens: dive, orbit, tilt, push in, pull out, rotate the world. No two
   consecutive beats should look alike.
4. The villain has a visible form, such as a colour, a pressure, a tangle or a clock, that the
   viewer can point at. The turn changes that form on screen.
5. Order reads as control. The resolved world is structured and geometric, with direct lines moving
   with purpose, and it keeps the same scale and complexity as the chaos it replaced. Soft, random
   or ethereal reads as weak.
6. A vision, not a demo, unless the brief says the film is a demo.
7. Every film has two or three signature moments, planned first and proven in a test clip.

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
| Camera | A storyteller: it travels, dives and turns between lines, and settles while a line lands. Smooth enough that the viewer never loses their place |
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

Sound is in the first full cut. A silent cut hides what the film means, and the user judges a film
by how it plays. Any film published outside the team uses licensed or original audio. A temp track
is labelled temp in the delivery note until it is replaced.
