import { BARB_RULES, CARAVAN_RULES, CK_RULES, COST, EP_RULES, FISH_RULES, GAME_RULES, MAPS, RIVER_RULES, SEA_RULES, TRADERS_RULES, EXPANSIONS, amount, type Hand } from '@hex/rules';
import { cardLabel } from './constants';

/** How to play, in our own words: `docs/rules` says the same at length, and what a game does decides when they differ. */
export interface HelpTopic { title: string; points: readonly string[] }
const price = (cost: Hand) => Object.keys(cost).filter(card => amount(cost, card)).map(card => `${amount(cost, card)} ${cardLabel(card).toLowerCase()}`).join(' + ');
const G = GAME_RULES;

const BASICS: HelpTopic = { title: 'The base game', points: [
  `Be the first to reach the points to win (${G.targetScore} as a rule) during your own turn. A settlement is 1 point, a city ${G.cityPoints}.`,
  'To start, everyone places a settlement and a road, then again in reverse order. The second settlement pays one card for each hex around it.',
  'On your turn, roll first. Every hex with that number pays: 1 card for a settlement on its corner, 2 for a city. Then trade and build as much as you like.',
  `Costs: road ${price(COST.road)}. Settlement ${price(COST.settlement)}. City ${price(COST.city)}, in place of a settlement. Development card ${price(COST.development)}.`,
  'Settlements stay at least two edges apart from every other building, and join your own road.',
  `The bank swaps ${G.defaultTradeRate} equal cards for 1 of your choice. A building at a harbor makes that ${G.genericPortRate}, or ${G.resourcePortRate} for the harbor's own resource. You may also trade with the other players on your turn.`,
  `A ${G.robberRoll} pays nobody. Anyone with more than ${G.discardThreshold} cards discards half; then you move the robber, which blocks its hex, and take a card from a player beside it.`,
  `You may play one development card a turn, but not on the turn you bought it. The longest road (${G.longestRoadMinimum} or more) and the largest army (${G.largestArmyMinimum} knights or more) are worth ${G.awardPoints} points each while you hold them.`
] };
const FIVE_SIX: HelpTopic = { title: 'With 5 or 6 players', points: [
  `Two players share each turn. After the first player's normal turn, the player ${G.partnerSeatOffset} seats further on may build, play a card and trade with the bank: no roll, and no trades with players.`,
  'Either of them wins as soon as they have the points in their own part of the turn.'
] };
/** What an expansion adds in every scenario. */
const EXPANSION_HELP: Record<string, readonly string[]> = {
  seafarers: [
    `Ships cost ${price(SEA_RULES.shipCost)} and lie on sea edges. They work like roads, and a road and a ship join only at your own building.`,
    'Once a turn you may move a ship from the open end of a line, but not one you built this turn.',
    'When you would move the robber you may move the pirate instead. It stops ships from being built or moved on the edges of its hex, and takes a card from a player with a ship there.',
    `A gold hex pays cards of your choice: ${SEA_RULES.goldPerSettlement} for a settlement, ${SEA_RULES.goldPerCity} for a city.`,
    'Roads and ships count together for the longest route.'
  ],
  citiesKnights: [
    'You start with a settlement and a city. There are no development cards and no largest army.',
    'Cities on forest, pasture and mountains pay one resource and one commodity: paper, cloth or coin.',
    `Commodities pay for three city tracks. Level ${CK_RULES.abilityLevel} of a track gives an ability, and the first to reach level ${CK_RULES.metropolisLevels[0]} builds a metropolis (+${CK_RULES.metropolisPoints} points).`,
    `Knights cost ${price(CK_RULES.knightCost)} and need ${price(CK_RULES.activateCost)} to wake up. An active knight can move, drive a weaker knight off or chase the robber away.`,
    `The event die moves the barbarians or gives progress cards to players far enough along that track. After ${CK_RULES.barbarianSteps} steps the barbarians attack: they are as strong as there are cities, and all active knights defend together.`,
    'If the barbarians win, whoever gave the least loses a city. If they lose, the strongest defender gets a point.',
    `A city wall (${price(CK_RULES.wallCost)}) lets you keep ${CK_RULES.wallHandBonus} more cards on a 7. The robber sleeps until the first attack.`
  ],
  tradersBarbarians: ['Each scenario is a game of its own, on its own map.'],
  explorersPirates: [
    'Nobody has a city, a development card or a robber. You sail from a home island to find land in the dark.',
    `Ships (${price(EP_RULES.cost.ship!)}) move ${EP_RULES.movePoints} edges a turn, or ${EP_RULES.boostPoints} for ${price(EP_RULES.cost.boost!)}. A ship that ends beside a dark hex turns it over and gets a card, or ${EP_RULES.goldPerExplore} gold.`,
    `A settler (${price(EP_RULES.cost.settler!)}) aboard a ship founds a settlement on a far coast. A harbor settlement (${price(EP_RULES.cost.harbor!)}) is worth 2 points and loads your ships.`,
    `${EP_RULES.goldToCard} gold buy any card, ${EP_RULES.goldToCardPerTurn} times a turn. A roll that pays you nothing gives you 1 gold.`,
    'A 7 calls your pirate ship: it takes a card, and others pay 1 gold to sail past it.'
  ]
};
const SCENARIO_HELP: Record<string, readonly string[]> = {
  headingForNewShores: ['Start on the main island. Your first settlement on each small island is worth 2 extra points.'],
  fourIslands: ['Start on one or two islands: those are your home. Your first settlement on every other island is worth 2 extra points.'],
  fogIslands: ['Build a road or ship up to a fog hex to reveal it. Land pays you one of its cards at once.'],
  throughTheDesert: ['Start on the main island. The strip behind the desert and each small island give 2 extra points for your first settlement there.'],
  forgottenTribe: ['Sail a ship onto an edge with a token to take it: a point, a development card or a harbor of your own.'],
  clothForCatan: ['Reach a village with a line of ships to trade with it. It pays cloth at once and whenever its number is rolled. Two cloth are 1 point.',
    'You start with three settlements, and nobody can claim the longest route. The game also ends when five villages have run out.'],
  pirateIslands: ['Build one line of ships to your beachhead, then to your fortress, and beat its three lairs to win it back. You need the fortress and the points.',
    'Knight cards turn ships into warships. The pirate fleet moves after every roll and attacks the players it stops beside.'],
  wondersOfCatan: ['Claim one wonder once you meet its condition, and pay for its four levels. Finish it and you win.', 'Your first settlement on each small island is worth 1 extra point.'],
  newWorld: ['The islands are new every game. Your first settlement on each island you did not start on is worth 1 extra point.'],
  fishermen: ['The lake and the fishing grounds pay secret fish instead of cards. Fish are safe from the robber.',
    `Spend fish: ${FISH_RULES.costs.removeRobber} send the robber away, ${FISH_RULES.costs.steal} take a card from a player, ${FISH_RULES.costs.resource} buy a card of your choice, ${FISH_RULES.costs.road} a road, ${FISH_RULES.costs.development} a development card.`,
    'Whoever has the old boot needs one point more. Give it to a player with as many points as you, or more.'],
  rivers: [`Building on a river pays 1 gold. A bridge (${price(RIVER_RULES.bridgeCost)}) pays ${RIVER_RULES.bridgeGold} gold and counts as a road.`,
    `The richest player has ${RIVER_RULES.wealthy} point more, the poorest ${-RIVER_RULES.poor} fewer.`, 'Gold buys cards, 2 gold each and twice a turn. The bank gives 1 gold where it would give a card.'],
  caravans: ['When a turn brought a new building, everyone bids wool and grain on where the next wagon goes.',
    `A building between two wagons is worth ${CARAVAN_RULES.buildingBonus} point more, and a road with a wagon counts as ${CARAVAN_RULES.wagonRoadLength} for the longest road.`],
  barbarianAttack: [`Every new building lands barbarians on the coast. A hex with ${BARB_RULES.hexCapacity} of them is conquered: it pays nothing, and buildings that touch only conquered hexes score nothing.`,
    `Development cards are played at once, most of them for knights, which stand on edges. A coast hex with more knights than barbarians is freed at the end of a turn. ${BARB_RULES.prisonersPerPoint} prisoners are 1 point.`,
    'There is no robber: a 7 takes a card from a player you choose.'],
  tradersBarbarians: ['Drive your wagon between the quarry, the glassworks and the castle. Each delivery is worth a point and gold, and gives you the next load.',
    `Own roads are fast, other players' roads cost gold, barbarians slow you down. Upgrade the wagon (${price(TRADERS_RULES.upgradeCost)}) to go further and to drive barbarians off.`],
  landHo: ['Explore both dark regions and settle them.'],
  pirateLairs: [`Gold fields hide pirate lairs. Unload crews onto one: the third captures it, and everyone who helped moves up the mission track.`],
  fishForCatan: ['Load the fish that appear at the shoals and bring them to the Council, for steps on the mission track.'],
  spicesForCatan: ['Leave a crew at a spice farm for a sack of spice and a lasting skill, and bring the sack to the Council, for steps on the mission track.'],
  explorersPirates: ['All three missions at once: pirate lairs, fish and spices. The leader on each mission track has 1 extra point.']
};

