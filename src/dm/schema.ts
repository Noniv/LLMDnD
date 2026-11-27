import { z } from 'zod';
import { SKILL_IDS } from '../game/types';

// Effect vocabulary the DM may emit. Flat shape so it works with strict JSON Schema
// (every key present, unused ones null). The rules engine validates every effect.
export const EFFECT_TYPES = [
  'damage',
  'heal',
  'addItem',
  'removeItem',
  'gold',
  'addCondition',
  'removeCondition',
  'setFlag',
  'revealClue',
  'npcDisposition',
  'npcPatience',
  'spawnEnemy',
  'defeatEnemy',
  'enemyAttack',
  'moveScene',
  'startCombat',
  'endCombat',
  'questUpdate',
] as const;
export type EffectType = (typeof EFFECT_TYPES)[number];

const ITEM_EFFECT_KINDS = ['none', 'heal', 'damage', 'advantage', 'light', 'unlock'] as const;

export const ItemProposal = z.object({
  name: z.string().min(1).max(40),
  text: z.string().max(160),
  tags: z.array(z.string().max(16)).max(4),
  effect: z.enum(ITEM_EFFECT_KINDS),
});

export const Effect = z.object({
  type: z.enum(EFFECT_TYPES),
  target: z.string().nullable(), // heroId / npcId / enemyId / nodeId / questId
  value: z.number().nullable(), // amount / delta / count
  text: z.string().nullable(), // item id, condition, flag, clue id, enemy template ids, reason
  item: ItemProposal.nullable(),
});
export type Effect = z.infer<typeof Effect>;

export const MOODS = ['calm', 'amused', 'annoyed', 'furious', 'afraid', 'sly', 'grieving'] as const;
export const SCENE_MOODS = ['calm', 'tense', 'dread', 'combat', 'wonder', 'comic'] as const;

export const DmTurn = z.object({
  /** Narration paragraphs joined by blank lines (derived from the story parts). */
  narration: z.string().refine((s) => !/^\s*(placeholder|lorem|todo|n\/a|\.\.\.)/i.test(s), 'narration is a placeholder'),
  /** at = how many narration paragraphs come before this line (its place in the story). */
  npc_lines: z.array(z.object({ npcId: z.string(), line: z.string(), mood: z.enum(MOODS), at: z.number().int().min(-1).default(-1) })),
  rolls: z.array(
    z.object({
      heroId: z.string(),
      skill: z.enum(SKILL_IDS as [string, ...string[]]),
      dc: z.union([z.literal(10), z.literal(13), z.literal(16), z.literal(19)]),
      reason: z.string(),
      hidden: z.boolean(),
      group: z.boolean(),
      adv: z.enum(['none', 'adv', 'dis']),
    }),
  ),
  effects: z.array(Effect),
  private_notes: z.array(z.object({ heroId: z.string(), text: z.string() })),
  suggestions: z.array(z.object({ heroId: z.string(), options: z.array(z.string()) })),
  memory: z.array(z.object({ fact: z.string(), importance: z.union([z.literal(1), z.literal(2), z.literal(3)]), npcId: z.string().nullable() })),
  pacing: z.object({ beatDone: z.boolean(), nextHook: z.string().nullable() }),
  scene: z.object({ mood: z.enum(SCENE_MOODS), threat: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]), at: z.string().default(''), now: z.string().default('') }),
});
export type DmTurn = z.infer<typeof DmTurn>;

const DM_SPEAKERS = new Set(['dm', 'narrator', 'narration', 'gm', 'mg', '']);
export const isDmSpeaker = (s: unknown) => typeof s !== 'string' || DM_SPEAKERS.has(s.trim().toLowerCase());

/** The model writes the beat as ordered story parts; the engine works with narration paragraphs + placed NPC lines. */
export function storyToTurn(story: unknown[]): { narration: string; npc_lines: { npcId: string; line: string; mood: string; at: number }[] } {
  const paras: string[] = [];
  const lines: { npcId: string; line: string; mood: string; at: number }[] = [];
  for (const p of story) {
    if (!p || typeof p !== 'object') continue;
    const { speaker, text, mood } = p as { speaker?: unknown; text?: unknown; mood?: unknown };
    if (typeof text !== 'string' || !text.trim()) continue;
    if (isDmSpeaker(speaker)) paras.push(text.trim().replace(/\s*\n\s*/g, ' '));
    else lines.push({ npcId: String(speaker).trim(), line: text.trim(), mood: (MOODS as readonly string[]).includes(String(mood)) ? String(mood) : 'calm', at: paras.length });
  }
  return { narration: paras.join('\n\n'), npc_lines: lines };
}

