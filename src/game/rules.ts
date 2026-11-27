import { produce, type Draft } from 'immer';
import type { Campaign, CItem } from '../content/types';
import { SHARED_ITEMS } from '../content/roles';
import type { Effect } from '../dm/schema';
import {
  CONDITIONS,
  SKILLS,
  type Condition,
  type Enemy,
  type EnemyTier,
  type GameState,
  type Hero,
  type HpState,
  type Item,
  type L10n,
  type Lang,
  type RollResult,
  type Skill,
  type Stat,
} from './types';

// ───────────── Tuning (one place, each value explained) ─────────────
export const CONFIG = {
  /** Highest damage per hit by enemy tier; the DM's damage effects are clamped to 2× this. */
  TIER_MAX_DAMAGE: { Minion: 6, Soldier: 10, Elite: 16, Boss: 24 } as Record<EnemyTier, number>,
  /** Hazard damage outside combat (traps, falls): about a third of a hero's HP. */
  HAZARD_MAX_DAMAGE: 12,
  /** Stat clamps for improvised enemies, so the DM can't invent a 500-HP rat. */
  TIER_STATS: {
    Minion: { hp: 9, ac: 11, attack: 3, damage: '1d6' },
    Soldier: { hp: 18, ac: 13, attack: 4, damage: '1d8+2' },
    Elite: { hp: 36, ac: 14, attack: 5, damage: '2d6+2' },
    Boss: { hp: 80, ac: 15, attack: 6, damage: '2d8+3' },
  } as Record<EnemyTier, { hp: number; ac: number; attack: number; damage: string }>,
  /** Success-at-a-cost band: within this many points below the DC. */
  COST_BAND: 2,
  /** Inventory slots per hero. */
  MAX_SLOTS: 10,
  /** Max gold change per effect, so "give me 1000 gold" can't land. */
  MAX_GOLD_DELTA: 50,
  /** Death save threshold: d20 under this adds a mark. */
  DEATH_SAVE_DC: 10,
  DEATH_MARKS: 3,
  /** Max enemies on the field at once (8 heroes; keeps one enemy phase short). */
  MAX_ENEMIES: 10,
};

// ───────────── RNG & dice ─────────────
export type Rng = (sides: number) => number; // returns 1..sides

export const cryptoRng: Rng = (sides) => {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0xffffffff / sides) * sides;
  let x: number;
  do {
    globalThis.crypto.getRandomValues(buf);
    x = buf[0];
  } while (x >= limit);
  return (x % sides) + 1;
};

export function seededRng(seed: number): Rng {
  let s = seed >>> 0 || 1;
  return (sides) => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % sides) + 1;
  };
}

export function parseDice(expr: string): { n: number; sides: number; bonus: number } {
  const m = expr.replace(/\s/g, '').match(/^(\d*)d(\d+)([+-]\d+)?$/i);
  if (!m) {
    const flat = parseInt(expr, 10);
    return { n: 0, sides: 1, bonus: Number.isFinite(flat) ? flat : 0 };
  }
  return { n: m[1] ? parseInt(m[1], 10) : 1, sides: parseInt(m[2], 10), bonus: m[3] ? parseInt(m[3], 10) : 0 };
}

export function rollDice(expr: string, rng: Rng, crit = false): { total: number; faces: number[] } {
  const { n, sides, bonus } = parseDice(expr);
  const faces: number[] = [];
  for (let i = 0; i < n * (crit ? 2 : 1); i++) faces.push(rng(sides));
  return { total: Math.max(0, faces.reduce((a, b) => a + b, 0) + bonus), faces };
}

export const L = (s: L10n | undefined, lang: Lang) => (s ? s[lang] || s.en : '');

// ───────────── Checks ─────────────
export function skillMod(hero: Hero, skill: Skill): number {
  const stat = SKILLS[skill] as Stat;
  return hero.stats[stat] + (hero.proficient.includes(skill) ? 2 : 0);
}

