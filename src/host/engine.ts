// Host-authoritative engine: owns GameState, runs the beat loop, talks to the DM, broadcasts patches.
// Runs in the browser (host device) and headless in Node (eval / bot table).
import { enablePatches, produceWithPatches, type Draft } from 'immer';
import type { Campaign } from '../content/types';
import { buildSystemPrompt, buildUserMessage, describeIntent } from '../dm/prompt';
import type { CallResult, StreamPart } from '../dm/openrouter';
import { isDmSpeaker, type DmTurn, type Effect } from '../dm/schema';
import { nextActOpen, pacing } from '../game/pacing';
import { localizeCampaign } from '../content/localize';
import { makeScrubber } from '../dm/scrub';
import { tidyNarration, dropRepeatedQuotes, dropRepeatedSentences, isRepeatLine, sentences } from '../dm/tidy';
import { L, applyEffects, bestWeapon, cryptoRng, damageEnemy, healHero, moraleBreaks, newGame, resolveAttack, resolveCheck, rollDice, shortRest, deathSave, CONFIG, type Rng, type Toast } from '../game/rules';
import type { FeedEntry, GameState, Hero, Intent, PendingRoll, RollResult, Settings, Skill, StoryPart } from '../game/types';
import { APP_VERSION, type ClientMsg, type HostMsg, type HostTransport, type PrivateData } from '../net/protocol';

enablePatches();

/** Pacing enforcement (minutes of play time). Brief: act budgets 15/40/40/25, finale by 110, done by ~2 h. */
export const PACING = {
  /** Over the act budget by this much: the prompt orders the DM to fast-forward. */
  ORDER_AFTER_MIN: 5,
  /** Still over by this much after the order: the engine moves the scene itself. */
  FORCE_AFTER_MIN: 10,
  /** Past the finale mark, push one act per beat until act IV. */
  FINALE_FORCE_AT_MIN: 115,
  /** In act IV, order a resolution from here… */
  END_ORDER_AT_MIN: 125,
  /** …and end the tale from here if the DM still hasn't. */
  FORCE_END_AT_MIN: 135,
};

export const TIMING = {
  /** Beat closes this long after the first intent if not everyone has acted (brief: 10 s). */
  BEAT_WINDOW_MS: 10_000,
  /** Combat party phase soft timer (brief: 45 s), then absent heroes "hesitate". */
  COMBAT_WINDOW_MS: 45_000,
  /** Short debounce once everyone has acted, so a quick second message can still join. */
  ALL_IN_DEBOUNCE_MS: 700,
  /** Players read the setup first, then tap their die; after this long the host rolls for them. */
  ROLL_TIMEOUT_MS: 120_000,
  /** Narration stream broadcast throttle. */
  STREAM_THROTTLE_MS: 90,
  /** Clock broadcast cadence (clients interpolate between). */
  CLOCK_BROADCAST_MS: 15_000,
};

export type DmFn = (o: { system: string; user: string; onStory?: (parts: StreamPart[]) => void }) => Promise<CallResult & { cost: number; attempts: number }>;
export type TextFn = (o: { system: string; user: string; json?: boolean; maxTokens?: number }) => Promise<{ text: string; cost: number }>;
export type Msg = (key: string, p?: Record<string, string | number>) => string;

export type SaveFile = {
  saveVersion: 1;
  id: string;
  campaignId: string;
  savedAt: number;
  act: number;
  party: { heroId: string; name: string; portrait: string; playerName?: string; playerId?: string }[];
  state: GameState;
  priv: Record<string, PrivateData>;
  recap?: string;
};

type Opts = {
  campaign: Campaign;
  settings: Settings;
  dm: DmFn;
  text: TextFn;
  msg: Msg;
  persist?: (save: SaveFile) => Promise<void> | void;
  rng?: Rng;
  hostPlayerId: string;
  log?: (...a: unknown[]) => void;
  resume?: SaveFile;
  timing?: Partial<typeof TIMING>;
};

let uid = 0;
const nid = (p: string) => `${p}${Date.now().toString(36)}${(++uid).toString(36)}`;

export class HostEngine {
  state: GameState;
  campaign: Campaign;
  priv: Record<string, PrivateData> = {};
  saveId: string;
  private transports: HostTransport[] = [];
  private peerPlayer = new Map<string, { t: HostTransport; playerId: string }>();
  private beatTimer?: ReturnType<typeof setTimeout>;
  private clockTimer?: ReturnType<typeof setInterval>;
  private rollWaiters = new Map<string, () => void>();
  private rollTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private queued: Intent[] = [];
  private beforeBeat?: GameState;
  private lastInputs: Intent[] = [];
  private xcardPending = false;
  private forceFF = false;
  private lastClockBroadcast = 0;
  private running = false;
  readonly rejectedLog: { beat: number; effect: Effect; reason: string }[] = [];
  readonly timing: typeof TIMING;
  listeners = new Set<(s: GameState) => void>();

  constructor(private o: Opts) {
    // o.campaign is the base (English) campaign; names follow the table's narration language
    const lang = o.resume?.state.settings.narrationLang ?? o.settings.narrationLang;
    this.campaign = localizeCampaign(o.campaign, lang);
    this.timing = { ...TIMING, ...o.timing };
    if (o.resume) {
      this.state = structuredClone(o.resume.state);
      this.priv = structuredClone(o.resume.priv);
      this.saveId = o.resume.id;
      // fresh room: everyone starts disconnected until they say hello
      this.mutate((s) => {
        for (const p of s.players) p.conn = p.isHost ? 'local' : 'lost';
        s.paused = false;
        s.beat.status = 'collecting';
        s.beat.intents = [];
        s.pendingRolls = [];
        if (o.resume!.recap) s.feed.push({ kind: 'previously', id: nid('f'), text: o.resume!.recap, ts: Date.now() });
      });
    } else {
      const s = newGame(this.campaign, o.settings);
      for (const h of s.heroes) {
        this.priv[h.id] = { secret: h.secrets, notes: [] };
        delete h.secrets;
      }
      this.state = s;
      this.saveId = nid('save-');
    }
    this.clockTimer = setInterval(() => this.tick(), 1000);
  }

  // ───────── transport ─────────
  attach(t: HostTransport) {
    this.transports.push(t);
    t.onMessage((peer, m) => this.onMessage(t, peer, m));
    t.onPeerLeave((peer) => {
      const pp = this.peerPlayer.get(peer);
      this.peerPlayer.delete(peer);
      if (pp && ![...this.peerPlayer.values()].some((x) => x.playerId === pp.playerId))
        this.mutate((s) => {
          const p = s.players.find((x) => x.playerId === pp.playerId);
          if (p && !p.isHost) p.conn = 'lost';
        });
    });
  }

  dispose() {
    clearInterval(this.clockTimer);
    clearTimeout(this.beatTimer);
    for (const t of this.rollTimers.values()) clearTimeout(t);
  }

  private broadcast(m: HostMsg) {
    for (const t of this.transports) t.broadcast(m);
  }
  private sendToPlayer(playerId: string, m: HostMsg) {
    for (const [peer, pp] of this.peerPlayer) if (pp.playerId === playerId) pp.t.send(peer, m);
  }
  private sendToHero(heroId: string, m: HostMsg) {
    const h = this.state.heroes.find((x) => x.id === heroId);
    if (h?.playerId) this.sendToPlayer(h.playerId, m);
  }

