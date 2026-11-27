import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useClient } from '../../app/store';
import type { FeedEntry, RollResult } from '../../game/types';
import { Art } from '../../ui/Art';
import { Divider, Frame, Medallion, Seal } from '../../ui/kit';
import { useCampaign, type TokenRef } from '../Game';

const MOOD_COLOR: Record<string, string> = { calm: 'var(--gold)', amused: 'var(--gold)', annoyed: '#c9804a', furious: 'var(--ember)', afraid: 'var(--arcane)', sly: 'var(--verdigris)', grieving: 'var(--mist)' };

export function Feed({ onScrolled, onToken }: { onScrolled: (b: boolean) => void; onToken: (t: TokenRef) => void }) {
  const { t } = useTranslation();
  const feed = useClient((s) => s.state!.feed);
  const status = useClient((s) => s.state!.beat.status);
  const dmStatus = useClient((s) => s.state!.dmStatus);
  const stream = useClient((s) => s.stream);
  const privateNotes = useClient((s) => s.privateNotes);
  const ref = useRef<HTMLDivElement>(null);
  const [stick, setStick] = useState(true);
  const [unseen, setUnseen] = useState(false);
  const lastId = feed.at(-1)?.id;

  const merged: FeedEntry[] = [...feed, ...privateNotes].sort((a, b) => a.ts - b.ts);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (stick) el.scrollTop = el.scrollHeight;
    else setUnseen(true);
  }, [lastId, stream?.text, privateNotes.length, status]); // eslint-disable-line

  const onScroll = () => {
    const el = ref.current!;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    setStick(atBottom);
    if (atBottom) setUnseen(false);
    // the plate folds away only while the reader scrolls back through history
    onScrolled(!atBottom);
  };

  const thinking = status === 'thinking' || status === 'resolving';
  return (
    <div className="feed scroll" ref={ref} onScroll={onScroll} aria-live="polite">
      {merged.map((e, i) => (
        <FeedCard key={e.id} e={e} latest={e.id === lastId && i === merged.length - 1} onToken={onToken} />
      ))}
      {(thinking || status === 'rolling') && (
        <Frame variant="card" className="beat-card streaming">
          {stream?.text ? <p className="narration">{stream.text}<span className="caret" /></p> : (
            <div className="quill-wait"><QuillSigils /><span className="mist">{dmStatus === 'slow' || dmStatus === 'error' ? t('game.tomes') : status === 'rolling' ? t('game.waitingRolls') : t('game.dmThinking')}</span></div>
          )}
        </Frame>
      )}
      {unseen && !stick && (
        <button className="new-pill caps" onClick={() => { const el = ref.current!; el.scrollTop = el.scrollHeight; setStick(true); setUnseen(false); }}>{t('game.new')}</button>
      )}
    </div>
  );
}