/** Conditions turn a requested advantage state into the effective one. */
export function effectiveAdv(hero: Hero, base: 'none' | 'adv' | 'dis', kind: 'check' | 'attack', skill?: Skill): 'none' | 'adv' | 'dis' {
  let dis = base === 'dis';
  const adv = base === 'adv';
  const c = hero.conditions;
  if (c.includes('poisoned') || c.includes('frightened') || c.includes('blinded')) dis = true;
  if (kind === 'attack' && (c.includes('prone') || c.includes('restrained'))) dis = true;
  if (kind === 'check' && c.includes('restrained') && skill && SKILLS[skill] === 'dex') dis = true;
  if (adv && dis) return 'none';
  return adv ? 'adv' : dis ? 'dis' : 'none';
}

export function outcomeOf(kept: number, total: number, dc: number): RollResult['outcome'] {
  if (kept === 20) return 'crit';
  if (kept === 1) return 'fumble';
  if (total >= dc) return 'success';
  if (total >= dc - CONFIG.COST_BAND) return 'cost';
  return 'fail';
}

export function d20(adv: 'none' | 'adv' | 'dis', rng: Rng): { faces: number[]; kept: number } {
  if (adv === 'none') {
    const f = rng(20);
    return { faces: [f], kept: f };
  }
  const a = rng(20);
  const b = rng(20);
  return { faces: [a, b], kept: adv === 'adv' ? Math.max(a, b) : Math.min(a, b) };
}

export function resolveCheck(
  hero: Hero,
  req: { id: string; skill: Skill; dc: number; adv: 'none' | 'adv' | 'dis'; reason: string; hidden: boolean },
  rng: Rng,
): RollResult {
  const adv = effectiveAdv(hero, req.adv, 'check', req.skill);
  const { faces, kept } = d20(adv, rng);
  const mod = skillMod(hero, req.skill);
  const total = kept + mod;
  return { id: req.id, heroId: hero.id, skill: req.skill, dc: req.dc, faces, kept, mod, total, adv, outcome: outcomeOf(kept, total, req.dc), reason: req.reason, hidden: req.hidden };
}

export function bestWeapon(hero: Hero): Item | undefined {
  const weapons = hero.inventory.filter((i) => i.weapon);
  return weapons.sort((a, b) => weaponScore(hero, b) - weaponScore(hero, a))[0];
}
const weaponScore = (h: Hero, i: Item) => (i.weapon ? parseDice(i.weapon.dice).sides * parseDice(i.weapon.dice).n + h.stats[i.weapon.stat] * 2 : 0);

/** Hero attacks an enemy. Proficiency +2 always applies to attacks (level 3 heroes). */
export function resolveAttack(hero: Hero, enemy: Enemy, weapon: Item | undefined, baseAdv: 'none' | 'adv' | 'dis', rng: Rng, id: string): RollResult {
  const stat: Stat = weapon?.weapon?.stat ?? 'str';
  const dice = weapon?.weapon?.dice ?? '1d4';
  const adv = effectiveAdv(hero, baseAdv, 'attack');
  const { faces, kept } = d20(adv, rng);
  const mod = hero.stats[stat] + 2;
  const total = kept + mod;
  const hit = kept === 20 || (kept !== 1 && total >= enemy.ac);
  const outcome: RollResult['outcome'] = kept === 20 ? 'crit' : kept === 1 ? 'fumble' : hit ? 'success' : 'fail';
  const damage = hit ? rollDice(dice, rng, kept === 20).total + Math.max(0, hero.stats[stat]) : 0;
  return { id, heroId: hero.id, skill: 'attack', dc: enemy.ac, faces, kept, mod, total, adv, outcome, reason: weapon?.name ?? '', hidden: false, targetId: enemy.id, damage };
}

export function hpState(e: { hp: { cur: number; max: number } }): HpState {
  const r = e.hp.cur / e.hp.max;
  if (e.hp.cur <= 0) return 'down';
  if (r >= 1) return 'unhurt';
  if (r > 0.5) return 'wounded';
  if (r > 0.2) return 'bloodied';
  return 'neardeath';
}

// ───────────── Damage, healing, death ─────────────
export function damageHero(h: Draft<Hero>, amount: number) {
  if (h.dead) return;
  if (h.conditions.includes('downed')) {
    h.deathMarks = Math.min(CONFIG.DEATH_MARKS, h.deathMarks + 1);
    if (h.deathMarks >= CONFIG.DEATH_MARKS) h.dead = true;
    return;
  }
  h.hp.cur = Math.max(0, h.hp.cur - amount);
  if (h.hp.cur === 0) {
    h.conditions = [...h.conditions.filter((c) => c !== 'downed'), 'downed'];
    h.deathMarks = 0;
  }
}

