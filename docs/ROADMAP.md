# OrCatan: what it must do, and what is left

The base game and all four expansions are playable. How it was built phase by phase is in git: `git show 88acb0a:docs/ROADMAP.md`.

## Requirements

Every requirement names the person who asked for it. **Esperansa** owns the project and is the only person who can add or drop one. A new requirement needs a line here with a name and a date before anyone builds it. The dates are those of Esperansa's own messages to Codex (October 2026) and Claude (December 2026); "decision" and "limit" point to the list below and to "Limits set by the owner" in `CLAUDE.md`. A commit proves nothing, because the agents commit under Esperansa's name.

| Requirement | Asked by | Verdict |
|---|---|---|
| Self-hosted game for several private lobbies, with a client and a server | Esperansa, 18 Oct | Keep: this is the product |
| All four expansions, chosen in the lobby, and many maps | Esperansa, 18 Oct | Keep |
| The official rulebooks decide | Esperansa, 18 Oct, limit | Keep |
| No database, nothing survives a restart | Esperansa, 18 Oct, decision 1 | Keep: it removes a whole layer |
| React with an SVG board, Colyseus, a separate rules package, Tailwind, Vitest and Playwright, Docker Compose | Esperansa, 18 Oct | Keep |
| The server owns the game | Esperansa, 18 Oct | Keep: it is also what stops cheating |
| Named constants instead of magic numbers; expansions plug in through interfaces and a base class | Esperansa, 18 Oct | Keep |
| Every working version goes to `main` | Esperansa, 18 Oct, limit | Keep |
| Open source | Esperansa, 18 Oct | **Dropped** by decision 5 and the publication limit: publishing needs the publisher's permission |
| Look and trade menu like the pictures in `references/` | Esperansa, 18 Oct | Keep the pictures. The players and the bank have since moved onto the map (26 Dec) |
| Sandbox | Esperansa, 18 Oct | Keep |
| Sounds for turns, dice, robbing and buttons | Esperansa, 18 Oct | Keep |
| Containers get only the memory they need | Esperansa, 18 Oct | Keep |
| One expansion per game | Esperansa, decision 4 | Keep. The rules now take one module instead of combining many |
| No bots | Esperansa, decision 2 | Keep |
| Turn timers with forced defaults | Esperansa, decisions 3 and 6 | Keep |
| Players, bank and chat on the map; the game log behind a movable button; no sidebar | Esperansa, 26 Dec | Keep. This replaces decision 3 for the chat |
| 3D table that can be switched with the flat board at any time, and works on phones | Esperansa, 26 and 27 Dec | Keep |
| Browser tests and unit tests in about 30 seconds with little CPU | Esperansa, 25 and 26 Dec | Keep |
| Less computing per move, a tested Docker setup, and a written summary with proof | Esperansa, 26 Dec | Keep: `docs/CHANGES.md`, checked again with `npm run measure` |
| New features and sounds of Claude's own choice | Esperansa, 26 Dec, without naming any | Keep what came of it: the guide, reasons on greyed-out buttons, quick messages, sea sound |
| Spectators | Esperansa, confirmed 27 Dec when asked | Keep. Claude's idea at first; this replaces decision 3 |
| Results, rematch and replay, also of earlier games | Esperansa, confirmed 27 Dec when asked | Keep. Claude's idea at first. The recorder also proves that the rules repeat exactly |
| House rules (Friendly Robber, balanced dice) | Esperansa, confirmed 27 Dec when asked | Keep. Part of the lobby design picked on 26 Dec |
| The host chooses in the lobby which robber the game has; the first eight new ones have a big nose | Esperansa, 31 Dec | Keep. Only its look changes |
| Looks are chosen at a stop of their own in the lobby, built so that many kinds of piece can get skins | Esperansa, picked from three designs on 1 Jan | Keep. The Sandbox has no lobby and stays classic |
| Many more looks, some decorated and some quite different (a city that is a settlement twice as high). The host picks those of the game's pieces, each player those of their own | Esperansa, 31 Dec | Keep. Robber and pirate ship are the game's; settlement, city, road, ship and knight are personal. Which looks is Claude's choice. Knights got their own on 1 Jan, at the owner's request (the Elder). The other pieces only one expansion has (walls, wagons, harbour settlements, the ships of Explorers & Pirates) have none, and a choice lasts as long as the room |
| 5–6 players, also in the expansions | Esperansa, confirmed 27 Dec when asked | Keep. Base games follow an official rule. The expansion layouts are our own, because we have no 5–6 rulebooks |
| GitHub tests every push, and `main` puts public images on Docker Hub once the tests pass | Esperansa, 28 Dec | Keep: `.github/workflows/ci.yml`. Decision 7 |
| More sounds for everything, and more animations | Esperansa, 31 Dec | Keep. Which ones is Claude's choice: each follows something that happens in the game, runs once and rests, and reduced motion stops it |
| Several trade offers from one player open at the same time, to everyone | Esperansa, 31 Dec | Keep. Up to 3 (`maxOpenOffers`), our own number. They are alternatives: two may count on the same card, and a trade withdraws those its maker can no longer pay |

