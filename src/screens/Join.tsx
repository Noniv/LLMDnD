import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useClient } from '../app/store';
import { runtime, savedName, saveName, lastJoin } from '../app/runtime';
import { parseJoinHash } from '../net/room';
import { campaignById } from '../content';
import { Button, Divider, Frame, Sigil } from '../ui/kit';
import { TopBar } from './common';
import { HeroPicker } from './HeroPicker';
import { Seats } from './Lobby';
import { go } from '../app/App';

export function Join() {
  const { t, i18n } = useTranslation();
  const target = parseJoinHash(location.hash);
  const [name, setName] = useState(savedName());
  const [started, setStarted] = useState(false);
  const [slow, setSlow] = useState(false);
  const conn = useClient((s) => s.conn);
  const state = useClient((s) => s.state);
  const you = useClient((s) => s.you);
  const lang = i18n.language === 'pl' ? 'pl' : 'en';

  useEffect(() => {
    if (state?.phase === 'play' && you?.heroId) go('game');
  }, [state?.phase, you?.heroId]);
  useEffect(() => {
    if (!started || conn === 'connected') return;
    const tm = setTimeout(() => setSlow(true), 15000);
    return () => clearTimeout(tm);
  }, [started, conn]);

  useEffect(() => {
    // a returning player (same room, known name) rejoins without another tap
    const lj = lastJoin();
    if (target && lj && lj.words === target.words && lj.secret === target.secret && savedName() && !started) start();
  }, []); // eslint-disable-line

  if (!target) return null;
  function start() {
    if (!target) return;
    saveName(name || 'Wanderer');
    setStarted(true);
    setSlow(false);
    void runtime.join(target.words, target.secret);
  }

  if (!started)
    return (
      <main className="screen">
        <TopBar title={t('join.title')} onBack={() => go('')} />
        <div className="center-col pad">
          <Sigil seed={target.words} size={170} spin />
          <div className="room-words caps">{target.words.split('-').join(' · ')}</div>
          <Frame className="pad" style={{ width: '100%' }}>
            <label className="lbl" htmlFor="name">{t('join.name')}</label>
            <input id="name" className="field" autoFocus value={name} maxLength={24} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && start()} placeholder={t('join.namePh')} />
            <div style={{ height: 14 }} />
            <Button variant="primary" block disabled={!name.trim()} onClick={start}>{t('join.enter')}</Button>
          </Frame>
        </div>
      </main>
    );

  if (conn !== 'connected' || !state)
    return (
      <main className="screen">
        <TopBar title={t('join.title')} onBack={() => { void runtime.leave(); go(''); }} />
        <div className="center-col pad">
          <Sigil seed={target.words} size={200} spin className="searching" />
          {!slow ? (
            <p className="center">{t('join.searching')}</p>
          ) : (
            <Frame className="pad fade-in">
              <h3 className="smallcaps ember">{t('join.cantReach')}</h3>
              <ol className="fixes">
                <li>{t('join.fixWifi')}</li>
                <li>{t('join.fixVpn')}</li>
                <li>{t('join.fixRelay')}</li>
              </ol>
              <Button block onClick={start}>{t('join.retry')}</Button>
            </Frame>
          )}
        </div>
      </main>
    );

  const c = campaignById(state.campaignId);
  const mine = state.heroes.find((h) => h.id === you?.heroId);
  const me = state.players.find((p) => p.playerId === you?.playerId);
  return (
    <main className="screen">
      <TopBar title={c?.meta.title[lang]} onBack={() => { void runtime.leave(); go(''); }} />
      <div className="scroll lobby">
        {state.phase === 'play' && !mine && <p className="hint center pad-x">{t('join.lateJoin')}</p>}
        <Seats />
        <h3 className="section-h caps">{t('join.pickHero')}</h3>
        <HeroPicker />
        {mine && (
          <div className="pad-x">
            <Button variant={me?.ready ? 'ghost' : 'primary'} block onClick={() => useClient.getState().send({ t: 'ready', v: 1, ready: !me?.ready })}>
              {me?.ready ? t('join.notReady') : t('join.ready')}
            </Button>
          </div>
        )}
        {c && (
          <Frame className="pad waiting-card">
            <p className="opening">“{c.meta.opening[lang]}”</p>
            <Divider variant="eye" />
            <HowToPlay />
          </Frame>
        )}
      </div>
    </main>
  );
}

export function HowToPlay() {
  const { t } = useTranslation();
  const [i, setI] = useState(0);
  const tips = [t('howto.tip1'), t('howto.tip2'), t('howto.tip3')];
  return (
    <div className="howto" onClick={() => setI((i + 1) % tips.length)}>
      <span className="caps lbl">{t('howto.title')} · {i + 1}/3</span>
      <p key={i} className="fade-in">{tips[i]}</p>
    </div>
  );
}
