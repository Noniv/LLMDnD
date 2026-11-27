import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useClient } from '../../app/store';
import { runtime } from '../../app/runtime';
import { exportSave } from '../../app/saves';
import { L, hpState } from '../../game/rules';
import { Art } from '../../ui/Art';
import { Button, D20, Divider, Frame, Icon, Medallion } from '../../ui/kit';
import { useCampaign, useMe, dispColor, hpColor, type TokenRef } from '../Game';
import { sfx } from '../../app/sfx';
import { go } from '../../app/App';
import { pacing } from '../../game/pacing';
import { TemperatureSlider } from '../TemperatureSlider';

/* ───────── Roll modal: opens only after the player taps "Roll" in the composer → tumble → land → math → outcome ───────── */
export function RollModal() {
  const { t } = useTranslation();
  const tapped = useClient((s) => s.rollTapped);
  const show = useClient((s) => s.rollShow);
  const dismiss = useClient((s) => s.dismissRoll);
  const [phase, setPhase] = useState<'tumble' | 'land' | 'result'>('tumble');
  const [tumbleFace, setTumbleFace] = useState(20);

  // spin while the host answers
  useEffect(() => {
    if (!tapped || show) return;
    setPhase('tumble');
    const iv = setInterval(() => setTumbleFace(1 + Math.floor(Math.random() * 20)), 70);
    const safety = setTimeout(dismiss, 8000); // host never answered: do not trap the screen
    return () => { clearInterval(iv); clearTimeout(safety); };
  }, [tapped, !!show]); // eslint-disable-line

  // the result arrived: land it
  useEffect(() => {
    if (!show) return;
    const iv = setInterval(() => setTumbleFace(1 + Math.floor(Math.random() * 20)), 70);
    const t1 = setTimeout(() => { clearInterval(iv); setPhase('land'); sfx.diceLand(); navigator.vibrate?.(30); }, 700);
    const t2 = setTimeout(() => {
      setPhase('result');
      const good = show.outcome === 'crit' || show.outcome === 'success';
      if (show.outcome === 'crit') sfx.crit(); else if (good || show.outcome === 'cost') sfx.success(); else sfx.fail();
      navigator.vibrate?.(good ? [20, 40, 20] : 80);
    }, 1200);
    const t3 = setTimeout(dismiss, 3800);
    return () => { clearInterval(iv); clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, [show?.id]); // eslint-disable-line

  if (!tapped && !show) return null;
  const r = show;
  const good = r && (r.outcome === 'crit' || r.outcome === 'success');
  const tone = !r || phase !== 'result' ? 'gold' : r.outcome === 'cost' ? 'gold' : good ? 'verdigris' : 'ember';
  const skillName = (s: string) => (s === 'attack' ? t('roll.attack') : t(`skill.${s}`));
  return (
    <div className="roll-modal" role="dialog" aria-modal="true" aria-label={t('roll.title')} onClick={() => r && phase === 'result' && dismiss()}>
      <div className="roll-inner">
        {r && <span className="caps lbl">{skillName(r.skill)}</span>}
        {r && <p className="roll-reason">{r.reason}</p>}
        <div className={`die-btn ${phase}`}>
          <D20 size={190} face={phase === 'tumble' || !r ? tumbleFace : r.kept} rolling={phase === 'tumble'} tone={tone} />
        </div>
        {r && phase === 'result' && (
          <div className="roll-result fade-in">
            <p className="num roll-math">{r.faces.length > 1 && <span className="mist">{r.faces.join(' / ')} → </span>}{r.kept} {r.mod >= 0 ? '+' : '−'} {Math.abs(r.mod)} = <b>{r.total}</b> <span className="mist">vs {r.skill === 'attack' ? t('sheet.ac') : t('roll.dc')} {r.dc}</span></p>
            <p className={`caps roll-word ${tone}`}>{r.skill === 'attack' ? t(`outcome.${good ? (r.outcome === 'crit' ? 'crit' : 'hit') : 'miss'}`) : t(`outcome.${r.outcome}`)}{r.damage ? ` · ${r.damage}` : ''}</p>
          </div>
        )}
      </div>
    </div>
  );
}

/* ───────── Token bottom sheet ───────── */
export function TokenSheet({ token, onClose, onAction }: { token: TokenRef; onClose: () => void; onAction: (text: string, mode: 'say' | 'do') => void }) {
  const { t } = useTranslation();
  const state = useClient((s) => s.state)!;
  const send = useClient((s) => s.send);
  const me = useMe();
  const c = useCampaign()!;
  const lang = state.settings.narrationLang;
  const canAct = state.beat.status === 'collecting' && me && !me.dead;
  if (token.kind === 'npc') {
    const n = c.npcs.find((x) => x.id === token.id);
    if (!n) return null;
    const st = state.npcs[n.id];
    const memories = st.notes.slice(-3);
    return (
      <Sheet onClose={onClose}>
        <div className="sheet-head">
          <Medallion size={96} ring={(st.disposition + 3) / 6} ringColor={dispColor(st.disposition)}><Art id={n.portrait} kind="portrait" label={n.name} /></Medallion>
          <div>
            <h2 className="smallcaps">{n.name}</h2>
            <p className="small">{L(n.look, lang)}</p>
            <span className="small" style={{ color: dispColor(st.disposition) }}>{t(`disp.${st.disposition}`)}</span>
            <span className="mist small"> · {t('token.patience', { n: st.patience })}</span>
          </div>
        </div>
        {memories.length > 0 && <><Divider variant="eye" /><ul className="notes">{memories.map((m, i) => <li key={i} className="small">{m}</li>)}</ul></>}
        <div className="row-gap" style={{ marginTop: 12 }}>
          <Button variant="primary" disabled={!canAct} onClick={() => onAction(t('token.talkTo', { name: n.name }), 'say')}>{t('token.talk')}</Button>
          <Button danger disabled={!canAct} onClick={() => onAction(t('token.attackNpc', { name: n.name }), 'do')}>{t('token.attack')}</Button>
        </div>
      </Sheet>
    );
  }
  const e = state.enemies.find((x) => x.id === token.id);
  if (!e) return null;
  const tpl = c.enemies.find((x) => x.id === e.templateId);
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-head">
        <Medallion size={96} ring={e.hp.cur / e.hp.max} ringColor={hpColor(e)}><Art id={e.art} kind="token" label={e.name} /></Medallion>
        <div>
          <h2 className="smallcaps">{e.name}</h2>
          <span className="caps small" style={{ color: hpColor(e) }}>{t(`hp.${hpState(e)}`)}</span>
          <span className="mist small"> · {t(`tier.${e.tier}`)} · {t('sheet.ac')} {e.ac}</span>
          {tpl && <p className="small">{L(tpl.text, lang)}</p>}
        </div>
      </div>
      <div className="row-gap" style={{ marginTop: 12 }}>
        <Button variant="primary" disabled={!canAct || !state.combat.active || state.combat.acted.includes(me?.id ?? '')} onClick={() => { send({ t: 'intent', v: 1, kind: 'attack', text: '', targetId: e.id }); sfx.diceRoll(); onClose(); }}>{t('token.attack')}</Button>
        <Button disabled={!canAct} onClick={() => onAction(t('token.parley', { name: e.name }), 'say')}>{t('token.parleyBtn')}</Button>
      </div>
    </Sheet>
  );
}

function Sheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="bottom-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <Frame variant="modal" className="pad" draw>
          <button className="icon-btn sheet-close" onClick={onClose} aria-label={t('common.close')}><Icon name="close" /></button>
          <div className="fade-in">{children}</div>
        </Frame>
      </div>
    </div>
  );
}

