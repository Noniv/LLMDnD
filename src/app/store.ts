// Client-side mirror of the host's GameState + local UI state. Never mutates game state itself.
import { create } from 'zustand';
import { applyPatches, enablePatches } from 'immer';
import type { FeedEntry, GameState, PendingRoll, RollResult, StoryPart } from '../game/types';
import type { ClientMsg, HostMsg } from '../net/protocol';
import { sfx } from './sfx';

enablePatches();

export type Toast = { id: number; text: string; tone: 'info' | 'warn' | 'error' | 'good' };
export type Conn = 'idle' | 'searching' | 'connected' | 'lost';

type ClientStore = {
  conn: Conn;
  state: GameState | null;
  you: { playerId: string; heroId?: string; isHost: boolean } | null;
  secret?: string;
  privateNotes: FeedEntry[];
  stream: { beat: number; text: string; done: boolean; parts?: StoryPart[] } | null;
  rollQueue: PendingRoll[];
  rollShow: RollResult | null; // latest roll animation to show big
  rollTapped: string | null; // the roll this player just tapped (plays the big die)
  tapRoll: (id: string | null) => void;
  recentRolls: RollResult[];
  toasts: Toast[];
  ping?: number;
  sender: ((m: ClientMsg) => void) | null;
  send: (m: ClientMsg) => void;
  onHost: (m: HostMsg) => void;
  setConn: (c: Conn) => void;
  toast: (text: string, tone?: Toast['tone']) => void;
  dismissRoll: () => void;
  reset: () => void;
};

let tid = 0;
export const useClient = create<ClientStore>((set, get) => ({
  conn: 'idle',
  state: null,
  you: null,
  privateNotes: [],
  stream: null,
  rollQueue: [],
  rollShow: null,
  rollTapped: null,
  tapRoll: (id) => set({ rollTapped: id }),
  recentRolls: [],
  toasts: [],
  sender: null,
  send: (m) => get().sender?.(m),
  setConn: (c) => set({ conn: c }),
  toast: (text, tone = 'info') => {
    const id = ++tid;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, tone }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), tone === 'warn' || tone === 'error' ? 5200 : 3600);
  },
  dismissRoll: () => set({ rollShow: null, rollTapped: null }),
  reset: () => set({ conn: 'idle', state: null, you: null, privateNotes: [], stream: null, rollQueue: [], rollShow: null, rollTapped: null, recentRolls: [], toasts: [], sender: null, secret: undefined }),
  onHost: (m) => {
    const s = get();
    switch (m.t) {
      case 'snapshot':
        set({ state: m.state, you: m.you, privateNotes: m.priv.notes, secret: m.priv.secret ?? s.secret, conn: 'connected' });
        break;
      case 'patch': {
        if (!s.state) return get().send({ t: 'needSnapshot', v: 1 });
        if (m.seq !== s.state.seq + 1) {
          if (m.seq <= s.state.seq) return; // stale
          return get().send({ t: 'needSnapshot', v: 1 });
        }
        try {
          const next = applyPatches(s.state, m.patches) as GameState;
          const meId = s.you?.playerId;
          const me = next.players.find((p) => p.playerId === meId);
          const prevMe = s.state.heroes.find((h) => h.id === s.you?.heroId);
          const heroId = me?.heroId;
          const nowMe = next.heroes.find((h) => h.id === heroId);
          if (prevMe && nowMe && nowMe.hp.cur < prevMe.hp.cur) { sfx.hurt(); navigator.vibrate?.(40); }
          // new beat landed: clear stream
          const lastPrev = s.state.feed.at(-1)?.id;
          const lastNext = next.feed.at(-1)?.id;
          set({ state: next, you: s.you ? { ...s.you, heroId } : s.you, ...(lastPrev !== lastNext ? { stream: null } : {}) });
          if (lastPrev !== lastNext && next.feed.at(-1)?.kind === 'beat') {
            sfx.page();
            const fe = next.feed.at(-1);
            if (fe?.kind === 'beat' && nowMe && fe.narration.includes(nowMe.name)) { navigator.vibrate?.(30); }
          }
        } catch {
          get().send({ t: 'needSnapshot', v: 1 });
        }
        break;
      }
      case 'dmStream':
        set({ stream: { beat: m.beat, text: m.text, done: !!m.done, parts: m.parts } });
        break;
      case 'private':
        if (m.secret) set({ secret: m.secret });
        if (m.entry.kind === 'private') {
          set({ privateNotes: [...s.privateNotes, m.entry] });
          sfx.chime();
          navigator.vibrate?.(30);
        }
        break;
      case 'rollReq':
        set({ rollQueue: [...s.rollQueue.filter((r) => r.id !== m.roll.id), m.roll] });
        sfx.chime();
        break;
      case 'rollRes': {
        // only a roll the player tapped plays the big die; everything else shows as a chip in the story
        const show = m.roll.id === s.rollTapped;
        set({ rollQueue: s.rollQueue.filter((r) => r.id !== m.roll.id), recentRolls: [...s.recentRolls.slice(-20), m.roll], ...(show ? { rollShow: m.roll } : {}) });
        break;
      }
      case 'toast':
        get().toast(m.text, m.tone === 'warn' ? 'warn' : m.tone === 'error' ? 'error' : 'info');
        if (m.tone === 'warn') sfx.deny();
        break;
      case 'control':
        if (m.kind === 'kick') { get().toast('—', 'warn'); location.hash = '#/'; }
        break;
      case 'pong':
        set({ ping: Date.now() - m.at });
        break;
    }
  },
}));

export function myHero() {
  const { state, you } = useClient.getState();
  return state?.heroes.find((h) => h.id === you?.heroId);
}

(window as unknown as { __store?: typeof useClient }).__store = useClient; // debug/test handle
