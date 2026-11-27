import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useClient } from '../../app/store';
import { bestWeapon } from '../../game/rules';
import type { Ability, Condition, Item } from '../../game/types';
import { Art } from '../../ui/Art';
import { Icon, Medallion, Pips } from '../../ui/kit';
import { useMe, hpColor, type TokenRef } from '../Game';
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

export function HpBar({ cur, max, big }: { cur: number; max: number; big?: boolean }) {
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
    <div className={`hpbar ${big ? 'big' : ''} ${fx}`} role="meter" aria-valuenow={cur} aria-valuemin={0} aria-valuemax={max} aria-label="HP">
      <div className="hpbar-fill" style={{ width: `${r * 100}%`, background: r <= 0.25 ? 'var(--ember)' : r <= 0.5 ? '#c9904a' : 'var(--verdigris)' }} />
      <span className="hpbar-num num">{cur}<span className="mist">/{max}</span></span>
    </div>
  );
}

export function HeroStrip({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation();
  const me = useMe();
  if (!me) return null;
  return (
    <button className="hero-strip" onClick={onOpen} aria-label={t('strip.open', { name: me.name })}>
      <Medallion size={44} ring={me.hp.cur / me.hp.max} ringColor={me.hp.cur / me.hp.max <= 0.25 ? 'var(--ember)' : 'var(--verdigris)'} dim={me.dead}>
        <Art id={me.portrait} kind="portrait" label={me.name} />
      </Medallion>
      <div className="strip-mid">
        <div className="strip-row">
          <span className="smallcaps">{me.name}</span>
          <span className="ac num" title={t('sheet.ac')}><Icon name="shield" size={14} /> {me.ac}</span>
          {me.advNext && <span className="adv-tag caps arcane">{t('strip.adv')}</span>}
          {me.conditions.map((c) => <CondIcon key={c} c={c} size={18} />)}
          {me.conditions.includes('downed') && <span className="ember num small">☠ {me.deathMarks}/3</span>}
        </div>
        <HpBar cur={me.hp.cur} max={me.hp.max} />
      </div>
      <div className="strip-pips">
        {me.abilities.map((a) => (
          <span key={a.id} title={a.name}><Pips n={a.uses} max={a.max} /></span>
        ))}
      </div>
    </button>
  );
}

type Mode = 'say' | 'do' | 'ask';
type Picker = { kind: 'attack'; item?: Item } | { kind: 'ability'; ab: Ability } | { kind: 'item'; item: Item } | null;

export function Composer({ draft, onTarget, onFocusChange }: { draft: { text: string; mode?: Mode; nonce: number } | null; onTarget: (t: TokenRef) => void; onFocusChange?: (f: boolean) => void }) {
  const { t } = useTranslation();
  const state = useClient((s) => s.state)!;
  const send = useClient((s) => s.send);
  const me = useMe();
  const [mode, setMode] = useState<Mode>('do');
  const [text, setText] = useState('');
  const [picker, setPicker] = useState<Picker>(null);
  const [menu, setMenu] = useState<'ability' | 'item' | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  void onTarget;

  useEffect(() => {
    if (draft) {
      setText(draft.text);
      if (draft.mode) setMode(draft.mode);
      inputRef.current?.focus();
    }
  }, [draft?.nonce]); // eslint-disable-line

  if (!me) return <div className="composer spectator mist center">{t('composer.spectator')}</div>;

  const myIntents = state.beat.intents.filter((i) => i.heroId === me.id);
  const acted = state.combat.active ? state.combat.acted.includes(me.id) : myIntents.length > 0;
  const status = state.beat.status;
  const enemies = state.enemies.filter((e) => e.status === 'active');
  const allies = state.heroes.filter((h) => h.playerId && !h.dead);
  const yourTurn = status === 'collecting' && !acted && !state.paused;
  const suggestions = state.suggestions[me.id] ?? [];
  const downed = me.conditions.includes('downed');
  const others = state.heroes.filter((h) => h.playerId && !h.dead && !h.conditions.includes('downed'));
  const waitingFor = state.beat.waitingFor;
  const pendingOther = state.pendingRolls.filter((r) => r.heroId !== me.id);

  const submit = (kind: Mode | 'whisper', txt = text) => {
    const v = txt.trim();
    if (!v) { sfx.deny(); return; }
    send({ t: 'intent', v: 1, kind: kind === 'ask' ? 'ask' : kind, text: v });
    sfx.tap();
    setText('');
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

  if (me.dead) {
    const used = me.spiritWhisperUsedAct === state.clock.act;
    return (
      <div className="composer spirit">
        <p className="mist center small">{used ? t('composer.spiritUsed') : t('composer.spirit')}</p>
        <div className="composer-row">
          <textarea ref={inputRef} className="field" rows={1} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('composer.whisperPh')} disabled={used} />
          <button className="send" disabled={used || !text.trim()} onClick={() => submit('whisper')} aria-label={t('composer.send')}><Icon name="send" /></button>
        </div>
      </div>
    );
  }

  const weapon = bestWeapon(me);
  const consumables = me.inventory.filter((i) => i.effect && (i.tags.includes('consumable') || i.effect.kind === 'heal' || i.effect.kind === 'advantage'));

  return (
    <div className={`composer ${yourTurn ? 'your-turn' : ''}`}>
      {status !== 'collecting' || (acted && waitingFor.length > 0) ? (
        <div className="waiting">
          {status === 'collecting' ? (
            <>
              <span className="mist small">{t('composer.waitingOthers', { n: others.length - waitingFor.length, total: others.length })}</span>
              <div className="waiting-medals">
                {others.map((h) => (
                  <Medallion key={h.id} size={28} dim={waitingFor.includes(h.id)} title={h.name}><Art id={h.portrait} kind="portrait" label={h.name} /></Medallion>
                ))}
              </div>
            </>
          ) : status === 'rolling' && pendingOther.length ? (
            <span className="mist small">{t('composer.waitingRoll', { names: pendingOther.map((r) => state.heroes.find((h) => h.id === r.heroId)?.name).join(', ') })}</span>
          ) : (
            <span className="mist small">{t('composer.dmWorking')}</span>
          )}
        </div>
      ) : null}

      {picker && (
        <div className="target-picker fade-in">
          <span className="caps lbl">{needsTarget(picker) === 'enemy' ? t('composer.pickFoe') : t('composer.pickAlly')}</span>
          <div className="target-row">
            {(needsTarget(picker) === 'enemy' ? enemies : allies).map((x) => (
              <button key={x.id} className="target" onClick={() => act(picker, x.id)}>
                <Medallion size={52} ring={'tier' in x ? x.hp.cur / x.hp.max : x.hp.cur / x.hp.max} ringColor={'tier' in x ? hpColor(x) : 'var(--verdigris)'}>
                  <Art id={'tier' in x ? x.art : x.portrait} kind={'tier' in x ? 'token' : 'portrait'} label={x.name} />
                </Medallion>
                <span className="small">{x.name}</span>
              </button>
            ))}
            <button className="icon-btn" onClick={() => setPicker(null)} aria-label={t('common.cancel')}><Icon name="close" /></button>
          </div>
        </div>
      )}

      {menu && !picker && (
        <div className="action-menu fade-in">
          {menu === 'ability' &&
            me.abilities.map((a) => (
              <button key={a.id} className="menu-item" disabled={a.uses <= 0} onClick={() => choose({ kind: 'ability', ab: a })}>
                <span className="smallcaps">{a.name}</span> <Pips n={a.uses} max={a.max} />
                <span className="small mist">{a.uses > 0 ? a.text : t('composer.spent')}</span>
              </button>
            ))}
          {menu === 'item' &&
            (consumables.length ? consumables.map((i) => (
              <button key={i.id} className="menu-item" onClick={() => choose({ kind: 'item', item: i })}>
                <span className="smallcaps">{i.name}{i.qty > 1 ? ` ×${i.qty}` : ''}</span>
                <span className="small mist">{i.text}</span>
              </button>
            )) : <p className="mist small center">{t('composer.noItems')}</p>)}
        </div>
      )}

      {state.combat.active && !acted && !downed && status === 'collecting' && (
        <div className="combat-actions">
          <button className="act-btn primary" onClick={() => choose({ kind: 'attack', item: weapon })} disabled={!enemies.length}>
            <Icon name="sword" size={18} /> {t('composer.attackWith', { weapon: weapon?.name ?? t('intent.fists') })}
          </button>
          <button className={`act-btn ${menu === 'ability' ? 'on' : ''}`} onClick={() => setMenu(menu === 'ability' ? null : 'ability')}><Icon name="spark" size={18} /> {t('composer.ability')}</button>
          <button className={`act-btn ${menu === 'item' ? 'on' : ''}`} onClick={() => setMenu(menu === 'item' ? null : 'item')}><Icon name="bag" size={18} /> {t('composer.item')}</button>
          <button className="act-btn" onClick={() => { send({ t: 'intent', v: 1, kind: 'defend', text: text.trim() }); setText(''); }}><Icon name="shield" size={18} /> {t('composer.defend')}</button>
        </div>
      )}

      {status === 'collecting' && !acted && (
        <div className="chips">
          {!state.combat.active && (
            <>
              <button className={`chip-icon ${menu === 'ability' ? 'on' : ''}`} onClick={() => setMenu(menu === 'ability' ? null : 'ability')} aria-label={t('composer.ability')} title={t('composer.ability')}><Icon name="spark" size={20} /></button>
              <button className={`chip-icon ${menu === 'item' ? 'on' : ''}`} onClick={() => setMenu(menu === 'item' ? null : 'item')} aria-label={t('composer.item')} title={t('composer.item')}><Icon name="bag" size={20} /></button>
            </>
          )}
          {state.heroes.filter((h) => h.id !== me.id && h.playerId && !h.dead && h.conditions.includes('downed')).map((h) => (
            <button key={'st' + h.id} className="chip stabilise" onClick={() => { send({ t: 'intent', v: 1, kind: 'do', text: t('composer.stabiliseText', { name: h.name }), targetId: h.id }); sfx.heal(); }}>{t('composer.stabilise', { name: h.name })}</button>
          ))}
          {suggestions.map((s) => (
            <button key={s} className="chip" onClick={() => { setText(s); setMode('do'); inputRef.current?.focus(); }}>{s}</button>
          ))}
        </div>
      )}

      {downed && <p className="downed-banner ember small center">{t('composer.downed', { n: me.deathMarks })}</p>}

      <div className="composer-row">
        <div className="toggle mode-toggle" role="radiogroup" aria-label={t('composer.mode')}>
          {(['say', 'do', 'ask'] as Mode[]).map((m) => (
            <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)} disabled={downed && m === 'do'}>{t(`composer.${m}`)}</button>
          ))}
        </div>
      </div>
      <div className="composer-row">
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
        <button className="send" onClick={() => submit(downed && mode === 'do' ? 'say' : mode)} disabled={!text.trim()} aria-label={t('composer.send')}>
          <Icon name="send" />
        </button>
      </div>
    </div>
  );
}
