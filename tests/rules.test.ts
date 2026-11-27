import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { drownedBell } from '../src/content/campaigns/drowned-bell';
import { applyEffects, d20, damageHero, effectiveAdv, healHero, hpState, newGame, outcomeOf, parseDice, resolveAttack, resolveCheck, rollDice, seededRng, shortRest, spawnEnemy, CONFIG, isEmptyEffect } from '../src/game/rules';
import { EFFECT_TYPES, type Effect } from '../src/dm/schema';
import type { GameState } from '../src/game/types';

const msg = (k: string) => k;
const fresh = (): GameState =>
  produce(newGame(drownedBell, { narrationLang: 'en', tone: 'grim', gore: 'medium', veils: [], model: '', provider: '' }), (d) => {
    d.phase = 'play';
    for (const h of d.heroes.slice(0, 4)) h.playerId = 'p-' + h.id;
  });
const fx = (type: Effect['type'], o: Partial<Effect> = {}): Effect => ({ type, target: null, value: null, text: null, item: null, ...o });
const fixedRng = (...faces: number[]) => { let i = 0; return () => faces[i++ % faces.length]; };

describe('dice', () => {
  it('parses dice expressions', () => {
    expect(parseDice('2d6+2')).toEqual({ n: 2, sides: 6, bonus: 2 });
    expect(parseDice('d20')).toEqual({ n: 1, sides: 20, bonus: 0 });
    expect(parseDice('3')).toEqual({ n: 0, sides: 1, bonus: 3 });
  });
  it('rolls within bounds and doubles dice on crit', () => {
    const rng = seededRng(7);
    for (let i = 0; i < 200; i++) {
      const r = rollDice('2d6+1', rng);
      expect(r.total).toBeGreaterThanOrEqual(3);
      expect(r.total).toBeLessThanOrEqual(13);
    }
    expect(rollDice('1d8', rng, true).faces).toHaveLength(2);
  });
  it('advantage keeps best, disadvantage keeps worst', () => {
    expect(d20('adv', fixedRng(4, 17)).kept).toBe(17);
    expect(d20('dis', fixedRng(4, 17)).kept).toBe(4);
  });
});

describe('checks', () => {
  it('has three tiers plus crit and fumble', () => {
    expect(outcomeOf(20, 5, 19)).toBe('crit');
    expect(outcomeOf(1, 25, 10)).toBe('fumble');
    expect(outcomeOf(12, 15, 13)).toBe('success');
    expect(outcomeOf(10, 11, 13)).toBe('cost');
    expect(outcomeOf(8, 10, 13)).toBe('fail');
  });
  it('adds stat modifier and proficiency', () => {
    const s = fresh();
    const mira = s.heroes.find((h) => h.id === 'mira')!; // dex +4, stealth proficient
    const r = resolveCheck(mira, { id: 'x', skill: 'stealth', dc: 13, adv: 'none', reason: '', hidden: false }, fixedRng(10));
    expect(r.mod).toBe(6);
    expect(r.total).toBe(16);
    expect(r.outcome).toBe('success');
  });
  it('conditions impose disadvantage; adv and dis cancel', () => {
    const s = fresh();
    const h = { ...s.heroes[0], conditions: ['poisoned' as const] };
    expect(effectiveAdv(h, 'none', 'check')).toBe('dis');
    expect(effectiveAdv(h, 'adv', 'check')).toBe('none');
    expect(effectiveAdv({ ...h, conditions: ['prone'] }, 'none', 'attack')).toBe('dis');
  });
});

describe('combat', () => {
  it('attack hits on total ≥ AC, crits double dice', () => {
    const s = fresh();
    const brann = s.heroes[0];
    const e = spawnEnemy(drownedBell, 'drowned', 'en', []);
    const hit = resolveAttack(brann, e, brann.inventory.find((i) => i.weapon), 'none', fixedRng(10, 5), 'a');
    expect(hit.outcome).toBe('success');
    expect(hit.damage).toBe(5 + 3);
    const crit = resolveAttack(brann, e, brann.inventory.find((i) => i.weapon), 'none', fixedRng(20, 5, 5), 'b');
    expect(crit.outcome).toBe('crit');
    expect(crit.damage).toBe(10 + 3);
    const miss = resolveAttack(brann, e, undefined, 'none', fixedRng(1), 'c');
    expect(miss.damage).toBe(0);
  });
  it('enemy hp shown as states', () => {
    expect(hpState({ hp: { cur: 10, max: 10 } })).toBe('unhurt');
    expect(hpState({ hp: { cur: 7, max: 10 } })).toBe('wounded');
    expect(hpState({ hp: { cur: 4, max: 10 } })).toBe('bloodied');
    expect(hpState({ hp: { cur: 1, max: 10 } })).toBe('neardeath');
  });
  it('0 HP → downed, damage while downed adds death marks, 3 marks = dead, heal lifts', () => {
    const s = produce(fresh(), (d) => {
      const h = d.heroes[0];
      damageHero(h, 999);
      expect(h.conditions).toContain('downed');
      damageHero(h, 1);
      damageHero(h, 1);
      expect(h.deathMarks).toBe(2);
      healHero(h, 5);
      expect(h.conditions).not.toContain('downed');
      expect(h.hp.cur).toBe(5);
      damageHero(h, 999);
      damageHero(h, 1); damageHero(h, 1); damageHero(h, 1);
      expect(h.dead).toBe(true);
    });
    expect(s.heroes[0].dead).toBe(true);
  });
  it('short rest heals half and refreshes scene abilities', () => {
    const s = produce(fresh(), (d) => {
      d.heroes[0].hp.cur = 1;
      d.heroes[0].abilities[0].uses = 0;
      shortRest(d);
    });
    expect(s.heroes[0].hp.cur).toBe(1 + Math.ceil(s.heroes[0].hp.max / 2));
    expect(s.heroes[0].abilities[0].uses).toBe(s.heroes[0].abilities[0].max);
  });
});

