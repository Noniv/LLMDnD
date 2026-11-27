// Trystero rooms: Nostr first, MQTT fallback after 8 s. Host-authoritative messaging.
import { joinRoom as joinNostr } from 'trystero';
import type { Room } from 'trystero';
import type { ClientMsg, HostMsg, HostTransport } from './protocol';

export const APP_ID = 'grimtable-v1';
const FALLBACK_AFTER_MS = 8000;

const W1 = ['ash', 'bone', 'brine', 'cinder', 'crow', 'dusk', 'ember', 'fen', 'gloam', 'grave', 'hollow', 'iron', 'lantern', 'moth', 'night', 'oak', 'pale', 'raven', 'rune', 'salt', 'shade', 'silver', 'thorn', 'tide', 'veil', 'wax', 'wick', 'wolf', 'yew', 'black', 'cold', 'grim'];
const W2 = ['bell', 'blade', 'candle', 'chalice', 'crown', 'eye', 'flask', 'hound', 'key', 'mask', 'moon', 'oath', 'owl', 'raven', 'ring', 'rose', 'serpent', 'sigil', 'skull', 'spire', 'star', 'stone', 'sword', 'tome', 'veil', 'wraith', 'wyrm', 'bat', 'hare', 'toad', 'nail', 'lamp'];
const W3 = ['abbey', 'barrow', 'bog', 'chapel', 'crypt', 'fen', 'gate', 'grove', 'hall', 'keep', 'marsh', 'mire', 'moor', 'quay', 'road', 'shrine', 'tomb', 'tower', 'vault', 'well', 'wood', 'cairn', 'cliff', 'ford', 'hill', 'inn', 'lane', 'mill', 'pit', 'rock', 'vale', 'yard'];

