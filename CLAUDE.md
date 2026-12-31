# OrCatan

Private, self-hosted browser version of a CATAN-style game for 3–6 players: private rooms, reconnect and seat replacement, spectators, turn timers, rematch, replay and a solo Sandbox. The base game and all four expansions (Seafarers, Cities & Knights, Traders & Barbarians, Explorers & Pirates) are playable.

Stack: TypeScript (ESM, npm workspaces), Colyseus + Express server, React 19 + Vite + Tailwind 4 client with an SVG board, Vitest, Playwright, Docker Compose.

## Repository map

- `packages/rules` (`@hex/rules`): the whole game, as pure functions. `engine.ts` creates games, `actions.ts` applies actions, `legal.ts` lists them, `view.ts` hides secrets, `extensions.ts` defines the module contract, `base.ts` holds the base game's answer to each hook. One folder per expansion: `seafarers/`, `ck/`, `tb/`, `ep/`.
- `apps/server`: entry `src/index.ts`; `src/room.ts` is the Colyseus room (seats, lobby, timers, snapshots); `src/sandbox.ts` is solo play; `src/e2e.ts` holds test-only commands.
- `apps/client`: entry `src/main.tsx` (Menu → Lobby → Table); `src/useRoom.ts` is the connection; `src/modules.ts` is the client expansion registry; `src/skins.ts` names the looks that the host can choose for the game's pieces and each player for their own (the code-made ones are modelled in `src/tabletopLooks.ts`); `src/actions.tsx` turns legal actions into clicks; `src/cues.ts` works out the sounds from two snapshots, and `clickCue` in `src/sound.ts` those of a click; `src/motion.ts` and `src/motion.css` hold the motion that follows the game; `src/help.tsx` holds the in-app rules. `src/Tabletop.tsx` is the 3D view of the table: three.js (`tabletop*.ts`, one file a part, joined by `tabletopScene.ts`, loaded on first use) draws everything, and the same SVG `Board` lies on the tiles, slanted by CSS and unseen, to take the clicks. `tabletopSeating.ts` says where everything lies.
- `assets/`: Vite's `publicDir`. Everything in it is served publicly and copied into the client build. Expansion art is in `assets/exp/`.
- `tests/e2e`: Playwright specs. `scripts/`: `smoke.mjs` plays a game against a running server, `measure.mjs` reports what a game costs a browser, `skin-pictures.ts` draws the flat pictures of code-made skins (`npm run skin-pictures`). `references/`: the owner's pictures of the look they want.
- `docs/rules/*.md`: our rules specs, one per expansion plus 5–6 players. `docs/ROADMAP.md`: each requirement and who asked for it, owner decisions, and what is left out or unchecked. `docs/ART.md`: art formats and names. `docs/CHANGES.md`: what changed from 26 to 28 December 2026, with measurements.

## Commands

Run from the repository root.

| Task | Command |
|---|---|
| Install | `npm ci` |
| Dev (client 5173, server 2567) | `npm run dev` |
| Build everything | `npm run build` |
| Rebuild the rules only | `npm run build -w @hex/rules` |
| Type check, test files included | `npm run typecheck` |
| All unit tests | `npm test` |
| One file / one test | `npx vitest run packages/rules/test/ck.test.ts -t "progress cards"` |
| Types, unit and browser tests side by side | `npm run test:all` |
| All browser tests | `npm run test:e2e` |
| One browser spec | `npx playwright test tests/e2e/road-building.spec.ts` |
| Smoke test (needs a running server) | `npm run smoke` |
| What a game costs a browser (needs a running client and server) | `npm run measure` |
| Production-style run (client on 8080) | `docker compose up --build` |

`npm run dev`, the client build, and the unit and browser tests read the rules' source, so they need no build first.

`.github/workflows/ci.yml` runs the type check, unit and browser tests on every push; on `main` it then pushes the `hex-harbor-server` and `hex-harbor-client` images to Docker Hub. There is no linter, formatter or database. Match the surrounding code style.

Environment variables:
- Server: `PORT`, `EMPTY_ROOM_LIFETIME_MS`. `HEX_E2E_HOOKS=1` enables test commands; only Playwright may set it.
- Client: `CLIENT_PORT` (dev server), `VITE_SERVER_URL` (read at build time).
- Tests: `E2E_CLIENT_PORT`, `E2E_SERVER_PORT`, and `SERVER_URL` for smoke.
- Compose memory limits: see `compose.yaml` and `README.md`.

## Architecture

Flow: the client sends intent (`command` message) → `room.ts` runs `parseAction` → `GameRecorder.apply` → `applyAction` → the room sends each viewer a `snapshot` built by `playerView`. The browser asks for changes only (`hello` with `changesOnly`): then the server leaves out board parts that are still the same object and sends only new log entries, and `snapshot.ts` completes them. A rule that edits the board in place would never reach the browser.

