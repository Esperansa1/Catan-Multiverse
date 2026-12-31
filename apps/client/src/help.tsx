import { BARB_RULES, CARAVAN_RULES, CK_RULES, COST, EP_RULES, FISH_RULES, GAME_RULES, MAPS, RIVER_RULES, SEA_RULES, TRADERS_RULES, EXPANSIONS, amount, scenarioConfig, type Development, type Hand } from '@hex/rules';
import { cardLabel } from './constants';

/** How to play, in our own words: `docs/rules` says the same at length, and what a game does decides when they differ. */
export interface HelpTopic { title: string; points: readonly string[] }
const price = (cost: Hand) => Object.keys(cost).filter(card => amount(cost, card)).map(card => `${amount(cost, card)} ${cardLabel(card).toLowerCase()}`).join(' + ');
const G = GAME_RULES;

/** The base game, by subject, so that a mode can leave out what it does differently. */
const BASICS = {
  goal: 'Be the first to reach the points to win during your own turn. A settlement is 1 point.',
  setup: 'To start, everyone places a settlement and a road, then again in reverse order. The second settlement pays one card for each hex around it.',
  roll: 'On your turn, roll first. Every hex with that number pays 1 card to each settlement on its corners. Then trade and build as much as you like.',
  build: `A road costs ${price(COST.road)}, a settlement ${price(COST.settlement)}. Settlements stay at least two edges apart from every other building, and join your own road.`,
  city: `A city (${price(COST.city)}) takes the place of a settlement. It is ${G.cityPoints} points and gets 2 cards instead of 1.`,
  bank: `The bank swaps ${G.defaultTradeRate} equal cards for 1 of your choice. A building at a harbor makes that ${G.genericPortRate}, or ${G.resourcePortRate} for the harbor's own resource.`,
  trade: `You may trade cards with the other players on your turn. Up to ${G.maxOpenOffers} of your offers can be open at once, and they may count on the same cards.`,
  seven: '',
  robber: 'After a 7 you move the robber. It blocks its hex, and you take a card from a player beside it.',
  development: `A development card costs ${price(COST.development)}. You may play one a turn, but not on the turn you bought it.`,
  road: `The longest road, of ${G.longestRoadMinimum} or more, is worth ${G.awardPoints} points while you hold it.`,
  army: `The largest army, of ${G.largestArmyMinimum} played knights or more, is worth ${G.awardPoints} points while you hold it.`
};
type Subject = keyof typeof BASICS | 'pirate' | 'route';
/** What a mode or scenario does differently: these points are left out, and its own topic says what holds instead. */
const REPLACED: Record<string, readonly Subject[]> = {
  citiesKnights: ['setup', 'robber', 'development', 'army'], explorersPirates: ['setup', 'city', 'bank', 'robber', 'development', 'army'],
  clothForCatan: ['setup', 'road', 'route'], pirateIslands: ['robber', 'road', 'army', 'pirate', 'route'], wondersOfCatan: ['pirate'],
  barbarianAttack: ['robber', 'development', 'army'], 'tradersBarbarians/tradersBarbarians': ['setup', 'robber', 'development', 'road', 'army']
};
const basics = (replaced: readonly Subject[], discardLimit: number): HelpTopic => ({ title: 'The base game', points: (Object.keys(BASICS) as (keyof typeof BASICS)[]).filter(subject => !replaced.includes(subject))
  .map(subject => subject === 'seven' ? `A ${G.robberRoll} pays nobody, and anyone with more than ${discardLimit} cards discards half.` : BASICS[subject]) });
