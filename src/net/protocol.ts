import type { Patch } from 'immer';
import type { FeedEntry, GameState, IntentKind, PendingRoll, RollResult, StoryPart } from '../game/types';

export const PROTOCOL_V = 1;
export const APP_VERSION = '0.1.0';

export type ClientMsg =
  | { t: 'hello'; v: 1; playerId: string; name: string; app: string; spectator?: boolean }
  | { t: 'claim'; v: 1; heroId: string | null }
  | { t: 'ready'; v: 1; ready: boolean }
  | { t: 'intent'; v: 1; kind: IntentKind; text: string; targetId?: string; abilityId?: string; itemId?: string }
  | { t: 'roll'; v: 1; rollId: string }
  | { t: 'xcard'; v: 1 }
  | { t: 'needSnapshot'; v: 1 }
  | { t: 'ping'; v: 1; at: number };

export type PrivateData = { secret?: string; notes: FeedEntry[] };

export type HostMsg =
  | { t: 'snapshot'; v: 1; seq: number; state: GameState; you: { playerId: string; heroId?: string; isHost: boolean }; priv: PrivateData }
  | { t: 'patch'; v: 1; seq: number; patches: Patch[] }
  | { t: 'dmStream'; v: 1; beat: number; text: string; done?: boolean; parts?: StoryPart[] }
  | { t: 'private'; v: 1; entry: FeedEntry; secret?: string }
  | { t: 'rollReq'; v: 1; roll: PendingRoll }
  | { t: 'rollRes'; v: 1; roll: RollResult }
  | { t: 'control'; v: 1; kind: 'pause' | 'resume' | 'end' | 'kick' | 'hostAway' }
  | { t: 'toast'; v: 1; text: string; tone?: 'info' | 'warn' | 'error' }
  | { t: 'pong'; v: 1; at: number };

/** Transport the host engine uses; implemented by the Trystero room and by the in-memory loopback. */
export interface HostTransport {
  onMessage(cb: (peer: string, msg: ClientMsg) => void): void;
  onPeerLeave(cb: (peer: string) => void): void;
  send(peer: string, msg: HostMsg): void;
  broadcast(msg: HostMsg): void;
}
