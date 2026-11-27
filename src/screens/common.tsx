import { useTranslation } from 'react-i18next';
import type { ReactNode } from 'react';
import { Icon } from '../ui/kit';
import { setUiLang } from '../app/i18n';
import { setSound, soundOn, sfx } from '../app/sfx';
import { useState } from 'react';

export function LangSwitch() {
  const { i18n, t } = useTranslation();
  const next = i18n.language === 'pl' ? 'en' : 'pl';
  return (
    <button className="icon-btn lang-btn" onClick={() => setUiLang(next)} aria-label={t('common.language')} title={t('common.language')}>
      <span className="caps" style={{ fontSize: 12 }}>{i18n.language === 'pl' ? 'PL' : 'EN'}</span>
    </button>
  );
}

export function SoundSwitch() {
  const [on, setOn] = useState(soundOn());
  const { t } = useTranslation();
  return (
    <button className="icon-btn" onClick={() => { setSound(!on); setOn(!on); if (!on) sfx.chime(); }} aria-label={t('common.sound')} title={t('common.sound')}>
      <Icon name={on ? 'sound' : 'mute'} />
    </button>
  );
}

export function TopBar({ title, onBack, right }: { title?: ReactNode; onBack?: () => void; right?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <header className="topbar">
      {onBack ? (
        <button className="icon-btn" onClick={onBack} aria-label={t('common.back')}>
          <Icon name="back" />
        </button>
      ) : (
        <span style={{ width: 48 }} />
      )}
      <div className="topbar-title smallcaps">{title}</div>
      <div className="topbar-right">{right ?? <LangSwitch />}</div>
    </header>
  );
}
