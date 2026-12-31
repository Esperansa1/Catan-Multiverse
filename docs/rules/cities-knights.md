# Cities & Knights rules spec (our words)

Source: the 2025 CATAN Cities & Knights rulebook (linked in `AGENTS.md`). This file restates the rules we implement; it copies no rulebook prose or art. The base game rules apply unless stated here. 3–4 players, on the base maps. Development cards and Largest Army are not used.

## Setup and scoring

- Target: 13 victory points, reached on your own turn.
- Setup: the first round places a settlement and a road each; the second round (reverse order) places a **city** and a road. Each player takes one card per hex around that city.
- Each player has a board with three tracks (trade, politics, science), all starting at level 0.
- Longest Route works as in the base game. VP: settlement 1, city 2, metropolis +2, Longest Route 2, defender token 1 each, merchant 1, each Printing/Constitution progress card 1.

## Cards

- **Commodities:** paper, cloth, coin, 12 each in the supply. They count as hand cards for the hand limit, trading and the robber.
- **City yield** (a city on a producing hex): lumber → 1 lumber + 1 paper; wool → 1 wool + 1 cloth; ore → 1 ore + 1 coin; grain → 2 grain; brick → 2 brick. Settlements give 1 resource.
- **Bank trade:** any resource or commodity may be given or received. The rate is 4:1 (3:1 with a generic harbor, 2:1 with a matching resource harbor for a resource). Commodities are never harbor-priced beyond 3:1, unless the Trade track is at level 3 (2:1 for any commodity) or a progress effect says so.
- **Progress cards:** three decks of 18 (science, trade, politics), drawn only through the event die. Hand limit 4 (victory-point cards are played at once and do not count). A card may be played the turn it is drawn, one card at a time, any number per turn, except Alchemy (before rolling only) and VP cards (immediately).

## The turn

1. **Roll phase:** optionally play Alchemy (choose what the red and the yellow die show). Roll the two production dice and the event die. Resolve the event die first: a ship moves the barbarians one step; a coloured symbol makes each player (turn order from the roller) draw from the matching deck if the red die is at most their level on that track plus 1.
2. **Production:** as the base game, with the city yields above. On a 7: discard half of your hand if it exceeds 7 plus 2 per city wall (when the barbarians land on the same roll, discards and progress cards may be settled in any order); the robber (and stealing) is inactive until after the first barbarian attack, which also puts the robber on the desert.
3. **Action phase:** trade, build (road, settlement, city, wall, improvements), recruit/promote/activate knights, knight actions, progress cards.

## Building

- **City wall:** 2 brick, under a city without one, at most 3 walls. +2 hand size.
- **Improvements:** level n of a track costs n commodities of that track (trade: cloth, politics: coin, science: paper). You need at least one city. At level 3 the track gives an ability: Trade 2:1 commodity trades; Politics promote strong knights to mighty; Science take one free resource of your choice when a roll gives you no cards (not on a 7).
- **Metropolis:** the first player to reach level 4 on a track takes that track's metropolis and puts it on one of their cities (needs a city without one). The first to reach level 5 takes it for good, from a level-4 holder if needed. A metropolis city cannot be pillaged and counts 2 VP.

## Knights

- Each player has 2 basic, 2 strong and 2 mighty knights. Strength is the level (1–3). They stand on corners, count as route pieces (block opponents' roads and building sites), and connect to own roads.
- **Recruit:** 1 wool + 1 ore, a basic knight, on an empty corner joined to one of your roads (no distance rule). Starts inactive. If no basic is left, promote one first.
- **Activate:** 1 grain; a knight activated this turn cannot act this turn.
- **Promote:** 1 wool + 1 ore, to the next level, once per knight per turn; mighty needs Politics level 3. Active state is kept.
- **Actions** (an active knight that was active at the start of the action phase; afterwards it is inactive): move along your own roads to a reachable empty corner (passing your own pieces, never an opponent's); displace a strictly weaker enemy knight on a reachable corner (the loser moves to an empty corner reachable along its own routes, only otherwise is it removed; its status is kept); chase the robber away from a hex next to the knight.

## Barbarians

The ship starts at 0 and advances on each ship result; at 7 it attacks and goes back to 0. Barbarian strength = cities on the board. Defence = total level of all active knights. If barbarians win, the lowest-contributing player(s) (zero counts) each lose one city that has no metropolis (it becomes a settlement, its wall is removed); if the lowest cannot lose one, the next lowest does, until a city is lost. If defenders win (tie counts as a win), the unique top contributor takes a defender token (1 VP); with a tie for top, each tied player draws a progress card from a deck of their choice. After the attack all knights become inactive.

## Progress cards

**Science:** Alchemy 2 (set the red and the yellow die), Crane 2 (improvement for 1 commodity less), Engineering 1 (free wall), Invention 2 (swap two number discs other than 2, 6, 8, 12), Irrigation 2 (2 grain per grain hex next to your buildings), Medicine 2 (city upgrade for 1 grain + 2 ore), Mining 2 (the same for ore), Printing 1 (VP), Road Building 2 (2 free roads), Smithing 2 (2 free promotions). Free roads and promotions of several cards in one turn add up.
**Trade:** Commercial Harbor 2 (offer a resource to each other player for a commodity), Guild Dues 2 (look at a richer player's hand, take 2 cards), Merchant 6 (move the merchant to a land hex next to your building; 1 VP; its resource trades 2:1), Merchant Fleet 2 (one card trades 2:1 this turn), Resource Monopoly 4 (each other player gives 2 of a resource), Trade Monopoly 2 (1 of a commodity).
**Politics:** Diplomacy 2 (remove an open road; free road if it was yours), Espionage 3 (look at a hand, take one progress card), Encouragement 2 (activate all knights), Intrigue 2 (displace an enemy knight on a corner joined to your routes, without a knight), Taxation 2 (move the robber, steal from every adjacent player, after the first attack), Constitution 1 (VP), Treason 2 (another player removes a knight of their choice; you place one of the same or lower level, same status), Wedding 2 (richer players give you 2 cards), Sabotage 2 (players with as many or more VP discard half).

## Our shortcuts

- The barbarian track has 7 steps (the book's track picture was not checked for the count).
- Commercial Harbor is played in one go: all offers are made when the card is played.
- Guild Dues and Espionage show the chosen player's cards to the player who plays the card, then that player chooses.
- The Merchant owner is a single holder; a new Merchant card takes it over.