const FIVE_SIX: HelpTopic = { title: 'With 5 or 6 players', points: [
  `Two players share each turn. After the first player's normal turn, the player ${G.partnerSeatOffset} seats further on may build, play a card and trade with the bank: no roll, and no trades with players.`,
  'Either of them wins as soon as they have the points in their own part of the turn.'
] };
/** What an expansion adds in every scenario. */
const PIRATE = 'When you would move the robber you may move the pirate instead. It stops ships from being built or moved on the edges of its hex, and takes a card from a player with a ship there.';
const ROUTE = 'Roads and ships count together for the longest route.';
const GOLD = 'Gold is not a card, so it is never discarded or stolen. The bank gives 1 gold where it would give a card, and 2 gold buy a card, twice a turn.';
const EXPANSION_HELP: Record<string, readonly string[]> = {
  seafarers: [
    `Ships cost ${price(SEA_RULES.shipCost)} and lie on sea edges. They work like roads, and a road and a ship join only at your own building.`,
    'Once a turn you may move a ship from the open end of a line, but not one you built this turn.',
    PIRATE,
    `A gold hex pays cards of your choice: ${SEA_RULES.goldPerSettlement} for a settlement, ${SEA_RULES.goldPerCity} for a city.`,
    ROUTE
  ],
  citiesKnights: [
    'Everyone starts with a settlement and a city, and the city pays the first cards. There are no development cards and no largest army.',
    'Cities on forest, pasture and mountains pay one resource and one commodity: paper, cloth or coin.',
    `Commodities pay for three city tracks. Level ${CK_RULES.abilityLevel} of a track gives an ability, and the first to reach level ${CK_RULES.metropolisLevels[0]} builds a metropolis (+${CK_RULES.metropolisPoints} points).`,
    `Knights cost ${price(CK_RULES.knightCost)} and need ${price(CK_RULES.activateCost)} to wake up. An active knight can move, drive a weaker knight off or chase the robber away.`,
    `The event die moves the barbarians or gives progress cards to players far enough along that track. After ${CK_RULES.barbarianSteps} steps the barbarians attack: they are as strong as there are cities, and all active knights defend together.`,
    'If the barbarians win, whoever gave the least loses a city. If they lose, the strongest defender gets a point.',
    `A city wall (${price(CK_RULES.wallCost)}) lets you keep ${CK_RULES.wallHandBonus} more cards on a 7. The robber sleeps until the first attack; from then on a 7 moves it as usual.`
  ],
  tradersBarbarians: ['Each scenario is a game of its own, on its own map.'],
  explorersPirates: [
    'There are no cities, development cards or robber. You sail from a home island to find land in the dark.',
    'Everyone starts with a harbor settlement and a ship with a settler aboard, then a settlement and a road.',
    `The bank gives 1 card of your choice, or 1 gold, for any ${EP_RULES.tradeRate} equal cards. There are no harbors to trade at.`,
    `Ships (${price(EP_RULES.cost.ship!)}) move ${EP_RULES.movePoints} edges a turn, or ${EP_RULES.boostPoints} for ${price(EP_RULES.cost.boost!)}. A ship that ends beside a dark hex turns it over and gets a card, or ${EP_RULES.goldPerExplore} gold.`,
    `A settler (${price(EP_RULES.cost.settler!)}) aboard a ship founds a settlement on a far coast. A harbor settlement (${price(EP_RULES.cost.harbor!)}) is worth 2 points and loads your ships.`,
    `${EP_RULES.goldToCard} gold buy any card, ${EP_RULES.goldToCardPerTurn} times a turn. A roll that pays you nothing gives you 1 gold.`,
    'A 7 calls your pirate ship: it takes a card, and others pay 1 gold to sail past it. Each gold you hold lets you keep one more card.'
  ]
};
const SCENARIO_HELP: Record<string, readonly string[]> = {
  headingForNewShores: ['Start on the main island. Your first settlement on each small island is worth 2 extra points.'],
  fourIslands: ['Start on one or two islands: those are your home. Your first settlement on every other island is worth 2 extra points.'],
  fogIslands: ['Build a road or ship up to a fog hex to reveal it. Land pays you one of its cards at once.'],
  throughTheDesert: ['Start on the main island. The strip behind the desert and each small island give 2 extra points for your first settlement there.'],
  forgottenTribe: ['Sail a ship onto an edge with a token to take it: a point, a development card or a harbor of your own.'],
  clothForCatan: ['Reach a village with a line of ships to trade with it. It pays cloth at once and whenever its number is rolled. Two cloth are 1 point.',
    'Everyone starts with three settlements, and only the third pays cards. Nobody can claim the longest route. The game also ends when five villages have run out.'],
  pirateIslands: ['Build one line of ships to your beachhead, then to your fortress, and beat its three lairs to win it back. You need the fortress and the points.',
    'The pirate fleet moves after every roll and attacks the players it stops beside. Your warships defend you: a knight card turns a ship of your line into one.',
    'There is no robber, no longest route and no largest army. After a 7 you take a card from any player.'],
  wondersOfCatan: ['Claim one wonder once you meet its condition, and pay for its four levels. Finish it and you win. There is no pirate here.', 'Your first settlement on each small island is worth 1 extra point.'],
  newWorld: ['The islands are new every game. Your first settlement on each island you did not start on is worth 1 extra point.'],
  fishermen: ['The lake and the fishing grounds pay secret fish instead of cards. Fish are safe from the robber.',
    `Spend fish: ${FISH_RULES.costs.removeRobber} send the robber away, ${FISH_RULES.costs.steal} take a card from a player, ${FISH_RULES.costs.resource} buy a card of your choice, ${FISH_RULES.costs.road} a road, ${FISH_RULES.costs.development} a development card.`,
    'Whoever has the old boot needs one point more. Give it to a player with as many points as you, or more.'],
  rivers: [`Building on a river pays 1 gold. A bridge (${price(RIVER_RULES.bridgeCost)}) pays ${RIVER_RULES.bridgeGold} gold and counts as a road.`,
    `The richest player has ${RIVER_RULES.wealthy} point more, the poorest ${-RIVER_RULES.poor} fewer.`, GOLD],
  caravans: ['When a turn brought a new building, everyone bids wool and grain on where the next wagon goes.',
    `A building between two wagons is worth ${CARAVAN_RULES.buildingBonus} point more, and a road with a wagon counts as ${CARAVAN_RULES.wagonRoadLength} for the longest road.`],
  barbarianAttack: [`Every new building lands barbarians on the coast. A hex with ${BARB_RULES.hexCapacity} of them is conquered: it pays nothing, and buildings that touch only conquered hexes score nothing.`,
    `Development cards (${price(COST.development)}) are played at once, most of them for knights, which stand on edges. A coast hex with more knights than barbarians is freed at the end of a turn. ${BARB_RULES.prisonersPerPoint} prisoners are 1 point.`,
    'There is no robber and no largest army. After a 7 you take a card from a player you choose.', GOLD],
  tradersBarbarians: ['Drive your wagon between the quarry, the glassworks and the castle. Each delivery is worth a point and gold, and gives you the next load.',
    `Own roads are fast, other players' roads cost gold, barbarians slow you down. Upgrade the wagon (${price(TRADERS_RULES.upgradeCost)}) to go further and to drive barbarians off.`,
    'Everyone starts with a settlement, a city with a wagon, and 5 gold. There is no robber, no longest road and no largest army.',
    `A 7 or a knight card moves a barbarian to another road, and you take a card from the owner of that road. A development card costs ${price(COST.development)}.`, GOLD],
  landHo: ['Explore both dark regions and settle them.'],
  pirateLairs: [`Gold fields hide pirate lairs. Unload crews onto one: the third captures it, and everyone who helped moves up the mission track.`],
  fishForCatan: ['Load the fish that appear at the shoals and bring them to the Council, for steps on the mission track.'],
  spicesForCatan: ['Leave a crew at a spice farm for a sack of spice and a lasting skill, and bring the sack to the Council, for steps on the mission track.'],
  explorersPirates: ['All three missions at once: pirate lairs, fish and spices. The leader on each mission track has 1 extra point.']
};

