import { COST, amount, hasCards } from '@hex/rules';
import { BUILD_ASSETS, BUILD_COST_LABELS, DEVELOPMENT_ASSETS, GAME_ART, cardAsset, cardLabel } from './constants';
import { clientModulesFor, type ModuleContext } from './modules';
import type { BuildMode, Snapshot, VisibleGame, SelfPlayer } from './types';

interface Props {
  snapshot: Snapshot; game: VisibleGame; self?: SelfPlayer; isTurn: boolean;
  mode: BuildMode; setMode: (mode: BuildMode) => void;
  tradeOpen: boolean; toggleTrade: () => void; startTrade: (card: string) => void;
  chooseDevelopment: (card: 'monopoly' | 'yearPlenty') => void;
  act: (action: object) => void; ctx: ModuleContext;
}
const developmentName = (card: string) => card.replace(/([A-Z])/g, ' $1');

export function Dock({ snapshot, game, self, isTurn, mode, setMode, tradeOpen, toggleTrade, startTrade, chooseDevelopment, act, ctx }: Props) {
  return <section className="game-dock">
    <div className="dock-actions">
      {game.phase === 'roll' && isTurn && <>
        {game.freeRoads > 0 && <button className={`command-button ${mode === 'road' ? 'selected' : ''}`}
          onClick={() => setMode(mode === 'road' ? null : 'road')}>
          <img src={BUILD_ASSETS.road} alt=""/><strong>Free road</strong><small>{game.freeRoads} left</small></button>}
      </>}
      <>
        <button className={`command-button ${tradeOpen ? 'selected' : ''}`}
          disabled={game.phase !== 'action' || !isTurn || game.partnerOf !== undefined}
          onClick={toggleTrade}><img src={GAME_ART.trade} alt=""/><strong>Trade</strong></button>
        {(['road', 'settlement', 'city'] as const).map(build => <button key={build}
          className={`command-button ${mode === build ? 'selected' : ''}`}
          disabled={game.phase !== 'action' || !isTurn || !game.legal[build === 'road' ? 'roads' : build === 'city' ? 'cities' : 'settlements'].length}
          onClick={() => setMode(mode === build ? null : build)}>
          <img src={BUILD_ASSETS[build]} alt=""/><strong>{build[0]!.toUpperCase() + build.slice(1)}</strong>
          <small>{BUILD_COST_LABELS[build]}</small>
        </button>)}
        <button className="command-button" disabled={game.phase !== 'action' || !isTurn || !game.developmentRemaining ||
          !hasCards(self?.hand ?? {}, COST.development)}
          onClick={() => act({ type: 'buyDevelopment' })}>
          <img src={GAME_ART.developmentBack} alt=""/><strong>Development</strong></button>
        {clientModulesFor(game.expansions).flatMap(module => module.buildButtons?.(ctx) ?? []).map(button =>
          <button key={button.id} className="command-button" disabled={button.disabled} onClick={button.onClick}>
            <img src={button.icon} alt=""/><strong>{button.label}</strong>{button.cost && <small>{button.cost}</small>}</button>)}
        <button className="command-button command-primary" disabled={game.phase !== 'action' || !isTurn}
          onClick={() => act({ type: 'endTurn' })}>
          <img src={GAME_ART.endTurn} alt=""/><strong>{snapshot.sandbox ? 'Next turn' : 'End turn'}</strong></button>
      </>
    </div>
    <div className="hand-panel" aria-label="Your hand">
      <div className="resource-grid">{game.cardTypes.map(card => <button className="resource" key={card.id}
        data-self-resource={card.id} disabled={!amount(self?.hand ?? {}, card.id)}
        title={`Offer ${cardLabel(card.id)} in a trade`}
        onClick={() => startTrade(card.id)}>
        <img src={cardAsset(card.id)} alt={cardLabel(card.id)}/>
        <strong>{amount(self?.hand ?? {}, card.id)}</strong></button>)}</div>
      <div className="development-cards">{self?.development?.map((card, index) => <button
        key={`${card}-${index}`} title={developmentName(card)}
        disabled={!isTurn || !['roll', 'action'].includes(game.phase) || card === 'victoryPoint' ||
          self.development!.filter(item => item === card).length <=
          self.newDevelopment!.filter(item => item === card).length || game.playedDevelopmentThisTurn}
        onClick={() => {
          if (card === 'monopoly' || card === 'yearPlenty') chooseDevelopment(card);
          else act({ type: 'playDevelopment', card });
        }}>
        <img src={DEVELOPMENT_ASSETS[card]} alt={developmentName(card)}/>
      </button>)}</div>
    </div>
  </section>;
}
