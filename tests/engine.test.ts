import { describe, expect, it } from 'vitest';
import { drownedBell } from '../src/content/campaigns/drowned-bell';
import { HostEngine, LoopbackTransport, fallbackTurn, weave, type DmFn, type SaveFile } from '../src/host/engine';
import { parseDmTurn } from '../src/dm/schema';
import { buildUserMessage, estimateTokens, buildSystemPrompt } from '../src/dm/prompt';
import { seededRng } from '../src/game/rules';
import type { DmTurn, Effect } from '../src/dm/schema';
import type { GameState } from '../src/game/types';
import type { HostMsg } from '../src/net/protocol';
import { applyPatches, enablePatches } from 'immer';

enablePatches();
const settings = { narrationLang: 'en' as const, tone: 'grim' as const, gore: 'medium' as const, veils: [], model: '', provider: '' };
const fx = (type: Effect['type'], o: Partial<Effect> = {}): Effect => ({ type, target: null, value: null, text: null, item: null, ...o });

/** A scripted DM that emits a pseudo-random but plausible mix of effects and rolls. */
function scriptedDm(seed = 1): DmFn {
  const rng = seededRng(seed);
  let n = 0;
  return async ({ user }) => {
    n++;
    const t: DmTurn = fallbackTurn(`Beat ${n}. The fog thickens and something moves below the cliff.`);
    const combat = user.includes('ENEMY PHASE REQUIRED');
    const enemyIds = [...user.matchAll(/ENEMY PHASE REQUIRED this beat: emit exactly one enemyAttack for each of \[([^\]]*)\]/g)].flatMap((m) => m[1].split(', ').filter(Boolean));
    if (combat) for (const id of enemyIds) t.effects.push(fx('enemyAttack', { target: id, text: ['brann', 'mira', 'osk'][rng(3) - 1] }));
    const roll = rng(6);
    if (!user.includes('[ROLL RESULTS]') && roll === 1) t.rolls.push({ heroId: 'mira', skill: 'stealth', dc: 13, reason: 'Sneak', hidden: false, group: false, adv: 'none' });
    if (roll === 2 && !combat) t.effects.push(fx('startCombat', { text: 'drowned,drowned' }));
    if (roll === 3) t.effects.push(fx('npcPatience', { target: 'odo', value: -1 }), fx('gold', { target: 'brann', value: 2 }));
    if (roll === 4) t.effects.push(fx('damage', { target: 'mira', value: 4 }), fx('revealClue', { text: 'db-c-weed' }));
    if (roll === 5) t.effects.push(fx('heal', { target: 'mira', value: 3 }), fx('moveScene', { target: 'square' }));
    if (roll === 6) t.effects.push(fx('addItem', { target: 'osk', item: { name: 'Odd Shell', text: 'It hums.', tags: ['quest'], effect: 'none' } }), fx('removeItem', { target: 'brann', text: 'nonexistent' }));
    t.memory.push({ fact: `Fact ${n}: the party did a thing worth noting at beat ${n}.`, importance: ((n % 3) + 1) as 1 | 2 | 3, npcId: n % 4 === 0 ? 'odo' : null });
    t.suggestions = [{ heroId: 'brann', options: ['Push on', 'Wait'] }];
    return { ok: true, turn: t, raw: '', totalMs: 1, attempts: 1, cost: 0.0003 };
  };
}

function setup(seed = 1, resume?: SaveFile) {
  const saves: SaveFile[] = [];
  const engine = new HostEngine({
    campaign: drownedBell,
    settings,
    dm: scriptedDm(seed),
    text: async () => ({ text: '{"epilogue":"done","fates":{}}', cost: 0 }),
    msg: (k) => k,
    persist: (s) => { saves.push(structuredClone(s)); },
    rng: seededRng(seed),
    hostPlayerId: 'host',
    resume,
    timing: { BEAT_WINDOW_MS: 5, COMBAT_WINDOW_MS: 5, ALL_IN_DEBOUNCE_MS: 1, ROLL_TIMEOUT_MS: 5 },
  });
  const loop = new LoopbackTransport();
  engine.attach(loop);
  const clients: Record<string, { state?: GameState; send: (m: Parameters<ReturnType<LoopbackTransport['connect']>>[0]) => void; inbox: HostMsg[] }> = {};
  for (const [pid, hero] of [['host', 'brann'], ['p2', 'mira'], ['p3', 'osk']] as const) {
    const c: (typeof clients)[string] = { send: () => {}, inbox: [] };
    c.send = loop.connect(pid, (m) => {
      c.inbox.push(m);
      if (m.t === 'snapshot') c.state = m.state;
      if (m.t === 'patch' && c.state) {
        if (m.seq !== c.state.seq + 1 && m.patches.length !== 2) return; // gap → would ask snapshot
        c.state = applyPatches(c.state, m.patches);
      }
      if (m.t === 'rollReq') c.send({ t: 'roll', v: 1, rollId: m.roll.id });
    });
    c.send({ t: 'hello', v: 1, playerId: pid, name: pid, app: '0.1.0' });
    clients[pid] = c;
    void hero;
  }
  return { engine, clients, saves };
}
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

