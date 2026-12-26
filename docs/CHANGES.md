# What changed on 26 and 27 December 2026

Everything below is on the branch `claude/musing-nobel-01ae9d`, on top of `0b8d479`. The rules of the game did not change.

## In numbers

Old and new Docker images, run one after the other on the same computer, twice each, 300 moves per run (`npm run measure`). Ranges are the two runs.

| What a browser pays | Before | After |
|---|---|---|
| First visit to the menu | 796 KB | 301 KB |
| Opening a table | 247 KB | 114 KB |
| Data per move | 34.7–34.8 KB | 2.9–3.4 KB |
| Script time per move | 11.1 ms | 6.2–6.7 ms |
| Main thread per move | 18.1–18.3 ms | 12.4–13.7 ms |
| All browser CPU per move, painting included | 42.5–43.6 ms | 33.3–37.3 ms |
| CPU just after a move | 22–26% of a core | 6–7% |
| CPU while you choose where a road goes | 43–44% of a core | 0.1% |
| CPU while it is your turn to roll | 4.3% | 3.4–3.6% |

| Docker | Before | After |
|---|---|---|
| Server image | 522 MB | 288 MB |
| Client image | 77.2 MB | 79.5 MB (it now holds compressed copies) |
| Ports a player must reach | 8080 and 2567 | 8080 |
| Memory, client and server | about 6 MB and 25–28 MB | 4.8 MB and 26 MB |

## New for players

- **20 new sounds**, all made by the browser itself: nothing was downloaded. The start and end of a game, winning, a 7, a new offer, longest road and largest army, a decision that waits for you, a refused move, chat, and players who leave or return. Expansions have their own: sails, knights' steel, barbarian drums, wagons, fish, coins, city progress and discoveries. A move that a timer makes for someone is heard too.
- **The sea in the background**, a switch in the table menu. It is off until you want it.
- **Dropped connections repair themselves.** The table stays on the screen with a notice, and the browser takes the seat back for up to five minutes. It does not fight over a seat that was opened in another tab or given to someone else. A phone that wakes up checks whether its connection is still alive.
- **How to play**, in our own words: the base game, 5–6 players, all four expansions and all 20 scenarios. It is in the main menu, and the Guide (H) at the table shows the rules of the game being played: it leaves out what the mode replaces, and uses the table's own discard limit.
- **Greyed-out buttons say why**, for example "Road (R): You need 1 brick and 1 lumber more".
- **The dice chart** marks what fair dice would have given by now, also on the results screen.
- **Quick messages** in the chat, sent with one click. The event ribbons no longer fly over the open chat.
- **A way out**: "Leave" in the lobby, "Leave table" with a check during a game, and "Stop watching" for spectators.

## Faster and lighter

- The server sends a browser only the parts of the board that changed and only new log entries, instead of the whole board and log after every move.
- Waiting costs almost nothing: spots and ships bob a few times and then rest instead of moving forever, and the sound hardware sleeps after four quiet seconds.
- The tiles and harbors are drawn once instead of after every move, the game log finds its free spot with a third of the work, and flying cards measure the page once instead of card by card.
- Docker serves compressed files, and browsers keep them until a new version is built.

## Docker

- Players need one port. nginx passes the game's connection on to the server; port 2567 still works for scripts. A rebuilt server is found again within seconds, without restarting the client.
- The server image holds only what the server needs, and the server no longer runs as root.
- Both containers have health checks, and the client waits until the server is healthy.
- `VITE_SERVER_URL` now works for Docker builds. The README promised it, but the Dockerfile ignored it.

## Fixed

- Leaving the sandbox no longer ends in "Connection lost" on the menu.
- An error message at the table goes away after seven seconds. It used to stay until the next one.
- "Copy invite link" works over plain http, as on a home network. It did nothing there, and the lobby still said "Copied".
- The server said "All 3–4 players must be ready" to tables of 5 and 6.
- On a phone, the table menu, guide and dice chart opened behind the row of buttons and ran off the right edge.
- If the table is gone because the server restarted, the page says so instead of asking you to rejoin.
- If drawing the page fails, there is now a page with a reload button instead of a blank one.
- The browser tab has an icon, and the page asks search engines not to list it.
- A browser test of the 3D table failed about one time in three. It has not failed since.

## Proof

- **Unit tests:** 395 pass (383 before). New ones cover the changes-only snapshots, sounds for every expansion, the reasons on buttons, and the guide: for each of the 20 scenarios it must agree with the rules engine about the robber, the pirate, both awards and the bank's rate.
- **Browser tests:** 89 pass (83 before). New ones cut a player's connection in the middle of a game, give a dropped player's seat away, copy the link without a clipboard, and render all 32 sounds to check that each can be heard and none is distorted.
- **Docker, with real browsers on port 8080 only:** two browsers and a script set up a game by clicking and rolled the dice. Then nginx was restarted in the middle of the game: both browsers took their seats back by themselves, and the roll was still in the chart. A page reload also got its seat back, test-only commands were refused, and the smoke tests passed through both ports.
- **Docker, the harder cases:** a table left idle for 100 seconds kept its one connection. A new server container with a different address was reachable again after about 2 seconds, with nginx untouched. My first version failed this with error 502 until nginx was restarted; that is fixed. A browser left open during the restart said the table is closed.

## Not done

- **Bots and games that survive a restart** need your decision (`ROADMAP.md`, "Decisions" 1 and 2). A server restart still ends every game.
- **The sounds were checked by measurement, not by ear.** The volume slider and mute cover all of them. To change one, edit its line in `NOTES` in `apps/client/src/sound.ts`.
- Only Chromium was tested, not Safari or Firefox, and no real phone. Lost connections were simulated by closing them and by restarting nginx, not by pulling a cable or losing Wi-Fi.
- `Dockerfile.e2e`, the browser tests inside a container, was not run.
