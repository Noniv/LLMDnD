import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Divider, Sigil } from '../ui/kit';
import { LangSwitch, SoundSwitch } from './common';
import { go } from '../app/App';
import { listSaves } from '../app/saves';
import { normaliseWords } from '../net/room';
import { sfx } from '../app/sfx';

export function Landing() {
  const { t } = useTranslation();
  const [hasSave, setHasSave] = useState(false);
  const [joining, setJoining] = useState(false);
  const [words, setWords] = useState('');
  const [bad, setBad] = useState(false);
  useEffect(() => { void listSaves().then((s) => setHasSave(s.length > 0)); }, []);

  const join = () => {
    const w = normaliseWords(words);
    if (!w) { setBad(true); sfx.deny(); setTimeout(() => setBad(false), 300); return; }
    location.hash = `#j=${w}`;
  };

  return (
    <main className="landing">
      <div className="landing-corner"><SoundSwitch /><LangSwitch /></div>
      <div className="landing-sigil">
        <Sigil seed="grimtable" size={300} spin draw />
      </div>
      <h1 className="title-big">Grimtable</h1>
      <p className="landing-sub">{t('landing.tagline')}</p>
      <Divider variant="crescent" style={{ maxWidth: 280, margin: '6px auto 18px' }} />
      <nav className="landing-actions">
        <Button variant="primary" block onClick={() => { sfx.tap(); go('host'); }}>{t('landing.host')}</Button>
        {hasSave && <Button block onClick={() => go('continue')}>{t('landing.continue')}</Button>}
        {!joining ? (
          <Button variant="crescent" block onClick={() => setJoining(true)}>{t('landing.join')}</Button>
        ) : (
          <div className="landing-join fade-in">
            <label className="lbl" htmlFor="words">{t('landing.typeWords')}</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input id="words" className="field" autoFocus value={words} onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && join()} placeholder="ash-raven-crypt" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
              <Button variant="primary" className={bad ? 'shake' : ''} onClick={join}>{t('landing.go')}</Button>
            </div>
            <p className="hint">{t('landing.scanHint')}</p>
          </div>
        )}
      </nav>
      <footer className="landing-foot">
        <button className="link" onClick={() => go('about')}>{t('landing.about')}</button>
        <span>·</span>
        <button className="link" onClick={() => go('table')}>{t('landing.tableScreen')}</button>
      </footer>
    </main>
  );
}
