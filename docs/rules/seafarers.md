# Seafarers rules spec (our words)

Source: the 2025 CATAN Seafarers rulebook (linked in `AGENTS.md`). This file restates the rules we implement; it copies no rulebook prose or art. The base game rules apply unless stated here.

## Core additions

- **Sea hexes are part of the board.** Ships sit on edges that touch at least one sea hex. A road and a ship never share an edge.
- **Ships.** Cost: 1 lumber + 1 wool. 15 per player. A new ship must join one of your own buildings or ships (not a road), may not pass an opponent's building, and may not go on any edge of the pirate's hex.
- **Moving a ship** (once per turn, action phase, not a ship built this turn). Only a ship with an open end can move: an end is open when it touches none of your buildings or other ships. A ship in an unbroken line between two of your buildings stays put, but a loose branch of that line may move. It may not move to or from an edge of the pirate's hex. It then follows the normal placement rules.
- **Longest route.** Roads and ships count together, 5 minimum, 2 points. A road and a ship join only at one of your own buildings; ship to ship joins anywhere.
- **Setup.** A starting settlement on the coast may take a ship instead of a road on an empty sea edge next to it.
- **Pirate.** Whenever the robber would move (a 7 or a Knight), the player may move the pirate instead, to any other sea hex or off the map (the frame). Moving to a hex lets the player steal one random card from one opponent with a ship on an edge of that hex. The pirate blocks ship building and moving there, nothing else.
- **Gold fields.** A producing gold hex pays each settlement one card of the owner's choice and each city two, from the bank. The player chooses (a pending decision). The robber blocks a gold hex as usual. If the bank cannot cover, the player takes what is available. Setup: a gold hex next to a second settlement pays nothing (the book does not say otherwise).
- **Road Building** card: 2 roads, 2 ships, or one of each, free.
- **Knight** card: the player picks the robber or the pirate.
- **Island bonus.** In scenarios with one, the first settlement a player builds on each island other than their home islands scores extra points. Regions are fixed map data.
- **Ports** are assigned to map locations as in the base game.

## Scenarios and targets

| Scenario | Players | Target | Notes |
|---|---|---|---|
| Heading for New Shores | 3-4 | 14 | start on the main island; +2 VP for each small island |
| The Four Islands | 3-4 | 13 | start on one or two islands (home); +2 VP for each other island |
| The Fog Islands | 3-4 | 12 | fog spaces; no island bonus |
| Through the Desert | 3-4 | 14 | start on the main island; +2 VP for the land strip and for each small island |
| The Forgotten Tribe | 3-4 | 13 | start on the large island; edge tokens (VP, development card, port); settlements only next to a numbered hex; robber only on a numbered hex |
| Cloth for Catan | 3-4 | 14 | villages, cloth tokens; three starting settlements; no Longest Route |
| The Pirate Islands | 3-4 | 10 + fortress | fixed pirate fleet; warships; fortresses; no Longest Route, no Largest Army, no robber |
| The Wonders of Catan | 3-4 | 10 + wonder rules | +1 VP for each small island; wonders |
| New World | 3-4 | 12 | random islands; +1 VP for each unexplored island |

Winning always means reaching the goal during your own turn. What happens as you end it, such as recapturing a fortress, still counts as your turn.

## Fog

Fog spaces start empty. Placing a road or ship on an edge whose end touches a fog space reveals each such space: take the top hex of a hidden stack. Land: take a random number disc from a hidden stack, and the revealer takes one card of that terrain from the bank (a gold hex gives a free choice). Sea: nothing. The stacks live only on the server; players see a fog space until it is revealed.

## Forgotten Tribe

Eight VP tokens, four face-down development cards and six port tokens lie on map edges. A player who builds or moves a ship onto such an edge takes the item. A VP token is worth 1. A development card is used as if bought that turn. A port is placed face up next to one of the player's coastal settlements or cities, with at least one edge between ports; if there is no valid place it is held until there is one. Our shortcut: the server picks the first valid place automatically.

## Cloth for Catan

Four villages (number discs on single-hex islands) each hold 5 cloth; 10 more cloth are in a supply. Building a route of ships from one of your buildings to a village establishes trade: take 1 cloth at once, and 1 cloth each time the village number is rolled. Villages with no cloth stop producing. Two cloth are worth 1 VP. Ships on a route to a village are locked (they may still be extended). You may not settle or place the robber on the small islands. The pirate may not move until you have a village route; moving it may steal a card or a cloth. Starting: three settlements, resources only for the third. The game also ends when 5 or more villages are empty at the end of a turn: most VPs wins, ties go to more cloth.

## Pirate Islands

The pirate fleet follows a fixed loop. After each roll, before production or a 7, it moves as many hexes as the lower die (either die when doubles). If it ends next to a player's buildings it attacks with strength equal to that die: strength greater than the player's warships means discard 1 random card plus 1 per city; less means the player takes a free card of their choice; a tie does nothing. On a 7 the roller steals from any player. Each player owns a fortress with 3 lairs on the western islands. A player builds one unbranched ship line from a coastal building on the east island to their beachhead, then to their fortress. A Knight card converts the ship nearest the start into a warship (Knight cards do nothing else, so one can be played only while the line has an ordinary ship to convert). At the end of the action phase when the line reaches the fortress, the player rolls a die: more warships than the die removes one lair; fewer loses the two ships nearest the fortress; equal loses one. The turn then ends. With no lairs left, the fortress is the player's own settlement. Win with the fortress captured and 10 VP. Ships on the western line are locked and may only be placed on edges that bring the line closer to its next goal (beachhead, then fortress). "Closer" is measured along the shortest path through free sea: around other players' ships and without doubling back over the line itself, and around roads, so another player's line can make a route detour. The line leaves from the building with the shortest way, does not return to the east island, and may not touch another player's line, beachhead, fortress or building, so it never blocks one for good (the book forbids lines built to block others). A ship moved into the line counts as its newest, nearest the fortress. A settlement on the west is allowed only at your own beachhead once the line reaches it. With 3 players the Victory Point cards are removed; with 4 they count as Knights. The pirate fleet and the 7 follow the lower die; a 7 never moves a robber or the pirate.

## Wonders of Catan

Five wonders; each has a requirement before you may claim it, and a player claims one, which no one else can then take. Claiming costs nothing; each of the four levels costs the wonder's own five cards (Great Wall: 3 brick, lumber, grain; Great Bridge: 3 lumber, wool, grain; Grand Theater: 3 wool, brick, lumber; Grand Castle: 3 ore, brick, grain; Grand Monument: 3 grain, 2 ore). Requirements: Great Wall and Great Bridge, a building on the marked wall or bridge spot; Grand Theater, 2 cities; Grand Castle, 1 city and 6 VP; Grand Monument, a city on a harbor and a route of 5. Win by completing the fourth level, or with 10 VP at the end of your own turn. Which tile belongs to which name was read from the book's pictures.

## Not implemented

Variable setups (random island placement) are not offered, except New World. A random-setup option would reuse the same data with shuffled hexes.
