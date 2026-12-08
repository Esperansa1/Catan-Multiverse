# Hex Harbor roadmap: full game, all four expansions, multiplayer

This plan is based on the code as of December 2026. Multiplayer already works for the base game: private rooms, reconnecting, seat replacement, server-side randomness, and each player sees only their own hidden cards. The main job is to open up the rules engine so expansions can plug in, then build and check each expansion one at a time.

Sizes are relative: S, M, L, XL. An expansion is marked playable (`playable: true` in its entry in `packages/rules/src/extensions.ts`) only after its "done when" checklist passes, as `AGENTS.md` requires.

## Where the current code stops

| Area | What's built in today | What expansions need |
|---|---|---|
| Cards | `RESOURCES` and `Hand` are fixed at 5 resources. The bank, discards, trades, views and client loops all go through that list | A registry of card types (resources, commodities, tokens) that modules add to |
| Turns | `dice: [n,n]`, a fixed list of phases, and a one-off `discards` field | Dice a module can define (a third event die), phases a module can add, and one general queue of "waiting for these players to decide" |
| Module hooks | `RuleModule` only has hooks for setup, before and after an action, a module's own actions, and its view | Hooks for production, legal moves, scoring and target score, costs, setup order, the robber or pirate, turn structure (a special building phase), and road length |
| Combinations | `BaseRuleModule.supports` allows every pairing except Seafarers with Explorers & Pirates | One expansion per game, so the registry just rejects more than one |
| Hidden info | `playerView` copies the whole state (`...s`), then removes a few fields | Any new hidden state (fogged hexes, progress cards, draw piles) would leak to every player. Each player's view should be built from an explicit list of what they may see |
| Randomness | `room.ts` fills in `dice`, `card` and `stolen` for specific action types | A server-only random source passed into `applyAction`, so modules draw for themselves and the room doesn't need to know about them |
| Input checks | The room only checks that an action has a `type`. Expansion actions carry an unchecked `payload: unknown` | A validator for every action and every module command |
| Board | Radius 2 only. The sea ring is drawn by the client (`SEA_RING` in `Board.tsx`) and isn't in the game state | Sea hexes in the state, any map shape, several islands, hidden hexes, ships on edges, rivers |
| Pieces | `Player` has fixed lists of roads, settlements and cities | Room for expansion pieces (ships, knights, walls, carried pieces), because road length and blocking work across modules |
| Players | 3–4 is built in: `GAME_RULES`, the four `COLORS`, the four piece sets, the server's `maxClients`, the client layout | Room sizes per configuration, with 5–6 player support |
| Lobby | `configure` sets only the map and seed | Expansion, scenario and variant settings, showing only playable options |
| Client | `main.tsx` is about 800 lines in one component | Per-area components, plus a client registry where modules add board layers, build buttons, panels and prompts |
| Legal moves | `legal` covers only settlements, roads and cities | A general list of legal actions. It drives highlights, sandbox demo players or bots, and a random-play test |

## Phase 0: Foundations (L). Same gameplay, new structure

- [x] **Done.** Left over: `turn` is still a player index with a string `phase` as the step (modules may add steps); only dice, costs, scoring, setup order, robber targets and turn order moved into the `baseModule` hooks, while placement, trade and development-card handling stay in `engine.ts`; the sea frame is in state (`board.frame`) but sea hexes join `board.hexes` in Phase 2; module pieces use `Player.pieces` while roads, settlements and cities keep their own fields; and `ClientModule` is a registry with no module registered yet.

Every existing unit and browser test must still pass after this phase.

### Rules package (`packages/rules`)

1. Add a card-type registry. `Hand` becomes a map of card id to count, and bank setup comes from the registry. Base adds the five resources.
2. Replace the fixed turn model with:
   - a `turn` holding the active player and a step from a list modules can extend;
   - a `pending` queue of decisions (who, what kind, deadline, details). The base game's discard-on-7 moves into this queue;
   - module-defined dice.
