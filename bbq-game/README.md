# Balcony BBQ (על האש)

A 3D browser game about running a barbecue on a city balcony at night. Grill fast, grill well, and
serve your guests before they lose patience and leave.

## Play

Open `play.html` in a browser. It is one self-contained file: no server, no downloads.

- Tap a tray to put meat on the grill, or drag it to a burner of your choice.
- Tap the meat to flip it, and tap again to move it to the board. Aim for the green zone on the ring.
- Every guest orders one dish, a pita or a plate, and maybe a soda. Tap the pita basket or the plates to
  start one, then tap what the slip asks for: tahini, salad, pickles, onions, matbucha. Tap again to take
  it out. A pita holds one kind of meat, a plate up to three pieces. Everything goes
  to the chosen dish, the one with the yellow ring. Tap another dish to choose it. Tap the chosen dish
  again to take the last piece of meat out. Meat that does not fit waits on the board.
- Tap the sodas and one flies straight to the guest who asked for it.
- Tap a guest to serve everything on the board that fits. A dish must match its slip exactly.
- The three knobs set the heat of each burner pair. Hotter is faster, but burns sooner and flares up more.
- Tap flames to put them out. Tap the dog before it steals from the board. Burnt meat goes to the dog.
- Lose three guests and the night is over.

On a phone, hold it upright or sideways. Upright has its own layout, with everything in one column. Both thumbs work at
once, a tap that just misses counts for the nearest thing, and the graphics get simpler if the phone cannot keep up.

Keys: arrows and `Enter` reach everything. Shortcuts: `1`-`6` meat, `Q` pita, `A` plate, `W E R T Y` fillings, `U` soda, `Z X C V` guests, `Space` fire and dog, `P` pause, `M` sound, `N` music.

## Develop

Needs [Bun](https://bun.sh).

    bun install
    bun run dev     # http://localhost:5199, rebuilds on change
    bun test        # cooking and scoring rules
    bun run build   # writes play.html; commit it with the change

| File | What is in it |
| --- | --- |
| `src/rules.js` | Cooking, quality, orders and payment. Pure functions, tested. |
| `src/levels.js` | Nights, guest types and upgrades. Balance the game here. |
| `src/game.js` | One night: guests, grill, board, dog, flare-ups. |
| `src/layout.js` | Where things stand on a wide screen and on an upright phone, and the camera for the phone. |
| `src/world.js`, `grill.js`, `meat.js`, `people.js` | The 3D models, all built in code. |
| `src/ui.js`, `style.css` | HUD, order slips, menus. |
| `src/audio.js` | Synthesised sound effects. |
| `src/music.js` | The background music: a bossa nova, played live by a small synthesised band. |

There are no image or sound files. Fonts are Karantina and Rubik (SIL Open Font License).
