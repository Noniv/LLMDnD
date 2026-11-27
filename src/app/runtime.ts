// Wires the host engine, the network rooms and the client store together.
import { create } from 'zustand';
import { HostEngine, LoopbackTransport, type SaveFile } from '../host/engine';
import { callDmWithRetry, callText, DEFAULT_MODEL, DEFAULT_PROVIDER } from '../dm/openrouter';
import { campaignById } from '../content';
import { ClientRoom, HostRoom, newRoomSecret, newRoomWords, type RelaySettings } from '../net/room';
import { APP_VERSION, type ClientMsg } from '../net/protocol';
import type { Settings } from '../game/types';
import { useClient } from './store';
import { putSave } from './saves';
import { msgFor } from './i18n';

const LS = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* ignore */ } },
};

export function playerId(): string {
  let id = LS.get('gt.playerId');
  if (!id) {
    id = crypto.randomUUID();
    LS.set('gt.playerId', id);
  }
  return id;
}
export const savedName = () => LS.get('gt.name') ?? '';
export const saveName = (n: string) => LS.set('gt.name', n.trim().slice(0, 24));

// API key: memory only unless "remember" is on. Never in URLs, saves or messages.
let apiKeyMem = LS.get('gt.apiKey') ?? '';
export const getApiKey = () => apiKeyMem;
/** Re-render hook for screens that depend on whether a key is set (the key itself never enters React state). */
export const useKeyVersion = create<{ v: number; ok: boolean }>(() => ({ v: 0, ok: false }));
export function markKeyChecked(ok: boolean) { useKeyVersion.setState((s) => ({ v: s.v + 1, ok })); }
export function setApiKey(k: string, remember: boolean) {
  apiKeyMem = k.trim();
  useKeyVersion.setState((s) => ({ v: s.v + 1, ok: false }));
  LS.set('gt.apiKey', remember && apiKeyMem ? apiKeyMem : null);
}
export const keyRemembered = () => !!LS.get('gt.apiKey');

export function getRelay(): RelaySettings {
  try { return JSON.parse(LS.get('gt.relay') ?? '{}'); } catch { return {}; }
}
export function setRelay(r: RelaySettings) { LS.set('gt.relay', JSON.stringify(r)); }

type ActiveHost = { saveId: string; words: string; secret: string; campaignId: string };
export const lastJoin = (): { words: string; secret?: string } | null => { try { return JSON.parse(LS.get('gt.lastJoin') ?? 'null'); } catch { return null; } };
export const activeHost = (): ActiveHost | null => { try { return JSON.parse(LS.get('gt.activeHost') ?? 'null'); } catch { return null; } };

class Runtime {
  engine: HostEngine | null = null;
  hostRoom: HostRoom | null = null;
  clientRoom: ClientRoom | null = null;
  words = '';
  secret = '';
  private wake: WakeLockSentinel | null = null;

  async startHost(o: { campaignId: string; settings: Settings; resume?: SaveFile; words?: string; secret?: string }) {
    await this.leave();
    const campaign = campaignById(o.campaignId);
    if (!campaign) throw new Error('unknown campaign');
    const lang = o.settings.narrationLang;
    const model = () => this.engine?.state.settings.model || DEFAULT_MODEL;
    const provider = () => this.engine?.state.settings.provider || DEFAULT_PROVIDER;
    const engine = new HostEngine({
      campaign,
      settings: o.settings,
      hostPlayerId: playerId(),
      resume: o.resume,
      msg: (k, p) => msgFor(this.engine?.state.settings.narrationLang ?? lang)(k, p),
      dm: (x) => callDmWithRetry({ apiKey: getApiKey(), model: model(), provider: provider(), system: x.system, user: x.user, onNarration: x.onNarration }),
      text: (x) => callText({ apiKey: getApiKey(), model: model(), provider: provider(), ...x }),
      persist: (s) => putSave(s),
      log: (...a) => console.warn('[host]', ...a),
    });
    this.engine = engine;
    (window as unknown as { __gt?: unknown }).__gt = engine; // debug handle
    this.words = o.words ?? newRoomWords();
    this.secret = o.secret ?? newRoomSecret();
    LS.set('gt.activeHost', JSON.stringify({ saveId: engine.saveId, words: this.words, secret: this.secret, campaignId: o.campaignId } satisfies ActiveHost));

    // host's own player UI over the loopback (same protocol, no network hop)
    const loop = new LoopbackTransport();
    engine.attach(loop);
    const store = useClient.getState();
    store.reset();
    const send = loop.connect('local-host', (m) => useClient.getState().onHost(m));
    useClient.setState({ sender: send, conn: 'connected' });
    send(this.hello());

    // network
    this.hostRoom = new HostRoom(this.words, this.secret, getRelay());
    void this.hostRoom.open((t) => engine.attach(t)).catch((e) => console.warn('room failed', e));
    void this.keepAwake();
    return { words: this.words, secret: this.secret };
  }

  hello(spectator = false): ClientMsg {
    return { t: 'hello', v: 1, playerId: playerId(), name: savedName() || 'Host', app: APP_VERSION, spectator };
  }

  private joining = '';
  async join(words: string, secret: string | undefined, spectator = false) {
    const id = `${words}.${secret ?? ''}`;
    if (this.joining === id) return; // StrictMode / double tap
    this.joining = id;
    await this.leave(false); // must finish before the new room opens, or it closes it
    useClient.getState().reset();
    useClient.setState({ conn: 'searching' });
    const room = new ClientRoom(
      words,
      secret,
      () => this.hello(spectator),
      (m) => useClient.getState().onHost(m),
      (s) => {
        useClient.setState({ conn: s });
        if (s === 'connected') room.send(this.hello(spectator));
      },
    );
    this.clientRoom = room;
    LS.set('gt.lastJoin', JSON.stringify({ words, secret }));
    useClient.setState({ sender: (m) => room.send(m) });
    room.open();
    this.words = words;
    void this.keepAwake();
  }

  async leave(resetJoin = true) {
    if (resetJoin) this.joining = '';
    this.engine?.dispose();
    this.engine = null;
    await this.hostRoom?.close();
    this.hostRoom = null;
    await this.clientRoom?.close();
    this.clientRoom = null;
    try { await this.wake?.release(); } catch { /* ignore */ }
    this.wake = null;
  }

  endHosting() {
    LS.set('gt.activeHost', null);
    void this.leave();
  }

  async keepAwake() {
    try {
      if ('wakeLock' in navigator && !this.wake) {
        this.wake = await navigator.wakeLock.request('screen');
        this.wake.addEventListener('release', () => { this.wake = null; });
      }
    } catch { /* not allowed (no gesture / unsupported) */ }
  }
}

export const runtime = new Runtime();
(window as unknown as { __rt?: Runtime }).__rt = runtime;
document.addEventListener('visibilitychange', () => { if (!document.hidden && (runtime.engine || runtime.clientRoom)) void runtime.keepAwake(); });