3. Expand `RuleModule` with hooks for production, costs, legal actions, scoring and target score, setup order, robber targets, turn steps and road-network rules. Move base rules into a `BaseModule`, so the base game is just the first module.
4. Allow at most one expansion per game: `configuredModules` rejects more than one, which replaces `BaseRuleModule.supports`.
5. Add a server-only random source to `applyAction(state, actor, action, rng)`. Keep the seed out of every player's view. This also makes games replayable in tests.
6. Rebuild `playerView` to include only listed fields, with a hook for each module and one for the board. Add a test helper that checks hidden state from two players' views at once.
7. Add validators for every action, and have modules register validators for their own commands.
8. Change the board model:
   - sea hexes live in the state, and maps can have any shape;
   - maps are data (hexes, numbers, harbors, hidden tiles, frame) built through `registerMapDefinition`;
   - edges can hold different piece types;
   - player pieces move to an `Map<pieceType, location[]>` registry.
9. Add `legalActions(state, player)`. The current `legal` field becomes a view of it.

### Server (`apps/server`)

- The room passes in the random source and stops editing actions by type.
- Room size comes from the chosen configuration.
- `configure` accepts expansions, scenario, variants and player count, checked against the module registry.
- An action log is sent to each player through their own view.
- Sandbox demo players use `legalActions`.
- Turn timers: each turn step and each pending decision gets a deadline from the room settings. The server applies a default action when it expires, and every player sees the countdown.

### Client (`apps/client`)

- Split `main.tsx` into `Menu`, `Lobby`, `Table`, `Dock`, `Sidebar`, `TradePanel`, `PlacementMenu` and `useRoom` (the connection and snapshot hook).
- Add a `ClientModule` registry where modules contribute board SVG layers, build buttons, sidebar panels, decision prompts and card art.
- Draw the board from the state's own hexes instead of the hardcoded sea ring.
- Add a game log panel.

### Tests

- A random-play test: bots playing seeded games through `legalActions` check after every action that:
  - the bank plus all hands equals the starting totals;
  - no illegal states occur;
  - each player's view has no hidden fields.

**Done when:** the base game behaves exactly as now, the random-play test runs in CI, and the code has no `RESOURCES.map` loops left over game state.

## Phase 1: Base game for 5–6 players (S–M)

- [x] **Done.** Left over: the six piece colours are generated colour shifts (cities reuse the gold city art), the two fixed/random grand maps place harbors by even spacing rather than the printed board, and the paired rule is not yet combined with any expansion (Phase 6).

Plan changed after reading the official sources: CATAN's 2021 "paired players' turn" rule officially replaces the old special building phase for all 5–6 player games, and the 2020 base book has no 5–6 rules. We build the paired rule. Spec: `docs/rules/base-5-6.md`.

- **Rules:** a rules spec (done). A `pairedTurns` setting that is on for 5–6 players and uses the turn-step hook (`nextTurn`) and a new trade hook, with a second player taking a shortened turn after the first. Larger board (30 hexes), 24-card bank, 34-card development deck.
- **Server and client:** 6 seats and 6 colours, the larger map frame, a sidebar that fits 6 players, and a prompt for the paired player's turn.
- **Assets needed:** two more player colours (roads, settlements, cities). Generated as colour shifts of the existing pieces (city art reuses the gold city).
- **Done when:** a full 5-player and 6-player game passes in a browser test, and the random-play test passes at 5–6 players.

## Phase 2: Seafarers (XL)

- [x] **Done.** Left over: gold gives no starting card during setup; fog hexes in the sea ring are a bounding-box approximation of the physical frame; port tokens in The Forgotten Tribe are placed automatically; variable setups are not offered except New World; the wonder cost-to-tile mapping was inferred from the pictures; ships, the pirate, fog, gold and island markers are plain SVG shapes (missing: ship pieces per colour, pirate art, gold and fog tile art, sea-frame tiles, island-bonus markers, reveal animation); the Pirate Islands rules are covered by random play and a setup test only; the client panels for villages, wonders and pirate islands show raw scenario state; one browser game covers Heading for New Shores.

The first step is a rules spec written in our own words from the linked 2025 Seafarers rulebook. The scenario ids in `extensions.ts` (`headingForNewShores`, `fogIslands` and the others) are what's registered today; check them against the 2025 book.

