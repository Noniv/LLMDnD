import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useClient } from '../../app/store';
import type { FeedEntry, RollResult } from '../../game/types';
import { Art } from '../../ui/Art';
import { useCampaign, type TokenRef } from '../Game';

const MOOD_COLOR: Record<string, string> = { calm: 'var(--gold)', amused: 'var(--gold)', annoyed: '#c9804a', furious: 'var(--ember)', afraid: 'var(--arcane)', sly: 'var(--verdigris)', grieving: 'var(--mist)' };

/**
 * The story, newest at the bottom. Plain text on the dark ground, no boxes.
 * Narration appears once: it streams in live while the DM writes, then the finished beat replaces the stream
 * in the same place (no second typing pass). Auto-scroll only while the reader is already at the bottom.
 */
export function Feed({ onToken }: { onToken: (t: TokenRef) => void }) {
  const { t } = useTranslation();
  const feed = useClient((s) => s.state!.feed);
  const status = useClient((s) => s.state!.beat.status);
  const dmStatus = useClient((s) => s.state!.dmStatus);
  const stream = useClient((s) => s.stream);
  const privateNotes = useClient((s) => s.privateNotes);
  const ref = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const [unseen, setUnseen] = useState(false);

  const merged: FeedEntry[] = [...feed, ...privateNotes].sort((a, b) => a.ts - b.ts);
  const busy = status === 'thinking' || status === 'resolving' || status === 'rolling';

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (atBottom.current) el.scrollTop = el.scrollHeight;
    else setUnseen(true);
  }, [merged.length, stream?.text, busy]);

  const onScroll = () => {
    const el = ref.current!;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    if (atBottom.current) setUnseen(false);
  };

  return (
    <div className="feed scroll" ref={ref} onScroll={onScroll} aria-live="polite">
      {merged.map((e) => <Entry key={e.id} e={e} onToken={onToken} />)}
      {busy && (
        <article className="beat live">
          {stream?.text ? <p className="narr">{stream.text}</p> : <p className="thinking">{dmStatus === 'slow' || dmStatus === 'error' ? t('game.tomes') : status === 'rolling' ? t('game.waitingRolls') : t('game.dmThinking')}</p>}
        </article>
      )}
      {unseen && (
        <button className="new-pill caps" onClick={() => { const el = ref.current!; el.scrollTop = el.scrollHeight; atBottom.current = true; setUnseen(false); }}>{t('game.new')}</button>
      )}
    </div>
  );
}

function Entry({ e, onToken }: { e: FeedEntry; onToken: (t: TokenRef) => void }) {
  const { t } = useTranslation();
  const state = useClient((s) => s.state)!;
  const c = useCampaign()!;
  if (e.kind === 'previously')
    return (
      <article className="beat previously">
        <span className="caps lbl">{t('game.previously')}</span>
        <p className="narr">{e.text}</p>
      </article>
    );
  if (e.kind === 'system') return e.text ? <p className="system-line">{e.text}</p> : null;
  if (e.kind === 'private')
    return (
      <article className="beat private">
        <span className="caps lbl">{t('game.privateNote')}</span>
        <p>{e.text}</p>
      </article>
    );
  const heroName = (id: string) => state.heroes.find((h) => h.id === id)?.name ?? '';
  return (
    <article className="beat">
      {e.inputs.length > 0 && (
        <ul className="beat-inputs">
          {e.inputs.map((i, k) => (
            <li key={k}><b>{heroName(i.heroId)}</b> {i.kind === 'say' ? (state.settings.narrationLang === 'pl' ? `„${i.text}”` : `“${i.text}”`) : i.text}</li>
          ))}
        </ul>
      )}
      <p className="narr">{e.narration}</p>
      {e.npcLines.map((l, k) => {
        const npc = c.npcs.find((n) => n.id === l.npcId);
        if (!npc) return null;
        return (
          <div key={k} className="npc-line" style={{ ['--mood' as string]: MOOD_COLOR[l.mood] ?? 'var(--gold)' }}>
            <button className="npc-face" onClick={() => onToken({ kind: 'npc', id: npc.id })} aria-label={npc.name}>
              <Art id={npc.portrait} kind="portrait" label={npc.name} />
            </button>
            <p><span className="npc-name smallcaps">{npc.name}</span> {l.line}</p>
          </div>
        );
      })}
      {e.rolls.length > 0 && <div className="rolls">{e.rolls.map((r) => <RollChip key={r.id} r={r} />)}</div>}
      {e.toasts.length > 0 && (
        <p className="fx">
          {e.toasts.map((x, k) => <span key={k} className={`fx-${x.kind}`}>{x.text}</span>)}
        </p>
      )}
    </article>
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
