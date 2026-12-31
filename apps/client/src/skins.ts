import { SKINS, type SkinKind, type Skins } from '@hex/rules';
import { GAME_ART } from './constants';

/** `after` is the model it was made from, when its licence (CC BY) asks for a credit; docs/ART.md has the details. */
interface Skin { name: string; after?: { title: string; author: string; url: string } }
interface Kind<Id extends string> {
  name: string;
  /** The art and the 3D model of the classic skin. Every other one has `assets/skins/<kind>/<id>.svg` and `.glb`. */
  art: string; piece: string;
  /** Whether a game has this piece at all. */
  used: (expansion: string | undefined, scenario: string) => boolean;
  skins: Record<Id, Skin>;
}

/** Scenarios nobody is robbed in by a piece on the board. */
const NO_ROBBER: readonly string[] = ['pirateIslands', 'barbarianAttack', 'tradersBarbarians'];
/** What the lobby offers for each kind of piece in `SKINS`. */
const KINDS: { [K in SkinKind]: Kind<Skins[K]> } = {
  robber: {
    name: 'Robber', art: GAME_ART.robber, piece: 'robber',
    used: (expansion, scenario) => expansion !== 'explorersPirates' && !NO_ROBBER.includes(scenario),
    skins: {
      classic: { name: 'Classic' }, burglar: { name: 'Burglar' }, woolly: { name: 'Woolly hat' }, sack: { name: 'In the sack' },
      gnome: { name: 'Gnome', after: { title: 'Merk, Gnome explorer', author: 'Thomas DR', url: 'https://poly.pizza/m/9TdQV2fc24t' } },
      convict: { name: 'Convict', after: { title: 'Prisoner', author: 'J-Toastie', url: 'https://poly.pizza/m/5X70x024kR' } },
      assassin: { name: 'Assassin', after: { title: 'Cloaked Assassin', author: 'Thomas DR', url: 'https://poly.pizza/m/6o_T1kAF_C5' } },
      pirate: { name: 'Pirate captain' }, ninja: { name: 'Ninja' }
    }
  }
};
export const SKIN_KINDS: Record<SkinKind, Kind<string>> = KINDS;
export const skinKinds = Object.keys(SKINS) as SkinKind[];
export const skinFile = (kind: SkinKind, id: string, type: 'svg' | 'glb') => `/skins/${kind}/${id}.${type}`;
export const skinArt = (kind: SkinKind, id: string): string => id === 'classic' ? SKIN_KINDS[kind].art : skinFile(kind, id, 'svg');
/** What the 3D table calls a piece with this skin. */
export const skinPiece = (kind: SkinKind, id: string): string => id === 'classic' ? SKIN_KINDS[kind].piece : `${SKIN_KINDS[kind].piece}_${id}`;
export const robberArt = (game: { settings: { skins: Skins } }): string => skinArt('robber', game.settings.skins.robber);
