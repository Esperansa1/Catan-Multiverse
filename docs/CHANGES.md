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

# Lighter on weak computers (28 and 29 December 2026)

Production builds from before and after, in Chrome on the same computer (i7-8700K, GTX 1070). Weak computers were imitated: Chrome slowed the processor down 6 times, or drew without the graphics card. Frames a second, more is smoother; the screen shows at most 144, and 60 without a graphics card. The window was 1920×1080 with the slowed processor, and 1366×768 for its zooming row and in the other columns.

| | Slowed processor | | No graphics driver (Microsoft Basic Render Driver) | | No graphics card | |
|---|---|---|---|---|---|---|
| | Before | After | Before | After | Before | After |
| Dragging the flat board | 27–31 | 114–135 | 118–132 | 118–133 | 60 | 60 |
| Zooming the flat board with the wheel | 53–54 | 127–128 | 10–13 | 116 | 60 | 60 |
| Flat board while you choose a spot | 91–95 | 127–141 | 34–37 | 116–130 | 60 | 60 |
| Turning or dragging the 3D table | 13–22 | 40–47 | 18–21 | 93–107 | 4–5 | 41–51 |
| Opening the 3D table, until its first picture | 7.3–9.6 s | 4.6–4.7 s | 2.0–2.1 s | 0.7 s | 2.9–3.1 s | 1.3–1.4 s |
| Longest standstill of the page meanwhile | 3.1–4.3 s | 0.5 s | 1.1–1.2 s | 0.15 s | 1.9–2.0 s | 0.1 s |

At full speed with the graphics card the 3D table opens in 0.7 s instead of 1.8–2.0 s, and the page stands still for 0.1 s of it instead of 1.1 s.

The same with the whole browser kept to one of the computer's six cores, which is nearer to a real weak computer (1366×768, one to four runs):

| One core | Graphics card | | No graphics driver | | No graphics card | |
|---|---|---|---|---|---|---|
| | Before | After | Before | After | Before | After |
| Dragging the flat board | 126 | 130 | 34–37 | 42 | 60 | 60 |
| Zooming the flat board with the wheel | 122 | 131 | 4 | 82–103 | 31 | 60 |
| Flat board while you choose a spot | 132 | 130 | 9–10 | 66–69 | 60 | 60 |
| Turning or dragging the 3D table | 121–127 | 126–130 | 6 | 20–28 | 4 | 33–50 |
| Opening the 3D table, until its first picture | 2.0 s | 1.5 s | 3.7 s | 1.7–2.2 s | 3.2 s | 1.5–1.6 s |
| Longest standstill of the page meanwhile | 1.2 s | 0.7 s | 1.6 s | 0.2–1.0 s | 2.0 s | 0.15 s |

- **Flat board:** dragging it no longer restyles every piece on it, nor draws the wood that lies unseen under the sea: on one core without a graphics driver, a drag that goes on now shows 103–116 frames a second instead of 70–87. The coast is drawn in solid colours, which look the same and take far less time, all gold borders are one shape, and the waves stop where no screen shows them: drawing the board afresh takes a quarter less. On that one core a single press of a zoom button still stutters. Zooming stretches the picture there is while the wheel turns, and draws it sharp once it stops. Markers and ships move in small steps for a few seconds instead of repainting the board on every frame.
- **3D table, drawing:** some 120,000 triangles in 210 draws a frame instead of 510,000 in 470. Shadows are drawn again only when something that casts one has moved. What lies on top is drawn first, so less is painted twice.
- **3D table, opening:** the ground of each terrain takes a fraction of the painting it did, there are 17 graphics programs instead of 23 and they are prepared side by side, and pictures go to the graphics card while the page waits for those. The board is laid a part at a time, a frame each, and the table is shown once its first picture is finished, so the page rarely has to wait for it. It takes clicks only from then on.
- **Clicks:** a quick click right after a drag was ignored until the next frame, which a slow computer takes long to draw. Now it counts.
- **On a slow computer** the 3D table notices slow frames and draws coarser while something moves, then as fine as the screen again. Computers with 4 processor threads or fewer do not get the extra-fine picture. Without a graphics card it is always coarser, with a simpler light, no shadows and no smoothing of edges.

The rules did not change. Small round things in 3D, such as wheat and wool, look slightly more angular than before. The dark specks that software drawing left on the sea are gone.

Not checked: a real weak computer or built-in graphics, and any browser but Chrome and Chromium.
