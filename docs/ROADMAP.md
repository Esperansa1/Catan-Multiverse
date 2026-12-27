# Catan World: what it must do, and what is left

The base game and all four expansions are playable. How it was built phase by phase is in git: `git show 88acb0a:docs/ROADMAP.md`.

## Requirements

Every requirement names the person who asked for it. **Esperansa** owns the project and is the only person who can add or drop one. Only the numbered decisions below and "Limits set by the owner" in `CLAUDE.md` count as proof of a request; a commit does not, because Claude's commits carry Esperansa's name too. Where the repository records no request, the ledger says so. Those may have been asked for in a chat that nobody wrote down, so the owner confirms them; what stays unconfirmed is the first thing to cut.

| Requirement | Asked by | Where it is written | Verdict |
|---|---|---|---|
| Play the base game and four expansions in private rooms | Esperansa | Decision 4 and `CLAUDE.md`, "Limits set by the owner" | Keep: this is the product |
| Official rulebooks are the authority, no rulebook prose or art copied | Esperansa | `CLAUDE.md`, "Limits set by the owner" | Keep |
| Private until publication rights are resolved, no official logos | Esperansa | `CLAUDE.md`, "Limits set by the owner", decision 5 | Keep |
| Games live in memory, no database | Esperansa | Decision 1 | Keep: it removes a whole layer |
| No bots | Esperansa | Decision 2 | Keep |
| One expansion per game | Esperansa | Decision 4 | Keep. The rules now take one module instead of combining many |
| Turn timers with forced defaults | Esperansa | Decisions 3 and 6 | Keep |
| The server alone draws dice and cards, and hides secrets | Nobody on record | `CLAUDE.md`, "Architecture" | Keep: without it players can cheat |
| Docker Compose starts everything | Nobody on record | `CLAUDE.md`, "Architecture" | Keep: the only way to host a game for friends |
| Chat and spectators | Nobody on record. Decision 3 put them out of scope | `README.md` | Shipped and tested. **Owner to confirm or drop** |
| Replay, results and the last three finished games | Nobody on record | `README.md` | Shipped. The recorder also proves the rules repeat exactly. **Owner to confirm or drop** the reopening of earlier games |
| 3D table | Nobody on record | `README.md` | Shipped, the largest client part. **Owner to confirm or drop** |
| Sea sound, in-app guide, keyboard shortcuts | Nobody on record | `README.md` | Keep: small |
| House rules (Friendly Robber, balanced dice) | Nobody on record | `HOUSE_RULES` in `constants.ts` | Keep: small |
| 5–6 players in expansions | Nobody on record | `docs/rules/` | Keep: it reuses the base game's 5–6 code. The layouts are our own, because we have no 5–6 rulebooks |

## Decisions

Made by the owner. Ask before reversing one.

1. **Persistence:** not needed for now. Games stay in memory, and a server restart ends them.
2. **Bots:** not needed for now. `legalActions` drives the random-play test and the sandbox demo players.
3. **Turn timers:** in scope. Chat and spectators were called a bonus and out of scope; both have shipped since (see the ledger).
4. **Combinations:** not allowed for now. A game uses the base game plus at most one expansion.
5. **Art:** new assets come from downloads, our own generated art, or colonist.io. The project will not be published, so asset licensing is not a blocker.
6. **Timer expiry:** the turn ends automatically. A decision that must be made before the game can go on gets the smallest forced default: required discards are picked at random, open trade offers are declined, and a required robber or placement move picks a random legal option.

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