  /** Every state change goes through here: immutable update, seq bump, patch broadcast. */
  mutate(recipe: (d: Draft<GameState>) => void, quiet = false) {
    // quiet updates (clock ticks) don't bump seq; the next loud update carries them in its patch
    const [next, patches] = produceWithPatches(this.state, (d) => {
      recipe(d);
      if (!quiet) d.seq += 1;
    });
    this.state = next;
    if (!quiet && patches.length) this.broadcast({ t: 'patch', v: 1, seq: next.seq, patches });
    for (const l of this.listeners) l(next);
  }

  snapshotFor(playerId: string): HostMsg {
    const p = this.state.players.find((x) => x.playerId === playerId);
    const heroId = p?.heroId;
    return { t: 'snapshot', v: 1, seq: this.state.seq, state: this.state, you: { playerId, heroId, isHost: !!p?.isHost }, priv: heroId ? this.priv[heroId] ?? { notes: [] } : { notes: [] } };
  }

  // ───────── messages ─────────
  onMessage(t: HostTransport, peer: string, m: ClientMsg) {
    if (!m || typeof m !== 'object' || m.v !== 1) return;
    if (m.t === 'hello') return this.onHello(t, peer, m);
    const pp = this.peerPlayer.get(peer);
    if (!pp) return;
    const player = this.state.players.find((x) => x.playerId === pp.playerId);
    if (!player) return;
    switch (m.t) {
      case 'needSnapshot':
        t.send(peer, this.snapshotFor(player.playerId));
        break;
      case 'ping':
        t.send(peer, { t: 'pong', v: 1, at: m.at });
        break;
      case 'claim':
        this.claim(player.playerId, m.heroId);
        break;
      case 'ready':
        this.mutate((s) => {
          const p = s.players.find((x) => x.playerId === player.playerId);
          if (p) p.ready = m.ready;
        });
        break;
      case 'intent':
        if (player.heroId) this.submitIntent(player.heroId, m);
        break;
      case 'roll':
        this.playerRolls(player.heroId, m.rollId);
        break;
      case 'xcard':
        this.xcardPending = true;
        for (const p of this.state.players.filter((x) => x.isHost)) this.sendToPlayer(p.playerId, { t: 'toast', v: 1, text: this.o.msg('gm.xcardReceived'), tone: 'warn' });
        break;
    }
  }

  private onHello(t: HostTransport, peer: string, m: Extract<ClientMsg, { t: 'hello' }>) {
    const playerId = String(m.playerId).slice(0, 64);
    const name = String(m.name || 'Player').slice(0, 24);
    this.peerPlayer.set(peer, { t, playerId });
    const isHost = playerId === this.o.hostPlayerId;
    this.mutate((s) => {
      let p = s.players.find((x) => x.playerId === playerId);
      if (!p) {
        p = { playerId, name, ready: false, conn: isHost ? 'local' : 'direct', isHost, spectator: !!m.spectator };
        s.players.push(p);
      } else {
        p.name = name;
        p.conn = isHost ? 'local' : 'direct';
      }
      // rebind returning player to their hero (by playerId)
      const h = s.heroes.find((x) => x.playerId === playerId);
      if (h) {
        p.heroId = h.id;
        h.playerName = name;
      }
    });
    t.send(peer, this.snapshotFor(playerId));
    if (m.app !== APP_VERSION) t.send(peer, { t: 'toast', v: 1, text: this.o.msg('net.versionMismatch'), tone: 'warn' });
  }

  claim(playerId: string, heroId: string | null) {
    const hero = heroId ? this.state.heroes.find((h) => h.id === heroId) : undefined;
    if (heroId && (!hero || (hero.playerId && hero.playerId !== playerId))) return;
    this.mutate((s) => {
      const p = s.players.find((x) => x.playerId === playerId);
      if (!p) return;
      for (const h of s.heroes) if (h.playerId === playerId) { delete h.playerId; delete h.playerName; }
      if (heroId) {
        const h = s.heroes.find((x) => x.id === heroId)!;
        h.playerId = playerId;
        h.playerName = p.name;
        p.heroId = heroId;
        p.spectator = false;
      } else delete p.heroId;
    });
    if (heroId) this.sendToPlayer(playerId, { t: 'private', v: 1, entry: { kind: 'system', id: nid('f'), text: '', ts: Date.now() }, secret: this.priv[heroId]?.secret });
  }

  // ───────── lobby → play ─────────
  canBegin(): { ok: boolean; reason?: string } {
    const host = this.state.players.find((p) => p.isHost);
    if (!host?.heroId) return { ok: false, reason: 'lobby.hostMustPick' };
    if (!this.state.heroes.some((h) => h.playerId)) return { ok: false, reason: 'lobby.needHero' };
    return { ok: true };
  }

  async begin() {
    if (this.state.phase !== 'lobby') return;
    const node = this.campaign.nodes.find((n) => n.id === this.campaign.startNode)!;
    const lang = this.state.settings.narrationLang;
    this.mutate((s) => {
      s.phase = 'play';
      s.startedAt = Date.now();
      // The opening is the authored read-aloud, shown once. The DM speaks only after the players act,
      // so the table starts on a still scene instead of several unprompted turns.
      // setup first (who/where/goal), then what is happening right now
      const narration = [L(this.campaign.meta.opening, lang), L(node.readAloud, lang)].join('\n\n');
      s.feed.push({ kind: 'beat', id: nid('b'), seq: s.seq, inputs: [], narration, npcLines: [], rolls: [], toasts: [], ts: Date.now() });
      s.chronicle.recent.push({ inputs: '(opening scene, shown to players)', narration });
    });
    // tales that open mid-fight start with the enemies already on the field
    if (node.ambush?.length) {
      const res = applyEffects(this.state, this.campaign, [{ type: 'startCombat', target: null, value: null, text: node.ambush.join(','), item: null }], this.o.rng ?? cryptoRng, this.o.msg);
      this.mutate((d) => { Object.assign(d, res.state); d.seq = this.state.seq; });
    }
    await this.save();
  }

  /** Resuming shows the "Previously…" card and waits for the players; no DM call. */
  async resumePlay() {
    if (this.state.phase !== 'play') return;
    await this.save();
  }

  /** GM tool: ask the DM to move the scene on without player input. */
  async nudge() {
    if (this.state.phase !== 'play' || this.state.beat.status !== 'collecting') return;
    await this.runBeat([]);
  }

  // ───────── intents ─────────
  submitIntent(heroId: string, m: Extract<ClientMsg, { t: 'intent' }>) {
    const s = this.state;
    if (s.phase !== 'play' || s.paused) return;
    const hero = s.heroes.find((h) => h.id === heroId);
    if (!hero) return;
    const text = String(m.text ?? '').slice(0, 400).trim();
    const intent: Intent = { id: nid('i'), heroId, kind: m.kind, text, targetId: m.targetId, abilityId: m.abilityId, itemId: m.itemId };
    if (hero.dead && m.kind !== 'whisper' && m.kind !== 'ask') return this.reject(heroId, 'reject.dead');
    if (!hero.dead && hero.conditions.includes('downed') && !['say', 'ask'].includes(m.kind)) return this.reject(heroId, 'reject.downed');
    if (!text && ['say', 'do', 'ask', 'whisper'].includes(m.kind)) return;

    const ok = this.preResolve(hero, intent);
    if (!ok) return;

    if (s.beat.status !== 'collecting') {
      this.queued.push(intent);
      return;
    }
    this.addIntent(intent);
  }

