import { COST, DEVELOPMENT_LABELS, GAME_RULES, amount, hasCards, hooksFor, type GameState, type Development, type Hand } from '@hex/rules';
import { BUILD_ASSETS, COPY, DEVELOPMENT_ASSETS, GAME_ART, cardAsset, cardLabel } from './constants';
import { DEVELOPMENT, TRADE, begin, cancelPick, pickedCommand, type MenuItem } from './actions';
import { clientModulesFor, type ModuleContext } from './modules';
import type { BuildMode, Snapshot, VisibleGame, SelfPlayer } from './types';

interface Props {
  snapshot: Snapshot; game: VisibleGame; self?: SelfPlayer; isTurn: boolean;
  mode: BuildMode; setMode: (mode: BuildMode) => void;
  tradeOpen: boolean; toggleTrade: () => void; startTrade: (card: string) => void;
  chooseDevelopment: (card: 'monopoly' | 'yearPlenty') => void;
  /** Knight moves the robber, so it asks for confirmation before it is played. */
  confirmKnight: (card: HTMLElement) => void;
  act: (action: object) => void; ctx: ModuleContext;
  /** What expansion cards, the trade button and the development button offer now. */
  menus: Map<string, MenuItem[]>; openMenu: (id: string, element: Element) => void;
  /** Set while the viewer owes a discard: hand clicks stage cards instead of starting a trade. */
  discard?: { staged: Hand; stage: (card: string) => void };
}

/** Keyboard shortcuts, shared by the table's key handler, the guide panel and button titles. */
export const SHORTCUTS = [
  { id: 'roll', keys: [' '], keycaps: ['Space'], label: 'Roll dice' },
  { id: 'endTurn', keys: ['e'], keycaps: ['E'], label: 'End turn' },
  { id: 'trade', keys: ['t'], keycaps: ['T'], label: 'Open or close trade' },
  { id: 'development', keys: ['d'], keycaps: ['D'], label: 'Buy a development card' },
  { id: 'road', keys: ['r'], keycaps: ['R'], label: 'Build a road' },
  { id: 'settlement', keys: ['s'], keycaps: ['S'], label: 'Build a settlement' },
  { id: 'city', keys: ['c'], keycaps: ['C'], label: 'Upgrade to a city' },
  { id: 'confirm', keys: ['Enter'], keycaps: ['Enter'], label: 'Confirm the selected spot' },
  { id: 'cancel', keys: ['Escape'], keycaps: ['Esc'], label: 'Cancel or close' },
  { id: 'zoomIn', keys: ['+', '='], keycaps: ['+'], label: 'Zoom in' },
  { id: 'zoomOut', keys: ['-', '_'], keycaps: ['-'], label: 'Zoom out' },
  { id: 'resetView', keys: ['0'], keycaps: ['0'], label: 'Reset board view' },
  { id: 'tabletop', keys: ['3'], keycaps: ['3'], label: 'Switch between 2D and 3D' },
  { id: 'menu', keys: ['m'], keycaps: ['M'], label: 'Table menu' },
  { id: 'mute', keys: ['v'], keycaps: ['V'], label: 'Mute or unmute sound' },
  { id: 'guide', keys: ['h', '?'], keycaps: ['H', '?'], label: 'Guide' }
] as const;
export type ShortcutId = typeof SHORTCUTS[number]['id'];
/** Button title with its shortcut, e.g. "Road (R)". */
export const withShortcut = (label: string, id: ShortcutId) => `${label} (${SHORTCUTS.find(item => item.id === id)!.keycaps[0]})`;

type Build = 'road' | 'settlement' | 'city';
/** When each dock command is usable; the key handler applies the same rules. */
export const canTrade = (game: VisibleGame, isTurn: boolean) => game.phase === 'action' && isTurn && !game.pending.length && game.partnerOf === undefined;
export const canBuyDevelopment = (game: VisibleGame, isTurn: boolean, self?: SelfPlayer) =>
  game.phase === 'action' && isTurn && !game.pending.length && !!game.developmentRemaining && hasCards(self?.hand ?? {}, COST.development);
