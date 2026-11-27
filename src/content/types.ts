import type { Ability, EnemyTier, ItemEffect, L10n, Role, Skill, Stat } from '../game/types';

export type CItem = {
  id: string;
  name: L10n;
  text: L10n;
  tags: string[];
  qty?: number;
  weapon?: { dice: string; stat: Stat };
  effect?: ItemEffect;
  art?: string;
};

export type CAbility = Omit<Ability, 'name' | 'text' | 'uses'> & { name: L10n; text: L10n };

export type CHero = {
  id: string;
  name: string;
  namePl?: string;
  role: Role;
  portrait: string; // artId
  pitch: L10n;
  secret: L10n;
  stats: Record<Stat, number>;
  hp: number;
  ac: number;
  proficient: Skill[];
  abilities: CAbility[];
  inventory: (string | { id: string; qty: number })[]; // item ids from catalogue
  gold: number;
};

export type CNpc = {
  id: string;
  name: string;
  /** Polish name when it contains a title or epithet; omitted for bare personal names. */
  namePl?: string;
  portrait: string;
  look: L10n;
  voice: L10n;
  wants: L10n;
  fears: L10n;
  secret: L10n;
  disposition: number;
  patience: number;
  whenPatienceZero: 'refuse' | 'leave' | 'guards' | 'attack';
  /** Animals and other NPCs that never speak in words: the engine drops any line given to them. */
  mute?: boolean;
  combat?: string; // enemy template id if they fight
};

export type CEnemy = {
  id: string;
  name: L10n;
  tier: EnemyTier;
  art: string;
  hp: number;
  ac: number;
  attack: number;
  damage: string;
  morale: number;
  text: L10n;
};

export type CClue = { id: string; text: L10n; pointsTo: string };

export type CNode = {
  id: string;
  act: number;
  name: L10n;
  art: string;
  readAloud: L10n;
  truths: L10n; // hidden, DM only
  exits: string[];
  npcs: string[];
  clues: CClue[];
  encounters: string[]; // enemy template ids that may appear here
  /** Enemies already attacking when the tale opens on this node (engine starts the fight on Begin). */
  ambush?: string[];
};

export type CAct = {
  n: number;
  title: L10n;
  goal: L10n;
  budgetMin: number;
  nodes: string[];
  exitFlags: string[]; // any of these flags set → act may advance
  fastForward: L10n;
  truths: L10n;
};

export type CEnding = { id: string; title: L10n; when: L10n; epilogue: L10n; art: string };

export type Campaign = {
  meta: {
    id: string;
    title: L10n;
    pitch: L10n;
    tags: L10n[];
    cover: string;
    players: [number, number];
    opening: L10n; // first read-aloud line / waiting-screen line
    premise: L10n; // DM canon summary
    humour: L10n;
    accent: string; // CSS colour for tinting
  };
  heroes: CHero[];
  acts: CAct[];
  nodes: CNode[];
  npcs: CNpc[];
  enemies: CEnemy[];
  items: CItem[];
  endings: CEnding[];
  startNode: string;
  startQuest: L10n;
};