  private reject(heroId: string, key: string, p?: Record<string, string | number>) {
    this.sendToHero(heroId, { t: 'toast', v: 1, text: this.o.msg(key, p), tone: 'warn' });
    return false;
  }

  /** Engine resolves mechanical parts before the DM sees them; impossible intents never reach the LLM. */
  private preResolve(hero: Hero, intent: Intent): boolean {
    const s = this.state;
    const msg = this.o.msg;
    const rng = this.o.rng ?? cryptoRng;
    const isAction = ['attack', 'ability', 'item', 'defend', 'do', 'rest'].includes(intent.kind);
    if (s.combat.active && isAction && s.combat.acted.includes(hero.id) && s.beat.intents.some((i) => i.heroId === hero.id && ['attack', 'ability', 'item', 'defend', 'do'].includes(i.kind)))
      return this.reject(hero.id, 'reject.alreadyActed');

    switch (intent.kind) {
      case 'attack': {
        const target = s.enemies.find((e) => e.id === intent.targetId && e.status === 'active') ?? s.enemies.find((e) => e.status === 'active');
        if (!target) return this.reject(hero.id, 'reject.noTarget');
        const weapon = intent.itemId ? hero.inventory.find((i) => i.id === intent.itemId && i.weapon) : bestWeapon(hero);
        const roll = resolveAttack(hero, target, weapon, hero.advNext ? 'adv' : 'none', rng, nid('r'));
        intent.targetId = target.id;
        intent.roll = roll;
        intent.text ||= msg('intent.attackText', { weapon: weapon?.name ?? msg('intent.fists'), target: target.name });
        this.mutate((d) => {
          const h = d.heroes.find((x) => x.id === hero.id)!;
          h.advNext = false;
          if (roll.outcome === 'crit') h.stats_track.crits++;
          if (roll.outcome === 'fumble') h.stats_track.fumbles++;
          const e = d.enemies.find((x) => x.id === target.id)!;
          if (roll.damage) {
            damageEnemy(e, roll.damage);
            h.stats_track.dmgDealt += roll.damage;
          }
          if (moraleBreaks(e, rng)) e.status = 'fled';
        });
        this.broadcast({ t: 'rollRes', v: 1, roll });
        return true;
      }
      case 'ability': {
        const ab = hero.abilities.find((a) => a.id === intent.abilityId);
        if (!ab) return this.reject(hero.id, 'reject.noAbility');
        if (ab.uses <= 0) return this.reject(hero.id, 'reject.noUses', { name: ab.name });
        let note = ab.name;
        const mech = ab.mech;
        if (mech.kind === 'damage') {
          const target = s.enemies.find((e) => e.id === intent.targetId && e.status === 'active') ?? s.enemies.find((e) => e.status === 'active');
          if (!target) return this.reject(hero.id, 'reject.noTarget');
          const dmg = rollDice(mech.dice, rng).total + (mech.stat ? Math.max(0, hero.stats[mech.stat]) : 0);
          intent.targetId = target.id;
          note = msg('note.abilityDamage', { name: ab.name, n: dmg, target: target.name });
          this.mutate((d) => {
            const e = d.enemies.find((x) => x.id === target.id)!;
            damageEnemy(e, dmg);
            d.heroes.find((x) => x.id === hero.id)!.stats_track.dmgDealt += dmg;
          });
        } else if (mech.kind === 'heal') {
          const target = s.heroes.find((h) => h.id === intent.targetId && !h.dead) ?? hero;
          const amt = rollDice(mech.dice, rng).total + Math.max(0, Math.max(hero.stats.cha, hero.stats.wis, hero.stats.int) > 0 ? hero.stats[ab.id === 'rally' ? 'cha' : ab.id === 'tonic' ? 'int' : 'wis'] : 0);
          intent.targetId = target.id;
          note = msg('note.abilityHeal', { name: ab.name, n: amt, target: target.name });
          this.mutate((d) => {
            const got = healHero(d.heroes.find((x) => x.id === target.id)!, amt);
            d.heroes.find((x) => x.id === hero.id)!.stats_track.healed += got;
          });
        } else if (mech.kind === 'advantage') {
          note = msg('note.abilityAdv', { name: ab.name });
          this.mutate((d) => { d.heroes.find((x) => x.id === hero.id)!.advNext = true; });
        }
        intent.note = note;
        intent.text ||= ab.name;
        this.mutate((d) => { d.heroes.find((x) => x.id === hero.id)!.abilities.find((a) => a.id === ab.id)!.uses -= 1; });
        return true;
      }
      case 'item': {
        const it = hero.inventory.find((i) => i.id === intent.itemId);
        if (!it) return this.reject(hero.id, 'reject.noItem');
        let note = it.name;
        const eff = it.effect;
        const consumable = it.tags.includes('consumable');
        if (eff?.kind === 'heal') {
          const target = s.heroes.find((h) => h.id === intent.targetId && !h.dead) ?? hero;
          const amt = Math.max(1, rollDice(eff.dice, rng).total);
          intent.targetId = target.id;
          note = msg('note.itemHeal', { item: it.name, n: amt, target: target.name });
          this.mutate((d) => { healHero(d.heroes.find((x) => x.id === target.id)!, amt); });
        } else if (eff?.kind === 'damage') {
          const target = s.enemies.find((e) => e.id === intent.targetId && e.status === 'active') ?? s.enemies.find((e) => e.status === 'active');
          if (target) {
            const dmg = rollDice(eff.dice, rng).total;
            intent.targetId = target.id;
            note = msg('note.itemDamage', { item: it.name, n: dmg, target: target.name });
            this.mutate((d) => damageEnemy(d.enemies.find((x) => x.id === target.id)!, dmg));
          }
        } else if (eff?.kind === 'advantage') {
          note = msg('note.itemAdv', { item: it.name });
          this.mutate((d) => { d.heroes.find((x) => x.id === hero.id)!.advNext = true; });
        } else note = msg('note.itemUse', { item: it.name });
        intent.note = note;
        intent.text ||= msg('intent.useItem', { item: it.name });
        if (consumable)
          this.mutate((d) => {
            const h = d.heroes.find((x) => x.id === hero.id)!;
            const x = h.inventory.find((i) => i.id === it.id)!;
            x.qty -= 1;
            if (x.qty <= 0) h.inventory = h.inventory.filter((i) => i.id !== it.id);
          });
        return true;
      }
      case 'whisper': {
        if (!hero.dead) return this.reject(hero.id, 'reject.notSpirit');
        if (hero.spiritWhisperUsedAct === s.clock.act) return this.reject(hero.id, 'reject.whisperUsed');
        this.mutate((d) => { d.heroes.find((x) => x.id === hero.id)!.spiritWhisperUsedAct = s.clock.act; });
        intent.note = msg('note.whisper');
        return true;
      }
      case 'rest': {
        if (s.combat.active) return this.reject(hero.id, 'reject.restCombat');
        if (s.lastShortRestAct === s.clock.act) return this.reject(hero.id, 'reject.restUsed');
        this.mutate((d) => shortRest(d));
        intent.note = msg('note.rest');
        intent.text ||= msg('intent.rest');
        return true;
      }
      case 'defend':
        intent.text ||= msg('intent.defend');
        return true;
      case 'do': {
        // tending a downed ally always stabilises them (brief: an ally's action restores 1 HP)
        const ally = intent.targetId ? s.heroes.find((h) => h.id === intent.targetId && h.id !== hero.id) : undefined;
        if (ally && !ally.dead && ally.conditions.includes('downed')) {
          this.mutate((d) => { healHero(d.heroes.find((x) => x.id === ally.id)!, 1); });
          intent.note = msg('note.stabilise', { name: ally.name });
        }
        return true;
      }
      default:
        return true;
    }
  }