/** Road Building roads may be placed before the roll too. */
export const freeRoadsNow = (game: VisibleGame, isTurn: boolean) => isTurn && game.freeRoads > 0 && ['roll', 'action'].includes(game.phase);
export const canBuild = (game: VisibleGame, isTurn: boolean, build: Build) =>
  (game.phase === 'action' || (build === 'road' && freeRoadsNow(game, isTurn))) && isTurn && game.legal[build === 'road' ? 'roads' : build === 'city' ? 'cities' : 'settlements'].length > 0;
export const canEndTurn = (game: VisibleGame, isTurn: boolean) => game.phase === 'action' && isTurn && !game.pending.length;
const listCards = new Intl.ListFormat('en');
/** What stands between the viewer and a dock command that is greyed out, for its tooltip and for screen readers. */
export function whyNot(game: VisibleGame, isTurn: boolean, self: SelfPlayer | undefined, cost?: Hand, left = 1, noneLeft = 'None left in your supply'): string {
  if (game.phase === 'finished') return 'The game is over';
  if (!self) return 'You are watching';
  if (!isTurn) return 'Wait for your turn';
  if (game.phase === 'roll') return 'Roll the dice first';
  if (game.phase !== 'action' || game.pending.length) return 'Finish the current step first';
  if (!left) return noneLeft;
  const missing = Object.entries(cost ?? {}).filter(([card, n]) => n > amount(self.hand, card)).map(([card, n]) => `${n - amount(self.hand, card)} ${cardLabel(card).toLowerCase()}`);
  if (missing.length) return `You need ${listCards.format(missing)} more`;
  return cost ? 'No free place for it now' : 'Not possible now';
}
/** Cost shown above a build button on hover. */
const CostTip = ({ cost }: { cost: Hand }) => <span className="cost-tip" aria-hidden>{Object.entries(cost).filter(([, n]) => n > 0)
  .flatMap(([card, n]) => Array.from({ length: n }, (_, i) => <img key={`${card}-${i}`} src={cardAsset(card)} alt=""/>))}</span>;

