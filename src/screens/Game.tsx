import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useClient } from '../app/store';
import { runtime, activeHost, lastJoin } from '../app/runtime';
import { campaignById } from '../content';
import { L, hpState } from '../game/rules';
import type { Enemy, Hero, Lang } from '../game/types';
import { Art } from '../ui/Art';
import { Icon, Medallion, Sigil, ThreatEyes } from '../ui/kit';
import { LangSwitch } from './common';
import { Feed } from './game/Feed';
import { Composer, HeroStrip } from './game/Composer';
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
  return id ? campaignById(id) : undefined;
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
  const [scrolledUp, setScrolledUp] = useState(false);
  const [typing, setTyping] = useState(false);
  const collapsed = scrolledUp || typing;
  const [draft, setDraft] = useState<{ text: string; mode?: 'say' | 'do' | 'ask'; nonce: number } | null>(null);

  useEffect(() => {
    // a reloaded host lands here with no state: offer to restore the table from IndexedDB
    if (!state && conn === 'idle') {
      const lj = lastJoin();
      if (activeHost()) go('lobby');
      else if (lj) location.hash = `#j=${lj.words}${lj.secret ? '.' + lj.secret : ''}`;
      else go('');
    }
    if (state?.phase === 'lobby') go(you?.isHost ? 'lobby' : 'join');
  }, [state, conn, you?.isHost]);

  if (!state || !c) return <main className="screen center-col"><Sigil seed="wait" size={160} spin /></main>;
  if (state.phase === 'ended') return <Epilogue />;

  const isHost = !!you?.isHost && !!runtime.engine;
  const act = c.acts.find((a) => a.n === state.clock.act)!;
  const elapsed = state.clock.playMs / 60000;

  return (
    <main className={`game ${state.combat.active ? 'in-combat' : ''}`} data-mood={state.scene.mood}>
      <header className="game-top">
        <div className="act-ring" title={t('game.actOf', { n: state.clock.act })} aria-label={t('game.actOf', { n: state.clock.act })}>
          <Sigil seed={c.meta.id} size={36} progress={Math.min(1, elapsed / 120)} />
          <span className="caps act-num">{['I', 'II', 'III', 'IV'][state.clock.act - 1]}</span>
        </div>
        <div className="game-top-title">
          <span className="smallcaps">{L(act.title, state.settings.narrationLang)}</span>
          <span className="mist num small">{Math.floor(elapsed)}′ · {t('game.beat', { n: state.beat.n })}</span>
        </div>
        <button className="icon-btn xcard-btn" onClick={() => setXcard(true)} aria-label={t('game.xcard')} title={t('game.xcard')}><Icon name="xcard" /></button>
        {isHost && <button className="icon-btn crown" onClick={() => setGm(true)} aria-label={t('gm.title')} title={t('gm.title')}><Icon name="crown" /></button>}
        <LangSwitch />
      </header>

      {tab === 'story' && <ScenePlate collapsed={collapsed} onToken={setToken} />}

      <section className="game-body">
        {tab === 'story' && <Feed onScrolled={setScrolledUp} onToken={setToken} />}
        {tab === 'hero' && <HeroTab onUse={(text) => { setTab('story'); setDraft({ text, mode: 'do', nonce: Date.now() }); }} />}
        {tab === 'party' && <PartyTab />}
        {tab === 'map' && <MapTab />}
        {tab === 'journal' && <JournalTab />}
      </section>

      {tab === 'story' && (
        <>
          <HeroStrip onOpen={() => setTab('hero')} />
          <Composer draft={draft} onTarget={setToken} onFocusChange={setTyping} />
        </>
      )}

      <nav className="tabs" role="tablist">
        {(['story', 'hero', 'party', 'map', 'journal'] as TabId[]).map((id) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => { sfx.tap(); setTab(id); }}>
            <Icon name={id} size={22} />
            <span>{t(`tab.${id}`)}</span>
          </button>
        ))}
      </nav>

      <RollModal />
      {token && <TokenSheet token={token} onClose={() => setToken(null)} onAction={(text, mode) => { setToken(null); setTab('story'); setDraft({ text, mode, nonce: Date.now() }); }} />}
      {gm && isHost && <GmPanel onClose={() => setGm(false)} />}
      {xcard && <XCardConfirm onClose={() => setXcard(false)} />}
      <Overlays />
    </main>
  );
}

function ScenePlate({ collapsed, onToken }: { collapsed: boolean; onToken: (t: TokenRef) => void }) {
  const { t } = useTranslation();
  const state = useClient((s) => s.state)!;
  const c = useCampaign()!;
  const node = c.nodes.find((n) => n.id === state.scene.locationId)!;
  const lang = state.settings.narrationLang;
  const npcs = state.scene.present.map((id) => c.npcs.find((n) => n.id === id)).filter(Boolean) as typeof c.npcs;
  const enemies = state.enemies.filter((e) => e.status === 'active');
  const [prevArt, setPrevArt] = useState(node.art);
  const [fadeKey, setFadeKey] = useState(0);
  const cur = useRef(node.art);
  useEffect(() => {
    if (cur.current !== node.art) {
      setPrevArt(cur.current);
      cur.current = node.art;
      setFadeKey((k) => k + 1);
    }
  }, [node.art]);
  return (
    <section className={`scene-plate ${collapsed ? 'collapsed' : ''}`} aria-label={L(node.name, lang)}>
      <div className="plate-art">
        {fadeKey > 0 && <div className="plate-layer old" key={`o${fadeKey}`}><Art id={prevArt} kind="plate" /></div>}
        <div className="plate-layer new" key={`n${fadeKey}`}><Art id={node.art} kind="plate" label={L(node.name, lang)} /></div>
        <div className="plate-vignette" />
      </div>
      <div className="plate-info">
        <span className="smallcaps plate-name">{L(node.name, lang)}</span>
        <ThreatEyes n={state.scene.threat} />
      </div>
      <div className="tokens">
        {npcs.map((n) => {
          const st = state.npcs[n.id];
          return (
            <Medallion key={n.id} size={collapsed ? 34 : 50} ring={(st.disposition + 3) / 6} ringColor={dispColor(st.disposition)} dim={!st.alive} onClick={() => onToken({ kind: 'npc', id: n.id })} title={n.name} label={t('scene.npcToken', { name: n.name })}>
              <Art id={n.portrait} kind="portrait" label={n.name} />
            </Medallion>
          );
        })}
        {enemies.map((e) => (
          <Medallion key={e.id} size={collapsed ? 34 : 50} ring={e.hp.cur / e.hp.max} ringColor={hpColor(e)} onClick={() => onToken({ kind: 'enemy', id: e.id })} title={`${e.name} · ${t(`hp.${hpState(e)}`)}`} label={`${e.name}, ${t(`hp.${hpState(e)}`)}`}>
            <Art id={e.art} kind="token" label={e.name} />
          </Medallion>
        ))}
      </div>
    </section>
  );
}