export function healHero(h: Draft<Hero>, amount: number): number {
  if (h.dead) return 0;
  const before = h.hp.cur;
  if (h.conditions.includes('downed')) {
    h.conditions = h.conditions.filter((c) => c !== 'downed');
    h.deathMarks = 0;
    h.hp.cur = Math.max(1, Math.min(h.hp.max, amount));
  } else {
    h.hp.cur = Math.min(h.hp.max, h.hp.cur + amount);
  }
  return h.hp.cur - before;
}

export function damageEnemy(e: Draft<Enemy>, amount: number) {
  e.hp.cur = Math.max(0, e.hp.cur - amount);
  if (e.hp.cur === 0) e.status = 'dead';
}

/** Enemy morale check at half HP: below-morale d6 → flees. */
export function moraleBreaks(e: Enemy, rng: Rng): boolean {
  if (e.tier === 'Boss' || e.status !== 'active') return false;
  if (e.hp.cur > e.hp.max / 2) return false;
  return rng(6) > e.morale + 2;
}

export function enemyAttack(enemy: Enemy, hero: Hero, rng: Rng, id: string): RollResult {
  const { faces, kept } = d20('none', rng);
  const total = kept + enemy.attack;
  const hit = kept === 20 || (kept !== 1 && total >= hero.ac);
  const damage = hit ? rollDice(enemy.damage, rng, kept === 20).total : 0;
  return { id, heroId: hero.id, skill: 'attack', dc: hero.ac, faces, kept, mod: enemy.attack, total, adv: 'none', outcome: kept === 20 ? 'crit' : kept === 1 ? 'fumble' : hit ? 'success' : 'fail', reason: enemy.name, hidden: false, targetId: enemy.id, damage };
}

export function deathSave(rng: Rng): number {
  return rng(20);
}

// ───────────── State construction ─────────────
export function itemFromCatalogue(c: CItem, lang: Lang, qty = 1): Item {
  return { id: c.id, name: L(c.name, lang), text: L(c.text, lang), tags: [...c.tags], qty: c.qty ?? qty, weapon: c.weapon, effect: c.effect, art: c.art };
}

export function catalogue(campaign: Campaign): CItem[] {
  return [...SHARED_ITEMS, ...campaign.items];
}

export function newGame(campaign: Campaign, settings: GameState['settings']): GameState {
  const lang = settings.narrationLang;
  const cat = catalogue(campaign);
  const heroes: Hero[] = campaign.heroes.map((h) => ({
    id: h.id,
    name: h.name,
    role: h.role,
    portrait: h.portrait,
    pitch: L(h.pitch, lang),
    stats: { ...h.stats },
    hp: { cur: h.hp, max: h.hp },
    ac: h.ac,
    proficient: [...h.proficient],
    abilities: h.abilities.map((a) => ({ id: a.id, name: L(a.name, lang), text: L(a.text, lang), uses: a.max, max: a.max, refresh: a.refresh, mech: a.mech })),
    inventory: mergeInventory(
      h.inventory.map((ref) => {
        const id = typeof ref === 'string' ? ref : ref.id;
        const c = cat.find((x) => x.id === id);
        if (!c) throw new Error(`Unknown item ${id} for hero ${h.id}`);
        return itemFromCatalogue(c, lang, typeof ref === 'string' ? 1 : ref.qty);
      }),
    ),
    gold: h.gold,
    conditions: [],
    deathMarks: 0,
    secrets: L(h.secret, lang),
    stats_track: { dmgDealt: 0, crits: 0, fumbles: 0, healed: 0 },
  }));
  const start = campaign.nodes.find((n) => n.id === campaign.startNode)!;
  return {
    v: 1,
    players: [],
    cost: 0,
    campaignId: campaign.meta.id,
    phase: 'lobby',
    seq: 0,
    heroes,
    npcs: Object.fromEntries(campaign.npcs.map((n) => [n.id, { id: n.id, disposition: n.disposition, patience: n.patience, alive: true, known: false, notes: [] }])),
    enemies: [],
    scene: { locationId: start.id, mood: 'tense', threat: 1, present: [...start.npcs], visited: [start.id] },
    flags: {},
    clues: [],
    quests: [{ id: 'main', text: L(campaign.startQuest, lang), done: false }],
    clock: { playMs: 0, act: 1, actStartMs: 0, actBudgetExtraMin: 0 },
    combat: { active: false, round: 0, side: 'party', acted: [], started: 0 },
    beat: { n: 0, status: 'collecting', intents: [], waitingFor: [] },
    pendingRolls: [],
    feed: [],
    chronicle: { actSummaries: [], memory: [], recent: [] },
    suggestions: {},
    settings,
    paused: false,
    xcard: false,
  };
}