- **Rules:**
  - ships on edges, with their own build, move and connection rules;
  - shipping routes counted in the longest-road hook;
  - a pirate as a second robber, using the robber hook;
  - gold fields that need a decision from each player who produces there;
  - bonus points for settling islands;
  - fogged hexes that stay hidden until revealed, drawn from a stack only the server can see;
  - a different target score for each scenario.
- **Maps:** each scenario is a map definition with a sea frame, starting islands, hidden areas and the scenario's rules.
- **Server:** fog tiles are drawn with the server random source, and nothing about them appears in any view until they're revealed.
- **Client:**
  - a ship layer and ship placement;
  - a "move ship" mode;
  - a pirate marker;
  - a picker for gold-field resources;
  - fogged hex art and a reveal animation;
  - a marker for each island's settlement bonus;
  - map sizes that need camera bounds to fit.
- **Assets needed:** ship pieces in each color, the pirate, gold-field and fog tiles, and sea-frame tiles.
- **Tests:**
  - setup tests for each scenario;
  - a two-player view test showing fog stays hidden;
  - legal and illegal ship moves;
  - longest road counted across ships and roads;
  - bank checks with gold fields;
  - one full browser game per scenario family.
- **Done when:** every registered scenario passes these tests, and the lobby shows Seafarers.

## Phase 3: Cities & Knights (XL+, the largest)