/* ───────── X-card ───────── */
export function XCardConfirm({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const send = useClient((s) => s.send);
  return (
    <Sheet onClose={onClose}>
      <h2 className="smallcaps">{t('xcard.title')}</h2>
      <p>{t('xcard.body')}</p>
      <div className="row-gap">
        <Button variant="primary" onClick={() => { send({ t: 'xcard', v: 1 }); useClient.getState().toast(t('xcard.sent'), 'good'); onClose(); }}>{t('xcard.confirm')}</Button>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
      </div>
    </Sheet>
  );
}

/* ───────── GM panel (host only) ───────── */
export function GmPanel({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const state = useClient((s) => s.state)!;
  const c = useCampaign()!;
  const eng = runtime.engine!;
  const [edit, setEdit] = useState<string>('');
  const [ending, setEnding] = useState(false);
  const p = pacing(c, state);
  return (
    <Sheet onClose={onClose}>
      <h2 className="smallcaps"><Icon name="crown" size={20} /> {t('gm.title')}</h2>
      <p className="small mist num">{t('gm.clock', { m: p.elapsedMin, end: p.budgetEnd, act: state.clock.act })} · {t(`gm.pace_${p.status}`)} · ${state.cost.toFixed(4)}</p>
      <div className="gm-grid">
        <Button small onClick={() => eng.setPaused(!state.paused)}><Icon name={state.paused ? 'play' : 'pause'} size={16} /> {state.paused ? t('gm.resume') : t('gm.pause')}</Button>
        <Button small disabled={state.beat.status !== 'collecting' || !state.beat.intents.length} onClick={() => { eng.closeBeat(); onClose(); }}>{t('gm.resolveNow')}</Button>
        <Button small disabled={state.beat.status !== 'collecting'} onClick={() => { void eng.rerollLast(); onClose(); }}>{t('gm.reroll')}</Button>
        <Button small onClick={() => { void eng.nudge(); onClose(); }}>{t('gm.nudge')}</Button>
        <Button small onClick={() => eng.extendAct(10)}>{t('gm.extend')}</Button>
        <Button small onClick={() => { eng.skipAct(); onClose(); }}>{t('gm.skip')}</Button>
      </div>
      <TemperatureSlider value={state.settings.temperature} onChange={(v) => eng.updateSettings({ temperature: v })} />
      <Divider />
      <label className="lbl">{t('gm.edit')}</label>
      <div className="gm-heroes">
        {state.heroes.filter((h) => h.playerId).map((h) => (
          <div key={h.id} className="gm-hero">
            <span className="smallcaps">{h.name}</span>
            <span className="num small">{h.hp.cur}/{h.hp.max} · {h.gold}g</span>
            {edit === h.id ? (
              <span className="row-gap">
                <Button small onClick={() => eng.gmEdit(h.id, 'hp', h.hp.cur - 1)}>−1</Button>
                <Button small onClick={() => eng.gmEdit(h.id, 'hp', h.hp.cur + 1)}>+1</Button>
                <Button small onClick={() => eng.gmEdit(h.id, 'hp', h.hp.max)}>{t('gm.full')}</Button>
                <Button small onClick={() => eng.gmEdit(h.id, 'gold', h.gold + 5)}>+5g</Button>
                <Button small onClick={() => eng.gmEdit(h.id, 'clearConditions')}>{t('gm.clear')}</Button>
                {h.dead && <Button small onClick={() => eng.gmEdit(h.id, 'revive')}>{t('gm.revive')}</Button>}
                <Button small danger onClick={() => eng.kick(h.playerId!)}>{t('gm.kick')}</Button>
              </span>
            ) : <Button small onClick={() => setEdit(h.id)}>{t('gm.editBtn')}</Button>}
          </div>
        ))}
      </div>
      <Divider />
      <div className="row-gap">
        <Button small onClick={() => exportSave(eng.toSave())}>{t('gm.export')}</Button>
        <Button small danger disabled={ending} onClick={async () => {
          setEnding(true);
          await eng.saveAndEnd();
          runtime.endHosting();
          go('');
        }}>{ending ? t('gm.saving') : t('gm.saveEnd')}</Button>
      </div>
    </Sheet>
  );
}

/* ───────── Overlays: paused, host away, reconnecting ───────── */
export function Overlays() {
  const { t } = useTranslation();
  const conn = useClient((s) => s.conn);
  const paused = useClient((s) => s.state?.paused);
  const isHost = useClient((s) => s.you?.isHost);
  return (
    <>
      {conn === 'searching' && <div className="reconnect-bar caps">{t('game.reconnecting')}</div>}
      {conn === 'lost' && (
        <div className="overlay">
          <Frame className="pad center">
            <h2 className="smallcaps">{t('game.hostAway')}</h2>
            <p className="mist">{t('game.hostAwayBody')}</p>
          </Frame>
        </div>
      )}
      {paused && !isHost && conn === 'connected' && (
        <div className="overlay">
          <Frame className="pad center"><h2 className="smallcaps">{t('game.paused')}</h2></Frame>
        </div>
      )}
    </>
  );
}