/** Everything that applies to a game, the most general first. */
export function helpFor(expansion?: string, scenario?: string, players = 0): HelpTopic[] {
  const topics = [BASICS];
  if (players >= G.pairedFromPlayers) topics.push(FIVE_SIX);
  const entry = EXPANSIONS.find(({ id }) => id === expansion);
  if (entry) topics.push({ title: entry.name, points: EXPANSION_HELP[entry.id]! });
  const own = entry && scenario ? SCENARIO_HELP[scenario] : undefined;
  if (own) topics.push({ title: MAPS.find(map => map.scenario === scenario && map.expansions.includes(entry!.id))?.name ?? 'This scenario', points: own });
  return topics;
}
const Points = ({ points }: Pick<HelpTopic, 'points'>) => <ul>{points.map(point => <li key={point}>{point}</li>)}</ul>;
/** Topics that open one by one. */
export const HelpTopics = ({ topics, open = 0 }: { topics: readonly HelpTopic[]; open?: number }) =>
  <div className="help-topics">{topics.map((topic, index) => <details key={topic.title} open={index === open}><summary>{topic.title}</summary><Points points={topic.points}/></details>)}</div>;
/** The whole guide, for the menu: every expansion, with its scenarios inside. */
export const Help = () => <div className="help scroll" role="region" aria-label="Rules" tabIndex={0}>
  <HelpTopics topics={[BASICS, FIVE_SIX]}/>
  <div className="help-topics">{EXPANSIONS.map(({ id, name, scenarios }) => <details key={id}><summary>{name}</summary><Points points={EXPANSION_HELP[id]!}/>
    {scenarios.length > 1 && <HelpTopics open={-1} topics={scenarios.map(scenario => helpFor(id, scenario).at(-1)!)}/>}</details>)}</div>
</div>;