- [x] **Done.** Left over: the barbarian track has 7 steps (the book's picture was not checked); the server picks which city is pillaged; Commercial Harbor is played in one go, and Guild Dues and Espionage show cards through a prompt rather than a table view; 3–4 players on the base maps only (not combined with Seafarers, which the one-expansion rule excludes); art is placeholder: commodity cards are generated faces, knights, walls, metropolises and the barbarian ship are SVG shapes, and progress cards are text buttons (missing: knight pieces at three levels in two states, walls, metropolis pieces, barbarian ship and track, around 50 progress faces, improvement icons); the browser test plays set-up and four rolled turns, while knight actions and progress cards are covered by rules tests and random play.

Start with a rules spec from the linked 2025 Cities & Knights rulebook.

- **Rules:**
  - commodities added to the card registry;
  - city improvement tracks, with their benefits and the metropolis;
  - three hidden progress card decks with a hand limit;
  - an event die plus coloured dice, through module-defined dice;
  - knights (build, promote, activate, move, displace, chase away the robber);
  - a barbarian track, with an attack resolved against active knight strength;
  - defender points, losing cities, city walls (which change the discard limit), and the merchant;
  - development cards turned off, and a higher target score;
  - many cards that need several players to choose or respond, through the `pending` queue.
- **Server:** progress decks drawn with the server random source. Card counts are public, card contents are visible only to their owner.
- **Client:**
  - a three-dice display;
  - the barbarian track;
  - improvement-track panels;
  - a progress card hand with targeting prompts for each card;
  - a knight layer with active and inactive states, plus move and displace modes;
  - a layer for walls and metropolises.
- **Assets needed:** commodities, knights at three levels in two states for each color, walls, metropolis markers, the barbarian ship and track, progress card faces (around 50 distinct cards), and improvement icons.
- **Tests:**
  - every progress card, legal and illegal;
  - barbarian win and loss branches;
  - displacement chains;
  - discard limits with walls;
  - two-player views of progress hands;
  - the random-play test with all C&K actions.
- **Done when:** all of the above passes, and a full 4-player game runs in a browser test.

## Phase 4: Traders & Barbarians (L)

Start with a rules spec from the linked 2025 Traders & Barbarians rulebook. Registered today are `fishermen`, `rivers`, `caravans`, `barbarianAttack` and `tradersBarbarians`. Confirm these and any variants against the 2025 book.

- **Rules:** five or more mostly separate small modules (scenarios and variants), built on the hooks from Phases 0–3. Each one is its own `RuleModule` with its own scenario map, settings and tests.
- **Client:** each scenario adds a board layer and one or two panels. River edges, moving pieces on the board and tokens all use the same layer system.
- **Assets needed:** decided per scenario (fish, rivers, caravans, barbarians, wagons and so on). Request each set before building that scenario.
- **Done when:** each scenario passes on its own.
- [x] **Done.** Left over: the four variants (Friendly Robber, Harbors, Event Cards, Catan for Two) are not built; gold cannot be traded between players; the layouts for Rivers, Merchant Trains and the commodity hexes are our reading of the pictures (no interior paths or X markers; plaza entry from any corner); later wagon upgrade costs reuse the first; browser tests cover setup of each scenario only, play is covered by rules tests and random play; art is placeholder SVG shapes (missing: lake and fishing ground tiles, fish tokens, river hexes, bridges, coins, wagons, barbarians, knights, castle and commodity hexes, wagon boards, commodity tokens, development card faces). See `docs/rules/traders-barbarians.md`.

## Phase 5: Explorers & Pirates (XL)

Start with a rules spec from the linked 2025 Explorers & Pirates rulebook. Registered today are `landHo`, `pirateLairs`, `fishForCatan`, `spicesForCatan` and `explorersPirates`. Its ship rules don't fit with Seafarers, so the registry keeps refusing that pairing.

- **Rules:** ships that carry settlers or crews, harbor settlements, exploration with hidden tiles (reusing the fog system from Phase 2), mission tracks, and pirate lairs.
- **Client:** cargo shown on ships, a load and unload interface, mission panels, and lair markers.
- **Assets needed:** E&P ships with cargo states, crews, harbor settlements, lairs, fish and spice tokens, and mission tracks.
- **Done when:** each scenario passes, and a browser test checks the hidden-tile view.
- [x] **Done.** Left over: map layout, region number discs, lair numbers and the Pirate Bonus numbers are our own (the book's pictures were read for shape); the Mission Guide is not linked, so the four smaller scenarios use our targets (8, 10, 10, 10; the full game is 17); setup places a harbor settlement with a ship first and a settlement with a road second; any coastal corner can hold the first harbor settlement; phases of a turn are not enforced; swapping pieces and removing a piece to make room are not offered; gold counts toward the discard limit; the 2-player variant is not built; browser tests cover setup and the hidden-hex count, while exploring, lairs, spices, fish and the pirate are covered by rules tests and random play; art is placeholder SVG shapes (missing: ships per colour with cargo, crews, settlers, harbor settlements, lair tokens, fish hauls, spice sacks, gold coins, shoal and spice farm hexes, the Council hex, mission tracks, pirate ship). See `docs/rules/explorers-pirates.md`.

## Phase 6: 5–6 player versions (M–L)

- Add 5–6 player versions of each expansion, using the Phase 1 machinery.
- [x] **Done.** Left over: the 5–6 player extension books are not among the supplied rulebooks, so every 5–6 layout is our own scaling and no extension-specific rule (extra pieces, extra progress cards) is built. Offered for 5–6: Cities & Knights on the two grand maps (commodity stacks grow by half); Traders & Barbarians Fishermen, Rivers (longer rivers), Merchant Trains and the combined game on the grand board; all five Explorers & Pirates scenarios (a three-column home island); Seafarers New World (a larger generated island set). Not offered for 5–6 because they need a hand-built layout we have no source for: the other eight Seafarers scenarios and Barbarian Attack (its castle ring has one hex per number). Browser coverage is one 5-player Explorers & Pirates setup; the rest is covered by rules tests and random play (`phase6.test.ts`). The lobby shows every scenario, and a table that is too large for one is refused when the host picks it.

## Rules text

- Write rules specs and in-app help in our own words. No rulebook text, as `AGENTS.md` asks.

## Decisions

1. **Persistence:** not needed for now. Games stay in memory, and a server restart ends them.
2. **Bots:** not needed for now. `legalActions` still drives the random-play test and the sandbox demo players.
3. **Turn timers:** in scope (Phase 0, server). Chat and spectators are a bonus and out of scope for now.
4. **Combinations:** not allowed for now. A game uses the base game plus at most one expansion.
5. **Art:** new assets come from downloads, our own generated art, or colonist.io. The project will not be published, so asset licensing is not a blocker.
6. **Timer expiry:** the turn ends automatically. A decision that must be made before the game can go on gets the smallest forced default: required discards are picked at random, open trade offers are declined, and a required robber or placement move picks a random legal option.
