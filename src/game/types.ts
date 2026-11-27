// Core typed game data. The engine owns every value here; the LLM only proposes Effects.

export type Lang = 'en' | 'pl';
export type L10n = { en: string; pl: string };

export const STATS = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type Stat = (typeof STATS)[number];

export const SKILLS = {
  athletics: 'str',
  acrobatics: 'dex',
  stealth: 'dex',
  sleight: 'dex',
  arcana: 'int',
  history: 'int',
  investigation: 'int',
  religion: 'int',
  nature: 'int',
  perception: 'wis',
  insight: 'wis',
  survival: 'wis',
  medicine: 'wis',
  animals: 'wis',
  persuasion: 'cha',
  deception: 'cha',
  intimidation: 'cha',
  performance: 'cha',
  // raw saves / checks
  str: 'str',
  dex: 'dex',
  con: 'con',
  int: 'int',
  wis: 'wis',
  cha: 'cha',
} as const satisfies Record<string, Stat>;
export type Skill = keyof typeof SKILLS;
export const SKILL_IDS = Object.keys(SKILLS) as Skill[];

export const DC_LADDER = [10, 13, 16, 19] as const;
export type DC = (typeof DC_LADDER)[number];

export const ROLES = ['Brute', 'Sneak', 'Mystic', 'Face', 'Warden', 'Alchemist', 'Hunter', 'Zealot'] as const;
export type Role = (typeof ROLES)[number];

export const CONDITIONS = ['poisoned', 'frightened', 'restrained', 'blinded', 'prone', 'downed', 'charmed'] as const;
export type Condition = (typeof CONDITIONS)[number];

export type ItemEffect =
  | { kind: 'heal'; dice: string }
  | { kind: 'damage'; dice: string }
  | { kind: 'advantage'; skill: Skill | 'attack' }
  | { kind: 'light' }
  | { kind: 'unlock' };

export type Item = {
  id: string;
  name: string; // already localized at load time
  qty: number;
  tags: string[]; // weapon, consumable, key, magic, light, tool, quest
  text: string;
  weapon?: { dice: string; stat: Stat };
  effect?: ItemEffect;
  art?: string;
};

export type AbilityMech =
  | { kind: 'heal'; dice: string }
  | { kind: 'damage'; dice: string; stat?: Stat }
  | { kind: 'advantage' }
  | { kind: 'narrative' };

export type Ability = {
  id: string;
  name: string;
  text: string;
  uses: number;
  max: number;
  refresh: 'scene' | 'session';
  mech: AbilityMech;
};

export type Hero = {
  id: string;
  name: string;
  playerId?: string;
  playerName?: string;
  role: Role;
  portrait: string;
  pitch: string;
  stats: Record<Stat, number>;
  hp: { cur: number; max: number };
  ac: number;
  proficient: Skill[];
  abilities: Ability[];
  inventory: Item[];
  gold: number;
  conditions: Condition[];
  deathMarks: number;
  dead?: boolean;
  spiritWhisperUsedAct?: number;
  secrets?: string; // host-only; stripped from public state
  advNext?: boolean; // advantage on the next roll (from abilities/items)
  stats_track: { dmgDealt: number; crits: number; fumbles: number; healed: number };
};

export type EnemyTier = 'Minion' | 'Soldier' | 'Elite' | 'Boss';
export type HpState = 'unhurt' | 'wounded' | 'bloodied' | 'neardeath' | 'down';

export type Enemy = {
  id: string; // instance id
  templateId: string;
  name: string;
  tier: EnemyTier;
  art: string;
  hp: { cur: number; max: number };
  ac: number;
  attack: number;
  damage: string;
  morale: number; // 0..3; check at half HP
  status: 'active' | 'dead' | 'fled' | 'surrendered';
};

export type NpcState = {
  id: string;
  disposition: number; // -3..+3
  patience: number; // 0..3
  alive: boolean;
  known: boolean;
  lastMood?: string;
  hp?: { cur: number; max: number };
  notes: string[]; // memory facts tied to this NPC
  said?: string[]; // last lines this NPC spoke, newest last (so the DM does not repeat them)
};

export type Mood = 'calm' | 'tense' | 'dread' | 'combat' | 'wonder' | 'comic';

export type StoryPart = { kind: 'n'; text: string } | { kind: 'npc'; npcId: string; line: string; mood: string } | { kind: 'rolls' };

