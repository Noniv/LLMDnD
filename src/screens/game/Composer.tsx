import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useClient } from '../../app/store';
import { bestWeapon } from '../../game/rules';
import type { Ability, Condition, Item, PendingRoll } from '../../game/types';
import { Art } from '../../ui/Art';
import { D20, Icon, Medallion, Pips } from '../../ui/kit';
import { runtime } from '../../app/runtime';
import { useMe, hpColor } from '../Game';
import { sfx } from '../../app/sfx';

const COND_GLYPH: Record<Condition, string> = { poisoned: 'sh-cond-poisoned', frightened: 'sh-cond-frightened', restrained: 'sh-cond-restrained', blinded: 'sh-cond-blinded', prone: 'sh-cond-prone', downed: 'sh-cond-downed', charmed: 'sh-cond-charmed' };

export function CondIcon({ c, size = 20 }: { c: Condition; size?: number }) {
  const { t } = useTranslation();
  return (
    <span className="cond-icon" title={t(`cond.${c}`)} style={{ width: size, height: size }}>
      <Art id={COND_GLYPH[c]} kind="icon" label={t(`cond.${c}`)} />
    </span>
  );
}

export function HpBar({ cur, max, big, thin }: { cur: number; max: number; big?: boolean; thin?: boolean }) {
  const prev = useRef(cur);
  const [fx, setFx] = useState<'' | 'hurt' | 'heal'>('');
  useEffect(() => {
    if (cur < prev.current) setFx('hurt');
    else if (cur > prev.current) setFx('heal');
    prev.current = cur;
    const tm = setTimeout(() => setFx(''), 700);
    return () => clearTimeout(tm);
  }, [cur]);
  const r = max ? cur / max : 0;
  return (
    <div className={`hpbar ${big ? 'big' : ''} ${thin ? 'thin' : ''} ${fx}`} role="meter" aria-valuenow={cur} aria-valuemin={0} aria-valuemax={max} aria-label="HP">
      <div className="hpbar-fill" style={{ width: `${r * 100}%`, background: r <= 0.25 ? 'var(--ember)' : r <= 0.5 ? '#c9904a' : 'var(--verdigris)' }} />
      {!thin && <span className="hpbar-num num">{cur}<span className="mist">/{max}</span></span>}
    </div>
  );
}

type Mode = 'say' | 'do' | 'ask';
type Picker = { kind: 'attack'; item?: Item } | { kind: 'ability'; ab: Ability } | { kind: 'item'; item: Item } | null;

/**
 * Bottom of the story tab: who I am (one slim line), what is happening now (one line),
 * and the input. Abilities and items live in the Hero tab, except during combat.
 */