function assertValid(s: GameState) {
  for (const h of s.heroes) {
    expect(h.hp.cur).toBeGreaterThanOrEqual(0);
    expect(h.hp.cur).toBeLessThanOrEqual(h.hp.max);
    expect(h.deathMarks).toBeLessThanOrEqual(3);
    expect(h.inventory.length).toBeLessThanOrEqual(10);
    for (const i of h.inventory) expect(i.qty).toBeGreaterThan(0);
    for (const a of h.abilities) expect(a.uses).toBeGreaterThanOrEqual(0);
    expect(h.gold).toBeGreaterThanOrEqual(0);
  }
  for (const n of Object.values(s.npcs)) {
    expect(n.disposition).toBeGreaterThanOrEqual(-3);
    expect(n.disposition).toBeLessThanOrEqual(3);
    expect(n.patience).toBeGreaterThanOrEqual(0);
  }
  for (const e of s.enemies) expect(e.hp.cur).toBeGreaterThanOrEqual(0);
  expect(drownedBell.nodes.some((n) => n.id === s.scene.locationId)).toBe(true);
}

describe('host engine (headless)', () => {
  it('lobby: hello, claim, begin', async () => {
    const { engine, clients } = setup();
    await tick();
    clients.host.send({ t: 'claim', v: 1, heroId: 'brann' });
    clients.p2.send({ t: 'claim', v: 1, heroId: 'mira' });
    clients.p3.send({ t: 'claim', v: 1, heroId: 'mira' }); // taken → ignored
    await tick();
    expect(engine.state.heroes.find((h) => h.id === 'mira')!.playerId).toBe('p2');
    clients.p3.send({ t: 'claim', v: 1, heroId: 'osk' });
    await tick();
    expect(engine.canBegin().ok).toBe(true);
    await engine.begin();
    await tick();
    expect(engine.state.phase).toBe('play');
    expect(clients.p2.state?.phase).toBe('play');
    // public state never carries secrets
    expect(clients.p2.state?.heroes.some((h) => h.secrets)).toBe(false);
    engine.dispose();
  });

  it('a scripted 30-beat game stays valid and clients mirror the host', async () => {
    const { engine, clients } = setup(42);
    await tick();
    for (const [pid, h] of [['host', 'brann'], ['p2', 'mira'], ['p3', 'osk']]) clients[pid].send({ t: 'claim', v: 1, heroId: h });
    await tick();
    await engine.begin();
    for (let b = 0; b < 30; b++) {
      const s = engine.state;
      if (s.phase !== 'play') break;
      const enemy = s.enemies.find((e) => e.status === 'active');
      for (const [pid, hid] of [['host', 'brann'], ['p2', 'mira'], ['p3', 'osk']] as const) {
        const h = s.heroes.find((x) => x.id === hid)!;
        if (h.dead) continue;
        if (s.combat.active && enemy) clients[pid].send({ t: 'intent', v: 1, kind: b % 3 === 0 ? 'ability' : 'attack', text: '', targetId: enemy.id, abilityId: h.abilities[0].id });
        else clients[pid].send({ t: 'intent', v: 1, kind: 'do', text: `I look around (${b})` });
      }
      await tick(5);
      for (let w = 0; w < 50 && (engine.state.beat.status !== 'collecting' || engine.state.beat.intents.length); w++) await tick(10);
      engine.advanceClock(60_000);
      assertValid(engine.state);
    }
    expect(engine.state.beat.n).toBeGreaterThanOrEqual(25);
    await tick(50);
    expect(clients.p3.state?.seq).toBe(engine.state.seq);
    expect(clients.p3.state?.heroes.map((h) => h.hp.cur)).toEqual(engine.state.heroes.map((h) => h.hp.cur));
    engine.dispose();
  }, 30_000);

  it('pacing director moves the story when an act runs far over budget', async () => {
    const { engine, clients } = setup(9);
    await tick();
    clients.host.send({ t: 'claim', v: 1, heroId: 'brann' });
    await tick();
    await engine.begin();
    expect(engine.state.clock.act).toBe(1);
    engine.advanceClock(30 * 60_000); // act I budget is 15 min
    clients.host.send({ t: 'intent', v: 1, kind: 'do', text: 'I keep staring at the coffin.' });
    for (let w = 0; w < 100 && engine.state.beat.n < 2; w++) await tick(10);
    await tick(50);
    expect(engine.state.clock.act).toBe(2);
    expect(engine.state.feed.some((f) => f.kind === 'system')).toBe(true);
    engine.dispose();
  });

  it('a failed DM call shows an error line and keeps the moves', async () => {
    const engine = new HostEngine({
      campaign: drownedBell,
      settings,
      dm: async () => ({ ok: false, raw: '', error: 'HTTP 400: Reasoning is mandatory', totalMs: 1, attempts: 2, cost: 0 }),
      text: async () => ({ text: '', cost: 0 }),
      msg: (k) => k,
      rng: seededRng(3),
      hostPlayerId: 'host',
      timing: { BEAT_WINDOW_MS: 5, COMBAT_WINDOW_MS: 5, ALL_IN_DEBOUNCE_MS: 1, ROLL_TIMEOUT_MS: 5 },
    });
    const loop = new LoopbackTransport();
    engine.attach(loop);
    const send = loop.connect('host', () => {});
    send({ t: 'hello', v: 1, playerId: 'host', name: 'H', app: '0.1.0' });
    await tick();
    send({ t: 'claim', v: 1, heroId: 'brann' });
    await tick();
    await engine.begin();
    send({ t: 'intent', v: 1, kind: 'do', text: 'I open the coffin.' });
    for (let w = 0; w < 50 && engine.state.dmStatus !== 'error'; w++) await tick(10);
    await tick(20);
    expect(engine.state.feed.at(-1)?.kind).toBe('system');
    expect(engine.state.feed.some((f) => f.kind === 'beat' && f.narration === 'dm.fallback')).toBe(false);
    expect(engine.state.beat.status).toBe('collecting');
    expect(engine.state.beat.intents.map((i) => i.text)).toEqual(['I open the coffin.']);
    engine.dispose();
  });

  it('prompt stays under 8k tokens at beat 150 (synthetic)', () => {
    const { engine } = setup();
    engine.mutate((d) => {
      d.phase = 'play';
      for (const h of d.heroes) h.playerId = 'p-' + h.id; // all 8 heroes
      for (let i = 0; i < 150; i++) {
        d.chronicle.memory.push({ fact: `At beat ${i} the heroes argued with someone about the bell and the tide and a lost boot.`, importance: ((i % 3) + 1) as 1 | 2 | 3, beat: i });
        d.chronicle.recent.push({ inputs: 'Brann (Brute) [brann]: SAY “Something long enough to be realistic for a player message here.” · Mira (Sneak) [mira]: DO “I sneak”', narration: 'A typical narration of about sixty words. '.repeat(6) });
      }
      d.chronicle.recent = d.chronicle.recent.slice(-10);
      d.chronicle.memory = d.chronicle.memory.slice(-80);
      d.chronicle.actSummaries = ['Two or three sentences summarising act one in decent detail with names.', 'Act two summary of similar length with names and places.'];
    });
    const tokens = estimateTokens(buildSystemPrompt(drownedBell, settings, 8) + buildUserMessage(drownedBell, engine.state, { inputs: [] }));
    expect(tokens).toBeLessThan(8000);
    engine.dispose();
  });

  it('a save taken mid-combat reloads to an identical state', async () => {
    const { engine, clients, saves } = setup(5);
    await tick();
    clients.host.send({ t: 'claim', v: 1, heroId: 'brann' });
    await tick();
    await engine.begin();
    engine.mutate((d) => {
      d.enemies = [];
      d.combat = { active: true, round: 2, side: 'party', acted: ['brann'], started: 1000 };
    });
    await engine.save();
    const save = JSON.parse(JSON.stringify(saves.at(-1)!)) as SaveFile;
    engine.dispose();
    const { engine: e2 } = setup(5, save);
    const strip = (s: GameState) => ({ ...s, seq: 0, players: s.players.map((p) => ({ ...p, conn: 'x' })), feed: s.feed.filter((f) => f.kind !== 'previously') });
    expect(strip(e2.state)).toEqual(strip(save.state));
    expect(e2.state.combat.round).toBe(2);
    e2.dispose();
  });
});