  private addIntent(intent: Intent) {
    this.mutate((d) => {
      d.beat.intents.push(intent);
      d.beat.firstIntentAt ??= Date.now();
      if (d.combat.active && !d.combat.acted.includes(intent.heroId) && intent.kind !== 'say' && intent.kind !== 'ask') d.combat.acted.push(intent.heroId);
      d.beat.waitingFor = this.waitingFor(d as GameState);
    });
    this.scheduleClose();
  }

  private actingHeroes(s: GameState): Hero[] {
    return s.heroes.filter((h) => h.playerId && !h.dead && s.players.some((p) => p.playerId === h.playerId && p.conn !== 'lost'));
  }

  private waitingFor(s: GameState): string[] {
    const acting = this.actingHeroes(s).filter((h) => !h.conditions.includes('downed'));
    if (s.combat.active) return acting.filter((h) => !s.combat.acted.includes(h.id)).map((h) => h.id);
    return acting.filter((h) => !s.beat.intents.some((i) => i.heroId === h.id)).map((h) => h.id);
  }

  private scheduleClose() {
    clearTimeout(this.beatTimer);
    const s = this.state;
    if (s.beat.status !== 'collecting' || !s.beat.intents.length) return;
    if (!this.waitingFor(s).length) {
      this.beatTimer = setTimeout(() => this.closeBeat(), this.timing.ALL_IN_DEBOUNCE_MS);
      return;
    }
    const win = s.combat.active ? this.timing.COMBAT_WINDOW_MS : this.timing.BEAT_WINDOW_MS;
    const left = Math.max(0, (s.beat.firstIntentAt ?? Date.now()) + win - Date.now());
    this.beatTimer = setTimeout(() => this.closeBeat(), left);
  }

  /** Host "Resolve now" or timer. */
  closeBeat() {
    clearTimeout(this.beatTimer);
    const s = this.state;
    if (s.beat.status !== 'collecting' || this.running) return;
    const inputs = [...s.beat.intents];
    if (s.combat.active) {
      // absent heroes hesitate (defend)
      for (const id of this.waitingFor(s)) inputs.push({ id: nid('i'), heroId: id, kind: 'defend', text: this.o.msg('intent.hesitate'), auto: true });
    }
    if (!inputs.length) return;
    void this.runBeat(inputs);
  }

  // ───────── the beat ─────────
  async runBeat(inputs: Intent[]) {
    if (this.running) return;
    this.running = true;
    this.beforeBeat = this.state;
    this.lastInputs = inputs;
    const xcard = this.xcardPending;
    this.xcardPending = false;
    const beatN = this.state.beat.n + 1;
    this.mutate((d) => {
      d.beat.status = 'thinking';
      d.beat.n = beatN;
      d.xcard = xcard;
      d.dmStatus = 'ok';
    });
    try {
      const c = this.campaign;
      const system = buildSystemPrompt(c, this.state.settings, Math.max(1, this.state.heroes.filter((h) => h.playerId).length));
      const extra = this.pacingDirective();
      let lastSent = 0;
      const scrub = makeScrubber(c, this.state);
      // same guards as the finished turn, so the live text never shows what the final beat drops
      const live = (parts: StreamPart[]): StoryPart[] =>
        parts.flatMap((p): StoryPart[] => {
          if (isDmSpeaker(p.speaker)) {
            const text = tidyNarration(scrub(p.text));
            return text ? [{ kind: 'n', text }] : [];
          }
          const npc = c.npcs.find((n) => n.id === p.speaker.trim());
          return npc && !npc.mute && this.state.npcs[npc.id] ? [{ kind: 'npc', npcId: npc.id, line: scrub(p.text), mood: 'calm' }] : [];
        });
      const stream = (parts: StoryPart[], done = false) => {
        const now = Date.now();
        if (!done && now - lastSent < this.timing.STREAM_THROTTLE_MS) return;
        lastSent = now;
        const text = parts.flatMap((p) => (p.kind === 'n' ? [p.text] : [])).join('\n\n');
        this.broadcast({ t: 'dmStream', v: 1, beat: beatN, text, parts, done });
      };
      const slowTimer = setTimeout(() => this.mutate((d) => { d.dmStatus = 'slow'; }), 6000);
      const r1 = await this.o.dm({ system, user: buildUserMessage(c, this.state, { inputs, xcard, extra }), onStory: (p) => stream(live(p)) });
      clearTimeout(slowTimer);
      this.mutate((d) => { d.cost += r1.cost; d.dmStatus = r1.ok ? 'ok' : 'error'; });
      if (!r1.ok || !r1.turn) {
        this.dmFailed(inputs, r1.error ?? 'unknown error');
        return;
      }
      const turn1: DmTurn = r1.turn;
      // a roll setup is only the start of the attempt: the players read two sentences, then roll
      if (turn1.rolls.length) {
        turn1.narration = sentences(turn1.narration.replace(/\s+/g, ' ')).slice(0, 2).join(' ') || turn1.narration;
        turn1.npc_lines = turn1.npc_lines.filter((l) => l.at >= 0 && l.at <= 1);
      }
      const setupParts = live(toStream(weaveTurn(turn1)));
      stream(setupParts, true);

      let rollResults: RollResult[] = [];
      let turn2: DmTurn | undefined;
      if (turn1.rolls.length && r1.ok) {
        // apply safe pre-roll effects (attitudes, clues, flags, spawns), then roll
        this.applyTurnEffects(turn1.effects.filter((e) => ['npcPatience', 'npcDisposition', 'revealClue', 'setFlag', 'spawnEnemy', 'startCombat', 'questUpdate'].includes(e.type)), beatN);
        rollResults = await this.collectRolls(turn1, beatN);
        this.mutate((d) => { d.beat.status = 'resolving'; });
        const r2 = await this.o.dm({ system, user: buildUserMessage(c, this.state, { inputs, rollResults, xcard, setup: tidyNarration(scrub(turn1.narration)) }), onStory: (p) => stream([...setupParts, { kind: 'rolls' }, ...live(p)]) });
        this.mutate((d) => { d.cost += r2.cost; });
        turn2 = r2.turn ?? fallbackTurn(this.o.msg('dm.fallbackOutcome'));
        turn2.rolls = [];
        stream([...setupParts, { kind: 'rolls' }, ...live(toStream(weaveTurn(turn2)))], true);
      }
      const final = turn2 ?? turn1;
      const finalEffects = turn2 ? turn2.effects : turn1.effects;
      if (this.state.combat.active) {
        // the DM must run the enemy phase; if it forgot some enemies, they still attack (random living hero)
        const attacked = new Set(finalEffects.filter((e) => e.type === 'enemyAttack').flatMap((e) => [e.target, e.text]));
        const fallen = new Set(finalEffects.filter((e) => e.type === 'defeatEnemy').map((e) => e.target));
        for (const en of this.state.enemies.filter((x) => x.status === 'active' && !attacked.has(x.id) && !fallen.has(x.id)))
          finalEffects.push({ type: 'enemyAttack', target: en.id, value: null, text: null, item: null });
      }
      // the DM says where the heroes ended up; if it forgot the moveScene, the engine moves them
      const at = final.scene.at?.trim();
      if (at && at !== this.state.scene.locationId && this.campaign.nodes.some((n) => n.id === at) && !finalEffects.some((e) => e.type === 'moveScene'))
        finalEffects.push({ type: 'moveScene', target: at, value: null, text: null, item: null });
      // the next act opens when its goal is earned or its time is up; until then the DM cannot move the party into it
      if (!nextActOpen(this.campaign, this.state, finalEffects.filter((e) => e.type === 'setFlag').map((e) => e.text ?? e.target ?? ''))) {
        for (let i = finalEffects.length - 1; i >= 0; i--) {
          const e = finalEffects[i];
          const to = e.type === 'moveScene' ? this.campaign.nodes.find((n) => n.id === e.target) : undefined;
          if (to && to.act > this.state.clock.act) {
            this.rejectedLog.push({ beat: beatN, effect: e, reason: 'next act not open yet' });
            finalEffects.splice(i, 1);
          }
        }
      }
      const applied = this.applyTurnEffects(finalEffects, beatN);
      this.finishBeat(beatN, inputs, turn1, turn2, rollResults, applied.toasts, applied.rolls, final);
      if (applied.endingId) await this.endGame(applied.endingId);
      else await this.enforcePacing();
    } catch (e) {
      this.o.log?.('beat failed', e);
      this.mutate((d) => {
        d.dmStatus = 'error';
        d.feed.push({ kind: 'system', id: nid('f'), text: this.o.msg('dm.error'), ts: Date.now() });
        d.beat.status = 'collecting';
        d.beat.intents = [];
      });
    } finally {
      this.running = false;
    }
    await this.save();
    // drain intents that arrived while the DM was thinking
    if (this.state.beat.status === 'collecting' && this.queued.length) {
      const q = this.queued;
      this.queued = [];
      for (const i of q) this.addIntent(i);
    }
  }