export function Composer({ draft, onOpenHero, onFocusChange }: { draft: { text: string; mode?: Mode; nonce: number } | null; onOpenHero: () => void; onFocusChange?: (focused: boolean) => void }) {
  const { t } = useTranslation();
  const state = useClient((s) => s.state)!;
  const send = useClient((s) => s.send);
  const me = useMe();
  const [mode, setMode] = useState<Mode>('do');
  const [text, setText] = useState('');
  const [picker, setPicker] = useState<Picker>(null);
  const [menu, setMenu] = useState<'ability' | 'item' | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const notice = useClient((s) => s.toasts.at(-1));

  useEffect(() => {
    if (draft) {
      setText(draft.text);
      if (draft.mode) setMode(draft.mode);
      inputRef.current?.focus();
    }
  }, [draft?.nonce]); // eslint-disable-line

  if (!me) return <div className="composer spectator">{t('composer.spectator')}</div>;

  const status = state.beat.status;
  const myIntents = state.beat.intents.filter((i) => i.heroId === me.id);
  const acted = state.combat.active ? state.combat.acted.includes(me.id) : myIntents.length > 0;
  const enemies = state.enemies.filter((e) => e.status === 'active');
  const allies = state.heroes.filter((h) => h.playerId && !h.dead);
  const downed = me.conditions.includes('downed');
  const others = state.heroes.filter((h) => h.playerId && !h.dead && !h.conditions.includes('downed'));
  const canAct = status === 'collecting' && !acted && !state.paused;
  const suggestions = (state.suggestions[me.id] ?? []).slice(0, 2);
  const downedAllies = state.heroes.filter((h) => h.id !== me.id && h.playerId && !h.dead && h.conditions.includes('downed'));
  const pendingOther = state.pendingRolls.filter((r) => r.heroId !== me.id);
  const myRoll = status === 'rolling' ? state.pendingRolls.find((r) => r.heroId === me.id) : undefined;
  const isHost = !!useClient.getState().you?.isHost && !!runtime.engine;

  const submit = (kind: Mode | 'whisper') => {
    const v = text.trim();
    if (!v) { sfx.deny(); return; }
    send({ t: 'intent', v: 1, kind, text: v });
    sfx.tap();
    setText('');
    inputRef.current?.blur(); // close the keyboard so the answer can be read
  };
  const act = (p: NonNullable<Picker>, targetId?: string) => {
    if (p.kind === 'attack') send({ t: 'intent', v: 1, kind: 'attack', text: text.trim(), targetId, itemId: p.item?.id });
    if (p.kind === 'ability') send({ t: 'intent', v: 1, kind: 'ability', text: text.trim(), abilityId: p.ab.id, targetId });
    if (p.kind === 'item') send({ t: 'intent', v: 1, kind: 'item', text: text.trim(), itemId: p.item.id, targetId });
    sfx.diceRoll();
    setText('');
    setPicker(null);
    setMenu(null);
  };
  const needsTarget = (p: NonNullable<Picker>): 'enemy' | 'ally' | null => {
    if (p.kind === 'attack') return 'enemy';
    const mech = p.kind === 'ability' ? p.ab.mech.kind : p.item.effect?.kind;
    if (mech === 'damage') return enemies.length ? 'enemy' : null;
    if (mech === 'heal') return 'ally';
    return null;
  };
  const choose = (p: NonNullable<Picker>) => {
    const need = needsTarget(p);
    if (!need) return act(p);
    if (need === 'enemy' && enemies.length === 1) return act(p, enemies[0].id);
    setPicker(p);
  };

  // one line saying what the table is waiting for
  let statusLine: string | null = null;
  if (state.paused) statusLine = t('game.paused');
  else if (status === 'rolling' && pendingOther.length) statusLine = t('composer.waitingRoll', { names: pendingOther.map((r) => state.heroes.find((h) => h.id === r.heroId)?.name).join(', ') });
  else if (status !== 'collecting') statusLine = t('composer.dmWorking');
  else if (acted) statusLine = t('composer.waitingOthers', { n: others.length - state.beat.waitingFor.length, total: others.length });

  const weapon = bestWeapon(me);
  const usable = me.inventory.filter((i) => i.effect && (i.tags.includes('consumable') || i.effect.kind === 'heal' || i.effect.kind === 'advantage'));

  return (
    <div className={`composer ${canAct ? 'your-turn' : ''}`}>
      <button className="me-row" onClick={onOpenHero} aria-label={t('strip.open', { name: me.name })}>
        <span className="me-face"><Art id={me.portrait} kind="portrait" label={me.name} /></span>
        <span className="me-name smallcaps">{me.name}</span>
        <HpBar cur={me.hp.cur} max={me.hp.max} thin />
        <span className="num me-hp">{me.hp.cur}<span className="mist">/{me.hp.max}</span></span>
        {me.conditions.map((c) => <CondIcon key={c} c={c} size={16} />)}
        {me.advNext && <span className="adv-tag caps">{t('strip.adv')}</span>}
      </button>

      {notice ? (
        <p className={`status-line ${notice.tone === 'warn' || notice.tone === 'error' ? 'ember' : notice.tone === 'good' ? 'verdigris' : ''}`} role="status">{notice.text}</p>
      ) : me.dead ? (
        <p className="status-line">{me.spiritWhisperUsedAct === state.clock.act ? t('composer.spiritUsed') : t('composer.spirit')}</p>
      ) : downed ? (
        <p className="status-line ember">{t('composer.downed', { n: me.deathMarks })}</p>
      ) : myRoll ? null : statusLine ? (
        <p className="status-line">
          {statusLine}
          {isHost && status === 'rolling' && pendingOther.length > 0 && <button className="link-btn" onClick={() => runtime.engine?.rollForAll()}>{t('roll.forThem')}</button>}
        </p>
      ) : null}

      {myRoll && <RollBar req={myRoll} />}

      {picker && (
        <div className="picker fade-in">
          {(needsTarget(picker) === 'enemy' ? enemies : allies).map((x) => (
            <button key={x.id} className="target" onClick={() => act(picker, x.id)}>
              <Medallion size={44} ring={x.hp.cur / x.hp.max} ringColor={'tier' in x ? hpColor(x) : 'var(--verdigris)'}>
                <Art id={'tier' in x ? x.art : x.portrait} kind={'tier' in x ? 'token' : 'portrait'} label={x.name} />
              </Medallion>
              <span>{x.name}</span>
            </button>
          ))}
          <button className="icon-btn" onClick={() => setPicker(null)} aria-label={t('common.cancel')}><Icon name="close" size={20} /></button>
        </div>
      )}

      {menu && !picker && (
        <div className="menu fade-in">
          {menu === 'ability' && me.abilities.map((a) => (
            <button key={a.id} className="menu-item" disabled={a.uses <= 0} onClick={() => choose({ kind: 'ability', ab: a })}>
              <span className="smallcaps">{a.name}</span> <Pips n={a.uses} max={a.max} />
            </button>
          ))}
          {menu === 'item' && (usable.length ? usable.map((i) => (
            <button key={i.id} className="menu-item" onClick={() => choose({ kind: 'item', item: i })}>
              <span className="smallcaps">{i.name}{i.qty > 1 ? ` ×${i.qty}` : ''}</span>
            </button>
          )) : <p className="status-line">{t('composer.noItems')}</p>)}
        </div>
      )}

      {state.combat.active && canAct && !downed && !me.dead && (
        <div className="combat-row">
          <button className="act-btn attack" onClick={() => choose({ kind: 'attack', item: weapon })} disabled={!enemies.length}>
            <Icon name="sword" size={16} /> {t('composer.attackWith', { weapon: weapon?.name ?? t('intent.fists') })}
          </button>
          <button className={`act-btn ${menu === 'ability' ? 'on' : ''}`} onClick={() => setMenu(menu === 'ability' ? null : 'ability')} aria-label={t('composer.ability')}><Icon name="spark" size={18} /></button>
          <button className={`act-btn ${menu === 'item' ? 'on' : ''}`} onClick={() => setMenu(menu === 'item' ? null : 'item')} aria-label={t('composer.item')}><Icon name="bag" size={18} /></button>
          <button className="act-btn" onClick={() => { send({ t: 'intent', v: 1, kind: 'defend', text: text.trim() }); setText(''); }} aria-label={t('composer.defend')} title={t('composer.defend')}><Icon name="shield" size={18} /></button>
        </div>
      )}

      {canAct && !text && !state.combat.active && (downedAllies.length > 0 || suggestions.length > 0) && (
        <div className="chips">
          {downedAllies.map((h) => (
            <button key={'st' + h.id} className="chip stabilise" onClick={() => { send({ t: 'intent', v: 1, kind: 'do', text: t('composer.stabiliseText', { name: h.name }), targetId: h.id }); sfx.heal(); }}>{t('composer.stabilise', { name: h.name })}</button>
          ))}
          {suggestions.map((s) => (
            <button key={s} className="chip" onClick={() => { setText(s); setMode('do'); inputRef.current?.focus(); }}>{s}</button>
          ))}
        </div>
      )}

      {myRoll ? null : me.dead ? (
        <div className="input-row">
          <textarea ref={inputRef} className="field" rows={1} value={text} onFocus={() => onFocusChange?.(true)} onBlur={() => onFocusChange?.(false)} onChange={(e) => setText(e.target.value)} placeholder={t('composer.whisperPh')} disabled={me.spiritWhisperUsedAct === state.clock.act} />
          <button className="send" onPointerDown={(e) => e.preventDefault()} disabled={!text.trim()} onClick={() => submit('whisper')} aria-label={t('composer.send')}><Icon name="send" /></button>
        </div>
      ) : (
        <>
          <div className="modes" role="radiogroup" aria-label={t('composer.mode')}>
            {(['say', 'do', 'ask'] as Mode[]).map((m) => (
              <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onPointerDown={(e) => e.preventDefault()} onClick={() => setMode(m)} disabled={downed && m === 'do'}>{t(`composer.${m}`)}</button>
            ))}
          </div>
          <div className="input-row">
            <textarea
              ref={inputRef}
              className="field"
              rows={1}
              value={text}
              maxLength={400}
              onFocus={() => onFocusChange?.(true)}
              onBlur={() => onFocusChange?.(false)}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(downed && mode === 'do' ? 'say' : mode); } }}
              placeholder={t(`composer.ph_${mode}`, { name: me.name })}
              aria-label={t(`composer.ph_${mode}`, { name: me.name })}
            />
            <button className="send" onPointerDown={(e) => e.preventDefault()} onClick={() => submit(downed && mode === 'do' ? 'say' : mode)} disabled={!text.trim()} aria-label={t('composer.send')}>
              <Icon name="send" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** The DM asked this hero for a roll: the setup stays readable above; the player rolls when ready. */
function RollBar({ req }: { req: PendingRoll }) {
  const { t } = useTranslation();
  const send = useClient((s) => s.send);
  const tapRoll = useClient((s) => s.tapRoll);
  const tapped = useClient((s) => s.rollTapped);
  const roll = async () => {
    if (tapped === req.id) return;
    const DM = DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> };
    if (DM.requestPermission && !sessionStorage.getItem('gt.motion')) { try { await DM.requestPermission(); sessionStorage.setItem('gt.motion', '1'); } catch { /* ignore */ } }
    tapRoll(req.id);
    sfx.diceRoll();
    navigator.vibrate?.(20);
    send({ t: 'roll', v: 1, rollId: req.id });
  };
  // shake to roll, once the player has seen the bar
  useEffect(() => {
    let last = 0;
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      if (!a) return;
      const m = Math.abs(a.x ?? 0) + Math.abs(a.y ?? 0) + Math.abs(a.z ?? 0);
      if (m > 38 && Date.now() - last > 1500) { last = Date.now(); void roll(); }
    };
    addEventListener('devicemotion', onMotion);
    return () => removeEventListener('devicemotion', onMotion);
  }, [req.id]); // eslint-disable-line
  return (
    <div className="roll-bar fade-in" role="group" aria-label={t('roll.title')}>
      <div className="roll-bar-text">
        <span className="caps lbl">{t(`skill.${req.skill}`)} · {t('roll.dc')} {req.dc}{req.adv !== 'none' && <span className={req.adv === 'adv' ? 'verdigris' : 'ember'}> · {t(`roll.${req.adv}`)}</span>}</span>
        {req.reason && <span className="roll-bar-reason">{req.reason}</span>}
      </div>
      <button className="roll-bar-btn" onClick={() => void roll()} disabled={tapped === req.id}>
        <D20 size={34} face={20} tone="gold" />
        <span>{t('roll.roll')}</span>
      </button>
    </div>
  );
}