/** Everything that applies to a game, the most general first. */
export function helpFor(expansion?: string, scenario?: string, players = 0, discardLimit: number = G.discardThreshold): HelpTopic[] {
  const entry = EXPANSIONS.find(({ id }) => id === expansion);
  const replaced = entry ? [entry.id, scenario, `${entry.id}/${scenario}`].flatMap(key => REPLACED[key ?? ''] ?? []) : [];
  const topics = [basics(replaced, discardLimit)];
  if (players >= G.pairedFromPlayers) topics.push(FIVE_SIX);
  if (entry) topics.push({ title: entry.name, points: EXPANSION_HELP[entry.id]!.filter(point => !(point === PIRATE && replaced.includes('pirate')) && !(point === ROUTE && replaced.includes('route'))) });
  const own = entry && scenario ? SCENARIO_HELP[scenario] : undefined;
  const name = MAPS.find(map => map.scenario === scenario && map.expansions.includes(entry?.id ?? ''))?.name;
  if (own) topics.push({ title: !name || name === entry!.name ? 'This scenario' : name, points: own });
  return topics;
}
const CARD_TEXT: Record<Development, string> = {
  knight: 'Move the robber, then take a random card from a player beside it. Counts toward the largest army.',
  roadBuilding: `Build ${G.freeRoadsCard} roads for free.`,
  yearPlenty: 'Take any 2 resource cards from the bank.',
  monopoly: 'Name a resource. Every other player gives you all their cards of it.',
  victoryPoint: 'Worth 1 victory point. It counts by itself, and the other players do not see it.'
};
/** What a development card does in this scenario, in the words that stand on the card. */
export function developmentText(card: Development, scenario?: string): string {
  const atSea = EXPANSIONS.some(({ id, scenarios }) => id === 'seafarers' && scenarios.includes(scenario ?? ''));
  if (atSea && card === 'roadBuilding') return `Build ${G.freeRoadsCard} roads or ships for free, or one of each.`;
  if (atSea && card === 'knight') return scenario === 'pirateIslands' ? 'Turn the first ordinary ship of your line into a warship.'
    : scenarioConfig(scenario!).pirate ? CARD_TEXT.knight.replace('robber, then', 'robber or the pirate, then') : CARD_TEXT.knight;
  return CARD_TEXT[card];
}
const Points = ({ points }: Pick<HelpTopic, 'points'>) => <ul>{points.map(point => <li key={point}>{point}</li>)}</ul>;
/** Topics that open one by one. */
export const HelpTopics = ({ topics, open = 0 }: { topics: readonly HelpTopic[]; open?: number }) =>
  <div className="help-topics">{topics.map((topic, index) => <details key={topic.title} open={index === open}><summary>{topic.title}</summary><Points points={topic.points}/></details>)}</div>;
/** The whole guide, for the menu: every expansion, with its scenarios inside. */
export const Help = () => <div className="help scroll" role="region" aria-label="Rules" tabIndex={0}>
  <HelpTopics topics={helpFor(undefined, undefined, G.maxPlayers)}/>
  <div className="help-topics">{EXPANSIONS.map(({ id, name, scenarios }) => <details key={id}><summary>{name}</summary><Points points={EXPANSION_HELP[id]!}/>
    {scenarios.length > 1 && <HelpTopics open={-1} topics={scenarios.map(scenario => helpFor(id, scenario).at(-1)!)}/>}</details>)}</div>
</div>;