describe('effects (every type)', () => {
  const run = (s: GameState, ...e: Effect[]) => applyEffects(s, drownedBell, e, seededRng(3), msg);

  it('covers every effect type in the vocabulary', () => {
    const covered = new Set<string>();
    const s0 = fresh();
    const cases: [Effect, (r: ReturnType<typeof run>) => void][] = [
      [fx('damage', { target: 'brann', value: 5 }), (r) => expect(r.state.heroes[0].hp.cur).toBe(r.state.heroes[0].hp.max - 5)],
      [fx('heal', { target: 'brann', value: 3 }), (r) => expect(r.rejected).toHaveLength(0)],
      [fx('addItem', { target: 'brann', text: 'draught' }), (r) => expect(r.state.heroes[0].inventory.find((i) => i.id === 'draught')!.qty).toBe(2)],
      [fx('removeItem', { target: 'brann', text: 'rope' }), (r) => expect(r.state.heroes[0].inventory.some((i) => i.id === 'rope')).toBe(false)],
      [fx('gold', { target: 'brann', value: 5 }), (r) => expect(r.state.heroes[0].gold).toBe(s0.heroes[0].gold + 5)],
      [fx('addCondition', { target: 'brann', text: 'poisoned' }), (r) => expect(r.state.heroes[0].conditions).toContain('poisoned')],
      [fx('removeCondition', { target: 'brann', text: 'poisoned' }), (r) => expect(r.rejected).toHaveLength(0)],
      [fx('setFlag', { text: 'heardTheCall', value: 1 }), (r) => expect(r.state.flags.heardTheCall).toBe(true)],
      [fx('revealClue', { text: 'db-c-weed' }), (r) => expect(r.state.clues).toContain('db-c-weed')],
      [fx('npcDisposition', { target: 'odo', value: -1 }), (r) => expect(r.state.npcs.odo.disposition).toBe(-1)],
      [fx('npcPatience', { target: 'odo', value: -1 }), (r) => expect(r.state.npcs.odo.patience).toBe(1)],
      [fx('spawnEnemy', { text: 'drowned', value: 2 }), (r) => expect(r.state.enemies).toHaveLength(2)],
      [fx('startCombat', { text: 'drowned' }), (r) => expect(r.state.combat.active).toBe(true)],
      [fx('moveScene', { target: 'square' }), (r) => expect(r.state.scene.locationId).toBe('square')],
      [fx('questUpdate', { target: 'main', text: 'New goal' }), (r) => expect(r.state.quests[0].text).toBe('New goal')],
    ];
    for (const [e, check] of cases) {
      check(run(s0, e));
      covered.add(e.type);
    }
    // combat-dependent ones
    const inCombat = run(s0, fx('startCombat', { text: 'drowned,drowned' })).state;
    const ea = run(inCombat, fx('enemyAttack', { target: 'drowned-1', text: 'brann' }));
    expect(ea.rolls).toHaveLength(1);
    covered.add('enemyAttack');
    const de = run(inCombat, fx('defeatEnemy', { target: 'drowned-1', text: 'fled' }));
    expect(de.state.enemies.find((e) => e.id === 'drowned-1')?.status).toBe('fled');
    covered.add('defeatEnemy');
    const ec = run(inCombat, fx('endCombat'));
    expect(ec.state.combat.active).toBe(false);
    covered.add('endCombat');
    expect([...covered].sort()).toEqual([...EFFECT_TYPES].sort());
  });

  it('rejects illegal effects', () => {
    const s = fresh();
    expect(run(s, fx('removeItem', { target: 'brann', text: 'potion of giant strength' })).rejected).toHaveLength(1);
    expect(run(s, fx('gold', { target: 'brann', value: 1000 })).rejected).toHaveLength(1);
    expect(run(s, fx('gold', { target: 'brann', value: -100 })).rejected).toHaveLength(1);
    expect(run(s, fx('moveScene', { target: 'bellchamber' })).rejected).toHaveLength(1); // not linked, skips acts
    expect(run(s, fx('revealClue', { text: 'made-up' })).rejected).toHaveLength(1);
    expect(run(s, fx('addCondition', { target: 'brann', text: 'downed' })).rejected).toHaveLength(1);
    expect(run(s, fx('npcDisposition', { target: 'brann', value: 1 })).rejected).toHaveLength(1);
  });

  it('clamps damage to 2× tier max', () => {
    const s = fresh();
    const r = run(s, fx('damage', { target: 'brann', value: 500 }));
    expect(s.heroes[0].hp.max - r.state.heroes[0].hp.cur).toBe(Math.min(CONFIG.HAZARD_MAX_DAMAGE, s.heroes[0].hp.max));
  });

  it('ignores empty padding effects', () => {
    expect(isEmptyEffect(fx('npcDisposition', { target: 'mira' }))).toBe(true);
    expect(isEmptyEffect(fx('removeItem', { target: 'brann' }))).toBe(true);
    expect(run(fresh(), fx('setFlag')).rejected).toHaveLength(0);
  });

  it('moving into a later-act node advances the act', () => {
    let s = fresh();
    s = run(s, fx('moveScene', { target: 'square' })).state;
    s = run(s, fx('moveScene', { target: 'cliffpath' })).state;
    expect(s.clock.act).toBe(2);
  });

  it('ending flag only counts from act 3', () => {
    const s = fresh();
    expect(run(s, fx('setFlag', { text: 'ending:silenced', value: 1 })).endingId).toBeUndefined();
    const late = produce(s, (d) => { d.clock.act = 4; });
    expect(run(late, fx('setFlag', { text: 'ending:silenced', value: 1 })).endingId).toBe('silenced');
  });
});

