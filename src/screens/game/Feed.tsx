import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useClient } from '../../app/store';
import type { FeedEntry, RollResult, StoryPart } from '../../game/types';
import { Art } from '../../ui/Art';
import { useCampaign, type TokenRef } from '../Game';

const MOOD_COLOR: Record<string, string> = { calm: 'var(--gold)', amused: 'var(--gold)', annoyed: '#c9804a', furious: 'var(--ember)', afraid: 'var(--arcane)', sly: 'var(--verdigris)', grieving: 'var(--mist)' };

/**
 * The story, newest at the bottom. Plain text on the dark ground, no boxes.
 * When a new turn starts, the view moves to the START of that turn and then stays still while the text
 * streams in, so the reader reads from the top instead of chasing the bottom. If the reader has scrolled
 * back to older turns, nothing moves and a "New" button appears instead.
 */
export function Feed({ onToken }: { onToken: (t: TokenRef) => void }) {
  const { t } = useTranslation();
  const feed = useClient((s) => s.state!.feed);
  const status = useClient((s) => s.state!.beat.status);
  const intents = useClient((s) => s.state!.beat.intents);
  const heroes = useClient((s) => s.state!.heroes);
  const lang = useClient((s) => s.state!.settings.narrationLang);
  const dmStatus = useClient((s) => s.state!.dmStatus);
  const stream = useClient((s) => s.stream);
  const privateNotes = useClient((s) => s.privateNotes);
  const recentRolls = useClient((s) => s.recentRolls);
  // checks rolled during the live beat (not yet part of a finished beat)
  const liveRolls = recentRolls.filter((r) => r.id.startsWith('roll') && !feed.some((f) => f.kind === 'beat' && f.rolls.some((x) => x.id === r.id)));
  const ref = useRef<HTMLDivElement>(null);
  const follow = useRef(true); // reader is keeping up with the latest turn
  const anchorTop = useRef(0); // where the view settled for the latest turn
  const desiredTop = useRef(0); // scrollTop that puts the latest turn's first line at the top
  const prevKey = useRef('');
  const [unseen, setUnseen] = useState(false);

  const merged: FeedEntry[] = [...feed, ...privateNotes.filter((n) => n.kind !== 'private' || n.text.replace(/[\s.…—–-]/g, '').length >= 3)].sort((a, b) => a.ts - b.ts);
  const busy = status === 'thinking' || status === 'resolving' || status === 'rolling';
  const lastKey = busy ? 'live' : merged.at(-1)?.id ?? '';

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !lastKey) return;
    const from = prevKey.current;
    prevKey.current = lastKey;
    // the finished turn replaces the live one in the same place: keep the reader exactly where they are
    if (from === 'live') return;
    const target = el.querySelector<HTMLElement>(`[data-key="${CSS.escape(lastKey)}"]`);
    if (!target) return;
    if (follow.current || !from) {
      desiredTop.current = Math.max(0, target.offsetTop - 12);
      el.scrollTop = desiredTop.current;
      anchorTop.current = el.scrollTop;
      setUnseen(false);
    } else setUnseen(true);
  }, [lastKey]);

  // As the current turn grows, keep moving down until its first line reaches the top, never further.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !follow.current || el.scrollTop >= desiredTop.current) return;
    el.scrollTop = desiredTop.current;
    anchorTop.current = el.scrollTop;
  }, [stream?.text, merged.length]);

  const onScroll = () => {
    const el = ref.current!;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    follow.current = nearBottom || el.scrollTop >= anchorTop.current - 40;
    if (follow.current) setUnseen(false);
  };

  const jumpToLatest = () => {
    const el = ref.current!;
    const target = el.querySelector<HTMLElement>(`[data-key="${CSS.escape(lastKey)}"]`);
    el.scrollTop = target ? Math.max(0, target.offsetTop - 12) : el.scrollHeight;
    anchorTop.current = el.scrollTop;
    follow.current = true;
    setUnseen(false);
  };

  const liveInputs = intents.filter((i) => i.kind !== 'ask');
  return (
    <div className="feed scroll" ref={ref} onScroll={onScroll} aria-live="polite">
      {merged.map((e) => <Entry key={e.id} e={e} onToken={onToken} />)}
      {busy && (
        <article className="beat live" data-key="live">
          {liveInputs.length > 0 && (
            <ul className="beat-inputs">
              {liveInputs.map((i) => (
                <li key={i.id}><b>{heroes.find((h) => h.id === i.heroId)?.name}</b> {i.kind === 'say' ? (lang === 'pl' ? `„${i.text}”` : `“${i.text}”`) : i.text}</li>
              ))}
            </ul>
          )}
          {stream?.parts?.length ? <Story parts={stream.parts} rolls={liveRolls} onToken={onToken} /> : stream?.text ? <p className="narr">{stream.text}</p> : <p className="thinking">{dmStatus === 'slow' || dmStatus === 'error' ? t('game.tomes') : status === 'rolling' ? t('game.waitingRolls') : t('game.dmThinking')}</p>}
        </article>
      )}
      {unseen && <button className="new-pill caps" onClick={jumpToLatest}>{t('game.new')}</button>}
    </div>
  );
}

