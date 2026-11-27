// Trystero rooms keyed by a 4-letter room code: Nostr first, MQTT fallback after 8 s.
// Browsers find each other through public relays using only the code, then talk directly.
import { joinRoom as joinNostr } from 'trystero';
import type { Room } from 'trystero';
import type { ClientMsg, HostMsg, HostTransport } from './protocol';

export const APP_ID = 'grimtable-v1';
const FALLBACK_AFTER_MS = 8000;

/** No look-alike letters (no I, L, O): 23^4 ≈ 280k rooms. */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ';
export const CODE_LEN = 4;

export function newRoomCode(): string {
  const b = new Uint32Array(CODE_LEN);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => CODE_ALPHABET[x % CODE_ALPHABET.length]).join('');
}
/** Uppercases, strips spaces/dashes; returns null unless it is a valid 4-letter code. */
export function normaliseCode(input: string): string | null {
  const c = input.toUpperCase().replace(/[^A-Z]/g, '');
  return c.length === CODE_LEN && [...c].every((ch) => CODE_ALPHABET.includes(ch)) ? c : null;
}
/** Internal route for a room (used for reload / auto-rejoin), e.g. #j=KXQR. */
export function parseJoinHash(hash: string): { code: string } | null {
  const m = hash.match(/[#&]j=([A-Za-z]{4})\b/);
  const code = m ? normaliseCode(m[1]) : null;
  return code ? { code } : null;
}

export type RelaySettings = { turnUrl?: string; turnUser?: string; turnCred?: string };

function rtcConfig(r?: RelaySettings): RTCConfiguration {
  const ice: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:stun.l.google.com:19302' }];
  if (r?.turnUrl) ice.push({ urls: r.turnUrl, username: r.turnUser, credential: r.turnCred });
  return { iceServers: ice };
}
const roomConfig = (code: string, relay?: RelaySettings) => ({ appId: APP_ID, identity: 'none' as const, password: `gt-${code}`, rtcConfig: rtcConfig(relay) });
const roomId = (code: string) => `room-${code}`;

async function joinMqtt(cfg: ReturnType<typeof roomConfig>, id: string): Promise<Room> {
  const mod = await import('@trystero-p2p/mqtt');
  return mod.joinRoom(cfg as never, id) as unknown as Room;
}

/** Host side: one transport per strategy (Nostr + MQTT), both attached to the engine. */
export class HostRoom {
  rooms: Room[] = [];
  constructor(private code: string, private relay?: RelaySettings) {}
  async open(onTransport: (t: HostTransport) => void) {
    const cfg = roomConfig(this.code, this.relay);
    const add = (room: Room) => {
      this.rooms.push(room);
      onTransport(roomTransport(room));
    };
    add(joinNostr(cfg, roomId(this.code)));
    try {
      add(await joinMqtt(cfg, roomId(this.code)));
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
  private hostPeer?: { room: Room; peer: string; send: (m: ClientMsg) => void };
  private fallbackTimer?: ReturnType<typeof setTimeout>;
  constructor(private code: string, private hello: () => ClientMsg, private onHost: (m: HostMsg) => void, private onStatus: (s: 'searching' | 'connected' | 'lost') => void) {}

  open() {
    const cfg = roomConfig(this.code);
    this.attach(joinNostr(cfg, roomId(this.code)));
    this.fallbackTimer = setTimeout(async () => {
      if (this.hostPeer) return;
      try {
        this.attach(await joinMqtt(cfg, roomId(this.code)));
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
  }

  send(m: ClientMsg) {
    if (this.hostPeer) this.hostPeer.send(m);
  }
  async close() {
    clearTimeout(this.fallbackTimer);
    await Promise.all(this.rooms.map((r) => r.leave().catch(() => {})));
  }
}
