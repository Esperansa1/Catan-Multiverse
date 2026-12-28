# Catan World

A private, self-hosted browser prototype of a multiplayer hex-trading game for 3–6 players. The base game and four expansions are playable: Seafarers, Cities & Knights, Traders & Barbarians, and Explorers & Pirates. A game uses at most one expansion, and Barbarian Attack and every Seafarers scenario except New World seat only 3–4 players.

## Run locally

```bash
npm ci
npm run dev
```

Open `http://localhost:5173`. The client connects to the Colyseus server on port 2567. Host a game, share its link with two to five other players, and have everyone ready up. The host picks the game mode, map, turn timer and house rules in the lobby. For a production-style build, run `docker compose up --build` and open `http://localhost:8080`. Players only need port 8080: nginx passes the game's connection on to the server. Set `VITE_SERVER_URL` before building when the game server is on another hostname or port. Compose limits the static client to 64 MiB and the in-memory server to 256 MiB (including a 160 MiB Node heap). For unusually many concurrent rooms, tune `CLIENT_MEMORY_LIMIT`, `SERVER_MEMORY_LIMIT`, and `SERVER_HEAP_LIMIT_MB` together.

Choose **Sandbox** on the main menu to open a ready-to-play table by yourself. Two demo seats complete setup automatically, and your hand starts with resources and development cards for trying builds, upgrades, and trades. Open the table menu to refill resources, prepare another roll, move the robber, reset the table, or shuffle the map. Demo players accept affordable offers automatically. Sandbox rooms are temporary and do not affect multiplayer rooms.

Games live only in memory. A server restart ends all rooms. When a player's connection drops, the game pauses, and their browser takes the seat back by itself as soon as it can. After closing the page they can reconnect using the private token in their browser storage, or the host can open that seat for an invited replacement. If the host disconnects, the next connected player becomes the host. An empty room is removed after the configured timeout. Others can watch a room without a seat. After a game, the results screen offers a replay, and the host can start a rematch.

On the game table, drag the board to pan, use the mouse wheel or the zoom buttons to change scale, and use the target button to reset the view. The 3D button (or the 3 key) shows the same game as a real board on a table, and the 2D button brings the flat board back; you can switch at any moment, and your browser remembers the choice. In 3D the players sit around the table with their unbuilt pieces and cards in front of them, and you play from the table itself: click your cards to trade or play them, and the dice to roll. Drag with the right mouse button or with Shift held to walk around the table and to lean in or out, or use the two turn buttons. Select a highlighted corner, edge, or hex, then confirm the piece with the icon above it; press Escape to dismiss. Select one of your settlements to see the city upgrade and its resource cost. Expansion pieces and cards work the same way: click one to see what it can do. Players and the bank are islets in the sea: click one to read its numbers large, or, after moving the robber, to choose whom to rob. The speech bubble at your islet opens the chat, and the flag button opens the game log, which you can move by holding and dragging it. Resource and development cards share the bottom hand row. Select a resource card to open the trade panel with that card offered, then send the offer to the other players or trade with the bank; a wildcard request lets the recipient choose a resource when accepting. A greyed-out button says why when you point at it. The table menu (M) holds the sound and volume controls, an optional sea sound, the invite link and the way out, and the Guide (H) explains the game on the table and lists the keyboard shortcuts.

Artwork and sounds are in `assets/`, and expansion art is in `assets/exp/`. Everything in `assets/` is served publicly and copied into the client build, so keep other files out of it. Some of the artwork is third-party, which keeps this project private until publication rights are resolved, apart from the Docker images, which the owner chose to make public. Sound credits are in `assets/sounds/LICENSE.txt`.

## Project layout

- `packages/rules`: board geometry, state machine, base and expansion rules, visibility projection, and replay.
- `apps/server`: private Colyseus rooms, server-generated randomness, seat recovery, and per-player snapshots.
- `apps/client`: React interface and SVG board.
- `docs`: rules specs in our own words, the requirements with what is left, and the art formats.

`npm run build` typechecks and builds every package. `npm run measure` reports what a running game costs a browser in data and CPU; `docs/CHANGES.md` has earlier measurements. `npm test` runs the unit tests with Vitest. `npm run test:e2e` plays every mode in the browser with Playwright, on a client build it makes when the sources change; `npm run test:all` runs both beside the type check, which is the quickest full check; `npm run test:pictures` saves pictures of the art to `asset-screenshots/`.

GitHub runs the type check and both test suites on every push (`.github/workflows/ci.yml`). When they pass on `main`, it pushes `hex-harbor-server` and `hex-harbor-client` to Docker Hub, tagged `latest` and with the commit. That needs the repository secrets `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN`. Run both images on one Docker network and name the server's container `server`: the client passes the game's connection on to that name.

## Rules and publication

The rules implementation follows the [base rulebook supplied for this project](https://www.catan.com/sites/default/files/2021-06/catan_base_rules_2020_200707.pdf). The expansions follow the official rulebooks linked in `AGENTS.md`; `docs/rules/` records what is implemented. This repository is a private prototype. Publishing a CATAN-based derivative work requires authorization under the publisher's [IP guidelines](https://www.catan.com/guidelines-dealing-intellectual-property-catan).
