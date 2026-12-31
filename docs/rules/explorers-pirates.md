# Explorers & Pirates rules spec (our words)

Source: the 2025 CATAN Explorers & Pirates rulebook (linked in `AGENTS.md`). This file restates the rules we implement; it copies no rulebook prose or art. The base game applies unless stated here. 3–4 players. No cities, no development cards, no robber, no Largest Army. Longest Route works as in the base game.

## Scenarios

The Mission Guide (the four smaller scenarios) is not one of the linked books, so we build them from the full rulebook by switching missions on or off. Target scores for the four smaller scenarios are our choice.

| Scenario | Unexplored regions hold | Missions | Target |
|---|---|---|---|
| `landHo` | land and sea | none | 8 |
| `pirateLairs` | land, sea, gold fields | pirate lairs | 10 |
| `fishForCatan` | land, sea, fish shoals | fish | 10 |
| `spicesForCatan` | land, sea, spice farms | spices | 10 |
| `explorersPirates` | all of them | all three | 17 |

## Board and setup

- A home island of 14 land hexes, the Council of Catan hex in the sea to its east, and two unexplored regions (parrot and goose) of 16 face-down hexes each. Hexes that a scenario does not use are sea.
- Parrot region: 2 ore, 1 grain, 1 wool, 1 lumber, 1 brick, 1 sea, 3 gold fields, 3 shoals (1–3), 3 spice farms. Goose region: 1 ore, 2 grain, 1 wool, 1 lumber, 1 brick, 1 sea, 3 gold fields, 3 shoals (4–6), 3 spice farms.
- Each player starts with 2 gold. Each places a harbor settlement on a coast corner of the home island with a ship (carrying a settler) beside it, then, in reverse order, a settlement and a road on the island. The second settlement pays one card per adjacent hex.
- Pieces per player: 5 settlements, 4 harbor settlements, 15 roads, 3 ships, 2 settlers, 9 crews.

## The turn

1. **Production.** As the base game. A player who receives no cards (and no gold) from a non-7 roll takes 1 gold. A gold field with a cleared lair pays 2 gold per building. On a 7 players discard half of a hand above 7 (gold raises the limit by its count), then the roller activates a pirate ship.
2. **Action.** Trade, build, spend gold. 3 cards of one kind buy 1 card of another or 1 gold from the supply. 2 gold buy any 1 card, twice per turn.
3. **Movement.** Ships move, load and unload, explore, fish, deliver and chase the pirate. We do not force the order of phases: any of these may be done in the action phase after the roll.

## Building

- Road 1 brick + 1 lumber. Settlement or settler: brick, lumber, wool, grain. Harbor settlement: 2 grain + 2 ore; it replaces a coastal settlement, counts 2 VP and produces like a settlement. Ship: lumber + wool. Crew: wool + ore. Extra ship move: 1 wool, once per ship per turn.
- Roads and settlements need explored hexes: no corner or edge may touch a face-down hex, a gold field whose lair is uncleared, or a spice farm where the player has no crew.
- A harbor settlement and a ship each hold one large piece (settler, fish haul) or two small pieces (crew, spice sack). Pieces move between a harbor settlement and a ship that has an end at it. A new ship goes on an open-sea edge next to one of the player's harbor settlements (at most 2 ships per edge). A bought settler or crew goes into one of the player's harbor settlements or a ship with an end at one. With no ship left in the supply, buying one returns the player's oldest ship and its cargo to the supply; the player may first recall an empty ship of their choice instead.

## Ships and exploring

- A ship has 4 movement points (one per edge), +1 per Swift Voyage crew, or 6 with the paid extra move. Ships may pass other ships but end on an edge with at most one other ship. A ship moves in several steps while points remain.
- Ships stand on edges whose hexes are all open sea. When a ship ends at a corner of a face-down hex, that hex is turned over and the ship's movement ends. Land hexes take a number disc; the discoverer takes 1 card of that resource, or 2 gold if the hex gives no card. A gold field gets a hidden lair token; a spice farm gets a sack per player.
- A settler aboard a ship founds a settlement at either end of the ship (Distance Rule applies). The ship and settler return to the supply.

## The pirate

- A player's pirate ship starts off the board. Placing it removes any other pirate ship. It goes on a sea hex not touching the home island, never the Council hex, and never where it already is. The placer steals 1 random card (or 1 gold if the victim has no cards) from a player with a ship on that hex.
- A player moving a ship onto, off or around the edges of an opponent's pirate hex pays 1 gold per ship per turn.
- A ship that has not moved and has an end at the pirate hex may try to chase the pirate: 1 die per such ship; a 6 succeeds (Pirate Bonus changes this). The chaser then places their own pirate ship.

## Missions

Each mission has a 7-space track. A marker advances one space per step; each space scores 1, 1, 2, 2, 2, 3, 3 VP (the number at your marker, not a running total). The first player to lead a track takes its 1 VP bonus tile; a tie keeps the earlier holder.

- **Pirate lairs.** Crews unloaded from a ship onto a gold field. The third crew captures it. When the active player ends their turn the lair is cleared, still within that turn, so its points can win them the game: each player with crews takes 2 gold and a step; each rolls a die plus crews, the highest (then more crews, then rerolls) is the hero, takes one more step and returns one crew. The number is revealed, the hex produces and may be built on. Remaining crews may board a ship later.
- **Fish.** Once per turn roll a die: if it matches an explored shoal with no haul, no pirate ship and hauls left (6 in all), a haul appears there. A ship with an end at the shoal loads it; at the Council hex it scores one step. A pirate placed on a shoal removes its haul.
- **Spices.** A ship with a crew and an end at a spice farm leaves that crew there for good and loads a sack (one per player per farm). Delivered at the Council hex, each sack scores a step.
- **Spice farm abilities** (one crew per player per farm; each ability exists on two farms): Pirate Bonus (chase also succeeds on the farm's number; with both, on 4–6), Swift Voyage (+1 movement point, +2 with both), Fast Gold (1 card for 1 gold per turn, 2 with both).

## Our shortcuts

- Layout, number discs of the regions, lair numbers and the Pirate Bonus numbers are our own: the book's picture of the map was read for shape, not number for number.
- 14 of the 15 island discs are used (one 3 left out).
- Mission targets for the four smaller scenarios are chosen, not taken from the Mission Guide.
- Setup places the harbor settlement and ship first and the settlement and road second (reverse order), not both settlements before roads.
- Any coastal corner of the home island may hold the first harbor settlement (the book marks specific corners). Every corner of the Council hex counts as an anchor.
- Movement is not a separate phase, and one ship need not finish moving before another starts. Pieces swap through a harbor in two moves; removing a piece to make room is not offered.
- Gold is a card in the hand: it counts toward discards (the limit rises by the gold held) and can be traded between players.
- The 3:1 trade and 2-gold purchases apply everywhere; there are no ports.
- Two-player variant not built.