function pick(list: string[]) {
  const b = new Uint32Array(1);
  crypto.getRandomValues(b);
  return list[b[0] % list.length];
}
export function newRoomWords() {
  return `${pick(W1)}-${pick(W2)}-${pick(W3)}`;
}
export function newRoomSecret() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  return Array.from({ length: 4 }, () => pick(abc.split(''))).join('');
}
/** Typed-words fallback: password derived from the words (less private, no long codes). */
export function passwordFor(words: string, secret?: string) {
  return secret ? `gt:${words}:${secret}` : `gt:${words}:typed`;
}
export function normaliseWords(input: string): string | null {
  const parts = input.toLowerCase().trim().split(/[\s\-_.,]+/).filter(Boolean);
  if (parts.length !== 3) return null;
  return parts.join('-');
}
export function joinLink(words: string, secret: string) {
  const base = location.href.split('#')[0];
  return `${base}#j=${words}.${secret}`;
}
export function parseJoinHash(hash: string): { words: string; secret?: string } | null {
  const m = hash.match(/[#&]j=([a-z]+-[a-z]+-[a-z]+)(?:\.([A-Za-z0-9]+))?/);
  return m ? { words: m[1], secret: m[2] } : null;
}

export type RelaySettings = { turnUrl?: string; turnUser?: string; turnCred?: string };

function rtcConfig(r?: RelaySettings): RTCConfiguration {
  const ice: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:stun.l.google.com:19302' }];
  if (r?.turnUrl) ice.push({ urls: r.turnUrl, username: r.turnUser, credential: r.turnCred });
  return { iceServers: ice };
}

async function joinMqtt(cfg: Parameters<typeof joinNostr>[0], roomId: string): Promise<Room> {
  const mod = await import('@trystero-p2p/mqtt');
  return mod.joinRoom(cfg as never, roomId) as unknown as Room;
}

/** Host side: one transport per strategy (Nostr + MQTT), both attached to the engine. */
export class HostRoom {
  rooms: Room[] = [];
  constructor(private words: string, private secret: string, private relay?: RelaySettings) {}
  async open(onTransport: (t: HostTransport) => void) {
    const cfg = { appId: APP_ID, password: passwordFor(this.words, this.secret), rtcConfig: rtcConfig(this.relay) };
    const typedCfg = { appId: APP_ID, password: passwordFor(this.words), rtcConfig: rtcConfig(this.relay) };
    const add = (room: Room) => {
      this.rooms.push(room);
      onTransport(roomTransport(room));
    };
    add(joinNostr(cfg, this.words));
    add(joinNostr(typedCfg, this.words + '-typed'));
    try {
      add(await joinMqtt(cfg, this.words));
    } catch (e) {
      console.warn('MQTT strategy unavailable', e);
    }
  }
  async close() {
    await Promise.all(this.rooms.map((r) => r.leave().catch(() => {})));
    this.rooms = [];
  }
}

function roomTransport(room: Room): HostTransport {
  const c2h = room.makeAction<ClientMsg>('c2h');
  const h2c = room.makeAction<HostMsg>('h2c');
  return {
    onMessage: (cb) => { c2h.onMessage((data, ctx) => cb(ctx.peerId, data)); },
    onPeerLeave: (cb) => { room.onPeerLeave((ctx) => cb(ctx.peerId)); },
    send: (peer, m) => { void h2c.send(m as never, { target: peer }).catch(() => {}); },
    broadcast: (m) => { void h2c.send(m as never).catch(() => {}); },
  };
}

/** Client side: join, say hello to every peer that appears; the host answers with a snapshot. */
export class ClientRoom {
  private rooms: Room[] = [];
  private sends: ((m: ClientMsg) => void)[] = [];
  private hostPeer?: { room: Room; peer: string; send: (m: ClientMsg) => void };
  private fallbackTimer?: ReturnType<typeof setTimeout>;
  constructor(private words: string, private secret: string | undefined, private hello: () => ClientMsg, private onHost: (m: HostMsg) => void, private onStatus: (s: 'searching' | 'connected' | 'lost') => void) {}

  open() {
    const cfg = { appId: APP_ID, password: passwordFor(this.words, this.secret), rtcConfig: rtcConfig() };
    const roomId = this.secret ? this.words : this.words + '-typed';
    this.attach(joinNostr(cfg, roomId));
    this.fallbackTimer = setTimeout(async () => {
      if (this.hostPeer) return;
      try {
        if (this.secret) this.attach(await joinMqtt(cfg, roomId));
      } catch (e) {
        console.warn('MQTT fallback failed', e);
      }
    }, FALLBACK_AFTER_MS);
  }

  private attach(room: Room) {
    this.rooms.push(room);
    const c2h = room.makeAction<ClientMsg>('c2h');
    const h2c = room.makeAction<HostMsg>('h2c');
    room.onPeerJoin(({ peerId }) => { void c2h.send(this.hello() as never, { target: peerId }).catch(() => {}); });
    room.onPeerLeave(({ peerId }) => {
      if (this.hostPeer?.peer === peerId && this.hostPeer.room === room) {
        this.hostPeer = undefined;
        this.onStatus('lost');
      }
    });
    h2c.onMessage((data, ctx) => {
      // first snapshot, or a snapshot from a new peer (the host reloaded and re-joined before we noticed it left)
      if (data.t === 'snapshot' && (!this.hostPeer || this.hostPeer.peer !== ctx.peerId)) {
        const peer = ctx.peerId;
        this.hostPeer = { room, peer, send: (m) => void c2h.send(m as never, { target: peer }).catch(() => {}) };
        clearTimeout(this.fallbackTimer);
        this.onStatus('connected');
      }
      if (this.hostPeer && this.hostPeer.peer === ctx.peerId && this.hostPeer.room === room) this.onHost(data);
    });
    this.sends.push((m) => void c2h.send(m as never).catch(() => {}));
  }

  send(m: ClientMsg) {
    if (this.hostPeer) this.hostPeer.send(m);
  }
  async close() {
    clearTimeout(this.fallbackTimer);
    await Promise.all(this.rooms.map((r) => r.leave().catch(() => {})));
  }
}