import { tidyNarration, dropRepeatedQuotes, dropRepeatedSentences, isRepeatLine } from '../src/dm/tidy';
describe('narration guard', () => {
  it('keeps the sane start of a drifting reply and drops word salad and refusals', () => {
    const drift = 'Brann krzyczy, że żyje. Wdowa Marsh zrywa się i już wyciąga nóż do patroszenia, a Odo krzyczy, by tego nie robić. Razem z nią podważacie wieko — w środku leży Tobin, blady jak rybi brzuch, z wodorostami we włosach, pełen świeżych wodorostów, choć go owinięto. Mokre oczy otwierają się i patrzą wprost na was. Zawsze przed powinnością grzebania czytamy pouczenie o spoczynku w ziemi — spoczynek, według ksiąg, trwa niepodzielnie i jest nie do przerwania. Nie mogę pomóc w uchyleniu trumny ani przerwać spoczynku zmarłego. Posłuchajcie gróbowego Cillę za wiosną, kiedy odlatujemy do Southfield.';
    const out = tidyNarration(drift);
    expect(out).toMatch(/patrzą wprost na was\./);
    expect(out).not.toMatch(/Nie mogę/);
    expect(tidyNarration(drift, 70).endsWith('patrzą wprost na was.')).toBe(true);
  });
  it('drops a quote in narration that repeats an NPC line', () => {
    const n = 'Osk pyta ojca Odo o dzwon, a ksiądz blednie i szepcze: „Nie teraz, dziecko”. Lisbet milknie.';
    expect(dropRepeatedQuotes(n, ['Nie teraz, dziecko. To nie miejsce na takie pytania.'])).toBe('Osk pyta ojca Odo o dzwon, a ksiądz blednie i szepcze. Lisbet milknie.');
    expect(dropRepeatedQuotes(n, ['Coś zupełnie innego.'])).toBe(n);
  });
  it('drops dialogue and sentences the players already read', () => {
    const said = ['Ona jest głodna. Dzwon to jej usta. Pod cyplem.'];
    const n = 'Tobin odwraca ku niemu bladą twarz. – Ona jest głodna – mówi. – Dzwon to jej usta. – Pod cyplem. W dole morze uderza o skały.';
    expect(dropRepeatedSentences(n, said)).toBe('Tobin odwraca ku niemu bladą twarz. W dole morze uderza o skały.');
    expect(dropRepeatedSentences('Brann nasłuchuje przy klifie. Z dołu dobiega dzwon.', ['Brann nasłuchuje przy klifie.'])).toBe('Z dołu dobiega dzwon.');
    expect(dropRepeatedSentences('Brann nasłuchuje przy klifie.', ['Brann nasłuchuje przy klifie.'])).toBe('Brann nasłuchuje przy klifie.'); // never empties the beat
    expect(isRepeatLine('Ona jest głodna. Dzwon to jej usta.', said)).toBe(true);
    expect(isRepeatLine('Ona jest głodna. Idę do Nell.', said)).toBe(false);
  });
  it('leaves short narration and NPC first-person speech alone', () => {
    expect(tidyNarration('Fale biją o klif. Odo milknie.')).toBe('Fale biją o klif. Odo milknie.');
    expect(tidyNarration('Ja tego nie otworzę, dziecko.', 30, true)).toBe('Ja tego nie otworzę, dziecko.');
  });
});