// Hand-written JSON Schema for OpenRouter structured outputs (strict mode:
// all properties required, no additional properties). Field order: narration first so it streams.
const str = { type: 'string' };
const nstr = { type: ['string', 'null'] };
const obj = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const arr = (items: unknown) => ({ type: 'array', items });

export const DM_TURN_JSON_SCHEMA = obj({
  story: {
    ...arr(obj({ speaker: { type: 'string', description: '"DM" for narration, or the id of the NPC who speaks' }, text: str, mood: { type: 'string', enum: [...MOODS] } })),
    minItems: 1,
    description: 'the beat in reading order: DM narration parts and NPC speech parts, alternating as the scene unfolds',
  },
  rolls: arr(
    obj({
      heroId: str,
      skill: { type: 'string', enum: SKILL_IDS },
      dc: { type: 'integer', enum: [10, 13, 16, 19] },
      reason: { type: 'string', description: 'short, in-world, shown to the player before rolling' },
      hidden: { type: 'boolean' },
      group: { type: 'boolean' },
      adv: { type: 'string', enum: ['none', 'adv', 'dis'] },
    }),
  ),
  effects: arr(
    obj({
      type: { type: 'string', enum: [...EFFECT_TYPES] },
      target: nstr,
      value: { type: ['number', 'null'] },
      text: nstr,
      item: {
        anyOf: [
          { type: 'null' },
          obj({
            name: str,
            text: str,
            tags: arr(str),
            effect: { type: 'string', enum: [...ITEM_EFFECT_KINDS] },
          }),
        ],
      },
    }),
  ),
  private_notes: arr(obj({ heroId: str, text: str })),
  suggestions: arr(obj({ heroId: str, options: arr(str) })),
  memory: arr(obj({ fact: str, importance: { type: 'integer', enum: [1, 2, 3] }, npcId: nstr })),
  pacing: obj({ beatDone: { type: 'boolean' }, nextHook: nstr }),
  scene: obj({ mood: { type: 'string', enum: [...SCENE_MOODS] }, threat: { type: 'integer', enum: [0, 1, 2, 3] }, at: { type: 'string', description: 'place id where the heroes are at the end of this beat' }, now: { type: 'string', description: 'one plain sentence: where the heroes and present NPCs are and what is going on right now, after this beat' } }),
});

// Lenient parse: coerce common small deviations before strict validation.
export function parseDmTurn(raw: unknown): { ok: true; turn: DmTurn } | { ok: false; error: string } {
  if (raw && typeof raw === 'object') {
    const r = raw as Record<string, unknown>;
    if (Array.isArray(r.story)) {
      const st = storyToTurn(r.story);
      r.narration = st.narration;
      r.npc_lines = st.npc_lines;
      delete r.story;
    }
    for (const k of ['npc_lines', 'rolls', 'effects', 'private_notes', 'suggestions', 'memory']) if (!Array.isArray(r[k])) r[k] = [];
    if (!r.pacing || typeof r.pacing !== 'object') r.pacing = { beatDone: true, nextHook: null };
    if (!r.scene || typeof r.scene !== 'object') r.scene = { mood: 'tense', threat: 1, at: '', now: '' };
    if (Array.isArray(r.effects))
      r.effects = (r.effects as Record<string, unknown>[]).map((e) => ({ target: null, value: null, text: null, item: null, ...e }));
    if (Array.isArray(r.memory)) r.memory = (r.memory as Record<string, unknown>[]).map((m) => ({ npcId: null, ...m }));
    if (Array.isArray(r.rolls)) r.rolls = (r.rolls as Record<string, unknown>[]).map((m) => ({ hidden: false, group: false, adv: 'none', ...m }));
  }
  const res = DmTurn.safeParse(raw);
  if (res.success && res.data.narration.trim().length < 12 && !res.data.npc_lines.length) return { ok: false, error: 'story: empty' };
  if (res.success) return { ok: true, turn: res.data };
  return { ok: false, error: res.error.issues.slice(0, 6).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
}
