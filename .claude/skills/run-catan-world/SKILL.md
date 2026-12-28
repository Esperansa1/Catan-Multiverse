---
name: run-catan-world
description: Start, open, screenshot or drive Catan World locally (Colyseus server + Vite client) and play a Sandbox game in the browser. Use when asked to run or start the app, to see a UI change working, or to take a screenshot.
---

# Run Catan World

Game server on port 2567, Vite client on port 5173. Paths are relative to the repo root.

## Start

1. `node_modules` missing in this checkout: run `npm ci` first. Otherwise a worktree uses the main folder's code.
2. See who holds the ports: `netstat -ano | grep LISTEN | grep -E ":(5173|2567) "`. A server already there may belong to another worktree and show the wrong code, so use spare ports beside it and leave it running.
3. Start in the background:

```bash
PORT=2567 npm run dev                                                                          # usual ports
PORT=2571 CLIENT_PORT=5191 VITE_SERVER_URL=ws://127.0.0.1:2571 npm run dev                     # beside another copy
```

It is ready in about 15 seconds, when both ports listen. Rule edits show up by themselves.

## Use

Open `http://localhost:5173` (or your `CLIENT_PORT`) and click **Sandbox**. You land at `?room=<id>` on a table that is ready to play: you and two demo seats, 20 resource cards, 4 development cards. Look at a screenshot: board, hand, seats and dice should all be there.

Give the user the link, and say which checkout it runs.

## Stop

Stop the background task you started. Never stop whatever holds the port: it may be another session's server.

## Gotchas

- Do not start it with `preview_start` or `.claude/launch.json`: the launcher sets `PORT` to the client's port, the game server takes it, and the client cannot connect.
- Vite says "Failed to resolve import" for a font and the page is blank: run `npm ci`.
- Clicking the dice on a turn that was already rolled ends the turn.
