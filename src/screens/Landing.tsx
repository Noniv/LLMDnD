import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Divider, Sigil } from '../ui/kit';
import { LangSwitch, SoundSwitch } from './common';
import { go } from '../app/App';
import { listSaves } from '../app/saves';
import { normaliseCode, CODE_LEN } from '../net/room';
import { sfx } from '../app/sfx';

export function Landing() {
  const { t } = useTranslation();
  const [hasSave, setHasSave] = useState(false);
  const [joining, setJoining] = useState(false);
  const [code, setCode] = useState('');
  const [bad, setBad] = useState(false);
  useEffect(() => { void listSaves().then((s) => setHasSave(s.length > 0)); }, []);

  const join = (value = code) => {
    const c = normaliseCode(value);
    if (!c) { setBad(true); sfx.deny(); setTimeout(() => setBad(false), 300); return; }
    location.hash = `#j=${c}`;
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
            <label className="lbl" htmlFor="code">{t('landing.typeCode')}</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="code"
                className="field code-field num"
                autoFocus
                value={code}
                maxLength={CODE_LEN}
                inputMode="text"
                autoCapitalize="characters"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                placeholder="ABCD"
                onChange={(e) => {
                  const v = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, CODE_LEN);
                  setCode(v);
                  if (v.length === CODE_LEN && normaliseCode(v)) join(v);
                }}
                onKeyDown={(e) => e.key === 'Enter' && join()}
              />
              <Button variant="primary" className={bad ? 'shake' : ''} onClick={() => join()}>{t('landing.go')}</Button>
            </div>
            <p className="hint">{t('landing.codeHint')}</p>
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
