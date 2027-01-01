import { CLASSIC_SKINS, GAME_SKINS, PLAYER_SKINS, type GameSkins, type PlayerSkins } from '@hex/rules';
import { art, type Heading } from './art';
import { GAME_ART, PLAYER_PIECE_ASSETS } from './constants';
import { SEAT_COLORS } from './seats';

/** `after` is the model it was made from, when its licence (CC BY) asks for a credit; docs/ART.md has the details. */
interface Skin { name: string; after?: { title: string; author: string; url: string } }
interface Kind<Id extends string> {
  name: string;
  /** What the 3D table calls the classic one, and its picture. */
  piece: string; art: (seat: string, view: View) => string;
  /** Whether a game has this piece at all. */
  used: (expansion: string | undefined, scenario: string) => boolean;
  skins: Record<Id, Skin>;
}
type AllSkins = GameSkins & PlayerSkins;
/** Which picture of a piece that has several: a ship by the way it lies, a knight by its level. */
export type View = Heading | `level${number}`;
export type SkinKind = keyof AllSkins;

/** Scenarios nobody is robbed in by a piece on the board, and the one at sea without a pirate. */
const NO_ROBBER: readonly string[] = ['pirateIslands', 'barbarianAttack', 'tradersBarbarians'], NO_PIRATE = 'wondersOfCatan';
const always = () => true;
const own = (piece: 'road' | 'settlement' | 'city') => (seat: string) => (PLAYER_PIECE_ASSETS[SEAT_COLORS.indexOf(seat as typeof SEAT_COLORS[number])] ?? PLAYER_PIECE_ASSETS[0])[piece];
/** The same four decorate every piece of a player, so that a whole colour can match. */
const DECORATED = { classic: { name: 'Classic' }, snowy: { name: 'Snowy' }, lights: { name: 'Fairy lights' }, flowers: { name: 'In bloom' } } as const;
/** What the lobby offers for each kind of piece in `GAME_SKINS` and `PLAYER_SKINS`. */
const KINDS: { [K in SkinKind]: Kind<AllSkins[K]> } = {
  robber: {
    name: 'Robber', piece: 'robber', art: () => GAME_ART.robber,
    used: (expansion, scenario) => expansion !== 'explorersPirates' && !NO_ROBBER.includes(scenario),
    skins: {
      classic: { name: 'Classic' }, king: { name: 'Robber king' }, burglar: { name: 'Burglar' }, woolly: { name: 'Woolly hat' }, sack: { name: 'In the sack' },
      gnome: { name: 'Gnome', after: { title: 'Merk, Gnome explorer', author: 'Thomas DR', url: 'https://poly.pizza/m/9TdQV2fc24t' } },
      convict: { name: 'Convict', after: { title: 'Prisoner', author: 'J-Toastie', url: 'https://poly.pizza/m/5X70x024kR' } },
      assassin: { name: 'Assassin', after: { title: 'Cloaked Assassin', author: 'Thomas DR', url: 'https://poly.pizza/m/6o_T1kAF_C5' } },
      pirate: { name: 'Pirate captain' }, ninja: { name: 'Ninja' }, ghost: { name: 'Ghost' }, raccoon: { name: 'Raccoon' }, crow: { name: 'Thieving crow' }
    }
  },
  pirate: {
    name: 'Pirate ship', piece: 'pirate_ship', art: () => art('pirate_ship'),
    used: (expansion, scenario) => expansion === 'explorersPirates' || (expansion === 'seafarers' && scenario !== NO_PIRATE),
    skins: { classic: { name: 'Classic' }, gilded: { name: 'Gilded' }, ghost: { name: 'Ghost ship' }, kraken: { name: 'Kraken' }, serpent: { name: 'Sea serpent' }, shark: { name: 'Shark' } }
  },
  settlement: { name: 'Settlement', piece: 'settlement', art: own('settlement'), used: always,
    skins: { ...DECORATED, tent: { name: 'Striped tent' }, windmill: { name: 'Windmill' }, mushroom: { name: 'Mushroom' }, treehouse: { name: 'Treehouse' }, teapot: { name: 'Teapot' } } },
  city: { name: 'City', piece: 'city', art: own('city'), used: always,
    skins: { ...DECORATED, tall: { name: 'Twice as high' }, castle: { name: 'Castle' }, lighthouse: { name: 'Lighthouse' }, pagoda: { name: 'Pagoda' } } },
  road: { name: 'Road', piece: 'road', art: own('road'), used: always,
    skins: { ...DECORATED, logs: { name: 'Logs' }, cobbles: { name: 'Cobbles' }, rails: { name: 'Rails' }, carpet: { name: 'Carpet' } } },
  ship: { name: 'Ship', piece: 'ship', art: (seat, view) => art(`ship_${view}_${seat}`), used: expansion => expansion === 'seafarers',
    skins: { ...DECORATED, raft: { name: 'Raft' }, swan: { name: 'Swan' }, steamer: { name: 'Steamer' }, paper: { name: 'Paper boat' }, longship: { name: 'Longship' } } },
  knight: { name: 'Knight', piece: 'knight_level1', art: (seat, view) => art(`knight_${view}_${seat}`), used: expansion => expansion === 'citiesKnights',
    skins: { classic: { name: 'Classic' }, elder: { name: 'Elder' } } }
};
export const SKIN_KINDS: Record<SkinKind, Kind<string>> = KINDS;
/** The kinds the host chooses for the table, and those each player chooses for themselves. */
export const gameKinds = Object.keys(GAME_SKINS) as (keyof GameSkins)[], playerKinds = Object.keys(PLAYER_SKINS) as (keyof PlayerSkins)[];
export const skinIds = (kind: SkinKind): readonly string[] => ({ ...GAME_SKINS, ...PLAYER_SKINS })[kind];
export const isOwn = (kind: SkinKind): kind is keyof PlayerSkins => kind in PLAYER_SKINS;
/** The model of a skin from Blender; the others are in tabletopLooks.ts. */
export const skinModel = (kind: SkinKind, id: string) => `/skins/${kind}/${id}.glb`;
/** The flat picture. A player's piece needs their seat colour, a ship also the way it lies and a knight its level. */
export function skinArt(kind: SkinKind, id: string, seat = 'grey', view: View = kind === 'knight' ? 'level1' : 'falling'): string {
  if (id === 'classic') return SKIN_KINDS[kind].art(seat, view);
  return `/skins/${kind}/${[id, ...kind === 'ship' || kind === 'knight' ? [view] : [], ...isOwn(kind) ? [seat] : []].join('_')}.svg`;
}
/** What the 3D table calls a piece with this skin. `piece` is its classic name, which for a knight depends on the level. */
export const skinPiece = (kind: SkinKind, id: string, piece = SKIN_KINDS[kind].piece): string => id === 'classic' ? piece : `${piece}_${id}`;
export const robberArt = (game: { settings: { skins: GameSkins } }): string => skinArt('robber', game.settings.skins.robber);
/** The looks a player chose; whoever only watches has the classic ones. */
export const skinsOf = (players: readonly { id: string; skins: PlayerSkins }[], id?: string): PlayerSkins => players.find(player => player.id === id)?.skins ?? CLASSIC_SKINS;
