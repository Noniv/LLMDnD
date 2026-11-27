import { useTranslation } from 'react-i18next';
import { useClient } from '../app/store';
import { Art } from '../ui/Art';
import { Button, Frame, Medallion } from '../ui/kit';
import type { Hero } from '../game/types';
import { sfx } from '../app/sfx';
import { ROLE_KITS } from '../content/roles';

const STAT_ORDER = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

export function topStats(h: Hero) {
  return [...STAT_ORDER].sort((a, b) => h.stats[b] - h.stats[a]).slice(0, 3);
}

export function HeroPicker() {
  const { t } = useTranslation();
  const state = useClient((s) => s.state);
  const you = useClient((s) => s.you);
  const send = useClient((s) => s.send);
  if (!state) return null;
  const mine = state.heroes.find((h) => h.playerId === you?.playerId);

  return (
    <section className="heropick">
      <div className="hero-carousel" role="list">
        {state.heroes.map((h) => {
          const takenBy = h.playerId && h.playerId !== you?.playerId ? h.playerName : null;
          const isMine = h.playerId === you?.playerId;
          return (
            <Frame key={h.id} variant="card" className={`hero-card ${isMine ? 'mine' : ''} ${takenBy ? 'taken' : ''}`}>
              <div role="listitem" className="hero-card-in">
                <div className="hero-card-portrait">
                  <Medallion size={132} ring={isMine ? 1 : undefined} ringColor="var(--gold)">
                    <Art id={h.portrait} kind="portrait" label={h.name} />
                  </Medallion>
                  <span className="role-badge caps">
                    <RoleGlyph role={h.role} size={16} /> {t(`role.${h.role}`)}
                  </span>
                </div>
                <h3 className="smallcaps">{h.name}</h3>
                <p className="hero-pitch">{h.pitch}</p>
                <div className="hero-stats num">
                  {topStats(h).map((s) => (
                    <span key={s} className="stat-pill">
                      <b>{t(`stat.${s}`)}</b> {h.stats[s] >= 0 ? '+' : ''}{h.stats[s]}
                    </span>
                  ))}
                  <span className="stat-pill"><b>{t('sheet.hp')}</b> {h.hp.max}</span>
                  <span className="stat-pill"><b>{t('sheet.ac')}</b> {h.ac}</span>
                </div>
                {takenBy ? (
                  <div className="taken-overlay caps">{t('join.takenBy', { name: takenBy })}</div>
                ) : isMine ? (
                  <Button small onClick={() => send({ t: 'claim', v: 1, heroId: null })}>{t('join.release')}</Button>
                ) : (
                  <Button variant="primary" small onClick={() => { sfx.chime(); send({ t: 'claim', v: 1, heroId: h.id }); }}>{t('join.choose', { name: h.name })}</Button>
                )}
              </div>
            </Frame>
          );
        })}
      </div>
      {mine && <p className="hint center">{t('join.youAre', { name: mine.name })}</p>}
    </section>
  );
}

export function RoleGlyph({ role, size = 20 }: { role: Hero['role']; size?: number }) {
  return (
    <span style={{ width: size, height: size, display: 'inline-block', color: 'currentColor', verticalAlign: 'middle' }}>
      <Art id={ROLE_KITS[role].glyph} kind="icon" label={role} style={{ color: 'currentColor' }} />
    </span>
  );
}
