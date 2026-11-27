import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import { useClient } from '../app/store';
import { runtime, activeHost, getApiKey, setApiKey, keyRemembered, getRelay, setRelay } from '../app/runtime';
import { getSave } from '../app/saves';
import { campaignById } from '../content';
import { joinLink } from '../net/room';
import { checkKey, DEFAULT_MODEL, DEFAULT_PROVIDER } from '../dm/openrouter';
import { Art } from '../ui/Art';
import { Button, Divider, Frame, Icon, Medallion, RuneRing } from '../ui/kit';
import { TopBar } from './common';
import { HeroPicker } from './HeroPicker';
import { go } from '../app/App';
import { sfx } from '../app/sfx';
import { savedName, saveName, markKeyChecked, useKeyVersion } from '../app/runtime';

export function Lobby() {
  const { t, i18n } = useTranslation();
  const state = useClient((s) => s.state);
  const [restoring, setRestoring] = useState(false);
  const ah = activeHost();


  if (!runtime.engine || !state) {
    return (
      <main className="screen center-col">
        <TopBar onBack={() => go('')} />
        <Frame className="pad" style={{ margin: 16 }}>
          <p>{t('lobby.noTable')}</p>
          {ah && (
            <Button variant="primary" block disabled={restoring} onClick={async () => {
              setRestoring(true);
              const save = await getSave(ah.saveId);
              if (save) {
                await runtime.startHost({ campaignId: save.campaignId, settings: save.state.settings, resume: save, words: ah.words, secret: ah.secret });
                if (save.state.phase === 'play') { go('game'); void runtime.engine?.resumePlay(); }
              } else {
                setRestoring(false);
                go('host');
              }
            }}>{t('lobby.restore')}</Button>
          )}
          <Button block onClick={() => go('host')}>{t('landing.host')}</Button>
        </Frame>
      </main>
    );
  }
  const c = campaignById(state.campaignId)!;
  const lang = i18n.language === 'pl' ? 'pl' : 'en';
  return (
    <main className="screen">
      <TopBar title={t('lobby.title')} onBack={() => { runtime.endHosting(); go(''); }} />
      <div className="scroll lobby" style={{ ['--tint' as string]: c.meta.accent }}>
        <Frame variant="card" className="lobby-banner">
          <div className="lobby-banner-art"><Art id={c.meta.cover} kind="cover" label={c.meta.title[lang]} /></div>
          <div className="lobby-banner-text">
            <h2 className="smallcaps">{c.meta.title[lang]}</h2>
            <p>{c.meta.pitch[lang]}</p>
            <span className="tag num">~2 h · 1–8</span>
          </div>
        </Frame>
        <RoomQr />
        <Seats />
        <NameField />
        <h3 className="section-h caps">{t('lobby.pickYours')}</h3>
        <HeroPicker />
        <TableSettings />
        <BeginBar />
      </div>
    </main>
  );
}

function NameField() {
  const { t } = useTranslation();
  const [name, setName] = useState(savedName());
  return (
    <div className="pad-x" style={{ marginTop: 12 }}>
      <label className="lbl" htmlFor="hostname">{t('join.name')}</label>
      <input id="hostname" className="field" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} onBlur={() => { saveName(name); useClient.getState().send(runtime.hello()); }} placeholder={t('join.namePh')} />
    </div>
  );
}

function RoomQr() {
  const { t } = useTranslation();
  const [svg, setSvg] = useState('');
  const link = useMemo(() => joinLink(runtime.words, runtime.secret), []);
  useEffect(() => {
    void QRCode.toString(link, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#E2B66E', light: '#00000000' } }).then(setSvg);
  }, [link]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); useClient.getState().toast(t('lobby.copied'), 'good'); } catch { /* ignore */ }
  };
  const share = async () => {
    try { await navigator.share({ title: 'Grimtable', text: t('lobby.shareText'), url: link }); } catch { void copy(); }
  };
  return (
    <section className="qr-block">
      <RuneRing size={260}>
        <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} aria-label={t('lobby.qrAlt')} role="img" />
      </RuneRing>
      <div className="room-words caps">{runtime.words.split('-').join(' · ')}</div>
      <div className="qr-actions">
        <Button small onClick={copy}><Icon name="copy" size={18} /> {t('lobby.copy')}</Button>
        {'share' in navigator && <Button small onClick={share}><Icon name="share" size={18} /> {t('lobby.share')}</Button>}
      </div>
      <p className="hint center">{t('lobby.wifiHint')}</p>
    </section>
  );
}