function mergeInventory(items: Item[]): Item[] {
  const out: Item[] = [];
  for (const it of items) {
    const ex = out.find((o) => o.id === it.id);
    if (ex) ex.qty += it.qty;
    else out.push(it);
  }
  return out;
}

export function spawnEnemy(campaign: Campaign, templateId: string, lang: Lang, existing: Enemy[]): Enemy {
  const tpl = campaign.enemies.find((e) => e.id === templateId);
  const n = existing.filter((e) => e.templateId === templateId).length + 1;
  if (tpl) {
    return { id: `${templateId}-${n}`, templateId, name: L(tpl.name, lang) + (n > 1 ? ` ${roman(n)}` : ''), tier: tpl.tier, art: tpl.art, hp: { cur: tpl.hp, max: tpl.hp }, ac: tpl.ac, attack: tpl.attack, damage: tpl.damage, morale: tpl.morale, status: 'active' };
  }
  // Improvised foe: clamp to Minion stats.
  const s = CONFIG.TIER_STATS.Minion;
  const name = templateId.replace(/[-_]/g, ' ').slice(0, 30);
  return { id: `x-${slug(templateId)}-${n}`, templateId, name: name.charAt(0).toUpperCase() + name.slice(1), tier: 'Minion', art: '', hp: { cur: s.hp, max: s.hp }, ac: s.ac, attack: s.attack, damage: s.damage, morale: 1, status: 'active' };
}

const roman = (n: number) => ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n] ?? String(n);
export const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);

// ───────────── Effects ─────────────
export type Toast = { kind: 'dmg' | 'heal' | 'item' | 'gold' | 'cond' | 'clue' | 'quest' | 'move' | 'npc' | 'combat' | 'flag'; text: string; heroId?: string };
export type ApplyResult = { state: GameState; toasts: Toast[]; rejected: { effect: Effect; reason: string }[]; rolls: RollResult[]; endingId?: string };

const findHero = (s: GameState | Draft<GameState>, id: string | null) => (id ? s.heroes.find((h) => h.id === id || h.name.toLowerCase() === id.toLowerCase()) : undefined);
const findEnemy = (s: GameState | Draft<GameState>, id: string | null) => (id ? s.enemies.find((e) => e.id === id || e.name.toLowerCase() === id.toLowerCase()) : undefined);

function hazardCap(s: GameState | Draft<GameState>): number {
  const active = s.enemies.filter((e) => e.status === 'active');
  if (!active.length) return CONFIG.HAZARD_MAX_DAMAGE;
  const tiers: EnemyTier[] = ['Minion', 'Soldier', 'Elite', 'Boss'];
  const top = active.map((e) => tiers.indexOf(e.tier)).reduce((a, b) => Math.max(a, b), 0);
  return CONFIG.TIER_MAX_DAMAGE[tiers[top]] * 2;
}

