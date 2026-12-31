# Traders & Barbarians rules spec (our words)

Source: the 2025 CATAN Traders & Barbarians rulebook (linked in `AGENTS.md`). This file restates what we implement; it copies no rulebook prose or art. One scenario per game, 3–4 players, base rules apply unless stated. Each scenario has its own map (`tb-<name>`) and rule module under `packages/rules/src/tb/`.

## Common
- **Gold** (Rivers, Barbarian Attack, Traders & Barbarians): kept apart from the hand, so never discarded or stolen. Supply 100. Bank trade: resources for 1 gold at the normal bank rate. Spend 2 gold for 1 resource of choice, up to twice a turn.
- Special hexes are `desert` terrain with no number; the module marks their role in its own state.

## Fishing on Catan (target 10, 11 with the old boot)
- The desert becomes the lake, placed in the inner seven hexes. Six fishing grounds sit on evenly spaced sea cells at the coast. Lake numbers 2, 3, 11, 12; grounds 4, 5, 6, 8, 9, 10.
- A producing lake or ground gives each settlement 1 and each city 2 secret fish tokens (30: eleven 1s, ten 2s, eight 3s and the boot). The roller's side draws first. A second starting settlement touching the lake or a ground gets 1 token.
- Fish are not cards: not in the hand count, not stealable, not tradable. Hold at most 7. When the stack is empty, the spent tokens are shuffled into a new one.
- Spend exact-enough tokens (excess is lost) once per action: 2 remove robber, 3 steal a random card, 4 take a resource, 5 free road, 7 free development card.
- The robber starts off the board and may sit on the lake, never on grounds, and blocks the lake's numbers. The boot is shown when drawn; its holder needs 1 more VP and may give it to a player with the same or more visible VP.

## Rivers of Catan (target 10)
- Two rivers (4 and 3 hexes, in rows) end in swamps; the 2 river hexes with no swamp keep their own terrain. Roads cannot use bridge sites (the shared edges along a river plus its mouth). The 2 disc shares the 12's hex; when the bank cannot pay everyone on a 2, nobody is paid, as on any roll.
- 1 gold for each settlement on and each road along a river hex. Bridges: 3 each, cost 2 brick + 1 lumber, connect to own roads/buildings (not past a rival's building), 0 VP, count as roads for the longest route, for continuing roads and for settling at their ends, pay 3 gold.
- Wealthiest Catanian (+1 VP): the single holder of the most gold. Poor Catanian (−2 VP): everyone with the least gold.

## Merchant Trains (target 12)
- The desert is the watering hole in the centre. After a turn in which you built a building, one wagon is voted onto the board: each player in turn order bids wool/wheat cards (all to one place), cards return to the supply. Most votes at a place wins; else the biggest bidder chooses; else the player whose turn it was.
- Wagons start on three alternating edges of the hole or extend a train head; trains don't branch. A building between two wagons is worth +1 VP. A road with a wagon counts 2 for the longest route.

## Barbarian Attack (target 12)
- Castle ring map: 12 coastal hexes (a number each except the castle and desert). Barbarians sit on the 2 and the 12. After each building (not in setup) the builder rolls up to three times (sevens and repeats rerolled); a hex with fewer than 3 barbarians gets one; at 3 it is conquered (no production, no building on it, buildings touching only conquered hexes score 0 and lose their port).
- Development cards are played at once: Capture, Knighthood (castle edge), Swift Knight (any edge), Treason (2 gold, move 2 barbarians from two different coastal hexes to two others that are not conquered; the supply fills in when the coast has too few). Knights stand on edges and move 3 edges (5 for a wheat) once per turn; a castle knight must move.
- At the end of a turn, while it is still that player's (so its prisoners can win them the game), clockwise from the 4, a coastal hex with more knights than barbarians is won: barbarians become prisoners shared among involved players (dice and 3 gold as the book says), one die roll removes knights of one edge orientation for 3 gold each. 2 prisoners = 1 VP. A 7 discards then steals from a chosen player; there is no robber.

## Traders & Barbarians (target 13)
- Three commodity hexes (quarry, glassworks, castle) with numberless centres, three barbarians on edges, no 2 or 12 (rerolled), no longest road or army, second setup piece is a city, 5 starting gold.
- Wagons: each player has one, on its city, with 5 levels: MP 4/5/6/7/7, gold per delivery 1–5, drive-off die range none/6/5–6/4–6/3–6. An upgrade costs 1 lumber, 1 wool, 1 ore; four upgrades give 1 VP. A step costs 2 MP, 1 on own road, 1 MP + 1 gold to the owner on a rival road, +2 over a barbarian. Once a turn 1 wheat adds 2 MP. Entering a plaza ends movement, delivers a wanted token (1 VP + gold) and draws a new one. A 7 moves a barbarian (stealing from the road's owner).
- Development cards (25): knight 16, road building 3, swift journey 3, victory point 3 (hidden, counted toward the win and shown in the final score).
- 5–6 players: the 30-hex board with the same three commodity hexes. The other 27 hexes are 7 forest and 5 of each other terrain; their numbers are the large board's without the 2s and 12s, plus a 4, a 9 and a 10. This layout is our own: the extension book is not among the supplied rulebooks.

## Our shortcuts
- The variants Harbors, Event Cards and Catan for Two are not built. Friendly Robber is a house rule in the lobby, for every mode.
- Gold cannot be traded between players. Fishermen: no "swap a token at 7"; the lake is not fixed to the book's spot. Rivers: layout and the bridge-site reading are our interpretation; all-tied players each hold the Poor tile.
- Merchant Trains: bids are simultaneous and public; no majority-chooser step.
- Barbarian Attack: knights may move any time in the action phase, not only at the end; orientation pairs of the loss die are arbitrary.
- Traders & Barbarians: wagon interior paths, "X" markers and the book's commodity hex positions are replaced by plaza entry from any corner (2 MP) and three fixed coastal hexes; later wagon upgrade costs reuse the first one; the Swift Journey card refills MP once.