function Entry({ e, onToken }: { e: FeedEntry; onToken: (t: TokenRef) => void }) {
  const { t } = useTranslation();
  const state = useClient((s) => s.state)!;
  if (e.kind === 'previously')
    return (
      <article className="beat previously" data-key={e.id}>
        <span className="caps lbl">{t('game.previously')}</span>
        <p className="narr">{e.text}</p>
      </article>
    );
  if (e.kind === 'system') return e.text ? <p className="system-line" data-key={e.id}>{e.text}</p> : null;
  if (e.kind === 'private' && e.text.replace(/[\s.…—–-]/g, '').length < 3) return null;
  if (e.kind === 'private')
    return (
      <article className="beat private" data-key={e.id}>
        <span className="caps lbl">{t('game.privateNote')}</span>
        <p>{e.text}</p>
      </article>
    );
  const heroName = (id: string) => state.heroes.find((h) => h.id === id)?.name ?? '';
  return (
    <article className="beat" data-key={e.id}>
      {e.inputs.length > 0 && (
        <ul className="beat-inputs">
          {e.inputs.map((i, k) => (
            <li key={k}><b>{heroName(i.heroId)}</b> {i.kind === 'say' ? (state.settings.narrationLang === 'pl' ? `„${i.text}”` : `“${i.text}”`) : i.text}</li>
          ))}
        </ul>
      )}
      {e.parts ? (
        <Story parts={e.parts} rolls={e.rolls} onToken={onToken} />
      ) : (
        <>
          <p className="narr">{e.narration}</p>
          {e.npcLines.map((l, k) => <NpcLine key={k} npcId={l.npcId} line={l.line} mood={l.mood} onToken={onToken} />)}
        </>
      )}
      {e.rolls.length > 0 && !e.parts?.some((p) => p.kind === 'rolls') && <div className="rolls">{e.rolls.map((r) => <RollChip key={r.id} r={r} />)}</div>}
      {e.toasts.length > 0 && (
        <p className="fx">
          {e.toasts.map((x, k) => <span key={k} className={`fx-${x.kind}`}>{x.text}</span>)}
        </p>
      )}
    </article>
  );
}

/** A beat in reading order: narration, NPC lines between it, and the roll chips where the dice fell. */
function Story({ parts, rolls, onToken }: { parts: StoryPart[]; rolls?: RollResult[]; onToken: (t: TokenRef) => void }) {
  return (
    <>
      {parts.map((p, k) =>
        p.kind === 'n' ? <p key={k} className="narr">{p.text}</p>
        : p.kind === 'npc' ? <NpcLine key={k} npcId={p.npcId} line={p.line} mood={p.mood} onToken={onToken} />
        : rolls?.length ? <div key={k} className="rolls">{rolls.map((r) => <RollChip key={r.id} r={r} />)}</div> : null,
      )}
    </>
  );
}

function NpcLine({ npcId, line, mood, onToken }: { npcId: string; line: string; mood: string; onToken: (t: TokenRef) => void }) {
  const c = useCampaign()!;
  const npc = c.npcs.find((n) => n.id === npcId);
  if (!npc) return null;
  return (
    <div className="npc-line" style={{ ['--mood' as string]: MOOD_COLOR[mood] ?? 'var(--gold)' }}>
      <button className="npc-face" onClick={() => onToken({ kind: 'npc', id: npc.id })} aria-label={npc.name}>
        <Art id={npc.portrait} kind="portrait" label={npc.name} />
      </button>
      <p><span className="npc-name smallcaps">{npc.name}</span> {line}</p>
    </div>
  );
}

export function RollChip({ r }: { r: RollResult }) {
  const { t } = useTranslation();
  const state = useClient((s) => s.state)!;
  const h = state.heroes.find((x) => x.id === r.heroId);
  const enemy = state.enemies.find((e) => e.id === r.targetId);
  const isEnemyAtk = r.id.startsWith('ea-');
  const good = r.outcome === 'crit' || r.outcome === 'success';
  const tone = isEnemyAtk ? (good ? 'ember' : 'verdigris') : r.outcome === 'cost' ? 'gold' : good ? 'verdigris' : 'ember';
  const who = isEnemyAtk ? t('roll.enemyAttack', { enemy: r.reason || enemy?.name || '?', hero: h?.name }) : r.skill === 'attack' ? t('roll.attackBy', { hero: h?.name }) : `${h?.name} · ${t(`skill.${r.skill}`)}`;
  const word = t(`outcome.${isEnemyAtk ? (good ? 'hit' : 'miss') : r.skill === 'attack' ? (good ? (r.outcome === 'crit' ? 'crit' : 'hit') : 'miss') : r.outcome}`);
  return (
    <span className={`roll ${tone}`} title={r.reason}>
      <span className="roll-who">{who}</span>
      <span className="num roll-num">{r.total}<span className="mist"> / {r.dc}</span></span>
      <b className="roll-res">{word}{r.damage ? ` · ${r.damage}` : ''}</b>
    </span>
  );
}