  /** The DM could not answer: say so plainly, tell the host why, and keep the players' moves for a retry. */
  private dmFailed(inputs: Intent[], error: string) {
    this.o.log?.('DM call failed', error);
    this.mutate((d) => {
      d.dmStatus = 'error';
      d.feed.push({ kind: 'system', id: nid('f'), text: this.o.msg('dm.failed'), ts: Date.now() });
      d.beat.status = 'collecting';
      d.beat.intents = inputs.filter((i) => !i.auto);
      d.beat.firstIntentAt = undefined;
      d.beat.waitingFor = this.waitingFor(d as GameState);
    });
    this.broadcast({ t: 'dmStream', v: 1, beat: this.state.beat.n, text: '', done: true });
    for (const p of this.state.players.filter((x) => x.isHost)) this.sendToPlayer(p.playerId, { t: 'toast', v: 1, text: this.o.msg('dm.failedHost', { error: error.slice(0, 220) }), tone: 'error' });
  }

  private applyTurnEffects(effects: Effect[], beatN: number) {
    const res = applyEffects(this.state, this.campaign, effects, this.o.rng ?? cryptoRng, this.o.msg);
    for (const r of res.rejected) this.rejectedLog.push({ beat: beatN, ...r });
    const prevAct = this.state.clock.act;
    // swap in new state through mutate (so patches broadcast)
    const next = res.state;
    this.mutate((d) => {
      Object.assign(d, next);
      d.seq = this.state.seq; // seq is bumped by mutate
    });
    if (this.state.clock.act > prevAct) void this.summariseAct(prevAct);
    for (const r of res.rolls) this.broadcast({ t: 'rollRes', v: 1, roll: r });
    return res;
  }

  private async collectRolls(turn: DmTurn, beatN: number): Promise<RollResult[]> {
    const s = this.state;
    const reqs: PendingRoll[] = [];
    const acting = this.actingHeroes(s);
    for (const r of turn.rolls.slice(0, 10)) {
      const targets = r.group ? acting : acting.filter((h) => h.id === r.heroId).length ? acting.filter((h) => h.id === r.heroId) : s.heroes.filter((h) => h.id === r.heroId && !h.dead);
      for (const h of targets)
        if (!reqs.some((x) => x.heroId === h.id && x.skill === r.skill))
          reqs.push({ id: nid('roll'), heroId: h.id, skill: r.skill as Skill, dc: r.dc, reason: r.reason, adv: h.advNext ? 'adv' : r.adv, hidden: r.hidden, group: r.group, purpose: 'check' });
    }
    if (!reqs.length) return [];
    this.mutate((d) => {
      d.beat.status = 'rolling';
      d.pendingRolls = reqs.filter((r) => !r.hidden);
    });
    const results = await Promise.all(
      reqs.map(
        (req) =>
          new Promise<RollResult>((resolve) => {
            const hero = this.state.heroes.find((h) => h.id === req.heroId)!;
            const owner = this.state.players.find((p) => p.playerId === hero.playerId);
            const doRoll = () => {
              clearTimeout(this.rollTimers.get(req.id));
              this.rollTimers.delete(req.id);
              this.rollWaiters.delete(req.id);
              const h = this.state.heroes.find((x) => x.id === req.heroId)!;
              const res = resolveCheck(h, { id: req.id, skill: req.skill as Skill, dc: req.dc, adv: req.adv, reason: req.reason, hidden: req.hidden }, this.o.rng ?? cryptoRng);
              this.mutate((d) => {
                d.pendingRolls = d.pendingRolls.filter((p) => p.id !== req.id);
                const hh = d.heroes.find((x) => x.id === req.heroId)!;
                hh.advNext = false;
                if (res.outcome === 'crit') hh.stats_track.crits++;
                if (res.outcome === 'fumble') hh.stats_track.fumbles++;
              });
              if (!req.hidden) this.broadcast({ t: 'rollRes', v: 1, roll: res });
              resolve(res);
            };
            if (req.hidden || !owner || owner.conn === 'lost') return doRoll();
            this.rollWaiters.set(req.id, doRoll);
            this.rollTimers.set(req.id, setTimeout(doRoll, this.timing.ROLL_TIMEOUT_MS));
            this.sendToHero(req.heroId, { t: 'rollReq', v: 1, roll: req });
          }),
      ),
    );
    void beatN;
    return results;
  }

  /** Host: roll now for everyone who has not tapped yet. */
  rollForAll() {
    for (const w of [...this.rollWaiters.values()]) w();
  }

  playerRolls(heroId: string | undefined, rollId: string) {
    const req = this.state.pendingRolls.find((r) => r.id === rollId);
    if (!req || req.heroId !== heroId) return;
    this.rollWaiters.get(rollId)?.();
  }

