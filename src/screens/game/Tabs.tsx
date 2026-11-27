import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useClient } from '../../app/store';
import { L, skillMod } from '../../game/rules';
import { SKILL_IDS, STATS, type Ability, type Hero, type Item } from '../../game/types';
import { Art } from '../../ui/Art';
import { Button, Frame, Icon, Medallion, Pips } from '../../ui/kit';
import { useCampaign, useMe, dispColor } from '../Game';
import { CondIcon, HpBar } from './Composer';
import { sfx } from '../../app/sfx';

const fmt = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

export function HeroTab({ onDraft, onUsed }: { onDraft: (text: string) => void; onUsed: () => void }) {
  const { t } = useTranslation();
  const me = useMe();
  const secret = useClient((s) => s.secret);
  const state = useClient((s) => s.state)!;
  const send = useClient((s) => s.send);
  const [item, setItem] = useState<Item | null>(null);
  if (!me) return <p className="pad mist center">{t('composer.spectator')}</p>;
  const canRest = !state.combat.active && state.lastShortRestAct !== state.clock.act && !me.dead;
  const enemies = state.enemies.filter((e) => e.status === 'active');
  const myTurn = state.beat.status === 'collecting' && !state.paused && !me.dead && !me.conditions.includes('downed') && !(state.combat.active && state.combat.acted.includes(me.id));
  const useAbility = (a: Ability) => {
    send({ t: 'intent', v: 1, kind: 'ability', text: '', abilityId: a.id, targetId: a.mech.kind === 'damage' ? enemies[0]?.id : me.id });
    sfx.diceRoll();
    onUsed();
  };
  const useItem = (i: Item) => {
    if (i.effect) {
      send({ t: 'intent', v: 1, kind: 'item', text: '', itemId: i.id, targetId: i.effect.kind === 'damage' ? enemies[0]?.id : me.id });
      sfx.tap();
      onUsed();
    } else onDraft(t('hero.useItem', { item: i.name }));
    setItem(null);
  };
  return (
    <div className="scroll tab-pane">
      <HeroSheet h={me} />
      <h3 className="section-h caps">{t('sheet.abilities')}</h3>
      <div className="list">
        {me.abilities.map((a) => {
          const usable = myTurn && a.uses > 0 && (a.mech.kind !== 'damage' || enemies.length > 0);
          return (
            <div key={a.id} className="list-row">
              <div className="list-main">
                <span className="smallcaps gold">{a.name}</span> <Pips n={a.uses} max={a.max} />
                <p className="small">{a.text}</p>
              </div>
              <Button small variant={usable ? 'primary' : 'ghost'} disabled={!usable} onClick={() => useAbility(a)}>{t('hero.use')}</Button>
            </div>
          );
        })}
      </div>
      <h3 className="section-h caps">{t('sheet.inventory')} <span className="mist num small">{me.inventory.length}/10 · {me.gold} {t('sheet.gold')}</span></h3>
      <div className="inv-grid">
        {me.inventory.map((i) => (
          <button key={i.id} className={`inv-slot ${item?.id === i.id ? 'on' : ''}`} onClick={() => setItem(item?.id === i.id ? null : i)} title={i.name}>
            <div className="inv-icon"><Art id={i.art} kind="icon" label={i.name} /></div>
            <span className="small">{i.name}</span>
            {i.qty > 1 && <span className="qty num">×{i.qty}</span>}
          </button>
        ))}
      </div>
      {item && (
        <div className="item-detail fade-in">
          <span className="smallcaps gold">{item.name}</span>
          <p className="small">{item.text}</p>
          <div className="row-gap">
            <Button small variant="primary" disabled={!myTurn} onClick={() => useItem(item)}>{t('hero.use')}</Button>
            <Button small onClick={() => { onDraft(t('hero.giveItem', { item: item.name })); setItem(null); }}>{t('hero.give')}</Button>
            <Button small danger onClick={() => { onDraft(t('hero.dropItem', { item: item.name })); setItem(null); }}>{t('hero.drop')}</Button>
          </div>
        </div>
      )}
      <StatsAndSkills h={me} />
      <div className="pad-x" style={{ marginTop: 16 }}>
        <Button block disabled={!canRest} onClick={() => { send({ t: 'intent', v: 1, kind: 'rest', text: '' }); onUsed(); }}><Icon name="rest" size={18} /> {canRest ? t('hero.rest') : t('hero.restUsed')}</Button>
      </div>
      {secret && (
        <div className="secret">
          <span className="caps lbl arcane"><Icon name="eye" size={16} /> {t('hero.secret')}</span>
          <p>{secret}</p>
        </div>
      )}
    </div>
  );
}

