# Asset request: expansion art (Phase 10)

The expansions still draw their pieces as plain SVG circles, rectangles and letters. This is the list of art needed to replace them. Groups are in order of how often each piece is on screen. Drop files into `assets/` using the suggested names. The client then picks them up through `apps/client/src/constants.ts` and the module files, and `npm run check:assets` checks they exist.

## Formats (match the existing set)

| Kind | Size | Example in `assets/` |
|---|---|---|
| Terrain tile | 346 × 400 SVG, a pointy-top hex filling the box | `tile_brick.svg` |
| Corner piece (settlement-sized) | 128 × 128 SVG, transparent background | `settlement_red.svg` |
| Edge piece (road-sized) | 40 × 194 SVG, vertical | `road_red.svg` |
| Token or marker | 256 × 256 SVG, transparent background | `icon_robber.svg` |
| Card face | 292 × 407 SVG | `card_brick.svg` |

**Ships:** 160 × 160 SVG with the hull centred on the canvas. The hull lies along the edge, the mast always stands upright. *Falling* runs down to the right, *rising* up to the right.

**Per-colour pieces:** the six player colours are red, green, orange, blue, purple and teal. Either supply one file per colour (`road_red.svg` … `road_teal.svg`), or supply one neutral file with the player area in `#ff00ff`, and the client will recolour it.

## 1. Seafarers (`seafarers.tsx`)

| Asset | Files | Replaces today |
|---|---|---|
| Ship (edge piece, one view per edge direction) | `ship_<falling\|rising\|vertical>_<colour>.svg` × 18 | coloured line |
| Pirate ship (token) | `pirate_ship.svg` | dark circle with a letter |
| Gold field tile | `tile_gold.svg` | flat yellow hex |
| Fog tile (unexplored) | `tile_fog.svg` | flat grey hex |
| Sea tile | `tile_sea.svg` (optional; `texture_sea.svg` is used today) | texture |
| Island bonus marker (token) | `marker_island_bonus.svg` | cream circle with a number |

## 2. Cities & Knights (`ck.tsx`)

| Asset | Files | Replaces today |
|---|---|---|
| Knight, levels 1–3, inactive and active (corner piece) | `knight_<level>_<active\|inactive>_<colour>.svg` (6 per colour, or 6 recolourable) | coloured circle with the level number |
| City wall (corner piece, drawn under a city) | `wall_<colour>.svg` × 6 | square |
| Metropolis (corner piece) | `metropolis_<colour>.svg` × 6 | small bar with "M" |
| Barbarian ship and its track | `barbarian_ship.svg`, `barbarian_track.svg` (7 steps) | drawn in the sea above the island |
| Merchant (token) | `merchant.svg` | circle with a letter |
| Commodity cards | `card_paper.svg`, `card_cloth.svg`, `card_coin.svg` | coloured rectangle with a word |
| Event die faces | `event_ship.svg`, `event_trade.svg`, `event_politics.svg`, `event_science.svg` | text |
| Improvement track icons | `track_trade.svg`, `track_politics.svg`, `track_science.svg` | coloured text |
| Progress card faces | 23 kinds: alchemy, crane, engineering, invention, irrigation, mining, medicine, roadBuilding, smithing, commercialHarbor, guildDues, merchant, merchantFleet, resourceMonopoly, tradeMonopoly, diplomacy, espionage, encouragement, intrigue, taxation, treason, wedding, sabotage, as `progress_<id>.svg`; plus three backs, `progress_back_<trade\|politics\|science>.svg` | text buttons |

## 3. Traders & Barbarians (`tb.tsx`)

| Asset | Files | Replaces today |
|---|---|---|
| Lake tile, fishing ground (token) | `tile_lake.svg`, `fishing_ground.svg` | blue and teal circles |
| Fish token and old boot | `token_fish.svg`, `token_boot.svg` | text |
| River tile, swamp tile | `tile_river.svg`, `tile_swamp.svg` | blue and green circles |
| Bridge (edge piece) | `bridge_<colour>.svg` × 6 | small rectangle |
| Coins | `token_coin.svg` | text |
| Wagon (edge piece) | `wagon_<colour>.svg` × 6 | rectangle |
| Barbarian (token), knight (corner piece), castle (tile) | `barbarian.svg`, `tb_knight_<colour>.svg` × 6, `tile_castle.svg` | red "X", circle, text |
| Commodity hexes: quarry, glassworks, castle | `tile_quarry.svg`, `tile_glassworks.svg`, `tile_castle_market.svg` | coloured circle with a word |
| Commodity tokens: marble, glass, sand, tools | `token_<kind>.svg` × 4 | text |

## 4. Explorers & Pirates (`ep.tsx`)

| Asset | Files | Replaces today |
|---|---|---|
| Ship with cargo slots (edge piece, one view per edge direction) | `ep_ship_<falling\|rising\|vertical>_<colour>.svg` × 18 | rounded rectangle with letters |
| Cargo: settler, crew, fish haul, spice sack | `cargo_settler_<colour>.svg`, `cargo_crew_<colour>.svg` (× 6 each), `cargo_fish.svg`, `cargo_spice.svg` | letters S, C, F, P |
| Harbor settlement (corner piece) | `harbor_settlement_<colour>.svg` × 6 | ring |
| Pirate lair (token) | `lair.svg` | dark red circle |
| Pirate ship | `ep_pirate_ship.svg` (it can share the Seafarers pirate) | text |
| Shoal tile, spice farm tile, Council of Catan tile | `tile_shoal.svg`, `tile_spice.svg`, `tile_council.svg` | circles |
| Gold card | `card_gold.svg` | rectangle |
| Mission tracks (fish, spice, lairs) | `mission_<fish\|spice\|lairs>.svg` | numbers on each player's islet |

## Already covered by existing assets

The robber, dice, resource and development cards, harbors, roads, settlements, cities and the lobby mode tiles are all already in `assets/`.

## Constraints

- No official logos and no scans of the printed components. Art in the same style is fine, as decision 5 in `docs/ROADMAP.md` says.
- If any item is easier to source in one go (for example, colonist.io pieces from a fresh HAR export), tell me where to find it and I'll extract it with `scripts/extract-har-assets.mjs`.