export type SceneState = {
  locationId: string;
  mood: Mood;
  threat: 0 | 1 | 2 | 3;
  present: string[]; // npc ids present
  visited: string[];
  /** The DM's one-line summary of the situation right now (where everyone is, what changed since the scene opened). */
  now?: string;
};

export type RollResult = {
  id: string;
  heroId: string;
  skill: Skill | 'attack';
  dc: number;
  faces: number[];
  kept: number;
  mod: number;
  total: number;
  adv: 'none' | 'adv' | 'dis';
  outcome: 'crit' | 'success' | 'cost' | 'fail' | 'fumble';
  reason: string;
  hidden: boolean;
  targetId?: string;
  damage?: number;
};

export type IntentKind = 'say' | 'do' | 'ask' | 'attack' | 'ability' | 'item' | 'defend' | 'whisper' | 'rest';

export type Intent = {
  id: string;
  heroId: string;
  kind: IntentKind;
  text: string;
  targetId?: string;
  abilityId?: string;
  itemId?: string;
  roll?: RollResult; // pre-resolved (attacks)
  note?: string; // engine-resolved summary (e.g. "healed 6")
  auto?: boolean; // added by the engine (e.g. hesitation), not by a player
};

export type FeedEntry =
  | {
      kind: 'beat';
      id: string;
      seq: number;
      inputs: { heroId: string; kind: IntentKind; text: string }[];
      narration: string;
      npcLines: { npcId: string; line: string; mood: string }[];
      /** The beat in reading order (narration, NPC lines, where the rolls land). Older saves have only narration + npcLines. */
      parts?: StoryPart[];
      rolls: RollResult[];
      toasts: { kind: 'dmg' | 'heal' | 'item' | 'gold' | 'cond' | 'clue' | 'quest' | 'move' | 'npc' | 'combat' | 'flag'; text: string; heroId?: string }[];
      ts: number;
    }
  | { kind: 'previously'; id: string; text: string; ts: number }
  | { kind: 'system'; id: string; text: string; ts: number }
  | { kind: 'private'; id: string; heroId: string; text: string; ts: number };

export type Memory = { fact: string; importance: 1 | 2 | 3; beat: number; npcId?: string };

export type PendingRoll = {
  id: string;
  heroId: string;
  skill: Skill | 'attack';
  dc: number;
  reason: string;
  adv: 'none' | 'adv' | 'dis';
  hidden: boolean;
  group: boolean;
  targetId?: string;
  purpose: 'check' | 'attack' | 'death';
};

export type Phase = 'lobby' | 'play' | 'ended';
export type BeatStatus = 'collecting' | 'thinking' | 'rolling' | 'resolving';

export type CombatState = {
  active: boolean;
  round: number;
  side: 'party' | 'enemies';
  acted: string[]; // hero ids
  started: number;
};

export type Settings = {
  narrationLang: Lang;
  tone: 'grim' | 'humour';
  gore: 'low' | 'medium' | 'high';
  veils: string[];
  model: string;
  provider: string;
  /** DM sampling temperature: lower = calmer, more predictable narration. */
  temperature?: number;
};

export type Player = {
  playerId: string;
  name: string;
  heroId?: string;
  ready: boolean;
  conn: 'direct' | 'relay' | 'lost' | 'local';
  isHost: boolean;
  spectator?: boolean;
};

export type GameState = {
  v: 1;
  players: Player[];
  campaignId: string;
  phase: Phase;
  seq: number;
  heroes: Hero[];
  npcs: Record<string, NpcState>;
  enemies: Enemy[];
  scene: SceneState;
  flags: Record<string, boolean>;
  clues: string[]; // found clue ids
  quests: { id: string; text: string; done: boolean; /** act in which the DM last rewrote the goal */ setInAct?: number }[];
  clock: { playMs: number; act: number; actStartMs: number; actBudgetExtraMin: number };
  combat: CombatState;
  beat: { n: number; status: BeatStatus; intents: Intent[]; firstIntentAt?: number; waitingFor: string[] };
  pendingRolls: PendingRoll[];
  feed: FeedEntry[];
  chronicle: { actSummaries: string[]; memory: Memory[]; recent: { inputs: string; narration: string; speech?: string }[] };
  suggestions: Record<string, string[]>;
  settings: Settings;
  paused: boolean;
  xcard: boolean;
  ending?: { id: string; fates: Record<string, string>; epilogue: string; title: string; art: string };
  dmStatus?: 'ok' | 'slow' | 'error';
  cost: number;
  startedAt?: number;
  recap?: string;
  lastShortRestAct?: number;
};