export function HeroSheet({ h }: { h: Hero; pub?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="sheet">
      <div className="sheet-head">
        <Medallion size={64} ring={h.hp.cur / h.hp.max} ringColor="var(--verdigris)" dim={h.dead}><Art id={h.portrait} kind="portrait" label={h.name} /></Medallion>
        <div className="sheet-id">
          <h2 className="smallcaps">{h.name}</h2>
          <span className="mist small">{t(`role.${h.role}`)}{h.playerName ? ` · ${h.playerName}` : ''}</span>
        </div>
      </div>
      <p className="small hero-pitch">{h.pitch}</p>
      <HpBar cur={h.hp.cur} max={h.hp.max} big />
      <div className="sheet-line">
        <span className="ac-line num"><Icon name="shield" size={15} /> {t('sheet.ac')} {h.ac}</span>
        {h.conditions.map((c) => <span key={c} className="cond-line"><CondIcon c={c} size={16} /> {t(`cond.${c}`)}</span>)}
        {h.dead && <span className="ember caps">{t('sheet.spirit')}</span>}
      </div>
    </div>
  );
}

/** Reference numbers, collapsed by default: six stats and every skill with its total bonus. */
export function StatsAndSkills({ h }: { h: Hero }) {
  const { t } = useTranslation();
  return (
    <details className="stats-details">
      <summary className="caps">{t('hero.statsSkills')}</summary>
      <div className="stats-row">
        {STATS.map((s) => (
          <div key={s} className="stat">
            <span className="caps small">{t(`stat.${s}`)}</span>
            <span className="num stat-val">{fmt(h.stats[s])}</span>
          </div>
        ))}
      </div>
      <div className="skills">
        {SKILL_IDS.filter((s) => s.length > 3).map((s) => (
          <span key={s} className={`skill ${h.proficient.includes(s) ? 'prof' : ''}`}>
            <span>{t(`skill.${s}`)}</span>
            <span className="num">{fmt(skillMod(h, s))}</span>
          </span>
        ))}
      </div>
    </details>
  );
}

