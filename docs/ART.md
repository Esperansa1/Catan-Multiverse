# Art formats

Base art is in `assets/`, expansion art in `assets/exp/`. The code names every file it uses: base art in `apps/client/src/constants.ts`, expansion art through `art(name)` in `apps/client/src/art.tsx`. `apps/client/test/art.test.ts` fails when a named file is missing or a file is never used.

| Kind | Size | Example |
|---|---|---|
| Terrain tile | 346 × 400 SVG, a pointy-top hex filling the box | `tile_brick.svg` |
| Corner piece (settlement-sized) | 128 × 128 SVG, transparent background | `settlement_red.svg` |
| Edge piece (road-sized) | 40 × 194 SVG, vertical | `road_red.svg` |
| Token or marker | 256 × 256 SVG, transparent background | `icon_robber.svg` |
| Card face | 292 × 407 SVG | `card_brick.svg` |

**Letters and numbers:** as paths, not as `<text>`: a picture on a page cannot load a font. The harbour ratios are drawn from Figtree, the app's own font.

**Ships:** 160 × 160 SVG with the hull centred on the canvas, one view per edge direction. The hull lies along the edge, the mast always stands upright. *Falling* runs down to the right, *rising* up to the right.

**Player colours:** one file per colour, named `<piece>_<colour>.svg`: red, green, orange, blue, purple and teal. Expansion pieces also have a `grey` one, for pieces nobody owns.

**Skins:** chosen at the lobby's Looks stop. Only the chosen ones are loaded for a game, so there may be many. There are two sorts:

- **Game skins** (`GAME_SKINS`: robber, pirate ship) belong to the table, and the host picks them.
- **Personal skins** (`PLAYER_SKINS`: settlement, city, road, ship, knight) belong to a player, who picks them for their own pieces. They keep the seat's colour, so the flat board has one picture a colour.

Both lists are in `packages/rules/src/constants.ts`, with `classic` first for the usual art. The names players see are in `apps/client/src/skins.ts`. The lobby, the server's check and the credits follow from those two files.

- **A new skin made in code:** add its id and name, model it in `apps/client/src/tabletopLooks.ts`, and run `npm run skin-pictures -- <kind> <id>`. That draws the flat board's pictures from the model into `assets/skins/<kind>/`: `<id>.svg` for a game skin, `<id>_<colour>.svg` for a personal one, and one view per edge direction for a ship or per level for a knight (`<id>_level<level>_<colour>.svg`). Never edit those pictures by hand. The parts named `paint`, `roof`, `foot` and `light` take the seat's colour: most of a personal piece must, or players cannot tell whose it is.
- **A new robber from a model file:** put `<id>.svg` and `<id>.glb` in `assets/skins/robber/`, and give its name an `after` if its licence asks for a credit.
- **A new kind of piece:** add it to one of the two lists and to `skins.ts`, then draw it through `skinArt` and `skinPiece` where it is drawn today.
- **Model files:** one mesh a colour and no textures, standing at height 0 and facing +z. Leave out the normals of faceted parts. A robber is about .65 tall, at most .4 from the middle to any side, and under 7,000 triangles.

| Robber | Made from | Licence | Changes |
|---|---|---|---|
| Burglar, Woolly hat, In the sack | Our own, made in Blender | | |
| Robber king, Ghost, Raccoon, Thieving crow | Our own, made in code, like every skin of the other pieces | | |
| Gnome | [Merk, Gnome explorer](https://poly.pizza/m/9TdQV2fc24t) by Thomas DR | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | Bigger nose, mask, fewer colours, no magnifying glass |
| Convict | [Prisoner](https://poly.pizza/m/5X70x024kR) by J-Toastie | CC BY 3.0 | Big nose, mask |
| Assassin | [Cloaked Assassin](https://poly.pizza/m/6o_T1kAF_C5) by Thomas DR | CC BY 3.0 | Big nose, other colours |
| Pirate captain | [Pirate Captain](https://poly.pizza/m/sN18LyyHAU) by Quaternius | CC0 | Big nose, mask |
| Ninja | [Ninja](https://poly.pizza/m/xGYmeDpfTu) by Quaternius | CC0 | Big nose, other colours |

CC BY asks for a credit where players can see it: the Looks stop has one under the skins.

**Figures:** `assets/figures/male-tall.glb` and its picture `male-tall.svg`, our own, made in 3D Builds. The game does not use them yet. Just under 7,000 triangles, .65 tall, standing at height 0 and facing +z. Unlike a skin it has joints: a node each for `shoulder`, `upper_arm`, `elbow`, `forearm`, `cuff`, `hand` and the parts of the shawl, ending in `_left` or `_right`, so the skin loader (`skinParts`) cannot read it. Its stances are animation clips of one frame that move the shawl along: `arms_out` (at rest), `standing`, `blessing`, `hands_together`, `hands_raised`, `reaching`. Play one with an `AnimationMixer`, or fade from one to another.

**Knights:** three levels, each with more muscle: `knight_level<level>_<colour>.svg`. At level 3 an active knight has no shirt on: `knight_level3_active_<colour>.svg`. A knight's skin is an `Outfit` in `tabletopLooks.ts`, which dresses all three levels, active and at rest. The Elder is the male-tall figure remade this way, because a game has too many knights for a figure of 7,000 triangles.

**Limits:** no official logos and no scans of the printed components. Art in the same style is fine ([decision 5](ROADMAP.md#decisions)).
