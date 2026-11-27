import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useClient } from '../app/store';
import { runtime, activeHost, lastJoin } from '../app/runtime';
import { campaignById } from '../content';
import { L, hpState } from '../game/rules';
import type { Enemy, Hero, Lang } from '../game/types';
import { Art } from '../ui/Art';
import { Icon, Medallion, Sigil } from '../ui/kit';
import { Feed } from './game/Feed';
import { Composer } from './game/Composer';
import { HeroTab, PartyTab, MapTab, JournalTab } from './game/Tabs';
import { RollModal, TokenSheet, GmPanel, XCardConfirm, Overlays } from './game/Modals';
import { Epilogue } from './Epilogue';
import { go } from '../app/App';
import { sfx } from '../app/sfx';

export type TabId = 'story' | 'hero' | 'party' | 'map' | 'journal';
export type TokenRef = { kind: 'npc'; id: string } | { kind: 'enemy'; id: string };

export function useLang(): Lang {
  const { i18n } = useTranslation();
  return i18n.language === 'pl' ? 'pl' : 'en';
}
export function useCampaign() {
  const id = useClient((s) => s.state?.campaignId);
  const lang = useClient((s) => s.state?.settings.narrationLang ?? 'en');
  return id ? campaignById(id, lang) : undefined;
}
export function useMe(): Hero | undefined {
  const heroId = useClient((s) => s.you?.heroId);
  return useClient((s) => s.state?.heroes.find((h) => h.id === heroId));
}

export const dispColor = (d: number) => (d <= -2 ? 'var(--ember)' : d >= 2 ? 'var(--verdigris)' : d < 0 ? '#c9804a' : d > 0 ? '#8fb07a' : 'var(--gold)');
export const hpColor = (e: Enemy) => ({ unhurt: 'var(--gold)', wounded: '#d9a35a', bloodied: '#c9704a', neardeath: 'var(--ember)', down: 'var(--mist)' })[hpState(e)];

export function Game() {
  const { t } = useTranslation();
  const state = useClient((s) => s.state);
  const conn = useClient((s) => s.conn);
  const you = useClient((s) => s.you);
  const c = useCampaign();
  const [tab, setTab] = useState<TabId>('story');
  const [token, setToken] = useState<TokenRef | null>(null);
  const [gm, setGm] = useState(false);
  const [xcard, setXcard] = useState(false);
  const [draft, setDraft] = useState<{ text: string; mode?: 'say' | 'do' | 'ask'; nonce: number } | null>(null);

  useEffect(() => {
    // a reloaded host lands here with no state: offer to restore the table from IndexedDB
    if (!state && conn === 'idle') {
      const lj = lastJoin();
      if (activeHost()) go('lobby');
      else if (lj) location.hash = `#j=${lj.code}`;
      else go('');
    }
    if (state?.phase === 'lobby') go(you?.isHost ? 'lobby' : 'join');
  }, [state, conn, you?.isHost]);

  if (!state || !c) return <main className="screen center-col"><Sigil seed="wait" size={160} spin /></main>;
  if (state.phase === 'ended') return <Epilogue />;

  const isHost = !!you?.isHost && !!runtime.engine;
  const toStory = (text: string, mode: 'say' | 'do' = 'do') => { setTab('story'); setDraft({ text, mode, nonce: Date.now() }); };

  return (
    <main className={`game ${state.combat.active ? 'in-combat' : ''}`} data-mood={state.scene.mood}>
      <SceneBand onToken={setToken} onXcard={() => setXcard(true)} onGm={isHost ? () => setGm(true) : undefined} />

      <section className="game-body">
        {tab === 'story' && <Feed onToken={setToken} />}
        {tab === 'hero' && <HeroTab onDraft={toStory} onUsed={() => setTab('story')} />}
        {tab === 'party' && <PartyTab />}
        {tab === 'map' && <MapTab />}
        {tab === 'journal' && <JournalTab />}
      </section>

      {tab === 'story' && <Composer draft={draft} onOpenHero={() => setTab('hero')} />}

      <nav className="tabs" role="tablist">
        {(['story', 'hero', 'party', 'map', 'journal'] as TabId[]).map((id) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => { sfx.tap(); setTab(id); }}>
            <Icon name={id} size={20} />
            <span>{t(`tab.${id}`)}</span>
          </button>
        ))}
      </nav>

      <RollModal />
      {token && <TokenSheet token={token} onClose={() => setToken(null)} onAction={(text, mode) => { setToken(null); toStory(text, mode); }} />}
      {gm && isHost && <GmPanel onClose={() => setGm(false)} />}
      {xcard && <XCardConfirm onClose={() => setXcard(false)} />}
      <Overlays />
    </main>
  );
}

/** Fixed-height scene band: art, place name, who is here. It never resizes, so the feed never jumps. */
function SceneBand({ onToken, onXcard, onGm }: { onToken: (t: TokenRef) => void; onXcard: () => void; onGm?: () => void }) {
  const { t } = useTranslation();
  const state = useClient((s) => s.state)!;
  const c = useCampaign()!;
  const node = c.nodes.find((n) => n.id === state.scene.locationId)!;
  const lang = state.settings.narrationLang;
  const npcs = state.scene.present.map((id) => c.npcs.find((n) => n.id === id)).filter(Boolean) as typeof c.npcs;
  const enemies = state.enemies.filter((e) => e.status === 'active');
  const act = ['I', 'II', 'III', 'IV'][state.clock.act - 1];
  return (
    <header className="scene-band" aria-label={L(node.name, lang)}>
      <div className="band-art" key={node.art}>
        <Art id={node.art} kind="plate" label={L(node.name, lang)} />
      </div>
      <div className="band-shade" />
      <div className="band-top">
        <span className="band-act caps" title={t('game.actOf', { n: state.clock.act })}>{act}</span>
        <span className="band-place smallcaps">{L(node.name, lang)}</span>
        <button className="icon-btn band-btn" onClick={onXcard} aria-label={t('game.xcard')} title={t('game.xcard')}><Icon name="xcard" size={20} /></button>
        {onGm && <button className="icon-btn band-btn gold" onClick={onGm} aria-label={t('gm.title')} title={t('gm.title')}><Icon name="crown" size={20} /></button>}
      </div>
      {(npcs.length > 0 || enemies.length > 0) && (
        <div className="band-tokens">
          {npcs.map((n) => {
            const st = state.npcs[n.id];
            return (
              <Medallion key={n.id} size={38} ring={(st.disposition + 3) / 6} ringColor={dispColor(st.disposition)} dim={!st.alive} onClick={() => onToken({ kind: 'npc', id: n.id })} title={n.name} label={t('scene.npcToken', { name: n.name })}>
                <Art id={n.portrait} kind="portrait" label={n.name} />
              </Medallion>
            );
          })}
          {enemies.map((e) => (
            <Medallion key={e.id} size={38} ring={e.hp.cur / e.hp.max} ringColor={hpColor(e)} onClick={() => onToken({ kind: 'enemy', id: e.id })} title={`${e.name} · ${t(`hp.${hpState(e)}`)}`} label={`${e.name}, ${t(`hp.${hpState(e)}`)}`}>
              <Art id={e.art} kind="token" label={e.name} />
            </Medallion>
          ))}
        </div>
      )}
    </header>
  );
}
