# Art formats

Base art is in `assets/`, expansion art in `assets/exp/`. The code names every file it uses: base art in `apps/client/src/constants.ts`, expansion art through `art(name)` in `apps/client/src/art.tsx`. `apps/client/test/art.test.ts` fails when a named file is missing or a file is never used.

| Kind | Size | Example |
|---|---|---|
| Terrain tile | 346 × 400 SVG, a pointy-top hex filling the box | `tile_brick.svg` |
| Corner piece (settlement-sized) | 128 × 128 SVG, transparent background | `settlement_red.svg` |
| Edge piece (road-sized) | 40 × 194 SVG, vertical | `road_red.svg` |
| Token or marker | 256 × 256 SVG, transparent background | `icon_robber.svg` |
| Card face | 292 × 407 SVG | `card_brick.svg` |

**Ships:** 160 × 160 SVG with the hull centred on the canvas, one view per edge direction. The hull lies along the edge, the mast always stands upright. *Falling* runs down to the right, *rising* up to the right.

**Player colours:** one file per colour, named `<piece>_<colour>.svg`: red, green, orange, blue, purple and teal. Expansion pieces also have a `grey` one, for pieces nobody owns.

**Robbers:** the host picks one of `ROBBERS` (`packages/rules/src/constants.ts`); `ROBBER_LOOKS` in the client's `constants.ts` gives its name and picture. Each needs `icon_robber_<id>.svg` for the flat board and `robbers/<id>.glb` for the 3D table: one mesh a colour and no textures, standing at height 0 and facing +z, about .65 tall and at most .4 from the middle to any side, under 7,000 triangles. Leave out the normals of faceted parts. The flat pictures were drawn from the models.

| Robber | Made from | Licence | Changes |
|---|---|---|---|
| Burglar, Woolly hat, In the sack | Our own, made in Blender | | |
| Gnome | [Merk, Gnome explorer](https://poly.pizza/m/9TdQV2fc24t) by Thomas DR | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | Bigger nose, mask, fewer colours, no magnifying glass |
| Convict | [Prisoner](https://poly.pizza/m/5X70x024kR) by J-Toastie | CC BY 3.0 | Big nose, mask |
| Assassin | [Cloaked Assassin](https://poly.pizza/m/6o_T1kAF_C5) by Thomas DR | CC BY 3.0 | Big nose, other colours |
| Pirate captain | [Pirate Captain](https://poly.pizza/m/sN18LyyHAU) by Quaternius | CC0 | Big nose, mask |
| Ninja | [Ninja](https://poly.pizza/m/xGYmeDpfTu) by Quaternius | CC0 | Big nose, other colours |

CC BY asks for a credit where players can see it: the lobby has one under the choice of robber.

**Knights:** three levels, each with more muscle: `knight_level<level>_<colour>.svg`. At level 3 an active knight has no shirt on: `knight_level3_active_<colour>.svg`.

**Limits:** no official logos and no scans of the printed components. Art in the same style is fine ([decision 5](ROADMAP.md#decisions)).
