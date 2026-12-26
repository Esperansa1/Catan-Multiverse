# Hex Harbor

A private, self-hosted browser prototype of a multiplayer hex-trading game. The current playable milestone is the 3–4 player base game. Expansion mechanics and scenario maps are not implemented yet; the rules package provides a module interface for later additions.

## Run locally

```bash
npm ci
npm run dev
```

Open `http://localhost:5173`. The client connects to the Colyseus server on port 2567. Create a room, share its link with two or three other players, and have everyone ready up. For a production-style build, run `docker compose up --build` and open `http://localhost:8080`. Both ports 8080 and 2567 must be reachable by players. Set `VITE_SERVER_URL` before building the client when the WebSocket endpoint is on another hostname or port. Compose limits the static client to 64 MiB and the in-memory server to 256 MiB (including a 160 MiB Node heap). For unusually many concurrent rooms, tune `CLIENT_MEMORY_LIMIT`, `SERVER_MEMORY_LIMIT`, and `SERVER_HEAP_LIMIT_MB` together.

Choose **Sandbox** on the main menu to open a ready-to-play table by yourself. Two demo seats complete setup automatically, and your hand starts with resources and development cards for trying builds, upgrades, and trades. Open the table menu to refill resources, prepare another roll, move the robber, reset the table, or switch maps. Demo players accept affordable offers automatically. Sandbox rooms are temporary and do not affect multiplayer rooms.

Games live only in memory. A server restart ends all rooms. When a player disconnects, the game pauses. They can reconnect using the private token in their browser storage, or the host can open that seat for an invited replacement. An empty room is removed after the configured timeout.

On the game table, drag the board to pan, use the mouse wheel or the zoom buttons to change scale, and use the target button to reset the view. Select a highlighted corner, edge, or hex, then confirm the piece with the icon above it; press Escape to dismiss. Select one of your settlements to see the city upgrade and its resource cost. Resource and development cards share the bottom hand row. Select a resource card to open the compact trade panel with that card offered. A valid bank-rate exchange goes straight to the bank; a wildcard request lets the recipient choose a resource when accepting. Sound effects can be muted from the settings menu. The board currently uses tile regions from the supplied `landing_page_map.png` while separate terrain tile files are pending.

The supplied HAR is kept in `references/colonist.io.har` and is ignored by Git. Run `node scripts/extract-har-assets.mjs` to reproduce the 102 assets in `assets/colonist/`. The client uses the extracted cards, piece icons, robber, dice, and player counters. These third-party assets keep this project private until publication rights are resolved.

## Project layout

- `packages/rules`: board geometry, state machine, base rules, visibility projection, and expansion module contract.
- `apps/server`: private Colyseus rooms, server-generated randomness, seat recovery, and per-player snapshots.
- `apps/client`: React interface and SVG board. SVG resource and piece assets come from `assets/` and are copied into the client build.

`npm run build` typechecks and builds every package. `npm test` runs Vitest rules tests. `npm run test:e2e` plays every mode in the browser with Playwright, on a client build it makes when the sources change; `npm run test:all` runs both side by side, which is the quickest full check; `npm run test:pictures` saves pictures of the art to `asset-screenshots/`. When local browser processes are unavailable, `docker build -f Dockerfile.e2e -t hex-harbor-e2e .` followed by `docker run --rm --ipc=host hex-harbor-e2e` runs the same test in a container.

## Rules and publication

The rules implementation follows the [base rulebook supplied for this project](https://www.catan.com/sites/default/files/2021-06/catan_base_rules_2020_200707.pdf). Expansion work should follow the linked official rulebooks in `AGENTS.md`. This repository is a private prototype. Publishing a CATAN-based derivative work requires authorization under the publisher's [IP guidelines](https://www.catan.com/guidelines-dealing-intellectual-property-catan).