export function Dock({ snapshot, game, self, isTurn, mode, setMode, tradeOpen, toggleTrade, startTrade, chooseDevelopment, confirmKnight, act, ctx, menus, openMenu, discard }: Props) {
  const modules = clientModulesFor(game.expansions);
  const buyCard = menus.get(DEVELOPMENT)?.[0];
  const supply = { road: GAME_RULES.maxRoads - (self?.roads.length ?? 0), settlement: GAME_RULES.maxSettlements - (self ? hooksFor(game).settlementPieces(game as unknown as GameState, self) : 0),
    city: GAME_RULES.maxCities - (self?.cities.length ?? 0) };
  /** A greyed-out button says why. */
  const dimmed = (open: boolean, title: string, cost?: Hand, left?: number, noneLeft?: string) => {
    const reason = open ? undefined : whyNot(game, isTurn, self, cost, left, noneLeft);
    return { disabled: !open, title: reason ? `${title}: ${reason}` : title, 'aria-description': reason };
  };
  const held = (card: string) => amount(self?.hand ?? {}, card) - amount(discard?.staged ?? {}, card);
  return <section className="game-dock">
    <div className="dock-actions">
      <button className={`command-button ${tradeOpen ? 'selected' : ''}`}
        {...dimmed(canTrade(game, isTurn) || menus.has(TRADE), withShortcut('Trade', 'trade'))}
        onClick={toggleTrade}><img src={GAME_ART.trade} alt=""/><strong>Trade</strong></button>
      {!modules.some(module => module.noDevelopment) && <button className="command-button" {...dimmed(!!buyCard || canBuyDevelopment(game, isTurn, self), withShortcut('Development', 'development'), COST.development, game.developmentRemaining, 'The deck is empty')}
        onClick={() => buyCard ? begin(ctx, buyCard.command) : act({ type: 'buyDevelopment' })}>
        <img src={GAME_ART.developmentBack} alt=""/><strong>Development</strong><CostTip cost={COST.development}/></button>}
      {(['road', 'settlement', 'city'] as const).map(build => {
        const free = build === 'road' && freeRoadsNow(game, isTurn);
        const label = free ? COPY.freeRoad : build[0]!.toUpperCase() + build.slice(1);
        return <button key={build}
          className={`command-button ${mode === build ? 'selected' : ''}`}
          {...dimmed(canBuild(game, isTurn, build), withShortcut(label, build), COST[build], supply[build])}
          onClick={() => setMode(mode === build ? null : build)}>
          <img src={BUILD_ASSETS[build]} alt=""/><strong>{label}</strong>
          <em className="supply-badge" title={`${supply[build]} left in your supply`} aria-hidden>{supply[build]}</em>
          {!free && <CostTip cost={COST[build]}/>}
        </button>;
      })}
      {modules.flatMap(module => module.purchases ?? []).map(({ command, label, icon, cost }) => {
        const picked = pickedCommand(ctx) === command;
        return <button key={command} className={`command-button ${picked ? 'selected' : ''}`}
          {...dimmed(isTurn && (game.legal.extensions as { command?: string }[]).some(action => action.command === command), label, cost)}
          onClick={() => picked ? cancelPick(ctx) : begin(ctx, command)}>
          <img src={icon(ctx)} alt=""/><strong>{label}</strong><CostTip cost={cost}/></button>;
      })}
      <button className="command-button command-primary" {...dimmed(canEndTurn(game, isTurn), withShortcut(snapshot.sandbox ? 'Next turn' : 'End turn', 'endTurn'))}
        onClick={() => act({ type: 'endTurn' })}>
        <img src={GAME_ART.endTurn} alt=""/><strong>{snapshot.sandbox ? 'Next turn' : 'End turn'}</strong></button>
    </div>
    <div className={`hand-panel ${discard ? 'discarding' : ''}`} aria-label="Your hand">
      <div className="resource-grid">{game.cardTypes.map(card => <button className="resource" key={card.id}
        data-self-resource={card.id} disabled={held(card.id) <= 0}
        title={discard ? `Discard ${cardLabel(card.id)}` : `Offer ${cardLabel(card.id)} in a trade`}
        onClick={() => discard ? discard.stage(card.id) : startTrade(card.id)}>
        <img src={cardAsset(card.id)} alt={cardLabel(card.id)}/>
        <strong>{held(card.id)}</strong></button>)}</div>
      <div className="development-cards">{self?.development?.map((card, index) => <button
        key={`${card}-${index}`} title={DEVELOPMENT_LABELS[card as Development] ?? card}
        disabled={!isTurn || !['roll', 'action'].includes(game.phase) || card === 'victoryPoint' ||
          self.development!.filter(item => item === card).length <=
          self.newDevelopment!.filter(item => item === card).length || game.playedDevelopmentThisTurn}
        onClick={event => {
          if (card === 'monopoly' || card === 'yearPlenty') chooseDevelopment(card);
          else if (card === 'knight') confirmKnight(event.currentTarget);
          else act({ type: 'playDevelopment', card });
        }}>
        <img src={DEVELOPMENT_ASSETS[card]} alt={DEVELOPMENT_LABELS[card as Development] ?? card}/>
      </button>)}</div>
      <div className="development-cards module-cards">{modules.flatMap(module => module.hand?.(ctx) ?? []).map((card, index) => <button key={`${card.at}${index}`}
        aria-label={card.label} title={card.label} disabled={!menus.get(card.at)?.some(item => item.allowed)} onClick={event => openMenu(card.at, event.currentTarget)}>
        <img src={card.asset} alt=""/>{card.named && <span>{card.label}</span>}</button>)}</div>
    </div>
  </section>;
}