- **Rules stay independent** of React, Colyseus and the browser, so the server, the replay viewer and the tests all run the same code.
- **The server is the only authority.** It alone creates dice, card draws and steals, with `crypto.randomInt`. Rules code draws only from the `Random` it is passed; any other source (`Math.random`, `Date`) lets players predict rolls or breaks replays.
- **Every change to a recorded game goes through `GameRecorder.apply`** (`replay.ts`). A replay re-applies the recorded inputs, so a direct change to the state makes it diverge. The Sandbox is not recorded.
- **`applyAction` returns a new state.** Copies share hexes, vertices and log entries for speed: change a hex or corner only through `editHex` / `editVertex` (`util.ts`), and never edit an existing log entry.
- **Hidden by default.** A new `GameState` field reaches clients only if listed in `PUBLIC_STATE_FIELDS` (`view.ts`). Module state goes through the module's `projectState`, which must strip its secrets. `resourceMotion` and `gameCue` messages bypass `playerView`: check them too.
- **One expansion per game.** The registry rejects more.
- **Rooms live in memory.** A server restart ends every game. Do not add a database or persistence unless the requirement changes; Docker Compose must start the client and server without one.
- **Seat tokens stay private** to the joining browser; a host-approved replacement invalidates the old one.

## Conventions

- Rules throw through `fail('Reason')`. The room catches the error and sends its message to that player, so write it for players.
- Imports inside `packages/rules` and `apps/server` need the `.js` suffix; client imports have none.
- Rule quantities, costs, deck counts, map data and labels go in named constants or data (`constants.ts`, or the expansion's own `*_RULES`), not literals inside action handling.
- Tell players about events with `log(state, text, to?)`; pass `to` when an entry reveals hidden cards.
- The server snapshot is the client's game state. Keep only interface state in React, and never work out a new value from an old snapshot: send the change (such as `timerStep`), so quick clicks are not lost.
- Base art paths live in `constants.ts`; expansion art goes through `art(name)` in `apps/client/src/art.tsx`, which reads `assets/exp/`.
- Reuse before writing: `util.ts`, `cards.ts`, `hands.ts` and `pending.ts` (state, card counts, card moves, owed decisions), `tb/common.ts` and `ep/common.ts` (expansion helpers), `legalActions` (anything that needs to know what is allowed).
- Use interfaces for extension contracts, and `BaseRuleModule` only for shared no-op behaviour.
- Change base behaviour for an expansion only through a general hook that any module could use.
- Comments explain why, in one line where possible.

## Workflows

**Change a rule:** read the spec in `docs/rules/`, change `packages/rules`, add legal and illegal cases to the matching test file, and update the spec if the behaviour changed.

**Add an action:** extend `Action` (`model.ts`), `parseAction` (`validate.ts`), `applyAction` and `legalActions`. An expansion instead handles its own commands through `validateCommand`, `applyExtensionAction` and `legalActions` in its module.

**Add a hook:** declare it in `RuleHooks` (`extensions.ts`) and give the base game's answer in `BASE` (`base.ts`). The game's one module answers first; when it returns nothing, the base answer holds. Points add up.

**Add a scenario or expansion:**
1. Write its spec in `docs/rules/` in our own words.
2. Extend `BaseRuleModule`, call `registerRuleModule` and `registerMapDefinition`, and add the scenario to `EXPANSIONS` (`extensions.ts`). A new expansion is also exported from `index.ts`.
3. Register the client side with `registerClientModule`, including where each action is clicked (`ActionSpec`) and what its state changes sound like (`cues`), and explain it in `help.tsx`. Import a new client module in `main.tsx`.
4. Make sure `casesFor` in `packages/rules/test/helpers.ts` lists the scenario, and give it a seed in `SEEDS` in `packages/rules/test/record.ts`.
5. Keep `playable: false` until rules, client controls and tests work end to end. The lobby offers only playable expansions.

**Add art:** follow the formats in `docs/ART.md`. `apps/client/test/art.test.ts` fails when a file the code names is missing, or when one is never used. Ask for new assets when simple SVG shapes cannot show something clearly.

## Testing

- After changing shared types or rules, run `npm run build` and `npm test`. For client or server changes, also run the browser specs that cover them.
- Cover legal and illegal actions, bank conservation, turn order, scoring, hidden information, room isolation, and reconnect or replacement where the change touches them.
- Test new hidden state from two players' views. `expectViewsHideSecrets` and `expectCardsConserved` in `packages/rules/test/helpers.ts` check a whole state.
- `apps/client/test/actions.test.ts` fails if any legal expansion action cannot be played by clicking, and draws each scenario's table as HTML now and then (no effects run there; `scenarios.spec.ts` plays one scenario per expansion in the browser).
- `replay.test.ts` plays every scenario with 3 players to a winner and checks that the rarer commands came up; larger tables get short games in `random-play.test.ts`. Keep the logic in `helpers.ts` and `record.ts`.
- Unit test files share one worker and its modules (`isolate: false`): a file that registers fake maps, cards or modules calls `vi.resetModules()` in `afterAll`.
- Browser tests that start at the menu borrow the worker's page with `menuPage`, and those that need a prepared table use `sharedSandbox`: a new page costs twice the CPU. `tap` clicks without the mouse; use a real `click()` where the pointer matters, as in `base-game`, `table-fx`, `islets` and `trade`.
- `npm run dev`, the tests and a Vite build talk to port 2567; the Docker client uses `/server` on its own port (`VITE_SERVER_URL`, `deployment/nginx.conf`).
- 988 Hz belongs to the low-time warning: a browser test counts it, so no other cue in `sound.ts` may use it.
- Browser tests run on an invisible page (`opacity: 0`, set by `tests/e2e/serve.mjs`), because painting took almost half of their CPU. It is painted for `--headed`, `--ui`, `--debug`, `PWDEBUG`, `test:pictures` and failure screenshots. `asset-tabletop.spec.ts` always paints: unseen, software-drawn 3D frames pile up and freeze the page.
- `apps/server/test/room.test.ts` runs the real room with fake connections and a fake clock: seats, host, replacement, timers.
- Random play also tries, in every game, commands that are not offered and made-up names; both must be refused. A rule still needs a named test for what it refuses.
- A simulated game that never reaches a winner is a rules bug, not bad luck.

## Gotchas

- **Stale rules build:** only the built server (`npm start`, Docker, smoke) and the types of the server and client use `packages/rules/dist`. `npm run typecheck` and `npm run build` refresh it.
- **Worktrees need their own `npm ci`.** A worktree under `.claude/worktrees/` without `node_modules` silently resolves `@hex/rules` to the main checkout's code.
- **Playwright reuses a server already on port 5173**, even another checkout's or one without `HEX_E2E_HOOKS`. Set both `E2E_CLIENT_PORT` and `E2E_SERVER_PORT` to free ports to run beside it.
- **`PORT` is the game server's port.** A launcher that sets it to the client's port breaks the connection.
- **Module decisions need a legal action.** A timer settles a module's `pending` entry by picking one of that player's legal extension actions; without one the game stalls. Likewise, a module whose `canEndTurn` can refuse must say in `owedActions` how to get past it.
- **The 3D table shows only what reports to it.** Draw a piece on the board with `Piece` (or wrap it in `Standing`, `art.tsx`); signs, counters and tracks have names there too (`tabletopMarks.ts`, `tabletopModels.ts`); anything else lies flat on the tiles. Off the board (players, bank, hand, dice), put a `TableSpot` (`table3d.tsx`) over what three.js draws, with its button, label and `data-` marks. CSS motion is off on the slanted board, because Chrome then paints it blurred (`tabletop.css`).
- **Motion on the flat board repaints it.** Use `steps()` and a few repeats, not an endless smooth animation. `--pan-x`, `--pan-y` and `--zoom` are not inherited (`style.css`), so only `.board-camera` can read them.
- **3D shadows are redrawn on request.** A change on the 3D table must go through `draw` (`tabletopScene.ts`), or its shadow stays where it was. `tabletopPace.ts` decides how finely a slow computer draws. Every new kind of material (picture or none, two-sided, transparent, instanced) is one more graphics program, which weak computers wait for when the table opens; what lies low on the table gets a late `renderOrder` (`LAST` in `tabletopRoom.ts`). Without a graphics card there are no shadows and a simpler light (`software`).
- **Do not edit by hand:** `dist/`, `package-lock.json`, `*.tsbuildinfo`, `test-results/`, `playwright-report/`, `asset-screenshots/`.

## Limits set by the owner

- Official rulebooks are the authority, and an expansion's book overrides the base book. Links are in `AGENTS.md` under "Rule sources". Never copy rulebook prose or art into the app or the docs.
- Keep the project private until publication rights are resolved. The owner's one exception is the public Docker images (`docs/ROADMAP.md`, decision 7). No official logos and no claim of affiliation.
- Bots and saving games across restarts reverse recorded decisions (`docs/ROADMAP.md`, "Decisions"): ask first.
- Keep each verified milestone on `main`; use a branch for larger work and merge once its checks pass. Never commit build output, dependencies or temporary screenshots.