  private finishBeat(beatN: number, inputs: Intent[], t1: DmTurn, t2: DmTurn | undefined, rollResults: RollResult[], toasts: Toast[], engineRolls: RollResult[], final: DmTurn) {
    const rng = this.o.rng ?? cryptoRng;
    // nothing internal (clue/node/hero ids, flag names) may reach the players
    const scrub = makeScrubber(this.campaign, this.state);
    const present = new Set(this.state.scene.present);
    // match a name by its stem so Polish case endings still count (Solanka → Solankę, Hesk → Heskowi)
    // titles and nicknames ("Ojciec", "Topielec", "Captain") are common words: only the personal name counts
    const stems = (name: string) =>
      name.toLowerCase().split(/\s+/).filter((w) => w.length >= 3 && !TITLE_WORDS.has(w)).map((w) => (w.length > 5 ? w.slice(0, w.length - 2) : w));
    const mentions = (text: string, id: string) => {
      const n = this.campaign.npcs.find((x) => x.id === id);
      const lower = text.toLowerCase();
      return !!n && stems(n.name).some((st) => lower.includes(st));
    };
    const unknownNpcs = this.campaign.npcs.filter((n) => !this.state.npcs[n.id]?.known && !present.has(n.id)).map((n) => n.id);
    const node = this.campaign.nodes.find((n) => n.id === this.state.scene.locationId);
    const readAlready = [
      ...this.state.chronicle.recent.slice(-8).flatMap((b) => [b.narration, b.speech ?? '']),
      ...(node ? [L(node.readAloud, this.state.settings.narrationLang)] : []),
      ...Object.values(this.state.npcs).flatMap((n) => n.said ?? []),
    ];
    const woven = new Map<DmTurn, StoryPart[]>();
    for (const t of [t1, t2]) {
      if (!t) continue;
      // mute NPCs never speak; an NPC who is not here may speak only if this turn's narration brings them in
      t.npc_lines = t.npc_lines
        .filter((l) => this.state.npcs[l.npcId] && !this.campaign.npcs.find((n) => n.id === l.npcId)?.mute)
        .filter((l) => present.has(l.npcId) || mentions(t.narration, l.npcId))
        .filter((l) => !isRepeatLine(l.line, this.state.npcs[l.npcId]?.said ?? []));
      // suggestions must not name people the heroes have not met yet
      for (const sg of t.suggestions) sg.options = sg.options.filter((o) => !unknownNpcs.some((id) => mentions(o, id)));
      for (const l of t.npc_lines) l.line = tidyNarration(scrub(l.line), 40, true);
      const lineTexts = t.npc_lines.map((l) => l.line);
      // never retell what the players already read: earlier beats, the scene text, the setup before this roll, things NPCs said
      const refs = [...readAlready, ...lineTexts, ...(t === t2 ? [t1.narration] : [])];
      const raw = t.narration.split(/\n{2,}/);
      let paras = raw.map((p) => dropRepeatedSentences(dropRepeatedQuotes(tidyNarration(scrub(p)), lineTexts), refs, true));
      if (!paras.some(Boolean) && !t.npc_lines.length) paras = raw.map((p) => tidyNarration(scrub(p)));
      woven.set(t, weave(paras, t.npc_lines));
      t.narration = paras.filter(Boolean).join('\n\n');
      for (const sg of t.suggestions) sg.options = sg.options.map(scrub).filter(Boolean);
      for (const p of t.private_notes) p.text = scrub(p.text);
      for (const m of t.memory) m.fact = scrub(m.fact);
    }
    const narration = [t1.narration, t2?.narration ?? ''].filter(Boolean).join('\n\n');
    // at most 4 NPC lines a beat, in reading order
    let lineBudget = 4;
    const cap = (ps: StoryPart[]) => ps.filter((p) => p.kind !== 'npc' || lineBudget-- > 0);
    const parts: StoryPart[] = [...cap(woven.get(t1) ?? []), ...(t2 ? [{ kind: 'rolls' } as StoryPart, ...cap(woven.get(t2) ?? [])] : [])];
    const shownLines = parts.flatMap((p) => (p.kind === 'npc' ? [{ npcId: p.npcId, line: p.line, mood: p.mood }] : []));
    const visibleRolls = [...inputs.filter((i) => i.roll).map((i) => i.roll!), ...rollResults.filter((r) => !r.hidden), ...engineRolls];
    const deathRolls: RollResult[] = [];
    const extraToasts: Toast[] = [];
    this.mutate((d) => {
      // combat bookkeeping: death saves for the downed, next round
      if (d.combat.active) {
        for (const h of d.heroes) {
          if (!h.playerId || h.dead || !h.conditions.includes('downed')) continue;
          const f = deathSave(rng);
          const failed = f < CONFIG.DEATH_SAVE_DC;
          if (failed) h.deathMarks += 1;
          if (h.deathMarks >= CONFIG.DEATH_MARKS) {
            h.dead = true;
            extraToasts.push({ kind: 'dmg', text: this.o.msg('toast.died', { name: h.name }), heroId: h.id });
          }
          deathRolls.push({ id: nid('ds'), heroId: h.id, skill: 'con', dc: CONFIG.DEATH_SAVE_DC, faces: [f], kept: f, mod: 0, total: f, adv: 'none', outcome: failed ? 'fail' : 'success', reason: this.o.msg('roll.deathSave'), hidden: false });
        }
        d.combat.round += 1;
        d.combat.acted = [];
      }
      d.feed.push({
        kind: 'beat',
        id: nid('b'),
        seq: d.seq,
        inputs: inputs.filter((i) => i.kind !== 'ask').map((i) => ({ heroId: i.heroId, kind: i.kind, text: i.note && i.kind !== 'say' ? `${i.text} · ${i.note}` : i.text })),
        narration,
        npcLines: shownLines,
        parts,
        rolls: [...visibleRolls, ...deathRolls],
        toasts: [...toasts, ...extraToasts],
        ts: Date.now(),
      });
      if (d.feed.length > 120) d.feed.splice(0, d.feed.length - 120);
      for (const l of shownLines) {
        const n = d.npcs[l.npcId];
        if (n) {
          n.known = true;
          n.lastMood = l.mood;
          n.said = [...(n.said ?? []), l.line].slice(-8);
        }
      }
      d.suggestions = Object.fromEntries((final.suggestions.length ? final.suggestions : t1.suggestions).map((x) => [x.heroId, x.options.slice(0, 3)]));
      for (const m of [...t1.memory, ...(t2?.memory ?? [])].slice(0, 5)) {
        d.chronicle.memory.push({ fact: m.fact.slice(0, 200), importance: m.importance, beat: beatN, npcId: m.npcId ?? undefined });
        if (m.npcId && d.npcs[m.npcId]) d.npcs[m.npcId].notes = [...d.npcs[m.npcId].notes, m.fact.slice(0, 160)].slice(-8);
      }
      // keep memory bounded: drop lowest-importance oldest beyond 80
      if (d.chronicle.memory.length > 80) {
        d.chronicle.memory.sort((a, b) => b.importance - a.importance || b.beat - a.beat);
        d.chronicle.memory.length = 80;
      }
      const speech = shownLines.map((l) => `${this.campaign.npcs.find((n) => n.id === l.npcId)?.name ?? l.npcId}: “${l.line}”`).join(' · ');
      d.chronicle.recent.push({ inputs: inputs.map((i) => describeIntent(i, d as GameState)).join(' · ') || '(scene)', narration, speech: speech || undefined });
      if (d.chronicle.recent.length > 16) d.chronicle.recent.splice(0, d.chronicle.recent.length - 16);
      if (!d.combat.active || final.scene.mood !== 'calm') d.scene.mood = d.combat.active ? 'combat' : final.scene.mood;
      d.scene.threat = final.scene.threat;
      const now = scrub(final.scene.now ?? '').trim();
      if (now) d.scene.now = now.slice(0, 300);
      d.beat.status = 'collecting';
      d.beat.intents = [];
      d.beat.firstIntentAt = undefined;
      d.pendingRolls = [];
      d.xcard = false;
      d.beat.waitingFor = this.waitingFor(d as GameState);
      for (const q of d.quests) q.text = scrub(q.text);
    });
    for (const r of deathRolls) this.broadcast({ t: 'rollRes', v: 1, roll: r });
    // private notes
    for (const p of [...t1.private_notes, ...(t2?.private_notes ?? [])]) {
      // empty notes (or ones that were only an internal id) are not worth a blue box
      if (!this.priv[p.heroId] || p.text.replace(/[\s.…—–-]/g, '').length < 3) continue;
      const entry: FeedEntry = { kind: 'private', id: nid('p'), heroId: p.heroId, text: p.text, ts: Date.now() };
      this.priv[p.heroId].notes.push(entry);
      this.sendToHero(p.heroId, { t: 'private', v: 1, entry });
    }
  }