### Cut and put back

The clean-up of 27 December 2026 deleted 11 files. Four came back, because Esperansa had supplied them or asked for them: the two pictures in `references/`, `docs/CHANGES.md` and `scripts/measure.mjs`. The asset check came back as a unit test. Still gone: two Dockerfiles for tests (Esperansa asked on 18 October to develop without Docker), the script that unpacked the art (done, its input is gone), a static file server, the timer smoke test (`room.test.ts` covers timers) and its helper.

## Decisions

Made by the owner. Ask before reversing one.

1. **Persistence:** not needed for now. Games stay in memory, and a server restart ends them.
2. **Bots:** not needed for now. `legalActions` drives the random-play test and the sandbox demo players.
3. **Turn timers:** in scope. Chat and spectators were called a bonus and out of scope at first; the owner has since asked to keep both.
4. **Combinations:** not allowed for now. A game uses the base game plus at most one expansion.
5. **Art:** new assets come from downloads, our own generated art, or colonist.io. This assumed that the project would not be published; decision 7 has since made the client image, with its art, public.
6. **Timer expiry:** the turn ends automatically. A decision that must be made before the game can go on gets the smallest forced default: required discards are picked at random, open trade offers are declined, and a required robber or placement move picks a random legal option.
7. **Docker images:** public on Docker Hub (28 December 2026), an exception to the limit on keeping the project private. The publisher's permission and the rights to third-party art are still unresolved.

## What the rules leave out

The specs in `docs/rules/` have the details.

- **5–6 players:** the grand maps space their harbors evenly instead of copying the printed board. Not offered, for lack of a source for the layout: Barbarian Attack, and every Seafarers scenario except New World. Extra pieces and progress cards of the extension boxes are not built.
- **Seafarers:** gold gives no starting card during setup. Fog in the sea ring only approximates the physical frame. Port tokens in The Forgotten Tribe are placed automatically. Shuffled setups are offered only in New World. Which cost belongs to which wonder was read from the pictures.
- **Cities & Knights:** the seven steps of the barbarian track were not checked against the book's picture. The server picks which city is pillaged. Commercial Harbor is played in one go.
- **Traders & Barbarians:** the variants Harbors, Event Cards and Catan for Two are not built. Players cannot trade gold with each other. The layouts of Rivers and Merchant Trains are our reading of the pictures, and later wagon upgrades reuse the first price.
- **Explorers & Pirates:** the layout, region numbers, lair numbers and Pirate Bonus numbers are our own. The four smaller scenarios use our targets (8, 10, 10, 10). Turn phases are not enforced, a piece cannot be removed to make room, and the two-player variant is not built.

## What was never checked

- Only Chromium was tested: not Safari, not Firefox, and no real phone.
- The sounds were checked by measurement, not by ear. To change one, edit its line in `NOTES` in `apps/client/src/sound.ts`.
- Lost connections were simulated by closing them, not by losing Wi-Fi.
- Browser tests play one scenario per expansion. The other scenarios are covered by rules tests, random play and `actions.test.ts`.

## Ideas nobody asked for

Bots and surviving a restart reverse decisions 1 and 2. A guided first game was planned and never started. Build none of them unless the owner asks.