export function Seats() {
  const { t } = useTranslation();
  const state = useClient((s) => s.state)!;
  const seats = Array.from({ length: 8 }, (_, i) => state.players.filter((p) => !p.spectator)[i]);
  return (
    <section className="seats" aria-label={t('lobby.seats')}>
      {seats.map((p, i) => {
        const h = p?.heroId ? state.heroes.find((x) => x.id === p.heroId) : undefined;
        return (
          <div key={i} className="seat">
            <Medallion size={58} status={p?.conn} dim={!p} ring={h ? 1 : undefined} title={p?.name}>
              {h ? <Art id={h.portrait} kind="portrait" label={h.name} /> : p ? <span className="seat-initial caps">{p.name.slice(0, 1)}</span> : null}
            </Medallion>
            <span className="seat-name">{p ? (p.isHost ? '♔ ' : '') + p.name : t('lobby.empty')}</span>
          </div>
        );
      })}
    </section>
  );
}

const VEILS = ['children', 'sexual', 'animals', 'torture', 'spiders', 'drowning'] as const;

function TableSettings() {
  const { t } = useTranslation();
  const state = useClient((s) => s.state)!;
  const [open, setOpen] = useState(!getApiKey());
  const [key, setKey] = useState(getApiKey());
  const [remember, setRemember] = useState(keyRemembered());
  const [keyState, setKeyState] = useState<{ ok?: boolean; msg?: string; busy?: boolean }>({});
  const [relay, setRelayS] = useState(getRelay());
  const s = state.settings;
  const upd = (p: Partial<typeof s>) => runtime.engine?.updateSettings(p);

  const check = async () => {
    setApiKey(key, remember);
    setKeyState({ busy: true });
    const r = await checkKey(key.trim());
    markKeyChecked(r.ok);
    setKeyState({ ok: r.ok, msg: r.ok ? (r.remaining == null ? t('settings.keyOkNoLimit') : t('settings.keyOk', { n: r.remaining.toFixed(2) })) : t('settings.keyBad') });
    if (r.ok) sfx.success(); else sfx.deny();
  };
  useEffect(() => { if (key && keyState.ok === undefined) void check(); }, []); // eslint-disable-line

  return (
    <Frame className="settings">
      <button className="settings-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="caps">{t('settings.title')}</span>
        <span className={keyState.ok ? 'verdigris' : 'ember'}>{keyState.ok ? '●' : '○'}</span>
      </button>
      {open && (
        <div className="settings-body fade-in">
          <label className="lbl" htmlFor="key">{t('settings.apiKey')}</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input id="key" className="field" type="password" autoComplete="off" value={key} onChange={(e) => { setKey(e.target.value); setKeyState({}); }} placeholder="sk-or-…" />
            <Button small onClick={check} disabled={!key || keyState.busy}>{t('settings.check')}</Button>
          </div>
          {keyState.msg && <p className={`hint ${keyState.ok ? 'verdigris' : 'ember'}`}>{keyState.msg}</p>}
          <label className="checkline"><input type="checkbox" checked={remember} onChange={(e) => { setRemember(e.target.checked); setApiKey(key, e.target.checked); }} /> {t('settings.remember')}</label>
          <p className="hint">{t('settings.keyPrivacy')}</p>
          <Divider />
          <label className="lbl">{t('settings.narration')}</label>
          <div className="toggle">
            <button className={s.narrationLang === 'en' ? 'on' : ''} onClick={() => upd({ narrationLang: 'en' })}>English</button>
            <button className={s.narrationLang === 'pl' ? 'on' : ''} onClick={() => upd({ narrationLang: 'pl' })}>Polski</button>
          </div>
          <label className="lbl" style={{ marginTop: 12 }}>{t('settings.tone')}</label>
          <div className="toggle">
            <button className={s.tone === 'grim' ? 'on' : ''} onClick={() => upd({ tone: 'grim' })}>{t('settings.toneGrim')}</button>
            <button className={s.tone === 'humour' ? 'on' : ''} onClick={() => upd({ tone: 'humour' })}>{t('settings.toneHumour')}</button>
          </div>
          <label className="lbl" style={{ marginTop: 12 }}>{t('settings.gore')}</label>
          <div className="toggle">
            {(['low', 'medium', 'high'] as const).map((g) => <button key={g} className={s.gore === g ? 'on' : ''} onClick={() => upd({ gore: g })}>{t(`settings.gore_${g}`)}</button>)}
          </div>
          <label className="lbl" style={{ marginTop: 12 }}>{t('settings.veils')}</label>
          <div className="veils">
            {VEILS.map((v) => {
              const label = t(`veil.${v}`);
              const on = s.veils.includes(label) || s.veils.includes(v);
              return (
                <button key={v} className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => upd({ veils: on ? s.veils.filter((x) => x !== label && x !== v) : [...s.veils, v] })}>
                  {on ? '✕ ' : ''}{label}
                </button>
              );
            })}
          </div>
          <details className="advanced">
            <summary className="caps">{t('settings.advanced')}</summary>
            <label className="lbl" htmlFor="model">{t('settings.model')}</label>
            <input id="model" className="field" value={s.model} onChange={(e) => upd({ model: e.target.value || DEFAULT_MODEL })} />
            <label className="lbl" htmlFor="prov" style={{ marginTop: 8 }}>{t('settings.provider')}</label>
            <input id="prov" className="field" value={s.provider} onChange={(e) => upd({ provider: e.target.value || DEFAULT_PROVIDER })} />
            <label className="lbl" style={{ marginTop: 12 }}>{t('settings.turn')}</label>
            <input className="field" placeholder="turn:host:3478" value={relay.turnUrl ?? ''} onChange={(e) => setRelayS({ ...relay, turnUrl: e.target.value })} onBlur={() => setRelay(relay)} />
            <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
              <input className="field" placeholder={t('settings.turnUser')} value={relay.turnUser ?? ''} onChange={(e) => setRelayS({ ...relay, turnUser: e.target.value })} onBlur={() => setRelay(relay)} />
              <input className="field" type="password" placeholder={t('settings.turnCred')} value={relay.turnCred ?? ''} onChange={(e) => setRelayS({ ...relay, turnCred: e.target.value })} onBlur={() => setRelay(relay)} />
            </div>
            <p className="hint">{t('settings.turnHint')}</p>
          </details>
        </div>
      )}
    </Frame>
  );
}

function BeginBar() {
  const { t } = useTranslation();
  const state = useClient((s) => s.state)!;
  const [busy, setBusy] = useState(false);
  const can = runtime.engine?.canBegin();
  const keyOk = useKeyVersion((s) => s.ok) && !!getApiKey();
  const reason = !keyOk ? t('lobby.needKey') : can?.reason ? t(can.reason) : '';
  const n = state.heroes.filter((h) => h.playerId).length;
  return (
    <div className="begin-bar">
      <p className="hint center">{reason || t('lobby.heroesReady', { count: n })}</p>
      <Button variant="primary" block disabled={!keyOk || !can?.ok || busy} onClick={async () => {
        setBusy(true);
        sfx.bell();
        go('game');
        if (state.phase === 'play') await runtime.engine?.resumePlay();
        else await runtime.engine?.begin();
      }}>{state.phase === 'play' ? t('lobby.resume') : t('lobby.begin')}</Button>
    </div>
  );
}
