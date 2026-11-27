import { useTranslation } from 'react-i18next';
import { useClient } from '../app/store';
import { runtime } from '../app/runtime';
import { Art } from '../ui/Art';
import { Button, Divider, Frame, Medallion } from '../ui/kit';
import { useCampaign } from './Game';
import { go } from '../app/App';
import { L } from '../game/rules';

export function Epilogue() {
  const { t } = useTranslation();
  const state = useClient((s) => s.state)!;
  const c = useCampaign()!;
  const e = state.ending!;
  const party = state.heroes.filter((h) => h.playerId);
  const angered = Object.values(state.npcs).filter((n) => n.disposition <= -2).length;
  const total = party.reduce((a, h) => ({ dmg: a.dmg + h.stats_track.dmgDealt, crits: a.crits + h.stats_track.crits }), { dmg: 0, crits: 0 });

  const share = async () => {
    const cv = document.createElement('canvas');
    cv.width = 1080; cv.height = 1350;
    const g = cv.getContext('2d')!;
    g.fillStyle = '#070B16'; g.fillRect(0, 0, 1080, 1350);
    g.strokeStyle = '#E2B66E'; g.lineWidth = 2; g.strokeRect(40, 40, 1000, 1270); g.strokeRect(52, 52, 976, 1246);
    g.fillStyle = '#E2B66E'; g.textAlign = 'center';
    g.font = '600 54px Cinzel, serif'; g.fillText(L(c.meta.title, state.settings.narrationLang).toUpperCase(), 540, 170);
    g.font = '40px Cinzel, serif'; g.fillText(e.title.toUpperCase(), 540, 250);
    g.fillStyle = '#EDE3CF'; g.font = 'italic 36px "Cormorant Garamond", serif';
    wrap(g, e.epilogue, 540, 340, 880, 48);
    let y = 760;
    g.textAlign = 'left';
    for (const h of party) {
      g.fillStyle = '#E2B66E'; g.font = '600 30px Cinzel, serif'; g.fillText(h.name.toUpperCase(), 120, y);
      g.fillStyle = '#EDE3CF'; g.font = '30px "Cormorant Garamond", serif';
      y = wrap(g, e.fates[h.id] ?? '', 120, y + 40, 840, 36, 'left') + 26;
    }
    g.textAlign = 'center'; g.fillStyle = '#8C7146'; g.font = '28px Cinzel, serif'; g.fillText('GRIMTABLE', 540, 1280);
    const blob: Blob = await new Promise((r) => cv.toBlob((b) => r(b!), 'image/png'));
    const file = new File([blob], 'grimtable-chronicle.png', { type: 'image/png' });
    try { await navigator.share({ files: [file], title: 'Grimtable' }); } catch {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
    }
  };

  return (
    <main className="screen epilogue scroll">
      <div className="end-art"><Art id={e.art} kind="plate" label={e.title} /><div className="plate-vignette" /></div>
      <div className="pad">
        <span className="caps lbl center-block">{t('end.ending')}</span>
        <h1 className="title-mid smallcaps center">{e.title}</h1>
        <Divider variant="crescent" />
        <p className="narration center">{e.epilogue}</p>
        <div className="fates">
          {party.map((h) => (
            <Frame variant="card" key={h.id} className="fate">
              <Medallion size={56} dim={h.dead}><Art id={h.portrait} kind="portrait" label={h.name} /></Medallion>
              <div>
                <span className="smallcaps">{h.name}</span> <span className="mist small">{h.playerName}</span>
                <p className="small">{e.fates[h.id] ?? (h.dead ? t('end.fell') : t('end.survived'))}</p>
                <span className="num small mist">{t('end.statLine', { dmg: h.stats_track.dmgDealt, crits: h.stats_track.crits })}</span>
              </div>
            </Frame>
          ))}
        </div>
        <Frame className="pad end-stats num">
          <span>{t('end.totalDmg', { n: total.dmg })}</span>
          <span>{t('end.totalCrits', { n: total.crits })}</span>
          <span>{t('end.angered', { count: angered })}</span>
          <span>{t('end.time', { n: Math.round(state.clock.playMs / 60000) })}</span>
        </Frame>
        <div className="row-gap center-row">
          <Button variant="primary" onClick={share}>{t('end.share')}</Button>
          <Button onClick={() => { runtime.endHosting(); void runtime.leave(); go(''); }}>{t('end.home')}</Button>
        </div>
      </div>
    </main>
  );
}

function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, lh: number, _align = 'center') {
  const words = text.split(/\s+/);
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (g.measureText(test).width > w && line) { g.fillText(line, x, y); y += lh; line = word; } else line = test;
  }
  if (line) { g.fillText(line, x, y); y += lh; }
  return y;
}
