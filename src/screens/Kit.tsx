import { useTranslation } from 'react-i18next';
import { Art, allArtIds } from '../ui/Art';
import { Button, D20, Divider, Frame, Icon, Medallion, Pips, RuneRing, Seal, Sigil, ThreatEyes } from '../ui/kit';
import { TopBar } from './common';
import { go } from '../app/App';
import { HpBar } from './game/Composer';

export function Kit() {
  const { t } = useTranslation();
  return (
    <main className="screen">
      <TopBar title="Kit" onBack={() => go('')} />
      <div className="scroll pad kit">
        <h3 className="section-h caps">Frames</h3>
        <Frame className="pad" draw><p>{t('landing.tagline')}</p></Frame>
        <Frame variant="card" className="pad"><p>card</p></Frame>
        <h3 className="section-h caps">Dividers</h3>
        {(['plain', 'crescent', 'eye', 'knot'] as const).map((v) => <Divider key={v} variant={v} />)}
        <h3 className="section-h caps">Buttons</h3>
        <div className="row-gap wrap">
          <Button variant="primary">{t('landing.host')}</Button>
          <Button>{t('landing.continue')}</Button>
          <Button variant="pill">{t('landing.go')}</Button>
          <Button variant="crescent">{t('landing.join')}</Button>
          <Button disabled>{t('lobby.begin')}</Button>
          <Button danger>{t('gm.kick')}</Button>
        </div>
        <h3 className="section-h caps">Medallions</h3>
        <div className="row-gap wrap">
          <Medallion size={64} ring={0.7} status="direct"><Art id="db-hero-brann" kind="portrait" label="Brann" /></Medallion>
          <Medallion size={64} ring={0.3} ringColor="var(--ember)" status="relay"><Art id="db-npc-odo" kind="portrait" label="Odo" /></Medallion>
          <Medallion size={64} status="lost" dim><Art id="none" kind="portrait" label="Ola" /></Medallion>
        </div>
        <h3 className="section-h caps">Sigil · RuneRing · D20 · Seal</h3>
        <div className="row-gap wrap">
          <Sigil seed="a" size={100} /><Sigil seed="b" size={100} progress={0.4} /><D20 size={100} face={17} /><Seal /><Seal tone="ember" /><Seal tone="verdigris" />
        </div>
        <RuneRing size={200}><Sigil seed="ring" size={110} /></RuneRing>
        <h3 className="section-h caps">Meters</h3>
        <HpBar cur={14} max={31} big />
        <div className="row-gap"><Pips n={1} max={2} /><ThreatEyes n={2} /></div>
        <h3 className="section-h caps">Icons</h3>
        <div className="row-gap wrap gold">
          {['story', 'hero', 'party', 'map', 'journal', 'send', 'crown', 'xcard', 'eye', 'sword', 'spark', 'bag', 'shield', 'quill', 'moon', 'rest'].map((i) => <Icon key={i} name={i} />)}
        </div>
        <Button block onClick={() => go('kit/art')}>Art contact sheet →</Button>
      </div>
    </main>
  );
}

export function KitArt() {
  const ids = allArtIds();
  const groups = ['shared', 'db-', 'aa-', 'hk-'];
  return (
    <main className="screen">
      <TopBar title="Art" onBack={() => go('kit')} />
      <div className="scroll pad">
        <p className="mist small">{ids.length} SVGs</p>
        {groups.map((g) => (
          <section key={g}>
            <h3 className="section-h caps">{g}</h3>
            <div className="art-grid">
              {ids.filter((id) => (g === 'shared' ? id.startsWith('sh-') : id.startsWith(g))).map((id) => {
                const wide = id.includes('-plate-') || id.includes('-end-');
                const tall = id.endsWith('-cover');
                return (
                  <figure key={id} className={`art-cell ${wide ? 'wide' : ''} ${tall ? 'tall' : ''}`}>
                    <div className="art-box gold" style={{ aspectRatio: wide ? '3/2' : tall ? '4/5' : '1/1' }}>
                      <Art id={id} kind={wide ? 'plate' : tall ? 'cover' : 'portrait'} label={id} style={{ borderRadius: id.includes('-npc-') || id.includes('-hero-') || id.includes('-enemy-') ? '50%' : 0 }} />
                    </div>
                    <figcaption className="small mist">{id}</figcaption>
                  </figure>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
