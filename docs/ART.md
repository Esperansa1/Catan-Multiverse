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

**Knights:** three levels, each with more muscle: `knight_level<level>_<colour>.svg`. At level 3 an active knight has no shirt on: `knight_level3_active_<colour>.svg`.

**Limits:** no official logos and no scans of the printed components. Art in the same style is fine ([decision 5](ROADMAP.md#decisions)).