export function PartyTab() {
  const { t } = useTranslation();
  const state = useClient((s) => s.state)!;
  const [open, setOpen] = useState<string | null>(null);
  const party = state.heroes.filter((h) => h.playerId);
  return (
    <div className="scroll tab-pane">
      <div className="party-list">
        {party.map((h) => {
          const p = state.players.find((x) => x.playerId === h.playerId);
          return (
            <div key={h.id}>
              <button className={`party-row ${h.conditions.includes('downed') ? 'downed' : ''}`} onClick={() => setOpen(open === h.id ? null : h.id)}>
                <Medallion size={52} ring={h.hp.cur / h.hp.max} ringColor={h.hp.cur / h.hp.max <= 0.25 ? 'var(--ember)' : 'var(--verdigris)'} status={p?.conn} dim={h.dead}>
                  <Art id={h.portrait} kind="portrait" label={h.name} />
                </Medallion>
                <div className="party-mid">
                  <div className="row-between"><span className="smallcaps">{h.name}</span><span className="mist small">{h.playerName}</span></div>
                  <HpBar cur={h.hp.cur} max={h.hp.max} />
                  <div className="row-gap">
                    {h.conditions.map((c) => <CondIcon key={c} c={c} size={18} />)}
                    {h.conditions.includes('downed') && <span className="ember small">{t('party.downed', { n: h.deathMarks })}</span>}
                    {h.dead && <span className="mist small caps">{t('sheet.spirit')}</span>}
                  </div>
                </div>
              </button>
              {open === h.id && <div className="party-open"><HeroSheet h={h} /><StatsAndSkills h={h} /></div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function MapTab() {
  const { t } = useTranslation();
  const state = useClient((s) => s.state)!;
  const c = useCampaign()!;
  const lang = state.settings.narrationLang;
  const R = [62, 108, 152, 194];
  const pos = new Map<string, { x: number; y: number }>();
  c.acts.forEach((a, ai) => {
    const ns = c.nodes.filter((n) => n.act === a.n);
    ns.forEach((n, i) => {
      const ang = -Math.PI / 2 + ((i + 0.5) / ns.length) * Math.PI * 2 + ai * 0.5;
      pos.set(n.id, { x: 210 + R[ai] * Math.cos(ang), y: 210 + R[ai] * Math.sin(ang) });
    });
  });
  const [sel, setSel] = useState<string | null>(state.scene.locationId);
  const seen = new Set(state.scene.visited);
  const known = (id: string) => seen.has(id) || c.nodes.find((n) => n.id === state.scene.locationId)?.exits.includes(id);
  const selNode = c.nodes.find((n) => n.id === sel);
  return (
    <div className="scroll tab-pane">
      <p className="center caps lbl" style={{ marginTop: 10 }}>{t('map.actOf', { n: ['I', 'II', 'III', 'IV'][state.clock.act - 1] })}</p>
      <svg viewBox="0 0 420 420" className="map-svg" role="img" aria-label={t('tab.map')}>
        <g fill="none" stroke="var(--gold-dim)" strokeWidth="1">
          {R.map((r, i) => <circle key={r} cx="210" cy="210" r={r} strokeOpacity={i + 1 <= state.clock.act ? 0.9 : 0.3} strokeDasharray={i + 1 > state.clock.act ? '2 5' : undefined} />)}
          <circle cx="210" cy="210" r="20" />
          <path d="M200 210 Q210 200 220 210 Q210 220 200 210 Z" />
          {c.nodes.flatMap((n) => n.exits.filter((e) => n.id < e).map((e) => ({ a: n.id, b: e }))).map(({ a, b }) => {
            const p = pos.get(a)!;
            const q = pos.get(b)!;
            const walked = seen.has(a) && seen.has(b);
            if (!known(a) && !known(b)) return null;
            return <line key={a + b} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={walked ? 'var(--gold)' : 'var(--gold-dim)'} strokeOpacity={walked ? 0.9 : 0.35} strokeDasharray={walked ? undefined : '3 4'} />;
          })}
        </g>
        {c.nodes.map((n) => {
          const p = pos.get(n.id)!;
          const cur = n.id === state.scene.locationId;
          const vis = seen.has(n.id);
          const k = known(n.id);
          return (
            <g key={n.id} transform={`translate(${p.x} ${p.y})`} onClick={() => k && setSel(n.id)} style={{ cursor: k ? 'pointer' : 'default' }}>
              {cur && <circle r="16" fill="none" stroke="var(--gold)" className="pulse-ring" />}
              <circle r="9" fill={vis ? 'var(--gold)' : 'var(--ink)'} stroke={k ? 'var(--gold)' : 'var(--gold-dim)'} strokeOpacity={k ? 1 : 0.4} />
              {vis && <path d="M-4 0 L0 -5 L4 0 L0 5 Z" fill="var(--ink)" />}
              {!k && <text y="4" textAnchor="middle" fontSize="10" fill="var(--gold-dim)">?</text>}
            </g>
          );
        })}
      </svg>
      {selNode && known(selNode.id) && (
        <Frame className="map-detail fade-in">
          <span className="smallcaps">{L(selNode.name, lang)}</span>
          {seen.has(selNode.id) ? <p className="small">{L(selNode.readAloud, lang)}</p> : <p className="small mist">{t('map.unvisited')}</p>}
        </Frame>
      )}
    </div>
  );
}

export function JournalTab() {
  const { t } = useTranslation();
  const state = useClient((s) => s.state)!;
  const c = useCampaign()!;
  const lang = state.settings.narrationLang;
  const clues = c.nodes.flatMap((n) => n.clues).filter((cl) => state.clues.includes(cl.id));
  const people = c.npcs.filter((n) => state.npcs[n.id]?.known);
  const notes = [...state.chronicle.memory].sort((a, b) => b.beat - a.beat).slice(0, 12);
  return (
    <div className="scroll tab-pane journal">
      <Frame className="quest">
        <span className="caps lbl">{t('journal.quest')}</span>
        {state.quests.map((q) => <p key={q.id} className={q.done ? 'done' : ''}>{q.done ? '✓ ' : ''}{q.text}</p>)}
      </Frame>
      {state.chronicle.actSummaries.filter(Boolean).length > 0 && (
        <>
          <h3 className="section-h caps">{t('journal.chronicle')}</h3>
          {state.chronicle.actSummaries.map((s, i) => s && <p key={i} className="pad-x small"><b className="smallcaps">{t('game.actOf', { n: i + 1 })}.</b> {s}</p>)}
        </>
      )}
      <h3 className="section-h caps">{t('journal.clues')} <span className="mist num small">{clues.length}</span></h3>
      {clues.length ? <ul className="clue-list">{clues.map((cl) => <li key={cl.id}><Icon name="eye" size={16} /> {L(cl.text, lang)}</li>)}</ul> : <p className="pad-x mist small">{t('journal.noClues')}</p>}
      <h3 className="section-h caps">{t('journal.people')}</h3>
      <div className="people">
        {people.length ? people.map((n) => {
          const st = state.npcs[n.id];
          return (
            <div key={n.id} className="person">
              <Medallion size={48} ring={(st.disposition + 3) / 6} ringColor={dispColor(st.disposition)} dim={!st.alive}><Art id={n.portrait} kind="portrait" label={n.name} /></Medallion>
              <div>
                <span className="smallcaps">{n.name}</span> {st.lastMood && <span className="mist small">· {t(`mood.${st.lastMood}`)}</span>}
                <p className="small">{L(n.look, lang)}</p>
                <span className="small" style={{ color: dispColor(st.disposition) }}>{t(`disp.${st.disposition}`)}</span>
              </div>
            </div>
          );
        }) : <p className="pad-x mist small">{t('journal.noPeople')}</p>}
      </div>
      <h3 className="section-h caps">{t('journal.notes')}</h3>
      <ul className="notes">{notes.map((m, i) => <li key={i} className="small">{m.fact}</li>)}</ul>
    </div>
  );
}