  // ───────── pacing director: hint → explicit order → engine moves the story itself ─────────
  private overMin() {
    const p = pacing(this.campaign, this.state);
    return { p, over: p.elapsedMin - p.budgetEnd };
  }
  private nextActNode(): string | undefined {
    const next = this.campaign.acts.find((a) => a.n === this.state.clock.act + 1);
    return next?.nodes.find((id) => this.campaign.nodes.find((n) => n.id === id)?.act === next.n);
  }
  private pacingDirective(): string | undefined {
    const c = this.campaign;
    const lang = this.state.settings.narrationLang;
    const act = c.acts.find((a) => a.n === this.state.clock.act)!;
    const { p, over } = this.overMin();
    const ff = `“${L(act.fastForward, lang)}”`;
    if (this.forceFF || (act.n < 4 && (over >= PACING.ORDER_AFTER_MIN || p.status === 'finale'))) {
      this.forceFF = false;
      const node = this.nextActNode();
      return `[PACING ENFORCED] Time is up for act ${act.n}. This beat: narrate the fast-forward ${ff} and emit moveScene with target "${node}" (act ${act.n + 1}). Do not wait for the players to choose.`;
    }
    if (act.n === 4 && p.elapsedMin >= PACING.END_ORDER_AT_MIN)
      return `[PACING ENFORCED] The evening is ending. Resolve the climax THIS beat based on what the heroes are doing, then emit setFlag with text "ending:<id>" (one of: ${c.endings.map((e) => e.id).join(', ')}).`;
    return undefined;
  }
  private async enforcePacing() {
    if (this.state.phase !== 'play') return;
    const c = this.campaign;
    const lang = this.state.settings.narrationLang;
    const { p, over } = this.overMin();
    const act = c.acts.find((a) => a.n === this.state.clock.act)!;
    if (act.n < 4 && (over >= PACING.FORCE_AFTER_MIN || (p.status === 'finale' && p.elapsedMin >= PACING.FINALE_FORCE_AT_MIN))) {
      const node = this.nextActNode();
      if (!node) return;
      const res = applyEffects(this.state, c, [{ type: 'moveScene', target: node, value: null, text: null, item: null }], this.o.rng ?? cryptoRng, this.o.msg);
      this.mutate((d) => {
        Object.assign(d, res.state);
        d.seq = this.state.seq;
        d.feed.push({ kind: 'system', id: nid('f'), text: L(act.fastForward, lang), ts: Date.now() });
      });
      void this.summariseAct(act.n);
      return;
    }
    if (act.n === 4 && p.elapsedMin >= PACING.FORCE_END_AT_MIN) {
      const party = this.state.heroes.filter((h) => h.playerId);
      const lost = party.filter((h) => h.dead).length > party.length / 2;
      await this.endGame(lost ? c.endings[c.endings.length - 1].id : c.endings[0].id);
    }
  }

  // ───────── act summaries, ending, recap ─────────
  private async summariseAct(act: number) {
    const lang = this.state.settings.narrationLang;
    try {
      const r = await this.o.text({
        system: `You summarise tabletop sessions. Write in ${lang === 'pl' ? 'Polish' : 'English'}. 2-3 sentences, past tense, concrete names, no flourish.`,
        user: `Summarise act ${act} of “${L(this.campaign.meta.title, 'en')}” from these beats:\n${this.state.chronicle.recent.map((b) => `${b.inputs}\nDM: ${b.narration}`).join('\n')}\nKey facts: ${this.state.chronicle.memory.filter((m) => m.importance >= 2).map((m) => m.fact).join('; ')}`,
        maxTokens: 220,
      });
      this.mutate((d) => {
        d.cost += r.cost;
        d.chronicle.actSummaries[act - 1] = r.text.trim().slice(0, 600);
      });
    } catch (e) {
      this.o.log?.('summary failed', e);
    }
  }

