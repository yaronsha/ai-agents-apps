# Balcony BBQ (על האש)

A 3D browser game about running a barbecue on a city balcony at night. Grill fast, grill well, and
serve your guests before they lose patience and leave.

## Play

Open `play.html` in a browser. It is one self-contained file: no server, no downloads.

- Tap a tray to put meat on the grill, or drag it to a burner of your choice.
- Tap the meat to flip it, and tap again to move it to the board. Aim for the green zone on the ring.
- Tap a guest to serve everything on the board that fits the order.
- The three knobs set the heat of each burner pair. Hotter is faster, but burns sooner and flares up more.
- Tap flames to put them out. Tap the dog before it steals from the board. Burnt meat goes to the dog.
- Lose three guests and the night is over.

Keys: `1`-`6` meat, `Q W E` sides, `Z X C V` guests, `Space` fire and dog, `P` pause, `M` sound.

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
| `src/world.js`, `grill.js`, `meat.js`, `people.js` | The 3D models, all built in code. |
| `src/ui.js`, `style.css` | HUD, order slips, menus. |
| `src/audio.js` | Synthesised sound and music. |

There are no image or sound files. Fonts are Karantina and Rubik (SIL Open Font License).