/** Validate and apply DM-proposed effects. Illegal effects are dropped with a reason. */
export function applyEffects(state: GameState, campaign: Campaign, effects: Effect[], rng: Rng, msg: (key: string, p?: Record<string, string | number>) => string): ApplyResult {
  const toasts: Toast[] = [];
  const rejected: ApplyResult['rejected'] = [];
  const rolls: RollResult[] = [];
  let endingId: string | undefined;
  const lang = state.settings.narrationLang;
  const cat = catalogue(campaign);

  const next = produce(state, (s) => {
    for (const raw of effects) {
      const e = normaliseEffect(raw, s as GameState, campaign);
      if (isEmptyEffect(e)) continue; // padding with no payload: ignore silently
      const reject = (reason: string) => rejected.push({ effect: e, reason });
      switch (e.type) {
        case 'damage': {
          const amt = Math.round(e.value ?? 0);
          if (amt <= 0) { reject('non-positive damage'); break; }
          const h = findHero(s, e.target);
          if (h) {
            const capped = Math.min(amt, hazardCap(s));
            damageHero(h, capped);
            toasts.push({ kind: 'dmg', text: msg('toast.dmg', { n: capped, name: h.name }), heroId: h.id });
            break;
          }
          const en = findEnemy(s, e.target);
          if (en && en.status === 'active') {
            const capped = Math.min(amt, CONFIG.TIER_MAX_DAMAGE[en.tier] * 2);
            damageEnemy(en, capped);
            if ((en.status as string) === 'dead') toasts.push({ kind: 'combat', text: msg('toast.enemyDown', { name: en.name }) });
            break;
          }
          reject('unknown damage target');
          break;
        }
        case 'heal': {
          const h = findHero(s, e.target);
          const amt = Math.round(e.value ?? 0);
          if (!h || amt <= 0 || h.dead) { reject('invalid heal'); break; }
          const got = healHero(h, Math.min(amt, h.hp.max));
          toasts.push({ kind: 'heal', text: msg('toast.heal', { n: Math.max(got, 1), name: h.name }), heroId: h.id });
          break;
        }
        case 'addItem': {
          const h = findHero(s, e.target);
          if (!h) { reject('no hero'); break; }
          const known = e.text ? cat.find((c) => c.id === e.text) : undefined;
          let item: Item | undefined;
          if (known) item = itemFromCatalogue(known, lang);
          else if (e.item) {
            const eff = e.item.effect;
            item = {
              id: 'loot-' + slug(e.item.name),
              name: e.item.name.slice(0, 40),
              text: e.item.text.slice(0, 160),
              tags: e.item.tags.slice(0, 4),
              qty: 1,
              effect: eff === 'heal' ? { kind: 'heal', dice: '2d4+2' } : eff === 'damage' ? { kind: 'damage', dice: '2d6' } : eff === 'advantage' ? { kind: 'advantage', skill: 'attack' } : eff === 'light' ? { kind: 'light' } : eff === 'unlock' ? { kind: 'unlock' } : undefined,
            };
          }
          if (!item) { reject('no item data'); break; }
          const ex = h.inventory.find((i) => i.id === item!.id);
          if (ex) ex.qty += 1;
          else if (h.inventory.length >= CONFIG.MAX_SLOTS) { reject('inventory full'); break; }
          else h.inventory.push(item);
          toasts.push({ kind: 'item', text: msg('toast.item', { item: item.name, name: h.name }), heroId: h.id });
          break;
        }
        case 'removeItem': {
          const h = findHero(s, e.target);
          const key = (e.text ?? e.item?.name ?? '').toLowerCase();
          const it = h?.inventory.find((i) => i.id.toLowerCase() === key || i.name.toLowerCase() === key);
          if (!h || !it) { reject('hero does not have item'); break; }
          it.qty -= 1;
          if (it.qty <= 0) h.inventory = h.inventory.filter((i) => i !== it);
          toasts.push({ kind: 'item', text: msg('toast.itemLost', { item: it.name, name: h.name }), heroId: h.id });
          break;
        }
        case 'gold': {
          const h = findHero(s, e.target);
          const d = Math.round(e.value ?? 0);
          if (!h || !d || Math.abs(d) > CONFIG.MAX_GOLD_DELTA) { reject('invalid gold'); break; }
          if (h.gold + d < 0) { reject('not enough gold'); break; }
          h.gold += d;
          toasts.push({ kind: 'gold', text: msg(d > 0 ? 'toast.goldGain' : 'toast.goldLose', { n: Math.abs(d), name: h.name }), heroId: h.id });
          break;
        }
        case 'addCondition':
        case 'removeCondition': {
          const h = findHero(s, e.target);
          const c = (e.text ?? '').toLowerCase() as Condition;
          if (h && c === 'downed' && e.type === 'removeCondition' && h.conditions.includes('downed')) {
            healHero(h, 1); // stabilise
            toasts.push({ kind: 'heal', text: msg('toast.stabilised', { name: h.name }), heroId: h.id });
            break;
          }
          if (!h || !CONDITIONS.includes(c) || c === 'downed') { reject('invalid condition'); break; }
          if (e.type === 'addCondition') {
            if (!h.conditions.includes(c)) h.conditions.push(c);
          } else h.conditions = h.conditions.filter((x) => x !== c);
          toasts.push({ kind: 'cond', text: msg(e.type === 'addCondition' ? 'toast.condAdd' : 'toast.condRemove', { cond: msg(`cond.${c}`), name: h.name }), heroId: h.id });
          break;
        }
        case 'setFlag': {
          const f = (e.text ?? '').trim();
          if (f.length > 40 || /\s/.test(f) && f.split(/\s+/).length > 4) {
            // the DM wrote a sentence instead of a flag name: keep it as a note
            if (!s.chronicle.memory.some((m) => m.fact === f)) s.chronicle.memory.push({ fact: f.slice(0, 200), importance: 1, beat: s.beat.n });
            break;
          }
          if (!f) { reject('bad flag'); break; }
          s.flags[f] = e.value !== 0;
          if (f.startsWith('ending:') && s.flags[f]) {
            const id = f.slice(7);
            if (campaign.endings.some((x) => x.id === id) && s.clock.act >= 3) endingId = id;
            else if (!campaign.endings.some((x) => x.id === id)) rejected.push({ effect: e, reason: 'unknown ending' });
          }
          break;
        }
        case 'revealClue': {
          const id = e.text ?? '';
          const clue = campaign.nodes.flatMap((n) => n.clues).find((c) => c.id === id || L(c.text, lang).toLowerCase() === id.toLowerCase());
          if (!clue) {
            // the DM improvised a clue: keep it as a journal note rather than lose it
            const text = (id.length > 15 ? id : e.item?.text ?? '').slice(0, 200);
            if (text && !s.chronicle.memory.some((m) => m.fact === text)) {
              s.chronicle.memory.push({ fact: text, importance: 2, beat: s.beat.n });
              toasts.push({ kind: 'clue', text: msg('toast.clue', { text }) });
            } else reject('unknown clue');
            break;
          }
          if (!s.clues.includes(clue.id)) {
            s.clues.push(clue.id);
            toasts.push({ kind: 'clue', text: msg('toast.clue', { text: L(clue.text, lang) }) });
          }
          break;
        }
        case 'npcDisposition':
        case 'npcPatience': {
          const n = e.target ? s.npcs[e.target] : undefined;
          const d = Math.round(e.value ?? 0);
          if (!n || !d) { reject('bad npc'); break; }
          const name = campaign.npcs.find((c) => c.id === n.id)?.name ?? n.id;
          if (e.type === 'npcDisposition') {
            n.disposition = Math.max(-3, Math.min(3, n.disposition + Math.max(-2, Math.min(2, d))));
            toasts.push({ kind: 'npc', text: msg(d > 0 ? 'toast.npcWarm' : 'toast.npcCold', { name }) });
          } else {
            const before = n.patience;
            n.patience = Math.max(0, Math.min(3, n.patience + Math.max(-2, Math.min(2, d))));
            if (d < 0 && n.patience < before) toasts.push({ kind: 'npc', text: msg('toast.npcPatience', { name, n: n.patience }) });
          }
          n.known = true;
          break;
        }
        case 'spawnEnemy': {
          const count = Math.max(1, Math.min(6, Math.round(e.value ?? 1)));
          const tpl = e.text ?? e.target ?? '';
          if (!tpl) { reject('no template'); break; }
          for (let i = 0; i < count && s.enemies.filter((x) => x.status === 'active').length < CONFIG.MAX_ENEMIES; i++) s.enemies.push(spawnEnemy(campaign, tpl, lang, s.enemies as Enemy[]));
          break;
        }
        case 'defeatEnemy': {
          const en = findEnemy(s, e.target);
          if (!en || en.status !== 'active') { reject('no such active enemy'); break; }
          const how = e.text === 'fled' || e.text === 'surrendered' ? e.text : 'dead';
          en.status = how;
          if (how === 'dead') en.hp.cur = 0;
          toasts.push({ kind: 'combat', text: msg(`toast.enemy_${how}`, { name: en.name }) });
          break;
        }
        case 'enemyAttack': {
          // Accept either field order: one id is the attacking enemy, the other the victim hero.
          const en = findEnemy(s, e.target) ?? findEnemy(s, e.text);
          let h = findHero(s, e.text) ?? findHero(s, e.target);
          if (!h) {
            const alive = s.heroes.filter((x) => x.playerId && !x.dead && !x.conditions.includes('downed'));
            h = alive.length ? alive[rng(alive.length) - 1] : undefined;
          }
          if (!en || en.status !== 'active' || !h || h.dead) { reject('invalid enemy attack'); break; }
          const r = enemyAttack(en as Enemy, h as Hero, rng, `ea-${s.beat.n}-${rolls.length}`);
          rolls.push(r);
          if (r.damage) {
            damageHero(h, r.damage);
            toasts.push({ kind: 'dmg', text: msg('toast.dmg', { n: r.damage, name: h.name }), heroId: h.id });
          }
          break;
        }
        case 'moveScene': {
          const cur = campaign.nodes.find((n) => n.id === s.scene.locationId);
          const to = campaign.nodes.find((n) => n.id === e.target);
          if (!cur || !to) { reject('unknown node'); break; }
          if (to.id === cur.id) break;
          // linked exits always work; any node of the current or next act is allowed as narrated travel; never skip an act
          // going back to an earlier place is fine (the act clock never goes back)
          if (to.act > s.clock.act + 1) { reject('cannot skip an act'); break; }
          s.scene.locationId = to.id;
          s.scene.now = undefined;
          s.scene.present = [...to.npcs].filter((id) => s.npcs[id]?.alive !== false);
          if (!s.scene.visited.includes(to.id)) s.scene.visited.push(to.id);
          if (to.act > s.clock.act) {
            s.clock.act = to.act;
            s.clock.actStartMs = s.clock.playMs;
            s.clock.actBudgetExtraMin = 0;
          }
          toasts.push({ kind: 'move', text: L(to.name, lang) });
          break;
        }
        case 'startCombat': {
          for (const tpl of (e.text ?? '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 6))
            if (s.enemies.filter((x) => x.status === 'active').length < CONFIG.MAX_ENEMIES) s.enemies.push(spawnEnemy(campaign, tpl, lang, s.enemies as Enemy[]));
          if (!s.enemies.some((x) => x.status === 'active')) { reject('combat with no enemies'); break; }
          if (!s.combat.active) {
            s.combat = { active: true, round: 1, side: 'party', acted: [], started: s.clock.playMs };
            s.scene.mood = 'combat';
            toasts.push({ kind: 'combat', text: msg('toast.combatStart') });
          }
          break;
        }
        case 'endCombat': {
          if (!s.combat.active) break;
          s.combat = { active: false, round: 0, side: 'party', acted: [], started: 0 };
          s.enemies = []; // parley/flight: remaining foes leave the field
          if (s.scene.mood === 'combat') s.scene.mood = 'tense';
          toasts.push({ kind: 'combat', text: msg('toast.combatEnd') });
          break;
        }
        case 'questUpdate': {
          const id = e.target || 'main';
          const text = (e.text ?? '').slice(0, 160);
          let q = s.quests.find((x) => x.id === id);
          if (!q) {
            if (!text || s.quests.length >= 6) { reject('bad quest'); break; }
            q = { id, text, done: false };
            s.quests.push(q);
          } else if (text && text !== q.text) {
            // the goal changes at most once per act; it is an aim, not a running commentary
            if (q.setInAct === s.clock.act && e.value !== 1) { reject('quest already rewritten this act'); break; }
            q.text = text;
          }
          q.setInAct = s.clock.act;
          if (e.value === 1) q.done = true;
          toasts.push({ kind: 'quest', text: q.text });
          break;
        }
      }
    }
    // Act may advance on exit flags (fast path when the DM sets one without moving).
    // Moving into a later-act node also advances (handled in moveScene).
  });
  // auto-advance combat end when all enemies gone
  const after = produce(next, (s) => {
    if (s.combat.active && !s.enemies.some((x) => x.status === 'active')) {
      s.combat = { active: false, round: 0, side: 'party', acted: [], started: 0 };
      s.enemies = [];
      if (s.scene.mood === 'combat') s.scene.mood = 'tense';
      toasts.push({ kind: 'combat', text: msg('toast.combatEnd') });
    }
  });
  return { state: after, toasts, rejected, rolls, endingId };
}

/** Models sometimes swap target/text (e.g. moveScene with the hero in target and the node in text). Fix the obvious cases. */
export function normaliseEffect(e: Effect, s: GameState, c: Campaign): Effect {
  const isNode = (x: string | null) => !!x && c.nodes.some((n) => n.id === x || n.name.en.toLowerCase() === x.toLowerCase() || n.name.pl.toLowerCase() === x.toLowerCase());
  const nodeId = (x: string) => c.nodes.find((n) => n.id === x || n.name.en.toLowerCase() === x.toLowerCase() || n.name.pl.toLowerCase() === x.toLowerCase())!.id;
  const isNpc = (x: string | null) => !!x && !!s.npcs[x];
  if (e.type === 'moveScene') {
    if (isNode(e.target)) return { ...e, target: nodeId(e.target!) };
    if (isNode(e.text)) return { ...e, target: nodeId(e.text!) };
  }
  if ((e.type === 'npcDisposition' || e.type === 'npcPatience') && !isNpc(e.target) && isNpc(e.text)) return { ...e, target: e.text };
  if ((e.type === 'addCondition' || e.type === 'removeCondition') && e.text && !e.target) return { ...e, target: e.text };
  if (e.type === 'setFlag' && !e.text && e.target && !s.heroes.some((h) => h.id === e.target)) return { ...e, text: e.target };
  if (e.type === 'revealClue') {
    const text = e.text || e.target;
    // padding: a clue field holding just a hero/npc id carries nothing
    if (text && (s.heroes.some((h) => h.id === text) || s.npcs[text])) return { ...e, text: null, target: null };
    if (text !== e.text) return { ...e, text };
  }
  // a short noun in text with no item object = simple loot ("torch")
  const isPersonName = (x: string) => [...c.npcs.map((n) => n.name), ...s.heroes.map((h) => h.name), ...c.npcs.map((n) => n.id)].some((nm) => nm.toLowerCase().split(' ').includes(x.toLowerCase()) || nm.toLowerCase() === x.toLowerCase());
  if (e.type === 'addItem' && !e.item && e.text && !isPersonName(e.text) && !catalogue(c).some((i) => i.id === e.text) && e.text.length <= 32 && !/[.!?]/.test(e.text) && e.text.split(/\s+/).length <= 4)
    return { ...e, item: { name: e.text.charAt(0).toUpperCase() + e.text.slice(1), text: '', tags: ['loot'], effect: 'none' }, text: null };
  return e;
}

/** Effects whose required payload is missing carry no intent (models sometimes pad the array). */
export function isEmptyEffect(e: Effect): boolean {
  const needValue = ['damage', 'heal', 'gold', 'npcDisposition', 'npcPatience'];
  const needText = ['setFlag', 'revealClue', 'addCondition', 'removeCondition'];
  const needTarget = ['moveScene', 'defeatEnemy', 'npcDisposition', 'npcPatience', 'damage', 'heal', 'gold', 'addItem', 'removeItem'];
  if (needValue.includes(e.type) && (e.value === null || e.value === 0)) return true;
  if (needText.includes(e.type) && !e.text && !e.target) return true;
  if ((e.type === 'addCondition' || e.type === 'removeCondition') && !e.text) return true;
  if (e.type === 'addItem' && e.text && !e.item && /[.!?]/.test(e.text)) return true; // narration pasted into an item field
  if (needTarget.includes(e.type) && !e.target) return true;
  if (e.type === 'addItem' && !e.text && !e.item) return true;
  if (e.type === 'removeItem' && !e.text && !e.item) return true;
  return false;
}

export function shortRest(s: Draft<GameState>) {
  for (const h of s.heroes) {
    if (h.dead) continue;
    if (h.conditions.includes('downed')) {
      h.conditions = h.conditions.filter((c) => c !== 'downed');
      h.hp.cur = 1;
      h.deathMarks = 0;
    }
    h.hp.cur = Math.min(h.hp.max, h.hp.cur + Math.ceil(h.hp.max / 2));
    for (const a of h.abilities) if (a.refresh === 'scene') a.uses = a.max;
  }
  s.lastShortRestAct = s.clock.act;
}

export function abilityMod(hero: Hero, stat?: Stat): number {
  return stat ? Math.max(0, hero.stats[stat]) : 0;
}

export function activeHeroes(s: GameState): Hero[] {
  return s.heroes.filter((h) => h.playerId && !h.dead);
}

export function isAlive(h: Hero) {
  return !h.dead;
}