describe('story parts', () => {
  it('keeps the reading order of narration and NPC lines', () => {
    const raw = { story: [{ speaker: 'DM', text: 'Brann wali w wieko.', mood: 'calm' }, { speaker: 'odo', text: 'Nie otwierajcie!', mood: 'afraid' }, { speaker: 'DM', text: 'Wdowa chwyta łopatę.', mood: 'calm' }, { speaker: 'widow', text: 'Otwieraj, chłopie.', mood: 'annoyed' }], rolls: [], effects: [], private_notes: [], suggestions: [], memory: [], pacing: { beatDone: true, nextHook: null }, scene: { mood: 'tense', threat: 1, at: '', now: '' } };
    const p = parseDmTurn(raw);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.turn.narration).toBe('Brann wali w wieko.\n\nWdowa chwyta łopatę.');
    const parts = weave(p.turn.narration.split(/\n{2,}/), p.turn.npc_lines);
    expect(parts.map((x) => (x.kind === 'n' ? 'n' : x.kind === 'npc' ? x.npcId : 'r'))).toEqual(['n', 'odo', 'n', 'widow']);
  });
  it('puts old-style lines after the narration', () => {
    const t = fallbackTurn('Fale biją o klif.');
    t.npc_lines = [{ npcId: 'odo', line: 'Dziecko.', mood: 'calm', at: -1 }];
    expect(weave(['Fale biją o klif.'], t.npc_lines).map((x) => x.kind)).toEqual(['n', 'npc']);
  });
});
