---
name: ship-me
description: Ship this worktree or branch - merge it with main, resolve conflicts, run every test, push to main when all pass, then close the session. When tests fail, explain them and fix on "go".
disable-model-invocation: true
---

# Ship me

Typing `/ship-me` is the user's go-ahead to commit this session's work, push it to `main`, and archive this session once everything passes. Do not ask for those again. Work is usually pushed as soon as it is finished, so it is often on `main` already: then `/ship-me` just means close. Unfinished ideas, open questions and drafts go in the final report; they do not keep the session open.

Nothing reaches `main` until the merged result has passed every check.

Use the Bash tool for the commands. Never force-push, `git stash`, skip or weaken a test, or `git add -A`.

## 1. Commit, and see what is left to ship

```bash
git status -sb && git fetch origin && git log --oneline origin/main..HEAD
```

- `main` and a detached HEAD are fine: the push in step 5 works from both.
- Commit uncommitted work that belongs to this branch, adding files by name. Leave out logs, screenshots and personal files, and list what you left out. Ask only when you cannot tell whether a file belongs.
- No commits ahead of `origin/main` after that: the work has already shipped. Skip to step 6 and close the session.

## 2. Merge main into this branch

`main` is usually checked out in the main folder, so a worktree cannot switch to it. Bring it here instead:

```bash
git merge origin/main
git log --oneline origin/main..main   # commits on local main that were never pushed
```

If the second command lists commits, run `git merge main` too and name them in the final report: they ship with this work.

Conflicts: read both sides and the commits behind them, and keep the intent of both. For `package-lock.json`, take main's side and run `npm install`. Ask only when the two sides truly contradict each other. Check that no conflict markers are left, then commit the merge.

## 3. Test the merged result

Run `npm ci` first if `node_modules` is missing or the merge changed `package-lock.json`. Without it a worktree silently tests the main folder's code.

Run this in one call with a 10-minute timeout:

```bash
LOGS=$(mktemp -d)
# Free ports and CI=1: otherwise the browser tests may reuse another checkout's server.
read E2E_CLIENT_PORT E2E_SERVER_PORT < <(node -e 'const n=require("net"),a=n.createServer().listen(0,()=>{const b=n.createServer().listen(0,()=>{console.log(a.address().port,b.address().port);a.close();b.close()})})')
export E2E_CLIENT_PORT E2E_SERVER_PORT CI=1
SECONDS=0
npm run typecheck > "$LOGS/types.log" 2>&1 & TYPES=$!
npm test > "$LOGS/unit.log" 2>&1 & UNIT=$!
npm run test:e2e > "$LOGS/browser.log" 2>&1 & BROWSER=$!
wait $TYPES; TYPES=$?; wait $UNIT; UNIT=$?; wait $BROWSER; BROWSER=$?
echo "types=$TYPES unit=$UNIT browser=$BROWSER seconds=$SECONDS logs=$LOGS"; tail -n 15 "$LOGS"/*.log
```

All three must be 0. They run side by side to save time, each with its own log.

**Time budget: 60 seconds on a quiet computer.** Over it, check the load with `powershell -c "(Get-CimInstance Win32_Processor).LoadPercentage"` once the tests have ended. Above 40, something else slowed them: put the time in the report and carry on. Otherwise treat it as a failed check, and find which test or commit made them slower. Never raise the budget without asking.

## 4. If anything fails

Do not push and do not close the session.

1. Find the cause of each failure: read the log, the test and the code, and run the failing test alone. If it passes alone, call it flaky rather than fixed. Say whether this branch, main or the merge caused it. Change nothing yet.
2. Notify the user with `PushNotification` (load it with ToolSearch), for example "ship-me stopped: 2 tests failing in ck.test.ts".
3. Report in plain words, grouping failures with one cause: which tests fail, what is broken for a player, why, and the fix you propose with its files.
4. End with: **Say "go" and I'll fix it and carry on shipping.**

On "go": make those fixes, commit, and restart from step 2. Continue through to the push without asking again. If checks still fail, report again from the top of this step.

## 5. If everything passes, push

```bash
git push origin HEAD:main
```

If the push is rejected because `main` moved, go back to step 2 and test again. For any other error, report it and stop.

Then bring the local `main` up to date:

- In a worktree, if the main folder is on `main`:
  ```bash
  git -C "$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")" merge --ff-only origin/main
  ```
- In the main folder: `git switch main && git merge --ff-only origin/main`

If this is refused, report why and leave it alone: the push has already landed.

## 6. Close

Write the final report first, because closing ends the conversation: what shipped (now or earlier), the commit now on `main`, conflicts and how they were resolved, and anything left out.

Then load `mcp__ccd_session_mgmt__archive_session` with ToolSearch and call it with `session_id: "self"` and reason `Shipped to main`. The app also cleans up the worktree. If the tool is missing or refuses, say that the work is on `main` and the session can be closed by hand.