  async endGame(endingId: string) {
    const c = this.campaign;
    const lang = this.state.settings.narrationLang;
    const end = c.endings.find((e) => e.id === endingId) ?? c.endings[c.endings.length - 1];
    const party = this.state.heroes.filter((h) => h.playerId);
    let fates: Record<string, string> = {};
    let epilogue = L(end.epilogue, lang);
    try {
      const r = await this.o.text({
        system: `You write epilogues for a dark-fantasy one-shot. Language: ${lang === 'pl' ? 'Polish' : 'English'}. Reply as JSON: {"epilogue": "3-4 sentences", "fates": {"<heroId>": "one sentence fate"}}.`,
        user: `Ending: ${L(end.title, 'en')} — ${L(end.when, 'en')}. Seed: ${L(end.epilogue, lang)}\nStory so far: ${this.state.chronicle.actSummaries.join(' ')}\nRecent: ${this.state.chronicle.recent.slice(-4).map((b) => b.narration).join(' ')}\nHeroes: ${party.map((h) => `${h.id} ${h.name} (${h.role}, ${h.dead ? 'dead' : `HP ${h.hp.cur}/${h.hp.max}`})`).join('; ')}`,
        json: true,
        maxTokens: 600,
      });
      const j = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1));
      if (typeof j.epilogue === 'string') epilogue = j.epilogue;
      if (j.fates && typeof j.fates === 'object') fates = j.fates;
      this.mutate((d) => { d.cost += r.cost; });
    } catch (e) {
      this.o.log?.('epilogue failed', e);
    }
    this.mutate((d) => {
      d.phase = 'ended';
      d.ending = { id: end.id, title: L(end.title, lang), art: end.art, epilogue, fates };
    });
    await this.save();
  }

  async saveAndEnd(): Promise<string> {
    const lang = this.state.settings.narrationLang;
    let recap = '';
    try {
      const r = await this.o.text({
        system: `You write a short "Where we left off" recap for players returning to a tabletop one-shot. Language: ${lang === 'pl' ? 'Polish' : 'English'}. 3-4 sentences, second person plural, name the heroes, end with the open question.`,
        user: `Campaign: ${L(this.campaign.meta.title, lang)}. Act ${this.state.clock.act}. Quest: ${this.state.quests.map((q) => q.text).join('; ')}\nActs so far: ${this.state.chronicle.actSummaries.join(' ')}\nRecent: ${this.state.chronicle.recent.slice(-5).map((b) => `${b.inputs} → ${b.narration}`).join('\n')}`,
        maxTokens: 260,
      });
      recap = r.text.trim();
      this.mutate((d) => { d.cost += r.cost; });
    } catch {
      recap = this.state.chronicle.recent.at(-1)?.narration ?? '';
    }
    this.mutate((d) => {
      d.paused = true;
      d.recap = recap;
    });
    await this.save(recap);
    this.broadcast({ t: 'control', v: 1, kind: 'end' });
    return recap;
  }

  toSave(recap?: string): SaveFile {
    const s = this.state;
    return {
      saveVersion: 1,
      id: this.saveId,
      campaignId: s.campaignId,
      savedAt: Date.now(),
      act: s.clock.act,
      party: s.heroes.filter((h) => h.playerId).map((h) => ({ heroId: h.id, name: h.name, portrait: h.portrait, playerName: h.playerName, playerId: h.playerId })),
      state: s,
      priv: this.priv,
      recap: recap ?? s.recap,
    };
  }

  async save(recap?: string) {
    if (this.state.phase === 'lobby') return;
    try {
      await this.o.persist?.(this.toSave(recap));
    } catch (e) {
      this.o.log?.('save failed', e);
    }
  }

  // ───────── host GM tools ─────────
  setPaused(p: boolean) {
    this.mutate((d) => { d.paused = p; });
    this.broadcast({ t: 'control', v: 1, kind: p ? 'pause' : 'resume' });
  }
  extendAct(min = 10) {
    this.mutate((d) => { d.clock.actBudgetExtraMin += min; });
  }
  skipAct() {
    this.forceFF = true;
    this.mutate((d) => { d.clock.actBudgetExtraMin -= 60; });
  }
  async rerollLast() {
    if (!this.beforeBeat || this.running) return;
    const before = this.beforeBeat;
    this.mutate((d) => {
      Object.assign(d, structuredClone(before));
    });
    // full snapshot so clients drop the old beat cleanly
    for (const p of this.state.players) this.sendToPlayer(p.playerId, this.snapshotFor(p.playerId));
    await this.runBeat(this.lastInputs);
  }
  gmEdit(heroId: string, field: 'hp' | 'gold' | 'clearConditions' | 'revive', value = 0) {
    this.mutate((d) => {
      const h = d.heroes.find((x) => x.id === heroId);
      if (!h) return;
      if (field === 'hp') {
        h.hp.cur = Math.max(0, Math.min(h.hp.max, value));
        if (h.hp.cur > 0) h.conditions = h.conditions.filter((c) => c !== 'downed');
      }
      if (field === 'gold') h.gold = Math.max(0, value);
      if (field === 'clearConditions') { h.conditions = []; h.deathMarks = 0; }
      if (field === 'revive') { h.dead = false; h.deathMarks = 0; h.conditions = []; h.hp.cur = Math.max(1, Math.floor(h.hp.max / 2)); }
    });
  }
  kick(playerId: string) {
    this.sendToPlayer(playerId, { t: 'control', v: 1, kind: 'kick' });
    this.mutate((d) => {
      d.players = d.players.filter((p) => p.playerId !== playerId);
      for (const h of d.heroes) if (h.playerId === playerId) { delete h.playerId; delete h.playerName; }
    });
  }
  updateSettings(p: Partial<Settings>) {
    const langChanged = p.narrationLang && p.narrationLang !== this.state.settings.narrationLang;
    this.mutate((d) => { Object.assign(d.settings, p); });
    if (langChanged) this.relocalize();
  }

  /** In the lobby, rebuild hero texts, names and the opening quest in the new narration language. */
  private relocalize() {
    if (this.state.phase !== 'lobby') return;
    this.campaign = localizeCampaign(this.o.campaign, this.state.settings.narrationLang);
    const fresh = newGame(this.campaign, this.state.settings);
    for (const h of fresh.heroes) {
      this.priv[h.id] = { ...(this.priv[h.id] ?? { notes: [] }), secret: h.secrets };
      delete h.secrets;
    }
    this.mutate((d) => {
      d.heroes = fresh.heroes.map((h) => {
        const old = d.heroes.find((x) => x.id === h.id);
        return { ...h, playerId: old?.playerId, playerName: old?.playerName };
      });
      d.quests = fresh.quests;
    });
    for (const h of this.state.heroes) if (h.playerId) this.sendToPlayer(h.playerId, { t: 'private', v: 1, entry: { kind: 'system', id: nid('f'), text: '', ts: Date.now() }, secret: this.priv[h.id]?.secret });
  }

  // ───────── clock ─────────
  private tick() {
    const s = this.state;
    if (s.phase !== 'play' || s.paused) return;
    const now = Date.now();
    const loud = now - this.lastClockBroadcast > this.timing.CLOCK_BROADCAST_MS;
    if (loud) this.lastClockBroadcast = now;
    this.mutate((d) => { d.clock.playMs += 1000; }, !loud);
  }
  /** headless sims advance the play clock manually */
  advanceClock(ms: number) {
    this.mutate((d) => { d.clock.playMs += ms; }, true);
  }
}

export function fallbackTurn(narration: string): DmTurn {
  return { narration, npc_lines: [], rolls: [], effects: [], private_notes: [], suggestions: [], memory: [], pacing: { beatDone: true, nextHook: null }, scene: { mood: 'tense', threat: 1, at: '', now: '' } };
}

/** In-memory loopback so the host's own player UI uses the same protocol, no network hop. */
export class LoopbackTransport implements HostTransport {
  private onMsg?: (peer: string, m: ClientMsg) => void;
  private clients = new Map<string, (m: HostMsg) => void>();
  onMessage(cb: (peer: string, m: ClientMsg) => void) { this.onMsg = cb; }
  onPeerLeave() {}
  send(peer: string, m: HostMsg) { const c = this.clients.get(peer); if (c) queueMicrotask(() => c(structuredClone(m))); }
  broadcast(m: HostMsg) { for (const c of this.clients.values()) { const copy = structuredClone(m); queueMicrotask(() => c(copy)); } }
  connect(peer: string, onHostMsg: (m: HostMsg) => void) {
    this.clients.set(peer, onHostMsg);
    return (m: ClientMsg) => queueMicrotask(() => this.onMsg?.(peer, structuredClone(m)));
  }
}

/** Narration paragraphs with NPC lines placed between them (at = paragraphs before the line; -1 = after all). */
export function weave(paras: string[], lines: DmTurn['npc_lines']): StoryPart[] {
  const out: StoryPart[] = [];
  const put = (i: number) => {
    for (const l of lines) if ((l.at < 0 ? paras.length : Math.min(l.at, paras.length)) === i) out.push({ kind: 'npc', npcId: l.npcId, line: l.line, mood: l.mood });
  };
  put(0);
  paras.forEach((p, i) => {
    if (p) out.push({ kind: 'n', text: p });
    put(i + 1);
  });
  return out;
}
const weaveTurn = (t: DmTurn) => weave(t.narration.split(/\n{2,}/), t.npc_lines);
const toStream = (ps: StoryPart[]): StreamPart[] => ps.flatMap((p) => (p.kind === 'n' ? [{ speaker: 'DM', text: p.text }] : p.kind === 'npc' ? [{ speaker: p.npcId, text: p.line }] : []));
const TITLE_WORDS = new Set(['ojciec', 'wdowa', 'sołtys', 'mewa', 'matka', 'siostra', 'kapitan', 'urzędnik', 'mistrz', 'gildii', 'brat', 'babka', 'król', 'pusty', 'topielec', 'wisielec', 'father', 'widow', 'reeve', 'captain', 'the', 'drowned', 'mother', 'sister', 'brother', 'clerk', 'guildmaster', 'master', 'gammer', 'king', 'hollow', 'hanged', 'sir']);