function QuillSigils() {
  return (
    <svg width="80" height="28" viewBox="0 0 80 28" className="quill-anim" aria-hidden>
      <path d="M4 20 c6 -10 10 6 16 -2 s8 -8 12 0 s10 6 14 -4 s8 4 12 2 s8 -6 14 0" fill="none" stroke="var(--gold)" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function Typewriter({ text, animate }: { text: string; animate: boolean }) {
  const [n, setN] = useState(animate ? 0 : text.length);
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => {
    if (!animate || reduce) { setN(text.length); return; }
    const start = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(text.length, Math.floor(((t - start) / 1000) * 45));
      setN(k);
      if (k < text.length) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [text, animate, reduce]);
  return (
    <p className="narration" onClick={() => setN(text.length)}>
      {text.slice(0, n)}
      {n < text.length && <span className="caret" />}
    </p>
  );
}

function FeedCard({ e, latest, onToken }: { e: FeedEntry; latest: boolean; onToken: (t: TokenRef) => void }) {
  const { t } = useTranslation();
  const state = useClient((s) => s.state)!;
  const stream = useClient((s) => s.stream);
  const c = useCampaign()!;
  if (e.kind === 'previously')
    return (
      <Frame className="beat-card previously">
        <span className="caps lbl">{t('game.previously')}</span>
        <p className="narration">{e.text}</p>
      </Frame>
    );
  if (e.kind === 'system') return e.text ? <p className="system-line mist center">{e.text}</p> : null;
  if (e.kind === 'private')
    return (
      <div className="private-note">
        <span className="caps lbl arcane">{t('game.privateNote')}</span>
        <p>{e.text}</p>
      </div>
    );
  const hero = (id: string) => state.heroes.find((h) => h.id === id);
  // if this beat's narration already streamed in full, don't retype it
  const animate = latest && !(stream?.done && stream.text.length >= e.narration.length - 2) && Date.now() - e.ts < 15000;
  return (
    <article className="beat-card-wrap">
      {e.inputs.length > 0 && (
        <ul className="inputs">
          {e.inputs.map((i, k) => (
            <li key={k}><b className="smallcaps">{hero(i.heroId)?.name}</b>{t(`kind.${i.kind}`) && <span className="mist"> {t(`kind.${i.kind}`)}</span>} <span className={i.kind === 'say' ? 'said' : ''}>{i.kind === 'say' ? `“${i.text}”` : i.text}</span></li>
          ))}
        </ul>
      )}
      <Frame variant="card" className="beat-card">
        <Typewriter text={e.narration} animate={animate} />
        {e.npcLines.map((l, k) => {
          const npc = c.npcs.find((n) => n.id === l.npcId);
          if (!npc) return null;
          return (
            <div key={k} className="npc-line" style={{ ['--mood' as string]: MOOD_COLOR[l.mood] ?? 'var(--gold)' }}>
              <Medallion size={40} ring={1} ringColor={MOOD_COLOR[l.mood]} onClick={() => onToken({ kind: 'npc', id: npc.id })} title={npc.name}>
                <Art id={npc.portrait} kind="portrait" label={npc.name} />
              </Medallion>
              <div>
                <span className="smallcaps npc-name">{npc.name} <span className="mist small">· {t(`mood.${l.mood}`)}</span></span>
                <p>“{l.line}”</p>
              </div>
            </div>
          );
        })}
        {e.rolls.length > 0 && (
          <div className="roll-chips">
            {e.rolls.map((r) => <RollChip key={r.id} r={r} />)}
          </div>
        )}
        {e.toasts.length > 0 && (
          <>
            <Divider variant="plain" style={{ opacity: 0.6 }} />
            <div className="effect-toasts">
              {e.toasts.map((x, k) => (
                <span key={k} className={`fx-toast fx-${x.kind}`}><Seal size={18} tone={x.kind === 'dmg' ? 'ember' : x.kind === 'heal' ? 'verdigris' : x.kind === 'clue' || x.kind === 'quest' ? 'arcane' : 'gold'} />{x.text}</span>
              ))}
            </div>
          </>
        )}
      </Frame>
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
  const label = isEnemyAtk ? t('roll.enemyAttack', { enemy: r.reason || enemy?.name || '?', hero: h?.name }) : r.skill === 'attack' ? t('roll.attackBy', { hero: h?.name }) : `${h?.name} · ${t(`skill.${r.skill}`)}`;
  return (
    <span className={`roll-chip ${tone}`} title={r.reason}>
      <svg width="22" height="22" viewBox="0 0 100 100" aria-hidden><path d="M50 3 L91 27 L91 73 L50 97 L9 73 L9 27 Z" fill="none" stroke="currentColor" strokeWidth="6" /></svg>
      <span className="num">{r.faces.length > 1 ? `${r.faces.join('/')}→` : ''}{r.kept}{r.mod ? (r.mod > 0 ? ` + ${r.mod}` : ` − ${-r.mod}`) : ''} = {r.total}</span>
      <span className="small mist num">{r.skill === 'attack' ? t('sheet.ac') : t('roll.dc')} {r.dc}</span>
      <b className="caps small">{t(`outcome.${isEnemyAtk ? (good ? 'hit' : 'miss') : r.skill === 'attack' ? (good ? (r.outcome === 'crit' ? 'crit' : 'hit') : 'miss') : r.outcome}`)}{r.damage ? ` · ${r.damage}` : ''}</b>
      <span className="sr-only">{label}</span>
      <span className="chip-who small">{label}</span>
    </span>
  );
}
